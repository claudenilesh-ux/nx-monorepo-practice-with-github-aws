// AC.03 interactive demos: one engine for any subject. A demo is DATA (boxes, lines, controls and rules in a tiny
// expression language) that this file checks and interprets; nothing in it is ever run as code. Platform-free: web and
// mobile draw the same view. The diagram (boxes) and the panel (controls) are independent: a demo has one or both.
// cleanDemo decides what a learner may see: the demo, its diagram alone, or nothing.
import type { Tone } from "./answer";

export type Value = number | string | boolean;
export type Values = Record<string, Value>;
type When = { if?: string };
export type DemoStatus = When & { text?: string; tone?: Tone };
export type DemoBox = { id: string; t: string; s?: string; at: number[]; q?: boolean; tone?: Tone; status?: DemoStatus[] }; // at: column, row, and the last column when it is wide
export type DemoGroup = { t: string; at: number[]; status?: DemoStatus[] };                                                // at: first column, first row, last column, last row
export type DemoLine = { from: string; to: string; label?: string };
export type DemoControl =
  | { kind: "slider"; var: string; label: string; unit?: string; min: number; max: number; step: number }
  | { kind: "choice"; var: string; label: string; options: [string, number | string][] }
  | { kind: "button"; label: string; do: string; when?: string; main?: boolean };
export type DemoRule = When & { set?: Record<string, string>; log?: string; tone?: Tone; path?: string[] };
export type DemoTest = { name: string; with?: Values; do?: string[]; expect: string };
export type Demo = {
  title: string; hint?: string; note?: string; cols: number;
  boxes: DemoBox[]; groups?: DemoGroup[]; lines: DemoLine[];
  vars?: Values; calc?: Record<string, string>; clamp?: Record<string, string>;
  controls?: DemoControl[]; actions?: Record<string, DemoRule[]>; // an action runs its first rule that applies
  stats?: { label: string; value: string }[]; meter?: { label: string; value: string }; verdict?: DemoStatus[];
  tests?: DemoTest[]; diagramOnly?: boolean;                      // diagramOnly: the interactive part did not pass its check
};

// ---------------------------------------------------------------- the expression language: numbers, 'text', values,
// + - * / %, comparisons, && || !, a ? b : c and six functions

