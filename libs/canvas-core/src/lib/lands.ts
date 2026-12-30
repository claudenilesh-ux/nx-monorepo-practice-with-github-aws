// V3.07 stage 1: places out in the wild for a stage (stage-scene.ts), in the units of staging.ts: 2400 wide with room to
// spare on both sides, the ground begins at FLOOR. A land brings its own sky and ground colours, mixed with the story's, so
// the haze behind the headline and the ground under the captions belong to the same picture.
import { isDark, mixed } from "./colour";
import { FLOOR, WIDE, type Brush, type Tones } from "./staging";

type Paint = { sky: string; low: string; far: string; near: string; ground: string; ground2: string };
const PAINT = {
  desert: [{ sky: "#ffe6c4", low: "#f7b27a", far: "#d98a62", near: "#dd8f58", ground: "#eab07c", ground2: "#d68f5c" }, { sky: "#33265c", low: "#e2835a", far: "#7d3b5c", near: "#a04f4c", ground: "#a85f49", ground2: "#7a3f45" }],
  snow: [{ sky: "#dfe9f8", low: "#f9ddd4", far: "#a9badb", near: "#cfdaee", ground: "#f3f6fd", ground2: "#d3def1" }, { sky: "#1c2a52", low: "#6a70a6", far: "#3f4f80", near: "#5f70a0", ground: "#8b9bc6", ground2: "#6474a6" }],
  woods: [{ sky: "#e8f1e0", low: "#ffe9c6", far: "#b3cdab", near: "#98bb8c", ground: "#a9c58a", ground2: "#86ab6e" }, { sky: "#16283a", low: "#41646a", far: "#24444c", near: "#2a5049", ground: "#35574c", ground2: "#26423a" }],
  jungle: [{ sky: "#e4f2da", low: "#c3e6c4", far: "#8fc7a4", near: "#6fb088", ground: "#7db36d", ground2: "#568f59" }, { sky: "#10314a", low: "#1f6a66", far: "#1d5a54", near: "#17494a", ground: "#1f504b", ground2: "#143a3c" }],
  meadow: [{ sky: "#fff0d9", low: "#ffd0a0", far: "#c99ab8", near: "#9f7fb8", ground: "#d3b69c", ground2: "#b99a8c" }, { sky: "#2a2450", low: "#8f5d8e", far: "#5a4480", near: "#4a3a72", ground: "#6b5464", ground2: "#544150" }],
  rooftop: [{ sky: "#deecf8", low: "#ffe5d2", far: "#b9cfe2", near: "#9db4cf", ground: "#d2ab96", ground2: "#b88d7a" }, { sky: "#171f4a", low: "#5f4f92", far: "#2b2f66", near: "#1e2150", ground: "#5c4569", ground2: "#43304f" }],
} satisfies Record<string, [Paint, Paint]>;
export type LandName = keyof typeof PAINT;
export const LAND_NAMES = Object.keys(PAINT) as LandName[];
export const isLand = (n: string): n is LandName => (LAND_NAMES as string[]).includes(n);
/** The story's colours, out in this land. */
export const landTones = (name: LandName, T: Tones): Tones => { const p = PAINT[name][isDark(T.wall) ? 1 : 0], m = (own: string, c: string) => mixed(own, c, 0.82); return { ...T, wall: m(T.wall, p.sky), wall2: m(T.wall2, mixed(p.sky, p.low, 0.3)), floor: m(T.floor, p.ground), floor2: m(T.floor2, p.ground2) }; };

