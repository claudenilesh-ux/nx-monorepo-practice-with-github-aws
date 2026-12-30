// AC.04: runs a learner's JavaScript to record its steps, without ever running it as JavaScript. acorn reads the text,
// and this file walks the tree itself: nothing reaches eval, Function or vm. The code sees only the names in `globals`,
// and arrays, strings, Maps and Sets only through the methods listed here, so there is no way to a host object, a
// prototype, the network or the process. Work, time, depth and the size of every value are limited.
// Two rules keep it closed: a host function is never given a value that JavaScript would turn into text or a number by
// itself (`text` and `num` do it, bounded), and no property is ever read that is not listed.
import { parse, parseExpressionAt, type AnyNode, type Expression, type Pattern, type Program, type Statement } from "acorn";

const MAX_OPS = 20_000, MAX_LOOK_OPS = 200_000, MAX_MS = 500, MAX_SIZE = 5_000, MAX_DEPTH = 150;

/** Why a run ended: "loop" never finished or grew too big, "crash" a mistake in the code itself, "unsupported" something this runner cannot read. */
export class Stop extends Error { line?: number; constructor(readonly why: "loop" | "crash" | "unsupported", message: string) { super(message); } }
const cannot = (what: string): never => { throw new Stop("unsupported", what); };
const crash = (what: string): never => { throw new Stop("crash", what); };
const big = (n: number) => { if (n > MAX_SIZE) throw new Stop("loop", "a value grew too big"); };

type Fn = (...a: unknown[]) => unknown;
type Bag = Record<string, unknown>;
/** Shows a value of the code: `look("nums[i]")`, with `extra` names if given. It can read, never change anything, and still works after the run. */
export type Look = (expression: string, extra?: Record<string, unknown>) => unknown;
/** Called with each statement: "reached" before a statement or a loop's turn runs; "done" after any statement has run. */
export type Hook = (statement: AnyNode, look: Look, moment: "reached" | "tested" | "done", value?: unknown) => void; // tested: an if whose answer is `value`, before its branch runs; done: `value` is what a return gave back
/** Called when a function of the code starts and when it gives its value back. */
export type CallHook = (moment: "start" | "end", call: { id: number; name: string; args: unknown[]; self?: unknown; line: number }, look: Look, value?: unknown) => void;

class Scope {
  readonly v = new Map<string, unknown>(); readonly fixed = new Set<string>(); me?: Me; // me: what "this" is inside a function
  constructor(readonly up?: Scope, readonly fn = false) {}
  find(n: string): Scope | undefined { return this.v.has(n) ? this : this.up?.find(n); }
  get home(): Scope { return this.fn || !this.up ? this : this.up.home; } // where `var` lives
}
class Returned { constructor(readonly value: unknown) {} }
/** A class of the code. An object made from it stays a plain bag; `kin` remembers the class, so nothing on a real prototype is ever reached. */
type Klass = { name: string; up?: Klass; methods: Bag; gets: Bag; sets: Bag; own: Bag; fresh: (self: Bag) => void; init?: Invoke };
type Me = { self: unknown; ready: boolean; home?: Klass; still?: boolean }; // ready: super() has run; still: a static method
type Invoke = (me: Me | undefined, a: unknown[]) => unknown;
const kin = new WeakMap<object, Klass | Fn>(), klasses = new WeakMap<Fn, Klass>(), invokes = new WeakMap<Fn, Invoke>(), builders = new WeakSet<Fn>(), called = new WeakMap<Fn, string>();
const PRIVATE = "\0"; // a private name (#head) is kept under a key no code can write by accident
const inherited = (k: Klass | Fn | undefined, table: "methods" | "gets" | "sets" | "own", n: string): Fn | undefined => { for (let at = typeof k === "function" ? undefined : k; at; at = at.up) if (Object.hasOwn(at[table], n)) return at[table][n] as Fn; return undefined; };
/** The class of an object of the code, by name; undefined for a plain one. */
export const madeBy = (x: unknown): string | undefined => { const k = x !== null && typeof x === "object" ? kin.get(x) : undefined; return typeof k === "function" ? called.get(k) ?? "object" : k?.name; };
const SHORT = Symbol("?."); // the rest of a?.b.c is skipped
const BREAK = Symbol("break"), CONTINUE = Symbol("continue");
type End = Returned | typeof BREAK | typeof CONTINUE | undefined;

const bag = (from: Record<string, unknown> = {}): Bag => Object.assign(Object.create(null), from);
export const isBag = (x: unknown): x is Bag => typeof x === "object" && x !== null && Object.getPrototypeOf(x) === null;

/** A value as text, never longer than a few thousand characters: a nested or endless structure is cut, not followed. */
export function text(x: unknown): string {
  let left = 400; // values read
  const go = (v: unknown, depth: number): string => {
    if (left-- <= 0 || depth > 6) return "…";
    if (Array.isArray(v)) return `[${Array.from(v.slice(0, 60), (y) => go(y, depth + 1)).join(", ")}]`;
    if (v instanceof Map) return `{${[...v].slice(0, 60).map(([k, y]) => `${go(k, depth + 1)}: ${go(y, depth + 1)}`).join(", ")}}`;
    if (v instanceof Set) return `{${[...v].slice(0, 60).map((y) => go(y, depth + 1)).join(", ")}}`;
    if (isBag(v)) return `{${Object.entries(v).slice(0, 60).map(([k, y]) => `${k.replace(PRIVATE, "")}: ${go(y, depth + 1)}`).join(", ")}}`;
    return typeof v === "function" ? "a function" : String(v);
  };
  return go(x, 0);
}
// what JavaScript does by itself when an object is used as text or a number, bounded
const joined = (a: unknown[], by = ","): string => { let s = ""; for (let i = 0; i < a.length; i++) { s += (i ? by : "") + (a[i] === null || a[i] === undefined ? "" : plain(a[i])); big(s.length); } return s; };
const flat = (a: unknown[], depth: number, out: unknown[] = []): unknown[] => { for (const x of a) { if (Array.isArray(x) && depth > 0) flat(x, depth - 1, out); else out.push(x); big(out.length); } return out; };
let nesting = 0; // an array inside itself, or shared many times over
const plain = (v: unknown): string => {
  if (v === null || typeof v !== "object") return typeof v === "function" ? "function" : String(v);
  if (inherited(kin.get(v), "methods", "toString") || inherited(kin.get(v), "methods", "valueOf")) return cannot("an object that turns itself into text");
  if (!Array.isArray(v)) return "[object Object]";
  if (nesting > 3) return cannot("arrays nested this deep as text");
  nesting++;
  try { return joined(v); } finally { nesting--; }
};
const prim = (v: unknown) => (v !== null && (typeof v === "object" || typeof v === "function") ? plain(v) : v) as number;
const num = (v: unknown) => Number(prim(v));
const int = (v: unknown) => (v === undefined ? undefined : num(v));
const fn = (v: unknown): Fn => (typeof v === "function" ? (v as Fn) : crash("something that is not a function was called"));
const list = (v: unknown): unknown[] => {
  if (typeof v === "string" || Array.isArray(v) || v instanceof Map || v instanceof Set) { const l = [...(v as Iterable<unknown>)]; big(l.length); return l; }
  return crash(`${text(v).slice(0, 40)} cannot be looped over`);
};

