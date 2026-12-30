// One private AI chat, and the canvas its stories are drawn on. Platform-free: the web app and a React Native app both
// create a Session, render `messages` and `scene()`, and call ask() (answers only) or createStory() (the only way a
// story is drawn, C1). The AI picks every drawing tool (style, slots, items, arrows) itself. Review notes and stated
// preferences stay in this device's memory; a story request never carries them.
import { layFor } from "./clip-scene";
import { STYLES, asStep, drawable, inOrder, shapeAsked, slotsUsed, startBoard, type BoardPage, type Item, type PageShape } from "./board";
import { fromShot, move, type El } from "./elements";
import { cleanDesign, themeOf, type Theme } from "./design";
import { cleanMade, designFor, hashOf, type Made, type Taste } from "./designer";
import { EMPTY, learn, loadMemory, recallIcon, rememberIcon, type Memory, type Store } from "./memory";
import { planLesson } from "./plan";
import { offSource, reviewLesson } from "./review";
import { H, W } from "./shapes";
import { readSeconds, type Film, type FilmSource } from "./timeline";
import { parseExport, refineExport, type ExportAsk, type ExportFile } from "./exportAsk";
import { cleanPart, partsText, type Part } from "./answer";
import { cleanSteps, codeMessage } from "./steps";
import type { Example, StepCard } from "./steps";

// file: an export ready to download (not saved). ready: a lesson built as a preview, waiting for Play; asks: changes to offer
// a reply's text as blocks to show: steps are paragraphs (a blank line apart), "## " starts a heading (a new page)
export const blocks = (text: string) => text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).flatMap((b) => (b.startsWith("## ") ? [{ head: true, text: b.slice(3).trim() }] : paragraphs(b).map((p) => ({ head: false, text: p }))));
// a long paragraph (an older reply saved as one line) breaks before the words that start a new step of a lesson
const paragraphs = (b: string) => b.length < 320 ? [b] : b.split(/(?<=[.!?])\s+(?=(?:First|Second|Third|Next|Then|Now|After that|Finally|Also|So|In short|For example|Imagine|Think of)\b)/).reduce<string[]>((out, s) => (out.length && out.at(-1)!.length < 120 ? (out[out.length - 1] += ` ${s}`) : out.push(s), out), []);

// a JSON line the model closed in the wrong order ("...}]}}" for "...}}]}"): drop the closers it ended with and close
// what is still open, in order. Anything else unreadable stays unreadable (undefined)
export function repairLine(text: string): unknown {
  const body = text.trimEnd().replace(/[\]}\s]+$/, ""), open: string[] = [];
  let str = false, esc = false;
  for (const c of body) {
    if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true; else if (c === "{") open.push("}"); else if (c === "[") open.push("]");
    else if (c === "}" || c === "]") { if (open.pop() !== c) return undefined; }
  }
  try { return str ? undefined : JSON.parse(body + open.reverse().join("")); } catch { return undefined; }
}
export type Msg = { role: "user" | "tutor" | "note"; text: string; title?: string; image?: string; pic?: boolean; error?: boolean; file?: ExportFile; ready?: boolean; asks?: string[]; doc?: string; lesson?: string; parts?: Part[] }; // doc: the material the learner gave, named; lesson: the key of the lesson this reply made
export type Rect = { x: number; y: number; w: number; h: number };
export type Scene = { pages: (Rect & { title: string; key?: string; paper?: string; glow?: string; wash?: string })[]; els: El[]; focus?: Rect }; // key: the lesson the page belongs to

export type Options = {
  endpoint: string;                         // URL of the lesson handler (src/server/lesson.ts)
  answer?: string;                          // URL of the chat answer handler (src/server/answer.ts): the reply as rich parts, written while the board is prepared; without it the chat shows the narration
  reference?: string;                       // URL of the design reference handler (src/server/reference.ts); default: endpoint's sibling /reference
  store?: Store;                            // keeps the chat, canvas and memory (web: localStorage; Expo: AsyncStorage)
  storeKey?: string;
  speak?: (text: string) => Promise<void> | undefined; // reads a step aloud and the next step waits for it; undefined: not spoken
  pauseSpeech?: (paused: boolean) => void;  // pause / resume what speak is reading (Pause during a lesson)
  icons?: string;                           // URL of the icon studio (src/server/studio.ts); default: endpoint's sibling /icons
  fetch?: typeof fetch;
  // makes and saves a file of the latest lesson when the learner asks for one in the chat ("export as MP4 4K 60fps");
  // returns what to tell them and the file to offer. progress: 0-1. Without it such requests go to the AI like any other
  exporter?: (lesson: FilmSource | DrawnLesson, ask: ExportAsk, progress: (share: number) => void, signal: AbortSignal) => Promise<{ text: string; file?: ExportFile }>;
};
// a lesson exported as it is drawn on the canvas (CanvasSession): its film, timed by the spoken clips when there are
// any; fit: its source for "Fit to video", only when the lesson is proven unedited
export type DrawnLesson = { title: string; film: (speech?: (text: string) => number | undefined) => Film; fit?: FilmSource };
// what a request is about: the latest lesson, as ask() reads it once at the start
export type Base = { key: string; items: Item[]; style: string; held?: boolean; row: number; y?: number; theme?: Theme; shape?: PageShape };

// a lesson on the canvas: its source lines (so it can be rebuilt after a reload) and the built pages
export type Source = { key: string; row: number; y?: number; header: unknown; steps: unknown[]; previous: Item[]; theme?: Theme; shape?: PageShape; held?: boolean }; // held: prepared, not drawn until the learner asks (draw()) // theme: kept with the lesson, so a later design does not repaint it; y: its top, fixed when it began (below everything then on the board, the learner's own shapes too)
export type Diagram = Source & { lesson: BoardPage };
// the learner's own changes, kept on top of what the AI drew (AI shapes have stable ids, so changes survive a reload):
// over: changed AI shapes, added: new shapes, removed: deleted AI shapes, order: drawing order once anything was edited
type Edits = { over: Record<string, El>; added: El[]; removed: string[]; order: string[] };
const NO_EDITS: Edits = { over: {}, added: [], removed: [], order: [] };

