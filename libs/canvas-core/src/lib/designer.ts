// The board designer: every story gets a design composed for it, never a stored template. A design is plain data (a
// tree saying which card goes where, a palette worked out from one hue, how cards, words, lines and the page are drawn),
// so it can come from this file's own search, from an AI, or from a saved story, and it always draws the same.
//   propose - many designs at random from the story's own shape (its cards, groups and links)
//   look    - draw each one and measure what a person would see (review.ts, then reading size, balance, line length)
//   improve - keep the best, change them a little, look again; near-copies of recent boards lose
//   learn   - what passes, and what the person keeps or rejects, makes those choices likelier or rarer next time
// Pure code, no AI call. ponytail: a random search over a few hundred drawings, not an optimiser; enough for up to 9 cards
import { FACE_EM, STYLES, patternPath, picturesWell, startBoard, styleOf, type BoardPage, type Item, type PageShape } from "./board";
import { drawnPicture, spareAnim } from "./board";
import { pathRuns, type Font, type Pt } from "./elements"; // a cycle, safe: used only inside functions
import { contrast } from "./design";
import { reviewLesson, type Finding } from "./review";
import { at, type Icon, type Part } from "./shapes";

// ---- a design ----
export type Area = number | { flow: "row" | "col"; of: Area[]; share: number[]; drift: number; name?: number } | { ring: number[]; core?: number; turn: number } | { path: number[]; wave: number; beats: number; rise: number };
export type Made = {
  v: 1; hue: number; spread: number; sat: number; dark: boolean; deep: number;
  title: Font; body: Font; upper: boolean; head: "left" | "center" | "band" | "side"; rule: "line" | "block" | "none";
  lay: Area; gap: number;
  fill: "tint" | "paper" | "solid" | "none"; edge: number; dash: "solid" | "dashed" | "dotted"; rough: 0 | 1 | 2; corner: "round" | "square" | "cut" | "blob" | "ticket";
  shadow: "none" | "soft" | "hard"; num: "none" | "disc" | "big"; bar: "none" | "top" | "left"; centre: boolean; flip: boolean;
  bend: number; ground: "plain" | "dots" | "grid" | "lines" | "waves" | "blobs"; panels: boolean;
};
export type Taste = Record<string, number>; // a choice ("dark:true", "corner:cut") -> how much it is liked, about -2 to 2
type R = { x: number; y: number; w: number; h: number }; // centre and size
type Rng = () => number;
export const rng = (seed: number): Rng => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const hashOf = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---- colour: everything from one hue, then moved until it can be read ----
const hex = (h: number, s: number, l: number) => { const a = (s / 100) * Math.min(l, 100 - l) / 100, f = (n: number) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return `#${f(0)}${f(8)}${f(4)}`; };
const readable = (h: number, s: number, l: number, on: string, min: number) => { // the same hue, lighter or darker until it reads on `on`
  const up = contrast("#ffffff", on) > contrast("#000000", on); for (let k = l; k >= 0 && k <= 100; k += up ? 2 : -2) { const c = hex(h, s, k); if (contrast(c, on) >= min) return c; } return up ? "#ffffff" : "#000000";
};
type Tone = { line: string; fill: string; text: string; soft: string };
export function paletteOf(d: Made) {
  const { hue, sat, dark } = d, paper = dark ? hex(hue, sat * 0.55, 9 + d.deep * 8) : hex(hue, sat * 0.7, 98 - d.deep * 9);
  const ink = readable(hue, 25, dark ? 92 : 16, paper, 9), muted = readable(hue, 14, dark ? 72 : 40, paper, 4.6), accent = readable(hue, sat, dark ? 66 : 46, paper, 3.4);
  const tones = [0, 1, 2, 3].map((i): Tone => {
    const h = hue + d.spread * i, base = d.fill === "solid" ? hex(h, sat * 0.85, dark ? 62 : 44) : d.fill === "tint" ? (dark ? hex(h, sat * 0.5, 22) : hex(h, Math.min(92, sat * 1.1), 90)) : d.fill === "paper" ? (dark ? hex(hue, sat * 0.35, 17) : "#ffffff") : paper;
    return { line: readable(h, sat, dark ? 64 : 48, base, 3), fill: base, text: readable(h, d.fill === "solid" ? 20 : 40, contrast("#ffffff", base) > contrast("#000000", base) ? 90 : 18, base, 7), soft: readable(h, 30, contrast("#ffffff", base) > contrast("#000000", base) ? 80 : 32, base, 4.6) };
  });
  const band = readable(hue, sat, dark ? 34 : 42, "#ffffff", 5);
  return { paper, ink, muted, accent, band, tones, faint: dark ? hex(hue, sat * 0.4, 9 + d.deep * 8 + 7) : hex(hue, sat * 0.6, 98 - d.deep * 9 - 6) };
}