const order = (a: unknown, b: unknown) => { const x = plain(a), y = plain(b); return x < y ? -1 : x > y ? 1 : 0; };
type Methods<T> = Record<string, (o: T, ...a: unknown[]) => unknown>;
// changes: refused while a picture is being taken
const ARRAY_CHANGES: Methods<unknown[]> = {
  push: (o, ...a) => { big(o.length + a.length); return o.push(...a); }, pop: (o) => o.pop(), shift: (o) => o.shift(), unshift: (o, ...a) => { big(o.length + a.length); return o.unshift(...a); },
  splice: (o, ...a) => { big(o.length + a.length); return a.length < 2 ? o.splice(num(a[0])) : o.splice(num(a[0]), num(a[1]), ...a.slice(2)); },
  reverse: (o) => o.reverse(), fill: (o, x, a, b) => o.fill(x, int(a), int(b)),
  sort: (o, f) => o.sort(f === undefined ? order : (a, b) => num(fn(f)(a, b))),
};
const ARRAY: Methods<unknown[]> = {
  slice: (o, a, b) => o.slice(int(a), int(b)), concat: (o, ...a) => flat([o, ...a], 1), join: (o, by) => joined(o, by === undefined ? "," : plain(by)),
  indexOf: (o, x, i) => o.indexOf(x, int(i) ?? 0), lastIndexOf: (o, x) => o.lastIndexOf(x), includes: (o, x) => o.includes(x), at: (o, i) => o.at(num(i)), toString: (o) => joined(o),
  flat: (o, d) => flat(o, Math.min(int(d) ?? 1, 3)), keys: (o) => [...o.keys()], values: (o) => [...o], entries: (o) => [...o.entries()],
  map: (o, f) => o.map((x, i) => fn(f)(x, i, o)), filter: (o, f) => o.filter((x, i) => fn(f)(x, i, o)), forEach: (o, f) => o.forEach((x, i) => fn(f)(x, i, o)),
  some: (o, f) => o.some((x, i) => fn(f)(x, i, o)), every: (o, f) => o.every((x, i) => fn(f)(x, i, o)), find: (o, f) => o.find((x, i) => fn(f)(x, i, o)), findIndex: (o, f) => o.findIndex((x, i) => fn(f)(x, i, o)),
  findLast: (o, f) => o.findLast((x, i) => fn(f)(x, i, o)), findLastIndex: (o, f) => o.findLastIndex((x, i) => fn(f)(x, i, o)), flatMap: (o, f) => flat(o.map((x, i) => fn(f)(x, i, o)), 1), toReversed: (o) => [...o].reverse(), toSorted: (o, f) => ARRAY_CHANGES.sort([...o], f),
  reduceRight: (o, f, ...a) => (a.length ? o.reduceRight((t, x, i) => fn(f)(t, x, i, o), a[0]) : o.length ? o.reduceRight((t, x, i) => fn(f)(t, x, i, o)) : crash("reduceRight was used on an empty array")),
  reduce: (o, f, ...a) => (a.length ? o.reduce((t, x, i) => fn(f)(t, x, i, o), a[0]) : o.length ? o.reduce((t, x, i) => fn(f)(t, x, i, o)) : crash("reduce was used on an empty array")),
};
const swapped = (o: string, a: unknown, b: unknown, most: number): string => { // text for text: "$&" and an empty search are not read
  const find = plain(a), to = typeof b === "function" ? cannot("replace with a function") : plain(b); if (!find || to.includes("$")) return cannot("that kind of replace");
  let out = "", at = 0; for (let k = 0; k < most; k++) { const i = o.indexOf(find, at); if (i < 0) break; out += o.slice(at, i) + to; big(out.length); at = i + find.length; } big(out.length + o.length - at); return out + o.slice(at);
};
const STRING: Methods<string> = {
  charAt: (o, i) => o.charAt(num(i ?? 0)), charCodeAt: (o, i) => o.charCodeAt(num(i ?? 0)), at: (o, i) => o.at(num(i)), indexOf: (o, x, i) => o.indexOf(plain(x), int(i)), lastIndexOf: (o, x) => o.lastIndexOf(plain(x)),
  includes: (o, x) => o.includes(plain(x)), startsWith: (o, x, i) => o.startsWith(plain(x), int(i)), endsWith: (o, x) => o.endsWith(plain(x)), slice: (o, a, b) => o.slice(int(a), int(b)), substring: (o, a, b) => o.substring(num(a), int(b)),
  split: (o, by) => (by === undefined ? [o] : o.split(plain(by))), toLowerCase: (o) => o.toLowerCase(), toUpperCase: (o) => o.toUpperCase(), trim: (o) => o.trim(), toString: (o) => o, localeCompare: (o, x) => o.localeCompare(plain(x), "en"),
  trimStart: (o) => o.trimStart(), trimEnd: (o) => o.trimEnd(), substr: (o, a, n) => { const from = num(a) < 0 ? Math.max(0, o.length + num(a)) : num(a); return o.slice(from, n === undefined ? undefined : from + Math.max(0, num(n))); }, codePointAt: (o, i) => o.codePointAt(num(i ?? 0)),
  replace: (o, a, b) => swapped(o, a, b, 1), replaceAll: (o, a, b) => swapped(o, a, b, Infinity),
  repeat: (o, n) => { const k = num(n); if (!(k >= 0)) crash("repeat needs a number of times"); big(o.length * k); return o.repeat(k); },
  concat: (o, ...a) => o + joined(a, ""), padStart: (o, n, x) => { big(num(n)); return o.padStart(num(n), x === undefined ? " " : plain(x)); }, padEnd: (o, n, x) => { big(num(n)); return o.padEnd(num(n), x === undefined ? " " : plain(x)); },
};
const NUMBER: Methods<number> = { toString: (o, base) => (base === undefined ? String(o) : num(base) >= 2 && num(base) <= 36 ? o.toString(num(base)) : crash("a number base must be 2 to 36")), toFixed: (o, d) => o.toFixed(Math.max(0, Math.min(20, int(d) ?? 0))) };
const MAP_CHANGES: Methods<Map<unknown, unknown>> = { set: (o, k, x) => { big(o.size + 1); return o.set(k, x); }, delete: (o, k) => o.delete(k), clear: (o) => o.clear() };
const MAP: Methods<Map<unknown, unknown>> = { get: (o, k) => o.get(k), has: (o, k) => o.has(k), keys: (o) => [...o.keys()], values: (o) => [...o.values()], entries: (o) => [...o], forEach: (o, f) => o.forEach((x, k) => fn(f)(x, k, o)) };
const SET_CHANGES: Methods<Set<unknown>> = { add: (o, x) => { big(o.size + 1); return o.add(x); }, delete: (o, x) => o.delete(x), clear: (o) => o.clear() };
const SET: Methods<Set<unknown>> = { has: (o, x) => o.has(x), keys: (o) => [...o], values: (o) => [...o], forEach: (o, f) => o.forEach((x) => fn(f)(x, x, o)) };

