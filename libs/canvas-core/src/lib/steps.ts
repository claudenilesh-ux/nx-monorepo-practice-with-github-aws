// AC.04: a step card, a coding problem walked through one step at a time. The tutor service runs the code and records the
// frames (apps/tutor-service/src/ai/steps.ts); web and React Native only show them. Platform-free data and its limits.

export type StepView =
  | { kind: "row"; label?: string; items: string[]; stack?: boolean; on?: [number, number]; marks: [string, number][] } // on: the first and last place of the window
  | { kind: "grid"; label?: string; rows: string[][]; at?: [number, number]; from: [number, number][] } // from: the squares the active one was made from
  | { kind: "map"; label?: string; pairs: [string, string][]; at?: string }
  // AC.05. Boxes keep their place while the arrows change; every number is a place in items or nodes
  | { kind: "list"; label?: string; items: string[]; next: number[]; marks: [string, number][]; at?: number } // next: where each arrow points, -1 for nothing
  | { kind: "tree"; label?: string; nodes: TreeNode[] }
  | { kind: "graph"; label?: string; nodes: { t: string; layer: number; is?: StepLook }[]; edges: [number, number, string][]; on?: number } // edges: from, to, weight ("" for none); on: the edge being followed
  | { kind: "calls"; label?: string; items: string[] }; // the calls that wait for an answer, newest last
export type StepLook = "at" | "wait" | "done" | "hide"; // now, waiting, finished, not there yet
export type TreeNode = { t: string; kids: number[]; is?: StepLook; v?: string }; // kids: [left, right] with -1 for a missing side, or any number of calls; v: what it answered
export type StepFrame = { say: string; tiles: string[]; views: StepView[] };
export type LineFrame = StepFrame & { line: number; turn: number }; // line: of the code, from 1 (0: none runs); turn: of the main loop, from 1
/** Every line that ran, one step each (the "line by line" view). */
export type LineView = { code: string[]; tiles: string[]; frames: LineFrame[]; example?: Example };
/** AC.05: the example the code ran with. `of` is the function; without args the code runs from top to bottom. */
export type Example = { of: string; args: ExampleArg[]; picked?: boolean }; // picked: ARCHLOOM chose it
export type ExampleArg = { name: string; text: string; is: "value" | "list" | "tree" }; // list, tree: written as [1, 2, 3]
/** Code that cannot run: the line, the reason and what to do. It takes the place of the steps. */
export type Stuck = { why: string; todo: string; line: number; code: string[] };
/** frames: the short version (may be empty when only the lines could be shown); first: the view to open with. */
export type StepCard = { title: string; note?: string; tiles: string[]; frames: StepFrame[]; lines?: LineView; first?: "lines"; stuck?: Stuck };
/** What both views have in common: values worth watching, and steps. */
export type Track = { tiles: string[]; frames: StepFrame[] };

export const STEP_LIMITS = { frames: 42, items: 12, rows: 8, cols: 6, tiles: 2, views: 2, cell: 14, say: 220, nodes: 15, edges: 30, lines: 150, lineTiles: 6, lineViews: 3, code: 60, codeLine: 160 } as const;
const L = STEP_LIMITS;
export const EXAMPLE_MAX = 400; // characters one example value may have

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const place = (v: unknown, count: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < count ? (v as number) : undefined);
const spot = (v: unknown, rows: string[][]): [number, number] | undefined => { const [a, b] = arr(v, 2), r = place(a, rows.length), c = r === undefined ? undefined : place(b, rows[r].length); return r === undefined || c === undefined ? undefined : [r, c]; };

