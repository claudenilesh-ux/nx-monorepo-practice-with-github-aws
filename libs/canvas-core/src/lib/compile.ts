// V2.03C-U1: lessons into the canonical canvas document. compileLesson draws a lesson once with today's builder
// (startBoard + fromShot) and gives every element a stable id `<key>:<n>`, its owner (`of`) and fingerprint (`made`).
// recompileLesson rebuilds a lesson after a change (an AI edit, a painted picture, a restyle) and keeps the id of every
// element that genuinely survives, inside the owners the change targets; everything else on the canvas is untouched.
// Spec: u1-canvas-document-contract.spec.md §2 and §11 (A1, A4, A6).
import { detachEnds, fromShot, move, type El } from "./elements";
import { H, W, type Icon } from "./shapes";
import { ownerOf, slotsUsed, startBoard, STYLES, type Item, type PageShape, type PicPart } from "./board";
import type { Theme } from "./design";
import {
  canonical, fingerprint, LESSON_KEY, parseCanvasDocument, parseCanvasDocument2, SCENE_OWNER, STYLE_KEYS,
  type AnyCanvasDocument, type CanvasDocument, type CanvasDocument2, type CanvasElement, type Frame, type Lesson,
} from "./document";

export const PAGE_GAP_X = 80; // a lesson's pages run right with this gap, as on today's canvas (Session.aiScene)
export type LessonSource = { key: string; header: unknown; steps: unknown[]; previous?: Item[]; theme?: Theme; shape?: PageShape; held?: boolean };
// format-2 refusals (C2a contract §6, §7.2): new content may not use a reserved item id; a scene map must fit the pages and
// name this lesson's frames once each; kept scenes keep their untargeted content; ambiguous membership and edits that
// reach outside the stated scope are refused, never guessed
type SceneReason = "RESERVED_ITEM_ID" | "SCENE_MAP_MISMATCH" | "SCENE_MAP_INVALID" | "SCENE_THEME_MISMATCH" | "SCENE_MEMBERSHIP_CHANGED" | "SCENE_MEMBERSHIP_AMBIGUOUS" | "SCOPE_WIDENS" | "REPLACE_REQUIRED";
export type Compiled =
  | { ok: true; lesson: Lesson; elements: CanvasElement[]; frames: Frame[]; dropped: number } // dropped: steps the builder refused, as today
  | { ok: false; reason: "INVALID_KEY" | "REPLAY_NOT_EXACT" | SceneReason };
export type Recompiled<D extends AnyCanvasDocument = CanvasDocument> =
  | { ok: true; document: D; issued: string[]; retired: string[]; replaced: string[]; detached: string[]; dropped: number; reset?: string[] } // reset (format 2, any scene map, C3.0 F5): retired scenes whose requested duration, scene theme or user surface is not carried
  | { ok: false; reason: "UNKNOWN_LESSON" | "REPLAY_NOT_EXACT" | "INVALID_RESULT" | SceneReason; at?: string };
// format 2: one entry per compiled page, in page order: the id of a frame of this lesson that page continues, or null for
// a new scene (fresh counter id). scope: the scene ids an operation may change; named: element ids it names explicitly
export type SceneMap = (string | null)[];
// replace: explicit full-story replacement (every entry null, every owner targeted); a map that keeps no scene is refused
// without it (REPLACE_REQUIRED), so an all-null map is never a side effect of an ordinary edit (contract rev 3 §7.2)
export type ScenePlan = { scenes: SceneMap; scope?: string[]; named?: string[]; replace?: true };
// format-2 compile options: the frames the pages continue (ids, requested durations, scene themes, user surfaces)
export type SceneSpec = { frames?: Keep[] };
type Keep = Pick<Frame, "id"> & Partial<Pick<Frame, "title" | "durationMs" | "theme" | "edited" | "paper" | "glow" | "wash">>;

type Part = { tmp: string; el: El; owner: string; pic: boolean; furn?: true }; // furn: the page's own furniture (never an item named page<n>)
type Built = { parts: Part[]; intro: string[]; steps: { say: string; show: string[] }[]; items: Item[]; frames: Frame[]; dropped: number };
const PAGE = /^page\d+$/;
// a value the build guarantees (every part has a final id and an owner): a miss is a compiler bug, never bad input
const got = <V>(m: Map<string, V>, k: string): V => { const v = m.get(k); if (v === undefined) throw new Error(`compile: nothing for ${k}`); return v; };

