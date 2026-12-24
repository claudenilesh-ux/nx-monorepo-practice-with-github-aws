// A lesson as a film: when each sentence is said, when each shape appears, where the camera looks. Pure data built from
// a lesson's saved steps, so any moment can be drawn exactly (video export at any size and frame rate, frame by frame,
// with no screen recording) on any platform. Durations come from the spoken clips when there are any, else reading pace.
import { clipOf, sentences, slotsUsed, startBoard, type Item, type LayoutId, type PageShape } from "./board";
import { compileLesson, headStep, scriptOf } from "./compile";
import { SCENE_OWNER, type AnyCanvasDocument, type CanvasElement, type Frame } from "./document";
import type { Theme } from "./design";
import { after, fromShot, move, type El } from "./elements";
import { H, W } from "./shapes";

export type Rect = { x: number; y: number; w: number; h: number };
export type Clip = { text: string; start: number; end: number }; // one sentence, said and captioned from start to end (seconds)
export type FilmSource = { title: string; header: unknown; steps: unknown[]; previous?: Item[]; theme?: Theme; shape?: PageShape }; // shape: the board page shape (a video layout wins)
export type Film = {
  title: string; pages: (Rect & { paper?: string; glow?: string; wash?: string; keys?: string[] })[]; els: El[];
  born: Map<string, number>; // when each shape starts to appear
  clips: Clip[]; shots: { at: number; rect: Rect; frame?: string }[]; // shots: the page on screen from `at` on (no zooming: always a whole page); frame: its frame id (filmOf)
  duration: number;
  clip?: number; // V3.06: this story plays as one clip (clip.ts draws it)
};

export const APPEAR = 0.45, STAGGER = 0.07; // seconds a shape takes to appear, and between shapes of one step
export const GAP = 0.5, LEAD = 0.8, TAIL = 2.5, PAGE_GAP = 80; // pause after a sentence, before the first step, and on the last page at the end
// a sentence's time when it is not spoken: a slow pace a beginner can follow (about 140 words a minute)
export const WORD_SECONDS = 0.43;
export const readSeconds = (text: string) => Math.max(1.6, text.split(/\s+/).length * WORD_SECONDS);

// speech: seconds of the spoken clip for a sentence (undefined: not spoken, use reading pace)
// layout: the page laid out for a tall or wide video (see bestFilm)
export function film(src: FilmSource, speech: (text: string) => number | undefined = () => undefined, layout?: LayoutId): Film {
  if (clipOf(src.header) !== undefined) { // a clip is drawn from its document only: one pipeline
    const shape = layout ?? src.shape, c = compileLesson({ key: "clip", header: src.header, steps: src.steps, ...(src.previous && { previous: src.previous }), ...(src.theme && { theme: src.theme }), ...(shape && { shape }) });
    const made = c.ok ? filmOf({ format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] }, "clip", speech) : undefined;
    if (made) return { ...made, title: src.title };
  }
  const lesson = startBoard(src.header, src.previous ?? [], [], undefined, 12, src.theme, layout, slotsUsed([src.header, ...src.steps]), src.shape); // the whole lesson is known: a layout for its number of cards // a step on the header line is added here
  const pw = lesson.shots[0]?.w ?? W, at = (p: number) => p * (pw + PAGE_GAP);
  const born = new Map<string, number>(), clips: Clip[] = [], shots: Film["shots"] = [];
  let said = 0, t = 0;
  // shapes drawn since the last call: each page's shapes only grow, so ids (page + position) stay stable
  const fresh = () => lesson.shots.flatMap((shot, p) => fromShot(shot, `p${p}-`)).filter((e) => !born.has(e.id));
  const sentences = () => { const lines = lesson.shots.flatMap((s) => s.lines); const out = lines.slice(said).map((l) => l.text); said = lines.length; return out; };
  const page = (p: number): Rect => ({ x: at(p), y: 0, w: pw, h: lesson.shots[p].h ?? H });
  // the camera never zooms or crops: it shows the whole page being drawn, and slides to a new page when one opens
  const turn = (when: number) => { const r = page(lesson.shots.length - 1); if (shots.at(-1)!.rect.x !== r.x) shots.push({ at: when, rect: r }); };
  // the title and anything drawn before the first step show at once; the camera starts on the first page
  const first = sentences();
  fresh().forEach((e, i) => born.set(e.id, (first.length ? LEAD : 0) + (e.enter ? i * STAGGER : 0))); // scene pages: the headline comes in word by word
  shots.push({ at: 0, rect: page(0) });
  const tell = (lines: string[], shapes: number) => {
    lines = lines.filter((text) => text !== clips.at(-1)?.text); // a sentence repeated back to back is said once
    if (!lines.length) return;
    const start = t || LEAD;
    lines.forEach((text, i) => { const d = speech(text) ?? readSeconds(text), s = i ? t : start; clips.push({ text, start: s, end: s + d }); t = s + d + GAP; });
    t = Math.max(t, start + shapes * STAGGER + APPEAR + GAP); // every shape has finished appearing before the next step
  };
  if (first.length) { turn(LEAD); tell(first, born.size); }
  for (const step of src.steps) {
    if (!lesson.add(step)) continue;
    const lines = sentences(), start = t || LEAD, shapes = fresh();
    let next = start;
    shapes.forEach((e) => { born.set(e.id, next); next += after(e, STAGGER); });
    turn(start);
    tell(lines.length ? lines : [""], (next - start) / STAGGER);
  }
  const pages: Film["pages"] = lesson.shots.map((shot, p) => ({ ...page(p), ...(shot.paper && { paper: shot.paper }), ...(shot.glow && { glow: shot.glow }), ...(shot.wash && { wash: shot.wash }), ...(shot.keys && { keys: shot.keys }) }));
  const els = lesson.shots.flatMap((shot, p) => fromShot(shot, `p${p}-`).map((e) => move(e, at(p), 0)));
  return { title: src.title, pages, els, born, clips: clips.filter((c) => c.text), shots, duration: t + TAIL };
}