const GAP_X = 80, GAP_Y = 160, MAX_STEPS = 12;
const MAX_ZOOM_IN = 1.3; // the camera goes at most 30% closer than the whole page
// grow the step's box around its centre to at least page / MAX_ZOOM_IN, kept inside the page
const near = (page: Rect, r: Rect): Rect => {
  const w = Math.min(page.w, Math.max(r.w, page.w / MAX_ZOOM_IN)), h = Math.min(page.h, Math.max(r.h, page.h / MAX_ZOOM_IN));
  const x = Math.min(Math.max(r.x + r.w / 2 - w / 2, page.x), page.x + page.w - w), y = Math.min(Math.max(r.y + r.h / 2 - h / 2, page.y), page.y + page.h - h);
  return { x, y, w, h };
};
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done) => { const t = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(t); done(); }); });
// how long a step stays before the next one when it is not read aloud: a teacher's pace, not the network's
export const readTime = (text: string) => Math.min(40000, readSeconds(text) * 1000); // the video's slow pace; a long step is not cut short
const PREVIEW_STEP = 300; // a new story is built as a quick silent preview; Play tells it at reading pace

// C1 (S2, Q6): what "Create visual story" may send, and nothing else: the brief, the source text exactly as previewed,
// the style and an explicit picture. Never the chat history, tutor memory (prefs, notes, design) or any board.
export type StoryLength = "short" | "standard";
export type StoryRequest = { brief: string; source?: string; style?: string; shape?: PageShape; image?: string; length?: StoryLength };
export const MAX_STORY_SOURCE = 4000;
/** The chat line a story request leaves; Retry/Edit on it would ask the chat, so the UI offers neither. */
export const STORY_LABEL = "Create visual story: ";
export const storyBody = (r: StoryRequest, rehearse = false) => {
  const style = r.style && Object.hasOwn(STYLES, r.style) ? r.style : undefined, source = r.source?.trim().slice(0, MAX_STORY_SOURCE);
  return { purpose: "story" as const, question: r.brief.trim(), ...(source && { source }), ...(r.image && { image: r.image }),
    ...(style === "creative" ? { creative: true } : style && { style }), ...((r.length === "short" || r.length === "standard") && { length: r.length }),
    ...(rehearse && { rehearse: true }) };
};
// the last few exchanges sent with a chat question, so a follow-up ("explain that more simply") continues the conversation
// instead of restarting it: each question with the tutor's answer as plain text, shortened. Notes and failed replies are skipped
const MATERIAL_QUESTION = "Teach me this material, in its own words."; // what a document sent without a question asks
const CODE_QUESTION = "Explain this code."; // what code sent without a question asks
export function recentTurns(messages: Msg[], count = 4): { q: string; a: string }[] {
  const turns: { q: string; a: string }[] = [];
  messages.forEach((m, i) => {
    const next = messages[i + 1];
    const said = m.role === "user" ? codeMessage(m.text) : undefined, q = (said ? said.words || CODE_QUESTION : m.text) || (m.doc ? MATERIAL_QUESTION : "");
    if (m.role !== "user" || !q || next?.role !== "tutor" || next.error) return;
    const a = (next.parts?.length ? partsText(next.parts) : next.text).replace(/\s+/g, " ").trim();
    if (a) turns.push({ q: q.slice(0, 300), a: a.length > 1200 ? `${a.slice(0, 1200)}…` : a });
  });
  return turns.slice(-count);
}

// the source a story takes from a chat answer: its parts as plain text, as the create dialog previews it
export const answerSource = (m: Msg) => (m.parts?.length ? partsText(m.parts) : m.text).trim().slice(0, MAX_STORY_SOURCE);
// Q2: the chat does not take pictures; a picture can start a story, explicitly, in the create dialog
export const PICTURE_NOTE = "Pictures can start a visual story. Use Create visual story to make one from this picture.";

// a narrator's sentence as a key-idea line of at most `max` characters: whole if it fits, else its longest leading clause
// that does (cut at , ; : — or before "and/but/so/which/because"), else whole words with no dangling joiner. Never "…":
// a long sentence once ended up cut with an ellipsis at the bottom of a video
export function keyLine(sentence: string, max = 80): string {
  const whole = sentence.replace(/\s+/g, " ").trim(), s = whole.replace(/[.!?]+$/, "");
  if (s.length <= max) return whole;
  const cuts = [...s.matchAll(/[,;:—–]\s|\s(?=(and|but|so|which|because|while|where|that)\s)/g)].map((m) => m.index!).filter((i) => i >= 24 && i <= max);
  if (cuts.length) return s.slice(0, cuts.at(-1)).trim();
  const words = s.slice(0, max + 1).split(" ").slice(0, -1);
  while (words.length > 3 && /^(a|an|the|and|or|but|of|to|in|on|for|with|by|so|that|which|is|are)$/i.test(words.at(-1)!)) words.pop();
  return words.join(" ").replace(/[,;:—–-]$/, "");
}

export const build = (s: Source): Diagram => {
  const lesson = startBoard(s.header, s.previous, [], undefined, MAX_STEPS, s.theme, undefined, s.steps.length ? slotsUsed([s.header, ...s.steps]) : undefined, s.shape); // shape: undefined on lessons saved before the choice, which keep their look // a whole lesson is known: a layout for its number of cards
  for (const step of s.steps) lesson.add(step);
  return { ...s, lesson };
};