// the lesson as today's builder draws it, with positional temporary ids `p<page>-<n>`; undefined when adding the steps
// one at a time does not end in exactly the final drawing (an element changed after it appeared): fail closed
function build(src: LessonSource, origin: { x: number; y: number }): Built | undefined {
  const lesson = startBoard(src.header, src.previous ?? [], [], undefined, 12, src.theme, undefined, src.steps.length ? slotsUsed([src.header, ...src.steps]) : undefined, src.shape);
  const seen = new Map<string, string>();
  let exact = true, said = 0, dropped = 0;
  const fresh = () => {
    const out: string[] = [];
    lesson.shots.forEach((shot, p) => { for (const e of fromShot(shot, `p${p}-`)) { const j = JSON.stringify(e), was = seen.get(e.id); if (was === undefined) { seen.set(e.id, j); out.push(e.id); } else if (was !== j) exact = false; } });
    return out;
  };
  const say = () => { const lines = lesson.shots.flatMap((s) => s.lines), text = lines.slice(said).map((l) => l.text).join(" "); said = lines.length; return text; };
  const intro = fresh(), steps: Built["steps"] = [], head = say();
  if (head) steps.push({ say: head, show: [] }); // a step the model put on the header line: drawn with the title, as film() shows it
  for (const step of src.steps) { if (lesson.add(step)) steps.push({ say: say(), show: fresh() }); else dropped++; }
  if (!exact) return undefined;

  const parts: Part[] = [], frames: Frame[] = [];
  let x = origin.x;
  lesson.shots.forEach((shot, p) => {
    const from: Icon[] = [], w = shot.w ?? W;
    fromShot(shot, `p${p}-`, from).forEach((e, i) => parts.push({ tmp: e.id, el: move(e, x, origin.y), owner: from[i].of ?? `page${p}`, pic: !!from[i].pic, ...(from[i].of === undefined && { furn: true as const }) }));
    frames.push({ id: `${src.key}:frame${p}`, lesson: src.key, x, y: origin.y, w, h: shot.h ?? H, title: shot.title, ...(shot.paper && { paper: shot.paper }), ...(shot.glow && { glow: shot.glow }), ...(shot.wash && { wash: shot.wash }) });
    x += w + PAGE_GAP_X;
  });
  // the builder's groups are page-local (g<n>, c<holder id>): each becomes `<key>:<owner>` of its holder, unique per document
  const ownerOf = new Map(parts.map((p) => [p.tmp, p.owner])), names = new Map<string, string>(), taken = new Map<string, number>();
  for (const p of parts) if (p.el.group) {
    const page = p.tmp.slice(0, p.tmp.indexOf("-")), g = `${page}|${p.el.group}`;
    if (!names.has(g)) { const holder = /^c(.+)$/.exec(p.el.group)?.[1], base = `${src.key}:${(holder && ownerOf.get(holder)) ?? p.owner}`, k = taken.get(base) ?? 0; taken.set(base, k + 1); names.set(g, k ? `${base}.${k}` : base); }
    p.el = { ...p.el, group: names.get(g) };
  }
  const items = lesson.items.map((i) => { if ((i.type !== "box" && i.type !== "scene") || !i.pic) return i; const r = { ...i }; delete r.pic; return r; }) as Item[]; // the picture lives in its path elements
  return { parts, intro, steps, items, frames, dropped };
}

// the stored element: final id, ends tied by final id (an end without one is let go), owner, fingerprint
function finish(p: Part, id: string, ids: Map<string, string>, key: string): CanvasElement {
  const el: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p.el)) if (v !== undefined && k !== "start" && k !== "end") el[k] = v;
  el.id = id;
  for (const end of ["start", "end"] as const) { const t = p.el[end], to = t && ids.get(t); if (to) el[end] = to; }
  el.of = p.pic ? [key, p.owner, "pic"] : [key, p.owner];
  return { ...(el as CanvasElement), made: fingerprint(el as CanvasElement) };
}
const furniture = (o: string) => PAGE.test(o) || o.startsWith(SCENE_OWNER);
const stepItems = (show: string[], ownerOf: Map<string, string>) => [...new Set(show.map((t) => got(ownerOf, t)))].filter((o) => !furniture(o));
const picturesIn = (els: CanvasElement[], key: string) => [...new Set(els.flatMap((e) => (e.of?.[0] === key && e.of[2] ? [e.of[1]] : [])))];

