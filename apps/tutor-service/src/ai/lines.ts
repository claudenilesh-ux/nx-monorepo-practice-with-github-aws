// AC.04: the "line by line" view of a step card. Every line that runs is one step, with the values it really had. The
// sentences are made here from the code itself, so no AI is asked and no value can be wrong.
import type { AnyNode, Expression } from "acorn";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { STEP_LIMITS as L, type LineFrame, type LineView, type StepView } from "../../../../libs/canvas-core/src";
import { readCode, readExpression, runCode, text, type Look } from "./run-code";

type Bag = Record<string, unknown>;
type Node = AnyNode & { start: number; end: number };
const LOOP = /^(?:While|DoWhile|For|ForOf|ForIn)Statement$/;

/** A value as the card writes it. */
export const shown = (x: unknown): string => {
  if (typeof x === "number") return Number.isFinite(x) ? String(Math.round(x * 100) / 100) : x === Infinity ? "∞" : x === -Infinity ? "none yet" : "not a number";
  if (Array.isArray(x)) return `[${x.slice(0, 20).map((y) => (Array.isArray(y) ? text(y) : shown(y))).join(", ")}]`;
  return x === null || x === undefined ? "none" : x === " " ? "␣" : x === "" ? "empty" : text(x);
};

const isList = (x: unknown): x is unknown[] => Array.isArray(x);
const isScalar = (x: unknown) => ["number", "string", "boolean"].includes(typeof x);
const copy = (x: unknown): unknown => (isList(x) ? x.map((y) => (isList(y) ? [...y] : y)) : x instanceof Map ? new Map(x) : x instanceof Set ? new Set(x) : x && typeof x === "object" ? { ...x } : x);
const WORDS: Record<string, string> = { "===": "equal to", "==": "equal to", "!==": "different from", "!=": "different from", "<": "less than", "<=": "less than or equal to", ">": "greater than", ">=": "greater than or equal to" };
const each = (n: unknown, see: (n: Node, up: Node[]) => void, up: Node[] = []): void => {
  if (isList(n)) return n.forEach((x) => each(x, see, up));
  if (!n || typeof n !== "object") return;
  const node = n as Node, is = typeof node.type === "string";
  if (is) see(node, up);
  for (const [k, v] of Object.entries(node)) if (k !== "loc" && v && typeof v === "object") each(v, see, is ? [...up, node] : up);
};
const bare = (n: AnyNode): AnyNode => (n.type === "ParenthesizedExpression" || n.type === "ChainExpression" ? bare(n.expression) : n);