// the saved chat, with notes of older versions left out and an answer cut off by a closed page marked
export const readMessages = (raw: unknown): Msg[] => (Array.isArray(raw) ? raw.filter((m: Msg) => m && typeof m.text === "string" && ["user", "tutor", "note"].includes(m.role) && !/^(Layout plan|Review:)/.test(m.text)) // old debug notes saved by earlier versions
  .map((m: Msg) => (m.role === "tutor" && !m.text && !m.parts?.length ? { ...m, text: "Interrupted. Please ask again.", error: true } : m)) : []); // the page closed mid-answer

// Seams (V2.03C-U2): the protected members and the overridable points below let CanvasSession keep lessons in the
// canonical document instead of `diagrams`/`edits`. Session's own behaviour is unchanged.
export class Session {
  messages: Msg[] = [];
  memory: Memory = EMPTY;
  busy = false;
  building = false; // the answer's text is complete and its interactive demo is being written (AC.03 R8)
  private broken = 0; // lines of the last lesson that came broken (repaired or lost): the review tells the next prompt
  creative = false; // the story being made is a motion-graphics storyboard (for the waiting steps)
  private diagrams: Diagram[] = [];
  protected focus?: { key: string; page: number; rect?: Rect };
  private cached?: Scene;
  private drawn?: Scene; // the AI's drawing alone, before the learner's edits
  private edits: Edits = NO_EDITS;
  private saving?: ReturnType<typeof setTimeout>;
  private version = 0;
  private listeners = new Set<() => void>();
  protected abort?: AbortController;
  protected opts: Options;

  constructor(opts: Options) { this.opts = opts; }

  // change feed (fits React's useSyncExternalStore)
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  shape: PageShape = "square"; // the page shape new lessons are drawn on (Settings); a follow-up edit keeps its lesson's
  setShape(v: PageShape) { this.shape = v; this.changed(false); }
  rehearse = false; // development: answer from canned replies, no AI call (the Settings switch)
  setRehearse(on: boolean) { this.rehearse = on; this.changed(false); }
  protected changed(redraw = true) { this.version++; this.cached = undefined; if (redraw) this.drawn = undefined; this.listeners.forEach((fn) => fn()); }

  // everything to draw, in world units: one page frame per lesson page (pages run right, lessons run down)
  scene(): Scene {
    if (this.cached) return this.cached;
    const { over, added, removed, order } = this.edits, gone = new Set(removed), base = this.aiScene();
    let els = base.els.filter((e) => !gone.has(e.id)).map((e) => over[e.id] ?? e).concat(added);
    if (order.length) { const at = new Map(order.map((id, i) => [id, i])); els = els.map((e, i) => [e, at.get(e.id) ?? order.length + i] as const).sort((a, b) => a[1] - b[1]).map(([e]) => e); } // shapes the AI adds later go on top
    return (this.cached = { ...base, els });
  }

  // replace everything on the canvas with `els` (what an editor holds after a change); kept as edits on the AI's drawing
  edit(els: El[]) {
    const base = new Map(this.aiScene().els.map((e) => [e.id, e])), ids = new Set(els.map((e) => e.id));
    const next: Edits = { over: {}, added: [], removed: [...base.keys()].filter((id) => !ids.has(id)), order: els.map((e) => e.id) };
    for (const e of els) { const b = base.get(e.id); if (!b) next.added.push(e); else if (b !== e && JSON.stringify(b) !== JSON.stringify(e)) next.over[e.id] = e; }
    this.edits = next;
    clearTimeout(this.saving); this.saving = setTimeout(() => this.save(), 400); // a drag edits on every move: save once it settles
    this.changed(false);
  }

  // where a new lesson may start: under every page and every shape on the board, the learner's drawings included,
  // so a lesson never lands on top of them
  protected below(): number | undefined {
    const { pages, els } = this.scene(), ends = [...pages.map((p) => p.y + p.h), ...els.map((e) => Math.max(e.y, e.y + e.h))];
    return ends.length ? Math.max(...ends) + GAP_Y : undefined;
  }

  private aiScene(): Scene {
    if (this.drawn) return this.drawn;
    const scene: Scene = { pages: [], els: [] };
    // lessons run down in rows; a row is as tall as its tallest page
    const tall = new Map<number, number>();
    const shown = this.diagrams.filter((d) => !d.held); // a held lesson is ready but not on the board yet
    for (const d of shown) tall.set(d.row, Math.max(tall.get(d.row) ?? 0, ...d.lesson.shots.map((s) => s.h ?? H)));
    const rows = [...tall.keys()].sort((a, b) => a - b), top = new Map<number, number>();
    const fixed = new Map(this.diagrams.filter((d) => d.y !== undefined).map((d) => [d.row, d.y!]));
    rows.reduce((y, r) => { const t = Math.max(y, fixed.get(r) ?? y); top.set(r, t); return t + tall.get(r)! + GAP_Y; }, 0);
    for (const d of shown) d.lesson.shots.reduce((x, shot, p) => {
      const y = top.get(d.row)!, page = { x, y, w: shot.w ?? W, h: shot.h ?? H, title: shot.title, key: d.key, ...(shot.paper && { paper: shot.paper }), ...(shot.glow && { glow: shot.glow }), ...(shot.wash && { wash: shot.wash }) };
      scene.pages.push(page);
      scene.els.push(...fromShot(shot, `${d.key}p${p}-`).map((e) => move(e, x, y)));
      const f = this.focus?.key === d.key ? this.focus : undefined, pad = 36;
      if (f && f.page === p) scene.focus = this.focusIn(page, f.rect, pad);
      return x + page.w + GAP_X;
    }, 0);
    return (this.drawn = scene);
  }

  // where the camera looks on a page: the step's box (page units, `pad` around it), else the whole page
  protected focusIn(page: Rect, rect?: Rect, pad = 36): Rect { return rect ? near(page, { x: page.x + rect.x - pad, y: page.y + rect.y - pad, w: rect.w + 2 * pad, h: rect.h + 2 * pad }) : page; }

