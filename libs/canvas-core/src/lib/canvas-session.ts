// V2.03C-U2: the Magic Canvas engine on the canonical document. CanvasSession keeps ONE authoritative CanvasDocument:
// an AI lesson is compiled once when it lands, humans and the AI change the same elements, one bounded history covers
// both, and Play and export are built from the document as drawn. Streaming, narration, memory, review and design are
// Session's, unchanged; its legacy `diagrams`/`edits` stay empty here (transitional subclass, retired in P5).
// Spec: docs/context/feature-specs/v2.03c-unified-canvas/u2-engine-on-document.spec.md (§2, §7 G1-G5).
import { startBoard, ownerOf, type Item } from "./board";
import { changedOwners, compileLesson, headStep, recompileLesson, recompileLesson2, sameScenes, scriptOf, unedited, type LessonSource } from "./compile";
import { canonical, LESSON_KEY, MADE_KEYS, parseAnyCanvasDocument, parseCanvasDocument, parseCanvasDocument2, SCENE_OWNER, serializeAnyCanvasDocument, type AnyCanvasDocument, type CanvasDocument, type CanvasElement, type Frame, type Lesson, type MadeKey } from "./document";
import { fromShot, move, type El } from "./elements";
import { History } from "./history";
import { loadMemory, recallIcon, rememberIcon } from "./memory";
import { readMessages, Session, type Base, type Diagram, type DrawnLesson, type Msg, type Options, type Scene, type StoryRequest } from "./session";
import { H, W } from "./shapes";
import { filmOf, lessonScope, type FilmSource } from "./timeline";

export const EMPTY_DOCUMENT: CanvasDocument = { format: 1, elements: [], frames: [], lessons: [] };
// C2a.4: the session works in the format of the document it was given (server-authoritative) and never converts it
const emptyOf = (format: AnyCanvasDocument["format"]): AnyCanvasDocument => ({ ...EMPTY_DOCUMENT, format }) as AnyCanvasDocument;
const GAP_Y = 160, PAGE_GAP_X = 80;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const json = (v: unknown) => JSON.stringify(canonical(v));
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done) => { const t = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(t); done(); }); });
// G2: what a request or a picture was based on: the session epoch and the (immutable) objects it read
type Stamp = { epoch: number; refs: object[] };
const sameStamp = (a: Stamp, b: Stamp) => a.epoch === b.epoch && a.refs.length === b.refs.length && a.refs.every((r, i) => r === b.refs[i]);
const sameRefs = (a: object[], b: object[]) => a.length === b.length && a.every((r, i) => r === b[i]);
const without = (e: CanvasElement, keys: (keyof CanvasElement)[]): CanvasElement => { const c = { ...e }; for (const k of keys) delete c[k]; return c; };
// arrows and lines let go of ends that are gone (their ports go with them)
const detach = (e: CanvasElement, gone: (id: string) => boolean): CanvasElement => {
  const cut = (["start", "end"] as const).filter((k) => e[k] !== undefined && gone(e[k] as string));
  if (!cut.length) return e;
  const c = without(e, cut.flatMap((k) => [k, k === "start" ? "startPort" : "endPort"] as (keyof CanvasElement)[]));
  const edited = c.edited?.filter((k) => c[k] !== undefined); // S1: `edited` names only keys the element still has
  return edited?.length === c.edited?.length ? c : edited?.length ? { ...c, edited } : without(c, ["edited"]);
};
// C2a S1 (format 2): an element the compiler made records the MADE_KEYS the user changed (sorted union, only keys it
// still has); a learner's own element never carries `edited`
// Returns `e` itself whenever nothing changes (structural sharing: no-op edits, history cost and G2 stamps rely on it).
function recordEdits(e: CanvasElement, was: CanvasElement | undefined): CanvasElement {
  if (e === was) return e;
  if (!was?.of) return e.edited === undefined ? e : without(e, ["edited"]);
  const changed = MADE_KEYS.filter((k) => json(e[k]) !== json(was[k]));
  const keys = [...new Set<MadeKey>([...(was.edited ?? []), ...changed])].filter((k) => e[k] !== undefined).sort();
  if (keys.length === (e.edited?.length ?? 0) && keys.every((k, i) => e.edited?.[i] === k)) return e;
  return keys.length ? { ...e, edited: keys } : without(e, ["edited"]);
}
// a parsed result keeps every object that did not change (structural sharing: history cost and G2 stamps rely on it)
function share<D extends AnyCanvasDocument>(prev: AnyCanvasDocument, next: D): D {
  const reuse = <T extends object>(olds: T[], news: T[], id: (x: T) => string) => { const m = new Map(olds.map((o) => [id(o), o])); return news.map((n) => { const o = m.get(id(n)); return o && json(o) === json(n) ? o : n; }); };
  return { ...next, elements: reuse(prev.elements, next.elements, (e) => e.id), frames: reuse(prev.frames, next.frames, (f) => f.id), lessons: reuse(prev.lessons, next.lessons, (l) => l.key) };
}
// a document without these lessons: their frames, entries and elements; arrows tied to those elements let go
function dropLessons<D extends AnyCanvasDocument>(doc: D, gone: (key: string) => boolean): D {
  const removed = new Set(doc.elements.filter((e) => e.of && gone(e.of[0])).map((e) => e.id));
  return { ...doc, elements: doc.elements.filter((e) => !removed.has(e.id)).map((e) => detach(e, (id) => removed.has(id))), frames: doc.frames.filter((f) => !gone(f.lesson)), lessons: doc.lessons.filter((l) => !gone(l.key)) };
}
type Page = Scene["pages"][number];
const pages = new WeakMap<Frame, Page>();
const pageOf = (f: Frame): Page => { let p = pages.get(f); if (!p) pages.set(f, (p = { x: f.x, y: f.y, w: f.w, h: f.h, title: f.title, key: f.lesson, ...(f.paper && { paper: f.paper }), ...(f.glow && { glow: f.glow }), ...(f.wash && { wash: f.wash }) })); return p; };

