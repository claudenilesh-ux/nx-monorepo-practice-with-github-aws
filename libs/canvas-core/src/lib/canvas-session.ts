// V2.03C-U2: the Magic Canvas engine on the canonical document. CanvasSession keeps ONE authoritative CanvasDocument:
// an AI lesson is compiled once when it lands, humans and the AI change the same elements, one bounded history covers
// both, and Play and export are built from the document as drawn. Streaming, narration, memory, review and design are
// Session's, unchanged; its legacy `diagrams`/`edits` stay empty here (transitional subclass, retired in P5).
// Spec: docs/context/feature-specs/v2.03c-unified-canvas/u2-engine-on-document.spec.md (§2, §7 G1-G5).
import { drawable, startBoard, ownerOf, type Item } from "./board";
import type { Character } from "./character";
import { changedOwners, compileLesson, headStep, recompileLesson, recompileLesson2, sameScenes, scriptOf, unedited, type LessonSource } from "./compile";
import { canonical, LESSON_KEY, MADE_KEYS, parseAnyCanvasDocument, SURFACE_KEYS, parseCanvasDocument, parseCanvasDocument2, SCENE_OWNER, serializeAnyCanvasDocument, type AnyCanvasDocument, type CanvasDocument, type CanvasDocument2, type CanvasElement, type Frame, type Lesson, type MadeKey } from "./document";
import { RESET_KEYS, sceneOf, type Base as EditBase, type EditPlan } from "./edit-plan";
import { scopeGuard, type Authorised } from "./guard";
import { cleanMade, designFor, feedback } from "./designer";
import { applyOps, mustConfirm, type OpsReport } from "./ops";
import { detachEnds, fromShot, move, type El } from "./elements";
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
  return { ...doc, elements: doc.elements.filter((e) => !removed.has(e.id)).map((e) => detachEnds(e, (id) => removed.has(id))), frames: doc.frames.filter((f) => !gone(f.lesson)), lessons: doc.lessons.filter((l) => !gone(l.key)) };
}
type Page = Scene["pages"][number];
const pages = new WeakMap<Frame, Page>();
const pageOf = (f: Frame): Page => { let p = pages.get(f); if (!p) pages.set(f, (p = { x: f.x, y: f.y, w: f.w, h: f.h, title: f.title, key: f.lesson, ...(f.paper && { paper: f.paper }), ...(f.glow && { glow: f.glow }), ...(f.wash && { wash: f.wash }) })); return p; };

export type CanvasOptions = Options & { now?: () => number }; // now: seconds on the Whiteboard's clock (Play times)