type Fn = (v: Values) => Value;
const FUNCTIONS: Record<string, (...n: number[]) => number> = { min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, pow: Math.pow, abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, log10: Math.log10, sin: Math.sin, cos: Math.cos };
const LEVELS = [["||"], ["&&"], ["==", "!="], ["<=", ">=", "<", ">"], ["+", "-"], ["*", "/", "%"]];
const MAX_EXPR = 200, MAX_TEXT = 60, MAX_WORK = 500_000; // MAX_WORK: about twice the heaviest example, 170 ms on the simulator
const num = (x: Value) => { if (typeof x !== "number") throw new Error("a number was expected"); return x; };
const two = (op: string, a: Fn, b: Fn): Fn => {
  switch (op) {
    case "||": return (v) => a(v) || b(v);
    case "&&": return (v) => a(v) && b(v);
    case "==": return (v) => a(v) === b(v);
    case "!=": return (v) => a(v) !== b(v);
    case "<=": return (v) => num(a(v)) <= num(b(v));
    case ">=": return (v) => num(a(v)) >= num(b(v));
    case "<": return (v) => num(a(v)) < num(b(v));
    case ">": return (v) => num(a(v)) > num(b(v));
    case "+": return (v) => num(a(v)) + num(b(v));
    case "-": return (v) => num(a(v)) - num(b(v));
    case "*": return (v) => num(a(v)) * num(b(v));
    case "/": return (v) => num(a(v)) / num(b(v));
    default: return (v) => num(a(v)) % num(b(v));
  }
};
function parse(src: string): Fn {
  if (src.length > MAX_EXPR) throw new Error("an expression is too long");
  const tk = src.match(/\d+(?:\.\d+)?|'[^']*'|[A-Za-z]\w*|\|\||&&|[=!<>]=|\S/g) ?? [];
  let i = 0;
  const eat = (t: string) => { if (tk[i] !== t) throw new Error(`expected ${t} in "${src}"`); i++; };
  const choose = (): Fn => { const c = level(0); if (tk[i] !== "?") return c; i++; const a = choose(); eat(":"); const b = choose(); return (v) => (c(v) ? a(v) : b(v)); };
  const level = (l: number): Fn => { if (l === LEVELS.length) return sign(); let a = level(l + 1); while (LEVELS[l].includes(tk[i])) { const op = tk[i++]; a = two(op, a, level(l + 1)); } return a; };
  const sign = (): Fn => { if (tk[i] === "-") { i++; const a = sign(); return (v) => -num(a(v)); } if (tk[i] === "!") { i++; const a = sign(); return (v) => !a(v); } return atom(); };
  const atom = (): Fn => {
    const t = tk[i++];
    if (t === undefined) throw new Error(`"${src}" ends early`);
    if (t === "(") { const a = choose(); eat(")"); return a; }
    if (/^\d/.test(t)) { const n = Number(t); return () => n; }
    if (t.length > 1 && t[0] === "'") { const s = t.slice(1, -1); return () => s; }
    if (!/^[A-Za-z]/.test(t)) throw new Error(`unexpected ${t} in "${src}"`);
    if (tk[i] === "(") {
      if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, t)) throw new Error(`unknown function ${t}`);
      const f = FUNCTIONS[t]; i++;
      const args = [choose()]; while (tk[i] === ",") { i++; args.push(choose()); } eat(")");
      return (v) => f(...args.map((a) => num(a(v))));
    }
    if (t === "true" || t === "false") return () => t === "true";
    return (v) => { if (!Object.prototype.hasOwnProperty.call(v, t)) throw new Error(`unknown value ${t}`); return v[t]; };
  };
  const f = choose();
  if (i < tk.length) throw new Error(`unexpected ${tk[i]} in "${src}"`);
  return f;
}
const cache = new Map<string, Fn>();
let work = 0; // what is left for a running check, in characters of expressions evaluated: the same on every device, unlike time
/** The value of an expression. Throws on anything outside the language, an unknown name, or a result that is not a real number. */
export function evaluate(src: string, v: Values): Value {
  let f = cache.get(src);
  if (!f) { f = parse(src); if (cache.size > 2000) cache.clear(); cache.set(src, f); }
  if (work && (work -= src.length) <= 0) { work = 1; throw new Error("the demo is too heavy: use fewer and shorter calc lines"); }
  const x = f(v);
  if (typeof x === "number" && !Number.isFinite(x)) throw new Error(`"${src}" is not a number here`);
  return x;
}

// ---------------------------------------------------------------- running a demo

export type DemoView = {
  boxes: (DemoBox & { text?: string; now?: Tone })[]; groups: { t: string; at: number[]; now?: Tone }[];
  stats: { label: string; value: string }[]; meter?: { label: string; percent: number };
  controls: { control: DemoControl; value?: Value; text?: string; hidden: boolean; disabled: boolean }[]; verdict?: { text: string; tone?: Tone };
};
export type DemoStep = { vars: Values; log?: string; tone?: Tone; path?: string[] };
// not toLocaleString: Hermes and the browsers do not agree on it
const show = (x: Value) => {
  if (typeof x !== "number") return String(x);
  const [whole, part] = String(Math.abs(Math.round(x * 10) / 10)).split(".");
  return `${x < 0 && Math.round(x * 10) ? "-" : ""}${whole.replace(/\B(?=(\d{3})+$)/g, ",")}${part ? `.${part}` : ""}`;
};
const all = (d: Demo, vars: Values) => { const v = { ...vars }; for (const [k, e] of Object.entries(d.calc ?? {})) v[k] = evaluate(e, v); return v; };
const fill = (text: string, v: Values) => text.replace(/\{([^{}]+)\}/g, (_, e: string) => show(evaluate(e, v)));
const first = <T extends When>(list: T[] | undefined, v: Values) => list?.find((r) => !r.if || evaluate(r.if, v));
const clamped = (d: Demo, vars: Values) => { const v = { ...vars }; for (const [k, e] of Object.entries(d.clamp ?? {})) v[k] = evaluate(e, v); return v; };

