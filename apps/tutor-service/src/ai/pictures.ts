// AC.05: finds the linked list, tree, graph or calls in a recorded run and draws them. They are told apart by their shape
// in the run (next, left and right, children, places that lead to places, a function that calls itself), never by a name.
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { STEP_LIMITS as L, type StepLook, type StepView, type TreeNode } from "../../../../libs/canvas-core/src";
import { isBag, madeBy, text } from "./run-code";

type Bag = Record<string, unknown>;
const MOST = 40, COPY = 60; // nodes followed, values copied, for one step
const isScalar = (x: unknown) => ["number", "string", "boolean"].includes(typeof x);
const link = (x: unknown) => x === null || x === undefined || isBag(x);

/** list: it has a next. tree: it has a left or right, or children. */
const kindOf = (x: unknown): "list" | "tree" | undefined => {
  if (!isBag(x)) return undefined;
  if ((Object.hasOwn(x, "left") || Object.hasOwn(x, "right")) && link(x.left) && link(x.right)) return "tree";
  if (Object.hasOwn(x, "next") && link(x.next)) return "list";
  const c = Object.hasOwn(x, "children") ? x.children : undefined;
  return c instanceof Map || Array.isArray(c) || isBag(c) ? ([...(c instanceof Map ? c.values() : Object.values(c as Bag))].every(isBag) ? "tree" : undefined) : undefined;
};
export const isNode = (x: unknown): x is Bag => kindOf(x) !== undefined;
const VALUE = ["val", "value", "data", "v", "key", "name", "element", "id"];
/** What is written in the box of a node: its value. */
export const nodeText = (x: Bag): string => { const k = VALUE.find((n) => isScalar(x[n])) ?? Object.keys(x).find((n) => typeof x[n] === "number" || typeof x[n] === "string"); return k === undefined ? "•" : String(x[k]).slice(0, 8) || "•"; };

/** A whole list or tree as an answer: 3 → 2 → 1. undefined: not one. */
export function answerText(x: unknown): string | undefined {
  const kind = kindOf(x); if (!kind || !isBag(x)) return undefined;
  if (kind === "tree") return `the tree with ${nodeText(x)} at the top`;
  const out: string[] = [], met = new Set<unknown>(); let n: unknown = x;
  while (isNode(n) && !met.has(n) && out.length < 12) { met.add(n); out.push(nodeText(n)); n = n.next; }
  return `${out.join(" → ")}${isNode(n) ? (met.has(n) ? `, then back to ${nodeText(n)}` : " → …") : ""}`;
}
/** [1, 2, 3] as linked boxes, or as a tree filled row by row (null: nothing there). `key`: the name the code reads the value by. */
export function linked(values: unknown[], is: "list" | "tree", key: string): unknown {
  const bag = (o: Bag): Bag => Object.assign(Object.create(null), o);
  if (is === "list") return values.reduceRight((next: unknown, v) => bag({ [key]: v, next }), null);
  const all = values.map((v) => (v === null ? null : bag({ [key]: v, left: null, right: null }))), wait = all.slice(0, 1); let i = 1;
  for (let n = wait.shift(); n; n = wait.shift()) for (const side of ["left", "right"]) { const kid = all[i++]; if (kid) { n[side] = kid; wait.push(kid); } }
  return all[0] ?? null;
}
const ids = new WeakMap<object, number>(); let made = 0;
const idOf = (x: object) => { let i = ids.get(x); if (i === undefined) ids.set(x, (i = ++made)); return i; };
/** A node as it was at one step: later changes to it do not show. */
export class Tag { constructor(readonly id: number, readonly t: string) {} toString() { return this.t; } }
type Seen = { t: string; kind: "list" | "tree"; next?: number; prev?: number; kids?: number[] };
class Thing { constructor(readonly t: string) {} toString() { return this.t; } } // an object of a class: its fields are shown, not the object
export type Pointed = { world: Map<number, Seen>; at: [string, number][]; copy: (x: unknown) => unknown };
export type Call = { id: number; name: string; args: unknown[]; up?: number; from: number; to?: number; value?: unknown; again?: boolean; told?: boolean };

