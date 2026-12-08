// The studio icon family: flat, solid shapes in the Whiteboard's four tones and a navy ink, round corners, one small detail
// of white on each. Drawn around (0, 0), about 160 x 130 (x -80..80, y -80..50), the same room as the hand-drawn pictures.
// Any style with a skin draws these; the sketch look keeps its hand-drawn ones (board.ts PICTURES).
import type { Part } from "./shapes";

const IND = "#4f6df5", IND_L = "#dfe5ff", TEAL = "#2fa37b", TEAL_L = "#d6f1e5", AMB = "#e8a23a", AMB_L = "#fdebc8", ROSE = "#e5566d", NAVY = "#1d2a6b", WHITE = "#ffffff";
const f = (d: string, fill: string, color = fill): Part => (fill === "none" ? { d, color } : { d, fill, color }); // "none": a line, no fill
// a rounded rectangle from its top-left corner
const rr = (x: number, y: number, w: number, h: number, r: number) => `M${x + r} ${y} L${x + w - r} ${y} Q${x + w} ${y} ${x + w} ${y + r} L${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y} Z`;
const ring = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
// a gear outline: n teeth between the root and the tip radius
const cog = (cx: number, cy: number, root: number, tip: number, n: number) => {
  const pts: string[] = [];
  for (let i = 0; i < n; i++) for (const [da, r] of [[-0.2, root], [-0.12, tip], [0.12, tip], [0.2, root]] as const) { const a = ((i + 0.5 + da) / n) * Math.PI * 2; pts.push(`${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`); }
  return `M${pts.join(" L")} Z`;
};
const lines = (x: number, y: number, widths: number[], gap: number, color: string): Part[] => widths.map((w, i) => f(rr(x, y + i * gap, w, 7, 3.5), color));