export type CanvasOptions = Options & { now?: () => number }; // now: seconds on the Whiteboard's clock (Play times)

export class CanvasSession extends Session {
  doc: AnyCanvasDocument = EMPTY_DOCUMENT;
  readonly history = new History<AnyCanvasDocument>();
  // Play in place: when each element of the playing lesson appears (seconds on `now`; Infinity: not yet)
  playing?: { key: string; born: Map<string, number> };
  // G1: what could not be read (the saved text is left as it was and is not written over until recover())
  loadError: { canvas?: string; chat?: string } = {};
  private blocked = { canvas: false, chat: false };
  private epoch = 0;                 // G2: raised by undo, redo, removal, clear, Stop and document replacement
  private generating = false;        // an AI answer is being streamed (not a Play or an export)
  private pending?: AnyCanvasDocument;  // a checkpoint taken at pointer down: recorded by the first edit that changes something
  private checked?: AnyCanvasDocument;  // the entry that checkpoint became (discard() drops only that one)
  private preview?: Diagram;         // the answer being streamed: drawn on top, never in the document
  private previewOf?: string;        // the lesson the preview redraws (an edit)
  private base?: { key?: string; stamp: Stamp };
  private script?: { key: string; src: LessonSource }; // G3: the landed source, for the picture run only
  private counters = new Map<string, number>(); // G4: the highest identity counter ever seen per lesson key
  private keys = new Set<string>();             // G4: every lesson key ever used in this session
  private sceneCache?: { v: number; scene: Scene };
  private saveTimer?: ReturnType<typeof setTimeout>;
  private reported = new Set<string>();
  private now: () => number;

  constructor(opts: CanvasOptions) {
    super(opts);
    this.now = opts.now ?? (() => (globalThis.performance?.now() ?? Date.now()) / 1000);
  }