/** Everything the variables of one step lead to, copied. */
export function still(names: [string, unknown][], waiting: unknown[]): Pointed {
  const world = new Map<number, Seen>(), at: [string, number][] = [];
  const go = (x: unknown, as?: string): number => {
    const todo: [unknown, string | undefined][] = [[x, as]];
    for (let job = todo.pop(); job; job = todo.pop()) {
      const [n, t] = job, kind = kindOf(n); if (!kind || !isBag(n)) continue;
      const id = idOf(n); if (world.has(id)) { if (t) world.get(id)!.t = t; continue; } if (world.size >= MOST) continue;
      if (kind === "list") { world.set(id, { t: nodeText(n), kind, next: isNode(n.next) ? idOf(n.next) : undefined }); todo.push([n.next, undefined]); continue; }
      const c = n.children, named = c instanceof Map ? [...c] : isBag(c) ? Object.entries(c) : undefined, kids: [unknown, string | undefined][] = named ? named.map(([k, y]) => [y, text(k).slice(0, 8)]) : Array.isArray(c) ? c.map((y) => [y, undefined]) : [[n.left, undefined], [n.right, undefined]];
      world.set(id, { t: t ?? (named ? "•" : nodeText(n)), kind, kids: kids.map(([y]) => (isNode(y) ? idOf(y) : -1)) }); todo.push(...kids.reverse());
    }
    return isNode(x) ? idOf(x) : -1;
  };
  for (const [n, x] of names) if (isNode(x)) at.push([n, go(x)]);
  const inside = (x: unknown, depth = 0): void => { if (isNode(x)) go(x); else if (depth < 2 && (Array.isArray(x) || x instanceof Set)) for (const y of [...x].slice(0, COPY)) inside(y, depth + 1); else if (depth < 2 && x instanceof Map) for (const p of [...x].slice(0, COPY)) inside(p, depth + 1); };
  waiting.forEach((x) => inside(x)); names.forEach(([, x]) => inside(x));
  const copy = (x: unknown, depth = 0): unknown => {
    if (x === null || typeof x !== "object") return x;
    if (isNode(x)) return new Tag(idOf(x), nodeText(x));
    if (depth > 3) return "…";
    if (madeBy(x)) return new Thing(`a ${madeBy(x)}`);
    if (Array.isArray(x)) return Array.from(x.slice(0, COPY), (y) => copy(y, depth + 1));
    if (x instanceof Map) return new Map([...x].slice(0, COPY).map(([k, y]) => [copy(k, depth + 1), copy(y, depth + 1)]));
    if (x instanceof Set) return new Set([...x].slice(0, COPY).map((y) => copy(y, depth + 1)));
    return depth || !isBag(x) ? x : Object.assign(Object.create(null), Object.fromEntries(Object.entries(x).slice(0, COPY).map(([k, y]) => [k, copy(y, depth + 1)])));
  };
  return { world, at, copy: (x) => copy(x) };
}

const brief = (x: unknown): string => (isNode(x) ? nodeText(x) : x === null || x === undefined ? String(x) : Array.isArray(x) ? (x.length > 5 ? `${x.length} items` : `[${x.map(brief).join(", ")}]`) : typeof x === "object" || typeof x === "function" ? "…" : typeof x === "string" ? `"${x.slice(0, 10)}"` : text(x).slice(0, 10));
/** A call as the card writes it: fib(3). */
export const called = (c: Call) => `${c.name}(${c.args.map(brief).join(", ")})`.slice(0, 40);

type Shot = { held: Map<string, unknown>; seen: Pointed; calls: number[] };
type About = { calls: Call[]; inTest: Set<string>; follows: Map<string, { at: Set<string>; to: Set<string>; used: boolean }>; stacks: Set<string>; squares: Set<string>; order: string[] };
type Lead = { used: Set<string>; count: number; first: (i: number) => StepView[]; last: (i: number) => StepView[] };