const L = -900, W = WIDE + 1800, R = L + W, UP = -2300, DOWN = 1100;
const some = (n: number) => { const x = Math.sin(n * 91.7 + 4.1) * 43758.5453; return x - Math.floor(x); };
const hills = (b: Brush, y: number, amp: number, seed: number, col: string, step = 420) => { let d = `M${L} 0V${y}`, x = L; for (let i = 0; x < R; i++) { const p = y - amp * some(seed + i); d += `Q${x + step * 0.25} ${p.toFixed(1)} ${x + step / 2} ${p.toFixed(1)}T${(x += step)} ${(y - amp * 0.35 * some(seed + i + 50)).toFixed(1)}`; } b.p(`${d}V0Z`, col); };
const orb = (b: Brush, x: number, y: number, r: number, night: boolean) => { b.o(x, y, r * 1.75, night ? "rgba(255,240,200,0.14)" : "rgba(255,250,226,0.5)"); b.o(x, y, r, night ? "#fff0c4" : "#fff7de"); if (night) { b.o(x - r * 0.3, y - r * 0.2, r * 0.17, "#ecd79c"); b.o(x + r * 0.3, y + r * 0.3, r * 0.24, "#ecd79c"); } };
const frond = (b: Brush, x: number, y: number, s: number, rot: number, col: string, vein: string) => b.at(x, y, () => { for (let i = 1; i < 10; i++) for (const k of [-1, 1]) b.at(0, -i * 30, () => b.p("M0 0C24 -8 62 -30 84 -66C44 -62 10 -38 0 0Z", col), 1 - i * 0.055, 0.12, k < 0); b.l("M0 20C-4 -100 4 -200 0 -286", vein, 5); }, s, rot);
const blade = (b: Brush, x: number, y: number, s: number, rot: number, col: string, lit: string) => b.at(x, y, () => { b.p("M0 0C-54 -110 -44 -260 6 -360C52 -250 56 -110 0 0Z", col); b.p("M0 0C4 -120 4 -260 6 -360C52 -250 56 -110 0 0Z", lit); }, s, rot);
const fir = (b: Brush, x: number, y: number, s: number, col: string, cap: string) => b.at(x, y, () => { b.b(-9, -20, 18, 34, 2, "#6a4a44"); for (let i = 0; i < 4; i++) { const w = 84 - i * 15, q = -14 - i * 54; b.p(`M${-w} ${q}L0 ${q - 104}L${w} ${q}Q0 ${q + 16} ${-w} ${q}Z`, col); b.p(`M${-w * 0.5} ${q - 50}L0 ${q - 104}L${w * 0.5} ${q - 50}Q${w * 0.2} ${q - 64} 0 ${q - 46}Q${-w * 0.2} ${q - 64} ${-w * 0.5} ${q - 50}Z`, cap); } }, s);

