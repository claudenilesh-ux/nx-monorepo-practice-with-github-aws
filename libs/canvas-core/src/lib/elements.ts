// Whiteboard elements: plain shape data, hit testing, conversion of a lesson page into shapes, and a renderer with a
// hand-drawn ("sloppiness") option. The renderer draws on a Surface: any object with the few canvas-2D calls below.
// A browser <canvas> context is one as it is; on React Native wrap a Skia canvas in the same calls. No DOM here.
import { BOLD_W, FACE_EM, FRAME_FILLS, HEAVY_EM, ITALIC_W, MONO_EM, SERIF_EM, advance } from "./board";
import type { Icon, Shot } from "./shapes";
import { drawAnim, type Anim } from "./anim";
import { drawStage } from "./stage-scene";
import { pose, type Move } from "./compose";
import { componentOf, NODE_LOOK, type NodeLook } from "./catalog";
import { CATALOG_ICONS } from "./catalog-icons";
import { finished, paintFinished } from "./finish";

export type Kind = "rect" | "diamond" | "ellipse" | "arrow" | "line" | "draw" | "text" | "table" | "note" | "path" | "anim" | "node";
export type Font = "hand" | "sans" | "code" | "codebold" | "serif" | "rounded" | "marker" | "display" | "italic"; // codebold, italic (serif italic): lesson text only, not in the picker
// every font family a shape can use, in picker order, with its name for people
export const FONTS: [Font, string][] = [["hand", "Hand-drawn"], ["sans", "Normal"], ["code", "Code"], ["serif", "Serif"], ["rounded", "Rounded"], ["marker", "Marker"], ["display", "Display"]];
// bold: true (700) or a weight 100-900 (the mobile Weight picker)
export const fontWeight = (f: Font = "hand", bold?: boolean | number) => (typeof bold === "number" ? bold : bold || f === "sans" || f === "codebold" ? 700 : 400);
export type Pt = [number, number];
export type Style = {
  stroke: string; fill: string; width: number; dash: "solid" | "dashed" | "dotted";
  rough: 0 | 1 | 2; round: boolean; opacity: number; // rough: 0 architect, 1 artist, 2 cartoonist; opacity 0-100
};
// x, y, w, h: bounding box in world units. points: relative to x, y (arrow, line, draw).
// path: a lesson picture piece, its d drawn at (tx, ty) scaled by s. group: pieces that move together.
export type El = Style & {
  id: string; type: Kind; x: number; y: number; w: number; h: number; seed: number;
  points?: Pt[]; text?: string; size?: number; font?: Font; bold?: boolean | number; center?: boolean; cells?: string[][];
  d?: string; tx?: number; ty?: number; s?: number; group?: string;
  start?: string; end?: string; // arrow and line: the shapes their ends are tied to, so they follow when those move
  flow?: boolean; // arrow: data dots travel along it
  anim?: Anim; // anim: a looping diagram the animation engine draws in the box
  move?: Move; // path: a picture part that acts (drains, spins, flows), posed by the seconds since it appeared
  enter?: Enter; // how it comes in (scene pages: Spotlight, Code Reel); none: the plain fade
  component?: string; // node: its catalog component id (catalog.ts)
};

// arrows and lines let go of ends that are gone (their ports go with them); `edited` (format 2) keeps only keys the
// element still has. Shared by the compiler and the session (C3.0 NB3). Returns `e` itself when nothing is cut
export function detachEnds<T extends El & { startPort?: unknown; endPort?: unknown; edited?: readonly string[] }>(e: T, gone: (id: string) => boolean): T {
  const cut = (["start", "end"] as const).filter((k) => e[k] !== undefined && gone(e[k] as string));
  if (!cut.length) return e;
  const c: T = { ...e };
  for (const k of cut) { delete c[k]; delete c[k === "start" ? "startPort" : "endPort"]; }
  const edited = c.edited?.filter((k) => (c as Record<string, unknown>)[k] !== undefined);
  if (edited && edited.length !== c.edited?.length) { if (edited.length) c.edited = edited; else delete c.edited; }
  return c;
}

