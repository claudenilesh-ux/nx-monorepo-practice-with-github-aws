// AC.04: the "line by line" view of a step card. Every line that runs is one step, with the values it really had. The
// sentences are made here from the code itself, so no AI is asked and no value can be wrong.
import type { AnyNode, Expression } from "acorn";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { STEP_LIMITS as L, type LineFrame, type LineView, type StepView } from "../../../../libs/canvas-core/src";
import { Tag, answerText, called as briefCall, isNode, nodeText, shapes, still, type Call, type Pointed } from "./pictures";
import { Stop, isBag, madeBy, readCode, readExpression, runCode, text, type Given, type Look } from "./run-code";

type Bag = Record<string, unknown>;
type Node = AnyNode & { start: number; end: number };
const LOOP = /^(?:While|DoWhile|For|ForOf|ForIn)Statement$/;

/** A value as the card writes it. */
export const shown = (x: unknown, depth = 0): string => {
  if (typeof x === "number") return Number.isFinite(x) ? String(Math.round(x * 100) / 100) : x === Infinity ? "∞" : x === -Infinity ? "none yet" : "not a number";
  if (Array.isArray(x)) return `[${x.slice(0, 20).map((y) => (Array.isArray(y) && !y.some(isBag) ? text(y) : cell(y, depth + 1))).join(", ")}]`;
  if (isNode(x)) return `node ${nodeText(x)}`;
  if (isBag(x) && (madeBy(x) || Object.values(x).some(isNode))) return depth > 1 ? "…" : madeBy(x) ? `a ${madeBy(x)}` : `{${Object.entries(x).slice(0, 8).map(([k, y]) => `${k}: ${shown(y, depth + 1)}`).join(", ")}}`;
  return x === null || x === undefined ? "none" : x === " " ? "␣" : x === "" ? "empty" : text(x);
};
/** The same inside a box: a node is only its value. */
const cell = (x: unknown, depth = 0) => (x instanceof Tag ? x.t : isNode(x) ? nodeText(x) : shown(x, depth));

const isList = (x: unknown): x is unknown[] => Array.isArray(x);
const isScalar = (x: unknown) => ["number", "string", "boolean"].includes(typeof x);
const UNREAD = Symbol("unread"); // a value that cannot be looked at without running the code again
const PURE = ["Number", "String", "Boolean", "parseInt", "parseFloat", "isNaN", "Array"], LINKS: Record<string, string> = { left: "left", right: "right" };
const WORDS: Record<string, string> = { "===": "equal to", "==": "equal to", "!==": "different from", "!=": "different from", "<": "less than", "<=": "less than or equal to", ">": "greater than", ">=": "greater than or equal to" };
const each = (n: unknown, see: (n: Node, up: Node[]) => void, up: Node[] = []): void => {
  if (isList(n)) return n.forEach((x) => each(x, see, up));
  if (!n || typeof n !== "object") return;
  const node = n as Node, is = typeof node.type === "string";
  if (is) see(node, up);
  for (const [k, v] of Object.entries(node)) if (k !== "loc" && v && typeof v === "object") each(v, see, is ? [...up, node] : up);
};
const bare = (n: AnyNode): AnyNode => (n.type === "ParenthesizedExpression" || n.type === "ChainExpression" ? bare(n.expression) : n);

