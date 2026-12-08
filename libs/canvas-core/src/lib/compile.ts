// V2.03C-U1: lessons into the canonical canvas document. compileLesson draws a lesson once with today's builder
// (startBoard + fromShot) and gives every element a stable id `<key>:<n>`, its owner (`of`) and fingerprint (`made`).
// recompileLesson rebuilds a lesson after a change (an AI edit, a painted picture, a restyle) and keeps the id of every
// element that genuinely survives, inside the owners the change targets; everything else on the canvas is untouched.
// Spec: u1-canvas-document-contract.spec.md §2 and §11 (A1, A4, A6).
import { fromShot, move, type El } from "./elements";
import { H, W, type Icon } from "./shapes";
import { slotsUsed, startBoard, type Item, type PageShape, type PicPart } from "./board";
import type { Theme } from "./design";
import { fingerprint, LESSON_KEY, parseCanvasDocument, type CanvasDocument, type CanvasElement, type Frame, type Lesson } from "./document";

export const PAGE_GAP_X = 80; // a lesson's pages run right with this gap, as on today's canvas (Session.aiScene)
export type LessonSource = { key: string; header: unknown; steps: unknown[]; previous?: Item[]; theme?: Theme; shape?: PageShape; held?: boolean };
export type Compiled =
  | { ok: true; lesson: Lesson; elements: CanvasElement[]; frames: Frame[]; dropped: number } // dropped: steps the builder refused, as today
  | { ok: false; reason: "INVALID_KEY" | "REPLAY_NOT_EXACT" };
export type Recompiled =
  | { ok: true; document: CanvasDocument; issued: string[]; retired: string[]; replaced: string[]; detached: string[]; dropped: number }
  | { ok: false; reason: "UNKNOWN_LESSON" | "REPLAY_NOT_EXACT" | "INVALID_RESULT"; at?: string };

type Part = { tmp: string; el: El; owner: string; pic: boolean };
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
    fromShot(shot, `p${p}-`, from).forEach((e, i) => parts.push({ tmp: e.id, el: move(e, x, origin.y), owner: from[i].of ?? `page${p}`, pic: !!from[i].pic }));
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
  const items = lesson.items.map((i) => { if (i.type !== "box" || !i.pic) return i; const r = { ...i }; delete r.pic; return r; }) as Item[]; // the picture lives in its path elements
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
const stepItems = (show: string[], ownerOf: Map<string, string>) => [...new Set(show.map((t) => got(ownerOf, t)))].filter((o) => !PAGE.test(o));
const picturesIn = (els: CanvasElement[], key: string) => [...new Set(els.flatMap((e) => (e.of?.[0] === key && e.of[2] ? [e.of[1]] : [])))];

// a lesson's first drawing at `origin` (the top left of its first page)
export function compileLesson(src: LessonSource, origin = { x: 0, y: 0 }): Compiled {
  if (!LESSON_KEY.test(src.key)) return { ok: false, reason: "INVALID_KEY" };
  const b = build(src, origin);
  if (!b) return { ok: false, reason: "REPLAY_NOT_EXACT" };
  const ids = new Map(b.parts.map((p, n) => [p.tmp, `${src.key}:${n}`])), ownerOf = new Map(b.parts.map((p) => [p.tmp, p.owner]));
  const elements = b.parts.map((p) => finish(p, got(ids, p.tmp), ids, src.key));
  const lesson: Lesson = {
    key: src.key, header: src.header, ...(src.theme && { theme: src.theme }), ...(src.shape && { shape: src.shape }), ...(src.held !== undefined && { held: src.held }),
    items: b.items, pictures: picturesIn(elements, src.key), intro: b.intro.map((t) => got(ids, t)),
    steps: b.steps.map((s) => ({ say: s.say, items: stepItems(s.show, ownerOf), show: s.show.map((t) => got(ids, t)) })), next: b.parts.length,
  };
  return { ok: true, lesson, elements, frames: b.frames, dropped: b.dropped };
}