export const STUDIO_ICONS = {
  house: [f("M-72 -16 L0 -78 L72 -16 Z", ROSE), f(rr(-58, -20, 116, 72, 8), AMB_L, AMB), f(rr(-14, 10, 28, 42, 6), NAVY), f(rr(-46, -6, 24, 24, 5), WHITE, IND), f(rr(22, -6, 24, 24, 5), WHITE, IND), f(rr(34, -72, 16, 30, 3), NAVY)],
  server: [f(rr(-62, -78, 124, 38, 10), IND), f(rr(-62, -32, 124, 38, 10), TEAL), f(rr(-62, 14, 124, 38, 10), AMB), ...[-78, -32, 14].flatMap((y) => [f(ring(-40, y + 19, 5), WHITE), f(rr(-22, y + 15, 56, 8, 4), WHITE)]), f(ring(46, -59, 4), AMB_L), f(ring(46, -13, 4), AMB_L), f(ring(46, 33, 4), AMB_L)],
  database: [f("M-56 -52 L-56 36 a56 16 0 0 0 112 0 L56 -52 Z", IND), f(ring(0, -52, 56, 16), IND_L, IND), f("M-56 -12 a56 16 0 0 0 112 0", "none", WHITE), f("M-56 14 a56 16 0 0 0 112 0", "none", WHITE)],
  user: [f(ring(0, -46, 27), AMB), f("M-58 50 Q-58 -12 0 -12 Q58 -12 58 50 Z", IND), f("M-14 -12 L0 6 L14 -12 Z", WHITE)],
  phone: [f(rr(-34, -80, 68, 130, 14), NAVY), f(rr(-27, -66, 54, 90, 6), IND_L), f(rr(-18, -56, 36, 10, 5), IND), f(rr(-18, -38, 26, 8, 4), TEAL), f(rr(-18, -22, 32, 8, 4), AMB), f(ring(0, 38, 6), WHITE)],
  cloud: [f("M-52 38 Q-90 38 -86 4 Q-82 -24 -50 -22 Q-42 -64 0 -62 Q40 -60 46 -28 Q84 -32 84 4 Q82 38 46 38 Z", IND), f("M-8 22 L-8 -4 L-20 -4 L2 -28 L24 -4 L12 -4 L12 22 Z", WHITE)],
  lock: [f("M-36 -20 L-36 -48 a36 36 0 0 1 72 0 L36 -20 L22 -20 L22 -48 a22 22 0 0 0 -44 0 L-22 -20 Z", NAVY), f(rr(-54, -22, 108, 74, 14), AMB), f(ring(0, 6, 10), NAVY), f(rr(-4, 8, 8, 24, 4), NAVY)],
  globe: [f(ring(0, -14, 58), IND), f("M-34 -46 Q-12 -62 8 -50 Q16 -34 -2 -26 Q-24 -24 -34 -46 Z", TEAL), f("M14 4 Q40 -4 48 16 Q42 40 20 36 Q4 22 14 4 Z", TEAL), f(ring(0, -14, 24, 58), "none", WHITE), f("M-58 -14 L58 -14", "none", WHITE)],
  mail: [f(rr(-70, -52, 140, 100, 14), AMB_L, AMB), f("M-70 -40 L0 12 L70 -40 L70 -42 Q70 -52 58 -52 L-58 -52 Q-70 -52 -70 -42 Z", AMB), f("M-62 40 L-20 4 M62 40 L20 4", "none", AMB)],
  clock: [f(ring(0, -14, 58), IND_L, IND), ...[[0, -64, 0, -54], [0, 36, 0, 26], [-58, -14, -48, -14], [48, -14, 58, -14]].map(([a, b, c, d]) => f(`M${a} ${b} L${c} ${d}`, "none", IND)), f("M0 -14 L0 -48", "none", NAVY), f("M0 -14 L26 2", "none", ROSE), f(ring(0, -14, 6), NAVY)],
  document: [f(rr(-48, -80, 96, 128, 10), IND_L, IND), f("M18 -80 L48 -50 L24 -50 Q18 -50 18 -56 Z", IND), ...lines(-30, -36, [60, 48, 60, 36], 18, IND)],
  search: [f(ring(-12, -26, 38), IND_L, IND), f(ring(-12, -26, 26), WHITE, IND_L), f("M16 2 L28 -10 L62 26 Q68 36 58 42 Q52 46 46 40 Z", NAVY), f("M-30 -40 Q-22 -50 -8 -48", "none", WHITE)],
  gear: [f(cog(0, -14, 40, 56, 8), TEAL), f(ring(0, -14, 22), WHITE, TEAL_L), f(ring(0, -14, 9), TEAL)],
  code: [f(rr(-72, -62, 144, 106, 14), NAVY), f("M-30 -38 L-56 -14 L-30 10 L-22 2 L-40 -14 L-22 -30 Z", TEAL), f("M30 -38 L56 -14 L30 10 L22 2 L40 -14 L22 -30 Z", TEAL), f("M6 -42 L18 -42 L-6 14 L-18 14 Z", AMB)],
  robot: [f("M0 -62 L0 -78", "none", NAVY), f(ring(0, -82, 6), ROSE), f(rr(-62, -40, 12, 32, 6), AMB), f(rr(50, -40, 12, 32, 6), AMB), f(rr(-52, -62, 104, 78, 22), IND), f(ring(-20, -28, 11), WHITE), f(ring(20, -28, 11), WHITE), f(ring(-20, -28, 4), NAVY), f(ring(20, -28, 4), NAVY), f(rr(-22, -4, 44, 8, 4), WHITE), f(rr(-34, 22, 68, 28, 10), NAVY)],
  chart: [f(rr(-58, -8, 26, 58, 6), IND), f(rr(-22, -42, 26, 92, 6), TEAL), f(rr(14, -24, 26, 74, 6), AMB), f(rr(-70, 52, 140, 6, 3), NAVY), f("M-62 -44 L-26 -66 L6 -40 L56 -76", "none", ROSE), f(ring(56, -76, 6), ROSE)],
  // more: names the lesson can ask for beside the sixteen above
  rocket: [f("M-28 -2 L-54 26 L-26 20 Z", ROSE), f("M28 -2 L54 26 L26 20 Z", ROSE), f("M-10 16 Q0 62 10 16 Z", AMB), f("M0 -82 Q38 -48 28 14 L-28 14 Q-38 -48 0 -82 Z", IND_L, IND), f(ring(0, -38, 13), WHITE, IND), f(ring(0, -38, 6), IND), f("M-28 14 L28 14 L22 24 L-22 24 Z", NAVY)],
  shield: [f("M0 -80 L56 -58 Q58 12 0 54 Q-58 12 -56 -58 Z", TEAL), f("M0 -62 L40 -46 Q42 4 0 36 Z", TEAL_L), f("M-26 -12 L-16 -22 L-6 -12 L22 -42 L32 -32 L-6 8 Z", WHITE)],
  bolt: [f("M16 -82 L-40 -2 L-6 -2 L-22 52 L44 -32 L8 -32 Z", AMB), f("M16 -82 L2 -52 L14 -52 Z", AMB_L)],
  key: [f(rr(-6, -34, 82, 14, 7), AMB), f(rr(52, -22, 10, 24, 3), AMB), f(rr(36, -22, 10, 16, 3), AMB), f(ring(-30, -28, 34), AMB), f(ring(-30, -28, 12), WHITE, AMB_L)],
  bell: [f("M0 -72 Q-46 -68 -46 -22 L-46 6 L-62 26 L62 26 L46 6 L46 -22 Q46 -68 0 -72 Z", AMB), f(ring(0, -80, 7), NAVY), f(ring(0, 38, 12), NAVY), f("M-28 -30 Q-28 -52 -8 -58", "none", AMB_L)],
  target: [f(ring(0, -14, 62), ROSE), f(ring(0, -14, 44), WHITE), f(ring(0, -14, 28), ROSE), f(ring(0, -14, 11), WHITE), f("M4 -18 L52 -68", "none", NAVY), f("M52 -68 L44 -76 L60 -76 L60 -60 Z", NAVY)],
  book: [f("M-66 -62 Q-22 -72 0 -52 Q22 -72 66 -62 L66 38 Q22 28 0 48 Q-22 28 -66 38 Z", IND), f("M0 -52 L0 48", "none", WHITE), ...lines(-52, -42, [38, 30, 38, 24], 16, WHITE), ...lines(14, -42, [38, 30, 38, 24], 16, IND_L)],
  chip: [...[-34, -8, 18].flatMap((o) => [f(rr(-60, o, 18, 8, 3), NAVY), f(rr(42, o, 18, 8, 3), NAVY), f(rr(o, -62, 8, 18, 3), NAVY), f(rr(o, 28, 8, 18, 3), NAVY)]), f(rr(-44, -46, 88, 88, 14), NAVY), f(rr(-26, -28, 52, 52, 8), TEAL), f(ring(0, -2, 10), WHITE)],
} satisfies Record<string, Part[]>;
export type StudioName = keyof typeof STUDIO_ICONS;
export const MORE_ICONS = ["rocket", "shield", "bolt", "key", "bell", "target", "book", "chip"] as const;