// ---- format 2 scenes (C2a contract §7.1, §7.6) ----
// a scene's effective theme, per key: the scene's own value, else the story's (the style preset fills the rest at build)
export function sceneTheme(lesson: { theme?: Theme }, frame: { theme?: Theme }): Theme | undefined {
  const t = { ...lesson.theme, ...frame.theme };
  return Object.keys(t).length ? t : undefined;
}
// new content may not take an item id that is also a page furniture or footer owner name (K10)
const reserved = (items: Item[]) => items.some((i) => i.type !== "link" && i.type !== "footer" && (i.id === "footer" || PAGE.test(i.id)));
// a stored item named page<n> is kept only while the drawing has no page n (V2, U5); a drawing that reaches page n is
// refused at the item, never turned into furniture (review 2 N1)
const overtaken = (items: Item[], pages: number) => items.find((i) => i.type !== "link" && i.type !== "footer" && PAGE.test(i.id) && Number(i.id.slice(4)) < pages);
// the build's pages as format-2 scenes: page p gets frame id ids[p], continues keep[p] (its requested duration, scene theme
// and user-set surfaces) and owns its furniture as `scene:<id>`. A page whose scene has its own theme is drawn by a build
// with that theme (same structure required, else SCENE_THEME_MISMATCH); a user-set surface stays the user's. Groups keep
// their page-based names, so an upgraded lesson recompiles to exactly what it holds
function asScenes(src: LessonSource, origin: { x: number; y: number }, b: Built, ids: string[], keep: (Keep | undefined)[]): Built | "SCENE_THEME_MISMATCH" {
  let parts = b.parts;
  const frames = b.frames.map((f, p) => ({ ...f, id: ids[p] }));
  const builds = new Map<string, Built | undefined>();
  for (const [p, k] of keep.entries()) {
    if (!k?.theme) continue;
    const theme = sceneTheme(src, k), key = JSON.stringify(canonical(theme));
    if (!builds.has(key)) builds.set(key, build({ ...src, theme }, origin));
    const alt = builds.get(key), mine = (x: Part) => x.tmp.startsWith(`p${p}-`), was = parts.filter(mine), now = alt?.parts.filter(mine) ?? [];
    if (!alt || alt.frames.length !== frames.length || now.length !== was.length || now.some((x, i) => x.tmp !== was[i].tmp || x.owner !== was[i].owner || x.pic !== was[i].pic)) return "SCENE_THEME_MISMATCH";
    const by = new Map(now.map((x) => [x.tmp, x]));
    parts = parts.map((x) => by.get(x.tmp) ?? x);
    const s = alt.frames[p];
    frames[p] = { ...frames[p], paper: s.paper, glow: s.glow, wash: s.wash };
    for (const c of ["paper", "glow", "wash"] as const) if (frames[p][c] === undefined) delete frames[p][c];
  }
  keep.forEach((k, p) => {
    if (!k) return;
    const f = frames[p];
    if (k.title !== undefined) f.title = k.title; // a kept scene keeps its stored name: no edit kind changes it (guard.ts), and an older compile may have named it differently
    if (k.durationMs !== undefined) f.durationMs = k.durationMs;
    if (k.theme) f.theme = k.theme;
    if (k.edited) { for (const c of k.edited) f[c] = k[c]; f.edited = k.edited; } // the user's surface wins over every rule
  });
  // only the builder's own furniture becomes `scene:<id>`; an item named page<n> stays an item owner (U5, review 2 N1)
  return { ...b, parts: parts.map((x) => (x.furn ? { ...x, owner: `${SCENE_OWNER}${ids[Number(x.owner.slice(4))]}` } : x)), frames };
}

// a lesson's first drawing at `origin` (the top left of its first page). scenes: draw it as format 2 (furniture owned by
// `scene:<id>`; frames take scenes.frames' ids, else fresh counter ids after the elements)
export const compileLesson = (src: LessonSource, origin = { x: 0, y: 0 }, scenes?: SceneSpec): Compiled => assemble(src, origin, (_, n) => `${src.key}:${n}`, scenes);
// V2.03C-U4: a legacy lesson drawn by the same builder, with the ids the legacy board gave it (`<key>p<page>-<n>`, the
// temporary id behind the key). `next` = number of parts, so a later compiler id `<key>:<n>` never equals one of them
export const migrateLesson = (src: LessonSource, origin = { x: 0, y: 0 }): Compiled => assemble(src, origin, (tmp) => `${src.key}${tmp}`);

function assemble(src: LessonSource, origin: { x: number; y: number }, idOf: (tmp: string, n: number) => string, scenes?: SceneSpec): Compiled {
  if (!LESSON_KEY.test(src.key)) return { ok: false, reason: "INVALID_KEY" };
  let b = build(src, origin);
  if (!b) return { ok: false, reason: "REPLAY_NOT_EXACT" };
  let next = b.parts.length;
  if (scenes) {
    const keep = scenes.frames;
    if (!keep && reserved(b.items)) return { ok: false, reason: "RESERVED_ITEM_ID" }; // new content only; a redraw of a stored story keeps its ids (U5)
    if (keep && keep.length !== b.frames.length) return { ok: false, reason: "SCENE_MAP_MISMATCH" };
    if (overtaken(b.items, b.frames.length)) return { ok: false, reason: "RESERVED_ITEM_ID" };
    for (const k of keep ?? []) { const m = /^(.+):(\d+)$/.exec(k.id); if (m && m[1] === src.key) next = Math.max(next, Number(m[2]) + 1); } // a kept counter-form frame id is never reissued (V4, review 2 N4)
    const ids = b.frames.map((_, p) => keep?.[p].id ?? `${src.key}:${next++}`), s = asScenes(src, origin, b, ids, keep ?? []);
    if (typeof s === "string") return { ok: false, reason: s };
    b = s;
  }
  const taken = new Set(scenes?.frames?.map((f) => f.id)); // a redraw's element ids never equal a kept frame id (V1; review 3 F2)
  let n = 0;
  const ids = new Map(b.parts.map((p) => { let id; do id = idOf(p.tmp, n++); while (taken.has(id)); return [p.tmp, id]; })), ownerOf = new Map(b.parts.map((p) => [p.tmp, p.owner]));
  next = Math.max(next, n);
  const elements = b.parts.map((p) => finish(p, got(ids, p.tmp), ids, src.key));
  const lesson: Lesson = {
    key: src.key, header: src.header, ...(src.theme && { theme: src.theme }), ...(src.shape && { shape: src.shape }), ...(src.held !== undefined && { held: src.held }),
    items: b.items, pictures: picturesIn(elements, src.key), intro: b.intro.map((t) => got(ids, t)),
    steps: b.steps.map((s) => ({ say: s.say, items: stepItems(s.show, ownerOf), show: s.show.map((t) => got(ids, t)) })), next,
  };
  return { ok: true, lesson, elements, frames: b.frames, dropped: b.dropped };
}