// ---- layout: the tree becomes one box per card, for any page ----
const over = (a: R, b: R, g: number) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + g && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + g;
// the biggest cards (of a few proportions) that fit round these centres without touching
function grow(pts: Pt[], box: R, g: number, core?: number): R[] {
  let best: R[] = [], top = 0;
  for (const ratio of [0.8, 1, 1.25, 1.6, 2.1]) for (let h = 420; h >= 80; h -= 10) {
    const w = h * ratio, rs = pts.map(([x, y], i) => ({ w: i === core ? w * 1.1 : w, h: i === core ? h * 1.1 : h, x: 0, y: 0, px: x, py: y })).map(({ px, py, w: a, h: b }) => ({ w: a, h: b, x: box.x + px * Math.max(0, box.w - a) / 2, y: box.y + py * Math.max(0, box.h - b) / 2 }));
    if (w > box.w || h > box.h || rs.some((r, i) => rs.slice(i + 1).some((q) => over(r, q, g)))) continue;
    const score = Math.min(w, h * 1.5) * Math.sqrt(w * h); if (score > top) { top = score; best = rs; } break;
  }
  return best.length ? best : pts.map(([x, y]) => ({ x: box.x + (x * box.w) / 2.6, y: box.y + (y * box.h) / 2.6, w: 90, h: 80 }));
}
export function placeAll(lay: Area, box: R, gap: number): { slots: Map<number, R>; panels: { r: R; name: number }[] } {
  const slots = new Map<number, R>(), panels: { r: R; name: number }[] = [];
  const go = (a: Area, b: R) => {
    if (typeof a === "number") { slots.set(a, b); return; }
    if ("ring" in a) {
      const n = a.ring.length, pts = a.ring.map((_, i): Pt => { const t = ((a.turn + (360 * i) / n) * Math.PI) / 180; return [Math.sin(t), -Math.cos(t)]; });
      const k = 1 / Math.max(...pts.flatMap((p) => p.map(Math.abs))), all = [...pts.map(([x, y]): Pt => [x * k, y * k]), ...(a.core === undefined ? [] : [[0, 0] as Pt])];
      const rs = grow(all, b, gap, a.core === undefined ? undefined : n); a.ring.forEach((s, i) => slots.set(s, rs[i])); if (a.core !== undefined) slots.set(a.core, rs[n]); return;
    }
    if ("path" in a) {
      const n = a.path.length, long = b.w >= b.h, pts = a.path.map((_, i): Pt => { const t = n > 1 ? (2 * i) / (n - 1) - 1 : 0, o = clamp(a.wave * Math.cos(i * a.beats * Math.PI) + a.rise * t, -1, 1); return long ? [t, -o] : [o, t]; });
      grow(pts, b, gap).forEach((r, i) => slots.set(a.path[i], r)); return;
    }
    let inner = b; if (a.name !== undefined) { panels.push({ r: b, name: a.name }); inner = { x: b.x, y: b.y + 16, w: b.w - 36, h: b.h - 68 }; }
    const row = a.flow === "row", len = (row ? inner.w : inner.h) - gap * (a.of.length - 1), sum = a.share.reduce((x, y) => x + y, 0), cross = row ? inner.h : inner.w, off = Math.abs(a.drift) * cross;
    let p = (row ? inner.x - inner.w / 2 : inner.y - inner.h / 2);
    a.of.forEach((kid, i) => { const l = (len * a.share[i]) / sum, s = (i % 2 ? 1 : -1) * Math.sign(a.drift || 1) * off / 2, c = p + l / 2; p += l + gap; go(kid, row ? { x: c, y: inner.y + s, w: l, h: cross - off } : { x: inner.x + s, y: c, w: cross - off, h: l }); });
  };
  go(lay, box);
  return { slots, panels };
}
export type Fitted = { group: (number | undefined)[]; w: number; h: number; box: R; side: number; slots: R[]; panels: { r: R; name: number }[] };
const headScale = (w: number) => (w > 1200 ? 1.28 : 1); // a wide page is seen smaller, so its heading is drawn bigger
export function fitPage(d: Made, w: number, h: number): Fitted {
  const wide = w > h * 1.2, side = d.head === "side" && wide ? Math.round(w * 0.25) : 0, k = headScale(w), top = side ? 44 : (d.head === "band" ? 172 : 158) * k - 8, foot = side ? 44 : 72 * k;
  const box = { x: side + (w - side) / 2, y: top + (h - top - foot) / 2, w: w - side - 88, h: h - top - foot }, { slots, panels } = placeAll(d.lay, box, d.gap);
  const all = Array.from({ length: Math.max(...slots.keys()) + 1 }, (_, i) => slots.get(i) ?? { x: box.x, y: box.y, w: 100, h: 90 });
  return { w, h, box, side, panels, slots: all, group: all.map((q) => panels.find((p) => Math.abs(q.x - p.r.x) < p.r.w / 2 && Math.abs(q.y - p.r.y) < p.r.h / 2)?.name) };
}