/** Every line `call` runs, or undefined when that is too long for a card. Throws Stop (the code). */
export function recordLines(code: string, call: string): LineView | undefined {
  const tree = readCode(code), rows = code.replace(/\s+$/, "").split("\n").map((l) => l.replace(/\t/g, "  "));
  if (rows.length > L.code || rows.some((r) => r.length > L.codeLine)) return undefined;
  const src = (n: AnyNode) => code.slice((n as Node).start, (n as Node).end).replace(/\s+/g, " ");

  // what the code says about its names: which are places in which list, which hold a stack, in which order they appear
  const order: string[] = [], places = new Map<string, Set<string>>(), use = new Map<string, number>(), squares = new Map<string, [string, string]>(), stacks = new Set<string>(), given = new Set<string>(), main = new Set<AnyNode>();
  const called = call ? bare(readExpression(call)) : undefined, wanted = called?.type === "CallExpression" && called.callee.type === "Identifier" ? called.callee.name : undefined;
  const named = (n: AnyNode) => { if (n.type === "Identifier" && !order.includes(n.name)) order.push(n.name); };
  each(tree.body, (n, up) => {
    if (/Function/.test(n.type)) (n as unknown as { params: AnyNode[] }).params.forEach((p) => { named(p); if (p.type === "Identifier") given.add(p.name); });
    if (n.type === "ForOfStatement" && n.right.type === "Identifier") use.set(n.right.name, (use.get(n.right.name) ?? 0) + 2);
    if (n.type === "VariableDeclarator" && !/Function/.test(n.init?.type ?? "")) named(n.id);
    if (LOOP.test(n.type) && !up.some((u) => LOOP.test(u.type))) { // a loop of the function that is run, not of a helper and not inside another loop
      const f = up.findLast((u) => /Function/.test(u.type)) as (Node & { id?: { name: string } }) | undefined, by = f && up[up.indexOf(f) - 1], name = f?.id?.name ?? (by?.type === "VariableDeclarator" && by.id.type === "Identifier" ? by.id.name : undefined);
      if (name === wanted) main.add(n);
    }
    if (n.type === "CallExpression" && n.callee.type === "MemberExpression" && n.callee.object.type === "Identifier" && !n.callee.computed && n.callee.property.type === "Identifier" && ["pop", "shift"].includes(n.callee.property.name)) stacks.add(n.callee.object.name);
    if (n.type !== "MemberExpression" || !n.computed) return;
    if (n.object.type === "MemberExpression" && n.object.computed && n.object.object.type === "Identifier") { const g = n.object.object.name; use.set(g, (use.get(g) ?? 0) + 2); const plain = /^\w+$/, had = squares.get(g); if (!had || (![had[0], had[1]].every((x) => plain.test(x)) && [src(n.object.property), src(n.property)].every((x) => plain.test(x)))) squares.set(g, [src(n.object.property), src(n.property)]); }
    if (n.object.type !== "Identifier") return;
    use.set(n.object.name, (use.get(n.object.name) ?? 0) + 1);
    if (n.property.type === "Identifier") places.set(n.object.name, (places.get(n.object.name) ?? new Set()).add(n.property.name));
  });

  type Shot = { line: number; say: string; turn: number; held: Map<string, unknown>; at: Map<string, [number, number]> };
  const shots: Shot[] = [], waiting: { node: AnyNode; tell: (look: Look) => string | undefined }[] = [];
  let turn = 0, tooLong = false, answered = false, ending: Look | undefined;

  const words = (look: Look) => {
    const get = (n: AnyNode): unknown => { try { return look(src(n)); } catch { return undefined; } };
    const val = (n: AnyNode) => shown(get(n));
    /** A box of a list, as "box 2 of nums": the list, the place and its name. */
    const box = (n: AnyNode): { list: string; at: string; name: string } | undefined => {
      if (n.type !== "MemberExpression" || !n.computed) return undefined;
      const o = get(n.object), k = get(n.property);
      if (n.object.type === "MemberExpression" && n.object.computed && isList(o)) return { list: "", at: "", name: `${src(n.object.object)}[${val(n.object.property)}][${shown(k)}]` };
      return n.object.type !== "Identifier" || k === undefined ? undefined : isList(o) || typeof o === "string" ? { list: n.object.name, at: shown(k), name: `box ${shown(k)} of ${n.object.name}` } : { list: "", at: "", name: `${n.object.name}[${shown(k)}]` };
    };
    const compared = (n: AnyNode): string | undefined => (n.type === "BinaryExpression" && WORDS[n.operator] ? `${val(n.left)} ${WORDS[n.operator]} ${val(n.right)}` : undefined);
    const check = (test: AnyNode): string => {
      const t = bare(test); let yes: boolean; try { yes = !!look(src(t)); } catch { return "Check this condition, which also changes a value."; } // it changes something, so it is not tried twice
      const answer = yes ? "Yes." : "No.", said = compared(t);
      if (t.type === "BinaryExpression" && said) { const parts = [t.left, t.right].filter((x) => x.type !== "Literal" && !(x.type === "UnaryExpression" && x.argument.type === "Literal")).map((x) => `${src(x)} is ${val(x)}`); return `${parts.length ? `${parts.join(" and ")}. ` : ""}Is ${said}? ${answer}`; }
      if (t.type === "LogicalExpression" && t.operator !== "??") { const a = compared(bare(t.left)), b = compared(bare(t.right)); if (a && b) return `Is ${a} ${t.operator === "&&" ? "and" : "or"} ${b}? ${answer}`; }
      if (t.type === "CallExpression" && t.callee.type === "MemberExpression" && !t.callee.computed && t.callee.property.type === "Identifier" && ["has", "includes"].includes(t.callee.property.name) && t.arguments.length === 1) return `Is ${val(t.arguments[0])} in ${src(t.callee.object)}? ${answer}`;
      if (t.type === "UnaryExpression" && t.operator === "!") return `Is ${src(t.argument)} false or missing? ${answer}`;
      return `Is ${src(t)} true? ${answer}`;
    };
    return { get, val, box, check };
  };

  /** Looks at a line before it runs, and gives the sentence once it has run. undefined: not worth a step. */
  function about(n: AnyNode, before: Look): ((after: Look) => string | undefined) | undefined {
    const { get, val, box } = words(before), then = (after: Look) => words(after);
    const into = (name: AnyNode, from: AnyNode, fresh: boolean) => { // name = from
      const b = box(bare(from)), old = fresh ? undefined : get(name), v = b && val(from), m = bare(from), most = m.type === "CallExpression" && m.arguments.length === 2 && /^Math\.(?:max|min)$/.test(src(m.callee)) ? `, the ${src(m.callee) === "Math.max" ? "bigger" : "smaller"} of ${val(m.arguments[0])} and ${val(m.arguments[1])}` : "";
      return (after: Look) => { const x = then(after).get(name), now = shown(x); return b?.list ? `Take ${v} from ${b.name} and keep it in ${src(name)}.` : isList(x) && !x.length || (x instanceof Map || x instanceof Set) && !x.size ? `${src(name)} starts empty.` : fresh ? `${src(name)} ${turn ? "is" : typeof x === "number" ? "starts at" : "starts as"} ${now}${most}.` : isScalar(old) && old === x ? `${src(name)} stays ${now}${most}.` : `${src(name)} is now ${now}${most}.`; };
    };
    if (n.type === "VariableDeclaration") {
      const all = n.declarations.filter((d) => !/Function/.test(d.init?.type ?? "")).map((d) => (d.init && d.id.type === "Identifier" ? into(d.id, d.init, true) : () => `${src(d.id)} is ready to use.`));
      return all.length ? (after) => all.map((f) => f(after)).join(" ") : undefined;
    }
    if (n.type === "ReturnStatement") { const v = n.argument && get(n.argument); return () => (v === undefined ? "Return the answer." : `Return the answer: ${shown(v)}.`); }
    if (n.type === "BreakStatement") return () => "Leave the loop.";
    if (n.type === "ContinueStatement") return () => "Skip the rest and go to the next turn.";
    if (n.type !== "ExpressionStatement") return undefined;
    const e = bare(n.expression);
    if (e.type === "UpdateExpression") { const old = val(e.argument), name = box(e.argument)?.name ?? src(e.argument); return (after) => `${name} goes from ${old} to ${box(e.argument) ? shown(then(after).get(e.argument)) : then(after).val(e.argument)}.`; }
    if (e.type === "AssignmentExpression") {
      const { left, right } = e, to = box(left), v = val(right), old = get(left), add = get(right);
      if (e.operator !== "=") {
        const op = e.operator.slice(0, -1), sign = ({ "+": "+", "-": "−", "*": "×", "/": "÷" } as Bag)[op], name = to?.name ?? src(left);
        return (after) => { const now = then(after).val(left); return sign && typeof old === "number" && typeof add === "number" ? `${op === "+" ? `Add ${v} to ${name}` : op === "-" ? `Take ${v} away from ${name}` : op === "*" ? `Multiply ${name} by ${v}` : `Divide ${name} by ${v}`}: ${shown(old)} ${sign} ${v} = ${now}.` : `${name} is now ${now}.`; };
      }
      if (left.type === "ArrayPattern") {
        const [a, b] = left.elements, r = right.type === "ArrayExpression" ? right.elements : [];
        return a && b && r[0] && r[1] && left.elements.length === 2 && src(a) === src(r[1]) && src(b) === src(r[0]) ? ((x, y) => () => `Swap ${x} and ${y}.`)(val(a), val(b)) : () => "Several values change at once.";
      }
      if (to) {
        const from = box(bare(right)), same = from?.list && from.list === to.list ? `box ${to.at}` : to.name;
        return (after) => (from?.list && add !== undefined ? `Copy ${v} from ${from.list === to.list ? `box ${from.at}` : from.name} into ${same}.` : right.type === "Identifier" ? `Put ${right.name}, which is ${v}, into ${to.name}.` : `${to.name[0].toUpperCase()}${to.name.slice(1)} becomes ${add === undefined ? then(after).val(left) : v}.`);
      }
      return left.type === "Identifier" ? into(left, right, false) : () => "A value changes.";
    }
    if (e.type === "CallExpression" && e.callee.type === "MemberExpression" && !e.callee.computed && e.callee.property.type === "Identifier") {
      const on = src(e.callee.object), a = e.arguments.map((x) => val(x)), l = get(e.callee.object), end = isList(l) && l.length ? [shown(l.at(-1)), shown(l[0])] : ["none", "none"];
      const said = ({ push: `Add ${a.join(" and ")} to the end of ${on}.`, unshift: `Add ${a.join(" and ")} to the front of ${on}.`, pop: `Take ${end[0]} off the end of ${on}.`, shift: `Take ${end[1]} off the front of ${on}.`, add: `Put ${a[0]} in ${on}.`, set: `In ${on}, remember ${a[1]} for ${a[0]}.`, delete: `Remove ${a[0]} from ${on}.` } as Record<string, string>)[e.callee.property.name];
      return () => said ?? `Run ${src(e).slice(0, 60)}.`;
    }
    return () => `Run ${src(e).slice(0, 60)}.`;
  }

  const shoot = (look: Look, line: number, say: string) => {
    if (shots.length >= L.lines) { tooLong = true; return; }
    const get = (e: string) => { try { return look(e); } catch { return undefined; } };
    const at = new Map<string, [number, number]>(); for (const [g, [r, c]] of squares) { const p = [get(r), get(c)]; if (p.every(Number.isInteger)) at.set(g, p as [number, number]); }
    shots.push({ line, say: say.length > L.say ? `${say.slice(0, L.say - 1)}…` : say, turn, held: new Map(order.map((n) => [n, copy(get(n))])), at });
  };
  const { result } = runCode(tree, call, (node, look, moment) => {
    if (tooLong) return;
    const line = node.loc?.start.line ?? 0;
    if (LOOP.test(node.type)) {
      if (moment === "done") return;
      if (main.has(node)) turn++;
      const { get } = words(look), n = node as Extract<AnyNode, { type: "ForStatement" | "ForOfStatement" | "ForInStatement" | "WhileStatement" | "DoWhileStatement" }>, seen = new Set<string>();
      if (n.type === "ForOfStatement" || n.type === "ForInStatement") each(n.left, (x) => { if (x.type === "Identifier") seen.add(x.name); });
      else if (n.type === "ForStatement" && n.init) each(n.init.type === "VariableDeclaration" ? n.init.declarations.map((d) => d.id) : n.init, (x) => { if (x.type === "Identifier") seen.add(x.name); });
      else if (n.test) each(n.test, (x) => { if (x.type === "Identifier" && isScalar(get(x)) && !use.has(x.name)) seen.add(x.name); });
      const now = [...seen].slice(0, 3).map((x) => `${x} is ${shown(look(x))}`).join(" and ");
      return shoot(look, line, `${main.has(node) ? `Loop ${turn} starts` : "Next turn of the inner loop"}${now ? `: ${now}` : ""}.`);
    }
    if (node.type === "IfStatement") { if (moment === "reached") shoot(look, line, words(look).check(node.test as Expression)); return; }
    if (moment === "reached") { const tell = about(node, look); if (tell) waiting.push({ node, tell }); return; }
    ending = look;
    const i = waiting.findLastIndex((w) => w.node === node); if (i < 0) return;
    const say = waiting.splice(i)[0].tell(look); if (say) shoot(look, line, say);
    answered = node.type === "ReturnStatement";
  });
  if (tooLong || shots.length < 2) return undefined;
  if (!answered && ending) { // the function changed its list and returned nothing, or the program just ended
    turn = 0; const last = shots[shots.length - 1], list = order.find((n) => isList(last.held.get(n)) && shots.some((s) => text(s.held.get(n)) !== text(last.held.get(n))));
    shoot(ending, 0, `Done. ${result !== undefined ? `The answer is ${shown(result)}.` : list ? `${list} is now ${shown(last.held.get(list))}.` : "There are no more lines to run."}`);
    if (tooLong) return undefined;
  }

  // what to draw: lists and tables that change or are walked over, at most two; the single values as tiles
  const of = (n: string) => shots.map((s) => s.held.get(n)), changes = (n: string) => new Set(of(n).filter((x) => x !== undefined).map(text)).size > 1;
  const drawable = (x: unknown): boolean => x === undefined || (typeof x === "string" || isList(x) ? x.length <= L.items && (isList(x) && x.some(isList) ? x.length <= L.rows && x.every((r) => isList(r) && r.length <= L.cols && r.every((y) => shown(y).length <= L.cell)) : [...x].every((y) => (y === null || isScalar(y)) && shown(y).length <= L.cell))
    : x instanceof Map || x instanceof Set ? x.size <= L.items && [...(x instanceof Map ? [...x].flat() : x)].every((y) => shown(y).length <= L.cell) : !!x && typeof x === "object" && Object.keys(x).length <= L.items && Object.entries(x).flat().every((y) => shown(y).length <= L.cell));
  const pictures = order.filter((n) => of(n).some((x) => (x && typeof x === "object") || (typeof x === "string" && use.has(n))) && of(n).every(drawable))
    .sort((a, b) => (use.get(b) ?? 0) + (changes(b) ? 2 : 0) - (use.get(a) ?? 0) - (changes(a) ? 2 : 0)).slice(0, L.lineViews).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const single = order.filter((n) => !pictures.includes(n) && of(n).some(isScalar) && of(n).every((x) => x === undefined || x === null || isScalar(x))), kept = [...single].sort((a, b) => Number(changes(b)) - Number(changes(a))).slice(0, L.lineTiles), tiles = single.filter((n) => kept.includes(n));
  const draw = (n: string, s: Shot, is: unknown[]): StepView => {
    const x = s.held.get(n), any = is.find((y) => y !== undefined);
    if (any instanceof Map || any instanceof Set || (any && typeof any === "object" && !isList(any))) return { kind: "map", label: n, pairs: x instanceof Map ? [...x].map(([k, y]) => [shown(k), shown(y)]) : x instanceof Set ? [...x].map((k) => [shown(k), ""]) : Object.entries((x as Bag) ?? {}).map(([k, y]) => [k, shown(y)]) };
    if (is.some((y) => isList(y) && y.some(isList))) { const rows = ((x as unknown[][]) ?? []).map((r) => r.map(shown)), at = s.at.get(n); return { kind: "grid", label: n, rows, ...(at && rows[at[0]]?.[at[1]] !== undefined && { at }), from: [] }; }
    const items = Array.from((x as ArrayLike<unknown>) ?? [], (y) => (y === undefined ? "" : shown(y)));
    return { kind: "row", label: n, items, ...(stacks.has(n) && { stack: true }), marks: [...(places.get(n) ?? [])].filter((p) => single.includes(p) && (changes(p) || !given.has(p))).slice(0, 4).map((p): [string, number] => [p, Number(s.held.get(p) ?? -1)]).filter(([, i]) => Number.isInteger(i) && i >= 0 && i < items.length) };
  };
  const drawn = pictures.map((n) => [n, of(n)] as const);
  return { code: rows, tiles, frames: shots.map((s): LineFrame => ({ line: s.line, turn: s.turn, say: s.say, tiles: tiles.map((t) => { const v = s.held.get(t); return v === undefined ? "–" : shown(v).slice(0, 24); }), views: drawn.map(([n, is]) => draw(n, s, is)) })) };
}
