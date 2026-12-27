// AC.04: a step card, a coding problem walked through one step at a time. The tutor service runs the code and records the
// frames (apps/tutor-service/src/ai/steps.ts); web and React Native only show them. Platform-free data and its limits.

export type StepView =
  | { kind: "row"; label?: string; items: string[]; stack?: boolean; on?: [number, number]; marks: [string, number][] } // on: the first and last place of the window
  | { kind: "grid"; label?: string; rows: string[][]; at?: [number, number]; from: [number, number][] } // from: the squares the active one was made from
  | { kind: "map"; label?: string; pairs: [string, string][]; at?: string };
export type StepFrame = { say: string; tiles: string[]; views: StepView[] };
export type LineFrame = StepFrame & { line: number; turn: number }; // line: of the code, from 1 (0: none runs); turn: of the main loop, from 1
/** Every line that ran, one step each (the "line by line" view). */
export type LineView = { code: string[]; tiles: string[]; frames: LineFrame[] };
/** frames: the short version (may be empty when only the lines could be shown); first: the view to open with. */
export type StepCard = { title: string; note?: string; tiles: string[]; frames: StepFrame[]; lines?: LineView; first?: "lines" };
/** What both views have in common: values worth watching, and steps. */
export type Track = { tiles: string[]; frames: StepFrame[] };

export const STEP_LIMITS = { frames: 42, items: 12, rows: 8, cols: 6, tiles: 2, views: 2, cell: 14, say: 220, lines: 60, lineTiles: 6, lineViews: 3, code: 60, codeLine: 160 } as const;
const L = STEP_LIMITS;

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
  return undefined;
}

/** A step card a renderer can trust, or undefined when there is nothing to step through. */
export function cleanSteps(raw: unknown): StepCard | undefined {
  const o = obj(raw), title = str(o.title, 70), tiles = arr(o.tiles, L.tiles).map((t) => str(t, 20)), note = str(o.note, 160);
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
  return code.length && frames.length >= 2 ? { code, tiles, frames } : undefined;
}
/** The turns of the main loop, each with its first step: the "Loop 2" buttons. */
export const turnsOf = (l: LineView) => [...new Set(l.frames.map((f) => f.turn))].filter(Boolean).map((turn) => ({ turn, at: l.frames.findIndex((f) => f.turn === turn) }));

/** The card as plain text: for a copy and for a follow-up question. */
export const stepsText = (c: StepCard) => [c.title, ...(c.frames.length ? c.frames : c.lines?.frames ?? []).map((f, i) => `${i + 1}. ${f.say}`)].join("\n");

/** What a picture shows, in words, for a screen reader. */
export function viewText(v: StepView): string {
  const name = v.label ? `${v.label}: ` : "";
  if (v.kind === "map") return `${name}${v.pairs.map(([k, x]) => (x ? `${k} is ${x}` : k)).join(", ") || "empty"}`;
  if (v.kind === "grid") return `${name}${v.rows.map((r, i) => `row ${i + 1}: ${r.map((x) => x || "empty").join(", ")}`).join("; ")}${v.at ? `. Now at row ${v.at[0] + 1}, column ${v.at[1] + 1}` : ""}`;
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
