// AC.04: runs a learner's JavaScript to record its steps, without ever running it as JavaScript. acorn reads the text,
// and this file walks the tree itself: nothing reaches eval, Function or vm. The code sees only the names in `globals`,
// and arrays, strings, Maps and Sets only through the methods listed here, so there is no way to a host object, a
// prototype, the network or the process. Work, time, depth and the size of every value are limited.
// Two rules keep it closed: a host function is never given a value that JavaScript would turn into text or a number by
// itself (`text` and `num` do it, bounded), and no property is ever read that is not listed.
import { parse, parseExpressionAt, type AnyNode, type Expression, type Pattern, type Program, type Statement } from "acorn";

const MAX_OPS = 20_000, MAX_LOOK_OPS = 200_000, MAX_MS = 500, MAX_SIZE = 5_000, MAX_DEPTH = 150;

/** Why a run ended: "loop" never finished or grew too big, "crash" a mistake in the code itself, "unsupported" something this runner cannot read. */
export class Stop extends Error { constructor(readonly why: "loop" | "crash" | "unsupported", message: string) { super(message); } }
const cannot = (what: string): never => { throw new Stop("unsupported", what); };
const crash = (what: string): never => { throw new Stop("crash", what); };
const big = (n: number) => { if (n > MAX_SIZE) throw new Stop("loop", "a value grew too big"); };

type Fn = (...a: unknown[]) => unknown;
type Bag = Record<string, unknown>;
/** Shows a value of the code: `look("nums[i]")`, with `extra` names if given. It can read, never change anything, and still works after the run. */
export type Look = (expression: string, extra?: Record<string, unknown>) => unknown;
/** Called with each statement: "reached" before a statement or a loop's turn runs; "done" after any statement has run. */
export type Hook = (statement: AnyNode, look: Look, moment: "reached" | "done") => void;

class Scope {
  readonly v = new Map<string, unknown>(); readonly fixed = new Set<string>();
  constructor(readonly up?: Scope, readonly fn = false) {}
  find(n: string): Scope | undefined { return this.v.has(n) ? this : this.up?.find(n); }
  get home(): Scope { return this.fn || !this.up ? this : this.up.home; } // where `var` lives
}
class Returned { constructor(readonly value: unknown) {} }
const BREAK = Symbol("break"), CONTINUE = Symbol("continue");
type End = Returned | typeof BREAK | typeof CONTINUE | undefined;

const bag = (from: Record<string, unknown> = {}): Bag => Object.assign(Object.create(null), from);
const isBag = (x: unknown): x is Bag => typeof x === "object" && x !== null && Object.getPrototypeOf(x) === null;