// ---- entrances (motion design on scene pages) ----
// rise: up from below; pop: scales up with a spring that overshoots a little; blur: comes into focus; count: the
// number rolls up from 0; type: written letter by letter behind a caret. Seconds each takes at most; every one ends
// exactly at rest (p = 1), so a still picture is the same
export type Enter = "rise" | "pop" | "blur" | "count" | "type";
export const ENTER: Record<Enter, number> = { rise: 0.6, pop: 0.7, blur: 0.7, count: 1.4, type: 1.5 };
// typing goes at about 28 letters a second
export const enterSeconds = (e: El) => (e.enter === "type" ? Math.min(ENTER.type, Math.max(0.3, (e.text?.length ?? 0) * 0.035)) : e.enter ? ENTER[e.enter] : 0);
// the wait before the next shape: a typed line finishes before the next one starts (lines type one after another)
export const after = (e: El, stagger: number) => (e.enter === "type" ? enterSeconds(e) : stagger);
export const typed = (text: string, p: number) => (p >= 1 ? text : text.slice(0, Math.floor(text.length * Math.max(0, p))) + "▍");
export const easeOut = (p: number) => 1 - (1 - p) ** 3;
// 0 -> 1 with one overshoot (about 1.15 near p = 0.3), settling to exactly 1
export const spring = (p: number) => (p >= 1 ? 1 : 1 - Math.exp(-6 * p) * Math.cos(10 * p) * (1 - p));
// the text with its number at share p of the way up from 0, in the same format ("384,400 km" -> "192,200 km")
export function countText(text: string, p: number): string {
  const m = text.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)([\s\S]*)$/);
  if (!m || p >= 1) return text;
  const [, pre, num, post] = m, dec = num.split(".")[1]?.length ?? 0, v = Number(num.replace(/,/g, "")) * easeOut(Math.max(0, p));
  const shown = v.toFixed(dec), [int, frac] = shown.split(".");
  return pre + (num.includes(",") ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : int) + (frac ? `.${frac}` : "") + post;
}
// a number worth rolling: 10 or more, or with decimals ("1/4" or "3 steps" just rise)
export const countable = (text: string) => { const m = text.match(/\d[\d,]*(?:\.\d+)?/); return !!m && (/\./.test(m[0]) || Number(m[0].replace(/,/g, "")) >= 10); };

export const STROKES = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00"];
export const FILLS = ["transparent", "#ffc9c9", "#b2f2bb", "#a5d8ff", "#ffec99"];
export const DEFAULT: Style = { stroke: STROKES[0], fill: FILLS[0], width: 2, dash: "solid", rough: 1, round: true, opacity: 100 };
export const NOTE = "#fff3a8"; // a sticky note with no fill of its own

let counter = 0;
export const newId = () => `e${Date.now().toString(36)}${(counter++).toString(36)}`;