function view(raw: unknown): StepView | undefined {
  const o = obj(raw), label = str(o.label, 30) || undefined, named = label ? { label } : {};
  if (o.kind === "row") {
    const items = arr(o.items, L.items).map((x) => str(x, L.cell)), [a, b] = arr(o.on, 2), from = place(a, items.length), to = place(b, items.length);
    const marks = arr(o.marks, 4).flatMap((m): [string, number][] => { const [n, i] = arr(m, 2), at = place(i, items.length); return str(n, 10) && at !== undefined ? [[str(n, 10), at]] : []; });
    return { kind: "row", ...named, items, ...(o.stack === true && { stack: true }), ...(from !== undefined && to !== undefined && from <= to && { on: [from, to] as [number, number] }), marks };
  }
  if (o.kind === "grid") {
    const rows = arr(o.rows, L.rows).map((r) => arr(r, L.cols).map((x) => str(x, L.cell))), at = spot(o.at, rows);
    return { kind: "grid", ...named, rows, ...(at && { at }), from: arr(o.from, 4).map((p) => spot(p, rows)).filter((p): p is [number, number] => !!p) };
  }
  if (o.kind === "map") {
    const pairs = arr(o.pairs, L.items).map((p): [string, string] => { const [k, v] = arr(p, 2); return [str(k, L.cell), str(v, L.cell)]; }), at = str(o.at, L.cell);
    return { kind: "map", ...named, pairs, ...(at && { at }) };
  }
  if (o.kind === "list") {
    const items = arr(o.items, L.items).map((x) => str(x, L.cell)), at = place(o.at, items.length);
    return items.length ? { kind: "list", ...named, items, next: items.map((_, i) => place(arr(o.next, L.items)[i], items.length) ?? -1), marks: arr(o.marks, 8).flatMap((m): [string, number][] => { const [n, i] = arr(m, 2), to = place(i, items.length); return str(n, 14) && to !== undefined ? [[str(n, 14), to]] : []; }), ...(at !== undefined && { at }) } : undefined;
  }
  if (o.kind === "tree") {
    const raw = arr(o.nodes, L.nodes).map(obj), seen = new Set<number>(); // a node has one parent, and that parent comes before it: no loops
    const nodes = raw.map((n, i): TreeNode => ({ t: str(n.t, L.cell), kids: arr(n.kids, 8).map((k) => { const to = place(k, raw.length) ?? -1; if (to <= i || seen.has(to)) return -1; seen.add(to); return to; }), ...look(n.is), ...(str(n.v, L.cell) && { v: str(n.v, L.cell) }) }));
    return nodes.length ? { kind: "tree", ...named, nodes } : undefined;
  }
  if (o.kind === "graph") {
    const nodes = arr(o.nodes, L.items).map(obj).map((n) => ({ t: str(n.t, L.cell), layer: place(n.layer, L.items) ?? 0, ...look(n.is) }));
    const edges = arr(o.edges, L.edges).flatMap((e): [number, number, string][] => { const [a, b, w] = arr(e, 3), from = place(a, nodes.length), to = place(b, nodes.length); return from === undefined || to === undefined ? [] : [[from, to, str(w, 6)]]; }), on = place(o.on, edges.length);
    return nodes.length ? { kind: "graph", ...named, nodes, edges, ...(on !== undefined && { on }) } : undefined;
  }
  if (o.kind === "calls") return { kind: "calls", ...named, items: arr(o.items, L.items).map((x) => str(x, 40)) };
  return undefined;
}
const look = (v: unknown): { is?: StepLook } => (v === "at" || v === "wait" || v === "done" || v === "hide" ? { is: v } : {});

