// V3.06 stage 1: how a scene of a clip story is arranged. The object fills the scene without a card; where it stands, where
// the words go and what is behind it are worked out for each scene from its own number (`lay`, saved with the scene, so
// moving or adding scenes never rearranges the others).
import { HEAVY_EM, fitted, headWidth, headline, isDark, panel, sceneCode, shape, text, type Item, type PicPart } from "./board";
import { clipPalette, deeper, inkOn, mixed } from "./clip";
import { fitWidget } from "./reel";
import { picSpot, stageGround, stageOf, type castOf } from "./stage-scene";
import type { Icon, Shot } from "./shapes";

type SceneItem = Extract<Item, { type: "scene" }>;
export const ARRANGEMENTS = 5;
/** The number a story gives its n-th scene: neighbours never share an arrangement. */
export const layFor = (seed: number, n: number) => { const step = 2 + (seed % 2), r = Math.imul(seed + 7, 2654435761) >>> 0; return ((r + n * step) % ARRANGEMENTS) + ARRANGEMENTS * ((Math.imul(r ^ (n + 1), 1597334677) >>> 0) % 2000) + (n && n % 4 === 3 ? 10000 : 0); }; // 10000: every fourth scene turns the colours round
/** A clip's page: the whole video frame. */
export const clipPage = (layout?: string) => { const [w, h] = layout === "portrait" ? [900, 1600] : layout === "landscape" ? [1600, 900] : [900, 900]; return { w, h, foot: Math.round(h * 0.79), slots: [{ x: w / 2, y: h / 2, w, h }] }; };

// top: the words over the object; foot: under it; side: beside it, or from its edge; full: as large as the page allows; path: at the end of a way
type Place = { head: [x: number, top: number, w: number, h: number]; left?: boolean; thing: [x: number, y: number, size: number] }; // shares of the page; size: of its short side
const TALL: Place[] = [
  { head: [0.06, 0.08, 0.88, 0.19], thing: [0.5, 0.54, 0.86] }, { head: [0.06, 0.575, 0.88, 0.19], thing: [0.5, 0.32, 0.84] },
  { head: [0.07, 0.09, 0.78, 0.22], left: true, thing: [0.53, 0.555, 0.9] }, { head: [0.07, 0.07, 0.86, 0.13], left: true, thing: [0.5, 0.505, 0.98] },
  { head: [0.07, 0.545, 0.86, 0.22], left: true, thing: [0.62, 0.3, 0.66] }];
const WIDE: Place[] = [
  { head: [0.08, 0.06, 0.84, 0.17], thing: [0.5, 0.515, 0.54] }, { head: [0.08, 0.6, 0.84, 0.17], thing: [0.5, 0.315, 0.54] },
  { head: [0.06, 0.22, 0.42, 0.42], left: true, thing: [0.73, 0.42, 0.74] }, { head: [0.53, 0.24, 0.42, 0.4], left: true, thing: [0.27, 0.42, 0.78] },
  { head: [0.06, 0.4, 0.46, 0.36], left: true, thing: [0.78, 0.34, 0.54] }];
const SQUARE: Place[] = [
  { head: [0.06, 0.05, 0.88, 0.17], thing: [0.5, 0.51, 0.54] }, { head: [0.06, 0.6, 0.88, 0.17], thing: [0.5, 0.315, 0.54] },
  { head: [0.06, 0.07, 0.46, 0.4], left: true, thing: [0.71, 0.45, 0.54] }, { head: [0.06, 0.05, 0.88, 0.12], left: true, thing: [0.5, 0.49, 0.6] },
  { head: [0.06, 0.51, 0.62, 0.26], left: true, thing: [0.73, 0.27, 0.46] }];

// the headline as large as its room allows, in one to three lines, with a number under it when the scene has one
function words(item: SceneItem, [x, top, w, h]: number[], left: boolean, ink: string, glow: string, number?: { value: string; label?: string }): Icon[] {
  const out: Icon[] = [], muted = mixed(ink, glow, 0.35), mid = left ? x : x + w / 2;
  let y = top, room = h;
  if (item.kicker) { const s = Math.min(26, w / (item.kicker.length * 0.62)); out.push(text(item.kicker.toUpperCase(), mid, y + s, s, muted, w, left, true)); y += s * 1.9; room -= s * 1.9; }
  const ws = item.head.split(" "), part = number ? 0.52 : 1;
  const lines = (n: number) => { const all = item.head.length / n, rows: string[] = [""]; for (const word of ws) { const row = rows[rows.length - 1]; if (row && rows.length < n && row.length + word.length / 2 > all) rows.push(word); else rows[rows.length - 1] = row ? `${row} ${word}` : word; } return rows; };
  const best = [1, 2, 3].map((n) => { const rows = lines(n), s = Math.min(120, (room * part) / (rows.length * 1.16), ...rows.map((r) => (100 * w) / headWidth(r, 100))); return { rows, s }; }).sort((a, b) => b.s - a.s)[0];
  for (const r of best.rows) { y += best.s; out.push(...headline(r, mid, y, best.s, w, { center: !left, accent: item.green, ink, hi: glow })); y += best.s * 0.16; }
  if (number) { const s = Math.min(room * 0.34, w / (number.value.length * HEAVY_EM)); y += s * 1.02; out.push(...headline(number.value, mid, y, s, w, { center: !left, ink: glow, hi: glow })); if (number.label) out.push(text(number.label.toUpperCase(), mid, y + 34, 22, muted, w, left, true)); }
  return out;
}