// ---- geometry ----
export const isLine = (e: El) => e.type === "arrow" || e.type === "line" || e.type === "draw";
// recompute the box of a line-like element from its points, keeping the points relative to it
export function fitPoints(e: El): El {
  if (!e.points?.length) return e;
  const abs = e.points.map(([px, py]) => [e.x + px, e.y + py] as Pt), x = Math.min(...abs.map((p) => p[0])), y = Math.min(...abs.map((p) => p[1]));
  return { ...e, x, y, w: Math.max(...abs.map((p) => p[0])) - x, h: Math.max(...abs.map((p) => p[1])) - y, points: abs.map(([px, py]) => [px - x, py - y]) };
}
export const move = (e: El, dx: number, dy: number): El => ({ ...e, x: e.x + dx, y: e.y + dy, ...(e.type === "path" && { tx: e.tx! + dx, ty: e.ty! + dy }) });
// drag the tied ends of an arrow; a square bend next to a moved end moves along, so elbows stay square
export function shiftEnds(a: El, first: boolean, last: boolean, dx: number, dy: number): El {
  const p = a.points!.map((q) => [...q] as Pt), n = p.length;
  const shift = (i: number, nb: number) => {
    if (n > 2) { if (Math.abs(p[i][0] - p[nb][0]) < 0.5) p[nb][0] += dx; else if (Math.abs(p[i][1] - p[nb][1]) < 0.5) p[nb][1] += dy; }
    p[i][0] += dx; p[i][1] += dy;
  };
  if (first) shift(0, 1);
  if (last) shift(n - 1, n - 2);
  return fitPoints({ ...a, points: p });
}
// the shape an arrow end sits on or next to (not lines, not text)
export const tieAt = (els: El[], p: Pt, skip?: string) => [...els].reverse().find((e) => e.id !== skip && !isLine(e) && e.type !== "text" && e.type !== "path" && hit(e, p, 14));
// stretch into a new box (pictures keep their shape: they scale evenly)
export function resize(e: El, x: number, y: number, w: number, h: number): El {
  if (e.type === "node") return e; // a node keeps the V1 size
  const kx = e.w ? w / e.w : 1, ky = e.h ? h / e.h : 1;
  if (e.type === "path") { const k = Math.min(Math.abs(kx), Math.abs(ky)) || 1; return { ...e, x, y, w: e.w * k, h: e.h * k, s: e.s! * k, tx: x + (e.tx! - e.x) * k, ty: y + (e.ty! - e.y) * k }; }
  if (e.type === "text") { const k = Math.abs(ky) || 1; return { ...e, x, y, w: e.w * k, h: e.h * k, size: (e.size ?? 28) * k }; }
  if (e.points) return { ...e, x, y, w, h, points: e.points.map(([px, py]) => [px * kx, py * ky]) };
  return { ...e, x, y, w, h };
}
const segDist = ([ax, ay]: Pt, [bx, by]: Pt, [px, py]: Pt) => {
  const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l)) : 0;
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
};
// is the world point on the element? lines need a near miss; everything else is its box
export function hit(e: El, p: Pt, tol = 6): boolean {
  if (e.points && isLine(e)) { const abs = e.points.map(([px, py]) => [e.x + px, e.y + py] as Pt); return abs.slice(1).some((q, i) => segDist(abs[i], q, p) <= tol + (e.type === "draw" ? inkSize(e.width) / 2 : e.width)); }
  const x1 = Math.min(e.x, e.x + e.w), x2 = Math.max(e.x, e.x + e.w), y1 = Math.min(e.y, e.y + e.h), y2 = Math.max(e.y, e.y + e.h);
  return p[0] >= x1 - tol && p[0] <= x2 + tol && p[1] >= y1 - tol && p[1] <= y2 + tol;
}
// topmost element under the point (later elements are drawn on top)
// a designed page's own background (its pattern, side and panels) is paper, not a thing to grab
export const isGround = (e: El) => e.type === "path" && e.w * e.h > 40_000 && /^(page\d+$|scene:)/.test((e as { of?: [string, string] }).of?.[1] ?? "");
export const pick = (els: El[], p: Pt, tol?: number) => [...els].reverse().find((e) => !isGround(e) && hit(e, p, tol));

// ---- path points (lesson shapes are SVG path strings) ----
// endpoints of every command, per subpath (curve controls skipped; arcs add their extremes). round: points along each
// curve instead, for the true outline
export function pathRuns(d: string, round = false): Pt[][] {
  const runs: Pt[][] = [], tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let i = 0, cmd = "M", x = 0, y = 0, run: Pt[] = [];
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === "Z") { if (run.length) run.push(run[0]); continue; }
    if (C === "M") { if (run.length > 1) runs.push(run); const nx = num(), ny = num(); x = rel ? x + nx : nx; y = rel ? y + ny : ny; run = [[x, y]]; cmd = rel ? "l" : "L"; continue; }
    if (C === "H") { const n = num(); x = rel ? x + n : n; } else if (C === "V") { const n = num(); y = rel ? y + n : n; }
    else if (C === "L") { const nx = num(), ny = num(); x = rel ? x + nx : nx; y = rel ? y + ny : ny; }
    else if (C === "Q" && round) { const [cx, cy, ex, ey] = [num(), num(), num(), num()].map((v, k) => (rel ? v + (k % 2 ? y : x) : v)); for (const t of [0.25, 0.5, 0.75]) run.push([(1 - t) ** 2 * x + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * y + 2 * t * (1 - t) * cy + t * t * ey]); x = ex; y = ey; }
    else if (C === "Q") { num(); num(); const nx = num(), ny = num(); x = rel ? x + nx : nx; y = rel ? y + ny : ny; }
    else if (C === "C" && round) { const [ax, ay, bx, by, ex, ey] = Array.from({ length: 6 }, num).map((v, k) => (rel ? v + (k % 2 ? y : x) : v)); for (const t of [0.25, 0.5, 0.75]) { const u = 1 - t, at = (p: number, a: number, b: number, q: number) => u ** 3 * p + 3 * u * u * t * a + 3 * u * t * t * b + t ** 3 * q; run.push([at(x, ax, bx, ex), at(y, ay, by, ey)]); } x = ex; y = ey; }
    else if (C === "C") { num(); num(); num(); num(); const nx = num(), ny = num(); x = rel ? x + nx : nx; y = rel ? y + ny : ny; }
    else if (C === "A" && round) { // a half circle bows out by its radius; a corner is cut straight (it only loses the corner itself)
      const rx = num(), ry = num(); num(); num(); const sweep = num(), a = num(), b = num(), nx = rel ? x + a : a, ny = rel ? y + b : b, dx = nx - x, dy = ny - y, side = sweep ? 1 : -1;
      if (Math.hypot(dx / rx, dy / ry) > 1.9) for (const t of [0.25, 0.5, 0.75]) { const out = Math.sin(Math.PI * t) * side, along = (1 - Math.cos(Math.PI * t)) / 2; run.push([x + dx * along + (dy / 2) * (rx / ry) * out, y + dy * along - (dx / 2) * (ry / rx) * out]); }
      x = nx; y = ny;
    }
    else if (C === "A") { num(); const ry = num(); num(); num(); num(); const nx = num(), ny = num(), mx = rel ? x + nx / 2 : (x + nx) / 2; run.push([mx, y - ry], [mx, y + ry]); x = rel ? x + nx : nx; y = rel ? y + ny : ny; }
    else { i++; continue; }
    run.push([x, y]);
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