  loading?: Promise<void>; // the load of the saved chat (useSession starts it); a question must wait for it
  async load() {
    const { store, storeKey = "tutor" } = this.opts;
    if (!store) return;
    this.memory = await loadMemory(store, `${storeKey}.memory`);
    try {
      const saved = obj(JSON.parse((await store.getItem(storeKey)) ?? "null"));
      if (Array.isArray(saved.messages)) this.messages = readMessages(saved.messages);
      if (Array.isArray(saved.diagrams)) this.diagrams = saved.diagrams.map((s: Source) => build({ ...s, steps: Array.isArray(s.steps) ? s.steps : [], previous: Array.isArray(s.previous) ? s.previous : [] }));
      const e = obj(saved.edits);
      this.edits = { over: obj(e.over) as Edits["over"], added: Array.isArray(e.added) ? e.added : [], removed: Array.isArray(e.removed) ? e.removed : [], order: Array.isArray(e.order) ? e.order : [] };
      const last = this.diagrams.at(-1);
      if (last) this.focus = { key: last.key, page: last.lesson.shots.length - 1 };
    } catch { /* unreadable save: start fresh */ }
    this.changed();
  }

  // pictures are not kept (too big for storage); the chat shows that one was sent
  protected savedMessages() { return this.messages.slice(-60).map(({ image, file, ...m }) => (image ? { ...m, pic: true } : m)); }
  // persist: everything to the host's store (CanvasSession keeps the document under its own keys)
  protected save() {
    const { store, storeKey = "tutor" } = this.opts;
    if (!store) return;
    void store.setItem(storeKey, JSON.stringify({ messages: this.savedMessages(), diagrams: this.diagrams.map(({ lesson, ...s }) => s), edits: this.edits }));
    void store.setItem(`${storeKey}.memory`, JSON.stringify(this.memory));
  }

  stop() { this.abort?.abort(); this.paused = false; }
  // Pause: the lesson holds on the current step (and its speech pauses) until resumed; only while one plays
  paused = false;
  pause(on = !this.paused) {
    if (on === this.paused || (on && !this.busy)) return;
    this.paused = on; this.opts.pauseSpeech?.(on); this.changed(false);
  }
  // wait ms of time that is not paused, then on while paused. ponytail: polls every 100 ms, fine at reading pace
  protected async tick(ms: number, signal: AbortSignal) {
    for (let left = ms; (left > 0 || this.paused) && !signal.aborted; ) { await wait(100, signal); if (!this.paused) left -= 100; }
  }
  // hold a step on screen until it has been read aloud (30 s at most) or for its reading time; a pause holds it longer
  protected async hold(say: string, signal: AbortSignal) {
    const spoken = this.opts.speak?.(say);
    if (!spoken) return this.tick(readTime(say), signal);
    const cap = new AbortController(), end = () => cap.abort(); // the 30 s cap is cleared as soon as speech ends
    signal.addEventListener("abort", end);
    await Promise.race([spoken.catch(() => undefined), this.tick(Math.min(30000, readTime(say) + 4000), cap.signal)]); // speech that never reports its end (simulator) costs a few seconds, not 30
    end(); signal.removeEventListener("abort", end);
    await this.tick(0, signal);
  }
  // the learner approved a prepared lesson: put it on the board (its shapes animate in) and hand it over on its first page
  draw(key = this.diagrams.findLast((d) => d.held)?.key) {
    const d = this.diagrams.find((x) => x.key === key);
    if (!d || !d.held) return;
    d.held = false; this.save();
    // a lesson of several pages (a Creative video: one scene per page) is told scene by scene; shown on page 1 alone it
    // looked stuck on its first scene
    if (d.lesson.shots.length > 1 && !this.busy) return void this.replay([d.key]);
    this.focus = { key: d.key, page: 0 }; this.changed();
  }
  held(key?: string) { return !!key && !!this.diagrams.find((d) => d.key === key)?.held; }
  get canReplay() { return !this.busy && this.diagrams.length > 0; }
  // the lessons on the board, top to bottom, for a picker
  get lessons() { return this.diagrams.map((d) => ({ key: d.key, title: d.lesson.shots[0]?.title ?? "Lesson" })); }
  // the lessons the learner picked for Play and export (keys); none picked: the latest
  picked: string[] = [];
  pick(keys: string[]) { this.picked = keys; this.changed(false); }
  protected chosen(keys = this.picked) { const c = this.diagrams.filter((d) => keys.includes(d.key)); return c.length ? c : this.diagrams.slice(-1); }
  // a lesson as its saved steps, for a video (timeline.ts); the learner's later edits on the canvas are not part of it
  private film = (d: Diagram): FilmSource => ({ title: d.lesson.shots[0]?.title ?? "Lesson", header: d.header, steps: d.steps, previous: d.previous, ...(d.theme && { theme: d.theme }), ...(d.shape && { shape: d.shape }) });
  get latestLesson(): FilmSource | undefined { const d = this.busy ? undefined : this.diagrams.at(-1); return d && this.film(d); }
  get pickedLessons(): FilmSource[] { return this.busy ? [] : this.chosen().map(this.film); }
  // play lessons again from their saved steps (the picked ones, else the latest), in board order: cards appear, the
  // camera tours them, the words are said again, then it hands over on the first page. Each plays under a fresh key so every shape animates
  // in again; the learner's edits return after.
  async replay(keys = this.picked) {
    const list = this.chosen(keys);
    if (!list.length || this.busy) return;
    for (const d of list) d.held = false; // playing a lesson is asking for it
    const abort = (this.abort = new AbortController());
    this.busy = true; this.paused = false;
    for (const d of list) if (!abort.signal.aborted) await this.playOne(d, abort.signal);
    this.busy = false; this.paused = false; this.changed();
  }
  private async playOne(d: Diagram, signal: AbortSignal) {
    const i = this.diagrams.indexOf(d), play = build({ ...d, key: `${d.key}-r${Date.now().toString(36)}`, steps: [] });
    this.diagrams[i] = play; this.focus = { key: play.key, page: 0, rect: play.lesson.focus }; this.changed();
    const first = obj(obj(d.header).say ? d.header : {}).say; // a first step that came on the header line is already drawn
    if (typeof first === "string") await this.hold(first, signal);
    for (const step of d.steps) {
      if (signal.aborted) break;
      if (!play.lesson.add(step)) continue;
      const s = obj(step), say = typeof s.say === "string" ? s.say : "";
      this.focus = { key: play.key, page: play.lesson.shots.length - 1, rect: play.lesson.focus }; this.changed();
      await this.hold(say, signal);
    }
    this.focus = { key: play.key, page: 0 }; this.changed();
    await this.tick(1500, signal);
    this.diagrams[i] = d; this.focus = { key: d.key, page: 0 }; this.changed();
  }
  // take lessons off the board (their pages and the AI's shapes; the learner's own shapes stay). The chat keeps them
  removeLessons(keys: string[]) {
    if (this.busy || !keys.length) return;
    const mine = (id: string) => keys.some((k) => id.startsWith(`${k}p`)), { over, added, removed, order } = this.edits;
    this.diagrams = this.diagrams.filter((d) => !keys.includes(d.key));
    this.edits = { over: Object.fromEntries(Object.entries(over).filter(([id]) => !mine(id))), added, removed: removed.filter((id) => !mine(id)), order: order.filter((id) => !mine(id)) };
    this.picked = this.picked.filter((k) => !keys.includes(k));
    this.save(); this.changed();
  }
  clear() { this.stop(); this.paintAbort?.abort(); this.messages = []; this.diagrams = []; this.edits = NO_EDITS; this.focus = undefined; this.save(); this.changed(); }
  forget() { this.memory = EMPTY; this.save(); this.changed(); }