// ---- identity reconciliation (A4): only inside one owner, never by position ----
const FILLED = new Set(["rect", "ellipse", "diamond"]), ROLE = new Set(["rect", "ellipse", "diamond", "arrow", "line", "text", "table", "note"]);
// mask (format 2): keys the user edited are left out, so their override does not hide the element from its own owner
const SIG = ["text", "d", "anim", "component", "cells", "fill"] as const;
const signature = (e: El, mask: readonly string[] = []) => JSON.stringify([e.type, ...SIG.map((k) => (mask.includes(k) || (k === "fill" && !FILLED.has(e.type)) ? undefined : e[k]))]);
const maskOf = (e: El) => ((e as { edited?: string[] }).edited ?? []).filter((k) => (SIG as readonly string[]).includes(k));
const tally = <T>(xs: T[], f: (x: T) => string) => xs.reduce((m, x) => m.set(f(x), (m.get(f(x)) ?? 0) + 1), new Map<string, number>());
// new element index -> the old element it continues. 1: a content signature found exactly once on each side;
// 2: a structural kind found exactly once on each side. Twins, ambiguity and everything else: no pairing
export function pairOwner(olds: El[], news: El[]): Map<number, El> {
  const out = new Map<number, El>(), os = tally(olds, signature), ns = tally(news, signature), ok = tally(olds, (e) => e.type), nk = tally(news, (e) => e.type);
  news.forEach((n, i) => { const s = signature(n), o = os.get(s) === 1 && ns.get(s) === 1 ? olds.find((x) => signature(x) === s) : undefined; if (o) out.set(i, o); });
  const used = new Set(out.values());
  for (const o of olds) { // 1b (format 2 only: format 1 has no `edited`): the same rule with the user-edited keys masked on both sides
    const m = maskOf(o);
    if (!m.length || used.has(o)) continue;
    const s = signature(o, m), twins = olds.filter((x) => !used.has(x) && signature(x, m) === s).length, hits = news.flatMap((n, i) => (!out.has(i) && signature(n, m) === s ? [i] : [])); // among the still unpaired
    if (twins === 1 && hits.length === 1) { out.set(hits[0], o); used.add(o); }
  }
  news.forEach((n, i) => {
    if (out.has(i) || !ROLE.has(n.type) || ok.get(n.type) !== 1 || nk.get(n.type) !== 1) return;
    const o = olds.find((x) => x.type === n.type);
    if (o && !used.has(o)) { out.set(i, o); used.add(o); }
  });
  return out;
}

// rebuild lesson `key` from `src` (its new source) inside `doc`. targets: the owners the change is about (default: all).
// Untargeted owners keep their elements exactly; a targeted owner's surviving elements keep their ids and take the new
// compiled content; old elements that do not survive are retired (ids never reissued) and arrows tied to them let go
export function recompileLesson(doc: CanvasDocument, key: string, src: Omit<LessonSource, "key">, targets?: string[]): Recompiled {
  const old = doc.lessons.find((l) => l.key === key);
  if (!old) return { ok: false, reason: "UNKNOWN_LESSON" };
  const first = doc.frames.find((f) => f.lesson === key), b = build({ ...src, key }, first ? { x: first.x, y: first.y } : { x: 0, y: 0 });
  if (!b) return { ok: false, reason: "REPLAY_NOT_EXACT" };
  const r = reconcile(doc, key, src, old, b, targets, old.next, false);
  const parsed = parseCanvasDocument({ ...doc, elements: r.elements, frames: r.frames, lessons: doc.lessons.map((l) => (l.key === key ? r.lesson : l)) });
  if (parsed.ok === false) return { ok: false, reason: "INVALID_RESULT", at: (parsed as { at: string }).at };
  return { ok: true, document: parsed.document, issued: r.issued, retired: r.retired, replaced: r.replaced, detached: r.detached, dropped: b.dropped };
}

// the map that keeps every scene of lesson `key` where it is (AI edit with an unchanged page count, card painting, §7.2)
export const sameScenes = (doc: AnyCanvasDocument, key: string): SceneMap => doc.frames.filter((f) => f.lesson === key).map((f) => f.id);