export function demoView(d: Demo, vars: Values): DemoView {
  const v = all(d, vars), status = (list?: DemoStatus[]) => { const s = first(list, v); return s && { text: s.text && fill(s.text, v), tone: s.tone }; };
  const mains = (d.controls ?? []).filter((c) => c.kind === "button" && c.main).length;
  return {
    boxes: d.boxes.map((b) => { const s = status(b.status); return { ...b, ...(b.s && { s: fill(b.s, v) }), text: s?.text, now: s?.tone ?? b.tone }; }),
    groups: (d.groups ?? []).map((g) => ({ t: g.t, at: g.at, now: status(g.status)?.tone })),
    stats: (d.stats ?? []).map((s) => ({ label: s.label, value: show(evaluate(s.value, v)) })),
    // never 100% while something is missing
    ...(d.meter && (() => { const x = Math.min(100, Math.max(0, num(evaluate(d.meter.value, v)))); return { meter: { label: d.meter.label, percent: x < 100 ? Math.min(99, Math.round(x)) : 100 } }; })()),
    controls: (d.controls ?? []).map((c) => {
      if (c.kind !== "button") return { control: c, value: v[c.var], text: c.kind === "slider" ? `${show(v[c.var])}${c.unit ?? ""}` : undefined, hidden: false, disabled: false };
      const off = !!c.when && !evaluate(c.when, v);
      return { control: c, hidden: off && !!c.main && mains > 1, disabled: off }; // steps of one flow take turns as the main button
    }),
    ...(() => { const s = status(d.verdict); return s?.text ? { verdict: { text: s.text, tone: s.tone } } : {}; })(),
  };
}
function press(d: Demo, vars: Values, name: string): DemoStep {
  const rule = first(d.actions?.[name], all(d, vars));
  if (!rule) return { vars };
  let next = { ...vars };
  for (const [k, e] of Object.entries(rule.set ?? {})) next[k] = evaluate(e, all(d, next));
  next = clamped(d, next);
  return { vars: next, log: rule.log && fill(rule.log, all(d, next)), tone: rule.tone, path: rule.path };
}
// a step that would leave a value the demo cannot show is not taken: the card keeps its last good state
const safely = (d: Demo, vars: Values, step: () => DemoStep): DemoStep => { try { const s = step(); demoView(d, s.vars); return s; } catch { return { vars }; } };
export const demoPress = (d: Demo, vars: Values, action: string) => safely(d, vars, () => press(d, vars, action));
export const demoSet = (d: Demo, vars: Values, name: string, value: number | string) => safely(d, vars, () => ({ vars: clamped(d, { ...vars, [name]: value }) }));

// ---------------------------------------------------------------- the check: what is wrong with a demo (empty: it may be shown)

export function checkDemo(d: Demo): string[] {
  const ids = new Set(d.boxes.map((b) => b.id)), controls = d.controls ?? [], bad: string[] = [];
  if (!controls.length) return bad;
  if (!d.boxes.length && !d.stats?.length && !d.meter && !d.verdict?.length) return ["the panel shows no result"];
  const known = d.vars ?? {}, has = (k: string) => Object.prototype.hasOwnProperty.call(known, k);
  try {
    work = MAX_WORK;
    // everything that can be read is read once, also the branches no press reaches
    for (const list of [...d.boxes.map((b) => b.status), ...(d.groups ?? []).map((g) => g.status), d.verdict]) for (const s of list ?? []) { const v = all(d, known); if (s.if) evaluate(s.if, v); if (s.text) fill(s.text, v); }
    for (const c of controls) {
      if (c.kind === "button") { if (!d.actions?.[c.do]) bad.push(`button "${c.label}" has no action`); continue; }
      if (!has(c.var)) bad.push(`"${c.label}" changes an unknown value`);
      if (c.kind === "slider" && !(c.min < c.max && c.step > 0 && (c.max - c.min) / c.step <= 1000 && (known[c.var] as number) >= c.min && (known[c.var] as number) <= c.max)) bad.push(`"${c.label}" has a bad range`);
      if (c.kind === "choice" && !c.options.some(([, v]) => v === known[c.var])) bad.push(`"${c.label}" starts on none of its choices`);
    }
    for (const k of Object.keys(d.clamp ?? {})) if (!has(k)) bad.push(`clamp of an unknown value ${k}`);
    for (const [name, rules] of Object.entries(d.actions ?? {})) for (const r of rules) {
      for (const k of Object.keys(r.set ?? {})) if (!has(k)) bad.push(`${name} sets an unknown value ${k}`);
      for (const p of r.path ?? []) if (!ids.has(p)) bad.push(`${name} lights a missing box ${p}`);
      if (r.if) evaluate(r.if, all(d, known)); if (r.log) fill(r.log, all(d, known));
    }
    if (bad.length) return bad;
    demoView(d, known);
    if (!d.tests?.length) bad.push("no test case");
    for (const t of d.tests ?? []) {
      let v: Values = clamped(d, { ...known, ...t.with });
      for (const a of t.do ?? []) { if (!d.actions?.[a]) throw new Error(`test "${t.name}" uses a missing action`); v = press(d, v, a).vars; }
      const now = all(d, v); if (evaluate(t.expect, now) !== true) bad.push(`test failed: ${t.name}: expected ${t.expect}, but the rules give ${Object.entries(now).map(([k, x]) => `${k} = ${x}`).join(", ").slice(0, 300)}`);
    }
    // up to 600 presses, the same ones every time; a demo with long formulas gets fewer, at least 60, within the same work
    let seed = 7, v: Values = known; const roll = (n: number) => (seed = (seed * 16807) % 2147483647) % n, moved = new Set<string>();
    for (let n = 0; n < 600 && (n < 60 || work > MAX_WORK / 10); n++) {
      const c = controls[roll(controls.length)];
      if (c.kind === "button") {
        if (c.when && !evaluate(c.when, all(d, v))) continue;
        const next = press(d, v, c.do).vars; if (Object.keys(next).some((k) => next[k] !== v[k])) moved.add(c.do); v = next;
      } else v = clamped(d, { ...v, [c.var]: c.kind === "slider" ? c.min + roll(Math.floor((c.max - c.min) / c.step) + 1) * c.step : c.options[roll(c.options.length)][1] });
      demoView(d, v);
      if (!roll(60)) v = known;
    }
    for (const c of controls) if (c.kind === "button" && !moved.has(c.do)) bad.push(`button "${c.label}" never changes anything`);
  } catch (e) { bad.push(e instanceof Error ? e.message : "broken"); } finally { work = 0; }
  return bad;
}