// what stands behind the object: always another shape or place, in the page's own tint
const round = (r: number) => `M${-r} 0 a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
function behind(kind: number, x: number, y: number, size: number, turn: number, paper: string): Icon[] {
  const soft = deeper(paper, 0.2), r = size / 2, part = (d: string, line = false): Icon => shape(x, y, line ? { d, color: soft, raw: true, pen: { width: Math.max(5, size * 0.018) } } : { d, color: soft, fill: soft, raw: true });
  if (kind === 1) { const c = Math.cos(turn), s = Math.sin(turn), at = (px: number, py: number) => `${(px * c - py * s).toFixed(1)} ${(px * s + py * c).toFixed(1)}`, q = r * 0.84; return [part(`M${at(-q, -q * 0.7)} Q${at(-q, -q)} ${at(-q * 0.7, -q)} L${at(q * 0.7, -q)} Q${at(q, -q)} ${at(q, -q * 0.7)} L${at(q, q * 0.7)} Q${at(q, q)} ${at(q * 0.7, q)} L${at(-q * 0.7, q)} Q${at(-q, q)} ${at(-q, q * 0.7)} Z`)]; }
  if (kind === 2) return [part(round(r * 0.97), true), part(round(r * 0.8))];
  if (kind === 3) { const q = r * 0.82; return [part(`M${-q} ${r * 0.94} L${-q} ${-r * 0.1} Q${-q} ${-r * 0.94} 0 ${-r * 0.94} Q${q} ${-r * 0.94} ${q} ${-r * 0.1} L${q} ${r * 0.94} Z`)]; }
  return [part(round(r * 0.96))];
}

/** The closing line: said large where the captions were. */
export function clipFoot(value: string, shot: Shot, clip: number): Icon[] {
  const W = shot.w as number, H = shot.h as number, s0 = Math.min(W, H) * 0.062, ws = value.split(" "), ink = inkOn(shot.paper ?? "#ffffff"), room = W * 0.88;
  const cut = headWidth(value, s0) <= room ? ws.length : ws.reduce((best, _, i) => (i && Math.abs(ws.slice(0, i).join(" ").length - ws.slice(i).join(" ").length) < Math.abs(ws.slice(0, best).join(" ").length - ws.slice(best).join(" ").length) ? i : best), 1);
  const rows = [ws.slice(0, cut).join(" "), ws.slice(cut).join(" ")].filter(Boolean), s = Math.min(s0, ...rows.map((r) => (s0 * room) / headWidth(r, s0)));
  return rows.flatMap((r, i) => headline(r, W / 2, H * 0.895 + s * 0.35 + (i - (rows.length - 1) / 2) * s * 1.22, s, room, { center: true, ink, hi: shot.glow ?? clipPalette(clip, false).glow }));
}

// a scene with a place or people: the stage is the whole page, the words stand in the haze at its top, and the AI's own drawing stands in it
function stagedScene(item: SceneItem, page: Parameters<typeof clipScene>[1]): Icon[] {
  const lay = item.lay ?? layFor(page.clip, page.shot.chapter - 1), W = page.shot.w as number, H = page.shot.h as number, stage = stageOf(item.stage as NonNullable<SceneItem["stage"]>, { seed: page.clip, dice: Math.floor(lay / ARRANGEMENTS) % 2000, pic: !!item.pic, cast: page.cast });
  const { paper } = stageGround(stage), glow = clipPalette(page.clip, (page.clip % 3 === 2) !== stage.night).glow, ink = inkOn(paper), tall = H > W * 1.2; page.shot.paper = paper; page.shot.glow = glow;
  const out: Icon[] = [shape(0, 0, { d: `M0 0 H${W} V${H} H0 Z`, anim: stage })];
  if (item.pic) { page.pics.set(item.id, item.pic); const at = picSpot(stage, W, H); out.push({ ...fitted(item.pic, at.x, at.y, at.size), pic: true }); }
  const number = item.widget?.kind === "number" ? item.widget : undefined;
  out.push(...words(item, [0.06 * W, 0.045 * H, 0.88 * W, (tall ? 0.15 : 0.17) * H], false, ink, glow, number)); return out;
}

export function clipScene(item: SceneItem, page: { shot: Shot; clip: number; pics: Map<string, PicPart[]>; cast: ReturnType<typeof castOf> }): Icon[] {
  if (item.stage) return stagedScene(item, page);
  const lay = item.lay ?? layFor(page.clip, page.shot.chapter - 1), kind = lay % ARRANGEMENTS, dice = Math.floor(lay / ARRANGEMENTS) % 2000, { paper, glow } = clipPalette(page.clip, lay >= 10000), ink = inkOn(paper);
  page.shot.paper = paper; page.shot.glow = glow;
  const W = page.shot.w as number, H = page.shot.h as number, short = Math.min(W, H), at = (H > W * 1.2 ? TALL : W > H * 1.2 ? WIDE : SQUARE)[kind], jit = (n: number, by: number) => ((((dice * (n * 2 + 7)) % 101) / 100 - 0.5) * 2 * by);
  const number = item.widget?.kind === "number" ? item.widget : undefined, other = item.widget && !number ? item.widget : undefined, has = item.pic || item.anim;
  const size = at.thing[2] * short * (1 + jit(1, 0.02) - 0.02), x = Math.min(W - size / 2, Math.max(size / 2, at.thing[0] * W + jit(2, 0.02) * W)), y = at.thing[1] * H, head = [at.head[0] * W, at.head[1] * H, at.head[2] * W, at.head[3] * H], out: Icon[] = [];
  if (item.pic) page.pics.set(item.id, item.pic);
  if (kind === 4 && has) { const x0 = Math.max(24, x - size * 0.5 - W * 0.24), y0 = y + size * 0.34; out.push(shape(0, 0, { d: `M${x0.toFixed(1)} ${y0.toFixed(1)} Q${(x0 + W * 0.02).toFixed(1)} ${(y - size * 0.3).toFixed(1)} ${(x - size * 0.44).toFixed(1)} ${(y - size * 0.12).toFixed(1)}`, color: mixed(paper, glow, 0.5), pen: { width: 5, dash: "dotted" } }), shape(x0, y0, { d: round(13), color: glow, fill: glow, raw: true })); }
  if (item.pic) out.push(...behind(dice % 4, x + jit(3, 0.03) * size, y + jit(4, 0.02) * size, size, jit(5, 0.35), paper), { ...fitted(item.pic, x, y, size * 0.86), pic: true });
  else if (item.anim) { // a moving diagram: straight on a light page; on a dark one it keeps a light ground of its own
    const aw = Math.min(W * 0.8, size * 0.95), ah = (aw * 164) / 228, ax = Math.min(W - aw / 2 - 8, Math.max(aw / 2 + 8, x));
    if (isDark(paper)) out.push(shape(ax, y, { d: panel(aw, ah, 60), color: "#f3f1ea", fill: "#f3f1ea", raw: true }));
    out.push(shape(ax, y, { d: `M${-aw / 2 + 14} ${-ah / 2 + 12} H${aw / 2 - 14} V${ah / 2 - 12} H${-aw / 2 + 14} Z`, anim: item.anim }));
  } else if (other) { // code, a list, a chart of steps: its colours are made for a light ground
    const ww = Math.min(W * 0.92, size * 1.3), wh = size * (H > W ? 0.9 : 0.98), wx = Math.min(W - ww / 2 - 8, Math.max(ww / 2 + 8, x)), pad = other.kind === "code" ? 0 : 28;
    if (pad) out.push(shape(wx, y, { d: panel(ww, wh, 44), color: isDark(paper) ? "#f3f1ea" : mixed(paper, "#ffffff", 0.6), fill: isDark(paper) ? "#f3f1ea" : mixed(paper, "#ffffff", 0.6), raw: true }));
    out.push(...fitWidget(other, wx, y - wh / 2 + pad, ww - 2 * pad, wh - 2 * pad, sceneCode(item.id)));
  } else if (number) { // the number is the object
    const s = Math.min(size * 0.42, (W * 0.88) / (number.value.length * HEAVY_EM)), nx = W / 2 + (W > H * 1.2 ? x - W / 2 : 0), room = W > H * 1.2 ? size * 1.1 : W * 0.9;
    out.push(...headline(number.value, nx, y + s * 0.3, Math.min(s, (s * room) / headWidth(number.value, s)), room, { center: true, ink: glow, hi: glow }));
    if (number.label) out.push(text(number.label.toUpperCase(), nx, y + s * 0.3 + 56, 28, mixed(ink, glow, 0.35), room, false, true));
  }
  const back = item.again && item.again !== item.id ? page.pics.get(item.again) : undefined; // an object from an earlier scene comes back, small, beside this one
  if (back) { const s = size * 0.3, bx = Math.max(s / 2 + 14, x - size * 0.42), by = y + size * 0.38; out.push(shape(bx, by, { d: round(s / 2), color: paper, fill: paper, raw: true, pen: { width: 10 } }), shape(bx, by, { d: round(s / 2 - 4), color: deeper(paper, 0.1), fill: deeper(paper, 0.1), raw: true }), fitted(back, bx, by, s * 0.68)); } // on a badge of its own, so it reads as one thing in front
  out.push(...words(item, head, !!at.left, ink, glow, has ? number : undefined));
  return out;
}