/** Between two turns the variable does not exist: the place it stood on stays, but not on the last step. */
const carry = <T,>(x: T | undefined, i: number, all: (T | undefined)[]): T | undefined => x ?? (i < all.length - 1 && all.slice(i + 1).some((y) => y !== undefined) ? all.slice(0, i).findLast((y) => y !== undefined) : undefined);
export function shapes(shots: Shot[], a: About): Lead {
  const { calls } = a, used = new Set<string>(), views: ((i: number) => StepView)[] = [];
  const again = new Set(calls.filter((c) => c.again).map((c) => c.name)), mine = calls.filter((c) => again.has(c.name)); // the functions that call themselves
  const active = (i: number) => shots[i].calls.map((id) => calls[id]).filter((c) => c && again.has(c.name));
  const ended = (c: Call, i: number) => c.to !== undefined && c.to <= i;
  /** The variable that moves along: the one a loop tests, else the one that stands on the most nodes. */
  const mover = (kind: "list" | "tree"): string | undefined => {
    const stood = new Map<string, Set<number>>();
    for (const s of shots) for (const [n, id] of s.seen.at) if (s.seen.world.get(id)?.kind === kind) stood.set(n, (stood.get(n) ?? new Set()).add(id));
    return [...stood].filter(([, x]) => x.size > 1).sort(([n, x], [m, y]) => Number(a.inTest.has(m)) - Number(a.inTest.has(n)) || y.size - x.size)[0]?.[0];
  };
  const waits = (i: number): Set<number> => { const out = new Set<number>(); for (const [, x] of shots[i].held) if (Array.isArray(x)) for (const y of x) { const t = Array.isArray(y) ? y[0] : y; if (t instanceof Tag) out.add(t.id); } return out; };
  const nodes = (kind: "list" | "tree") => { const all: number[] = []; for (const s of shots) for (const [id, x] of s.seen.world) if (x.kind === kind && !all.includes(id)) all.push(id); return all; };

  const inList = nodes("list");
  if (inList.length > 0 && inList.length <= L.items) {
    const place: number[] = []; // boxes keep their place: a new one goes next to the node it hangs on
    for (const s of shots) for (const [id, x] of s.seen.world) if (x.kind === "list" && !place.includes(id)) {
      const before = [...s.seen.world].find(([k, y]) => y.next === id && place.includes(k))?.[0], after = x.next !== undefined ? place.indexOf(x.next) : -1;
      place.splice(before !== undefined ? place.indexOf(before) + 1 : after >= 0 ? after : place.length, 0, id);
    }
    const lead = mover("list"), bare = (n: string) => (n.startsWith("this.") ? n.slice(5) : n);
    views.push((i) => {
      const { world, at } = shots[i].seen, here = place.filter((id) => world.has(id)), now = at.find(([n]) => n === lead)?.[1];
      return { kind: "list", items: here.map((id) => world.get(id)!.t), next: here.map((id) => here.indexOf(world.get(id)!.next ?? -1)), marks: at.filter(([, id]) => here.includes(id)).slice(0, 8).map(([n, id]) => [bare(n).slice(0, 14), here.indexOf(id)]), ...(now !== undefined && here.includes(now) && { at: here.indexOf(now) }) };
    });
  }
  const inTree = nodes("tree"); let tree = false;
  if (inTree.length > 0 && inTree.length <= L.nodes) {
    tree = true;
    const lead = mover("tree"), arg = (c: Call) => { const n = c.args.find((x) => kindOf(x) === "tree"); return n ? idOf(n as object) : undefined; }, rec = mine.some((c) => arg(c) !== undefined);
    const stand = shots.map((s, i) => (rec ? (active(i).length ? arg(active(i).at(-1)!) : undefined) : s.seen.at.find(([n]) => n === lead)?.[1])).map(carry), been: Set<number>[] = [];
    stand.forEach((x, i) => been.push(new Set([...(been[i - 1] ?? []), ...(x === undefined ? [] : [x])])));
    views.push((i) => {
      const { world } = shots[i].seen, all = [...world].filter(([, x]) => x.kind === "tree"), kid = new Set(all.flatMap(([, x]) => x.kids!)), out: TreeNode[] = [], had = new Set<number>(), wait = rec ? new Set(active(i).slice(0, -1).map(arg)) : waits(i);
      const over = rec ? new Set(mine.filter((c) => ended(c, i) && !active(i).some((x) => arg(x) === arg(c))).map(arg)) : been[i];
      const go = (id: number): number => {
        const x = world.get(id); if (!x || had.has(id)) return -1; had.add(id);
        const answer = rec ? mine.findLast((c) => arg(c) === id && ended(c, i) && isScalar(c.value))?.value : undefined, is: StepLook | undefined = id === stand[i] ? "at" : wait.has(id) ? "wait" : over.has(id) ? "done" : undefined;
        const at = out.push({ t: x.t, kids: [], ...(is && { is }), ...(answer !== undefined && { v: text(answer).slice(0, 8) }) }) - 1; out[at].kids = x.kids!.map((k) => (k < 0 ? -1 : go(k))); return at;
      };
      all.filter(([id]) => !kid.has(id)).forEach(([id]) => go(id));
      return { kind: "tree", nodes: out };
    });
  }
  const graph = views.length ? undefined : graphOf(shots, a, active);
  if (graph) { used.add(graph.name); views.push(graph.view); }
  if (!views.length && mine.length > 1 && mine.length <= L.nodes) { // no other picture: the calls themselves are the tree
    const many = Math.max(...mine.map((c) => c.args.length)), kinds = Array.from({ length: many }, (_, k) => ({ k, n: mine.every((c) => isScalar(c.args[k]) || c.args[k] === undefined) ? new Set(mine.map((c) => c.args[k])).size : 0 })).filter((x) => x.n > 1).sort((x, y) => y.n - x.n).slice(0, 2).map((x) => x.k).sort();
    const up = (c: Call): number => { let p = c.up === undefined ? undefined : calls[c.up]; while (p && !again.has(p.name)) p = p.up === undefined ? undefined : calls[p.up]; return p ? mine.indexOf(p) : -1; }, parent = mine.map(up);
    views.push((i) => {
      const on = active(i), now = on.at(-1);
      return { kind: "tree", label: `Calls of ${[...again].join(" or ")}`, nodes: mine.map((c, k) => ({ t: (kinds.length ? kinds.map((x) => text(c.args[x])).join(",") : String(k + 1)).slice(0, L.cell), kids: parent.flatMap((p, j) => (p === k ? [j] : [])), is: c.from > i ? "hide" : c === now ? "at" : on.includes(c) ? "wait" : "done", ...(ended(c, i) && c.value !== undefined && brief(c.value).length < 9 && { v: brief(c.value) }) })) };
    });
  }
  const waiting = mine.length > 1;
  return { used, count: views.length + Number(waiting), first: (i) => views.map((v) => v(i)), last: (i) => (waiting ? [{ kind: "calls", label: "Calls waiting for an answer", items: active(i).slice(-6).map(called) }] : []) };
}