// ---------------------------------------------------------------- reading what the AI wrote

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
const str = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max).replace(/[\ud800-\udbff]$/, "") : "");
const expr = (v: unknown) => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v).slice(0, MAX_EXPR + 1) : ""); // a longer one is refused by parse, never cut into another meaning
const NAME = /^[A-Za-z]\w{0,23}$/, TONES = ["blue", "green", "amber", "red", "violet"];
const tone = (v: unknown) => (TONES.includes(v as string) ? (v as Tone) : undefined);
const opt = <T extends Obj>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
const named = <T>(v: unknown, max: number, read: (x: unknown) => T | undefined) => Object.fromEntries(Object.entries(obj(v)).slice(0, max).filter(([k]) => NAME.test(k)).map(([k, x]) => [k, read(x)] as const).filter((e): e is readonly [string, T] => e[1] !== undefined)) as Record<string, T>;
const value = (v: unknown): Value | undefined => (typeof v === "number" ? (Number.isFinite(v) ? v : undefined) : typeof v === "boolean" ? v : typeof v === "string" ? v.slice(0, MAX_TEXT) : undefined);
const statuses = (v: unknown) => { const l = arr(v, 12).map((x) => { const o = obj(x); return opt({ if: expr(o.if), text: str(o.text, 200), tone: tone(o.tone) }); }); return l.length ? l : undefined; };
const cell = (n: unknown, max: number) => (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max ? (n as number) : 0);
const MAX_ROWS = 8;