/** A value as text, never longer than a few thousand characters: a nested or endless structure is cut, not followed. */
export function text(x: unknown): string {
  let left = 400; // values read
  const go = (v: unknown, depth: number): string => {
    if (left-- <= 0 || depth > 6) return "…";
    if (Array.isArray(v)) return `[${Array.from(v.slice(0, 60), (y) => go(y, depth + 1)).join(", ")}]`;
    if (v instanceof Map) return `{${[...v].slice(0, 60).map(([k, y]) => `${go(k, depth + 1)}: ${go(y, depth + 1)}`).join(", ")}}`;
    if (v instanceof Set) return `{${[...v].slice(0, 60).map((y) => go(y, depth + 1)).join(", ")}}`;
    if (isBag(v)) return `{${Object.entries(v).slice(0, 60).map(([k, y]) => `${k}: ${go(y, depth + 1)}`).join(", ")}}`;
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
  reduce: (o, f, ...a) => (a.length ? o.reduce((t, x, i) => fn(f)(t, x, i, o), a[0]) : o.length ? o.reduce((t, x, i) => fn(f)(t, x, i, o)) : crash("reduce was used on an empty array")),
};
const STRING: Methods<string> = {
  charAt: (o, i) => o.charAt(num(i ?? 0)), charCodeAt: (o, i) => o.charCodeAt(num(i ?? 0)), at: (o, i) => o.at(num(i)), indexOf: (o, x, i) => o.indexOf(plain(x), int(i)), lastIndexOf: (o, x) => o.lastIndexOf(plain(x)),
  includes: (o, x) => o.includes(plain(x)), startsWith: (o, x, i) => o.startsWith(plain(x), int(i)), endsWith: (o, x) => o.endsWith(plain(x)), slice: (o, a, b) => o.slice(int(a), int(b)), substring: (o, a, b) => o.substring(num(a), int(b)),
  split: (o, by) => (by === undefined ? [o] : o.split(plain(by))), toLowerCase: (o) => o.toLowerCase(), toUpperCase: (o) => o.toUpperCase(), trim: (o) => o.trim(), toString: (o) => o, localeCompare: (o, x) => o.localeCompare(plain(x), "en"),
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
const pairs = (o: unknown): [string, unknown][] => (isBag(o) || Array.isArray(o) || typeof o === "string" ? Object.entries(o) : o === null || o === undefined ? crash(`${o} has no keys`) : []);
const made = (what: string, a: unknown[]): unknown => {
  if (what === "Map") return new Map(a[0] === undefined || a[0] === null ? [] : list(a[0]).map((p) => { const [k, x] = list(p); return [k, x] as [unknown, unknown]; }));
  if (what === "Set") return new Set(a[0] === undefined || a[0] === null ? [] : list(a[0]));
  if (a.length !== 1 || typeof a[0] !== "number") return a;
  if (!Number.isInteger(a[0]) || a[0] < 0) crash("an array cannot have that length");
  big(a[0]); return Array(a[0]);
};
const name = (k: unknown): string => { const s = plain(k); return s === "__proto__" || s === "constructor" || s === "prototype" ? cannot(`the name ${s}`) : s; };

const BIN: Record<string, (a: number, b: number) => unknown> = { // operands are already plain values (prim)
  "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b, "**": (a, b) => a ** b,
  "<": (a, b) => a < b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, ">=": (a, b) => a >= b,
  "&": (a, b) => a & b, "|": (a, b) => a | b, "^": (a, b) => a ^ b, "<<": (a, b) => a << b, ">>": (a, b) => a >> b, ">>>": (a, b) => a >>> b,
};
const KIND: Record<string, string> = { ClassDeclaration: "classes", ClassExpression: "classes", NewExpression: "that kind of object", ThisExpression: '"this"', TryStatement: "try and catch", ImportDeclaration: "imports", AwaitExpression: "await", YieldExpression: "generators", LabeledStatement: "labels", TaggedTemplateExpression: "tagged text" };

/** The program as a tree. Throws a SyntaxError when it is not JavaScript. */
export const readCode = (code: string): Program => { // some learners paste an `export`, so it is read as a module when it is not a script
  try { return parse(code, { ecmaVersion: 2023, locations: true }); } catch { return parse(code, { ecmaVersion: 2023, locations: true, sourceType: "module" }); }
};
/** What in this program the runner cannot read, in plain words; undefined when nothing stands out. */
export function unreadable(n: unknown): string | undefined {
  if (Array.isArray(n)) { for (const x of n) { const w = unreadable(x); if (w) return w; } return undefined; }
  if (!n || typeof n !== "object" || n instanceof RegExp) return undefined;
  const o = n as { type?: string; regex?: unknown; async?: boolean; generator?: boolean };
  if (o.regex) return "regular expressions";
  if (o.async || o.generator) return o.async ? "async code" : "generators";
  if (o.type && o.type !== "NewExpression" && Object.hasOwn(KIND, o.type)) return KIND[o.type];
  for (const [k, x] of Object.entries(o)) if (k !== "loc" && x && typeof x === "object") { const w = unreadable(x); if (w) return w; }
  return undefined;
}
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
export function runCode(tree: Program, call: string, hook?: Hook): { result: unknown } {
  const until = Date.now() + MAX_MS;
  let ops = 0, lookOps = 0, looking = false, depth = 0, on = false;
  const work = (n = 1) => {
    if (looking ? (lookOps += n) > MAX_LOOK_OPS : (ops += n) > MAX_OPS) throw new Stop("loop", "it never finished");
    if (Date.now() > until) throw new Stop("loop", "it never finished"); // ponytail: a clock read per operation is cheap next to walking the tree
  };
  const G = new Scope(undefined, true), builtin = globals();
  for (const [k, x] of Object.entries(builtin)) G.v.set(k, x);
  const root = new Scope(G, true);

  const get = (n: string, s: Scope) => { const at = s.find(n); return at ? at.v.get(n) : crash(`${n} is not defined`); };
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
  const keyOf = (n: AnyNode): string => (n.type === "Identifier" ? n.name : n.type === "Literal" ? plain(n.value) : cannot("private names"));

  function prop(o: unknown, k: unknown): unknown {
    if (o === null || o === undefined) return crash(`it tried to read "${plain(k)}" of ${o}`);
    const table = <T>(all: Methods<T>, changes: Methods<T> = {}): unknown => {
      const n = plain(k), m = Object.hasOwn(all, n) ? all[n] : Object.hasOwn(changes, n) ? changes[n] : cannot(`.${n.slice(0, 30)} here`);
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
    if (isBag(o)) { const n = name(k); return Object.hasOwn(o, n) ? o[n] : n === "hasOwnProperty" ? (x: unknown) => Object.hasOwn(o, plain(x)) : undefined; }
    if (typeof o === "number") return table(NUMBER);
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
    if (!isBag(o) || Object.values(builtin).includes(o)) return cannot("changing that");
    o[name(k)] = x; // one at a time, so the work limit bounds how many
  }

  function make(n: Extract<AnyNode, { type: "FunctionDeclaration" | "FunctionExpression" | "ArrowFunctionExpression" }>, s: Scope): Fn {
    if (n.async || n.generator) cannot(n.async ? "async code" : "generators");
    const f: Fn = (...a) => {
      if (++depth > MAX_DEPTH) throw new Stop("loop", "it kept calling itself");
      try {
        work();
        const own = new Scope(s, true);
        if (n.type === "FunctionExpression" && n.id) own.v.set(n.id.name, f);
        n.params.forEach((p, i) => (p.type === "RestElement" ? bind(p.argument, a.slice(i), own, "let") : bind(p, a[i], own, "let")));
        if (n.body.type !== "BlockStatement") return ev(n.body, own);
        const end = block(n.body.body, own);
        return end instanceof Returned ? end.value : undefined;
      } finally { depth--; }
    };
    return f;
  }
  const sized = <T,>(x: T): T => { if (Array.isArray(x)) work(x.length >> 4); return x; }; // a long list costs more than a short one: this bounds the memory of a run
  const many = (l: readonly (Expression | { type: "SpreadElement"; argument: Expression } | null)[], s: Scope): unknown[] => { const out = l.flatMap((x) => (!x ? [undefined] : x.type === "SpreadElement" ? list(ev(x.argument, s)) : [ev(x as Expression, s)])); big(out.length); return sized(out); };
  const binary = (op: string, a: unknown, b: unknown): unknown => {
    if (op === "===") return a === b; if (op === "!==") return a !== b;
    const same = a !== null && b !== null && typeof a === "object" && typeof b === "object", loose = () => (same ? a === b : a === null || a === undefined || b === null || b === undefined ? (a ?? null) === (b ?? null) : prim(a) == prim(b));
    if (op === "==") return loose(); if (op === "!=") return !loose();
    if (op === "in") { if (looking && b instanceof Object && !Array.isArray(b)) return false; return isBag(b) ? Object.hasOwn(b, plain(a)) : Array.isArray(b) ? Object.hasOwn(b, plain(a)) : crash('"in" needs an object'); }
    const x = Object.hasOwn(BIN, op) ? BIN[op](prim(a), prim(b)) : cannot(`the operator ${op}`);
    if (typeof x === "string") big(x.length);
    return x;
  };

  function ev(n: Expression | AnyNode, s: Scope): unknown {
    work();
    switch (n.type) {
      case "Literal": return n.regex ? cannot("regular expressions") : typeof n.value === "bigint" ? cannot("BigInt numbers") : n.value;
      case "Identifier": return get(n.name, s);
      case "ParenthesizedExpression": case "ChainExpression": return ev(n.expression, s);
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
      case "MemberExpression": { const o = ev(n.object, s); return n.optional && (o === null || o === undefined) ? undefined : prop(o, n.computed ? ev(n.property, s) : keyOf(n.property)); }
      case "NewExpression": { const c = n.callee.type === "Identifier" ? n.callee.name : ""; return ["Array", "Map", "Set"].includes(c) && s.find(c) === G ? sized(made(c, many(n.arguments, s))) : cannot(KIND.NewExpression); }
      case "CallExpression": {
        const f = ev(n.callee, s);
        if ((f === null || f === undefined) && n.optional) return undefined;
        if (typeof f !== "function") return crash("it called something that is not a function");
        return sized((f as Fn)(...many(n.arguments, s)));
      }
      default: return cannot(KIND[n.type] ?? "that kind of code");
    }
  }

  const hoist = (body: readonly AnyNode[], s: Scope) => { for (const n of body) { const d = n.type === "ExportNamedDeclaration" || n.type === "ExportDefaultDeclaration" ? n.declaration : n; if (d?.type === "FunctionDeclaration" && d.id) s.v.set(d.id.name, make(d as never, s)); } };
  function block(body: readonly AnyNode[], s: Scope): End { hoist(body, s); for (const n of body) { const end = run(n, s); if (end) return end; } return undefined; }
  // a loop's body: "stop" leaves the loop
  const turn = (loop: AnyNode & { body: Statement }, s: Scope): "stop" | Returned | undefined => { tell(loop, s, "reached"); const end = run(loop.body, s); return end === BREAK ? "stop" : end instanceof Returned ? end : undefined; };
  function run(n: AnyNode, s: Scope): End {
    if (!/^(?:Block|While|DoWhile|For|ForOf|ForIn)Statement$|^FunctionDeclaration$/.test(n.type)) tell(n, s, "reached"); // a loop tells each turn itself
    const end = exec(n, s);
    if (n.type !== "BlockStatement" && n.type !== "FunctionDeclaration") tell(n, s, "done");
    return end;
  }
  const tell = (n: AnyNode, s: Scope, moment: "reached" | "done") => { if (on && hook) hook(n, lookIn(s), moment); };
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
      case "VariableDeclaration": for (const d of n.declarations) if (d.init || n.kind !== "var" || !s.home.v.has((d.id as { name: string }).name)) bind(d.id, d.init ? ev(d.init, s) : undefined, s, n.kind); return undefined;
      case "ExpressionStatement": ev(n.expression, s); return undefined;
      case "ReturnStatement": return new Returned(n.argument ? ev(n.argument, s) : undefined);
      case "BreakStatement": return n.label ? cannot("labels") : BREAK;
      case "ContinueStatement": return n.label ? cannot("labels") : CONTINUE;
      case "ThrowStatement": return crash("it stopped with its own error");
      case "BlockStatement": return block(n.body, new Scope(s));
      case "IfStatement": return ev(n.test, s) ? run(n.consequent, s) : n.alternate ? run(n.alternate, s) : undefined;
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
    const c = readExpression(call), name = c.type === "CallExpression" && c.callee.type === "Identifier" ? c.callee.name : undefined;
    // the example itself ("const answer = f(nums)") is not run ahead of the call: it would show the answer from the start, or change the list first
    const calls = (n: unknown): boolean => {
      if (Array.isArray(n)) return n.some(calls);
      if (!n || typeof n !== "object") return false;
      const o = n as AnyNode;
      return (o.type === "CallExpression" && o.callee.type === "Identifier" && o.callee.name === name) || Object.values(o).some(calls);
    };
    const makes = (n: AnyNode) => n.type === "FunctionDeclaration" || (n.type === "VariableDeclaration" && n.declarations.every((d) => /Function/.test(d.init?.type ?? "")));
    const example = tree.body.findIndex((n) => !makes(n) && calls(n));
    block(tree.body.filter((n, i) => (n.type !== "ExpressionStatement" || /^(?:Assignment)/.test(n.expression.type)) && (example < 0 || i < example || makes(n))), root);
    if (c.type !== "CallExpression") return cannot("that example");
    const f = fn(ev(c.callee, root)), args = many(c.arguments, root);
    on = true;
    return { result: f(...args) };
  } catch (e) {
    if (e instanceof RangeError) throw new Stop("loop", "it went too deep"); // our own stack, from code nested very deep
    throw e;
  }
}