/** A step card a renderer can trust, or undefined when there is nothing to step through. */
export function cleanSteps(raw: unknown): StepCard | undefined {
  const o = obj(raw), title = str(o.title, 70), tiles = arr(o.tiles, L.tiles).map((t) => str(t, 20)), note = str(o.note, 160);
  const k = obj(o.stuck), stuckCode = arr(k.code, L.code).map((l) => str(l, L.codeLine));
  if (title && str(k.why, 240)) return { title, tiles: [], frames: [], stuck: { why: str(k.why, 240), todo: str(k.todo, 240), line: place(k.line, stuckCode.length + 1) ?? 0, code: stuckCode } };
  const read = arr(o.frames, L.frames).flatMap((f) => frame(f, tiles, L.views)), frames = read.length >= 2 && read.some((f) => f.views.length) ? read : [], lines = cleanLines(o.lines);
  return title && (frames.length || lines) ? { title, ...(note && { note }), tiles, frames, ...(lines && { lines }), ...(lines && (o.first === "lines" || !frames.length) && { first: "lines" as const }) } : undefined;
}
function frame(raw: unknown, tiles: string[], most: number): StepFrame[] {
  const x = obj(raw), say = str(x.say, L.say), views = arr(x.views, most).map(view).filter((v): v is StepView => !!v), values = arr(x.tiles, tiles.length);
  return say ? [{ say, views, tiles: tiles.map((_, i) => str(values[i], 24)) }] : [];
}
function cleanLines(raw: unknown): LineView | undefined {
  const o = obj(raw), code = arr(o.code, L.code).map((l) => str(l, L.codeLine)), tiles = arr(o.tiles, L.lineTiles).map((t) => str(t, 20)), whole = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : 0);
  const frames = arr(o.frames, L.lines + 1).flatMap((f) => frame(f, tiles, L.lineViews).map((x): LineFrame => ({ ...x, line: whole(obj(f).line, code.length), turn: whole(obj(f).turn, L.lines) })));
  const e = obj(o.example), args = arr(e.args, 6).map(obj).map((a): ExampleArg => ({ name: str(a.name, 24), text: str(a.text, EXAMPLE_MAX), is: a.is === "list" || a.is === "tree" ? a.is : "value" })), of = str(e.of, 60);
  return code.length && frames.length >= 2 ? { code, tiles, frames, ...(of && { example: { of, args, ...(e.picked === true && { picked: true }) } }) } : undefined;
}
/** The turns of the main loop, each with its first step: the "Loop 2" buttons. */
export const turnsOf = (l: LineView) => [...new Set(l.frames.map((f) => f.turn))].filter(Boolean).map((turn) => ({ turn, at: l.frames.findIndex((f) => f.turn === turn) }));

/** The card as plain text: for a copy and for a follow-up question. */
export const stepsText = (c: StepCard) => (c.stuck ? `${c.title}\n${c.stuck.why} ${c.stuck.todo}` : null) ?? [c.title, ...(c.frames.length ? c.frames : c.lines?.frames ?? []).map((f, i) => `${i + 1}. ${f.say}`)].join("\n");

/** What a picture shows, in words, for a screen reader. */
export function viewText(v: StepView): string {
  const name = v.label ? `${v.label}: ` : "";
  if (v.kind === "map") return `${name}${v.pairs.map(([k, x]) => (x ? `${k} is ${x}` : k)).join(", ") || "empty"}`;
  if (v.kind === "grid") return `${name}${v.rows.map((r, i) => `row ${i + 1}: ${r.map((x) => x || "empty").join(", ")}`).join("; ")}${v.at ? `. Now at row ${v.at[0] + 1}, column ${v.at[1] + 1}` : ""}`;
  if (v.kind === "calls") return `${name}${v.items.join(", ") || "none"}`;
  if (v.kind === "list") return `${name || "Linked list: "}${v.items.map((x, i) => `${x} points to ${v.next[i] < 0 ? "nothing" : v.items[v.next[i]]}`).join(", ")}${v.marks.map(([n, i]) => `. ${n} is at ${v.items[i]}`).join("")}`;
  if (v.kind === "tree" || v.kind === "graph") {
    const nodes: { t: string; is?: StepLook; v?: string }[] = v.nodes, of = (is: StepLook) => nodes.filter((n) => n.is === is).map((n) => n.t).join(", "), now = of("at"), done = of("done"), wait = of("wait");
    return `${name || (v.kind === "tree" ? "Tree: " : "Graph: ")}${nodes.filter((n) => n.is !== "hide").map((n) => `${n.t}${n.v ? ` answered ${n.v}` : ""}`).join(", ")}${now && `. Now at ${now}`}${wait && `. Waiting: ${wait}`}${done && `. Done: ${done}`}`;
  }
  return `${name}${v.items.join(", ") || "empty"}${v.on ? `. Active: ${v.items.slice(v.on[0], v.on[1] + 1).join(", ")}` : ""}${v.marks.map(([n, i]) => `. ${n} at ${v.items[i]}`).join("")}`;
}

