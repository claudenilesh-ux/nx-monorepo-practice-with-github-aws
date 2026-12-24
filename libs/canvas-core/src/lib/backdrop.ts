// What a mark is drawn over (R9): the page's paper and the filled shapes painted before it (a title band, a card, a
// panel), so a colour is checked against what a person sees behind it. The planner (through scopeSummary) and the edit
// engine both read this one answer. Pure.
import type { CanvasElement } from "./document";
import { contrast } from "./design";
import { NOTE, pathRuns, type Pt } from "./elements";

export const MIN_CONTRAST = 3;
const FILL = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const FILLED = new Set<string>(["rect", "note", "table", "ellipse", "diamond", "path"]);

function inside(runs: Pt[][], [x, y]: Pt): boolean {
  let hit = false;
  for (const r of runs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
  return hit;
}
function covers(e: CanvasElement, runs: Pt[][] | undefined, p: Pt): boolean {
  if (p[0] < e.x || p[0] > e.x + e.w || p[1] < e.y || p[1] > e.y + e.h) return false;
  const u = Math.abs(p[0] - e.x - e.w / 2) / (e.w / 2 || 1), v = Math.abs(p[1] - e.y - e.h / 2) / (e.h / 2 || 1);
  if (e.type === "ellipse") return u * u + v * v <= 1;
  if (e.type === "diamond") return u + v <= 1;
  return !runs || inside(runs, [(p[0] - (e.tx ?? 0)) / (e.s || 1), (p[1] - (e.ty ?? 0)) / (e.s || 1)]);
}
const mix = (under: string, over: string, a: number) => (a >= 1 ? over : `#${[1, 3, 5].map((i) => Math.round(parseInt(under.slice(i, i + 2), 16) * (1 - a) + parseInt(over.slice(i, i + 2), 16) * a).toString(16).padStart(2, "0")).join("")}`);

/** For the elements in drawing order: the colours behind one of them (usually one; more when it lies across an edge). */
export function backdrops(elements: readonly CanvasElement[]): (e: CanvasElement, paper: string) => string[] {
  const shapes = elements.flatMap((s, n) => {
    const m = FILLED.has(s.type) ? (s.type === "note" && s.fill === "transparent" ? NOTE : s.fill ?? "").match(FILL) : null;
    const a = m ? ((m[2] ? parseInt(m[2], 16) : 255) / 255) * ((s.opacity ?? 100) / 100) : 0;
    return m && a > 0 ? [{ s, n, a, fill: `#${m[1].toLowerCase()}`, runs: s.type === "path" && s.d ? pathRuns(s.d, true) : undefined }] : [];
  });
  const order = new Map(elements.map((e, n) => [e.id, n]));
  return (e, paper) => {
    if (!FILL.test(paper)) return [paper];
    const n = order.get(e.id) ?? elements.length;
    // a line where it runs, anything else along the middle of its box, a little in from its ends
    const at: Pt[] = e.points?.length ? e.points.map(([x, y]) => [e.x + x, e.y + y]) : [0.03, 0.25, 0.5, 0.75, 0.97].map((k) => [e.x + e.w * k, e.y + e.h / 2]);
    return [...new Set(at.map((p) => shapes.reduce((c, x) => (x.n < n && covers(x.s, x.runs, p) ? mix(c, x.fill, x.a) : c), paper.slice(0, 7).toLowerCase())))];
  };
}
/** Is this ink readable on every colour behind it? */
export const reads = (ink: string, behind: readonly string[]) => behind.every((c) => contrast(ink, c) >= MIN_CONTRAST);