  private lesson(key?: string) { return key === undefined ? undefined : this.doc.lessons.find((l) => l.key === key); }
  private framesOf(key: string) { return this.doc.frames.filter((f) => f.lesson === key); }
  private styleOf(l: Lesson) { return startBoard(l.header, [], [], undefined, 12, l.theme, undefined, undefined, l.shape).style; }
  private stampOf(key?: string): Stamp {
    const l = this.lesson(key);
    return { epoch: this.epoch, refs: l ? [l, ...this.framesOf(l.key), ...this.doc.elements.filter((e) => e.of?.[0] === l.key)] : [] };
  }
  private cardRefs(key: string, id: string) { return this.doc.elements.filter((e) => e.of?.[0] === key && e.of[1] === id); }
  private track(d: AnyCanvasDocument) { for (const l of d.lessons) { this.keys.add(l.key); this.counters.set(l.key, Math.max(this.counters.get(l.key) ?? 0, l.next)); } }
  // a restored snapshot never takes a counter back (ids issued since are never issued again); the snapshot itself is not changed
  private raise(d: AnyCanvasDocument): AnyCanvasDocument {
    if (!d.lessons.some((l) => l.next < (this.counters.get(l.key) ?? 0))) return d;
    return { ...d, lessons: d.lessons.map((l) => { const n = this.counters.get(l.key) ?? 0; return l.next < n ? { ...l, next: n } : l; }) };
  }
  private report(kind: string, text: string) { if (this.reported.has(kind)) return; this.reported.add(kind); this.messages.push({ role: "note", text, error: true }); this.changed(false); }
  private queueSave() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 400); }
  // the one way the document changes with a history entry
  private commit(next: AnyCanvasDocument) {
    if (next === this.doc) return;
    this.history.push(this.doc); this.pending = this.checked = undefined;
    this.doc = next; this.track(next); this.queueSave(); this.changed();
  }
  // a change without an entry of its own (a held lesson shown); the snapshots keep their own objects
  private replace(next: AnyCanvasDocument) { this.doc = next; this.track(next); this.queueSave(); this.changed(); }
  private restore(d: AnyCanvasDocument) {
    this.pending = this.checked = undefined; this.epoch++; this.script = undefined; this.paintAbort?.abort();
    this.doc = this.raise(d); this.track(this.doc); this.queueSave(); this.changed();
  }

  // ---- history (one for human and AI changes) ----
  checkpoint() { this.pending = this.doc; }
  discard() { if (this.checked && this.history.last === this.checked) this.history.drop(); this.checked = undefined; }
  undo() { const d = this.history.undo(this.doc); if (d) this.restore(d); return !!d; }
  redo() { const d = this.history.redo(this.doc); if (d) this.restore(d); return !!d; }

  // ---- scene: a projection of the document (no copies), plus the preview being streamed ----
  scene(): Scene {
    const v = this.getVersion();
    if (this.sceneCache?.v === v) return this.sceneCache.scene;
    const held = new Set(this.doc.lessons.filter((l) => l.held).map((l) => l.key)), p = this.preview && !this.preview.held ? this.preview : undefined;
    const hidden = (k?: string) => k !== undefined && (held.has(k) || (!!p && k === this.previewOf));
    const scene: Scene = { pages: this.doc.frames.filter((f) => !hidden(f.lesson)).map(pageOf), els: held.size || p ? this.doc.elements.filter((e) => !hidden(e.of?.[0])) : this.doc.elements };
    const previewPages: Page[] = [];
    if (p) {
      const at = this.previewOf !== undefined ? this.framesOf(this.previewOf)[0] : undefined, y = at?.y ?? this.below() ?? 0, els: El[] = [];
      p.lesson.shots.reduce((x, shot, i) => {
        const page: Page = { x, y, w: shot.w ?? W, h: shot.h ?? H, title: shot.title, key: p.key, ...(shot.paper && { paper: shot.paper }), ...(shot.glow && { glow: shot.glow }), ...(shot.wash && { wash: shot.wash }) };
        previewPages.push(page); els.push(...fromShot(shot, `${p.key}p${i}-`).map((e) => move(e, x, y)));
        return x + page.w + PAGE_GAP_X;
      }, at?.x ?? 0);
      scene.pages = [...scene.pages, ...previewPages]; scene.els = [...scene.els, ...els];
    }
    const f = this.focus, list = f && (f.key === p?.key ? previewPages : this.framesOf(f.key).map(pageOf)), page = f && list?.[f.page];
    if (f && page) scene.focus = this.focusIn(page, f.rect);
    this.sceneCache = { v, scene };
    return scene;
  }
  // under everything in the document, held lessons included, so a lesson never lands on top of anything
  protected below(): number | undefined {
    const ends = [...this.doc.frames.map((f) => f.y + f.h), ...this.doc.elements.map((e) => Math.max(e.y, e.y + e.h))];
    return ends.length ? Math.max(...ends) + GAP_Y : undefined;
  }

  // ---- edits: the Whiteboard's whole list, normalized once here to the U1 §3 rules ----
  edit(els: El[]) {
    const prev = this.doc, before = new Map(prev.elements.map((e) => [e.id, e])), shown = new Set(this.scene().els.map((e) => e.id));
    const given = els.filter((e) => before.has(e.id) || !this.preview || !e.id.startsWith(`${this.preview.key}p`)) as CanvasElement[]; // the preview is not the learner's
    const ids = new Set(given.map((e) => e.id)), kept = prev.elements.filter((e) => !shown.has(e.id) && !ids.has(e.id)); // held lessons: not on screen, kept as they are
    const removed = new Set(prev.elements.filter((e) => shown.has(e.id) && !ids.has(e.id)).map((e) => e.id));
    for (const e of given) if (e.type === "arrow" && [e.start, e.end].some((id) => id && removed.has(id) && before.get(id)?.type === "node")) removed.add(e.id); // a node takes its connections
    const exists = new Set([...ids, ...kept.map((e) => e.id)]), gone = (id: string) => removed.has(id) || !exists.has(id);
    const out: CanvasElement[] = [];
    for (let e of given) {
      if (removed.has(e.id)) continue;
      const was = before.get(e.id);
      if (was) { if (e.of !== was.of || e.made !== was.made) e = { ...without(e, ["of", "made"]), ...(was.of && { of: was.of }), ...(was.made && { made: was.made }) }; } // only the compiler sets `of`
      else if (e.of || e.made) e = without(e, ["of", "made", "start", "end", "startPort", "endPort"]); // a copy of the AI's shape is the learner's own
      if (prev.format === 2) e = recordEdits(e, was); else if (e.edited) e = without(e, ["edited"]); // S1; format 1 has no `edited`
      out.push(detach(e, gone));
    }
    out.push(...kept);
    const lessons = removed.size ? prev.lessons.map((l) => {
      const intro = l.intro.filter((id) => !removed.has(id)), steps = l.steps.map((s) => (s.show.some((id) => removed.has(id)) ? { ...s, show: s.show.filter((id) => !removed.has(id)) } : s));
      return intro.length === l.intro.length && steps.every((s, i) => s === l.steps[i]) ? l : { ...l, intro, steps };
    }) : prev.lessons;
    if (out.length === prev.elements.length && out.every((e, i) => e === prev.elements[i]) && lessons.every((l, i) => l === prev.lessons[i])) return;
    if (this.pending) { this.history.push(this.pending); this.checked = this.pending; this.pending = undefined; }
    this.doc = { ...prev, elements: out, lessons };
    this.queueSave(); this.changed(false);
  }

  // ---- what the AI is told (U2-Q4): the lesson's items, without those whose elements were all deleted ----
  lessonItems(key: string): Item[] {
    const l = this.lesson(key), owners = new Set(this.doc.elements.flatMap((e) => (e.of?.[0] === key ? [e.of[1]] : [])));
    return l ? l.items.filter((i) => owners.has(ownerOf(i))) : [];
  }

  // ---- Session's seams ----
  protected requestBase(): Base | undefined {
    const l = this.doc.lessons.at(-1);
    this.base = { key: l?.key, stamp: this.stampOf(l?.key) }; // G2: what this request is based on
    this.generating = true;
    if (!l) return undefined;
    return { key: l.key, items: this.lessonItems(l.key), style: this.styleOf(l), held: l.held, row: 0, y: this.framesOf(l.key)[0]?.y, ...(l.theme && { theme: l.theme }), ...(l.shape && { shape: l.shape }) };
  }
  protected nextRow() { return 0; }
  protected pickedStyle() { const l = this.lesson(this.chosenKeys().at(-1)); return l && this.styleOf(l); }
  protected stage(draft: Diagram, latest: Base | undefined) {
    const edit = !!(draft.previous.length && latest && this.lesson(latest.key));
    draft.held = edit ? this.lesson(latest?.key)?.held : false; // C1: a story is asked for explicitly, so never held
    this.preview = draft; this.previewOf = edit ? latest?.key : undefined;
  }
  protected restage(made: Diagram, fixed: Diagram) { if (this.preview === made) this.preview = fixed; }
  // the answer lands: compiled once into the document (one history entry), or nothing changes
  protected land(draft: Diagram, reply: Msg, complete: boolean): boolean {
    const edit = this.previewOf, base = this.base;
    this.preview = this.previewOf = this.base = undefined;
    if (!complete) return false; // Stop or a broken stream: a partial lesson is never a result
    const fail = (text: string) => { reply.ready = false; delete reply.asks; this.messages.push({ role: "note", text, error: true }); return false; };
    if (!base || base.stamp.epoch !== this.epoch || (edit !== undefined && !sameStamp(base.stamp, this.stampOf(edit)))) return fail("The board changed while I was answering, so I left it as it was. Ask again to redraw it.");
    const src: Omit<LessonSource, "key"> = { header: draft.header, steps: draft.steps, previous: draft.previous, ...(draft.theme && { theme: draft.theme }), ...(draft.shape && { shape: draft.shape }), ...(draft.held !== undefined && { held: !!draft.held }) };
    let key: string, next: AnyCanvasDocument;
    if (edit !== undefined) {
      const old = this.lesson(edit) as Lesson, first = this.framesOf(edit)[0], fresh = compileLesson({ ...src, key: edit }, { x: first?.x ?? 0, y: first?.y ?? 0 }, this.doc.format === 2 ? { frames: this.framesOf(edit) } : undefined);
      // AI edit targets: owners whose items changed, and the footer and page furniture where the new drawing differs
      const madeOf = (els: CanvasElement[], o: string) => els.filter((e) => e.of?.[0] === edit && e.of[1] === o).map((e) => e.made);
      const furniture = fresh.ok ? [...new Set([...this.doc.elements, ...fresh.elements].flatMap((e) => (e.of?.[0] === edit && (e.of[1] === "footer" || /^page\d+$/.test(e.of[1]) || e.of[1].startsWith(SCENE_OWNER)) ? [e.of[1]] : [])))].filter((o) => json(madeOf(this.doc.elements, o)) !== json(madeOf(fresh.elements, o))) : [];
      const targets = [...changedOwners(old.items, draft.lesson.items), ...furniture], doc = this.doc;
      // format 2: the same scenes in place (§7.2); a changed page count cannot state a verified map and is refused until C3
      const r = doc.format === 2 ? recompileLesson2(doc, edit, src, targets, { scenes: sameScenes(doc, edit) }) : recompileLesson(doc, edit, src, targets);
      if (!r.ok) return fail(`I could not update the lesson (${(r as { reason: string }).reason}). Nothing on the board changed.`);
      key = edit; next = share(this.doc, r.document);
      if (r.replaced.length) this.messages.push({ role: "note", text: `The new version replaced your changes to ${r.replaced.length} shape${r.replaced.length > 1 ? "s" : ""} of this lesson. Undo brings them back.` });
    } else {
      key = draft.key;
      for (let n = 1; this.keys.has(key) || !LESSON_KEY.test(key); n++) key = (Date.now() + n).toString(36); // never a key used before
      const two = this.doc.format === 2, c = compileLesson({ ...src, key }, { x: 0, y: this.below() ?? 0 }, two ? {} : undefined);
      if (!c.ok) return fail(`I could not place this lesson (${(c as { reason: string }).reason}). Nothing on the board changed.`);
      const joined = { elements: [...this.doc.elements, ...c.elements], frames: [...this.doc.frames, ...c.frames], lessons: [...this.doc.lessons, c.lesson] };
      const parsed = two ? parseCanvasDocument2({ format: 2, ...joined }) : parseCanvasDocument({ format: 1, ...joined });
      if (!parsed.ok) return fail(`I could not place this lesson (${(parsed as { reason: string }).reason}). Nothing on the board changed.`);
      next = share(this.doc, parsed.document);
    }
    reply.lesson = key;
    if (this.focus?.key === draft.key) this.focus = { ...this.focus, key };
    this.commit(next);
    this.script = { key, src: { ...src, key } };
    return true;
  }

  // ---- pictures (the icon studio) batch by batch, each on its own cards only (G2, G3) ----
  protected async paint(key: string) {
    const script = this.script?.key === key ? this.script : undefined, l = this.lesson(key);
    if (!script || !l) return;
    const url = this.opts.icons ?? this.opts.endpoint.replace(/[^/]*$/, "icons"), signal = (this.paintAbort = new AbortController()).signal;
    const title = this.framesOf(key)[0]?.title ?? "", epoch = this.epoch, skipped: string[] = [];
    const cards = () => [script.src.header, ...script.src.steps].flatMap((st) => (Array.isArray(obj(st).add) ? (obj(st).add as unknown[]) : [])).map(obj).filter((i) => i.type === "box" && typeof i.id === "string" && typeof i.idea === "string" && i.idea && !i.pic);
    const seen = new Map(cards().map((i) => [String(i.id), this.cardRefs(key, String(i.id))])); // each card as painting began
    const live = () => this.script === script && this.epoch === epoch && !signal.aborted;
    for (const failed = new Set<string>(); live(); ) {
      const wanted = cards().filter((i) => !failed.has(String(i.id)) && !this.lesson(key)?.pictures.includes(String(i.id)));
      const known = wanted.filter((i) => recallIcon(this.memory, String(i.idea)));
      const batch = known.length ? known : wanted.slice(0, 3);
      if (!batch.length) break;
      let pics: Obj = {};
      if (known.length) pics = Object.fromEntries(known.map((i) => [String(i.id), recallIcon(this.memory, String(i.idea))]));
      else try {
        const res = await (this.opts.fetch ?? fetch)(url, { method: "POST", headers: { "content-type": "application/json" }, signal,
          body: JSON.stringify({ lesson: title, cards: batch.map((i) => ({ id: i.id, title: i.title, sub: i.sub, idea: i.idea })) }) });
        pics = res.ok ? obj(obj(await res.json().catch(() => null)).pics) : {};
      } catch { /* offline or stopped: the cards keep their icon or motion */ }
      while (this.busy && live()) await wait(500, signal); // a Play in progress: the pictures land after it
      if (!live()) break;
      const ok = batch.filter((i) => Array.isArray(pics[String(i.id)]) && sameRefs(seen.get(String(i.id)) ?? [], this.cardRefs(key, String(i.id))));
      for (const i of batch) { failed.add(String(i.id)); if (Array.isArray(pics[String(i.id)]) && !ok.includes(i)) skipped.push(String(i.title ?? i.id)); }
      if (!ok.length) continue;
      for (const i of ok) { i.pic = pics[String(i.id)]; delete i.anim; delete i.icon; if (!known.length) this.memory = rememberIcon(this.memory, String(i.idea), i.pic as never); }
      const doc = this.doc, owners = ok.map((i) => String(i.id));
      const r = doc.format === 2 ? recompileLesson2(doc, key, script.src, owners, { scenes: sameScenes(doc, key) }) : recompileLesson(doc, key, script.src, owners);
      if (!r.ok) { this.report(`paint-${key}`, `The pictures could not be added (${(r as { reason: string }).reason}). The cards keep their icons.`); break; }
      this.commit(share(this.doc, r.document));
      for (const i of ok) seen.set(String(i.id), this.cardRefs(key, String(i.id)));
    }
    if (skipped.length) { this.messages.push({ role: "note", text: `You changed ${skipped.join(", ")} while its picture was being drawn, so it keeps your version.` }); this.changed(false); }
    if (this.script === script) this.script = undefined; // G3: the run is over
  }

  // ---- lessons on the board ----
  private chosenKeys(keys = this.picked) { const c = this.doc.lessons.filter((l) => keys.includes(l.key)).map((l) => l.key); return c.length ? c : this.doc.lessons.slice(-1).map((l) => l.key); }
  get lessons() { return this.doc.lessons.map((l) => ({ key: l.key, title: this.framesOf(l.key)[0]?.title ?? "Lesson" })); }
  get canReplay() { return !this.busy && this.doc.lessons.length > 0; }
  held(key?: string) { return !!this.lesson(key)?.held; }
  private source(key: string): FilmSource | undefined { const s = scriptOf(this.doc, key); return s && { title: this.framesOf(key)[0]?.title ?? "Lesson", header: s.header, steps: s.steps, ...(s.theme && { theme: s.theme }), ...(s.shape && { shape: s.shape }) }; }
  get latestLesson() { const l = this.busy ? undefined : this.doc.lessons.at(-1); return l && this.source(l.key); }
  get pickedLessons() { return this.busy ? [] : this.chosenKeys().flatMap((k) => this.source(k) ?? []); }
  // Fit to video: only for a lesson proven unedited with no manual content in its scope (G5); else not offered
  fitSource(key: string, doc = this.doc): FilmSource | undefined {
    const s = unedited(doc, key);
    return s && !lessonScope(doc, key).some((e) => !e.of) ? { title: doc.frames.find((f) => f.lesson === key)?.title ?? "Lesson", header: s.header, steps: s.steps, ...(s.theme && { theme: s.theme }), ...(s.shape && { shape: s.shape }) } : undefined;
  }
  // export as drawn (G5): the lesson's film from this document; never writes it, never asks the AI
  protected exportSources(): DrawnLesson[] {
    const doc = this.doc;
    return this.chosenKeys().map((key) => { const fit = this.fitSource(key, doc); return { title: doc.frames.find((f) => f.lesson === key)?.title ?? "Lesson", film: (speech?: (text: string) => number | undefined) => filmOf(doc, key, speech) as NonNullable<ReturnType<typeof filmOf>>, ...(fit && { fit }) }; });
  }
  private unhold(keys: string[]) {
    if (!keys.some((k) => this.lesson(k)?.held)) return;
    this.replace({ ...this.doc, lessons: this.doc.lessons.map((l) => (keys.includes(l.key) && l.held ? { ...l, held: false } : l)) });
  }
  draw(key = this.doc.lessons.findLast((l) => l.held)?.key) {
    const l = this.lesson(key);
    if (!l?.held) return;
    this.unhold([l.key]);
    if (this.framesOf(l.key).length > 1 && !this.busy) return void this.replay([l.key]);
    this.focus = { key: l.key, page: 0 }; this.changed();
  }
  // Play in place (U0-A): the same ids appear again on the film's timing, the camera follows its pages, and everything
  // else (other lessons, the learner's own content, learner changes) stays as it is
  async replay(keys = this.picked) {
    const list = this.chosenKeys(keys);
    if (!list.length || this.busy) return;
    this.unhold(list);
    const abort = (this.abort = new AbortController());
    this.busy = true; this.paused = false;
    try { for (const k of list) if (!abort.signal.aborted) await this.playLesson(k, abort.signal); }
    finally { this.playing = undefined; this.busy = false; this.paused = false; this.changed(); }
  }
  private async playLesson(key: string, signal: AbortSignal) {
    const doc = this.doc, l = this.lesson(key), f = filmOf(doc, key);
    if (!l || !f) return;
    const born = new Map(doc.elements.filter((e) => e.of?.[0] === key).map((e) => [e.id, Infinity]));
    this.playing = { key, born };
    const frames = this.framesOf(key), pageAt = (t: number) => { let s = f.shots[0]; for (const x of f.shots) if (x.at <= t) s = x; return Math.max(0, frames.findIndex((fr) => fr.x === s.rect.x && fr.y === s.rect.y)); };
    const show = (ids: string[]) => { const known = ids.filter((id) => f.born.has(id)), t0 = this.now(), start = Math.min(...known.map((id) => f.born.get(id) as number)); for (const id of known) born.set(id, t0 + (f.born.get(id) as number) - start); return start; };
    show(l.intro); this.focus = { key, page: 0 }; this.changed();
    const head = headStep(l);
    if (head) await this.hold(head.say, signal);
    for (const step of l.steps.slice(head ? 1 : 0)) {
      if (signal.aborted) break;
      const start = step.show.length ? show(step.show) : undefined;
      if (start !== undefined && Number.isFinite(start)) this.focus = { key, page: pageAt(start) };
      this.changed();
      await this.hold(step.say, signal);
    }
    this.focus = { key, page: 0 }; this.changed();
    await this.tick(1500, signal);
  }
  async createStory(r: StoryRequest) {
    try { await super.createStory(r); } finally { this.generating = false; }
  }
  // removal at once, also while an answer streams: the answer is stopped (Stop's abort) and can never land, since the
  // epoch moves on (G2); a Play or an export finishes first. Undo brings the lesson back, never the stopped answer
  removeLessons(keys: string[]) {
    if (!keys.length || (this.busy && !this.generating)) return;
    const gone = new Set(keys);
    if (!this.doc.lessons.some((l) => gone.has(l.key))) return;
    if (this.generating) { this.stop(); this.messages.push({ role: "note", text: "I stopped answering because the lesson was removed." }); }
    if (this.script && gone.has(this.script.key)) { this.script = undefined; this.paintAbort?.abort(); }
    this.picked = this.picked.filter((k) => !gone.has(k));
    this.epoch++; this.commit(dropLessons(this.doc, (k) => gone.has(k))); this.save();
  }
  // Clear: the chat and every lesson; the learner's drawings and the architecture stay (MR5)
  clear() {
    this.stop(); this.paintAbort?.abort(); this.messages = []; this.focus = undefined; this.picked = [];
    this.commit(dropLessons(this.doc, () => true)); this.save(); this.changed();
  }
  // Clear canvas: everything, one undoable entry (the host confirms first; its control is U5)
  clearCanvas() {
    if (this.busy) return;
    this.epoch++; this.script = undefined; this.paintAbort?.abort(); this.focus = undefined;
    this.commit(emptyOf(this.doc.format)); this.save();
  }
  stop() { super.stop(); this.epoch++; this.script = undefined; }

  // ---- persistence: the host's Store, under this engine's own keys; never the legacy format (G1) ----
  private async readKey(key: string): Promise<{ text: string | null } | { error: string }> {
    try { return { text: await (this.opts.store as NonNullable<Options["store"]>).getItem(key) }; } catch (e) { return { error: `READ_FAILED${e instanceof Error && e.message ? `: ${e.message}` : ""}` }; }
  }
  async load() {
    const { store, storeKey = "tutor" } = this.opts;
    if (!store) return;
    this.memory = await loadMemory(store, `${storeKey}.memory`);
    this.loadError = {}; this.blocked = { canvas: false, chat: false };
    const chat = await this.readKey(`${storeKey}.chat`);
    if ("error" in chat) { this.loadError.chat = chat.error; this.blocked.chat = true; }
    else if (chat.text !== null) {
      try { this.messages = readMessages(obj(JSON.parse(chat.text)).messages); } catch { this.loadError.chat = "INVALID_JSON"; this.blocked.chat = true; }
    }
    let doc: AnyCanvasDocument = EMPTY_DOCUMENT;
    const canvas = await this.readKey(`${storeKey}.canvas`);
    if ("error" in canvas) this.loadError.canvas = canvas.error;
    else if (canvas.text !== null) {
      let value: unknown;
      try { value = JSON.parse(canvas.text); } catch { this.loadError.canvas = "INVALID_JSON"; }
      if (!this.loadError.canvas) { const r = parseAnyCanvasDocument(value); if (r.ok) doc = r.document; else this.loadError.canvas = `${(r as { reason: string }).reason} at ${(r as { at: string }).at}`; }
    }
    if (this.loadError.canvas) { this.blocked.canvas = true; this.messages.push({ role: "note", text: `Your saved canvas could not be opened (${this.loadError.canvas}). It is kept exactly as it was, and nothing is saved over it until it is recovered.`, error: true }); }
    this.history.clear(); this.pending = this.checked = undefined; this.epoch++; this.script = undefined;
    this.doc = doc; this.track(doc);
    const last = doc.lessons.at(-1);
    this.focus = last && { key: last.key, page: this.framesOf(last.key).length - 1 };
    this.changed();
  }
  // the host's explicit, authorized recovery from a load error: start from an empty canvas (or `doc`) and save again
  recover(doc: AnyCanvasDocument = EMPTY_DOCUMENT) {
    const parsed = parseAnyCanvasDocument(doc);
    if (!parsed.ok) return false;
    this.blocked.canvas = false; delete this.loadError.canvas;
    this.history.clear(); this.pending = this.checked = undefined; this.epoch++; this.script = undefined;
    this.doc = parsed.document; this.track(this.doc); this.save(); this.changed();
    return true;
  }
  get saveBlocked() { return this.blocked.canvas; }
  protected save() {
    clearTimeout(this.saveTimer);
    const { store, storeKey = "tutor" } = this.opts;
    if (!store) return;
    const write = (key: string, value: string) => {
      const failed = () => this.report(`write-${key}`, "Your work could not be saved to this device's storage. Your last saved copy is kept.");
      try { const r = store.setItem(key, value); if (r && typeof (r as Promise<void>).then === "function") (r as Promise<void>).catch(failed); } catch { failed(); }
    };
    if (!this.blocked.chat) write(`${storeKey}.chat`, JSON.stringify({ messages: this.savedMessages() }));
    write(`${storeKey}.memory`, JSON.stringify(this.memory));
    if (this.blocked.canvas) return;
    let text: string;
    try { text = serializeAnyCanvasDocument(this.doc); } catch (e) { return this.report("canvas-invalid", `The canvas was not saved (${e instanceof Error ? e.message : "invalid"}). Your last saved copy is kept.`); }
    this.reported.delete("canvas-invalid");
    write(`${storeKey}.canvas`, text);
  }
}