  // "export it as …": made here, in the app, from the picked lessons' saved steps (else the latest), one file each (no AI call)
  private lastExport?: ExportAsk; // settings of the last export, so "add subtitles" makes it again with that change
  protected exportSources(): (FilmSource | DrawnLesson)[] { return this.pickedLessons; }
  private async exportLesson(text: string, ask: ExportAsk) {
    const lessons = this.exportSources(), abort = (this.abort = new AbortController());
    const what = `${ask.kind.toUpperCase()}${ask.kind === "mp4" ? ` ${ask.width} × ${ask.height}, ${ask.fps} fps` : ""}`;
    this.messages.push({ role: "user", text });
    if (!lessons.length) {
      this.messages.push({ role: "tutor", title: `Export ${what}`, text: "There is no lesson to export yet. Ask a question first, then ask me to export it.", error: true });
      this.changed(false); return this.save();
    }
    this.busy = true;
    for (const lesson of lessons) {
      if (abort.signal.aborted) break;
      const reply: Msg = { role: "tutor", title: lessons.length > 1 ? `Export ${what} · ${lesson.title}` : `Export ${what}`, text: "Starting…" };
      this.messages.push(reply); this.changed(false);
      let shown = -1;
      try {
        const made = await this.opts.exporter!(lesson, ask, (share) => {
          const pct = Math.floor(share * 100);
          if (pct !== shown) { shown = pct; reply.text = `Making it… ${pct}%`; this.changed(false); }
        }, abort.signal);
        reply.text = made.text;
        if (made.file) reply.file = made.file;
        this.lastExport = ask;
      } catch (e) {
        reply.text = abort.signal.aborted ? "Export stopped." : `The export failed: ${e instanceof Error ? e.message : "unknown error"}`;
        reply.error = true;
      }
    }
    this.busy = false; this.save(); this.changed(false);
  }

  // C1 (D-6, S3): a chat question is answered in the chat, privately (/answer). It never calls /lesson, never stages or
  // holds a drawing and never writes to the shared canvas. source: the learner's own material, answered in its words
  async ask(text: string, image?: string, source?: { name: string; text: string }) {
    text = text.trim();
    if ((!text && !image && !source?.text.trim()) || this.busy) return;
    const wanted = !image && !source ? parseExport(text, this.pickedStyle() === "creative") ?? (this.lastExport && refineExport(text, this.lastExport)) : undefined;
    if (wanted && !this.opts.exporter) { // a host without export (Archloom V2 until UI-17): answered here, no AI call
      this.messages.push({ role: "user", text }, { role: "tutor", text: "Export is not available yet." });
      this.changed(false); return this.save();
    }
    if (wanted) return this.exportLesson(text, wanted);
    if (image || !this.opts.answer) { // Q2: a picture is never sent from the chat; with no answer route nothing is sent
      this.messages.push({ role: "user", text: text || "Picture", ...(image && { image }) }, { role: "note", text: image ? PICTURE_NOTE : "Chat is not available here." });
      this.changed(false); return this.save();
    }
    const abort = (this.abort = new AbortController());
    this.busy = true;
    const reply: Msg = { role: "tutor", text: "" }, turns = recentTurns(this.messages);
    const doc = source && `📄 ${source.name} · ${source.text.trim().split(/\s+/).length} words`;
    this.messages.push({ role: "user", text, ...(doc && { doc }) }, reply);
    this.changed();
    let problem = "";
    // AC.04 R8: code travels apart from the words; a follow-up ("now show it step by step") is about the code of the last few messages
    const said = codeMessage(text), code = source ? undefined : said?.code ?? this.messages.slice(-9, -2).reverse().map((m) => (m.role === "user" ? codeMessage(m.text)?.code : undefined)).find(Boolean);
    await this.read({ question: (said ? said.words || CODE_QUESTION : text) || MATERIAL_QUESTION, ...(code && { code }), turns, prefs: this.memory.prefs, ...(source && { source: source.text }), ...(this.rehearse && { rehearse: true }) }, abort.signal,
      (raw) => { const r = obj(raw); if (typeof r.error === "string") { problem ||= r.error; return; } if (r.building) { this.building = true; this.changed(false); return; } const part = cleanPart(raw); if (part) { (reply.parts ??= []).push(part); this.changed(false); } }, this.opts.answer)
      .catch(() => { problem ||= abort.signal.aborted ? "Stopped." : "Connection lost. Please ask again."; });
    if (!reply.parts?.length) { reply.text = problem || "I could not answer that. Try asking another way."; reply.error = true; }
    else if (problem) this.messages.push({ role: "note", text: problem, error: true });
    this.busy = this.building = false;
    this.save();
    this.changed();
  }