type Edges = Map<string, [string, string][]>; // place -> where it leads, with a weight
function edgesOf(x: unknown): Edges | undefined {
  const rows: [unknown, unknown][] | undefined = x instanceof Map ? [...x] : Array.isArray(x) ? x.map((y, i) => [i, y]) : isBag(x) ? Object.entries(x) : undefined;
  if (!rows?.length || !rows.every(([, y]) => Array.isArray(y) || y instanceof Set)) return undefined;
  const out: Edges = new Map();
  for (const [k, y] of rows) out.set(text(k), [...(y as Iterable<unknown>)].map((e) => { const v = Array.isArray(e) ? e : isBag(e) ? Object.values(e) : [e]; return [text(v[0]), v.length > 1 && isScalar(v[1]) ? text(v[1]).slice(0, 6) : ""]; }));
  if (Array.isArray(x) && ![...out.values()].flat().every(([to]) => out.has(to))) return undefined; // numbers that are not places: a table
  return out;
}
function graphOf(shots: Shot[], a: About, active: (i: number) => Call[]): { name: string; view: (i: number) => StepView } | undefined {
  for (const [name, f] of a.follows) {
    if (!f.used || a.squares.has(name)) continue;
    const held = shots.map((s) => edgesOf(s.held.get(name))), full = held.findLast((x) => x && [...x.values()].some((y) => y.length)); if (!full) continue;
    const names = [...new Set([...full.keys(), ...[...full.values()].flat().map(([to]) => to)])]; if (names.length > 10) continue;
    const value = (i: number, of: Set<string>) => { for (const n of of) { const x = shots[i].held.get(n); if (x !== undefined && names.includes(text(x))) return text(x); } return undefined; };
    const stand = shots.map((_, i) => value(i, f.at)).map(carry), start = stand.find((x) => x !== undefined) ?? names.find((n) => ![...full.values()].flat().some(([to]) => to === n)) ?? names[0], depth = new Map([[start, 0]]), walk = [start];
    for (const x of walk) for (const [to] of full.get(x) ?? []) if (!depth.has(to)) { depth.set(to, depth.get(x)! + 1); walk.push(to); }
    const far = Math.max(...depth.values()) + 1, been: Set<string>[] = []; stand.forEach((x, i) => been.push(new Set([...(been[i - 1] ?? []), ...(x === undefined ? [] : [x])])));
    return { name, view: (i) => {
      const now = stand[i], wait = new Set<string>(), g = held[i] ?? new Map() as Edges, to = value(i, f.to), edges = [...g].flatMap(([x, y]) => y.map(([t, w]): [number, number, string] => [names.indexOf(x), names.indexOf(t), w])).filter(([, t]) => t >= 0).slice(0, L.edges);
      for (const n of a.stacks) { const x = shots[i].held.get(n); if (Array.isArray(x)) for (const y of x) wait.add(text(Array.isArray(y) ? y.find((z) => names.includes(text(z))) : y)); }
      for (const c of active(i).slice(0, -1)) for (const x of c.args) if (isScalar(x)) wait.add(text(x));
      const on = now === undefined || to === undefined ? -1 : edges.findIndex(([x, y]) => names[x] === now && names[y] === to);
      return { kind: "graph", nodes: names.map((n) => { const is: StepLook | undefined = n === now ? "at" : wait.has(n) ? "wait" : been[i].has(n) ? "done" : undefined; return { t: n.slice(0, L.cell), layer: depth.get(n) ?? far, ...(is && { is }) }; }), edges, ...(on >= 0 && { on }) };
    } };
  }
  return undefined;
}