// format 2 (C2a contract §7.2-§7.3, §7.6): the same rebuild with an explicit scene map, never positional. plan.scenes:
// one entry per compiled page, a frame of this lesson it continues or null (a new scene, fresh counter id); frames not in
// the map are retired with their furniture. Refused, never guessed: a map that does not fit, an untargeted owner whose
// scenes would change, a targeted owner with an unplaced element (unless named), and any change outside plan.scope
export function recompileLesson2(doc: CanvasDocument2, key: string, src: Omit<LessonSource, "key">, targets: string[] | undefined, plan: ScenePlan): Recompiled<CanvasDocument2> {
  const old = doc.lessons.find((l) => l.key === key);
  if (!old) return { ok: false, reason: "UNKNOWN_LESSON" };
  const mine = doc.frames.filter((f) => f.lesson === key), first = mine[0], origin = first ? { x: first.x, y: first.y } : { x: 0, y: 0 };
  const raw = build({ ...src, key }, origin);
  if (!raw) return { ok: false, reason: "REPLAY_NOT_EXACT" };
  if (plan.scenes.length !== raw.frames.length) return { ok: false, reason: "SCENE_MAP_MISMATCH" };
  const byId = new Map(mine.map((f) => [f.id, f])), named = plan.scenes.filter((x): x is string => x !== null);
  if (named.some((id, i) => !byId.has(id) || named.indexOf(id) !== i)) return { ok: false, reason: "SCENE_MAP_INVALID" };
  if (plan.replace && (named.length || targets !== undefined)) return { ok: false, reason: "SCENE_MAP_INVALID", at: "replace" };
  if (!plan.replace && !named.length && mine.length) return { ok: false, reason: "REPLACE_REQUIRED" };
  const had = new Set(old.items.flatMap((i) => (i.type === "link" || i.type === "footer" ? [] : [i.id]))); // by item id, never by owner (a footer item owns "footer")
  if (reserved(raw.items.filter((i) => i.type === "link" || i.type === "footer" || !had.has(i.id)))) return { ok: false, reason: "RESERVED_ITEM_ID" }; // stored collisions still load and edit (§6 U5)
  const over = overtaken(raw.items, raw.frames.length);
  if (over) return { ok: false, reason: "RESERVED_ITEM_ID", at: ownerOf(over) };
  if (plan.scope?.some((id) => !byId.has(id))) return { ok: false, reason: "SCENE_MAP_INVALID", at: "scope" };
  let next = old.next;
  const ids = plan.scenes.map((id) => id ?? `${key}:${next++}`), b = asScenes({ ...src, key }, origin, raw, ids, plan.scenes.map((id) => (id === null ? undefined : byId.get(id))));
  if (typeof b === "string") return { ok: false, reason: b };
  const fresh = new Set(plan.scenes.flatMap((id, p) => (id === null ? [ids[p]] : [])));
  // a kept scene whose frame moves (reorder, §7.4) takes its furniture along: never left drawn inside another scene
  const moved = b.frames.flatMap((f, p) => { const o = plan.scenes[p] === null ? undefined : byId.get(ids[p]); return o && (o.x !== f.x || o.y !== f.y || o.w !== f.w || o.h !== f.h) ? [`${SCENE_OWNER}${f.id}`] : []; });
  const r = reconcile(doc, key, src, old, b, targets && [...targets, ...moved], next, true);
  const before = placesOf(doc.elements, mine, key), after = placesOf(r.elements, b.frames, key);
  const oldOwners = new Map<string, CanvasElement[]>();
  for (const e of doc.elements) if (e.of?.[0] === key) oldOwners.set(e.of[1], [...(oldOwners.get(e.of[1]) ?? []), e]);
  // an untargeted owner keeps its scenes both where it stays drawn and where the new drawing puts it under the map. The
  // map's side is compared with where the compiler drew it (its elements no one moved since, `made`), so a user's own
  // move or an element left between frames does not block edits of other owners (review 2 N3); nothing unmoved: no claim
  const planned = new Map<string, Set<string>>(), drawn = new Map<string, Set<string>>();
  for (const x of b.parts) planned.set(x.owner, (planned.get(x.owner) ?? new Set()).add(ids[Number(x.tmp.slice(1, x.tmp.indexOf("-")))]));
  for (const e of doc.elements) if (e.of?.[0] === key && (e.made === fingerprint(e) || (e.edited && !e.edited.some((k) => GEOMETRY.has(k))))) { const s = place(e, mine), o = e.of[1]; if (s !== UNPLACED) drawn.set(o, (drawn.get(o) ?? new Set()).add(s)); }
  for (const o of new Set([...before.keys(), ...after.keys()])) if (!r.target.has(o) && (!sameSet(before.get(o), after.get(o)) || (planned.has(o) && drawn.has(o) && !sameSet(drawn.get(o), planned.get(o))))) return { ok: false, reason: "SCENE_MEMBERSHIP_CHANGED", at: o };
  const asked = new Set(plan.named ?? []);
  for (const o of r.target) if (!o.startsWith(SCENE_OWNER) && (oldOwners.get(o) ?? []).some((e) => place(e, mine) === UNPLACED && !asked.has(e.id))) return { ok: false, reason: "SCENE_MEMBERSHIP_AMBIGUOUS", at: o };
  if (plan.scope) {
    const scope = new Set([...plan.scope, ...fresh]);
    for (const o of r.target) for (const s of [...(before.get(o) ?? []), ...(after.get(o) ?? [])]) if (s !== UNPLACED && !scope.has(s)) return { ok: false, reason: "SCOPE_WIDENS", at: o }; // unplaced: refused above unless named
    const now = new Map(r.frames.map((f) => [f.id, f])), els = new Map(r.elements.map((e) => [e.id, e]));
    for (const f of doc.frames) if (!scope.has(f.id) && !same(f, now.get(f.id))) return { ok: false, reason: "SCOPE_WIDENS", at: f.id };
    for (const e of doc.elements) if (!(e.of?.[0] === key && scope.has(place(e, mine))) && !asked.has(e.id) && !same(e, els.get(e.id))) return { ok: false, reason: "SCOPE_WIDENS", at: e.id };
  }
  const parsed = parseCanvasDocument2({ ...doc, elements: r.elements, frames: r.frames, lessons: doc.lessons.map((l) => (l.key === key ? r.lesson : l)) });
  if (parsed.ok === false) return { ok: false, reason: "INVALID_RESULT", at: (parsed as { at: string }).at };
  const retired = [...r.retired, ...mine.filter((f) => !ids.includes(f.id)).map((f) => f.id)];
  const reset = mine.filter((f) => !ids.includes(f.id) && (f.durationMs !== undefined || f.theme || f.edited)).map((f) => f.id); // F5: under any plan
  return { ok: true, document: parsed.document, issued: [...fresh, ...r.issued], retired, replaced: r.replaced, detached: r.detached, dropped: b.dropped, reset };
}