// ---- drawing ----
const icon = (x: number, y: number, ...parts: Part[]) => at(parts, x, y);
const wrapTo = (s: string, chars: number) => { const rows: string[] = []; for (const w of s.split(" ")) if (rows.length && `${rows.at(-1)} ${w}`.length <= chars) rows[rows.length - 1] += ` ${w}`; else rows.push(w); return rows; };
const lineOf = (v: string, x: number, y: number, size: number, color: string, face: Font, o: { left?: boolean; bold?: boolean; width?: number } = {}) => {
  const em = FACE_EM[face] * (o.bold && face !== "sans" ? 1.06 : 1), s = Math.min(size, (o.width ?? Infinity) / (Math.max(1, v.length) * em)), w = v.length * s * em;
  return icon(x, y, { d: `M${o.left ? 0 : -w / 2} 0 h${Math.max(1, w)}`, text: v, size: s, color, face, left: !!o.left, ...(o.bold && { bold: true }) });
};
// words in a box: the biggest size (down to min) at which every line fits; past that the last line shows it was cut
function block(v: string, face: Font, size: number, min: number, w: number, h: number, lead = 1.2) {
  for (let s = Math.max(min, Math.min(size, 400)) || min; ; s -= 1) { // || min: never NaN, which would not end
    const rows = wrapTo(v, Math.max(3, Math.floor(w / (s * FACE_EM[face] * 1.06)))), fits = rows.length * s * lead <= h && rows.every((r) => r.length * s * FACE_EM[face] * 1.06 <= w + 1);
    if (fits) return { rows, size: s, h: rows.length * s * lead };
    if (s <= min) { const n = Math.max(1, Math.floor(h / (s * lead))), cut = rows.slice(0, n); if (n < rows.length) cut[n - 1] += "…"; return { rows: cut, size: s, h: cut.length * s * lead }; }
  }
}
// a card's outline: rounded or square cards are plain rectangles; cut corners, tickets and blobs are drawn as their own path
function outlineOf(c: Made["corner"], w: number, h: number, seed: number): string | undefined {
  const x = w / 2, y = h / 2, k = Math.min(w, h) * 0.13;
  if (c === "cut") return `M${-x + k} ${-y} H${x - k} L${x} ${-y + k} V${y - k} L${x - k} ${y} H${-x + k} L${-x} ${y - k} V${-y + k} Z`;
  if (c === "ticket") return `M${-x} ${-y} H${x} V${-k * 0.8} Q${x - k} 0 ${x} ${k * 0.8} V${y} H${-x} V${k * 0.8} Q${-x + k} 0 ${-x} ${-k * 0.8} Z`;
  if (c === "blob") { const r = rng(seed * 97 + 5), j = () => (r() - 0.5) * k * 0.5, q = k * 2.1, y0 = -y + j(); return `M${-x + q} ${y0} Q0 ${-y - k * 0.25 + j()} ${x - q} ${-y + j()} Q${x + k * 0.1} ${-y} ${x + j() * 0.4} ${-y + q} Q${x + k * 0.2} 0 ${x + j() * 0.4} ${y - q} Q${x} ${y + k * 0.1} ${x - q} ${y + j() * 0.6} Q0 ${y + k * 0.25} ${-x + q} ${y + j() * 0.6} Q${-x - k * 0.1} ${y} ${-x + j() * 0.4} ${y - q} Q${-x - k * 0.2} 0 ${-x + j() * 0.4} ${-y + q} Q${-x} ${-y} ${-x + q} ${y0} Z`; }
  return undefined;
}
// a long path as several short ones, with rounded numbers: a saved path may hold 4000 characters (document.ts)
const pieces = (d: string) => d.replace(/-?\d+\.\d+(?:e-?\d+)?/g, (v) => String(Math.round(Number(v) * 10) / 10)).split(/(?=M)/).reduce<string[]>((out, run) => { if (out.length && out[out.length - 1].length + run.length < 3500) out[out.length - 1] += run; else out.push(run); return out; }, []);
const box4 = (w: number, h: number) => `M${-w / 2} ${-h / 2} H${w / 2} V${h / 2} H${-w / 2} Z`;
export function drawer(d: Made, f: Fitted) {
  const P = paletteOf(d), pen = { rough: d.rough, round: d.corner === "round", dash: d.dash, width: d.edge || 1 }, up = (v: string) => (d.upper ? v.toUpperCase() : v), bold = d.title !== "hand" && d.title !== "marker" && d.title !== "display";
  const toneAt = (i: number) => P.tones[(f.group[i] ?? i) % P.tones.length]; // cards of one named side share a colour
  const plate = (r: R, t: Tone, seed: number): Icon[] => {
    const own = outlineOf(d.corner, r.w, r.h, seed), out: Icon[] = [], bare = d.fill === "none", clear = `${t.fill}00`, line = d.edge && !bare ? t.line : t.fill;
    const shade = d.shadow === "hard" ? { dx: 9, dy: 10, c: d.fill === "solid" || d.dark ? P.ink : t.line } : { dx: 3, dy: 9, c: `${d.dark ? "#000000" : t.line}2e` };
    if (d.shadow !== "none" && !bare) out.push(icon(r.x + shade.dx, r.y + shade.dy, { d: own ?? box4(r.w, r.h), color: `${shade.c.slice(0, 7)}00`, fill: shade.c, deco: true, pen: { ...pen, dash: "solid" }, ...(own && { raw: true }) }));
    if (own && !bare) out.push(icon(r.x, r.y, { d: own, color: line, fill: t.fill, deco: true, raw: true, pen }));
    out.push(icon(r.x, r.y, { d: box4(r.w, r.h), color: own || bare ? clear : line, fill: own || bare ? clear : t.fill, pen })); // the card itself: words and pictures travel with it, arrows tie to it
    const il = r.x - r.w / 2, it = r.y - r.h / 2;
    if (d.bar === "top" && !bare) out.push(icon(r.x, it + 7, { d: box4(r.w * 0.36, 7), color: t.line, fill: t.line, deco: true, pen: { rough: 0 } }));
    if (d.bar === "left" || (bare && d.bar !== "none")) out.push(icon(il + (bare ? 0 : 10), r.y, { d: box4(6, r.h * (bare ? 0.92 : 0.6)), color: t.line, fill: t.line, deco: true, pen: { rough: 0, round: false } }));
    return out;
  };
  const words = (rows: string[], size: number, x: number, y: number, face: Font, color: string, centre: boolean, b = false, lead = 1.2) => rows.map((r, i) => lineOf(r, x, y + size * (0.82 + i * lead), size, color, face, { left: !centre, bold: b }));
  function card(item: Extract<Item, { type: "box" }>, r: R, n: number): Icon[] {
    const t = toneAt(n), out = plate(r, t, n + 1), pad = clamp(Math.min(r.w, r.h) * 0.09, 14, 28), L = r.x - r.w / 2 + pad + (d.bar === "left" || d.fill === "none" ? 8 : 0), T = r.y - r.h / 2 + pad + (d.bar === "top" ? 6 : 0), W = Math.max(20, r.x + r.w / 2 - pad - L), H = Math.max(20, r.y + r.h / 2 - pad - T);
    const anim = item.pic || item.icon ? item.anim && !item.pic && picturesWell({ anim: item.anim }) ? item.anim : undefined : item.anim && picturesWell(item) ? item.anim : spareAnim(item.title, item.sub), beside = W > H * 1.45, area = beside ? { w: W * 0.54, h: H } : { w: W, h: H * (H > 170 ? 0.46 : 0.6) }, noPic = !beside && H < 120;
    const tb = noPic ? { w: W, h: H } : area, base = clamp(Math.sqrt(tb.w * tb.h) * 0.19, 20, 64), big = d.num === "big" && tb.h > 105 ? clamp(tb.h * 0.24, 22, 58) : 0, disc = d.num === "disc" ? 34 : 0;
    const ti = block(up(item.title), d.title, base * (d.title === "display" || d.title === "serif" || d.title === "italic" ? 1.3 : 1), 17, tb.w - (disc && !d.centre ? disc : 0), (tb.h - big) * 0.58, 1.12), left = tb.h - big - ti.h - 8, su = item.sub ? block(item.sub, d.body, clamp(ti.size * 0.62, 17, 32), 14, tb.w, Math.max(14, left), 1.24) : undefined;
    const used = big + ti.h + (su ? su.h + 8 : 0), flipped = d.flip && !noPic, tx = beside && flipped ? L + W - tb.w : L, ty = beside || noPic ? T + Math.max(0, (H - used) / 2) : flipped ? T + H - used : T, cx = d.centre ? tx + tb.w / 2 : tx;
    if (big) out.push(lineOf(String(n + 1), cx, ty + big * 0.82, big, t.line, d.title, { left: !d.centre, bold }));
    if (disc) out.push(icon(r.x + r.w / 2 - 6, r.y - r.h / 2 + 6, { d: `M-15 0 a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0`, color: t.line, fill: P.paper, pen: { rough: d.rough, width: 2 } }), lineOf(String(n + 1), r.x + r.w / 2 - 6, r.y - r.h / 2 + 12, 17, P.ink, d.body, { bold: true }));
    out.push(...words(ti.rows, ti.size, cx, ty + big, d.title, t.text, d.centre, bold, 1.12)); if (su) out.push(...words(su.rows, su.size, cx, ty + big + ti.h + 8, d.body, t.soft, d.centre, false, 1.24));
    if (noPic) return out;
    const pr = beside ? { x: flipped ? L + (W - tb.w - 16) / 2 : L + tb.w + 16 + (W - tb.w - 16) / 2, y: T + H / 2, w: W - tb.w - 16, h: H } : { x: L + W / 2, y: flipped ? T + (H - used - 12) / 2 : T + used + 12 + (H - used - 12) / 2, w: W, h: H - used - 12 };
    if (pr.w < 56 || pr.h < 50) return out;
    const dim = d.dark || d.fill === "solid", an = !item.pic && anim, aw = Math.min(pr.w, (pr.h * 228) / 164), ah = (aw * 164) / 228, sq = Math.min(pr.w, pr.h, 420);
    if (dim) out.push(icon(pr.x, pr.y, { d: box4(an ? aw : sq, an ? ah : sq), color: "#fbfaf7", fill: "#fbfaf7", deco: true, pen: { rough: d.rough, round: d.corner !== "square" } })); // pictures are made for light paper: on a dark card they sit on a print
    if (an) out.push(icon(0, 0, { d: `M${pr.x - aw / 2 + 5} ${pr.y - ah / 2 + 5} H${pr.x + aw / 2 - 5} V${pr.y + ah / 2 - 5} H${pr.x - aw / 2 + 5} Z`, anim: an }));
    else out.push(drawnPicture(item, pr.x, pr.y, sq * (dim ? 0.8 : 0.94)));
    return out;
  }
  const K = headScale(f.w), api = {
    palette: P,
    ground(): Icon[] {
      const { w, h } = f, out: Icon[] = [], c = P.faint;
      if (d.ground === "blobs") { const r = rng(Math.round(d.hue * 7 + d.spread)); for (let i = 0; i < 3; i++) { const s = Math.min(w, h) * (0.24 + r() * 0.2), x = s + r() * (w - 2 * s), y = s + r() * (h - 2 * s); out.push(icon(x, y, { d: `M${-s} 0 a${s} ${s} 0 1 0 ${2 * s} 0 a${s} ${s} 0 1 0 ${-2 * s} 0`, color: c, fill: c, deco: true, raw: true, pen: { rough: 0 } })); } }
      else if (d.ground !== "plain") out.push(...pieces(patternPath(d.ground, w - 24, h - 24)).map((path) => icon(w / 2, h / 2, { d: path, color: c, deco: true, raw: true, pen: { rough: 0, width: 1.4 } })));
      if (d.head === "band" && !f.side) out.push(icon(w / 2, 16 + 56 * K, { d: box4(w - 32, 112 * K), color: P.band, fill: P.band, deco: true, pen: { rough: d.rough, round: d.corner === "round" } }));
      if (f.side) out.push(icon(f.side / 2 + 10, h / 2, { d: box4(f.side - 12, h - 32), color: P.band, fill: P.band, deco: true, pen: { rough: d.rough, round: d.corner === "round" } }));
      return out;
    },
    panels: (labels: string[]) => f.panels.flatMap(({ r, name }) => [...(d.panels ? [icon(r.x, r.y, { d: box4(r.w, r.h), color: d.dark ? P.muted : P.faint, fill: `${P.faint}e6`, deco: true, raw: true, pen: { rough: d.rough, round: d.corner === "round", dash: "dashed" as const, width: 1.5 } })] : []), ...(labels[name] ? [lineOf(up(labels[name]), r.x - r.w / 2 + 20, r.y - r.h / 2 + 31, 23, P.ink, d.title, { left: true, bold, width: r.w - 40 })] : [])]),
    head(title: string, sub: string): Icon[] {
      const on = f.side || d.head === "band" ? "#ffffff" : P.ink, narrow = d.title === "display" || d.title === "serif" || d.title === "italic" ? 1.25 : 1;
      if (f.side) { const w = f.side - 72, t = block(up(title), d.title, 78 * narrow, 26, w, f.h * 0.46, 1.1), s = block(sub, d.body, 33, 17, w, f.h * 0.24, 1.3); return [...words(t.rows, t.size, 42, 58, d.title, on, false, bold, 1.1), ...(d.rule === "none" ? [] : [icon(42, 58 + t.h + 22, { d: `M0 0 H${w * 0.4}`, color: on, deco: true, pen: { width: d.rule === "block" ? 8 : 3, rough: d.rough } })]), ...words(s.rows, s.size, 42, 58 + t.h + 46, d.body, on, false, false, 1.3)]; }
      const c = d.head === "center", x = c ? f.w / 2 : 46, t = block(up(title), d.title, (d.head === "band" ? 48 : 58 * narrow) * K, 20, f.w - 100, 76 * K, 1.05), s = block(sub, d.body, 27 * K, 15, f.w - 100, 36 * K);
      if (d.head === "band") { // both lines as one block in the middle of the band: letters rise 0.75 of their size above the line and drop 0.2 below
        const under = sub ? 8 * K + s.size * 0.95 : 0, base = 16 + 56 * K - (t.size * 0.95 + under) / 2 + t.size * 0.75;
        return [...words(t.rows.slice(0, 1), t.size, x, base - t.size * 0.82, d.title, on, c, bold), ...(sub ? words(s.rows.slice(0, 1), s.size, x, base + t.size * 0.2 + 8 * K - s.size * 0.07, d.body, on, c) : [])];
      }
      return [...words(t.rows.slice(0, 1), t.size, x, 54 * K - t.size * 0.55, d.title, on, c, bold), ...words(s.rows.slice(0, 1), s.size, x, 88 * K, d.body, P.muted, c), ...(d.rule === "none" ? [] : [icon(c ? x - 90 : x, 132 * K, { d: `M0 0 H180`, color: P.accent, deco: true, pen: { width: d.rule === "block" ? 9 : 3, rough: d.rough } })])];
    },
    foot(v: string): Icon[] {
      if (f.side) { const w = f.side - 72, on = "#ffffff", b = block(v, d.body, 31, 16, w, f.h * 0.24, 1.25); return words(b.rows, b.size, 42, f.h - 44 - b.h, d.body, on, false, false, 1.25); }
      const c = d.head === "center", b = block(v, d.body, 27 * K, 16, f.w - 110, 38 * K), x = c ? f.w / 2 : 46; return words(b.rows, b.size, x, f.h - 30 * K - b.size * 0.7, d.body, P.ink, c);
    },
    tile(item: Item & { at: number }, n: number): Icon[] | undefined {
      const r = f.slots[item.at], t = toneAt(n), pad = 20;
      if (item.type === "box") return card(item, r, n);
      if (item.type === "stat") { const v = block(item.value, d.title, r.h * 0.5, 20, r.w - 2 * pad, r.h * 0.56, 1.05), l = item.label ? block(item.label, d.body, 25, 14, r.w - 2 * pad, r.h * 0.26) : undefined, y = r.y - (v.h + (l ? l.h + 6 : 0)) / 2, x = d.centre ? r.x : r.x - r.w / 2 + pad + 6; return [...plate(r, t, n + 1), ...words(v.rows, v.size, x, y, d.title, d.fill === "solid" ? t.text : t.line, d.centre, bold, 1.05), ...(l ? words(l.rows, l.size, x, y + v.h + 6, d.body, t.text, d.centre) : [])]; }
      const rows = item.type === "note" ? item.lines : item.type === "list" ? item.points : undefined;
      if (!rows) return undefined;
      const title = item.type === "list" ? item.title : undefined, W = r.w - 2 * pad - 10, x = r.x - r.w / 2 + pad + 8, th = title ? 40 : 0, lh = Math.min(46, (r.h - 2 * pad - th) / rows.length), size = Math.min(26, lh * 0.7), y = r.y - (th + lh * rows.length) / 2;
      return [...plate(r, t, n + 1), ...(title ? [lineOf(up(title), x, y + 24, 27, t.text, d.title, { left: true, bold, width: W })] : []), ...rows.flatMap((p, i) => [...(item.type === "list" ? [icon(x + 5, y + th + lh * (i + 0.5), { d: "M-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0", color: t.line, fill: t.line, deco: true })] : []), lineOf(p, x + (item.type === "list" ? 22 : 0), y + th + lh * (i + 0.5) + size * 0.33, size, t.text, d.body, { left: true, width: W - 22 })])];
    },
    // an arrow: the gentlest curve between the two cards that touches nothing else, its label where there is room
    link(a: R, b: R, others: R[], taken: R[], label?: string): { icons: Icon[]; label?: R } | undefined {
      const edge = (r: R, dx: number, dy: number, g: number): Pt => { const k = Math.min((r.w / 2 + g) / (Math.abs(dx) || 1e-6), (r.h / 2 + g) / (Math.abs(dy) || 1e-6)); return [r.x + dx * k, r.y + dy * k]; };
      for (const m of [1, 0, -1, 2, -2, 3.2, -3.2]) {
        const len = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, off = (m === 0 ? 0 : m * (Math.abs(d.bend) + (Math.abs(m) > 1 ? 0.12 : 0)) * (d.bend < 0 ? -1 : 1)) * len, c: Pt = [(a.x + b.x) / 2 + nx * off, (a.y + b.y) / 2 + ny * off];
        const p = edge(a, c[0] - a.x, c[1] - a.y, 4), q = edge(b, c[0] - b.x, c[1] - b.y, 6), pts = Array.from({ length: 13 }, (_, i): Pt => { const t = i / 12; return [(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * c[0] + t * t * q[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * c[1] + t * t * q[1]]; });
        const hit = (r: R, g: number) => pts.some(([x, y]) => Math.abs(x - r.x) < r.w / 2 + g && Math.abs(y - r.y) < r.h / 2 + g);
        if (over(a, b, 8) || others.some((r) => hit(r, 8)) || [a, b].some((r) => pts.slice(1, -1).some(([x, y]) => Math.abs(x - r.x) < r.w / 2 && Math.abs(y - r.y) < r.h / 2)) || pts.some(([x, y]) => x < f.side + 12 || x > f.w - 12 || y < 12 || y > f.h - 60)) continue;
        const line = icon(0, 0, { d: `M${pts.map((v) => v.map((z) => Math.round(z * 10) / 10).join(" ")).join(" L")}`, color: d.dark ? P.muted : P.accent, flow: true, pen: { rough: d.rough ? 1 : 0, width: clamp(d.edge + 0.6, 2.5, 4), dash: d.dash === "solid" || d.rough ? "solid" : "dashed" } });
        if (label) for (const s of [20, 17]) for (const i of [6, 4, 8]) { const lw = label.length * s * FACE_EM[d.body] + 14, lab = { x: pts[i][0], y: pts[i][1], w: lw, h: s + 10 }; for (const [ox, oy] of [[0, -s], [0, s], [lw / 2 + 6, 0], [-lw / 2 - 6, 0]]) { const l = { ...lab, x: lab.x + ox, y: lab.y + oy }; if (![a, b, ...others, ...taken].some((r) => over(l, r, 2)) && !pts.some(([x, y]) => Math.abs(x - l.x) < l.w / 2 - 4 && Math.abs(y - l.y) < l.h / 2 - 3) && l.x - lw / 2 > f.side + 8 && l.x + lw / 2 < f.w - 8) return { icons: [line, lineOf(label, l.x, l.y + s * 0.33, s, P.muted, d.body)], label: l }; } }
        return { icons: [line] };
      }
      return undefined;
    },
  };
  return api;
}

// ---- the story's own shape ----
export type Shape = { hue?: number; labels?: boolean; n: number; links: [number, number][]; group: (string | undefined)[]; weight: number[] };
type Steps = { say?: unknown; add?: unknown }[];
// the colour family most of the story's own drawings use (each drawing's colours count by how strong they are); undefined when they have none
function hueOf(items: Record<string, unknown>[]): number | undefined {
  const bins = Array.from({ length: 12 }, () => 0);
  for (const m of JSON.stringify(items.map((i) => i.pic ?? 0)).matchAll(/"fill":"#([0-9a-f]{6})"/gi)) {
    const n = parseInt(m[1], 16), [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255), hi = Math.max(r, g, b), c = hi - Math.min(r, g, b); if (c < 0.2) continue;
    bins[Math.round((((hi === r ? (g - b) / c : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60 + 360) % 360) / 30) % 12] += c;
  }
  const top = Math.max(...bins); return top > 0 ? bins.indexOf(top) * 30 : undefined;
}
// header: read too, because a model may put the first card on it, and because its style can group cards (lanes, rows) and join
// them (the next card of a lane, the middle of a mind map) without saying so in the items
export function shapeOf(steps: Steps, header: Record<string, unknown> = {}): Shape {
  steps = [header as Steps[number], ...steps];
  const board = (header.board ?? {}) as Record<string, unknown>, base = STYLES[styleOf(board.style) ?? "whiteboard"] as { lanes?: number[][]; spokes?: boolean; rows?: unknown[] };
  const side = (k: number) => { const lane = base.lanes?.findIndex((l) => l.includes(k)) ?? (base.rows ? Math.floor(k / 3) : -1); return lane < 0 ? undefined : `side${lane}`; };
  const items = steps.flatMap((s) => (Array.isArray(s.add) ? (s.add as Record<string, unknown>[]) : [])), cards = items.filter((i) => typeof i.at === "number"), at = new Map(cards.map((i) => [i.id, i.at as number])), n = Math.max(0, ...cards.map((i) => (i.at as number) + 1));
  const links = items.flatMap((i): [number, number][] => { const a = at.get(i.from), b = at.get(i.to); return i.type === "link" && a !== undefined && b !== undefined ? [[a, b]] : []; });
  for (let k = 1; k < n; k++) { const lane = base.lanes?.find((l) => l.includes(k)), a = base.spokes ? 0 : lane?.[lane.indexOf(k) - 1]; if (a !== undefined && !links.some(([p, q]) => p === a && q === k)) links.push([a, k]); }
  const by = Array.from({ length: n }, (_, k) => cards.find((c) => c.at === k)), degree = (k: number) => links.filter((l) => l.includes(k)).length, most = Math.max(...by.map((_, k) => degree(k)));
  const labels = Array.isArray(board.labels) && board.labels.length > 0, hue = hueOf(cards), tones = new Set(by.map((c) => c?.tone).filter((t) => typeof t === "string")), group = by.map((c, k) => ((labels && side(k)) || (tones.size > 1 && typeof c?.tone === "string" ? c.tone : side(k))));
  return { ...(hue !== undefined && { hue }), n, links, ...(labels && { labels }), group, weight: by.map((c, k) => (most > 2 && degree(k) === most ? 1.6 : c?.type === "note" || c?.type === "stat" ? 0.75 : 1)) };
}

// ---- propose and change ----
const LEAN = (taste: Taste, name: string, v: unknown) => Math.exp(clamp(taste[`${name}:${v}`] ?? 0, -2, 2));
const choose = <T,>(r: Rng, taste: Taste, name: string, all: readonly T[]): T => { const w = all.map((v) => LEAN(taste, name, v)), sum = w.reduce((a, b) => a + b, 0); let k = r() * sum; for (let i = 0; i < all.length; i++) if ((k -= w[i]) <= 0) return all[i]; return all[all.length - 1]; };
const between = (r: Rng, a: number, b: number) => a + r() * (b - a);
// cards, in reading order, cut into runs (rather where the group changes) and each run laid out its own way
function layout(r: Rng, taste: Taste, s: Shape, ids: number[], depth = 0): Area {
  const n = ids.length; if (n === 1) return ids[0];
  const named0 = depth === 0 && !!s.labels; // the story names its groups: they are always kept together, under their names
  const kinds = [...(n >= 2 ? ["flow"] : []), ...(n >= 3 && n <= 7 ? ["path"] : []), ...(n >= 4 && n <= 7 ? ["ring"] : []), ...(n >= 3 && depth < 2 ? ["split", "split"] : [])], kind = named0 ? "split" : choose(r, taste, "lay", kinds);
  if (kind === "ring") { const hub = ids.find((i) => s.weight[i] > 1.5), core = hub !== undefined && n >= 5 ? hub : undefined; return { ring: ids.filter((i) => i !== core), ...(core !== undefined && { core }), turn: Math.round(between(r, -60, 60)) }; }
  if (kind === "path") return { path: ids, wave: +between(r, -1, 1).toFixed(2), beats: +between(r, 0.3, 1).toFixed(2), rise: +between(r, -0.9, 0.9).toFixed(2) };
  const flow = choose(r, taste, "flow", ["row", "col"] as const), drift = r() < 0.5 ? 0 : +between(r, -0.24, 0.24).toFixed(2);
  if (kind === "flow") return { flow, of: ids, share: ids.map((i) => +(s.weight[i] * between(r, 0.8, 1.3)).toFixed(2)), drift };
  const groups = new Set(ids.map((i) => s.group[i]).filter(Boolean)), cuts = ids.slice(1).map((_, k) => k + 1), borders = (groups.size > 1 || named0) && groups.size < 4 ? cuts.filter((k) => s.group[ids[k]] !== s.group[ids[k - 1]]) : [];
  const at = borders.length && (named0 || r() < 0.85) ? borders : [cuts[Math.floor(r() * cuts.length)], ...(n > 5 && r() < 0.5 ? [cuts[Math.floor(r() * cuts.length)]] : [])].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
  const parts = [0, ...at].map((from, i) => ids.slice(from, at[i] ?? n)), named = depth === 0 && borders === at;
  return { flow, drift: 0, share: parts.map((p) => +(p.reduce((a, i) => a + s.weight[i], 0) ** 0.8 * between(r, 0.75, 1.35)).toFixed(2)), of: parts.map((p, i) => { const k = layout(r, taste, s, p, depth + 1); return named ? { flow: "col" as const, of: [k], share: [1], drift: 0, name: i } : k; }) };
}
const GENES: { [K in keyof Omit<Made, "v" | "lay">]: (r: Rng, t: Taste) => Made[K] } = {
  hue: (r) => Math.round(r() * 360), spread: (r, t) => choose(r, t, "spread", [0, 24, 38, 90, 120, 180, 200]), sat: (r) => Math.round(between(r, 28, 88)), dark: (r, t) => choose(r, t, "dark", [false, false, true]), deep: (r) => +r().toFixed(2),
  title: (r, t) => choose(r, t, "title", ["hand", "sans", "code", "serif", "rounded", "marker", "display", "italic"] as const), body: (r, t) => choose(r, t, "body", ["hand", "sans", "code", "serif", "rounded"] as const), upper: (r, t) => choose(r, t, "upper", [false, false, true]),
  head: (r, t) => choose(r, t, "head", ["left", "center", "band", "side"] as const), rule: (r, t) => choose(r, t, "rule", ["line", "block", "none"] as const), gap: (r) => Math.round(between(r, 26, 72)),
  fill: (r, t) => choose(r, t, "fill", ["tint", "paper", "solid", "none"] as const), edge: (r, t) => choose(r, t, "edge", [0, 1.5, 2.5, 4]), dash: (r, t) => choose(r, t, "dash", ["solid", "solid", "solid", "dashed", "dotted"] as const), rough: (r, t) => choose(r, t, "rough", [0, 0, 1, 2] as const),
  corner: (r, t) => choose(r, t, "corner", ["round", "square", "cut", "blob", "ticket"] as const), shadow: (r, t) => choose(r, t, "shadow", ["none", "soft", "hard"] as const), num: (r, t) => choose(r, t, "num", ["none", "disc", "big"] as const), bar: (r, t) => choose(r, t, "bar", ["none", "none", "top", "left"] as const),
  centre: (r, t) => choose(r, t, "centre", [false, true]), flip: (r, t) => choose(r, t, "flip", [false, true]), bend: (r) => +between(r, -0.24, 0.24).toFixed(2), ground: (r, t) => choose(r, t, "ground", ["plain", "dots", "grid", "lines", "waves", "blobs"] as const), panels: (r, t) => choose(r, t, "panels", [true, true, false]),
};
const NAMES = Object.keys(GENES) as (keyof typeof GENES)[];
const propose = (r: Rng, t: Taste, s: Shape): Made => ({ v: 1, lay: layout(r, t, s, Array.from({ length: s.n }, (_, i) => i)), ...Object.fromEntries(NAMES.map((k) => [k, GENES[k](r, t)])) }) as Made;
function change(d: Made, r: Rng, t: Taste, s: Shape): Made {
  const c: Made = { ...d }, set = (k: keyof typeof GENES) => Object.assign(c, { [k]: GENES[k](r, t) });
  if (r() < 0.45) c.lay = layout(r, t, s, Array.from({ length: s.n }, (_, i) => i));
  for (let i = 0; i < 1 + Math.floor(r() * 3); i++) set(NAMES[Math.floor(r() * NAMES.length)]);
  return c;
}

// ---- look: what a person would see ----
const layKinds = (a: Area): string[] => (typeof a === "number" ? [] : "ring" in a ? ["ring"] : "path" in a ? ["path"] : [`${a.flow}`, ...a.of.flatMap(layKinds)]);
// what makes two boards feel alike: colour family, light or dark, lettering, card make, page and arrangement
export const traits = (d: Made): string[] => [`hue:${Math.round(d.hue / 40) % 9}`, `dark:${d.dark}`, `title:${d.title}`, `title:${d.title}`, `fill:${d.fill}`, `fill:${d.fill}`, `corner:${d.corner}`, `head:${d.head}`, `ground:${d.ground}`, `rough:${d.rough > 0}`, `bar:${d.bar}`, `num:${d.num}`, `shadow:${d.shadow}`, `lay:${[...new Set(layKinds(d.lay))].sort().join("+")}`, `lay:${layKinds(d.lay)[0]}`];
export const alike = (a: Made, b: Made) => { const x = traits(a), y = traits(b); return x.filter((v, i) => v === y[i]).length / x.length; };
export type Look = { score: number; findings: Finding[]; parts: Record<string, number> };
const HARD = new Set(["cards-overlap", "texts-overlap", "text-spills", "picture-spills", "arrow-crosses-card", "arrow-crosses-text", "label-dropped", "text-cut", "blank-picture"]);
export function look(d: Made, page: BoardPage, sent: unknown[], s: Shape, recent: Made[] = [], taste: Taste = {}): Look {
  const shot = page.shots[0], w = shot.w ?? 900, h = shot.h ?? 680, f = fitPage(d, w, h), findings = reviewLesson(page, sent, "design").filter((x) => HARD.has(x.kind)), slots = f.slots;
  const sizes = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].flatMap((i) => i.parts.flatMap((p) => (p.text !== undefined ? [(p.size ?? 28) * i.s] : []))), small = Math.min(99, ...sizes) / Math.sqrt(w * h) * 1000;
  const cover = slots.reduce((a, r) => a + r.w * r.h, 0) / (f.box.w * f.box.h), mass = slots.reduce((a, r) => a + r.w * r.h, 0) || 1, mx = slots.reduce((a, r) => a + r.x * r.w * r.h, 0) / mass, my = slots.reduce((a, r) => a + r.y * r.w * r.h, 0) / mass;
  const order = s.links.length ? s.links : slots.slice(1).map((_, i): [number, number] => [i, i + 1]), dist = order.reduce((a, [i, j]) => { const p = slots[i], q = slots[j]; return a + Math.hypot(Math.max(0, Math.abs(p.x - q.x) - (p.w + q.w) / 2), Math.max(0, Math.abs(p.y - q.y) - (p.h + q.h) / 2)); }, 0) / Math.max(1, order.length) / Math.hypot(w, h);
  const cross = order.reduce((n, [a, b], i) => n + order.slice(i + 1).filter(([c, e]) => new Set([a, b, c, e]).size === 4 && meets(slots[a], slots[b], slots[c], slots[e])).length, 0), missing = s.links.length - page.shots[0].lines.flatMap((l) => l.draw ?? []).filter((i) => i.parts.some((p) => p.flow)).length;
  // a card's own picture is part of the story: a design with no room for it is no design. One the card was only offered is missed less
  const drawnIcons = shot.lines.flatMap((l) => l.draw ?? []).concat(shot.icons), boxes = page.items.filter((i): i is Extract<Item, { type: "box" }> => i.type === "box"), lost = boxes.filter((b) => b.pic && !drawnIcons.some((i) => i.pic && i.of === b.id));
  if (lost.length) findings.push({ kind: "blank-picture", where: lost[0].title, detail: `${lost.length} pictures left out` });
  const bare = boxes.filter((b) => !b.pic && !drawnIcons.some((i) => i.of === b.id && i.parts.some((x) => x.anim))).filter((b) => b.anim).length;
  const stubs = drawnIcons.flatMap((i) => i.parts).filter((x) => { if (!x.flow) return false; const [run] = pathRuns(x.d), [a, z] = [run[0], run[run.length - 1]]; return Math.hypot(a[0] - z[0], a[1] - z[1]) < 40; }).length; // an arrow too short to read as one
  const thin = slots.reduce((n, r) => n + Math.max(0, r.w / r.h - 3.6) + 2 * Math.max(0, r.h / r.w - 1.5) + (r.w < 165 || r.h < 105 ? 1 : 0), 0), back = order.filter(([i, j]) => j > i && slots[j].y + slots[j].h / 2 < slots[i].y - slots[i].h / 2 && slots[j].x < slots[i].x).length;
  const same = Math.max(0, ...recent.map((x) => alike(d, x))), liked = traits(d).reduce((a, t) => a + (taste[t] ?? 0), 0) / 12;
  const parts = { faults: -30 * findings.length, read: clamp((small - 11) * 3, -40, 14), room: -Math.abs(cover - 0.68) * 70, balance: -60 * (Math.abs(mx - f.box.x) / f.box.w + Math.abs(my - f.box.y) / f.box.h), lines: -90 * dist - 10 * cross - 25 * Math.max(0, missing) - 12 * stubs, cards: -14 * thin - 6 * back - 10 * bare, fresh: -60 * Math.max(0, same - 0.25), taste: 14 * liked, topic: s.hue === undefined ? 0 : -0.3 * Math.abs(((d.hue - s.hue + 540) % 360) - 180) };
  return { score: Object.values(parts).reduce((a, b) => a + b, 0), findings, parts };
}
const meets = (a: R, b: R, c: R, e: R) => { const o = (p: R, q: R, r: R) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); return o(a, b, c) !== o(a, b, e) && o(c, e, a) !== o(c, e, b); };

export type Brief = { header: Record<string, unknown>; steps: Steps; shape?: PageShape; seed?: number; recent?: Made[]; taste?: Taste; drafts?: number; rounds?: number; learned?: (t: Taste) => void }; // learned: what this story's own drafts taught (designFor)
export type Tried = { made: Made; look: Look };
export const drawWith = (b: Brief, made: Made): BoardPage => { const h = b.header.board as Record<string, unknown>, page = startBoard({ ...b.header, board: { ...h, made } }, [], [], undefined, 12, undefined, undefined, shapeOf(b.steps, b.header).n, b.shape); b.steps.forEach((s) => page.add(s)); return page; };
type Found = { best: Tried; first: Tried; all: Tried[]; clean: number };
// the whole loop, one drawing at a time (yields after each, so a caller can let the screen breathe or stop early: what is
// found so far is always a complete answer). first: the first unimproved draft, best: the one to show
// a card still waiting for its picture ("idea") is judged as if it had one: the picture lands after the design is chosen, and needs its room
const STAND_IN = ["M0 0 H100 V100 H0 Z", "M20 20 H80 V80 H20 Z"].map((d) => ({ d, color: "#888888", fill: "#888888" })); // two parts: cleanPic takes no fewer
const awaited = <T extends Record<string, unknown>>(st: T): T => (Array.isArray(st.add) ? { ...st, add: (st.add as Record<string, unknown>[]).map((i) => (i?.type === "box" && i.idea && !i.pic ? { ...i, pic: STAND_IN } : i)) } : st);
function* search(b: Brief): Generator<Found, Found> {
  b = { ...b, header: awaited(b.header), steps: b.steps.map(awaited) };
  const s = shapeOf(b.steps, b.header), taste = b.taste ?? {}, title = String((b.header.board as Record<string, unknown>).title ?? ""), r = rng((b.seed ?? 0) ^ hashOf(title)), n = b.drafts ?? 48;
  const sent = [b.header, ...b.steps], all: Tried[] = [], rank = (x: Tried[]) => [...x].sort((p, q) => q.look.score - p.look.score);
  const see = (made: Made) => { const t = { made, look: look(made, drawWith(b, made), sent, s, b.recent, taste) }; all.push(t); return t; };
  const found = (): Found => { const drafts = all.slice(0, n); return { best: rank(all)[0], first: all[0], all, clean: drafts.filter((x) => !x.look.findings.length).length / drafts.length }; };
  for (let i = 0; i < n; i++) { see(propose(r, taste, s)); yield found(); }
  for (let k = 0, pool = rank(all); k < (b.rounds ?? 5); k++) {
    const kids: Tried[] = []; for (const p of pool.slice(0, 8)) for (let i = 0; i < 3; i++) { kids.push(see(change(p.made, r, taste, s))); yield found(); }
    pool = rank([...pool.slice(0, 8), ...kids]);
  }
  return found();
}
export function designStory(b: Brief): Found { const g = search(b); for (;;) { const x = g.next(); if (x.done) return x.value; } }

/** A design for a finished story, or undefined when its style's own page suits it better: scenes and videos, more than one
 *  page, a gap between the cards, or nothing found without a fault. Pauses often, and stops looking after `budget` ms. */
export async function designFor(b: Brief, budget = 4000, now = () => Date.now()): Promise<Made | undefined> {
  const board = b.header.board as Record<string, unknown> | undefined, style = STYLES[styleOf(board?.style) ?? "whiteboard"], s = shapeOf(b.steps, b.header);
  if (!board || "motion" in style || "bare" in style || "glow" in style || s.n < 2 || s.n > 10 || (s.labels && new Set(s.group).size < 2)) return undefined;
  const ats = new Set([b.header, ...b.steps].flatMap((x) => (Array.isArray(x.add) ? (x.add as { at?: unknown }[]).map((i) => i.at) : []))); if (Array.from({ length: s.n }, (_, i) => i).some((i) => !ats.has(i))) return undefined;
  const start = now(), end = start + budget, soon = start + Math.min(budget, 1000); let slice = now() + 12, last: Found | undefined;
  for (const x of search(b)) {
    last = x; if (now() >= end || (now() >= soon && !x.best.look.findings.length)) break; // a slow phone: one second is enough once a faultless design is in hand
    if (now() >= slice) { await new Promise((r) => setTimeout(r, 0)); slice = now() + 12; }
  }
  if (last) b.learned?.(learnDesigns(b.taste ?? {}, last.all));
  if (!last || last.best.look.findings.length) return undefined;
  return drawWith(b, last.best.made).shots.length === 1 ? last.best.made : undefined;
}

// ---- a design read back from a saved story (or written by an AI): checked like any input, undefined when it is not one ----
const ONE_OF: { [K in keyof Made]?: readonly Made[K][] } = {
  title: ["hand", "sans", "code", "serif", "rounded", "marker", "display", "italic"], body: ["hand", "sans", "code", "serif", "rounded"], head: ["left", "center", "band", "side"], rule: ["line", "block", "none"],
  fill: ["tint", "paper", "solid", "none"], dash: ["solid", "dashed", "dotted"], rough: [0, 1, 2], corner: ["round", "square", "cut", "blob", "ticket"], shadow: ["none", "soft", "hard"], num: ["none", "disc", "big"],
  bar: ["none", "top", "left"], ground: ["plain", "dots", "grid", "lines", "waves", "blobs"], dark: [true, false], upper: [true, false], centre: [true, false], flip: [true, false], panels: [true, false],
};
const RANGE: { [K in keyof Made]?: [number, number] } = { hue: [0, 360], spread: [0, 360], sat: [0, 100], deep: [0, 1], gap: [8, 120], edge: [0, 8], bend: [-1, 1] };
const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && v >= lo && v <= hi;
function areaSlots(a: unknown, depth = 0): number[] | undefined { // the slots an arrangement places, or undefined when it is malformed
  const slot = (v: unknown): v is number => isNum(v, 0, 11) && Number.isInteger(v), slots = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.length <= 12 && v.every(slot);
  if (slot(a)) return [a]; if (!a || typeof a !== "object" || depth > 6) return undefined;
  const o = a as Record<string, unknown>;
  if ("ring" in o) return slots(o.ring) && isNum(o.turn, -360, 360) && (o.core === undefined || slot(o.core)) ? [...o.ring, ...(o.core === undefined ? [] : [o.core as number])] : undefined;
  if ("path" in o) return slots(o.path) && isNum(o.wave, -1, 1) && isNum(o.beats, 0, 4) && isNum(o.rise, -1, 1) ? o.path : undefined;
  if ((o.flow !== "row" && o.flow !== "col") || !Array.isArray(o.of) || !o.of.length || o.of.length > 12 || !Array.isArray(o.share) || o.share.length !== o.of.length || !o.share.every((v) => isNum(v, 0.01, 100)) || !isNum(o.drift, -0.5, 0.5) || (o.name !== undefined && !slot(o.name))) return undefined;
  const kids = o.of.map((k) => areaSlots(k, depth + 1)); return kids.every((k) => k !== undefined) ? (kids as number[][]).flat() : undefined;
}
export function cleanMade(v: unknown): Made | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>, at = areaSlots(o.lay)?.sort((a, b) => a - b);
  if (o.v !== 1 || !at || at.some((k, i) => k !== i)) return undefined; // every card once
  if (Object.entries(ONE_OF).some(([k, all]) => !(all as readonly unknown[]).includes(o[k])) || Object.entries(RANGE).some(([k, [lo, hi]]) => !isNum(o[k], lo, hi))) return undefined;
  return o as Made;
}