// ---- lesson board -> elements ----
// cards become rectangles, number badges ellipses, arrows arrows, words text; pictures stay as grouped path pieces.
// idp: id prefix; with it ids are stable (prefix + position), so the same page converted again keeps its ids
// from: when given, gets the picture (Icon) each element came from, in the same order (the canvas document's owners)
export function fromShot(shot: Shot, idp?: string, from?: Icon[]): El[] {
  const crisp = shot.look === "build", base: Style = { ...DEFAULT, rough: crisp ? 0 : 1, round: true };
  const font: Font = crisp ? "sans" : "hand", textEm = crisp ? 0.56 : 0.53, out: El[] = [];
  const icons: Icon[] = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])];
  icons.forEach((icon, n) => {
    const put = ([px, py]: Pt): Pt => [icon.x + px * icon.s, icon.y + py * icon.s];
    const shapes = icon.parts.filter((p) => p.text === undefined), group = icon.tie ?? (shapes.length > 1 ? `g${n}` : undefined), tied = icon.tie !== undefined && { group: icon.tie };
    for (const p of icon.parts) {
      const seed = out.length + 1, stroke = p.color ?? STROKES[0], id = idp ? `${idp}${out.length}` : newId();
      if (p.anim) {
        const pts = pathRuns(p.d).flat().map(put), x = Math.min(...pts.map((q) => q[0])), y = Math.min(...pts.map((q) => q[1]));
        out.push({ ...base, id, seed, type: "anim", anim: p.anim, ...tied, x, y, w: Math.max(...pts.map((q) => q[0])) - x, h: Math.max(...pts.map((q) => q[1])) - y });
      } else if (p.text !== undefined) {
        const em = p.face ? FACE_EM[p.face] : p.mono ? MONO_EM : p.serif ? SERIF_EM : p.heavy ? HEAVY_EM : textEm;
        const [[a, b]] = pathRuns(p.d).map((r) => r.map(put)), size = (p.size ?? 28) * icon.s, w = Math.max(b[0] - a[0], (p.face || p.mono ? 0 : p.serif ? advance(p.text, ITALIC_W) : p.heavy ? advance(p.text, BOLD_W) : 0) * size || p.text.length * size * em); // bold sans and serif italic by their measured letters
        out.push({ ...base, id, seed, type: "text", text: p.text, size, font: p.face ?? (p.mono ? (p.bold ? "codebold" : "code") : p.serif ? "italic" : p.heavy ? "sans" : font), ...(p.face && p.bold && { bold: true }), stroke, center: !p.left, x: p.left ? a[0] : (a[0] + b[0]) / 2 - w / 2, y: a[1] - size * 0.8, w, h: size * 1.15, ...tied });
      } else if (p.flow) { // body of the arrow is the first subpath; the head is redrawn by the renderer
        out.push(fitPoints({ ...base, id, seed, type: "arrow", stroke, x: 0, y: 0, w: 0, h: 0, points: pathRuns(p.d)[0].map(put), flow: crisp, ...p.pen }));
      } else {
        const pts = pathRuns(p.d).flat().map(put), x = Math.min(...pts.map((q) => q[0])), y = Math.min(...pts.map((q) => q[1]));
        const w = Math.max(...pts.map((q) => q[0])) - x, h = Math.max(...pts.map((q) => q[1])) - y;
        if (shapes.length === 1 && p.fill && !p.raw) out.push({ ...base, id, seed, type: w < 40 && h < 40 ? "ellipse" : "rect", stroke, fill: p.fill, x, y, w, h, width: 1.5, ...tied, ...p.pen });
        else out.push({ ...base, id, seed, type: "path", stroke, fill: p.fill ?? "transparent", d: p.d, tx: icon.x, ty: icon.y, s: icon.s, x, y, w, h, ...(group && { group }), width: 2, ...p.pen, ...(p.move && { move: p.move }) });
      }
      from?.push(icon); // every part above made exactly one element
    }
  });
  // a card carries what is drawn on it (words, cells, pictures), so they move together; lane panels hold cards but stay apart
  const holders = out.filter((e) => e.type === "rect" && !FRAME_FILLS.includes(e.fill)), area = (e: El) => e.w * e.h;
  const within = (a: El, b: El) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;
  const owner = new Map<El, El>();
  for (const e of out) { const h = e.type === "arrow" ? undefined : holders.filter((c) => c !== e && area(c) > area(e) && within(e, c)).sort((a, b) => area(a) - area(b))[0]; if (h) owner.set(e, h); }
  const top = (e: El) => { let x = e; while (owner.has(x)) x = owner.get(x)!; return x; };
  const regroup = new Map<string, string>();
  for (const e of out) { const t = top(e); if (t === e) continue; const g = (t.group ??= `c${t.id}`); if (e.group) regroup.set(e.group, g); else e.group = g; }
  for (const e of out) if (e.group && regroup.has(e.group)) e.group = regroup.get(e.group);
  // tie each arrow's ends to the card it starts and ends at
  const cards = holders.filter((c) => !owner.has(c));
  for (const a of out) if (a.type === "arrow") { const abs = a.points!.map(([px, py]) => [a.x + px, a.y + py] as Pt); a.start = tieAt(cards, abs[0])?.id; a.end = tieAt(cards, abs[abs.length - 1])?.id; }
  // scene pages (Spotlight, Code Reel) come in like motion design: cards pop, big numbers roll up, italic words come
  // into focus, code and terminal lines type out, everything else rises. Other styles keep the calm whiteboard fade
  if (shot.glow || shot.keys) for (const e of out) {
    const enter: Enter | undefined = e.type === "rect" || e.type === "ellipse" ? "pop"
      : e.type === "text" ? (e.font === "italic" ? "blur" : (e.font === "code" || e.font === "codebold") && !e.center ? "type" : (e.size ?? 0) >= 44 && countable(e.text ?? "") ? "count" : "rise")
      : e.type === "path" ? "rise" : undefined;
    if (enter) e.enter = enter;
  }
  return out;
}