// format 2 membership (§3): furniture belongs to the scene it names; content to the one frame of its lesson holding its
// centre, else it is unplaced. Never widened by geometry beyond that (§7.3)
const UNPLACED = "?";
function place(e: CanvasElement, frames: Frame[]): string {
  const o = e.of?.[1] ?? "";
  if (o.startsWith(SCENE_OWNER)) return o.slice(SCENE_OWNER.length);
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2, hit = frames.filter((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
  return hit.length === 1 ? hit[0].id : UNPLACED;
}
// owner -> the scenes of its elements (unplaced included as "?")
function placesOf(els: CanvasElement[], frames: Frame[], key: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const e of els) if (e.of?.[0] === key) out.set(e.of[1], (out.get(e.of[1]) ?? new Set()).add(place(e, frames)));
  return out;
}
const GEOMETRY = new Set(["x", "y", "w", "h", "points", "tx", "ty", "s"]); // keys that move an element (review 3 F1)
const sameSet = (a = new Set<string>(), b = new Set<string>()) => a.size === b.size && [...a].every((x) => b.has(x));

// the rebuild both formats share: identities inside owners (pairOwner), retirement, document order, reveal. fresh
// (format 2): owners new to the drawing are always issued. A user-edited style key (`edited`, format 2) is kept over the
// compiled value (S3); `made` stays the compiler's fingerprint (S2); replaced reports what the user loses (S4)
function reconcile(doc: AnyCanvasDocument, key: string, src: Omit<LessonSource, "key">, old: Lesson, b: Built, targets: string[] | undefined, next: number, fresh: boolean) {
  const group = <T>(xs: T[], f: (x: T) => string | undefined) => xs.reduce((m, x) => { const k = f(x); if (k !== undefined) m.set(k, [...(m.get(k) ?? []), x]); return m; }, new Map<string, T[]>());
  const oldBy = group(doc.elements, (e) => (e.of?.[0] === key ? e.of[1] : undefined)), newBy = group(b.parts, (p) => p.owner);
  const target = new Set(targets ?? [...oldBy.keys(), ...newBy.keys()]);
  for (const o of oldBy.keys()) if (!newBy.has(o)) target.add(o); // gone from the new drawing: retired
  if (fresh) for (const o of newBy.keys()) if (!oldBy.has(o)) target.add(o); // new to the drawing: issued
  const ids = new Map<string, string>(), issued: string[] = [], retired: string[] = [], replaced: string[] = [];
  for (const [owner, news] of newBy) {
    const olds = oldBy.get(owner) ?? [], pairs = pairOwner(olds, news.map((p) => p.el)), kept = new Set(pairs.values());
    news.forEach((p, i) => { const o = pairs.get(i); if (o) ids.set(p.tmp, o.id); else if (target.has(owner)) { const id = `${key}:${next++}`; ids.set(p.tmp, id); issued.push(id); } });
    if (target.has(owner)) { const gone = olds.filter((o) => !kept.has(o)); retired.push(...gone.map((o) => o.id)); replaced.push(...gone.filter((o) => o.edited).map((o) => o.id)); } // format 2: user edits that could not follow are reported
  }
  for (const [owner, olds] of oldBy) if (!newBy.has(owner)) { retired.push(...olds.map((o) => o.id)); replaced.push(...olds.filter((o) => o.edited).map((o) => o.id)); } // S4: an edit that cannot follow is reported (review 2 N2)

  const byId = new Map(doc.elements.map((e) => [e.id, e])), made = new Map<string, CanvasElement[]>();
  for (const [owner, news] of newBy) if (target.has(owner)) made.set(owner, news.map((p) => {
    const el = finish(p, got(ids, p.tmp), ids, key), was = byId.get(el.id);
    if (!was) return el;
    const w = was as Record<string, unknown>, e = el as Record<string, unknown>, style = (was.edited ?? []).filter((k) => (STYLE_KEYS as readonly string[]).includes(k));
    if (was.edited ? was.edited.some((k) => !style.includes(k) && !same(w[k], e[k])) : was.made && was.made !== fingerprint(was)) replaced.push(el.id); // the learner had changed it: the new content wins, and they are told
    const out: CanvasElement = style.length ? { ...el, ...Object.fromEntries(style.map((k) => [k, w[k]])), edited: style } : el;
    return was.group && !was.group.startsWith(`${key}:`) ? { ...out, group: was.group } : out; // a group the learner made stays
  }));
  // a targeted owner's new elements take the place of its first old one; owners new to the lesson go after its last element
  const out: CanvasElement[] = [], placed = new Set<string>();
  let end = -1;
  for (const e of doc.elements) {
    const owner = e.of?.[0] === key ? e.of[1] : undefined;
    if (owner !== undefined && target.has(owner)) { if (!placed.has(owner)) { placed.add(owner); out.push(...(made.get(owner) ?? [])); end = out.length; } continue; }
    out.push(e);
    if (owner !== undefined) end = out.length;
  }
  out.splice(end < 0 ? out.length : end, 0, ...[...made].filter(([o]) => !placed.has(o)).flatMap(([, els]) => els));
  const gone = new Set(retired), detached: string[] = [];
  const elements = out.map((e) => { const c = detachEnds(e, (id) => gone.has(id)); if (c !== e) detached.push(e.id); return c; }); // NB3: `edited` follows the cut

  // reveal: targeted owners as the new drawing reveals them; an untargeted owner's elements where it first appears
  const ownerOf = new Map(b.parts.map((p) => [p.tmp, p.owner]));
  const keptOf = (owner: string) => elements.filter((e) => e.of?.[0] === key && e.of[1] === owner).map((e) => e.id);
  const reveal = (tmps: string[], seen: Set<string>) => tmps.flatMap((t) => {
    const owner = got(ownerOf, t);
    if (target.has(owner)) return [got(ids, t)];
    if (seen.has(owner)) return [];
    seen.add(owner);
    return keptOf(owner);
  });
  const seen = new Set<string>(), intro = reveal(b.intro, seen), steps = b.steps.map((s) => ({ say: s.say, items: stepItems(s.show, ownerOf), show: reveal(s.show, seen) }));
  const lesson: Lesson = {
    key, header: src.header, ...(src.theme && { theme: src.theme }), ...(src.shape && { shape: src.shape }), ...(src.held !== undefined ? { held: src.held } : old.held !== undefined && { held: old.held }),
    items: b.items, pictures: picturesIn(elements, key), intro, steps, next,
  };
  const at = doc.frames.findIndex((f) => f.lesson === key), frames = doc.frames.filter((f) => f.lesson !== key);
  frames.splice(at < 0 ? frames.length : at, 0, ...b.frames);
  return { elements, frames, lesson, issued, retired, replaced, detached, target };
}

// a card's picture back from its marked path elements (A1), for Fit to video and restyle; undefined when there is none
// or when its parts no longer share one transform (a learner moved one part: a PicPart[] cannot say that)
export function pictureOf(doc: AnyCanvasDocument, key: string, item: string): PicPart[] | undefined {
  const parts = doc.elements.filter((e) => e.type === "path" && e.of?.[0] === key && e.of[1] === item && e.of[2] === "pic");
  if (!parts.length || parts.some((p) => p.tx !== parts[0].tx || p.ty !== parts[0].ty || p.s !== parts[0].s)) return undefined;
  return parts.map((p) => ({ d: p.d ?? "", color: p.stroke, ...(p.fill !== "transparent" && { fill: p.fill }), ...(p.move && { move: JSON.parse(JSON.stringify(p.move)) }) })); // a copy: the caller may change it
}

// ---- V2.03C-U2: owners an AI edit changes, a lesson's source rebuilt from the document, and "unedited" ----
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
// the owners whose item was added, removed or changed between two item lists (an AI edit targets only these)
export function changedOwners(olds: Item[], news: Item[]): string[] {
  const a = new Map(olds.map((i) => [ownerOf(i), i])), b = new Map(news.map((i) => [ownerOf(i), i]));
  return [...new Set([...a.keys(), ...b.keys()])].filter((o) => !a.has(o) || !b.has(o) || !same(a.get(o), b.get(o)));
}
// a step the model put on the header line: compiled as a first step that shows nothing (the header draws its items)
export const headStep = (l: Lesson) => (l.steps[0] && !l.steps[0].show.length && typeof obj(l.header).say === "string" && obj(l.header).say ? l.steps[0] : undefined);
const footerRows = (els: CanvasElement[], key: string) => els.filter((e) => e.of?.[0] === key && e.of[1] === "footer" && e.type === "text").map((e) => e.text ?? "");

// lesson `key` as a source again (U2-Q2): its header, its steps' items in reveal order, each card's picture from its
// marked paths, and the footer from its text rows (the builder wraps it into up to two rows: joined by one space).
// Checked by compiling it: the same items, pictures, steps (words and items) and footer rows, else undefined (fail
// closed). Semantic only: a learner's moves and restyles do not matter here (see unedited)
export function scriptOf(doc: AnyCanvasDocument, key: string): LessonSource | undefined {
  const l = doc.lessons.find((x) => x.key === key), first = doc.frames.find((f) => f.lesson === key);
  if (!l || !first) return undefined;
  const rows = footerRows(doc.elements, key), footer = rows.join(" ").replace(/\s+/g, " ").trim(), byOwner = new Map(l.items.map((i) => [ownerOf(i), i]));
  const itemOf = (o: string): Item | undefined => {
    if (o === "footer") return footer ? { type: "footer", text: footer } : undefined;
    const i = byOwner.get(o);
    if (!i || (i.type !== "box" && i.type !== "scene") || !l.pictures.includes(i.id)) return i;
    const pic = pictureOf(doc, key, i.id);
    return pic && { ...i, pic: pic.map((p) => ({ ...p, fill: p.fill ?? "none" })) }; // said out loud: the builder gives a part with no fill a colour
  };
  // a link the builder draws by itself when it places a card (lane and spoke styles) is left out of the step, or it
  // would take one of the step's four places: found by placing the step's cards alone on a board replayed so far
  const look = { theme: l.theme, shape: l.shape }, style = STYLES[startBoard(l.header, [], [], undefined, 12, look.theme, undefined, undefined, look.shape).style];
  const own = l.steps.slice(headStep(l) ? 1 : 0), isLink = (o: string) => byOwner.get(o)?.type === "link";
  const slots = slotsUsed([l.header, ...own.map((s) => ({ add: s.items.filter((o) => !isLink(o)).map((o) => byOwner.get(o)).filter(Boolean) }))]);
  // a designed page leaves an arrow undrawn when no clear way exists, so no step shows it: it goes back right after the
  // item before it, so another design can still draw it (the compile below proves the place)
  const listed = new Set(l.steps.flatMap((s) => s.items)), undrawn = new Map<string, string[]>();
  if (obj(obj(l.header).board).made) for (let i = 1, last = ownerOf(l.items[0] ?? { type: "footer", text: "" }); i < l.items.length; i++) {
    const o = ownerOf(l.items[i]);
    if (listed.has(o) || !isLink(o)) last = o; else undrawn.set(last, [...(undrawn.get(last) ?? []), o]);
  }
  const steps: { say: string; add: (Item | undefined)[] }[] = [];
  for (const s of own) {
    let auto = new Set<string>();
    if ((style as { lanes?: unknown }).lanes || (style as { spokes?: unknown }).spokes) {
      const probe = startBoard(l.header, [], [], undefined, 12, look.theme, undefined, slots, look.shape);
      steps.forEach((x) => probe.add(x));
      const before = probe.items.length;
      probe.add({ say: s.say, add: s.items.filter((o) => !isLink(o)).map(itemOf) });
      auto = new Set(probe.items.slice(before).flatMap((i) => (i.type === "link" ? [ownerOf(i)] : [])));
    }
    const add = s.items.filter((o) => !auto.has(o)).flatMap((o) => [o, ...(undrawn.get(o) ?? [])]).map(itemOf);
    if (add.some((i) => !i)) return undefined;
    steps.push({ say: s.say, add });
  }
  // an edit's header keeps earlier items (`keep`): the builder draws them from `previous`, so they are the items no step adds
  const stepped = new Set(l.steps.flatMap((s) => s.items)), previous = Array.isArray(obj(l.header).keep) ? l.items.filter((i) => !stepped.has(ownerOf(i))).map((i) => itemOf(ownerOf(i))) : [];
  if (previous.some((i) => !i)) return undefined;
  const src: LessonSource = { key, header: l.header, steps, ...(previous.length && { previous: previous as Item[] }), ...(l.theme && { theme: l.theme }), ...(l.shape && { shape: l.shape }), ...(l.held !== undefined && { held: l.held }) };
  const c = compileLesson(src, { x: first.x, y: first.y });
  if (!c.ok || !same(c.lesson.items, l.items) || !same(c.lesson.header, l.header) || !same([...c.lesson.pictures].sort(), [...l.pictures].sort())) return undefined;
  if (c.lesson.steps.length !== l.steps.length || c.lesson.steps.some((s, i) => s.say !== l.steps[i].say || !same(s.items, l.steps[i].items))) return undefined;
  return same(footerRows(c.elements, key), rows) ? src : undefined;
}

// lesson `key` exactly as compiled from its source: recompiling scriptOf at its origin gives its elements (content and
// document order, ids mapped by position), frames and reveal, and no element was changed since (`made`). Decided from
// the document alone, so a reload, undo/redo or an evicted history entry cannot make it wrong. undefined: edited or unsure
export function unedited(doc: AnyCanvasDocument, key: string): LessonSource | undefined {
  const src = scriptOf(doc, key), l = doc.lessons.find((x) => x.key === key), frames = doc.frames.filter((f) => f.lesson === key);
  if (!src || !l || !frames.length) return undefined;
  // format 2: the lesson's own frame ids in order (an equality check, like the positional element mapping, §7.1), with
  // their scene themes and requested durations; a user-set surface is an edit, so `edited` is not carried
  const keep = doc.format === 2 ? frames.map((f) => ({ id: f.id, ...(f.durationMs !== undefined && { durationMs: f.durationMs }), ...(f.theme && { theme: f.theme }) })) : undefined;
  const c = compileLesson(src, { x: frames[0].x, y: frames[0].y }, keep && { frames: keep }), mine = doc.elements.filter((e) => e.of?.[0] === key);
  if (!c.ok || c.elements.length !== mine.length || !same(c.frames, frames)) return undefined;
  const ids = new Map(c.elements.map((e, i) => [e.id, mine[i].id])), map = (id?: string) => (id === undefined ? undefined : ids.get(id) ?? `?${id}`);
  const strip = (e: CanvasElement) => { const r: Record<string, unknown> = { ...e }; delete r.made; return r; };
  if (mine.some((e, i) => e.made !== fingerprint(e) || !same(strip({ ...c.elements[i], id: mine[i].id, ...(c.elements[i].start && { start: map(c.elements[i].start) }), ...(c.elements[i].end && { end: map(c.elements[i].end) }) }), strip(e)))) return undefined;
  const reveal = (xs: string[]) => xs.map(map);
  if (!same(reveal(c.lesson.intro), l.intro) || !same(c.lesson.steps.map((s) => ({ ...s, show: reveal(s.show) })), l.steps)) return undefined;
  return src;
}
