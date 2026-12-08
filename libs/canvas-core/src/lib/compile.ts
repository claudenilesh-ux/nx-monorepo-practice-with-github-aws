// V2.03C-U1: lessons into the canonical canvas document. compileLesson draws a lesson once with today's builder
// (startBoard + fromShot) and gives every element a stable id `<key>:<n>`, its owner (`of`) and fingerprint (`made`).
// recompileLesson rebuilds a lesson after a change (an AI edit, a painted picture, a restyle) and keeps the id of every
// element that genuinely survives, inside the owners the change targets; everything else on the canvas is untouched.
// Spec: u1-canvas-document-contract.spec.md §2 and §11 (A1, A4, A6).
import { fromShot, move, type El } from "./elements";
import { H, W, type Icon } from "./shapes";
import { ownerOf, slotsUsed, startBoard, STYLES, type Item, type PageShape, type PicPart } from "./board";
import type { Theme } from "./design";
import { canonical, fingerprint, LESSON_KEY, parseCanvasDocument, type CanvasDocument, type CanvasElement, type Frame, type Lesson } from "./document";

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
export const compileLesson = (src: LessonSource, origin = { x: 0, y: 0 }): Compiled => assemble(src, origin, (_, n) => `${src.key}:${n}`);
// V2.03C-U4: a legacy lesson drawn by the same builder, with the ids the legacy board gave it (`<key>p<page>-<n>`, the
// temporary id behind the key). `next` = number of parts, so a later compiler id `<key>:<n>` never equals one of them
export const migrateLesson = (src: LessonSource, origin = { x: 0, y: 0 }): Compiled => assemble(src, origin, (tmp) => `${src.key}${tmp}`);

function assemble(src: LessonSource, origin: { x: number; y: number }, idOf: (tmp: string, n: number) => string): Compiled {
  if (!LESSON_KEY.test(src.key)) return { ok: false, reason: "INVALID_KEY" };
  const b = build(src, origin);
  if (!b) return { ok: false, reason: "REPLAY_NOT_EXACT" };
  const ids = new Map(b.parts.map((p, n) => [p.tmp, idOf(p.tmp, n)])), ownerOf = new Map(b.parts.map((p) => [p.tmp, p.owner]));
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
export function scriptOf(doc: CanvasDocument, key: string): LessonSource | undefined {
  const l = doc.lessons.find((x) => x.key === key), first = doc.frames.find((f) => f.lesson === key);
  if (!l || !first) return undefined;
  const rows = footerRows(doc.elements, key), footer = rows.join(" ").replace(/\s+/g, " ").trim(), byOwner = new Map(l.items.map((i) => [ownerOf(i), i]));
  const itemOf = (o: string): Item | undefined => {
    if (o === "footer") return footer ? { type: "footer", text: footer } : undefined;
    const i = byOwner.get(o);
    if (!i || i.type !== "box" || !l.pictures.includes(i.id)) return i;
    const pic = pictureOf(doc, key, i.id);
    return pic && { ...i, pic };
  };
  // a link the builder draws by itself when it places a card (lane and spoke styles) is left out of the step, or it
  // would take one of the step's four places: found by placing the step's cards alone on a board replayed so far
  const look = { theme: l.theme, shape: l.shape }, style = STYLES[startBoard(l.header, [], [], undefined, 12, look.theme, undefined, undefined, look.shape).style];
  const own = l.steps.slice(headStep(l) ? 1 : 0), isLink = (o: string) => byOwner.get(o)?.type === "link";
  const slots = slotsUsed([l.header, ...own.map((s) => ({ add: s.items.filter((o) => !isLink(o)).map((o) => byOwner.get(o)).filter(Boolean) }))]);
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
    const add = s.items.filter((o) => !auto.has(o)).map(itemOf);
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
export function unedited(doc: CanvasDocument, key: string): LessonSource | undefined {
  const src = scriptOf(doc, key), l = doc.lessons.find((x) => x.key === key), frames = doc.frames.filter((f) => f.lesson === key);
  if (!src || !l || !frames.length) return undefined;
  const c = compileLesson(src, { x: frames[0].x, y: frames[0].y }), mine = doc.elements.filter((e) => e.of?.[0] === key);
  if (!c.ok || c.elements.length !== mine.length || !same(c.frames, frames)) return undefined;
  const ids = new Map(c.elements.map((e, i) => [e.id, mine[i].id])), map = (id?: string) => (id === undefined ? undefined : ids.get(id) ?? `?${id}`);
  const strip = (e: CanvasElement) => { const r: Record<string, unknown> = { ...e }; delete r.made; return r; };
  if (mine.some((e, i) => e.made !== fingerprint(e) || !same(strip({ ...c.elements[i], id: mine[i].id, ...(c.elements[i].start && { start: map(c.elements[i].start) }), ...(c.elements[i].end && { end: map(c.elements[i].end) }) }), strip(e)))) return undefined;
  const reveal = (xs: string[]) => xs.map(map);
  if (!same(reveal(c.lesson.intro), l.intro) || !same(c.lesson.steps.map((s) => ({ ...s, show: reveal(s.show) })), l.steps)) return undefined;
  return src;
}