// --- code inside a chat message (R8), in any language ---------------------------------------------------------------
const bare = (l: string) => l.replace(/(^|\s)(\/\/|#(?!include)).*$/, "").trimEnd();
// a line that is surely code: it starts like a statement, or ends like one
const STRONG = [
  /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\b.*[({]/, /^\s*(?:const|let|var|int|long|double|bool|boolean|string|auto|vector\S*)\s+[\w[\]{},\s<>:]+(?:=|;)/i,
  /^\s*(?:\}\s*)?(?:for|while|if|else if|switch)\s*\(.*/, /^\s*(?:def|class|for|while|if|elif|else|try|with)\b.*:$/, /^\s*(?:public|private|static|class|struct|#include|import|from|package)\b.*[;{>]$/,
  /[;{]\s*$/, /^\s*[)\]}]+[;,)]*$/, /^\s*[\w.[\]]+\s*[-+*/]?=\s*\S/, /^\s*[\w.]+\(.*\)$/, /^\s+return\b/,
];
const isCode = (l: string) => { const t = bare(l); return !!t && STRONG.some((r) => r.test(t)); };

/** A chat message that is a question about code (R8): the code goes to the tutor apart from the words. A long text around the code is study material instead. */
export const codeMessage = (text: string) => { const c = codeIn(text); return c && c.words.length <= 500 ? c : undefined; };

/** The code in a chat message and the words around it, or undefined when the message is only words. */
export function codeIn(text: string): { code: string; words: string; lines: number } | undefined {
  const fence = /```[^\n]*\n([\s\S]*?)```/.exec(text), whole = (code: string, words: string) => ({ code, words: words.replace(/\s+/g, " ").trim(), lines: code.split("\n").length });
  if (fence?.[1].trim()) return whole(fence[1].replace(/\s+$/, ""), text.replace(fence[0], " "));
  const lines = text.replace(/\r\n?/g, "\n").split("\n"), first = lines.findIndex(isCode);
  let last = lines.findLastIndex(isCode);
  if (first < 0 || lines.filter(isCode).length < 3) return undefined;
  while (last + 1 < lines.length && /^\s+\S/.test(lines[last + 1])) last++; // Python: an indented last line
  return whole(lines.slice(first, last + 1).join("\n"), [...lines.slice(0, first), ...lines.slice(last + 1)].join(" "));
}

// --- layout shared by web and React Native (UI-29) -----------------------------------------------------------------
export const STACK_SLOTS = 4; // an empty stack still shows room for items
/** Boxes in one line, or chips that wrap when the values are too long for that. */
export const wraps = (items: string[]) => Math.max(...items.map((x) => x.length), 1) * items.length > 36 || items.some((x) => x.length > 5);
/** Which places of a row are lit: the window, else the marked ones. */
export const litIn = (v: Extract<StepView, { kind: "row" }>, i: number) => (v.on ? i >= v.on[0] && i <= v.on[1] : v.marks.some(([, at]) => at === i));
export const marksAt = (v: Extract<StepView, { kind: "row" }>, i: number) => v.marks.filter(([, at]) => at === i).map(([n]) => n).join(" ");
/** A picture that shows marks or a window in some step keeps their space in every step, so nothing jumps. */
export const keeps = (c: Track, view: number) => { const all = c.frames.flatMap((f) => { const v = f.views[view]; return v?.kind === "row" ? [v] : []; }); return { marks: all.some((v) => v.marks.length > 0), window: all.some((v) => v.on) }; };
/** What a screen reader hears when a step is shown. */
export const stepText = (c: Track, n: number) => { const f = c.frames[n]; return [`Step ${n + 1} of ${c.frames.length}.`, f.say, ...f.tiles.map((t, i) => `${c.tiles[i]}: ${t}.`)].join(" "); };

// --- pictures drawn with lines (AC.05): one layout for web (SVG) and React Native (Skia) ----------------------------------
export type Shape =
  | { s: "path"; d: string; on?: boolean } | { s: "box"; x: number; y: number; w: number; h: number; is?: StepLook } | { s: "dot"; x: number; y: number; r: number; is?: StepLook }
  | { s: "text"; x: number; y: number; t: string; size: number; is?: StepLook; small?: boolean }; // x, y: its middle; small: written outside a box or circle
export const DRAW_W = 360;
const n1 = (x: number) => Math.round(x * 10) / 10;
/** A line from a to b, bent sideways by `bend`, with an arrow tip unless it is `plain`. */
function arrow(ax: number, ay: number, bx: number, by: number, bend: number, on: boolean, plain = false): Shape {
  const d = Math.hypot(bx - ax, by - ay) || 1, cx = (ax + bx) / 2 + ((by - ay) / d) * bend, cy = (ay + by) / 2 - ((bx - ax) / d) * bend, t = Math.atan2(by - cy, bx - cx), tip = (a: number) => `${n1(bx - 7 * Math.cos(t + a))} ${n1(by - 7 * Math.sin(t + a))}`;
  return { s: "path", d: `M${n1(ax)} ${n1(ay)}Q${n1(cx)} ${n1(cy)} ${n1(bx)} ${n1(by)}${plain ? "" : `M${tip(0.5)}L${n1(bx)} ${n1(by)}L${tip(-0.5)}`}`, ...(on && { on }) };
}
const fits = (t: string, w: number, most: number) => n1(Math.min(most, (w - 4) / Math.max(t.length * 0.62, 1)));
/** The shapes of a list, tree or graph, in a space DRAW_W wide. */
export function drawing(v: Extract<StepView, { kind: "list" | "tree" | "graph" }>): { h: number; shapes: Shape[] } {
  if (v.kind === "list") {
    const n = v.items.length, per = n > 8 ? Math.ceil(n / 2) : n, gap = per > 6 ? 16 : 28, w = Math.min(52, (DRAW_W - gap * (per - 1)) / per), h = 44, top = n > 2 ? 32 : 4, high = top + h + 48;
    const X = (i: number) => (i % per) * (w + gap), Y = (i: number) => top + Math.floor(i / per) * high, out: Shape[] = [];
    v.next.forEach((j, i) => {
      if (j < 0) return;
      const same = Math.floor(i / per) === Math.floor(j / per), y = Y(i) + h / 2;
      if (i === j) out.push({ s: "path", d: `M${n1(X(i) + w * 0.3)} ${Y(i)}C${n1(X(i))} ${Y(i) - 26} ${n1(X(i) + w)} ${Y(i) - 26} ${n1(X(i) + w * 0.7)} ${Y(i)}` });
      else if (same && j === i + 1) out.push(arrow(X(i) + w + 3, v.next[j] === i ? y - 6 : y, X(j) - 3, v.next[j] === i ? y - 6 : y, 0, false));
      else if (same && j === i - 1) out.push(arrow(X(i) - 3, v.next[j] === i ? y + 6 : y, X(j) + w + 3, v.next[j] === i ? y + 6 : y, 0, false));
      else if (same) out.push(arrow(X(i) + w / 2, Y(i) - 2, X(j) + w / 2, Y(j) - 2, (j > i ? 1 : -1) * 2 * Math.min(26, 12 + 4 * Math.abs(i - j)), false));
      else out.push(j > i ? arrow(X(i) + w / 2, Y(i) + h + 2, X(j) + w / 2, Y(j) - 2, 0, false) : arrow(X(i) + w / 2, Y(i) - 2, X(j) + w / 2, Y(j) + h + 2, 0, false));
    });
    v.items.forEach((t, i) => {
      const is = v.at === i ? { is: "at" as const } : {}, names = v.marks.filter(([, k]) => k === i).map(([m]) => m), lines = names.length > 3 ? [...names.slice(0, 2), names.slice(2).join(" ")] : names;
      out.push({ s: "box", x: n1(X(i)), y: Y(i), w: n1(w), h, ...is }, { s: "text", x: n1(X(i) + w / 2), y: Y(i) + h / 2, t, size: fits(t, w, 19), ...is }, ...lines.map((m, k): Shape => ({ s: "text", x: n1(X(i) + w / 2), y: Y(i) + h + 10 + k * 14, t: m, size: fits(m, w + gap, 12), small: true })));
    });
    return { h: Math.ceil(n / per) * high, shapes: out };
  }
  if (v.kind === "tree") {
    const at: { x: number; d: number }[] = [], pair = v.nodes.every((x) => x.kids.length === 2), kid = new Set(v.nodes.flatMap((x) => x.kids)); let k = 0, deep = 0;
    const walk = (i: number, d: number): void => { // [left, right] keeps its sides; any number of calls sits under the middle of its parent
      const kids = v.nodes[i].kids.filter((x) => x >= 0); deep = Math.max(deep, d);
      if (pair) { const [l, r] = v.nodes[i].kids; if (l >= 0) walk(l, d + 1); at[i] = { x: k++, d }; if (r >= 0) walk(r, d + 1); return; }
      kids.forEach((x) => walk(x, d + 1)); at[i] = { x: kids.length ? (at[kids[0]].x + at[kids[kids.length - 1]].x) / 2 : k++, d };
    };
    v.nodes.forEach((_, i) => { if (!kid.has(i)) walk(i, 0); });
    const gap = Math.min(52, 346 / Math.max(k, 1)), r = Math.min(20, Math.max(11, gap * 0.8)), step = r * 2 + 28, X = (i: number) => n1(DRAW_W / 2 + (at[i].x - (k - 1) / 2) * gap), Y = (i: number) => n1(r + 4 + at[i].d * step), shown = v.nodes.map((x) => x.is !== "hide"), out: Shape[] = [];
    v.nodes.forEach((x, i) => x.kids.forEach((j) => { if (j >= 0 && shown[i] && shown[j]) out.push(arrow(X(i), Y(i), X(j), Y(j), 0, false, true)); }));
    v.nodes.forEach((x, i) => { if (!shown[i]) return; const is = x.is ? { is: x.is } : {}; out.push({ s: "dot", x: X(i), y: Y(i), r: n1(r), ...is }, { s: "text", x: X(i), y: Y(i), t: x.t, size: fits(x.t, r * 2, 17), ...is }); if (x.v) out.push({ s: "text", x: X(i), y: n1(Y(i) + r + 11), t: `= ${x.v}`, size: fits(`= ${x.v}`, gap + 22, 12), small: true }); });
    return { h: Math.ceil(r * 2 + 24 + deep * step), shapes: out };
  }
  const layers = [...new Set(v.nodes.map((x) => x.layer))].sort((a, b) => a - b), rows = layers.map((l) => v.nodes.flatMap((x, i) => (x.layer === l ? [i] : []))), h = Math.max(110, Math.max(...rows.map((x) => x.length)) * 68), P: [number, number][] = [];
  rows.forEach((ns, i) => ns.forEach((k, j) => { P[k] = [layers.length === 1 ? DRAW_W / 2 : 28 + (i * 304) / (layers.length - 1), (j + 0.5) * (h / ns.length)]; }));
  const has = new Set(v.edges.map(([a, b]) => `${a} ${b}`)), out: Shape[] = [], over: Shape[] = [];
  v.edges.forEach(([a, b, w], e) => {
    const both = has.has(`${b} ${a}`), on = v.on === e; if (a === b || (both && a > b && !on)) return; // two ways: one line without tips, unless this way is being followed
    const [x, y] = P[a], [z, q] = P[b], d = Math.hypot(z - x, q - y) || 1, ux = (z - x) / d, uy = (q - y) / d;
    const hit = P.some(([p, r], i) => { if (i === a || i === b) return false; const t = (p - x) * ux + (r - y) * uy; return t > 0 && t < d && Math.abs((p - x) * uy - (r - y) * ux) < 24; }), bend = hit ? 60 : 0;
    (on ? over : out).push(arrow(x + ux * 23, y + uy * 23, z - ux * 24, q - uy * 24, bend, on, both && !on));
    if (w) over.push({ s: "text", x: n1((x + z) / 2 + uy * (bend / 2 + 10)), y: n1((y + q) / 2 - ux * (bend / 2 + 10)), t: w, size: 12, small: true });
  });
  v.nodes.forEach((x, i) => { const is = x.is ? { is: x.is } : {}, at = { x: n1(P[i][0]), y: n1(P[i][1]) }; over.push({ s: "dot", ...at, r: 20, ...is }, { s: "text", ...at, t: x.t, size: fits(x.t, 40, 17), ...is }); });
  return { h, shapes: [...out, ...over] };
}