// ---- learn ----
const nudge = (t: Taste, keys: string[], by: number): Taste => { const o = { ...t }; for (const k of new Set(keys)) o[k] = clamp((o[k] ?? 0) * 0.97 + by, -2, 2); return o; };
const choices = (d: Made) => [...NAMES.filter((k) => typeof d[k] !== "number" || ["spread", "edge", "rough"].includes(k)).map((k) => `${k}:${d[k]}`), ...new Set(layKinds(d.lay).map((k) => `lay:${k === "row" || k === "col" ? "flow" : k}`))];
/** A taste read back from storage: known shape and range only. */
export function cleanTaste(v: unknown): Taste | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const t = Object.fromEntries(Object.entries(v).filter(([k, n]) => /^[a-z]{2,8}:[\w.-]{1,12}$/.test(k) && isNum(n, -2, 2)).slice(0, 200)) as Taste;
  return Object.keys(t).length ? t : undefined;
}
/** The person kept (+1) or rejected (-1) a design: its choices become likelier or rarer. */
export const feedback = (t: Taste, d: Made, sign: 1 | -1): Taste => nudge(t, choices(d), sign * 0.35);
/** Its own review: choices that turn up in clean drafts more than in faulty ones gain a little, the others lose a little. */
export function learnDesigns(t: Taste, all: Tried[]): Taste {
  const ok = all.filter((x) => !x.look.findings.length).length / Math.max(1, all.length), seen = new Map<string, [number, number]>();
  for (const x of all) for (const k of new Set(choices(x.made))) { const v = seen.get(k) ?? [0, 0]; v[0]++; if (!x.look.findings.length) v[1]++; seen.set(k, v); }
  let o = t; for (const [k, [n, c]] of seen) if (n >= 6) o = nudge(o, [k], clamp((c / n - ok) * 0.4, -0.15, 0.15)); return o;
}