  // C1 (S2): Create visual story, the only way a story is made. Lines stream in and each step is drawn as a quick
  // preview; the whole story lands once (CanvasSession: one history entry, one save) or not at all. A new story never
  // edits another (story edits return as typed operations in C3)
  async createStory(r: StoryRequest) {
    const brief = r.brief.trim(), source = r.source?.trim();
    if ((!brief && !r.image && !source) || brief.length > 500 || this.busy) return;
    const abort = (this.abort = new AbortController()); this.broken = 0;
    this.paintAbort?.abort();
    this.busy = true; this.creative = r.style === "creative";
    this.requestBase(); // CanvasSession: the document this story is based on (G2); its contents are not sent
    const reply: Msg = { role: "tutor", text: "" };
    this.messages.push({ role: "user", text: `${STORY_LABEL}${brief || (r.image ? "from my picture" : "from the answer")}`, ...(r.image && { image: r.image }) }, reply);
    this.changed();

    // V3.06: a Creative story is one clip. Its number picks the colours and how each scene is arranged; saved, so it always looks the same afterwards
    const seed = hashOf(Date.now().toString(36)) % 1_000_000; let scenes = 0;
    const arrange = (raw: Obj) => { if (this.creative) for (const i of [raw.type ? raw : raw.add ?? []].flat().map(obj)) if (i.type !== "footer" && i.type !== "link") i.lay = layFor(seed, scenes++); };
    const queue: Obj[] = [];
    let ended = false, problem = "", wake = (): void => undefined;
    const reading = this.read(storyBody(r, this.rehearse), abort.signal, (raw) => { queue.push(obj(raw)); wake(); })
      .catch(() => { problem ||= abort.signal.aborted ? "Stopped." : "Connection lost. Please try again."; })
      .finally(() => { ended = true; wake(); });

    let draft: Diagram | undefined, shown = false, page = 0;
    const show = async (say: string) => {
      if (!shown) { shown = true; this.stage(draft!, undefined); reply.lesson = draft!.key; } // the first step puts the story on the board
      // one paragraph per step, and a heading where a new page starts (the first page's title is the reply's title)
      const at = draft!.lesson.shots.length - 1, title = at > page ? draft!.lesson.shots[at]?.title : undefined; page = at;
      reply.text = [reply.text, title && `## ${title}`, say.trim()].filter(Boolean).join("\n\n");
      this.focus = { key: draft!.key, page: draft!.lesson.shots.length - 1, rect: draft!.lesson.focus }; // the camera glides to what this step drew
      this.changed();
      await wait(PREVIEW_STEP, abort.signal); // silent: the words are said when the creator presses Play
    };
    while (!abort.signal.aborted) {
      if (!queue.length) { if (ended) break; await new Promise<void>((r) => (wake = r)); continue; }
      const raw = queue.shift()!;
      if (typeof raw.error === "string") { problem = raw.error; continue; }
      arrange(raw);
      if (!draft && (raw.board || typeof raw.say === "string")) {
        // a step with no header line first (seen from picture models): start a plain board titled by the brief
        let header: Obj = raw.board ? raw : { board: { title: brief || "Your picture" } };
        if (this.creative) header = { ...header, board: { ...obj(header.board), style: "creative", clip: seed } }; // the chosen style wins over the model's pick
        const theme = themeOf(this.memory.design), y = this.below(), shape = r.shape ?? shapeAsked(brief) ?? this.shape;
        draft = build({ key: Date.now().toString(36), row: this.nextRow(), ...(y !== undefined && { y }), header, steps: [], previous: [], ...(theme && { theme }), ...(shape && { shape }) });
        reply.title = draft.lesson.shots[0]?.title;
        if (raw.board) { if (draft.lesson.steps) await show(String(raw.say)); continue; } // the first step came on the header line
      }
      const step = asStep(raw), narrated = typeof raw.say === "string"; // a bare item line becomes a step of its own
      if (draft && !raw.board && draft.lesson.add(step)) {
        draft.steps.push(narrated ? step : { ...step, bare: true }); // bare: its words are the item's, not a sentence the narrator said
        await show(String(step.say ?? ""));
      }
    }
    await reading;

    // a process is told in the order it happens, also when the AI wrote a skipped step last
    if (shown && draft && !abort.signal.aborted) {
      const old = draft, steps = inOrder(old.lesson.style, old.steps as Obj[]);
      if (steps.some((s, i) => s !== old.steps[i])) {
        draft = build({ ...old, steps }); this.restage(old, draft);
        if (draft.lesson.shots.length === 1) reply.text = [old.header, ...steps].map((s) => String(obj(s).say ?? "").trim()).filter(Boolean).join("\n\n");
      }
    }

    // a clip closes with the object it opened with, unless the AI brought one back itself
    if (shown && draft && this.creative && !abort.signal.aborted) {
      const all = [draft.header, ...draft.steps].flatMap((s) => (Array.isArray(obj(s).add) ? (obj(s).add as unknown[]) : [])).map(obj).filter((i) => i.type === "scene"), first = all.find((i) => drawable(i) && (i.idea || i.pic)), end = all.at(-1);
      if (first && end && first !== end && typeof first.id === "string" && !all.some((i) => i.again)) { end.again = first.id; const old = draft; draft = build({ ...old, steps: old.steps }); this.restage(old, draft); }
    }

    // every story ends on its key idea: when the model leaves the footer out, its recap sentence becomes the footer
    if (draft && !abort.signal.aborted && draft.steps.length && !draft.steps.some((s) => { const a = obj(s).add; return Array.isArray(a) && a.some((i) => obj(i).type === "footer"); })) {
      const said = String(obj(draft.steps.findLast((x) => !obj(x).bare && typeof obj(x).say === "string")).say ?? "").split(/(?<=[.!?])\s+/), lead = /^(recap|key idea|in short|so)\b\s*[:,—-]?\s*/i;
      const key = keyLine((said.find((x) => lead.test(x)) ?? said.at(-1) ?? "").replace(lead, ""));
      const step = { say: "That is the key idea.", add: [{ type: "footer", text: key }] }; // not the sentence again: replays and videos would say it twice
      if (key && draft.lesson.add(step)) draft.steps.push(step);
    }

    // Best fit: the story gets a design made for it (V3.04), kept in its header so it always looks the same afterwards.
    // A named style, or a look the learner taught the app (theme), is a choice of theirs and wins.
    // Before the layout brain: that one shortens words to fit the style's own cards, and a design makes room for them instead
    let designed = false;
    if (shown && draft && !r.style && !draft.theme && !abort.signal.aborted && draft.steps.length) {
      const plain = draft, header = obj(plain.header), made = await designFor({ header, steps: plain.steps as Obj[], ...(plain.shape && { shape: plain.shape }), seed: hashOf(plain.key), recent: this.recentDesigns(), ...this.tasted() });
      if (made && !abort.signal.aborted) { draft = build({ ...plain, header: { ...header, board: { ...obj(header.board), made } } }); this.restage(plain, draft); designed = true; }
    }

    // the layout brain: what goes where is planned and measured, and anything that collides is repaired before Play
    if (!designed && shown && draft && !abort.signal.aborted && draft.steps.length && !("motion" in STYLES[draft.lesson.style])) {
      const made = draft, planned = planLesson(made.steps as Record<string, unknown>[], (steps) => build({ ...made, steps }).lesson);
      if (planned.fixes.length) { const fixed: Diagram = { ...made, steps: planned.steps, lesson: planned.lesson }; this.restage(made, fixed); draft = fixed; }
    }

    if (shown && draft) {
      this.focus = { key: draft.key, page: 0 }; // handed over on its first page, whole and large
      const name = STYLES[draft.lesson.style].name, findings = [...reviewLesson(draft.lesson, draft.steps, name), ...(source ? offSource(draft.lesson, source, name) : []), ...(this.broken ? [{ kind: "broken-line" as const, where: name, detail: `${this.broken} lines repaired or lost` }] : [])];
      this.memory = learn(this.memory, findings, STYLES[draft.lesson.style].name);
      if (!abort.signal.aborted) reply.ready = true; // the preview is ready: Play it
      if (problem) this.messages.push({ role: "note", text: problem, error: true });
    } else {
      reply.text = problem || "I could not make that story. Try another brief.";
      reply.error = true;
    }
    const landed = shown && draft ? this.land(draft, reply, !abort.signal.aborted && !problem) : false; // CanvasSession compiles it into the document here
    this.busy = false; this.creative = false;
    this.save();
    this.changed();
    if (shown && draft && !abort.signal.aborted && landed) void this.paint(draft.key); // the pictures are drawn while the creator reads the preview
  }