type Diagram = Pick<Demo, "cols" | "boxes" | "lines" | "groups">;
function readDiagram(o: Obj): Diagram | undefined {
  const cols = cell(o.cols, 4) || 3, taken = new Set<string>();
  const boxes = arr(o.boxes, 14).map((x) => {
    const b = obj(x), id = str(b.id, 24), t = str(b.t, 40), at = arr(b.at, 3), c = cell(at[0], cols), r = cell(at[1], MAX_ROWS), last = Math.max(c, cell(at[2], cols));
    if (!NAME.test(id) || !t || !c || !r) return undefined;
    return opt({ id, t, s: str(b.s, 80), at: last > c ? [c, r, last] : [c, r], q: b.q === true || undefined, tone: tone(b.tone), status: statuses(b.status) }) as DemoBox;
  });
  if (boxes.length < 2 || boxes.some((b) => !b) || arr(o.boxes, 99).length > 14) return undefined;
  const good = boxes as DemoBox[];
  for (const b of good) for (const k of [b.id, ...Array.from({ length: (b.at[2] ?? b.at[0]) - b.at[0] + 1 }, (_, i) => `${b.at[0] + i},${b.at[1]}`)]) { if (taken.has(k)) return undefined; taken.add(k); } // a repeated id, or two boxes in one place
  const lines = arr(o.lines, 24).map((x) => { const l = obj(x); return opt({ from: str(l.from, 24), to: str(l.to, 24), label: str(l.label, 24) }) as DemoLine; });
  if (!lines.length || lines.some((l) => l.from === l.to || !good.some((b) => b.id === l.from) || !good.some((b) => b.id === l.to))) return undefined;
  const groups = arr(o.groups, 4).map((x) => { const g = obj(x), at = arr(g.at, 4), [c, r, c2, r2] = [cell(at[0], cols), cell(at[1], MAX_ROWS), cell(at[2], cols), cell(at[3], MAX_ROWS)]; return c && r && c2 >= c && r2 >= r && str(g.t, 40) ? (opt({ t: str(g.t, 40), at: [c, r, c2, r2], status: statuses(g.status) }) as DemoGroup) : undefined; }).filter((g): g is DemoGroup => !!g);
  return { cols, boxes: good, lines, ...(groups.length && { groups }) };
}

/** What the AI wrote as a demo that is safe to show: a diagram, a panel or both; its diagram alone when the panel fails checkDemo; undefined when nothing is left. */
export const cleanDemo = (raw: unknown): Demo | undefined => readDemo(raw).demo;
/** The same, with everything that is wrong with it in words (empty: shown as written). The AI writer gets these to repair its demo. */
export function readDemo(raw: unknown): { demo?: Demo; problems: string[] } {
  const o = obj(raw), title = str(o.title, 60) || "Try it", note = str(o.note, 320), dia = readDiagram(o);
  // the diagram alone: live texts ("{cases} people") have no value there, so they go
  const plain = (): Demo | undefined => dia && { ...dia, title, boxes: dia.boxes.map(({ status: _s, s, ...b }) => ({ ...b, ...(s && !s.includes("{") && { s }) })), ...(dia.groups && { groups: dia.groups.map(({ t, at }) => ({ t, at })) }) };
  const written = arr(o.controls, 8), lost = Array.isArray(o.boxes) && !dia ? ["the diagram is not valid: 2 to 14 boxes, each with its own id, a name and its own place on the grid (columns 1 to cols, rows 1 to 8), and 1 to 24 lines that join two different existing boxes"] : [];
  if (!written.length) { const p = plain(); return { demo: p && { ...p, ...(note && { note }), ...(o.diagramOnly === true && { diagramOnly: true }) }, problems: p || lost.length ? lost : ["there is no diagram and no panel"] }; }
  const controls = written.map((x): DemoControl | undefined => {
    const c = obj(x), label = str(c.label, 60), v = str(c.var, 24);
    if (!label) return undefined;
    if (c.kind === "slider") return opt({ kind: "slider" as const, var: v, label, unit: typeof c.unit === "string" ? c.unit.slice(0, 12) : undefined, min: Number(c.min), max: Number(c.max), step: Number(c.step) });
    if (c.kind === "choice") { const options = arr(c.options, 4).map((p) => { const [t, n] = arr(p, 2); return [str(t, 24), value(n)] as [string, number]; }).filter(([t, n]) => t && n !== undefined); return options.length >= 2 ? { kind: "choice", var: v, label, options } : undefined; }
    if (c.kind === "button") return opt({ kind: "button" as const, label, do: str(c.do, 24), when: expr(c.when), main: c.main === true || undefined });
    return undefined;
  });
  const meter = obj(o.meter);
  const d: Demo = opt({
    title, ...(dia ?? { cols: 1, boxes: [], lines: [] }), hint: str(o.hint, 160), note,
    vars: named(o.vars, 16, value), calc: named(o.calc, 12, (e) => expr(e) || undefined), clamp: named(o.clamp, 6, (e) => expr(e) || undefined),
    controls: controls.filter((c): c is DemoControl => !!c),
    actions: named(o.actions, 8, (rules) => { const l = arr(rules, 14).map((x) => { const r = obj(x); return opt({ if: expr(r.if), set: named(r.set, 10, (e) => expr(e) || undefined), log: str(r.log, 200), tone: tone(r.tone), path: dia && arr(r.path, 10).map((p) => str(p, 24)) }) as DemoRule; }); return l.length ? l : undefined; }),
    stats: arr(o.stats, 6).map((x) => ({ label: str(obj(x).label, 40), value: expr(obj(x).value) })).filter((s) => s.label && s.value),
    meter: meter.value !== undefined ? { label: str(meter.label, 40), value: expr(meter.value) } : undefined, verdict: statuses(o.verdict),
    tests: arr(o.tests, 8).map((x) => { const t = obj(x); return opt({ name: str(t.name, 80), with: named(t.with, 16, value), do: arr(t.do, 40).map((a) => str(a, 24)), expect: expr(t.expect) }) as DemoTest; }),
  });
  const problems = controls.every(Boolean) ? checkDemo(d) : ["a control has no label, an unknown kind or fewer than 2 options"];
  return { demo: problems.length ? dia && { ...(plain() as Demo), diagramOnly: true } : d, problems: [...lost, ...problems] };
}