// the only names the code finds: each bag is new for every run
const globals = (): Bag => bag({
  Infinity, NaN, undefined,
  Math: bag({ PI: Math.PI, E: Math.E, ...Object.fromEntries((["max", "min", "floor", "ceil", "abs", "round", "sqrt", "cbrt", "pow", "trunc", "sign", "log", "log2", "log10", "hypot", "exp"] as const).map((k) => [k, (...a: unknown[]) => (Math[k] as (...n: number[]) => number)(...a.map(num))])) }),
  Number: (x: unknown = 0) => num(x), String: (x: unknown = "") => plain(x), Boolean: (x: unknown) => !!x,
  parseInt: (x: unknown, base: unknown) => parseInt(plain(x), int(base)), parseFloat: (x: unknown) => parseFloat(plain(x)), isNaN: (x: unknown) => isNaN(num(x)),
  Array: (...a: unknown[]) => made("Array", a), Map: (...a: unknown[]) => made("Map", a), Set: (...a: unknown[]) => made("Set", a),
  Object: () => cannot("Object()"), console: bag({ log: () => undefined }),
});
// Number.MAX_SAFE_INTEGER, Object.keys and the like: read by name, because a function has no readable properties here
const STATICS: Record<string, Record<string, unknown>> = {
  Number: { MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER, MIN_SAFE_INTEGER: Number.MIN_SAFE_INTEGER, MAX_VALUE: Number.MAX_VALUE, MIN_VALUE: Number.MIN_VALUE, POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity, isInteger: (x: unknown) => Number.isInteger(x), isNaN: (x: unknown) => Number.isNaN(x), isFinite: (x: unknown) => Number.isFinite(x), parseInt: (x: unknown, base: unknown) => parseInt(plain(x), int(base)), parseFloat: (x: unknown) => parseFloat(plain(x)) },
  String: { fromCharCode: (...a: unknown[]) => String.fromCharCode(...a.map(num)) },
  Array: { isArray: (x: unknown) => Array.isArray(x), of: (...a: unknown[]) => a,
    from: (x: unknown, f: unknown) => { const n = isBag(x) ? num(x.length ?? 0) : 0; if (isBag(x)) big(n); const l = isBag(x) ? Array.from({ length: Math.max(0, n || 0) }) : list(x); return f === undefined ? l : l.map((y, i) => fn(f)(y, i)); } },
  Object: { keys: (o: unknown) => pairs(o).map(([k]) => k), values: (o: unknown) => pairs(o).map(([, x]) => x), entries: (o: unknown) => pairs(o), fromEntries: (l: unknown) => { const o = bag(); for (const p of list(l)) o[name(list(p)[0])] = list(p)[1]; return o; } },
};
const pairs = (o: unknown): [string, unknown][] => (isBag(o) ? Object.entries(o).filter(([k]) => !k.startsWith(PRIVATE)) : Array.isArray(o) || typeof o === "string" ? Object.entries(o) : o === null || o === undefined ? crash(`${o} has no keys`) : []);
const made = (what: string, a: unknown[]): unknown => {
  if (what === "Map") return new Map(a[0] === undefined || a[0] === null ? [] : list(a[0]).map((p) => { const [k, x] = list(p); return [k, x] as [unknown, unknown]; }));
  if (what === "Set") return new Set(a[0] === undefined || a[0] === null ? [] : list(a[0]));
  if (a.length !== 1 || typeof a[0] !== "number") return a;
  if (!Number.isInteger(a[0]) || a[0] < 0) crash("an array cannot have that length");
  big(a[0]); return Array(a[0]);
};
/** The two boxes LeetCode describes in a comment and never defines. */
const NODES: Record<string, Fn> = { ListNode: (val = 0, next = null) => bag({ val, next }), TreeNode: (val = 0, left = null, right = null) => bag({ val, left, right }) };
const name = (k: unknown): string => { const s = plain(k); return s === "__proto__" || s === "constructor" || s === "prototype" ? cannot(`the name ${s}`) : s; };