// ---- C3.4: settled staging, revalidation and one logical save (03-c3-structured-ai-editing.spec.md rev 3, §4.6, §4.7) ----
export type SyncReason = "SAVING" | "IN_DOUBT" | "CONFLICT" | "REJECTED" | "ERROR";
/** The canvas DocumentSync as the session sees it: what the server last confirmed, or why that is not known now. */
export type SyncView = { ok: true; revision: number; text: string | null } | { ok: false; reason: SyncReason };
/** What the page tells the session for AI edits (it owns the sync, the route, the draft offer and the G5 role check). */
export interface EditHost {
  sync: { view(): SyncView; flushNow(): void; quiet(timeoutMs?: number): Promise<void> };
  identity(): { projectId: string; user: string };
  writable(): boolean;        // the route is a writable canvas
  draftPending(): boolean;    // a draft offer (B7) is unresolved
  access(): Promise<boolean>; // V-b: the existing focus revalidation, still Owner/Editor on a writable canvas
}
export type Applied = { ok: true; saved: true; revision: number } | { ok: true; saved: false; reason: SyncReason };
export type SettleReason = SyncReason | "DRAFT_PENDING" | "GENERATING" | "READ_ONLY" | "STAGED";
export type Settled = { ok: true; base: Omit<EditBase, "story"> } | { ok: false; reason: SettleReason };
export type Pre = { target: string; property: string; value: unknown };
export type Staged = { plan: EditPlan; authorised: Authorised; base: EditBase & { epoch: number }; preview: CanvasDocument2; report: OpsReport; lossDigest: string; pre: Pre[] };
export type StageState = "none" | "staged" | "stale" | "applying";
type Built = { ok: true; preview: CanvasDocument2; report: OpsReport; pre: Pre[] } | { ok: false; reason: string; at?: string };
type Stage = { staged: Staged; doc: AnyCanvasDocument; user: string; stale?: true };
const sha256 = async (text: string) => [...new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((x) => x.toString(16).padStart(2, "0")).join("");
const SETTLE_MS = 5000;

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
  private editHost?: EditHost;
  private planning?: { base: Omit<EditBase, "story">; epoch: number; doc: AnyCanvasDocument }; // captured by settle()
  private stagedEdit?: Stage;
  private applying = false;
  private stageSeq = 0; // every stage gets its own confirmation digest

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
  undo() { if (this.applying) return false; const d = this.history.undo(this.doc); if (d) this.restore(d); return !!d; }
  redo() { if (this.applying) return false; const d = this.history.redo(this.doc); if (d) this.restore(d); return !!d; }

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
    if (this.stagedEdit || this.applying) return; // C3.4: the board is read-only while a preview is staged or applied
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
      out.push(detachEnds(e, gone));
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
  protected headers() { return this.doc.lessons.map((l) => l.header); }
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
    if (this.editLocked) { reply.ready = false; delete reply.asks; this.messages.push({ role: "note", text: "An AI edit was open, so I left the board as it was. Ask again once it is applied or cancelled.", error: true }); return false; } // C3 §4.6: nothing lands during a staged edit or its save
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
      const joined = { ...this.doc, elements: [...this.doc.elements, ...c.elements], frames: [...this.doc.frames, ...c.frames], lessons: [...this.doc.lessons, c.lesson] };
      const parsed = two ? parseCanvasDocument2(joined) : parseCanvasDocument(joined);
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
    const cards = () => [script.src.header, ...script.src.steps].flatMap((st) => (Array.isArray(obj(st).add) ? (obj(st).add as unknown[]) : [])).map(obj).filter((i) => drawable(i) && typeof i.id === "string" && typeof i.idea === "string" && i.idea && !i.pic);
    const said = (i: Obj) => obj(script.src.steps.find((st) => (Array.isArray(obj(st).add) ? (obj(st).add as unknown[]) : []).includes(i))).say; // the caption beside it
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
          body: JSON.stringify({ lesson: title, cards: batch.map((i) => ({ id: i.id, title: i.title ?? i.head, sub: i.sub, say: said(i), idea: i.idea, ...(i.type === "scene" && { scene: true }) })) }) });
        pics = res.ok ? obj(obj(await res.json().catch(() => null)).pics) : {};
      } catch { /* offline or stopped: the cards keep their icon or motion */ }
      while ((this.busy || this.editLocked) && live()) await wait(500, signal); // a Play or a staged AI edit: the pictures land after it
      if (!live()) break;
      const ok = batch.filter((i) => Array.isArray(pics[String(i.id)]) && sameRefs(seen.get(String(i.id)) ?? [], this.cardRefs(key, String(i.id))));
      for (const i of batch) { failed.add(String(i.id)); if (Array.isArray(pics[String(i.id)]) && !ok.includes(i)) skipped.push(String(i.title ?? i.id)); }
      if (!ok.length) continue;
      for (const i of ok) { i.pic = pics[String(i.id)]; delete i.anim; delete i.icon; if (!known.length) this.memory = rememberIcon(this.memory, String(i.idea), i.pic as never); }
      const doc = this.doc, owners = ok.map((i) => String(i.id)), returning = script.src.steps.flatMap((st) => (Array.isArray(obj(st).add) ? (obj(st).add as unknown[]) : [])).map(obj).filter((i) => typeof i.again === "string" && owners.includes(i.again)).map((i) => String(i.id)); // scenes where a drawn object comes back
      const r = doc.format === 2 ? recompileLesson2(doc, key, script.src, [...owners, ...returning], { scenes: sameScenes(doc, key) }) : recompileLesson(doc, key, script.src, [...owners, ...returning]);
      if (!r.ok) { this.report(`paint-${key}`, `The pictures could not be added (${(r as { reason: string }).reason}). The cards keep their icons.`); break; }
      this.commit(share(this.doc, r.document));
      for (const id of [...owners, ...returning]) seen.set(id, this.cardRefs(key, id)); // a returning drawing changed its scene too: ours, not the creator's edit
    }
    if (skipped.length) { this.messages.push({ role: "note", text: `You changed ${skipped.join(", ")} while its picture was being drawn, so it keeps your version.` }); this.changed(false); }
    if (this.script === script) this.script = undefined; // G3: the run is over
  }

  // ---- the story's own design (V3.04) ----
  private keptDesign = "";
  designed(key = this.doc.lessons.at(-1)?.key) { const l = this.lesson(key); return l && !l.theme && !l.held ? cleanMade(obj(obj(l.header).board).made) : undefined; }
  kept(key?: string) { const made = this.designed(key); return !!made && json(made) === this.keptDesign; }
  // Keep: the design stays as it is, and what it is made of becomes likelier in the next stories
  keepDesign(key?: string) {
    const made = this.designed(key); if (!made || this.kept(key)) return;
    this.memory = { ...this.memory, taste: feedback(this.memory.taste ?? {}, made, 1) }; this.keptDesign = json(made); this.save(); this.changed(false);
  }
  // New design: the same words, pictures and links drawn another way. One undo step; false when nothing changed
  async redesign(key = this.doc.lessons.at(-1)?.key): Promise<boolean> {
    const l = this.lesson(key), made = this.designed(key), src = key !== undefined && made && scriptOf(this.doc, key);
    if (!l || !made || !src || key === undefined || this.busy || this.editLocked || this.designing || this.script?.key === key) return false; // script: its pictures are still being drawn, in the old design
    this.designing = true; this.changed(false);
    const say = (text: string, error = false) => { this.messages.push({ role: "note", text, ...(error && { error }) }); };
    try {
      this.memory = { ...this.memory, taste: feedback(this.memory.taste ?? {}, made, -1) };
      const header = obj(src.header), board = obj(header.board), next = await designFor({ header, steps: src.steps as Obj[], ...(src.shape && { shape: src.shape }), seed: Date.now(), recent: [...this.recentDesigns(), made], ...this.tasted() });
      if (this.busy || this.editLocked || this.lesson(key) !== l) { say("The board changed while I was designing, so I left it as it was. Try again."); return false; }
      if (!next) { say("I could not find another good design for this story, so I kept this one."); return false; }
      const { key: _, ...rest } = src, to = { ...rest, header: { ...header, board: { ...board, made: next } } }, doc = this.doc;
      const r = doc.format === 2 ? recompileLesson2(doc, key, to, undefined, { scenes: sameScenes(doc, key), named: doc.elements.filter((e) => e.of?.[0] === key).map((e) => e.id) }) : recompileLesson(doc, key, to);
      if (!r.ok) { say(`I could not redraw this story (${(r as { reason: string }).reason}). Nothing on the board changed.`, true); return false; }
      if (r.replaced.length) say(`The new design replaced your changes to ${r.replaced.length} shape${r.replaced.length > 1 ? "s" : ""} of this story. Undo brings them back.`);
      this.commit(share(doc, r.document)); return true;
    } finally { this.designing = false; this.save(); this.changed(false); }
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
    if (this.editLocked) return; // a staged AI edit or its save window: no other story may land meanwhile (C3 §4.6)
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
  // ---- characters: the same document, save, history and versions as the board ----
  get characters(): readonly Character[] { return this.doc.characters ?? []; }
  /** False when nothing changed: locked by an AI edit, or a character the document contract refuses. */
  setCharacters(characters: Character[]): boolean {
    if (this.editLocked || json(characters) === json(this.characters)) return false;
    const next = { ...this.doc, characters }, parsed = parseAnyCanvasDocument(next);
    if (!parsed.ok) return false;
    this.commit(share(this.doc, parsed.document)); return true;
  }
  /** Undo and redo in the character screen: only while the next step is a character change, never a board change. */
  get canUndoCharacters() { const d = this.history.last; return !this.editLocked && !!d && json(d.characters) !== json(this.doc.characters); }
  get canRedoCharacters() { const d = this.history.next; return !this.editLocked && !!d && json(d.characters) !== json(this.doc.characters); }

  // Clear canvas: everything drawn (characters are not on the canvas), one undoable entry (the host confirms first; its control is U5)
  clearCanvas() {
    if (this.busy) return;
    this.epoch++; this.script = undefined; this.paintAbort?.abort(); this.focus = undefined;
    this.commit({ ...emptyOf(this.doc.format), ...(this.doc.characters && { characters: this.doc.characters }) }); this.save();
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
    clearTimeout(this.saveTimer); this.saveTimer = undefined;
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

  // ---- C3.4: settled staging (§4.6, §4.7). The host attaches its sync; without it nothing is ever settled ----
  attachEdits(host: EditHost | undefined) { this.editHost = host; }
  /** The server has confirmed exactly this document (its last acknowledged text is this one's), as settle() reads it. */
  savedAs(doc: AnyCanvasDocument): boolean {
    const v = this.editHost?.sync.view();
    if (!v?.ok || v.text === null) return false;
    try { return serializeAnyCanvasDocument(doc) === v.text; } catch { return false; }
  }
  get stageState(): StageState { return this.applying ? "applying" : !this.stagedEdit ? "none" : this.isStale(this.stagedEdit) ? "stale" : "staged"; }
  get staged(): Staged | undefined { return this.stagedEdit?.staged; }
  /** Read-only board: a preview is staged (or stale) or being applied. */
  get editLocked() { return !!this.stagedEdit || this.applying; }

  /** Planning: a settled document and its base (one server confirmation). Nothing is sent or discarded when unsettled. */
  async settle(timeoutMs = SETTLE_MS): Promise<Settled> {
    const r = await this.settledFor(timeoutMs);
    this.planning = r.ok ? { base: r.base, epoch: r.epoch, doc: r.doc } : undefined;
    return r.ok ? { ok: true, base: r.base } : r;
  }
  // own: the stage being applied or revalidated is not "another stage" (Apply is never refused for its own stage)
  private async settledFor(timeoutMs: number, own?: Stage): Promise<(Settled & { ok: false }) | { ok: true; base: Omit<EditBase, "story">; epoch: number; doc: AnyCanvasDocument }> {
    const h = this.editHost;
    const blocked = (): SettleReason | undefined => !h || !h.writable() || this.blocked.canvas ? "READ_ONLY" : this.generating || this.busy ? "GENERATING"
      : h.draftPending() ? "DRAFT_PENDING" : this.stagedEdit && this.stagedEdit !== own ? "STAGED" : this.applying ? "SAVING" : undefined;
    const early = blocked();
    if (early || !h) return { ok: false, reason: early ?? "READ_ONLY" };
    if (this.saveTimer) this.save(); // the queued 400 ms store write goes now
    h.sync.flushNow();               // and the 1.5 s autosave does not wait
    await h.sync.quiet(timeoutMs);
    const late = blocked();
    if (late) return { ok: false, reason: late };
    const v = h.sync.view();
    if (v.ok === false) return v;
    const doc = this.doc, epoch = this.epoch;
    let text: string;
    try { text = serializeAnyCanvasDocument(doc); } catch { return { ok: false, reason: "ERROR" }; }
    if (v.text === null || text !== v.text) return { ok: false, reason: "SAVING" }; // an edit not yet confirmed
    // revision and hash from the same confirmation: a newer revision is never attached to an older document
    return { ok: true, base: { projectId: h.identity().projectId, revision: v.revision, documentHash: await sha256(v.text) }, epoch, doc };
  }
  private isStale(s: Stage) {
    if (s.stale || s.staged.base.epoch !== this.epoch || s.doc !== this.doc) return true;
    const v = this.editHost?.sync.view();
    return !!v?.ok && v.revision !== s.staged.base.revision;
  }
  // applyOps on the current document, then the independent guard; `pre` records every property the result depends on
  private build(doc: AnyCanvasDocument, plan: EditPlan, authorised: Authorised): Built {
    const r = applyOps(doc, plan);
    if (r.ok === false) return r;
    const before = doc as CanvasDocument2, g = scopeGuard(before, r.document, authorised);
    if (g.ok === false) return g;
    const { ok: _ok, document: preview, ...report } = r, pre: Pre[] = [];
    const add = (target: string, a: object | undefined, b: object | undefined, changedOnly = false) => {
      for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
        const was = (a as Obj | undefined)?.[k] ?? null, now = (b as Obj | undefined)?.[k] ?? null;
        if (k === "edited") { // per key: another key's override arriving meanwhile is no dependency
          const ea = (was ?? []) as string[], eb = (now ?? []) as string[];
          for (const x of new Set([...ea, ...eb])) if (!b || ea.includes(x) !== eb.includes(x)) pre.push({ target, property: `edited:${x}`, value: ea.includes(x) });
          continue;
        }
        if (!changedOnly || json(was) !== json(now)) {
          pre.push({ target, property: k, value: was });
          // a recompile keeps a member's override (compile.ts reconcile), and a removal deletes one: whether this key was overridden is read too
          if (k !== "made") pre.push({ target, property: `edited:${k}`, value: (((a as Obj | undefined)?.edited ?? []) as string[]).includes(k) });
        }
      }
    };
    // only what the result writes on a kept element (what the ops read is recorded below); a retired one takes every value
    for (const id of report.changed.elements) { const a = before.elements.find((e) => e.id === id); if (a) { const b = preview.elements.find((e) => e.id === id); add(id, a, b, !!b); } }
    // a scene is in the report when its elements changed too: only the frame keys the result writes are preconditions here
    // (what the ops read is recorded below), so an unrelated change to the same frame keeps the preview (V-e)
    for (const id of report.changed.scenes) { const a = before.frames.find((f) => f.id === id); if (a) add(id, a, preview.frames.find((f) => f.id === id), true); } // a new scene's frame has no earlier value
    for (const f of before.frames) if (f.lesson === plan.base.story && !preview.frames.some((g) => g.id === f.id)) add(f.id, f, undefined); // a removed scene: every value it takes with it
    // what each op reads, changed or not: a target already at its value now must still be there at revalidation (V-e)
    const key = plan.base.story, la = before.lessons.find((l) => l.key === key), lb = preview.lessons.find((l) => l.key === key);
    const story = before.frames.filter((f) => f.lesson === key), reads = (target: string, keys: readonly string[]) => {
      const t = (before.elements.find((e) => e.id === target) ?? before.frames.find((f) => f.id === target)) as Obj | undefined;
      if (t) for (const k of keys) { pre.push({ target, property: k, value: t[k] ?? null }); pre.push({ target, property: `edited:${k}`, value: ((t.edited ?? []) as string[]).includes(k) }); }
    };
    // a scene target reads what ops.ts elementsOf writes: the story's own and learner elements of the scene, no picture
    // parts, and only the selection when the scope has one (Codex PR 66 delta review)
    const picked = !("story" in plan.scope) && plan.scope.elements ? new Set(plan.scope.elements) : undefined;
    let source = false;
    for (const o of plan.ops) {
      if (o.op === "setStyle" || o.op === "resetToGenerated") {
        const keys: readonly string[] = o.op === "setStyle" ? Object.keys(o.style) : o.keys ?? RESET_KEYS;
        const styled = o.op === "setStyle" || keys.some((k) => !SURFACE_KEYS.includes(k as never)); // a surface-only reset reads its frame, not the scene's elements
        const ids = "elements" in o.target ? o.target.elements : [o.target.scene, ...(styled ? before.elements.filter((e) => (e.of ? e.of[0] === key && !e.of[2] : true) && sceneOf(e, story) === (o.target as { scene: string }).scene && (!picked || picked.has(e.id))).map((e) => e.id) : [])];
        for (const id of ids) reads(id, keys);
        if (o.op === "resetToGenerated") { // the generated value comes from the story source and the scene's theme (ops.ts reset)
          source = true;
          for (const sc of new Set(ids.flatMap((id) => { const e = before.elements.find((x) => x.id === id); return e ? sceneOf(e, story) ?? [] : story.some((f) => f.id === id) ? [id] : []; }))) reads(sc, ["theme"]);
        }
      } else if (o.op === "setDuration") reads(o.scene, ["durationMs"]);
      else if (o.op === "setSceneSurface") reads(o.scene, Object.keys(o.surface));
      else if (o.op === "setSceneTheme") reads(o.scene, ["theme"]);
      else source = true; // text, narration, story theme and structural ops read the story's source
    }
    for (const k of ["items", "steps", "theme"] as const) if (la && (source || json(la[k]) !== json(lb?.[k]))) pre.push({ target: key, property: k, value: la[k] ?? null }); // meaning ops read the source
    return { ok: true, preview, report, pre };
  }
  private async staging(doc: AnyCanvasDocument, plan: EditPlan, authorised: Authorised): Promise<{ ok: true; staged: Staged } | { ok: false; reason: string; at?: string }> {
    const b = this.build(doc, plan, authorised);
    if (b.ok === false) return b;
    let text: string;
    try { text = serializeAnyCanvasDocument(b.preview); } catch { return { ok: false, reason: "INVALID_RESULT" }; }
    // CR-4 + coordinator 2026-12-14: a confirmation binds to this exact stage (losses, base, preview), so any new stage
    // (revalidation included) voids it even when its losses read the same
    const digest = await sha256(JSON.stringify(canonical({ losses: b.report.losses, base: plan.base, preview: await sha256(text), stage: ++this.stageSeq })));
    return { ok: true, staged: { plan, authorised, base: { ...plan.base, epoch: this.epoch }, preview: b.preview, report: b.report, lossDigest: digest, pre: b.pre } };
  }

  /** Planning → Staged: only for the base settle() captured, on the same document; a late or cancelled answer is dropped. */
  async stageOps(plan: EditPlan, authorised: Authorised): Promise<{ ok: true; staged: Staged } | { ok: false; reason: string; at?: string }> {
    const p = this.planning, h = this.editHost;
    if (!p || !h) return { ok: false, reason: "NOT_PLANNING" };
    const same = () => this.planning === p && p.epoch === this.epoch && p.doc === this.doc;
    if (!same()) { this.planning = undefined; return { ok: false, reason: "STALE" }; }
    const b = plan.base;
    if (b.projectId !== p.base.projectId || b.revision !== p.base.revision || b.documentHash !== p.base.documentHash) return { ok: false, reason: "BASE_MISMATCH" };
    if (authorised.projectId !== b.projectId || authorised.story !== b.story) return { ok: false, reason: "OUT_OF_SCOPE" };
    const r = await this.staging(this.doc, plan, authorised);
    if (!same()) { if (this.planning === p) this.planning = undefined; return { ok: false, reason: "STALE" }; }
    this.planning = undefined;
    if (r.ok === false) return r;
    this.stagedEdit = { staged: r.staged, doc: this.doc, user: h.identity().user };
    this.changed(false);
    return r;
  }

  /**
   * Staged → Saving: settled again on exactly the staged base, then one history entry and one logical save. `ok` means
   * applied on this board; `saved` says whether the server confirmed it. A 409 or a rejection is applied but never saved.
   */
  async applyStaged(confirm?: string): Promise<Applied | { ok: false; reason: "STALE" | "NOTHING_STAGED" | "CONFIRMATION_REQUIRED" | "NOT_SETTLED" }> {
    const s = this.stagedEdit, h = this.editHost;
    if (!s || !h || this.applying) return { ok: false, reason: "NOTHING_STAGED" };
    if (this.isStale(s)) { s.stale = true; return { ok: false, reason: "STALE" }; }
    if (mustConfirm(s.staged.report.losses) && confirm !== s.staged.lossDigest) return { ok: false, reason: "CONFIRMATION_REQUIRED" };
    const r = await this.settledFor(SETTLE_MS, s);
    if (this.stagedEdit !== s) return { ok: false, reason: "NOTHING_STAGED" }; // cancelled meanwhile
    if (r.ok === false) return { ok: false, reason: "NOT_SETTLED" };
    const base = s.staged.base;
    if (r.base.revision !== base.revision || r.base.documentHash !== base.documentHash || r.doc !== s.doc || r.epoch !== base.epoch || this.doc !== s.doc) { s.stale = true; return { ok: false, reason: "STALE" }; }
    this.stagedEdit = undefined; this.applying = true;
    try {
      this.commit(share(this.doc, s.staged.preview)); // one history entry
      this.save(); h.sync.flushNow();                 // one content text, one operationId, sent now
      await h.sync.quiet();                           // read-only until 200 or 409 (in-doubt resends are the same save)
    } finally { this.applying = false; this.changed(false); }
    const v = h.sync.view(); // a local apply is not a save: only the server's own confirmation is
    return "reason" in v ? { ok: true, saved: false, reason: v.reason } : { ok: true, saved: true, revision: v.revision };
  }

  /** Stale → Staged (V-a..V-f) or → Idle. The old plan is never re-run on changed values. */
  async revalidate(): Promise<{ ok: true; staged: Staged } | { ok: false; reason: string; at?: string }> {
    const s = this.stagedEdit, h = this.editHost;
    if (!s || !h || this.applying) return { ok: false, reason: "NOTHING_STAGED" };
    const { plan, authorised } = s.staged, key = plan.base.story;
    const drop = (reason: string) => { if (this.stagedEdit === s) { this.stagedEdit = undefined; this.changed(false); } return { ok: false as const, reason }; };
    const who = h.identity();
    if (who.projectId !== plan.base.projectId || who.user !== s.user || !this.doc.lessons.some((l) => l.key === key)) return drop("IDENTITY_CHANGED"); // V-a
    if (!(await h.access())) return drop("ACCESS_LOST"); // V-b
    if (this.stagedEdit !== s) return { ok: false, reason: "NOTHING_STAGED" };
    const r = await this.settledFor(SETTLE_MS, s); // V-c
    if (this.stagedEdit !== s) return { ok: false, reason: "NOTHING_STAGED" };
    if (r.ok === false) return { ok: false, reason: "NOT_SETTLED" };
    if (r.doc.format !== 2) return drop("IDENTITY_CHANGED");
    const where = this.targetsMoved(r.doc, plan, authorised); // V-d
    if (where) return drop(where);
    if (s.staged.pre.some((p) => !this.holds(r.doc as CanvasDocument2, key, p))) return drop("VALUES_CHANGED"); // V-e
    const next = await this.staging(r.doc, { ...plan, base: { ...plan.base, revision: r.base.revision, documentHash: r.base.documentHash } }, authorised); // V-f
    if (this.stagedEdit !== s) return { ok: false, reason: "NOTHING_STAGED" };
    if (next.ok === false) return drop(next.reason);
    if (r.doc !== this.doc || r.epoch !== this.epoch) return { ok: false, reason: "NOT_SETTLED" }; // changed while checking: still stale
    this.stagedEdit = { staged: next.staged, doc: r.doc, user: who.user }; // a new digest: an earlier confirmation is void
    this.changed(false);
    return next;
  }
  // V-d: every target still exists in the story and lies inside the scope captured at submit
  private targetsMoved(doc: CanvasDocument2, plan: EditPlan, a: Authorised): "TARGET_GONE" | "OUT_OF_SCOPE" | undefined {
    const key = plan.base.story, frames = doc.frames.filter((f) => f.lesson === key), story = "story" in a.scope;
    const scenes = story ? undefined : new Set((a.scope as { scenes: string[] }).scenes), picked = !story && "elements" in a.scope && a.scope.elements ? new Set(a.scope.elements) : undefined;
    const ids = new Set<string>(), sceneIds = new Set<string>(scenes), items = new Set<string>();
    for (const op of plan.ops) {
      if ("target" in op) { if ("scene" in op.target) sceneIds.add(op.target.scene); else op.target.elements.forEach((id) => ids.add(id)); }
      if ("scene" in op) sceneIds.add(op.scene);
      if (op.op === "setText") items.add(op.item);
    }
    picked?.forEach((id) => ids.add(id));
    for (const id of sceneIds) { if (!frames.some((f) => f.id === id)) return "TARGET_GONE"; if (scenes && !scenes.has(id)) return "OUT_OF_SCOPE"; }
    for (const id of ids) {
      const e = doc.elements.find((x) => x.id === id);
      if (!e || (e.of && e.of[0] !== key)) return "TARGET_GONE"; // a learner's own element (no owner) is placed by its scene
      const at = sceneOf(e, frames);
      if (!at || (scenes && !scenes.has(at)) || (picked && !picked.has(id))) return "OUT_OF_SCOPE";
    }
    const l = doc.lessons.find((x) => x.key === key);
    // the footer is not a lesson item: it exists while its text rows do (as scopeSummary and setText read it)
    for (const o of items) if (o === "footer" ? !doc.elements.some((e) => e.of?.[0] === key && e.of[1] === "footer" && e.type === "text") : !l?.items.some((i) => ownerOf(i) === o)) return "TARGET_GONE";
    return undefined;
  }
  // V-e: one recorded value still holds (elements, then frames, then the story entry; ids are unique per document)
  private holds(doc: CanvasDocument2, key: string, p: Pre): boolean {
    const t = (doc.elements.find((e) => e.id === p.target) ?? doc.frames.find((f) => f.id === p.target) ?? (p.target === key ? doc.lessons.find((l) => l.key === key) : undefined)) as Obj | undefined;
    if (!t) return false;
    if (p.property.startsWith("edited:")) return ((t.edited ?? []) as string[]).includes(p.property.slice(7)) === p.value; // one key's override flag
    return json(t[p.property] ?? null) === json(p.value);
  }
  /** Staged, Stale or Planning → Idle. Nothing was written, so nothing is sent. */
  cancelStaged() { this.planning = undefined; if (this.stagedEdit) { this.stagedEdit = undefined; this.changed(false); } }
}