// ---- V2.03C-U2: a lesson as a film from the canonical document (G5) ----
// a lesson's export scope, in document order: its own elements; every element without `of` whose box meets one of its
// frames (whole, even when it crosses the frame's edge); every arrow or line without `of` tied to one of those.
// Elements of other lessons never
export function lessonScope(doc: AnyCanvasDocument, key: string): CanvasElement[] {
  const frames = doc.frames.filter((f) => f.lesson === key);
  const meets = (e: CanvasElement) => { const x1 = Math.min(e.x, e.x + e.w), x2 = Math.max(e.x, e.x + e.w), y1 = Math.min(e.y, e.y + e.h), y2 = Math.max(e.y, e.y + e.h); return frames.some((f) => x1 <= f.x + f.w && x2 >= f.x && y1 <= f.y + f.h && y2 >= f.y); };
  const inside = new Set(doc.elements.filter((e) => e.of?.[0] === key || (!e.of && meets(e))).map((e) => e.id));
  for (const e of doc.elements) if (!e.of && (e.type === "arrow" || e.type === "line") && ((e.start && inside.has(e.start)) || (e.end && inside.has(e.end)))) inside.add(e.id);
  return doc.elements.filter((e) => inside.has(e.id));
}

// lesson `key` as it is drawn now: its frames, the elements of its export scope (learner changes included, manual
// content shown from the start), and the timing film() gives its compiled steps. One pipeline for Play and export
export function filmOf(doc: AnyCanvasDocument, key: string, speech: (text: string) => number | undefined = () => undefined): Film | undefined {
  const l = doc.lessons.find((x) => x.key === key), frames = doc.frames.filter((f) => f.lesson === key);
  if (!l || !frames.length) return undefined;
  const els = lessonScope(doc, key), byId = new Map(els.map((e) => [e.id, e]));
  // Code Reel pages colour caption words (keys): not in the document, so read from the lesson's source when it rebuilds
  const clip = clipOf(l.header), lag = clip === undefined ? STAGGER : 0.02; // a clip brings the parts of an object in together
  const reel = clip === undefined && l.items.some((i) => i.type === "scene") ? scriptOf(doc, key) : undefined;
  const keys = reel && startBoard(reel.header, [], [], undefined, 12, reel.theme, undefined, slotsUsed([reel.header, ...reel.steps]), reel.shape);
  if (keys && reel) reel.steps.forEach((s) => keys.add(s));
  const pages: Film["pages"] = frames.map((f, p) => { const k = keys?.shots[p]?.keys; return { x: f.x, y: f.y, w: f.w, h: f.h, ...(f.paper && { paper: f.paper }), ...(f.glow && { glow: f.glow }), ...(f.wash && { wash: f.wash }), ...(k && { keys: k }) }; });
  // the furthest page a set of shapes reaches: a page's own furniture (`page<n>`, format 2 `scene:<frame id>`), else the
  // frame holding its centre
  let open = 0;
  const reach = (ids: string[]) => { for (const id of ids) { const e = byId.get(id); if (!e) continue; const o = e.of?.[1] ?? "", m = /^page(\d+)$/.exec(o), cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    const p = m ? Number(m[1]) : o.startsWith(SCENE_OWNER) ? frames.findIndex((f) => f.id === o.slice(SCENE_OWNER.length)) : frames.findIndex((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h); if (p > open && p < frames.length) open = p; } };
  const born = new Map<string, number>(), clips: Clip[] = [], shots: Film["shots"] = [];
  for (const e of els) if (e.of?.[0] !== key) born.set(e.id, 0); // the learner's own content is there throughout
  let t = 0;
  const rect = (p: number): Rect => ({ x: frames[p].x, y: frames[p].y, w: frames[p].w, h: frames[p].h });
  // format 2: by frame id, so two frames at one place stay two scenes (C2a T-M1-9); format 1: by place, as before
  const two = doc.format === 2, turn = (when: number) => { const r = rect(open), last = shots[shots.length - 1]; if (two ? last.frame !== frames[open].id : last.rect.x !== r.x || last.rect.y !== r.y) shots.push({ at: when, rect: r, frame: frames[open].id }); };
  const tell = (lines: string[], shapes: number) => { // as film()
    lines = lines.filter((text) => text !== clips.at(-1)?.text);
    if (!lines.length) return;
    const start = t || LEAD;
    lines.forEach((text, i) => { const d = speech(text) ?? readSeconds(text), s = i ? t : start; clips.push({ text, start: s, end: s + d }); t = s + d + GAP; });
    t = Math.max(t, start + shapes * lag + APPEAR + GAP);
  };
  const head = headStep(l), first = head ? sentences(head.say) : [];
  const intro = l.intro.filter((id) => byId.has(id));
  reach(intro);
  l.intro.forEach((id, i) => { const e = byId.get(id); if (e) born.set(id, (first.length ? LEAD : 0) + (e.enter ? i * lag : 0)); });
  shots.push({ at: 0, rect: rect(0), frame: frames[0].id });
  if (first.length) { turn(LEAD); tell(first, intro.length); }
  for (const step of l.steps.slice(head ? 1 : 0)) {
    const start = t || LEAD, shown = step.show.filter((id) => byId.has(id));
    let next = start;
    for (const id of shown) { born.set(id, next); next += after(byId.get(id) as El, lag); }
    reach(shown); turn(start);
    tell(sentences(step.say).length ? sentences(step.say) : [""], (next - start) / lag);
  }
  for (const e of els) if (!born.has(e.id)) born.set(e.id, 0);
  return holdScenes({ title: frames[0].title, pages, els, born, clips: clips.filter((c) => c.text), shots, duration: t + TAIL, ...(clip !== undefined && { clip }) }, frames);
}

// C2a §7.5 (R-2): a scene runs from its shot to the next one (the last to the film's end, TAIL included). A scene that
// requests more time (Frame.durationMs) than it takes holds its last state before the next shot: every later time moves
// by the hold. Transitions, reveals and narration keep their length (never compressed or cut). No request: unchanged
function holdScenes(f: Film, frames: Frame[]): Film {
  const want = new Map(frames.flatMap((fr) => (fr.durationMs ? [[fr.id, fr.durationMs / 1000] as const] : [])));
  const marks: [at: number, shift: number][] = [];
  let shift = 0;
  f.shots.forEach((s, i) => {
    const end = i + 1 < f.shots.length ? f.shots[i + 1].at : f.duration, need = want.get(s.frame ?? "");
    if (need !== undefined && need > end - s.at) { shift += need - (end - s.at); marks.push([end, shift]); }
  });
  if (!marks.length) return f;
  const later = (t: number) => { let d = 0; for (const [at, by] of marks) if (t >= at) d = by; return t + d; };
  return { ...f, born: new Map([...f.born].map(([id, t]) => [id, later(t)])), clips: f.clips.map((c) => ({ ...c, start: later(c.start), end: later(c.end) })), shots: f.shots.map((s) => ({ ...s, at: later(s.at) })), duration: later(f.duration) };
}

// C2a §7.5: the operation gate's cap on a story's effective length (new stories and changes that lengthen one). Not a
// document rule: stored stories over it stay valid and playable
export const STORY_MAX_SECONDS = 600;
export const storyTooLong = (doc: AnyCanvasDocument, key: string, speech?: (text: string) => number | undefined) => (filmOf(doc, key, speech)?.duration ?? 0) > STORY_MAX_SECONDS;

// the film whose pages fill a frame best: as drawn, laid out for portrait, or for landscape. aspect: width / height of
// the area the page is fitted into. Share of that area a page of aspect a fills: min(a, aspect) / max(a, aspect)
export function bestFilm(src: FilmSource, aspect: number, speech?: (text: string) => number | undefined): Film {
  const fill = (f: Film) => { const a = f.pages[0].w / f.pages[0].h; return Math.min(a, aspect) / Math.max(a, aspect); };
  return ([undefined, "portrait", "landscape"] as const).map((l) => film(src, speech, l)).reduce((a, b) => (fill(b) > fill(a) + 0.01 ? b : a));
}

const GLIDE = 0.9; // seconds a slide to the next page takes
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const mix = (a: Rect, b: Rect, k: number): Rect => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k });
const shotAt = (f: Film, t: number) => { let i = 0; while (i + 1 < f.shots.length && f.shots[i + 1].at <= t) i++; return i; };
const pageOf = (f: Film, r: Rect) => f.pages.findIndex((p) => p.x === r.x);
// scene pages (Spotlight stages, Code Reel scenes) change like motion design instead of sliding
export const isScene = (p?: { glow?: string; keys?: string[] }) => !!(p?.glow || p?.keys);
export const CUT = 0.8; // seconds a scene change takes
// the page on screen at time t: an eased slide from the previous page while a new one opens (scenes: no slide)
export function lookAt(f: Film, t: number): Rect {
  const i = shotAt(f, t), cur = f.shots[i], prev = f.shots[Math.max(0, i - 1)];
  if (!i || (isScene(f.pages[pageOf(f, prev.rect)]) && isScene(f.pages[pageOf(f, cur.rect)]))) return cur.rect;
  return mix(prev.rect, cur.rect, ease(Math.min(1, (t - cur.at) / GLIDE)));
}
// a scene change in progress at time t: the page leaving (from), the page arriving (to) and how far along (k, 0-1).
// Outside a change, or between pages that are not scenes, only `to` (the page on screen) and k = 1
export function sceneAt(f: Film, t: number): { from?: number; to: number; k: number } {
  const i = shotAt(f, t), to = pageOf(f, f.shots[i].rect), k = i ? (t - f.shots[i].at) / CUT : 1;
  if (!i || k >= 1) return { to, k: 1 };
  const from = pageOf(f, f.shots[i - 1].rect);
  return isScene(f.pages[from]) && isScene(f.pages[to]) ? { from, to, k: Math.max(0, k) } : { to, k: 1 };
}
// the sentence being said at time t (captions)
export const clipAt = (f: Film, t: number) => f.clips.find((c) => c.start <= t && t < c.end + GAP);