const BIN: Record<string, (a: number, b: number) => unknown> = { // operands are already plain values (prim)
  "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b, "**": (a, b) => a ** b,
  "<": (a, b) => a < b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, ">=": (a, b) => a >= b,
  "&": (a, b) => a & b, "|": (a, b) => a | b, "^": (a, b) => a ^ b, "<<": (a, b) => a << b, ">>": (a, b) => a >> b, ">>>": (a, b) => a >>> b,
};
const HOST = ["window", "document", "require", "module", "exports", "process", "alert", "prompt", "localStorage", "arguments"];
const KIND: Record<string, string> = { NewExpression: "that kind of object", TryStatement: "try and catch", ImportDeclaration: "imports", AwaitExpression: "await", YieldExpression: "generators", LabeledStatement: "labels", TaggedTemplateExpression: "tagged text" };

/** The program as a tree. Throws a SyntaxError when it is not JavaScript. */
export const readCode = (code: string): Program => { // some learners paste an `export`, so it is read as a module when it is not a script
  try { return parse(code, { ecmaVersion: 2023, locations: true }); } catch { return parse(code, { ecmaVersion: 2023, locations: true, sourceType: "module" }); }
};
/** What in this program the runner cannot read, in plain words, and its line; undefined when nothing stands out. */
export function unreadable(n: unknown): { what: string; line: number } | undefined {
  if (Array.isArray(n)) { for (const x of n) { const w = unreadable(x); if (w) return w; } return undefined; }
  if (!n || typeof n !== "object" || n instanceof RegExp) return undefined;
  const o = n as { type?: string; regex?: unknown; async?: boolean; generator?: boolean; loc?: { start: { line: number } } }, found = (what: string) => ({ what, line: o.loc?.start.line ?? 0 });
  if (o.regex) return found("regular expressions");
  if (o.async || o.generator) return found(o.async ? "async code" : "generators");
  if (o.type && o.type !== "NewExpression" && Object.hasOwn(KIND, o.type)) return found(KIND[o.type]);
  for (const [k, x] of Object.entries(o)) if (k !== "loc" && x && typeof x === "object") { const w = unreadable(x); if (w) return w; }
  return undefined;
}
/** An example as values: `code` is an expression of the learner's language, read in their program; `is` is ready to use. */
export type Given = { of: string; args: ({ code: string } | { is: () => unknown })[] }; // is: made anew for each run, because the code may change it
/** One expression and nothing after it. */
export function readExpression(source: string): Expression {
  const n = parseExpressionAt(source, 0, { ecmaVersion: 2023 });
  if (source.slice(n.end).trim()) throw new SyntaxError(`unexpected text after "${source.slice(0, n.end)}"`);
  return n;
}

/**
 * Runs `call` (one call of a function in the program), or the program itself when `call` is empty, and tells `hook`
 * about every statement. The program's own top-level calls (its console.log) are skipped when there is a `call`.
 */