// ---- drawing ----
// the canvas-2D calls the renderer uses (a browser CanvasRenderingContext2D satisfies it as it is)
export type Surface = {
  save(): void; restore(): void; translate(x: number, y: number): void; scale(x: number, y: number): void; rotate(radians: number): void; clip(path?: unknown): void;
  beginPath(): void; closePath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void; arc(x: number, y: number, r: number, a0: number, a1: number): void;
  stroke(path?: unknown): void; fill(path?: unknown): void; setLineDash(d: number[]): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void; measureText(text: string): { width: number };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(at: number, color: string): void };
  still?(key: object, draw: () => void): void; // phone only: records what draw paints once for this key and replays it, since each call to Skia is slow
  globalAlpha: number; filter?: string; lineWidth: number; font: string; strokeStyle: unknown; fillStyle: unknown; lineCap: unknown; lineJoin: unknown;
  textAlign: unknown; textBaseline: unknown; shadowColor: unknown; shadowBlur: number; shadowOffsetY: number;
};
// fonts: CSS font family per Font. path: turns an SVG path string into what Surface.fill/stroke take (web: new Path2D(d)).
// node: the host theme's colours for architecture nodes (light theme without it)
export type Pen = { fonts: Record<Font, string>; path: (d: string) => unknown; node?: NodeLook };
// seeded random, so a sloppy shape keeps the same wobble every frame
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const sample = (a: Pt, b: Pt, step: number): Pt[] => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
// outline points of a closed shape, edges cut into short pieces so sloppiness can bend them
function outline(e: El): { pts: Pt[]; smooth: boolean } {
  const { x, y, w, h } = e, cx = x + w / 2, cy = y + h / 2;
  if (e.type === "ellipse") return { smooth: true, pts: Array.from({ length: 36 }, (_, i) => [cx + (w / 2) * Math.cos((i * Math.PI) / 18), cy + (h / 2) * Math.sin((i * Math.PI) / 18)]) };
  const corners: Pt[] = e.type === "diamond" ? [[cx, y], [x + w, cy], [cx, y + h], [x, cy]] : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const r = e.round && e.type !== "table" ? Math.min(Math.abs(w), Math.abs(h)) * (e.type === "diamond" ? 0.12 : 0.18) : 0, pts: Pt[] = [];
  corners.forEach((c, i) => {
    const prev = corners[(i + 3) % 4], next = corners[(i + 1) % 4], k = (p: Pt) => Math.min(1, r / (Math.hypot(p[0] - c[0], p[1] - c[1]) || 1));
    const a: Pt = [c[0] + (prev[0] - c[0]) * k(prev), c[1] + (prev[1] - c[1]) * k(prev)], b: Pt = [c[0] + (next[0] - c[0]) * k(next), c[1] + (next[1] - c[1]) * k(next)];
    if (r) for (let t = 0; t <= 1; t += 0.25) pts.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]);
    else pts.push(c);
    const end = corners[(i + 1) % 4], nk = k(c), start: Pt = r ? b : c, stop: Pt = r ? [end[0] + (c[0] - end[0]) * nk, end[1] + (c[1] - end[1]) * nk] : end;
    pts.push(...sample(start, stop, 40).slice(1));
  });
  return { pts, smooth: false };
}
// stroke a run of points; sloppiness jitters them (twice over for "cartoonist")
function trace(ctx: Surface, pts: Pt[], closed: boolean, smooth: boolean, e: El) {
  const amp = e.rough === 0 ? 0 : e.rough === 1 ? 1.3 : 3, next = rnd(e.seed * 7919 + 1);
  for (let pass = 0; pass < (e.rough === 2 ? 2 : 1); pass++) {
    const p = pts.map(([px, py]) => [px + next() * amp * 2, py + next() * amp * 2] as Pt);
    if (closed) p.push([p[0][0] + next() * amp, p[0][1] + next() * amp]);
    ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
    if (smooth && p.length > 2) { for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); ctx.lineTo(...p[p.length - 1]); }
    else for (const q of p.slice(1)) ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
}
// pen ink: a filled outline that is thinner where the pen moved fast and tapers at both ends, with round caps
export const inkSize = (width: number) => width * 4.5;
function ink(ctx: Surface, pts: Pt[], size: number, color: string) {
  const p = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.8);
  ctx.setLineDash([]); ctx.fillStyle = color;
  if (p.length < 2) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], size / 2, 0, Math.PI * 2); ctx.fill(); return; }
  const n = p.length, raw = p.map((q, i) => { const d = i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0; return Math.min(1.1, Math.max(0.55, 1.1 - d / (size * 4))); });
  const w = raw.map((_, i) => { const a = raw.slice(Math.max(0, i - 3), i + 4); return a.reduce((s, x) => s + x, 0) / a.length; }) // smooth the speed
    .map((k, i) => (size / 2) * k * (0.45 + 0.55 * Math.min(1, i / 5, (n - 1 - i) / 5))); // taper the ends
  const side = (sgn: number) => p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] - ((b[1] - a[1]) / len) * w[i] * sgn, q[1] + ((b[0] - a[0]) / len) * w[i] * sgn] as Pt;
  });
  const outline = [...side(1), ...side(-1).reverse()];
  ctx.beginPath(); ctx.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length - 1; i++) ctx.quadraticCurveTo(outline[i][0], outline[i][1], (outline[i][0] + outline[i + 1][0]) / 2, (outline[i][1] + outline[i + 1][1]) / 2);
  ctx.closePath(); ctx.fill();
  for (const i of [0, n - 1]) { ctx.beginPath(); ctx.arc(p[i][0], p[i][1], w[i], 0, Math.PI * 2); ctx.fill(); } // round caps
}