/** V3.03 D1: margin (world units) around drawn content exported as a picture. */
export const DRAWN_MARGIN = 40;
/** The moment (seconds) such a picture shows: every shape has finished appearing and animated pictures are filled in. At 0 nothing is. */
export const DRAWN_AT = 4.5;
/**
 * V3.03 D1: content drawn by hand, story or not, as a one-page finished film the PNG and PDF exporters draw unchanged:
 * the chosen elements (`ids`; all when omitted) on a page that is their bounding box plus a margin. Undefined when
 * nothing is chosen. Pure: the document is only read.
 */
export function drawnFilm(doc: AnyCanvasDocument, title: string, ids?: readonly string[]): Film | undefined {
  const pick = ids && new Set(ids), els = doc.elements.filter((e) => !pick || pick.has(e.id));
  if (!els.length) return undefined;
  // w and h can be negative (a shape drawn up or left), as lessonScope allows
  const x1 = Math.min(...els.map((e) => Math.min(e.x, e.x + e.w))), y1 = Math.min(...els.map((e) => Math.min(e.y, e.y + e.h)));
  const x2 = Math.max(...els.map((e) => Math.max(e.x, e.x + e.w))), y2 = Math.max(...els.map((e) => Math.max(e.y, e.y + e.h)));
  const page = { x: x1 - DRAWN_MARGIN, y: y1 - DRAWN_MARGIN, w: x2 - x1 + 2 * DRAWN_MARGIN, h: y2 - y1 + 2 * DRAWN_MARGIN };
  return { title, pages: [page], els, born: new Map(els.map((e) => [e.id, 0])), clips: [], shots: [{ at: 0, rect: page }], duration: DRAWN_AT };
}