const DRAW: Record<LandName, (b: Brush, p: Paint, n: number, night: boolean) => void> = {
  desert: (b, p, n) => {
    const shade = mixed(p.far, "#4a1f4a", 0.35); for (const [k, s] of [[some(n) * 900 + 250, 1.5], [some(n) * 900 + 620, 0.95], [some(n + 1) * 500 + 1800, 1.2]]) { b.p(`M${k - 190 * s} -160L${k} ${-170 - 210 * s}L${k + 190 * s} -160Z`, mixed(p.far, "#ffd9a8", 0.25)); b.p(`M${k} ${-170 - 210 * s}L${k + 190 * s} -160L${k + 40 * s} -160Z`, shade); }
    hills(b, -200, 110, n + 9, p.near, 600);
  },
  snow: (b, p, n, night) => {
    hills(b, -230, 90, n + 9, p.near); const wall = ["#c9574a", "#e0a24a", "#4f8a8b", "#a8577a", "#5b7fb0"];
    for (let i = 0; i < 9; i++) { const x = L + 220 + i * 470 + some(n + i) * 160, s = 1.35 + some(n + i * 3) * 0.5, c = mixed(wall[(i + n) % 5], "#1c2a52", night ? 0.4 : 0); b.at(x, FLOOR + 4, () => { b.b(30, -168, 18, 50, 2, "#7a5a5a"); b.b(26, -172, 26, 9, 4, "#fbfcff"); b.b(-52, -92, 104, 96, 3, c); b.p("M-68 -86L0 -156L68 -86L54 -78L0 -134L-54 -78Z", "#fbfcff"); b.p("M-54 -84L0 -138L54 -84Z", c); for (const q of [-34, 10]) { b.b(q, -62, 24, 28, 3, "#ffe3a0"); b.b(q + 11, -62, 3, 28, 0, c); } }, s); }
  },
  woods: (b, p, n) => { hills(b, -220, 120, n + 9, p.near, 340); for (let i = 0; i < 12; i++) { const x = L + i * 360 + some(n + i) * 200; b.o(x, -330 - some(n + i * 3) * 160, 150 + some(i) * 60, mixed(p.near, p.far, 0.45), 190); } },
  jungle: (b, p, n) => { for (let i = 0; i < 15; i++) frond(b, L + i * 300 + some(n + i) * 160, -60, 1.6 + some(n + i * 3) * 1.1, (some(n + i * 5) - 0.5) * 0.7, i % 2 ? p.near : p.far, mixed(p.far, "#0d2a35", 0.35)); hills(b, -170, 60, n + 9, p.near); },
  meadow: (b, p, n, night) => {
    const a = night ? "#5a478c" : "#8f6fc0", z = night ? "#43356e" : "#6f4fa6"; b.b(L, -270, W, 290, 0, b.shade(0, -270, 0, 20, a, z)); // rows of lavender that meet at the far end
    for (let i = -14; i < 30; i++) { const x = 80 + i * 180, v = 1200 + (x - 1200) * 0.42; b.l(`M${v} -266L${x} 20`, mixed(z, "#24163a", 0.25), 12); b.l(`M${v + 32} -266L${x + 76} 20`, mixed(a, "#ffffff", 0.32), 17); }
    for (let i = 0; i < 5; i++) b.at(L + 300 + i * 860 + some(n + i) * 400, -262, () => { for (const [q, s] of [[0, 1], [44, 0.8], [80, 0.62]]) b.at(q, 0, () => b.p("M0 6C-20 -20 -14 -90 0 -124C14 -90 20 -20 0 6Z", night ? "#2b4a4a" : "#3f6a55"), s * 1.6); });
  },
  rooftop: (b, p, n, night) => {
    for (const [k, tall, col, win] of [[0, 560, p.far, night ? "#6c6aa8" : "#dbe8f3"], [40, 400, p.near, night ? "#ffcf6b" : "#c9dbea"]] as [number, number, string, string][]) for (let i = 0, x = L; x < R; i++) { const w = 170 + some(n + k + i) * 130, h = tall * (0.5 + 0.6 * some(n + k + i * 5)); b.b(x, -200 - h, w + 4, h + 100, 0, col); for (let r = 0; r < Math.floor(h / 56) - 1; r++) for (let q = 0; q < Math.floor(w / 50); q++) if (some(i * 31 + r * 7 + q + n + k) > 0.5) b.b(x + 18 + q * 46, -170 - h + r * 54, 20, 28, 3, win); x += w; }
  },
};
const ON: Record<LandName, (b: Brush, p: Paint, n: number, night: boolean) => void> = { // what is on the ground itself
  desert: (b, p, n) => { for (let i = 0; i < 9; i++) b.l(`M${L} ${-70 + i * 88}C${-100} ${-120 + i * 90} ${900 + some(n + i) * 500} ${-20 + i * 88} ${R} ${-90 + i * 90}`, mixed(p.ground2, p.ground, 0.35), 6); for (let i = 0; i < 3; i++) b.at(L + 700 + i * 1150 + some(n + i) * 500, -90, () => { const C = "#5f8f6a", D = "#4a7558"; b.b(-20, -190, 40, 196, 20, C); b.b(2, -190, 18, 196, 9, D); b.l("M0 -70H-54V-130", C, 28); b.l("M0 -96H52V-160", D, 26); }, 1.15); },
  snow: (b, p, n) => { for (let i = 0; i < 10; i++) b.o(L + i * 450 + some(n + i) * 200, 40 + (i % 3) * 200, 300, mixed(p.ground, p.ground2, 0.5), 22); for (let i = 0; i < 7; i++) fir(b, L + 180 + i * 620 + some(n + i * 3) * 260, -100, 1.5 + some(n + i) * 0.7, "#2f6a63", "#fbfcff"); },
  woods: (b, p, n, night) => {
    for (let i = 0; i < 11; i++) { const x = L + 120 + i * 390 + some(n + i) * 220, t = 34 + some(n + i * 3) * 34, e = -110 + some(n + i * 5) * 50, pale = night ? "#8b93a8" : "#f4efee"; b.o(x, e, t * 1.2, mixed(p.ground2, "#24163a", 0.2), t * 0.2); b.b(x - t / 2, UP, t, e - UP, 2, pale); b.b(x + t * 0.16, UP, t * 0.34, e - UP, 0, mixed(pale, "#7a6a90", 0.4)); for (let q = 0; q < 12; q++) { const y = e - 60 - q * 100 - some(i * 9 + q) * 50, l = t * (0.25 + 0.4 * some(i + q * 5)), s = some(i * 7 + q) > 0.5 ? 1 : -1; b.p(`M${x + (s * t) / 2} ${y}L${x + s * (t / 2 - l)} ${y + 5}L${x + (s * t) / 2} ${y + 13}Z`, "#4a4058"); } }
    for (let i = 0; i < 40; i++) { const x = L + some(n + i) * W, y = i % 3 ? 260 + some(i + 70) * 340 : -120 + some(i + 70) * 60; b.at(x, y, () => { if (i % 4) b.l("M-10 0L-16 -28M0 0V-36M10 0L17 -26", mixed(p.ground2, "#1f4a34", 0.3), 6); else { b.b(-5, -24, 10, 26, 4, "#f3e6d2"); b.p("M-24 -20C-24 -50 24 -50 24 -20Z", "#d2544a"); b.o(-7, -34, 3.6, "#fff6ea"); b.o(8, -30, 3, "#fff6ea"); } }, y > 0 ? 1.5 : 1); }
  },
  jungle: (b, p, n) => { for (let i = 0; i < 15; i++) { const x = L + i * 300 + some(n + i) * 160; blade(b, x, 640 + some(n + i * 3) * 120, 0.75 + some(n + i * 7) * 0.3, (some(n + i * 5) - 0.5) * 0.7, mixed(p.ground2, "#0d2a35", 0.35), mixed(p.ground2, "#0d2a35", 0.1)); } for (let i = 0; i < 9; i++) b.at(L + 200 + i * 480 + some(n + i) * 200, -100, () => { for (const r of [-0.9, -0.45, 0, 0.45, 0.9]) b.at(0, 0, () => blade(b, 0, 0, 0.42, r, p.near, mixed(p.near, "#ffffff", 0.14))); }); },
  meadow: (b, p) => { b.b(L, 6, W, 22, 0, "#7f9a5a"); for (let i = 0; i < 90; i++) b.p(`M${L + i * 47} 22l10 -36l12 36Z`, i % 3 ? "#8fae62" : "#6d8a4c"); for (let i = 0; i < 14; i++) b.b(L + i * 320, 430, 180, 18, 6, mixed(p.ground, "#ffffff", 0.45)); },
  rooftop: (b, p, n) => { b.b(L, -210, W, 70, 0, mixed(p.ground2, "#24163a", 0.2)); b.b(L, -230, W, 30, 6, mixed(p.ground, "#ffffff", 0.2)); for (let r = 0; r < 9; r++) { b.b(L, -140 + r * 110, W, 5, 0, mixed(p.ground2, p.ground, 0.4)); for (let i = 0; i < 15; i++) b.b(L + i * 290 + (r % 2) * 145, -140 + r * 110, 5, 110, 0, mixed(p.ground2, p.ground, 0.4)); } for (let i = 0; i < 3; i++) { const x = L + 500 + i * 1300 + some(n + i) * 500, c = mixed(p.ground2, "#24163a", 0.32); b.b(x, -420, 150, 230, 6, c); b.b(x - 12, -440, 174, 34, 6, mixed(c, "#ffffff", 0.15)); for (let q = 0; q < 2; q++) b.b(x + 26 + q * 60, -480, 34, 44, 6, "#b0705a"); } },
};
/** The land, the same every frame. T: from landTones. */
export function land(b: Brush, name: LandName, T: Tones, d: { seed: number }) {
  const night = isDark(T.wall), p = PAINT[name][night ? 1 : 0], n = d.seed % 997, sun = 350 + some(n + 3) * 1700;
  b.b(L, UP, W, FLOOR - UP, 0, b.shade(0, -1100, 0, FLOOR, T.wall, p.low)); if (night) for (let i = 0; i < 90; i++) b.o(L + some(i * 3) * W, -1500 + 1150 * some(i * 7), 2 + 3 * some(i), "rgba(255,243,207,0.8)");
  orb(b, sun, -540, 92, night); hills(b, -290, 200, n, p.far, name === "desert" ? 700 : 480); DRAW[name](b, p, n, night);
  b.b(L, FLOOR, W, DOWN - FLOOR, 0, b.shade(0, FLOOR, 0, 520, p.ground, T.floor)); ON[name](b, p, n, night);
}
/** What moves in the air there: snow, fireflies. x0 to x1: the part on show. */
export function air(b: Brush, name: LandName, T: Tones, x0: number, x1: number, sec: number) {
  if (name === "snow") for (let i = 0; i < 26; i++) b.o(x0 + (x1 - x0) * some(i * 3) + Math.sin(sec * 0.8 + i) * 18, -1000 + ((1300 * some(i * 7) + sec * (50 + 70 * some(i))) % 1300), 4 + 5 * some(i * 5), "rgba(255,255,255,0.9)");
  if ((name === "jungle" || name === "woods") && isDark(T.wall)) for (let i = 0; i < 12; i++) { const g = 0.5 + 0.5 * Math.sin(sec * 2 + i * 2), x = x0 + (x1 - x0) * some(i * 3) + Math.sin(sec * 0.7 + i) * 30, y = -500 + 620 * some(i * 7) + Math.cos(sec * 0.6 + i) * 24; b.veil(0.25 * g, () => b.o(x, y, 22, "#ffe98a")); b.veil(0.4 + 0.6 * g, () => b.o(x, y, 6, "#fff3b0")); }
}