const wrapText = (ctx: Surface, text: string, width: number) => text.split("\n").flatMap((para) => {
  const rows: string[] = [];
  for (const word of para.split(" ")) if (rows.length && ctx.measureText(`${rows[rows.length - 1]} ${word}`).width <= width) rows[rows.length - 1] += ` ${word}`; else rows.push(word);
  return rows.length ? rows : [""];
});

// cut a run of points to the first share t (0-1) of its length, so an arrow can grow
function part(pts: Pt[], t: number): Pt[] {
  if (t >= 1) return pts;
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  let left = lens.reduce((a, b) => a + b, 0) * t;
  const out: Pt[] = [pts[0]];
  for (let i = 0; i < lens.length; i++) {
    if (left >= lens[i]) { out.push(pts[i + 1]); left -= lens[i]; continue; }
    const k = lens[i] ? left / lens[i] : 0; out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]); break;
  }
  return out;
}

// t: how far the element has appeared (0-1): lines grow, everything else fades in and settles
// sec: seconds since it appeared, for animated elements (0 draws their first frame)
// with e.enter, t is the plain share of the entrance (0-1) and the entrance shapes it; alpha multiplies what the
// canvas already has, so a whole page can fade (scene transitions)
export function drawEl(ctx: Surface, e: El, pen: Pen, t = 1, sec = 0) {
  const fonts = pen.fonts;
  if (e.type === "anim" && e.anim?.kind === "stage") { ctx.save(); ctx.globalAlpha *= (e.opacity / 100) * t; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.w, e.y); ctx.lineTo(e.x + e.w, e.y + e.h); ctx.lineTo(e.x, e.y + e.h); ctx.closePath(); ctx.clip(); drawStage(ctx, pen, e.anim, e, sec); ctx.restore(); return; }
  if (e.type === "anim") { if (e.anim) drawAnim(ctx, e.anim, e, sec, fonts, ctx.globalAlpha * (e.opacity / 100) * t); return; }
  ctx.save();
  if (e.enter && t < 1) {
    const p = Math.max(0, t), k = easeOut(p);
    ctx.globalAlpha *= (e.opacity / 100) * (e.enter === "type" ? 1 : e.enter === "pop" || e.enter === "count" ? Math.min(1, p * 4) : k);
    if (e.enter === "rise") ctx.translate(0, (1 - k) * 28);
    if (e.enter === "blur") { ctx.translate(0, (1 - k) * 8); if (ctx.filter !== undefined) ctx.filter = `blur(${((1 - k) * 10).toFixed(2)}px)`; }
    if (e.enter === "pop") { const s = 0.85 + 0.15 * spring(p), cx = e.x + e.w / 2, cy = e.y + e.h / 2; ctx.translate(cx * (1 - s), cy * (1 - s)); ctx.scale(s, s); }
    if (e.enter === "count" && e.text) e = { ...e, text: countText(e.text, p) };
    if (e.enter === "type" && e.text) e = { ...e, text: typed(e.text, p) };
    t = 1;
  } else ctx.globalAlpha *= (e.opacity / 100) * (isLine(e) ? Math.min(1, t * 4) : t);
  if (!e.enter && !isLine(e) && t < 1) ctx.translate(0, (1 - t) ** 2 * 12); ctx.strokeStyle = e.stroke; ctx.lineWidth = e.width; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.setLineDash(e.dash === "dashed" ? [8 + e.width * 2, 6 + e.width * 2] : e.dash === "dotted" ? [1, 5 + e.width * 2] : []);
  const font = (size: number) => `${fontWeight(e.font, e.bold)} ${size}px ${fonts[e.font ?? "hand"] ?? fonts.hand}`;
  if (e.type === "path") {
    const p = pen.path(e.d!); ctx.translate(e.tx!, e.ty!); ctx.scale(e.s!, e.s!); ctx.lineWidth = e.width / e.s!;
    if (e.move) { const q = pose(e.move, sec); ctx.globalAlpha *= q.alpha; ctx.translate(q.ox + q.tx, q.oy + q.ty); if (q.rot) ctx.rotate(q.rot); ctx.scale(q.sx, q.sy); ctx.translate(-q.ox, -q.oy);
      if (q.cut) { const [cx, cy, cw, ch] = q.cut; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + cw, cy); ctx.lineTo(cx + cw, cy + ch); ctx.lineTo(cx, cy + ch); ctx.closePath(); ctx.clip(); } }
    const paint = () => { if (finished(e)) paintFinished(ctx, e, p); else { if (e.fill !== "transparent") { ctx.fillStyle = e.fill; ctx.fill(p); } ctx.stroke(p); } };
    if (ctx.still && e.move && ctx.globalAlpha === 1) ctx.still(e, paint); else paint(); // a moving part is the same paint in another place
  } else if (e.type === "node") drawNode(ctx, e, pen);
  else if (e.type === "text") {
    ctx.fillStyle = e.stroke; ctx.font = font(e.size ?? 28); ctx.textBaseline = "top"; ctx.textAlign = e.center ? "center" : "left";
    (e.text ?? "").split("\n").forEach((row, i) => ctx.fillText(row, e.center ? e.x + e.w / 2 : e.x, e.y + i * (e.size ?? 28) * 1.2, e.w > 0 ? e.w : undefined)); // maxWidth: a font wider than board.ts guessed squeezes instead of running off the page
  } else if (e.points && isLine(e)) {
    const abs = part(e.points.map(([px, py]) => [e.x + px, e.y + py] as Pt), t);
    if (e.type === "draw") ink(ctx, abs, inkSize(e.width), e.stroke);
    else {
      trace(ctx, abs, false, false, e);
      const [a, b] = abs.slice(-2);
      if (e.type === "arrow" && a && b && (a[0] !== b[0] || a[1] !== b[1])) { // head along the last piece
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = 12 + e.width * 2; ctx.setLineDash([]);
        for (const side of [0.45, -0.45]) trace(ctx, [b, [b[0] - len * Math.cos(ang + side), b[1] - len * Math.sin(ang + side)]], false, false, e);
      }
    }
  } else {
    const { pts, smooth } = outline(e), fill = e.type === "note" && e.fill === "transparent" ? NOTE : e.fill;
    if (fill !== "transparent") {
      ctx.save(); if (e.type === "note") { ctx.shadowColor = "rgba(0,0,0,0.12)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4; }
      ctx.fillStyle = fill; ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    if (e.type !== "note") trace(ctx, pts, true, smooth, e);
    if (e.type === "table" && e.cells) { // grid lines, then centred cell text
      const rows = e.cells.length, cols = e.cells[0]?.length ?? 1, size = Math.min(22, e.h / rows / 1.8);
      for (let r = 1; r < rows; r++) trace(ctx, [[e.x, e.y + (e.h * r) / rows], [e.x + e.w, e.y + (e.h * r) / rows]], false, false, e);
      for (let c = 1; c < cols; c++) trace(ctx, [[e.x + (e.w * c) / cols, e.y], [e.x + (e.w * c) / cols, e.y + e.h]], false, false, e);
      ctx.fillStyle = e.stroke; ctx.font = font(size); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      e.cells.forEach((row, r) => row.forEach((cell, c) => ctx.fillText(cell, e.x + (e.w * (c + 0.5)) / cols, e.y + (e.h * (r + 0.5)) / rows, e.w / cols - 8)));
    }
    if ((e.type === "note" || e.type === "rect" || e.type === "diamond" || e.type === "ellipse") && e.text) { // words inside a shape
      const size = e.size ?? 22; ctx.fillStyle = e.stroke; ctx.font = font(size); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const rows = wrapText(ctx, e.text, e.w - 24), top = e.y + e.h / 2 - ((rows.length - 1) * size * 1.2) / 2;
      rows.forEach((row, i) => ctx.fillText(row, e.x + e.w / 2, top + i * size * 1.2));
    }
  }
  ctx.restore();
}

// an architecture node as V1 draws it: a rounded box, the catalog icon in the accent colour above the label
function drawNode(ctx: Surface, e: El, pen: Pen) {
  const k = pen.node ?? NODE_LOOK, c = componentOf(e.component), { x, y, w, h } = e, r = 8, icon = c && CATALOG_ICONS[c.icon];
  ctx.setLineDash([]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath(); ctx.fillStyle = k.surface; ctx.fill(); ctx.strokeStyle = k.border; ctx.stroke();
  const top = y + (h - 48) / 2; // icon 24, gap 8, label line 16, centred as V1's flex column
  if (icon) { ctx.save(); ctx.translate(x + w / 2 - 12, top); ctx.strokeStyle = k.accent; ctx.lineWidth = 2; ctx.stroke(pen.path(icon)); ctx.restore(); }
  ctx.fillStyle = k.ink; ctx.font = `400 12px ${pen.fonts.sans}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(c?.label ?? e.component ?? "", x + w / 2, top + 40, w - 16);
}

// data dots travel along a flowing arrow; sec: seconds since the scene started
export function drawFlow(ctx: Surface, e: El, sec: number) {
  if (!e.flow || !e.points) return;
  const pts = e.points.map(([px, py]) => [e.x + px, e.y + py] as Pt), len = pts.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
  const trip = Math.max(1.4, len / 110);
  ctx.save(); ctx.fillStyle = "#2f9e44"; const base = ctx.globalAlpha;
  for (const lag of [0, 0.5]) {
    const t = (sec / trip + lag) % 1, at = part(pts, t).pop()!;
    ctx.globalAlpha = base * Math.min(1, t * 6, (1 - t) * 6); // fade in at the start, out before the tip
    ctx.beginPath(); ctx.arc(at[0], at[1], 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