/** The lines in words, for screen readers and text. */
export const demoLinks = (d: Demo) => { const name = (id: string) => d.boxes.find((b) => b.id === id)?.t ?? id; return d.lines.map((l) => `${name(l.from)} → ${name(l.to)}${l.label ? ` (${l.label})` : ""}`); };
/** The demo in words: for copy, share, reading aloud and the next question. */
export const demoText = (d: Demo) => [d.title, ...demoLinks(d), d.note].filter(Boolean).join("\n");

// ---------------------------------------------------------------- the lines between the boxes, as SVG paths (web: svg, mobile: Skia)

export type Area = { x: number; y: number; w: number; h: number };
export type DrawnLine = { d: string; head: string; label?: { text: string; x: number; y: number } };
const HEAD = 6;
export function demoLines(lines: DemoLine[], areaOf: (id: string) => Area | undefined): DrawnLine[] {
  return lines.flatMap((l) => {
    const f = areaOf(l.from), t = areaOf(l.to); if (!f || !t) return [];
    const box = (r: Area) => ({ l: r.x, r: r.x + r.w, t: r.y, b: r.y + r.h, x: r.x + r.w / 2, y: r.y + r.h / 2 }), a = box(f), b = box(t);
    let d: string, x: number, y: number, tip: [number, number], dir: [number, number];
    if (Math.abs(a.y - b.y) < 12) { // side by side
      const s = b.x > a.x ? 1 : -1, from = s > 0 ? a.r : a.l, to = s > 0 ? b.l : b.r; tip = [to, a.y]; dir = [s, 0];
      d = `M${from} ${a.y}H${to - s * HEAD}`; x = (from + to) / 2; y = Math.abs(to - from) < 60 ? Math.max(a.b, b.b) + 10 : a.y - 12;
    } else if (b.t > a.b) { // down, with a bend when the columns differ
      const mid = (a.b + b.t) / 2; tip = [b.x, b.t]; dir = [0, 1];
      d = `M${a.x} ${a.b}V${mid}H${b.x}V${b.t - HEAD}`; x = (a.x + b.x) / 2; y = mid;
    } else if (Math.abs(a.x - b.x) < 4) { tip = [a.x, b.b]; dir = [0, -1]; d = `M${a.x} ${a.t}V${b.b + HEAD}`; x = a.x; y = (a.t + b.b) / 2; } // straight up
    else { const s = b.x < a.x ? -1 : 1, to = s < 0 ? b.r : b.l; tip = [to, b.y]; dir = [s, 0]; d = `M${a.x} ${a.t}V${b.y}H${to - s * HEAD}`; x = a.x; y = (a.t + b.y) / 2; } // up and across: a loop
    const [tx, ty] = tip, [dx, dy] = dir, bx = tx - dx * HEAD * 1.4, by = ty - dy * HEAD * 1.4;
    return [{ d, head: `M${tx} ${ty}L${bx - dy * 4} ${by - dx * 4}L${bx + dy * 4} ${by + dx * 4}Z`, ...(l.label && { label: { text: l.label, x, y } }) }];
  });
}
/** Room under the diagram: the label of a line between two boxes in its last row sits below them. */
export const demoFoot = (d: Demo) => { const row = (id: string) => d.boxes.find((b) => b.id === id)?.at[1], last = Math.max(...d.boxes.map((b) => b.at[1])); return d.lines.some((l) => l.label && row(l.from) === last && row(l.to) === last) ? 18 : 0; };
