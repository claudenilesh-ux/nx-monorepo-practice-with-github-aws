// The stage behind a Spotlight or card page (glow / wash), shared by the web renderer (canvas-web frame.ts) and the
// native board, so both draw the same light from the same accent.
const hsl = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16), [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l * 100];
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, (d / (1 - Math.abs(2 * l - 1))) * 100, l * 100];
};
// the stage's colours from one accent: [top, floor, blob, blob, blob]. Soft: saturation <= 70, lightness 82-97,
// hues within 40 degrees of the accent (a grey accent gives a grey stage)
// scene: the page's number: each scene's floor leans a little warmer or cooler, so a change of scene is felt
// dark: a night stage (Creative's navy and charcoal): the paper's own hue at lightness 8-22, the blobs a deep accent glow
export function stageColors(accent: string, scene = 0, dark?: string): string[] {
  const [h, sat] = hsl(accent), s = Math.min(70, sat), c = (dh: number, ss: number, l: number, hue = h) => `hsl(${Math.round((hue + dh + 360) % 360)} ${Math.round(ss)}% ${l}%)`;
  if (dark) { const [ph, ps, pl] = hsl(dark); return [c(0, ps, pl, ph), c([0, 8, -8, 14][scene % 4], ps, pl + 6, ph), c(-30, s * 0.7, 22), c(20, s * 0.8, 20), c(0, s, 26)]; }
  return [c(0, s * 0.25, 97), c(10 + [0, 15, -15, 25][scene % 4], s * 0.75, 88), c(-40, s * 0.6, 86), c(25, s * 0.8, 84), c(0, s, 82)];
}
// [x, y, radius] of the blobs as shares of the page (each scene mirrors them its own way, and they drift slowly); the doodles as cubic paths in 0-1 page units (a loop each)
export const STAGE_BLOBS = [[0.1, 0.18, 0.55], [0.92, 0.78, 0.6], [0.78, 0.08, 0.4]];
export const STAGE_DOODLES = [[[-0.05, 0.3], [0.25, 0.22], [0.3, 0.52], [0.14, 0.48], [0, 0.45], [0.06, 0.66], [0.22, 0.7]], [[1.05, 0.62], [0.78, 0.66], [0.72, 0.92], [0.86, 0.9], [1, 0.88], [0.95, 0.74], [0.8, 0.8]]];