  // ---- the points where a lesson is stored (V2.03C-U2 seams; CanvasSession overrides them) ----
  // the latest lesson, read once when a request starts
  protected requestBase(): Base | undefined { const d = this.diagrams.at(-1); return d && { key: d.key, items: d.lesson.items, style: d.lesson.style, held: d.held, row: d.row, y: d.y, theme: d.theme, shape: d.shape }; }
  protected headers(): unknown[] { return this.diagrams.map((d) => d.header); }
  // what the designer learned so far, and where it puts what this story teaches it
  protected tasted() { return { taste: this.memory.taste, learned: (taste: Taste) => { this.memory = { ...this.memory, taste }; } }; }
  // a story's own design, when it has one that may change (V3.04; CanvasSession answers these)
  designing = false;
  designed(_key?: string): Made | undefined { return undefined; }
  kept(_key?: string): boolean { return false; }
  keepDesign(_key?: string): void { /* no stored stories here */ }
  async redesign(_key?: string): Promise<boolean> { return false; }
  protected recentDesigns(): Made[] { return this.headers().slice(-6).flatMap((h) => cleanMade(obj(obj(h).board).made) ?? []); } // a new design keeps away from these
  protected nextRow() { return this.diagrams.length ? Math.max(...this.diagrams.map((d) => d.row)) + 1 : 0; }
  protected pickedStyle(): string | undefined { return this.chosen().at(-1)?.lesson.style; }
  // the first step of a story shows it: asked for explicitly (Create visual story), so it is drawn at once, never held.
  // (A lesson held by an older version stays held until drawn.) An edit of a lesson on the board redraws it there
  protected stage(draft: Diagram, latest: Base | undefined) {
    const i = latest ? this.diagrams.findIndex((d) => d.key === latest.key) : -1, edit = draft.previous.length && i >= 0;
    draft.held = edit ? this.diagrams[i].held : false;
    if (edit) this.diagrams[i] = draft; else this.diagrams.push(draft);
  }
  protected restage(made: Diagram, fixed: Diagram) { this.diagrams[this.diagrams.indexOf(made)] = fixed; }
  // the answer is complete (or not): Session already shows the draft as the lesson. false: nothing landed, no pictures
  protected land(draft: Diagram, reply: Msg, complete: boolean): boolean { return !!(draft && reply) || complete; }