export function runCode(tree: Program, call: string | Given, hook?: Hook, onCall?: CallHook): { result: unknown } {
  const until = Date.now() + MAX_MS;
  let ops = 0, lookOps = 0, looking = false, depth = 0, on = false, callId = 0;
  const work = (n = 1) => {
    if (looking ? (lookOps += n) > MAX_LOOK_OPS : (ops += n) > MAX_OPS) throw new Stop("loop", "it never finished");
    if (Date.now() > until) throw new Stop("loop", "it never finished"); // ponytail: a clock read per operation is cheap next to walking the tree
  };
  const G = new Scope(undefined, true), builtin = globals();
  for (const [k, x] of Object.entries(builtin)) G.v.set(k, x);
  const root = new Scope(G, true);

  const get = (n: string, s: Scope) => { const at = s.find(n); return at ? at.v.get(n) : n in globalThis || HOST.includes(n) ? cannot(n) : crash(`${n} is not defined`); };
  const set = (n: string, x: unknown, s: Scope) => {
    const at = s.find(n) ?? root; // an undeclared name becomes a global, as in a plain script
    if (at.fixed.has(n)) crash(`${n} is a const, so it cannot change`);
    if (at === G) cannot(`changing ${n}`);
    at.v.set(n, x);
  };
  const declare = (n: string, x: unknown, s: Scope, kind = "let") => { const at = kind === "var" ? s.home : s; at.v.set(n, x); if (kind === "const") at.fixed.add(n); };

  function bind(p: Pattern, x: unknown, s: Scope, kind?: string): void {
    const put = (n: Pattern, v: unknown) => bind(n, v, s, kind);
    switch (p.type) {
      case "Identifier": return kind ? declare(p.name, x, s, kind) : set(p.name, x, s);
      case "AssignmentPattern": return put(p.left, x === undefined ? ev(p.right, s) : x);
      case "ArrayPattern": { const l = list(x); return p.elements.forEach((e, i) => { if (e) put(e.type === "RestElement" ? e.argument : e, e.type === "RestElement" ? l.slice(i) : l[i]); }); }
      case "ObjectPattern": return p.properties.forEach((q) => (q.type === "RestElement" ? cannot("... in an object pattern") : put(q.value, prop(x, q.computed ? ev(q.key as Expression, s) : keyOf(q.key)))));
      case "MemberExpression": return kind ? cannot("that") : store(ev(p.object as Expression, s), p.computed ? ev(p.property as Expression, s) : keyOf(p.property), x);
      default: return cannot("that kind of assignment");
    }
  }
  const keyOf = (n: AnyNode): string => (n.type === "Identifier" ? n.name : n.type === "Literal" ? plain(n.value) : n.type === "PrivateIdentifier" ? `${PRIVATE}#${n.name}` : cannot("that name"));
  const meOf = (s: Scope): Me => { for (let at: Scope | undefined = s; at; at = at.up) if (at.me) return at.me.ready ? at.me : crash('"this" was used before super()'); return cannot('"this" outside an object'); };
  const invoke = (f: Fn, self: unknown, a: unknown[]): unknown => { const i = invokes.get(f); return i ? i({ self, ready: true }, a) : f(...a); };

  function prop(o: unknown, k: unknown): unknown {
    if (o === null || o === undefined) return crash(`it tried to read "${plain(k)}" of ${o}`);
    const table = <T>(all: Methods<T>, changes: Methods<T> = {}): unknown => {
      const n = plain(k), m = Object.hasOwn(all, n) ? all[n] : Object.hasOwn(changes, n) ? changes[n] : n in Object(o) ? cannot(`.${n.slice(0, 30)} here`) : undefined;
      if (!m) return undefined; // JavaScript has no such name either
      if (looking && Object.hasOwn(changes, n)) return cannot(`.${n} in a picture, because it changes the value`);
      return (...a: unknown[]) => { work(1 + (((o as { length?: number }).length ?? (o as { size?: number }).size ?? 0) >> 4)); return m(o as T, ...a); };
    };
    if (Array.isArray(o) || typeof o === "string") {
      if (k === "length") return o.length;
      if (typeof k === "number" || (typeof k === "string" && /^-?\d+$/.test(k))) return Object.hasOwn(o as unknown[], k) ? (o as unknown[])[k as number] : undefined;
      return typeof o === "string" ? table(STRING) : table(ARRAY, ARRAY_CHANGES);
    }
    if (o instanceof Map) return k === "size" ? o.size : table(MAP, MAP_CHANGES);
    if (o instanceof Set) return k === "size" ? o.size : table(SET, SET_CHANGES);
    if (isBag(o)) { const n = name(k), k0 = kin.get(o); if (Object.hasOwn(o, n)) return o[n]; const g = inherited(k0, "gets", n), m = inherited(k0, "methods", n); if (g) return invoke(g, o, []); if (m) return m; return n === "hasOwnProperty" ? (x: unknown) => Object.hasOwn(o, plain(x)) : undefined; }
    if (typeof o === "number") return table(NUMBER);
    if (typeof o === "function" && (klasses.has(o as Fn) || invokes.has(o as Fn))) {
      const n = name(k), c = klasses.get(o as Fn), own = inherited(c, "own", n), f = o as Fn; if (own !== undefined) return own;
      if (n === "name") return c?.name ?? called.get(f) ?? "";
      if (!c && ["call", "apply", "bind"].includes(n)) return n === "call" ? (self: unknown, ...a: unknown[]) => invoke(f, self, a) : n === "apply" ? (self: unknown, a: unknown) => invoke(f, self, a === undefined || a === null ? [] : list(a)) : (self: unknown, ...a: unknown[]) => (...b: unknown[]) => invoke(f, self, [...a, ...b]);
      return c ? undefined : cannot(`.${n.slice(0, 30)} of a function`);
    }
    if (typeof o === "function") { const at = Object.keys(STATICS).find((g) => builtin[g] === o), n = plain(k); return at && Object.hasOwn(STATICS[at], n) ? STATICS[at][n] : cannot(`.${n.slice(0, 30)} of a function`); }
    return cannot("reading that");
  }
  function store(o: unknown, k: unknown, x: unknown): void {
    if (looking) cannot("a change in a picture");
    if (o === null || o === undefined) return crash(`it tried to set "${plain(k)}" of ${o}`);
    if (Array.isArray(o)) {
      const i = typeof k === "string" && /^\d+$/.test(k) ? Number(k) : k;
      if (k !== "length" && !(typeof i === "number" && Number.isInteger(i) && i >= 0)) return cannot("that place in an array");
      if (k === "length" && !(Number.isInteger(x) && (x as number) >= 0)) return crash("an array cannot have that length");
      big(k === "length" ? (x as number) : (i as number) + 1);
      if (k === "length") o.length = x as number; else o[i as number] = x;
      return;
    }
    if (typeof o === "function" && klasses.has(o as Fn)) { klasses.get(o as Fn)!.own[name(k)] = x; return; }
    if (!isBag(o) || Object.values(builtin).includes(o)) return cannot("changing that");
    const n = name(k), k0 = kin.get(o); if (k0 && !Object.hasOwn(o, n)) { const f = inherited(k0, "sets", n); if (f) { invoke(f, o, [x]); return; } if (inherited(k0, "gets", n)) crash(`${n} can only be read`); }
    o[n] = x; // one at a time, so the work limit bounds how many
  }

  function make(n: Extract<AnyNode, { type: "FunctionDeclaration" | "FunctionExpression" | "ArrowFunctionExpression" }>, s: Scope, home?: Klass, still = false): Fn {
    if (n.async || n.generator) cannot(n.async ? "async code" : "generators");
    const run1: Invoke = (me, a) => {
      if (++depth > MAX_DEPTH) throw new Stop("loop", "it kept calling itself");
      const told = on && !looking && onCall ? { id: ++callId, name: (n as { id?: { name: string } }).id?.name ?? called.get(f) ?? "", args: a, self: me?.self, line: n.loc?.start.line ?? 0 } : undefined;
      try {
        work();
        const own = new Scope(s, true);
        if (n.type !== "ArrowFunctionExpression") own.me = Object.assign(me ?? { self: undefined, ready: true }, { home, still });
        if (n.type === "FunctionExpression" && n.id) own.v.set(n.id.name, f);
        n.params.forEach((p, i) => (p.type === "RestElement" ? bind(p.argument, a.slice(i), own, "let") : bind(p, a[i], own, "let")));
        if (told) onCall!("start", told, lookIn(own));
        let value: unknown;
        if (n.body.type !== "BlockStatement") value = ev(n.body, own); else { const end = block(n.body.body, own); value = end instanceof Returned ? end.value : undefined; }
        if (told) onCall!("end", told, lookIn(own), value);
        return value;
      } finally { depth--; }
    };
    const f: Fn = (...a) => run1(undefined, a);
    invokes.set(f, run1); if (n.type !== "ArrowFunctionExpression" && !home) builders.add(f);
    return f;
  }
  function classOf(n: Extract<AnyNode, { type: "ClassDeclaration" | "ClassExpression" }>, s: Scope): Fn {
    const inner = new Scope(s), above = n.superClass ? klasses.get(ev(n.superClass, s) as Fn) ?? cannot("a class built on a built-in one") : undefined, fields: [string, AnyNode | null | undefined][] = [], title = n.id?.name ?? "This class";
    const within = (self: unknown, still = false) => { const at = new Scope(inner, true); at.me = { self, ready: true, home: k, still }; return at; };
    const k: Klass = { name: title, up: above, methods: bag(), gets: bag(), sets: bag(), own: bag(), fresh: (self) => { for (const [key, x] of fields) self[key] = x ? ev(x, within(self)) : undefined; } };
    const f: Fn = () => crash(`${title} is a class, so it needs "new"`);
    klasses.set(f, k); if (n.id) { inner.v.set(n.id.name, f); inner.fixed.add(n.id.name); }
    for (const m of n.body.body) {
      if (m.type === "StaticBlock") return cannot("static blocks");
      if (m.type === "MethodDefinition" && m.kind === "constructor") { k.init = invokes.get(make(m.value, inner, k)); continue; }
      const key = m.computed ? name(ev(m.key, inner)) : keyOf(m.key) === "constructor" ? cannot("that name") : keyOf(m.key);
      if (m.type === "PropertyDefinition") { if (m.static) k.own[key] = m.value ? ev(m.value, within(f, true)) : undefined; else fields.push([key, m.value]); continue; }
      const g = make(m.value, inner, k, m.static); called.set(g, key.replace(PRIVATE, ""));
      if (m.static && m.kind !== "method") return cannot("static get and set");
      (m.static ? k.own : m.kind === "get" ? k.gets : m.kind === "set" ? k.sets : k.methods)[key] = g;
    }
    return f;
  }
  const build = (k: Klass, a: unknown[], self: Bag): void => {
    if (!k.up) k.fresh(self);
    if (k.init) { const me: Me = { self, ready: !k.up }; const out = k.init(me, a); if (out !== null && typeof out === "object") cannot("a constructor that returns something"); if (!me.ready) crash("the constructor must call super() first"); }
    else if (k.up) { build(k.up, a, self); k.fresh(self); }
  };
  const fresh = (c: unknown, a: unknown[]): unknown => {
    const k = klasses.get(c as Fn), self = bag();
    if (k) { kin.set(self, k); build(k, a, self); return self; }
    if (!builders.has(c as Fn)) return typeof c === "function" && invokes.has(c as Fn) ? crash("that function cannot be used with new") : cannot(KIND.NewExpression);
    kin.set(self, c as Fn); const made = invokes.get(c as Fn)!({ self, ready: true }, a);
    return made !== null && typeof made === "object" ? made : self;
  };
  const sized = <T,>(x: T): T => { if (Array.isArray(x)) work(x.length >> 4); return x; }; // a long list costs more than a short one: this bounds the memory of a run
  const many = (l: readonly (Expression | { type: "SpreadElement"; argument: Expression } | null)[], s: Scope): unknown[] => { const out = l.flatMap((x) => (!x ? [undefined] : x.type === "SpreadElement" ? list(ev(x.argument, s)) : [ev(x as Expression, s)])); big(out.length); return sized(out); };
  const binary = (op: string, a: unknown, b: unknown): unknown => {
    if (op === "===") return a === b; if (op === "!==") return a !== b;
    const same = a !== null && b !== null && typeof a === "object" && typeof b === "object", loose = () => (same ? a === b : a === null || a === undefined || b === null || b === undefined ? (a ?? null) === (b ?? null) : prim(a) == prim(b));
    if (op === "==") return loose(); if (op === "!=") return !loose();
    if (op === "in") { if (looking && b instanceof Object && !Array.isArray(b)) return false; return isBag(b) ? Object.hasOwn(b, plain(a)) : Array.isArray(b) ? Object.hasOwn(b, plain(a)) : crash('"in" needs an object'); }
    if (op === "instanceof") {
      if (typeof b !== "function") return crash("instanceof needs a class");
      if (a === null || typeof a !== "object") return false;
      const at = Object.keys(builtin).find((g) => builtin[g] === b); if (at) return at === "Array" ? Array.isArray(a) : at === "Map" ? a instanceof Map : at === "Set" ? a instanceof Set : cannot(`instanceof ${at}`);
      const want = klasses.get(b as Fn); let k = kin.get(a); if (!want) return k === b;
      while (k && typeof k !== "function") { if (k === want) return true; k = k.up; } return false;
    }
    const x = Object.hasOwn(BIN, op) ? BIN[op](prim(a), prim(b)) : cannot(`the operator ${op}`);
    if (typeof x === "string") big(x.length);
    return x;
  };

  const above = (n: Extract<AnyNode, { type: "MemberExpression" }>, s: Scope): [unknown, unknown] => { // super.name
    const me = meOf(s), key = n.computed ? name(ev(n.property, s)) : keyOf(n.property); if (me.still || !me.home?.up) return cannot("super here");
    const g = inherited(me.home.up, "gets", key); return [me.self, g ? invoke(g, me.self, []) : inherited(me.home.up, "methods", key)];
  };
  function ev(n: Expression | AnyNode, s: Scope): unknown {
    work();
    switch (n.type) {
      case "Literal": return n.regex ? cannot("regular expressions") : typeof n.value === "bigint" ? cannot("BigInt numbers") : n.value;
      case "Identifier": return get(n.name, s);
      case "ParenthesizedExpression": return ev(n.expression, s);
      case "ChainExpression": try { return ev(n.expression, s); } catch (e) { if (e === SHORT) return undefined; throw e; }
      case "ThisExpression": return meOf(s).self === undefined ? cannot('"this" outside an object') : meOf(s).self;
      case "ClassExpression": return classOf(n, s);
      case "TemplateLiteral": { const t = n.quasis.map((q, i) => (q.value.cooked ?? "") + (n.expressions[i] ? plain(ev(n.expressions[i], s)) : "")).join(""); big(t.length); return t; }
      case "ArrayExpression": return many(n.elements, s);
      case "ObjectExpression": {
        const o = bag();
        for (const p of n.properties) if (p.type === "SpreadElement") for (const [k, x] of pairs(ev(p.argument, s) ?? bag())) o[name(k)] = x; else if (p.kind !== "init") cannot("get and set"); else o[name(p.computed ? ev(p.key, s) : keyOf(p.key))] = ev(p.value, s);
        return o;
      }
      case "ArrowFunctionExpression": case "FunctionExpression": return make(n, s);
      case "UnaryExpression": {
        if (n.operator === "typeof") { if (n.argument.type === "Identifier" && !s.find(n.argument.name)) return "undefined"; return typeof ev(n.argument, s); }
        if (n.operator === "delete") { if (looking || n.argument.type !== "MemberExpression") return cannot("delete here"); const o = ev(n.argument.object, s); return isBag(o) && !Object.values(builtin).includes(o) ? delete o[name(n.argument.computed ? ev(n.argument.property, s) : keyOf(n.argument.property))] : cannot("delete here"); }
        const x = ev(n.argument, s);
        return n.operator === "!" ? !x : n.operator === "-" ? -num(x) : n.operator === "+" ? num(x) : n.operator === "~" ? ~num(x) : undefined;
      }
      case "BinaryExpression": return binary(n.operator, ev(n.left, s), ev(n.right, s));
      case "LogicalExpression": { const a = ev(n.left, s); return n.operator === "&&" ? a && ev(n.right, s) : n.operator === "||" ? a || ev(n.right, s) : a ?? ev(n.right, s); }
      case "ConditionalExpression": return ev(ev(n.test, s) ? n.consequent : n.alternate, s);
      case "SequenceExpression": return n.expressions.map((x) => ev(x, s)).at(-1);
      case "AssignmentExpression": {
        if (looking) cannot("a change in a picture");
        const op = n.operator.slice(0, -1);
        if (!op) { const x = ev(n.right, s); bind(n.left, x, s); return x; }
        const old = ev(n.left, s);
        if ((op === "&&" && !old) || (op === "||" && old) || (op === "??" && old !== null && old !== undefined)) return old;
        const x = ["&&", "||", "??"].includes(op) ? ev(n.right, s) : binary(op, old, ev(n.right, s));
        bind(n.left as Pattern, x, s); return x;
      }
      case "UpdateExpression": { if (looking) cannot("a change in a picture"); const a = num(ev(n.argument, s)), b = n.operator === "++" ? a + 1 : a - 1; bind(n.argument as Pattern, b, s); return n.prefix ? b : a; }
      case "MemberExpression": { if (n.object.type === "Super") return above(n, s)[1]; const o = ev(n.object, s); if (n.optional && (o === null || o === undefined)) throw SHORT; return prop(o, n.computed ? ev(n.property, s) : keyOf(n.property)); }
      case "NewExpression": { const c = n.callee.type === "Identifier" ? n.callee.name : ""; return ["Array", "Map", "Set"].includes(c) && s.find(c) === G ? sized(made(c, many(n.arguments, s))) : c && !s.find(c) && Object.hasOwn(NODES, c) ? NODES[c](...many(n.arguments, s)) : fresh(ev(n.callee, s), many(n.arguments, s)); }
      case "CallExpression": {
        const c = n.callee; let self: unknown, f: unknown;
        if (c.type === "Super") { let at: Scope | undefined = s; while (at && !at.me) at = at.up; const me = at?.me; if (!me?.home?.up || me.ready) return crash("super() cannot be used here"); build(me.home.up, many(n.arguments, s), me.self as Bag); me.ready = true; me.home.fresh(me.self as Bag); return undefined; }
        if (c.type === "MemberExpression") { work(); if (c.object.type === "Super") [self, f] = above(c, s); else { self = ev(c.object, s); if (c.optional && (self === null || self === undefined)) throw SHORT; f = prop(self, c.computed ? ev(c.property, s) : keyOf(c.property)); } }
        else f = ev(c, s);
        if ((f === null || f === undefined) && n.optional) throw SHORT;
        if (typeof f !== "function") return crash("it called something that is not a function");
        return sized(invoke(f as Fn, self, many(n.arguments, s)));
      }
      default: return cannot(KIND[n.type] ?? "that kind of code");
    }
  }

  const hoist = (body: readonly AnyNode[], s: Scope) => { for (const n of body) { const d = n.type === "ExportNamedDeclaration" || n.type === "ExportDefaultDeclaration" ? n.declaration : n; if (d?.type === "FunctionDeclaration" && d.id) s.v.set(d.id.name, make(d as never, s)); } };
  function block(body: readonly AnyNode[], s: Scope): End { hoist(body, s); for (const n of body) { const end = run(n, s); if (end) return end; } return undefined; }
  // a loop's body: "stop" leaves the loop
  const turn = (loop: AnyNode & { body: Statement }, s: Scope): "stop" | Returned | undefined => { tell(loop, s, "reached"); const end = run(loop.body, s); return end === BREAK ? "stop" : end instanceof Returned ? end : undefined; };
  function run(n: AnyNode, s: Scope): End {
    if (!/^(?:Block|While|DoWhile|For|ForOf|ForIn)Statement$|^(?:Function|Class)Declaration$/.test(n.type)) tell(n, s, "reached"); // a loop tells each turn itself
    const end = exec(n, s);
    if (n.type !== "BlockStatement" && !/^(?:Function|Class)Declaration$/.test(n.type)) tell(n, s, "done", end instanceof Returned ? end.value : undefined);
    return end;
  }
  const tell = (n: AnyNode, s: Scope, moment: "reached" | "tested" | "done", value?: unknown) => { if (on && hook && !looking) hook(n, lookIn(s), moment, value); };
  const lookIn = (s: Scope): Look => (e, extra = {}) => {
    const at = new Scope(s); for (const [k, x] of Object.entries(extra)) at.v.set(k, x);
    looking = true; try { return ev(expression(e), at); } finally { looking = false; }
  };
  const read = new Map<string, Expression>();
  const expression = (e: string) => { let n = read.get(e); if (!n) read.set(e, (n = readExpression(e))); return n; };

  function exec(n: AnyNode, s: Scope): End {
    work();
    switch (n.type) {
      case "FunctionDeclaration": case "EmptyStatement": return undefined;
      case "ExportNamedDeclaration": case "ExportDefaultDeclaration": return n.declaration && /Declaration$/.test(n.declaration.type) ? exec(n.declaration, s) : undefined;
      case "ClassDeclaration": declare(n.id.name, classOf(n, s), s); return undefined;
      case "VariableDeclaration": for (const d of n.declarations) if (d.init || n.kind !== "var" || !s.home.v.has((d.id as { name: string }).name)) { const x = d.init ? ev(d.init, s) : undefined; if (d.id.type === "Identifier" && /Function/.test(d.init?.type ?? "")) called.set(x as Fn, d.id.name); bind(d.id, x, s, n.kind); } return undefined;
      case "ExpressionStatement": ev(n.expression, s); return undefined;
      case "ReturnStatement": return new Returned(n.argument ? ev(n.argument, s) : undefined);
      case "BreakStatement": return n.label ? cannot("labels") : BREAK;
      case "ContinueStatement": return n.label ? cannot("labels") : CONTINUE;
      case "ThrowStatement": { const e = n.argument; return crash(e.type === "NewExpression" && e.callee.type === "Identifier" && /Error$/.test(e.callee.name) && !s.find(e.callee.name) && e.arguments[0] ? `it threw its own error, "${plain(ev(e.arguments[0], s)).slice(0, 80)}"` : "it stopped with its own error"); }
      case "BlockStatement": return block(n.body, new Scope(s));
      case "IfStatement": { const yes = !!ev(n.test, s); tell(n, s, "tested", yes); return yes ? run(n.consequent, s) : n.alternate ? run(n.alternate, s) : undefined; }
      case "WhileStatement": while (ev(n.test, s)) { const end = turn(n, s); if (end) return end === "stop" ? undefined : end; } return undefined;
      case "DoWhileStatement": do { const end = turn(n, s); if (end) return end === "stop" ? undefined : end; } while (ev(n.test, s)); return undefined;
      case "ForStatement": {
        let l = new Scope(s);
        if (n.init) { if (n.init.type === "VariableDeclaration") exec(n.init, l); else ev(n.init, l); }
        while (!n.test || ev(n.test, l)) {
          const end = turn(n, l);
          if (end) return end === "stop" ? undefined : end;
          const next = new Scope(s); for (const [k, x] of l.v) next.v.set(k, x); for (const k of l.fixed) next.fixed.add(k); l = next; // each turn has its own variables
          if (n.update) ev(n.update, l);
        }
        return undefined;
      }
      case "ForOfStatement": case "ForInStatement": {
        const all = ev(n.right, s), from = n.type === "ForInStatement" ? pairs(all).map(([k]) => k) : Array.isArray(all) ? all : list(all);
        for (const x of from) { // an array that grows while it is read goes on, as in JavaScript
          const l = new Scope(s);
          if (n.left.type === "VariableDeclaration") bind(n.left.declarations[0].id, x, l, n.left.kind); else bind(n.left, x, l);
          const end = turn(n, l);
          if (end) return end === "stop" ? undefined : end;
        }
        return undefined;
      }
      case "SwitchStatement": {
        const x = ev(n.discriminant, s), l = new Scope(s);
        let at = n.cases.findIndex((c) => c.test && ev(c.test, l) === x);
        if (at < 0) at = n.cases.findIndex((c) => !c.test);
        if (at >= 0) for (const c of n.cases.slice(at)) for (const m of c.consequent) { const end = run(m, l); if (end) return end === BREAK ? undefined : end; }
        return undefined;
      }
      default: return cannot(KIND[n.type] ?? "that kind of code");
    }
  }

  try {
    if (!call) { on = true; block(tree.body, root); return { result: undefined }; }
    const given = typeof call === "string" ? undefined : call, c = readExpression(given ? `${given.of}()` : call as string), name = c.type === "CallExpression" && c.callee.type === "Identifier" ? c.callee.name : undefined;
    // the example itself ("const answer = f(nums)") is not run ahead of the call: it would show the answer from the start, or change the list first
    const calls = (n: unknown): boolean => {
      if (Array.isArray(n)) return n.some(calls);
      if (!n || typeof n !== "object") return false;
      const o = n as AnyNode;
      return (o.type === "CallExpression" && o.callee.type === "Identifier" && o.callee.name === name) || Object.values(o).some(calls);
    };
    const makes = (n: AnyNode) => /^(?:Function|Class)Declaration$/.test(n.type) || (n.type === "VariableDeclaration" && n.declarations.every((d) => /Function|Class/.test(d.init?.type ?? "")));
    const example = tree.body.findIndex((n) => !makes(n) && calls(n));
    // everything before the example is its setup, so it runs too: filling a list, linking nodes. Without an example only definitions and values do
    block(tree.body.filter((n, i) => (example < 0 ? n.type !== "ExpressionStatement" || /^Assignment/.test(n.expression.type) : i < example || makes(n))), root);
    if (c.type !== "CallExpression") return cannot("that example");
    const at = c.callee.type === "MemberExpression" ? ev(c.callee.object, root) : undefined, f = fn(c.callee.type === "MemberExpression" ? prop(at, c.callee.computed ? ev(c.callee.property, root) : keyOf(c.callee.property)) : ev(c.callee, root)), args = given ? given.args.map((x) => ("code" in x ? ev(readExpression(x.code), root) : x.is())) : many(c.arguments, root);
    on = true;
    return { result: invoke(f, at, args) };
  } catch (e) {
    if (e instanceof RangeError) throw new Stop("loop", "it went too deep"); // our own stack, from code nested very deep
    throw e;
  }
}