/** Every line `call` runs, or undefined when the code is too long for a card. Throws Stop when it cannot be read. `written`: the code as the learner wrote it, line for line. */
export function recordLines(code: string, call: string | Given, written = code): LineView | undefined {
  const tree = readCode(code), rows = written.replace(/\s+$/, "").split("\n").map((l) => l.replace(/\t/g, "  "));
  if (rows.length > L.code || rows.some((r) => r.length > L.codeLine)) return undefined;
  const src = (n: AnyNode) => code.slice((n as Node).start, (n as Node).end).replace(/\s+/g, " ");

  // what the code says about its names: which are places in which list, which hold a stack, in which order they appear
  const order: string[] = [], places = new Map<string, Set<string>>(), use = new Map<string, number>(), squares = new Map<string, [string, string]>(), stacks = new Set<string>(), given = new Set<string>(), main = new Set<AnyNode>();
  const called = call ? bare(readExpression(typeof call === "string" ? call : `${call.of}()`)) : undefined, wanted = called?.type !== "CallExpression" ? undefined : called.callee.type === "Identifier" ? called.callee.name : called.callee.type === "MemberExpression" && called.callee.property.type === "Identifier" ? called.callee.property.name : undefined;
  const own = new Set<string>(), inTest = new Set<string>(), follows = new Map<string, { at: Set<string>; to: Set<string>; used: boolean }>(); // own: functions of the code; follows: graph[node] walked over, with the names of both ends
  const named = (n: AnyNode) => { if (n.type === "Identifier" && !order.includes(n.name)) order.push(n.name); };
  const key = (n: AnyNode) => (n.type === "Identifier" || n.type === "PrivateIdentifier" ? n.name : "");
  /** The name of the list or table in `graph[node]`, `graph.get(node)` and `graph[node] || []`, with the name of `node`. */
  const walked = (n: AnyNode): [string, string] | undefined => { const m = bare(n); return m.type === "LogicalExpression" ? walked(m.left) : m.type === "MemberExpression" && m.computed && m.property.type === "Identifier" ? [src(m.object), m.property.name] : m.type === "CallExpression" && m.callee.type === "MemberExpression" && key(m.callee.property) === "get" && m.arguments[0]?.type === "Identifier" ? [src(m.callee.object), m.arguments[0].name] : undefined; };
  const ends = (n: AnyNode | undefined): string => (!n ? "" : n.type === "VariableDeclaration" ? ends(n.declarations[0].id) : n.type === "ArrayPattern" ? ends(n.elements[0] ?? undefined) : n.type === "ObjectPattern" ? ends(n.properties[0]) : n.type === "Property" ? ends(n.value) : key(n));
  const walks = (over: AnyNode, item: AnyNode | undefined, body: AnyNode) => { // the neighbours count as places only when the code goes on to use them as places
    const w = walked(over), to = ends(item); if (!w || !to) return; let used = false;
    each(body, (x) => { if ((x.type === "MemberExpression" && x.computed && key(x.property) === to) || (x.type === "CallExpression" && x.arguments.some((a) => key(a) === to) && (x.callee.type === "Identifier" || (x.callee.type === "MemberExpression" && ["has", "add", "get"].includes(key(x.callee.property)))))) used = true; });
    const had = follows.get(w[0]) ?? { at: new Set<string>(), to: new Set<string>(), used: false }; had.at.add(w[1]); had.to.add(to); had.used ||= used; follows.set(w[0], had);
  };
  const nodes = new Set<string>(); // classes whose objects are nodes: they have a next, left or right
  each(tree.body, (n, up) => {
    if (n.type === "ClassDeclaration" && n.id) { const name = n.id.name; each(n.body, (x) => { if ((x.type === "MemberExpression" && x.object.type === "ThisExpression" && ["next", "left", "right"].includes(key(x.property))) || (x.type === "PropertyDefinition" && ["next", "left", "right"].includes(key(x.key)))) nodes.add(name); }); }
    if (n.type === "MethodDefinition" && n.kind === "method") own.add(key(n.key));
    if (n.type === "FunctionDeclaration" && n.id) own.add(n.id.name);
    if ((n.type === "VariableDeclarator" && n.id.type === "Identifier" && /Function/.test(n.init?.type ?? "")) || (n.type === "Property" && /Function/.test(n.value.type))) own.add(n.type === "Property" ? key(n.key) : (n.id as { name: string }).name);
    if ((n.type === "WhileStatement" || n.type === "ForStatement") && n.test) each(n.test, (x) => { if (x.type === "Identifier") inTest.add(x.name); });
    if (n.type === "ForOfStatement") walks(n.right, n.left, n.body);
    if (n.type === "CallExpression" && n.callee.type === "MemberExpression" && key(n.callee.property) === "forEach" && /Function/.test(n.arguments[0]?.type ?? "")) { const f = n.arguments[0] as unknown as { params: AnyNode[]; body: AnyNode }; walks(n.callee.object, f.params[0], f.body); }
    if (/Function/.test(n.type)) (n as unknown as { params: AnyNode[] }).params.forEach((p) => { named(p); if (p.type === "Identifier") given.add(p.name); });
    if (n.type === "ForOfStatement" && n.right.type === "Identifier") use.set(n.right.name, (use.get(n.right.name) ?? 0) + 2);
    if (n.type === "VariableDeclarator" && !/Function/.test(n.init?.type ?? "")) named(n.id);
    if (LOOP.test(n.type) && !up.some((u) => LOOP.test(u.type))) { // a loop of the function that is run, not of a helper and not inside another loop
      const f = up.findLast((u) => /Function/.test(u.type)) as (Node & { id?: { name: string } }) | undefined, by = f && up[up.indexOf(f) - 1], name = f?.id?.name ?? (by?.type === "VariableDeclarator" && by.id.type === "Identifier" ? by.id.name : by?.type === "MethodDefinition" ? key(by.key) : undefined);
      if (name === wanted) main.add(n);
    }
    if (n.type === "CallExpression" && n.callee.type === "MemberExpression" && n.callee.object.type === "Identifier" && !n.callee.computed && n.callee.property.type === "Identifier" && ["pop", "shift"].includes(n.callee.property.name)) stacks.add(n.callee.object.name);
    if (n.type === "CallExpression" && n.callee.type === "MemberExpression" && n.callee.object.type === "MemberExpression" && ["pop", "shift"].includes(key(n.callee.property))) stacks.add(src(n.callee.object));
    if (n.type !== "MemberExpression" || !n.computed) return;
    if (n.object.type === "MemberExpression" && n.object.computed && n.object.object.type === "Identifier") { const g = n.object.object.name; use.set(g, (use.get(g) ?? 0) + 2); const plain = /^\w+$/, had = squares.get(g); if (!had || (![had[0], had[1]].every((x) => plain.test(x)) && [src(n.object.property), src(n.property)].every((x) => plain.test(x)))) squares.set(g, [src(n.object.property), src(n.property)]); }
    if (n.object.type !== "Identifier") return;
    use.set(n.object.name, (use.get(n.object.name) ?? 0) + 1);
    if (n.property.type === "Identifier") places.set(n.object.name, (places.get(n.object.name) ?? new Set()).add(n.property.name));
  });

  type Shot = { line: number; say: string; turn: number; held: Map<string, unknown>; at: Map<string, [number, number]>; seen: Pointed; calls: number[] };
  const shots: Shot[] = [], waiting: { node: AnyNode; tell: (look: Look) => string | undefined }[] = [];
  let gave: unknown, turn = 0, more = 0, answered = false, ending: Look | undefined, now = 0, focus: unknown;
  const calls: Call[] = [], active: Call[] = [], owners = new Map<unknown, string>(); // focus: the object whose method runs; owners: the variable that holds it
  /** Reading this again would run the learner's own functions again. */
  const pure = (n: AnyNode) => { let ok = true; each(n, (x) => { if (x.type === "CallExpression" && (x.callee.type === "Identifier" ? !PURE.includes(x.callee.name) : x.callee.type !== "MemberExpression" || own.has(key(x.callee.property)))) ok = false; if (x.type === "NewExpression" && !(x.callee.type === "Identifier" && ["Map", "Set", "Array"].includes(x.callee.name))) ok = false; }); return ok; };

  const words = (look: Look) => {
    const peek = (n: AnyNode): unknown => { if (!pure(n)) return UNREAD; try { return look(src(n)); } catch { return UNREAD; } };
    const get = (n: AnyNode): unknown => { const x = peek(n); return x === UNREAD ? undefined : x; };
    const val = (n: AnyNode) => { const x = peek(n); return x === UNREAD ? src(n).slice(0, 60) : shown(x); };
    /** A box of a list, as "box 2 of nums": the list, the place and its name. */
    const box = (n: AnyNode): { list: string; at: string; name: string } | undefined => {
      if (n.type !== "MemberExpression" || !n.computed) return undefined;
      const o = get(n.object), k = get(n.property);
      if (n.object.type === "MemberExpression" && n.object.computed && isList(o)) return { list: "", at: "", name: `${src(n.object.object)}[${val(n.object.property)}][${shown(k)}]` };
      return n.object.type !== "Identifier" || k === undefined ? undefined : isList(o) || typeof o === "string" ? { list: n.object.name, at: shown(k), name: `box ${shown(k)} of ${n.object.name}` } : { list: "", at: "", name: `${n.object.name}[${shown(k)}]` };
    };
    const compared = (n: AnyNode): string | undefined => (n.type === "BinaryExpression" && WORDS[n.operator] ? `${val(n.left)} ${WORDS[n.operator]} ${val(n.right)}`.replace(/\bnone yet\b/g, "−∞") : undefined);
    const check = (test: AnyNode, yes: boolean): string => {
      const t = bare(test), answer = yes ? "Yes." : "No.", plain = `Is ${src(t).slice(0, 90)} true? ${answer}`, some = (n: AnyNode, there: boolean) => { const x = get(n); return `Is there something in ${src(n)}? ${there ? `Yes${isNode(x) ? `, ${shown(x)}` : ""}.` : "No."}`; };
      const has = (n: AnyNode) => (n.type === "CallExpression" && n.callee.type === "MemberExpression" && !n.callee.computed && ["has", "includes"].includes(key(n.callee.property)) && n.arguments.length === 1 && pure(n) ? { what: val(n.arguments[0]), on: src(n.callee.object) } : undefined);
      if (t.type === "BinaryExpression") {
        const none = (x: AnyNode) => (x.type === "Literal" && x.value === null) || (x.type === "Identifier" && x.name === "undefined");
        if (none(t.right) && /^[!=]==?$/.test(t.operator)) return t.operator[0] === "=" ? `Is ${src(t.left)} empty? ${answer}` : some(t.left, yes);
        if (peek(t.left) === UNREAD || peek(t.right) === UNREAD) return plain;
        const said = compared(t); if (!said) return plain;
        const parts = [t.left, t.right].filter((x) => x.type !== "Literal" && !(x.type === "UnaryExpression" && x.argument.type === "Literal")).map((x) => `${src(x)} is ${val(x)}`); return `${parts.length ? `${parts.join(" and ")}. ` : ""}Is ${said}? ${answer}`;
      }
      if (!pure(t)) return plain;
      if (t.type === "LogicalExpression" && t.operator !== "??") {
        const a = compared(bare(t.left)), b = compared(bare(t.right)), or = t.operator === "&&" ? "and" : "or"; if (a && b) return `Is ${a} ${or} ${b}? ${answer}`;
        const said = (n: AnyNode): string | undefined => { // one side as a statement
          const m = bare(n), not = m.type === "UnaryExpression" && m.operator === "!", inner = not ? bare(m.argument) : m, x = get(inner), c = compared(m); if (c) return `${val((m as { left: AnyNode }).left)} is ${c.slice(val((m as { left: AnyNode }).left).length + 1)}`;
          return inner.type !== "Identifier" && inner.type !== "MemberExpression" || typeof x === "boolean" ? undefined : typeof x === "number" ? `${src(inner)} is ${not ? "" : "not "}0` : `${src(inner)} is ${not ? "" : "not "}empty`;
        };
        const l = said(t.left), r = said(t.right); if (l && r) return `Is this true: ${l} ${or} ${r}? ${answer}`;
      }
      const h = has(t); if (h) return `Is ${h.what} in ${h.on}? ${answer}`;
      if (t.type === "UnaryExpression" && t.operator === "!") { const inner = bare(t.argument), m = has(inner), x = peek(inner); return m ? `Is ${m.what} missing from ${m.on}? ${answer}` : typeof x === "number" ? `Is ${src(inner)} 0? ${answer}` : x === null || x === undefined || x === "" || isNode(x) || isBag(x) ? `Is ${src(inner)} empty? ${answer}` : `Is ${src(inner)} false? ${answer}`; }
      if ((t.type === "Identifier" || t.type === "MemberExpression") && typeof get(t) === "number") return `${src(t)} is ${val(t)}. Is that something other than 0? ${answer}`;
      if ((t.type === "Identifier" || t.type === "MemberExpression") && typeof get(t) !== "boolean") return some(t, yes);
      return plain;
    };
    return { get, val, box, check };
  };

  const peekAt = (after: Look, left: AnyNode, holder: unknown, link: string) => (isBag(holder) && Object.hasOwn(holder, link) ? holder[link] : words(after).get(left));
  /** Looks at a line before it runs, and gives the sentence once it has run. undefined: not worth a step. */
  function about(n: AnyNode, before: Look): ((after: Look) => string | undefined) | undefined {
    const { get, val, box } = words(before), then = (after: Look) => words(after);
    const into = (name: AnyNode, from: AnyNode, fresh: boolean) => { // name = from
      const b = box(bare(from)), old = fresh ? undefined : get(name), v = b && val(from), m = bare(from), most = m.type === "CallExpression" && m.arguments.length === 2 && /^Math\.(?:max|min)$/.test(src(m.callee)) ? `, the ${src(m.callee) === "Math.max" ? "bigger" : "smaller"} of ${val(m.arguments[0])} and ${val(m.arguments[1])}` : "";
      return (after: Look) => { const x = then(after).get(name), now = shown(x); return b?.list ? `Take ${v} from ${b.name} and keep it in ${src(name)}.` : isList(x) && !x.length || (x instanceof Map || x instanceof Set) && !x.size || fresh && (x === null || x === undefined) ? `${src(name)} ${turn || active.length > (call ? 1 : 0) ? "is" : "starts"} empty.` : x === null || x === undefined ? `${src(name)} is now empty.` : fresh ? `${src(name)} ${turn || active.length > (call ? 1 : 0) || m.type === "CallExpression" || !isScalar(x) && madeBy(x) ? "is" : typeof x === "number" || isNode(x) ? "starts at" : "starts as"} ${now}${most}.` : isScalar(old) && old === x ? `${src(name)} stays ${now}${most}.` : `${src(name)} is now ${now}${most}.`; };
    };
    if (n.type === "VariableDeclaration") {
      const all = n.declarations.filter((d) => !/Function|Class/.test(d.init?.type ?? "")).map((d) => (d.init && d.id.type === "Identifier" ? into(d.id, d.init, true) : d.init && d.id.type === "ArrayPattern" ? ((ids) => (after: Look) => `${ids.map((x) => `${src(x)} is ${then(after).val(x)}`).join(" and ")}.`)(d.id.elements.flatMap((x) => (x?.type === "Identifier" ? [x] : []))) : () => `${src(d.id)} is ready to use.`));
      return all.length ? (after) => all.map((f) => f(after)).join(" ") : undefined;
    }
    if (n.type === "BreakStatement") return () => "Leave the loop.";
    if (n.type === "ContinueStatement") return () => "Skip the rest and go to the next turn.";
    if (n.type !== "ExpressionStatement") return undefined;
    const e = bare(n.expression);
    if (e.type === "UpdateExpression") { const old = val(e.argument), name = box(e.argument)?.name ?? src(e.argument); return (after) => `${name} goes from ${old} to ${box(e.argument) ? shown(then(after).get(e.argument)) : then(after).val(e.argument)}.`; }
    if (e.type === "AssignmentExpression") {
      const { left, right } = e, to = box(left), v = val(right), old = get(left), add = get(right);
      const link = left.type === "MemberExpression" && !left.computed ? key(left.property) : "", holder = link && left.type === "MemberExpression" ? get(left.object) : undefined;
      if (link && e.operator === "=") return (after) => {
        const x = peekAt(after, left, holder, link), who = isNode(holder) ? shown(holder) : "";
        if (who && link === "next") return x ? `Point ${who} to ${shown(x)}.` : `${who.replace(/^n/, "N")} now points to nothing.`;
        if (who && LINKS[link]) return x ? `Put ${shown(x)} on the ${link} of ${who}.` : `The ${link} of ${who} is now empty.`;
        return `${src(left)} ${x === null || x === undefined || (isList(x) && !x.length) || ((x instanceof Map || x instanceof Set) && !x.size) ? "is empty" : `is now ${shown(x)}`}.`;
      };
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
        return (after) => (from?.list && add !== undefined ? `Copy ${v} from ${from.list === to.list ? `box ${from.at}` : from.name} into ${same}.` : right.type === "Identifier" ? `Put ${right.name}, which is ${v}, into ${to.name}.` : `${to.name.replace(/^box /, "Box ")} becomes ${add === undefined ? then(after).val(left) : v}.`);
      }
      return left.type === "Identifier" ? into(left, right, false) : () => "A value changes.";
    }
    if (e.type === "CallExpression" && e.callee.type === "MemberExpression" && src(e.callee) === "console.log") { const a = e.arguments.map((x) => val(x)).join(" "), one = bare(e.arguments[0] ?? e); return () => `Print ${e.arguments.length === 1 && one.type === "CallExpression" && !pure(one) ? shown(gave) : a}.`; }
    if (e.type === "CallExpression" && e.callee.type === "MemberExpression" && !e.callee.computed && e.callee.property.type === "Identifier") {
      const on = src(e.callee.object), a = e.arguments.map((x) => val(x)), l = get(e.callee.object), end = isList(l) && l.length ? [shown(l.at(-1)), shown(l[0])] : ["none", "none"];
      const said = ({ push: `Add ${a.join(" and ")} to the end of ${on}.`, unshift: `Add ${a.join(" and ")} to the front of ${on}.`, pop: `Take ${end[0]} off the end of ${on}.`, shift: `Take ${end[1]} off the front of ${on}.`, add: `Put ${a[0]} in ${on}.`, set: `In ${on}, remember ${a[1]} for ${a[0]}.`, delete: `Remove ${a[0]} from ${on}.`, sort: `Sort ${on}.`, reverse: `Reverse ${on}.` } as Record<string, string>)[e.callee.property.name];
      const calls = e.callee.property.name === "push" && e.arguments.length === 1 && !pure(e.arguments[0]), list = e.callee.object; // push(other.pop()): known once it has run
      return (after) => { const now = calls ? then(after).get(list) : undefined; return isList(now) && now.length ? `Add ${shown(now.at(-1))} to the end of ${on}.` : said ?? `Run ${src(e).slice(0, 60)}.`; };
    }
    return () => `Run ${src(e).slice(0, 60)}.`;
  }

  const shoot = (look: Look, line: number, say: string) => {
    if (shots.length >= L.lines) { more++; return; }
    const get = (e: string) => { try { return look(e); } catch { return undefined; } };
    const self = get("this"), raw = new Map<string, unknown>(order.map((n) => [n, n.startsWith("this.") ? undefined : get(n)]));
    if (isBag(self) && !isNode(self) && !nodes.has(madeBy(self) ?? "")) focus = self;
    for (const [n, x] of raw) if (x === focus && focus && !owners.has(focus)) owners.set(focus, n);
    if (isBag(focus)) for (const [k, x] of Object.entries(focus)) { const n = `this.${k.replace("\0", "")}`; if (!order.includes(n)) order.push(n); raw.set(n, x); }
    const at = new Map<string, [number, number]>(); for (const [g, [r, c]] of squares) { const p = [get(r), get(c)]; if (p.every(Number.isInteger)) at.set(g, p as [number, number]); }
    const seen = still([...raw], active.flatMap((c) => c.args)), held = new Map([...raw].map(([n, x]) => [n, seen.copy(x)]));
    shots.push({ line, say: say.length > L.say ? `${say.slice(0, L.say - 1)}…` : say, turn, held, at, seen, calls: active.map((c) => c.id) });
  };
  const again = (name: string) => active.filter((c) => c.name === name).length > 1;
  let result: unknown, broke: Stop | undefined;
  try {
    ({ result } = runCode(tree, call, (node, look, moment, value) => {
      const line = node.loc?.start.line ?? 0; if (moment !== "done") now = line;
      if (LOOP.test(node.type)) {
        if (moment === "done") return;
        const first = main.has(node) && active.length < 2; if (first) turn++;
        const { get } = words(look), n = node as Extract<AnyNode, { type: "ForStatement" | "ForOfStatement" | "ForInStatement" | "WhileStatement" | "DoWhileStatement" }>, seen = new Set<string>();
        if (n.type === "ForOfStatement" || n.type === "ForInStatement") each(n.left, (x) => { if (x.type === "Identifier") seen.add(x.name); });
        else if (n.type === "ForStatement" && n.init) each(n.init.type === "VariableDeclaration" ? n.init.declarations.map((d) => d.id) : n.init, (x) => { if (x.type === "Identifier") seen.add(x.name); });
        else if (n.test) each(n.test, (x) => { if (x.type === "Identifier" && ((isScalar(get(x)) && !use.has(x.name)) || isNode(get(x)))) seen.add(x.name); });
        const is = [...seen].slice(0, 3).map((x) => `${x} is ${shown(look(x))}`).join(" and ");
        return shoot(look, line, `${first ? `Loop ${turn} starts` : active.length > 1 ? "Next turn of the loop" : "Next turn of the inner loop"}${is ? `: ${is}` : ""}.`);
      }
      if (node.type === "IfStatement") { if (moment === "tested") shoot(look, line, words(look).check(node.test as Expression, value === true)); return; }
      if (node.type === "ReturnStatement") {
        if (moment !== "done") return;
        ending = look; const c = active.at(-1); if (c) c.told = true; answered = active.length < 2 && !!call;
        return shoot(look, line, (active.length > 1 || !call) && c ? (value === undefined ? `${briefCall(c)} is finished.` : `${briefCall(c)} gives back ${shown(value)}.`) : value === undefined ? "Return: nothing more to do." : `Return the answer: ${answerText(value) ?? shown(value)}.`);
      }
      if (moment === "reached") {
        const e = node.type === "ExpressionStatement" ? bare(node.expression) : undefined, on = e?.type === "CallExpression" && e.callee.type === "MemberExpression" ? words(look).get(e.callee.object) : undefined, builtin = isList(on) || on instanceof Map || on instanceof Set || typeof on === "string";
        if (e?.type === "CallExpression" && !builtin && !pure(e) && (e.callee.type === "Identifier" || e.callee.type === "MemberExpression") && own.has(key(e.callee.type === "Identifier" ? e.callee : e.callee.property))) { // a function of the code: its own lines come next
          if (!active.some((c) => c.name === key(e.callee.type === "Identifier" ? e.callee : (e.callee as { property: AnyNode }).property))) shoot(look, line, `Call ${src(e).slice(0, 80)}.`);
          return;
        }
        const tell = about(node, look); if (tell) waiting.push({ node, tell }); return;
      }
      ending = look;
      const i = waiting.findLastIndex((w) => w.node === node); if (i < 0) return;
      const say = waiting.splice(i)[0].tell(look); if (say) shoot(look, line, say);
      answered = false;
    }, (moment, c, look, value) => {
      if (moment === "start") {
        const made: Call = { id: calls.length, name: c.name, args: c.args.map((x) => (isNode(x) ? x : isList(x) ? [...x.slice(0, 20)] : x)), up: active.at(-1)?.id, from: shots.length };
        if (calls.length < 5000) calls.push(made); active.push(made);
        if (c.name && again(c.name)) { made.again = true; shoot(look, c.line, `Call ${briefCall(made)}.`); }
        return;
      }
      const made = active.at(-1)!, tells = made.again && !made.told && value !== undefined;
      if (tells) shoot(look, c.line, `${briefCall(made)} gives back ${shown(value)}.`);
      made.to = shots.length; made.value = gave = value; active.pop();
    }));
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    e.line = now; if (e.why === "unsupported" || !shots.length) throw e;
    broke = e;
  }
  if (!shots.length || (shots.length < 2 && !broke && result === undefined)) return undefined;
  const last = shots[shots.length - 1];
  if (broke || more || !answered) {
    const list = order.find((n) => isList(last.held.get(n)) && shots.some((s) => text(s.held.get(n)) !== text(last.held.get(n))));
    const done = broke ? (broke.why === "loop" ? `This never finishes, so ARCHLOOM stopped it here${more ? `, after ${more + shots.length} steps` : ""}.` : `The code stops here with a mistake: ${broke.message}.`)
      : `Done${more ? `, after ${more} more steps` : ""}. ${result !== undefined ? `The answer is ${answerText(result) ?? shown(result)}.` : list && !more && call ? `${list} is now ${shown(last.held.get(list))}.` : "There are no more lines to run."}`;
    if (!broke && !more && ending) { turn = 0; if (shots.length >= L.lines) shots.pop(); shoot(ending, 0, done); } else shots.push({ ...last, line: broke ? now : 0, turn: 0, say: done.slice(0, L.say) });
  }

  // what to draw: first a list, tree, graph or calls; then lists and tables that change or are walked over; the single values as tiles
  const lead = shapes(shots, { calls, inTest, follows, stacks, squares: new Set(squares.keys()), order });
  const of = (n: string) => shots.map((s) => s.held.get(n)), changes = (n: string) => new Set(of(n).filter((x) => x !== undefined).map(text)).size > 1;
  const small = (y: unknown) => y === null || y === undefined || isScalar(y) || y instanceof Tag;
  const drawable = (x: unknown): boolean => x === undefined || x === null || (typeof x === "string" || isList(x) ? x.length <= L.items && (isList(x) && x.some(isList) ? x.length <= L.rows && x.every((r) => isList(r) && r.length <= L.cols && r.every((y) => cell(y).length <= L.cell)) : [...x].every((y) => small(y) && cell(y).length <= L.cell))
    : x instanceof Map || x instanceof Set ? x.size <= L.items && [...(x instanceof Map ? [...x].flat() : x)].every((y) => cell(y).length <= L.cell) : isBag(x) && !madeBy(x) && Object.keys(x).length <= L.items && Object.entries(x).flat().every((y) => cell(y).length <= L.cell));
  const holds = (x: unknown) => isList(x) || x instanceof Map || x instanceof Set || isBag(x);
  const moves = (n: string) => !changes(n) && of(n).some((x) => isList(x) && x.length > 1 && x.flat().includes(-1) && x.every((y) => isList(y) && y.length === 2 && y.every((z) => z === 0 || z === 1 || z === -1))); // up, down, left, right: nothing to watch
  const pictures = order.filter((n) => !lead.used.has(n) && !moves(n) && of(n).some((x) => holds(x) || (typeof x === "string" && use.has(n))) && of(n).every(drawable))
    .sort((a, b) => (use.get(b) ?? 0) + (changes(b) ? 2 : 0) - (use.get(a) ?? 0) - (changes(a) ? 2 : 0)).slice(0, Math.max(L.lineViews - lead.count, 1)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const single = order.filter((n) => !pictures.includes(n) && of(n).some(isScalar) && of(n).every((x) => x === undefined || x === null || isScalar(x))), kept = [...single].sort((a, b) => Number(changes(b)) - Number(changes(a))).slice(0, L.lineTiles), tiles = single.filter((n) => kept.includes(n));
  const label = (n: string) => (n.startsWith("this.") && owners.size === 1 ? `${[...owners.values()][0]}${n.slice(4)}` : n);
  const draw = (n: string, s: Shot, is: unknown[]): StepView => {
    const x = s.held.get(n), any = is.find((y) => y !== undefined && y !== null);
    if (any instanceof Map || any instanceof Set || isBag(any)) return { kind: "map", label: label(n), pairs: x instanceof Map ? [...x].map(([k, y]) => [cell(k), cell(y)]) : x instanceof Set ? [...x].map((k) => [cell(k), ""]) : Object.entries((x as Bag) ?? {}).map(([k, y]) => [k, cell(y)]) };
    if (is.some((y) => isList(y) && y.some(isList))) { const rows = ((x as unknown[][]) ?? []).map((r) => (isList(r) ? r : [r]).map((y) => cell(y))), at = s.at.get(n); return { kind: "grid", label: label(n), rows, ...(at && rows[at[0]]?.[at[1]] !== undefined && { at }), from: [] }; }
    const items = Array.from((x as ArrayLike<unknown>) ?? [], (y) => (y === undefined ? "" : cell(y)));
    return { kind: "row", label: label(n), items, ...(stacks.has(n) && { stack: true }), marks: [...(places.get(n) ?? [])].filter((p) => single.includes(p) && (changes(p) || !given.has(p))).slice(0, 4).map((p): [string, number] => [p, Number(s.held.get(p) ?? -1)]).filter(([, i]) => Number.isInteger(i) && i >= 0 && i < items.length) };
  };
  const drawn = pictures.map((n) => [n, of(n)] as const);
  return { code: rows, tiles: tiles.map((t) => label(t).slice(0, 20)), frames: shots.map((s, i): LineFrame => ({ line: s.line, turn: s.turn, say: s.say, tiles: tiles.map((t) => { const v = s.held.get(t); return v === undefined ? "–" : shown(v).slice(0, 24); }), views: [...lead.first(i), ...drawn.map(([n, is]) => draw(n, s, is)), ...lead.last(i)] })) };
}