// ---- identity reconciliation (A4): only inside one owner, never by position ----
const FILLED = new Set(["rect", "ellipse", "diamond"]), ROLE = new Set(["rect", "ellipse", "diamond", "arrow", "line", "text", "table", "note"]);
const signature = (e: El) => JSON.stringify([e.type, e.text, e.d, e.anim, e.component, e.cells, FILLED.has(e.type) ? e.fill : undefined]);
const tally = <T>(xs: T[], f: (x: T) => string) => xs.reduce((m, x) => m.set(f(x), (m.get(f(x)) ?? 0) + 1), new Map<string, number>());
// new element index -> the old element it continues. 1: a content signature found exactly once on each side;
// 2: a structural kind found exactly once on each side. Twins, ambiguity and everything else: no pairing
export function pairOwner(olds: El[], news: El[]): Map<number, El> {
  const out = new Map<number, El>(), os = tally(olds, signature), ns = tally(news, signature), ok = tally(olds, (e) => e.type), nk = tally(news, (e) => e.type);
  news.forEach((n, i) => { const s = signature(n), o = os.get(s) === 1 && ns.get(s) === 1 ? olds.find((x) => signature(x) === s) : undefined; if (o) out.set(i, o); });
  const used = new Set(out.values());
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
  const group = <T>(xs: T[], f: (x: T) => string | undefined) => xs.reduce((m, x) => { const k = f(x); if (k !== undefined) m.set(k, [...(m.get(k) ?? []), x]); return m; }, new Map<string, T[]>());
  const oldBy = group(doc.elements, (e) => (e.of?.[0] === key ? e.of[1] : undefined)), newBy = group(b.parts, (p) => p.owner);
  const target = new Set(targets ?? [...oldBy.keys(), ...newBy.keys()]);
  for (const o of oldBy.keys()) if (!newBy.has(o)) target.add(o); // gone from the new drawing: retired
  let next = old.next;
  const ids = new Map<string, string>(), issued: string[] = [], retired: string[] = [], replaced: string[] = [];
  for (const [owner, news] of newBy) {
    const olds = oldBy.get(owner) ?? [], pairs = pairOwner(olds, news.map((p) => p.el)), kept = new Set(pairs.values());
    news.forEach((p, i) => { const o = pairs.get(i); if (o) ids.set(p.tmp, o.id); else if (target.has(owner)) { const id = `${key}:${next++}`; ids.set(p.tmp, id); issued.push(id); } });
    if (target.has(owner)) retired.push(...olds.filter((o) => !kept.has(o)).map((o) => o.id));
  }
  for (const [owner, olds] of oldBy) if (!newBy.has(owner)) retired.push(...olds.map((o) => o.id));

  const byId = new Map(doc.elements.map((e) => [e.id, e])), fresh = new Map<string, CanvasElement[]>();
  for (const [owner, news] of newBy) if (target.has(owner)) fresh.set(owner, news.map((p) => {
    const el = finish(p, got(ids, p.tmp), ids, key), was = byId.get(el.id);
    if (!was) return el;
    if (was.made && was.made !== fingerprint(was)) replaced.push(el.id); // the learner had changed it: the new content wins, and they are told
    return was.group && !was.group.startsWith(`${key}:`) ? { ...el, group: was.group } : el; // a group the learner made stays
  }));
  // a targeted owner's new elements take the place of its first old one; owners new to the lesson go after its last element
  const out: CanvasElement[] = [], placed = new Set<string>();
  let end = -1;
  for (const e of doc.elements) {
    const owner = e.of?.[0] === key ? e.of[1] : undefined;
    if (owner !== undefined && target.has(owner)) { if (!placed.has(owner)) { placed.add(owner); out.push(...(fresh.get(owner) ?? [])); end = out.length; } continue; }
    out.push(e);
    if (owner !== undefined) end = out.length;
  }
  out.splice(end < 0 ? out.length : end, 0, ...[...fresh].filter(([o]) => !placed.has(o)).flatMap(([, els]) => els));
  const gone = new Set(retired), detached: string[] = [];
  const elements = out.map((e) => {
    const cut = (["start", "end"] as const).filter((k) => gone.has(e[k] ?? ""));
    if (!cut.length) return e;
    detached.push(e.id);
    const copy = { ...e };
    for (const k of cut) { delete copy[k]; delete copy[k === "start" ? "startPort" : "endPort"]; }
    return copy;
  });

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
  const parsed = parseCanvasDocument({ format: 1, elements, frames, lessons: doc.lessons.map((l) => (l.key === key ? lesson : l)) });
  if (parsed.ok === false) return { ok: false, reason: "INVALID_RESULT", at: (parsed as { at: string }).at };
  return { ok: true, document: parsed.document, issued, retired, replaced, detached, dropped: b.dropped };
}

// a card's picture back from its marked path elements (A1), for Fit to video and restyle; undefined when there is none
// or when its parts no longer share one transform (a learner moved one part: a PicPart[] cannot say that)
export function pictureOf(doc: CanvasDocument, key: string, item: string): PicPart[] | undefined {
  const parts = doc.elements.filter((e) => e.type === "path" && e.of?.[0] === key && e.of[1] === item && e.of[2] === "pic");
  if (!parts.length || parts.some((p) => p.tx !== parts[0].tx || p.ty !== parts[0].ty || p.s !== parts[0].s)) return undefined;
  return parts.map((p) => ({ d: p.d ?? "", color: p.stroke, ...(p.fill !== "transparent" && { fill: p.fill }), ...(p.move && { move: JSON.parse(JSON.stringify(p.move)) }) })); // a copy: the caller may change it
}