  // The icon studio, in the time before Play: the lesson only said WHAT each card shows ("idea"); small batches of cards go to the
  // studio and each picture is put on its card as soon as it is drawn. A failed batch leaves its cards as they were (icon or motion).
  // The saved steps are patched in place, so a Play, a video or a reload shows the pictures too.
  protected async paint(key: string) {
    const lesson = () => this.diagrams.find((d) => d.key === key);
    const todo = () => [lesson()?.header, ...(lesson()?.steps ?? [])].flatMap((st) => (Array.isArray(obj(st).add) ? (obj(st).add as unknown[]) : [])).map(obj).filter((i) => drawable(i) && typeof i.id === "string" && typeof i.idea === "string" && i.idea && !i.pic);
    const url = this.opts.icons ?? this.opts.endpoint.replace(/[^/]*$/, "icons"), signal = (this.paintAbort = new AbortController()).signal;
    const title = lesson()?.lesson.shots[0]?.title ?? "";
    for (const failed = new Set<string>(); !signal.aborted; ) {
      const wanted = todo().filter((i) => !failed.has(String(i.id)));
      const known = wanted.filter((i) => recallIcon(this.memory, String(i.idea))); // drawn before, for this idea: no model call
      const batch = known.length ? known : wanted.slice(0, 3);
      if (!batch.length) break;
      let pics: Obj = {};
      if (known.length) pics = Object.fromEntries(known.map((i) => [String(i.id), recallIcon(this.memory, String(i.idea))]));
      else try {
        const res = await (this.opts.fetch ?? fetch)(url, { method: "POST", headers: { "content-type": "application/json" }, signal,
          body: JSON.stringify({ lesson: title, cards: batch.map((i) => ({ id: i.id, title: i.title ?? i.head, sub: i.sub, idea: i.idea })) }) });
        pics = res.ok ? obj(obj(await res.json().catch(() => null)).pics) : {};
      } catch { /* offline or stopped: the cards keep their icon or motion */ }
      if (signal.aborted) break;
      for (const i of batch) { if (Array.isArray(pics[String(i.id)])) { i.pic = pics[String(i.id)]; delete i.anim; delete i.icon; if (!known.length) this.memory = rememberIcon(this.memory, String(i.idea), i.pic as never); } else failed.add(String(i.id)); }
      const d = lesson();
      if (!d || !batch.some((i) => i.pic)) continue;
      while (this.busy && !signal.aborted) await wait(500, signal); // a Play in progress picks the pictures up from the steps; the board is rebuilt after it
      if (signal.aborted) break;
      const at = this.diagrams.indexOf(d);
      if (at >= 0) this.diagrams[at] = build({ ...d, steps: d.steps });
      this.save(); this.changed(); // redraw: the board is built again from the steps
    }
  }
  protected paintAbort?: AbortController;

  // a design the learner likes (a picture, or frames of a video, as data URLs): read by a vision model, kept in memory,
  // and every new lesson is drawn in it
  async reference(frames: string[], note = "") {
    if (!frames.length || this.busy) return;
    const abort = (this.abort = new AbortController());
    this.busy = true;
    this.messages.push({ role: "user", text: note.trim() || (frames.length > 1 ? "Use the design in this video." : "Use this design."), image: frames[0] });
    this.changed();
    const url = this.opts.reference ?? this.opts.endpoint.replace(/[^/]*$/, "reference");
    try {
      const res = await (this.opts.fetch ?? fetch)(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ frames, note }), signal: abort.signal });
      const data = obj(await res.json().catch(() => null)), design = res.ok ? cleanDesign(data.design) : undefined;
      if (!design) throw new Error(typeof data.error === "string" ? data.error : `The design reader is not available (${res.status}).`);
      this.memory = { ...this.memory, design };
      const style = design.style ? ` (${STYLES[design.style].name} layout)` : "";
      this.messages.push({ role: "note", text: `Design noted${style}: ${design.summary} New lessons will use it.` });
    } catch (e) {
      this.messages.push({ role: "note", text: abort.signal.aborted ? "Stopped." : e instanceof Error ? e.message : "I could not read that design.", error: true });
    }
    this.busy = false;
    this.save();
    this.changed();
  }

  // AC.05 R3: a step card again, with the example the learner typed. No AI call. A string: what to change in the example
  rerun = async (code: string, example: Example): Promise<StepCard | string> => {
    try {
      const res = await (this.opts.fetch ?? fetch)(this.opts.endpoint.replace(/[^/]*$/, "steps"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, example }) });
      const data = obj(await res.json().catch(() => null)), card = res.ok ? cleanSteps(data.steps) : undefined;
      return card ?? (typeof data.error === "string" ? data.error : "This example could not be run. Try again.");
    } catch { return "ARCHLOOM could not be reached. Check your connection and try again."; }
  };

  // POST the question and hand every complete JSON line to `line`
  private async read(body: unknown, signal: AbortSignal, line: (raw: unknown) => void, url = this.opts.endpoint) {
    const res = await (this.opts.fetch ?? fetch)(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    const take = (text: string) => {
      if (!text.trim()) return;
      try { line(JSON.parse(text)); } catch { // a broken line would lose a whole step (a card missing from the page): repair it, else count it
        const fixed = repairLine(text);
        if (url === this.opts.endpoint) this.broken++; // the board's review counts only its own lines
        if (fixed !== undefined) line(fixed);
      }
    };
    if (!res.ok) { line({ error: obj(await res.json().catch(() => null)).error ?? `The tutor is not available (${res.status}).` }); return; }
    if (!res.body?.getReader) { (await res.text()).split("\n").forEach(take); return; } // fetch without streaming (older React Native)
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + decoder.decode(value, { stream: true })).split("\n");
      buffer = lines.pop()!;
      lines.forEach(take);
    }
    take(buffer);
  }
}
