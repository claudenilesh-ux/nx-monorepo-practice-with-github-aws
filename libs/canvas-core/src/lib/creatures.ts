// V3.07: animals and robots, drawn by us from flat shapes on the same Surface as the
// people in staging.ts, so one drawing would serve the web, the MP4 and the iPhone. A recipe holds names and colours only.
// portrait(): head and shoulders, the middle of the head at (0, 0), about 200 wide. critter(): on two feet, acts in a story,
// feet at (0, 0), about 620 tall like a person. beast(): on four feet, from the side, facing right.
import { mixed } from "./colour";
import type { Brush } from "./staging";

export const KINDS = ["cat", "dog", "puppy", "tiger", "leopard", "fox", "bear", "rabbit", "lamb", "deer", "camel", "giraffe", "elephant", "duck", "goose", "robot", "rover"] as const;
export const FEELINGS = ["calm", "happy", "grumpy", "surprised", "worried", "sleepy"] as const;
export const HATS = ["none", "beret", "straw", "cap", "headscarf", "bow", "flowers", "band"] as const;
export const GLASSES = ["none", "shades", "round"] as const;
export const NECKS = ["none", "bandana", "collar", "pearls", "scarf", "tassels"] as const;
export const OUTFITS = ["none", "jumper", "coat", "blanket"] as const;
export const PRINTS = ["plain", "stripes", "dots", "leaves"] as const;
export const COATS = ["plain", "tuxedo", "tabby", "patches", "spots", "stripes", "patchwork"] as const;
export const FINISHES = ["gouache", "cutout", "print", "lines"] as const;
export const ACTIONS = ["stand", "walk", "wave", "point", "hold", "think", "sit"] as const;
type Of<T extends readonly string[]> = T[number];
export type Kind = Of<typeof KINDS>;
export type Feeling = Of<typeof FEELINGS>;
export type Action = Of<typeof ACTIONS>;
/** Everything that makes one character. coat: main colour; light: muzzle and chest; mark: stripes, spots, patches. */
export type Creature = {
  kind: Kind; pattern: Of<typeof COATS>; coat: string; light: string; mark: string; eye: string; finish: Of<typeof FINISHES>;
  hat: Of<typeof HATS>; hatColor: string; glasses: Of<typeof GLASSES>; glassColor: string; neck: Of<typeof NECKS>; neckColor: string;
  outfit: Of<typeof OUTFITS>; outfitColor: string; print: Of<typeof PRINTS>; trim: string;
};
export type Now = { mood?: Feeling; sec?: number; turn?: number; back?: boolean }; // turn: -1 looks left, 1 looks right. back: seen from behind

const BASE: Record<Kind, Pick<Creature, "pattern" | "coat" | "light" | "mark" | "eye">> = {
  cat: { pattern: "plain", coat: "#2b2a33", light: "#f6ecd9", mark: "#17161d", eye: "#e9b23c" },
  dog: { pattern: "patches", coat: "#c4622d", light: "#f4e3c6", mark: "#8e3f1c", eye: "#3a241c" },
  puppy: { pattern: "plain", coat: "#d9954a", light: "#f4d29a", mark: "#a8642a", eye: "#2a1a16" },
  tiger: { pattern: "stripes", coat: "#e08a35", light: "#f8ead0", mark: "#2a1c1c", eye: "#e8a02c" },
  leopard: { pattern: "spots", coat: "#e2a951", light: "#f8ead0", mark: "#4a2c1c", eye: "#7fa04a" },
  fox: { pattern: "plain", coat: "#d9622b", light: "#fbf0de", mark: "#3a2320", eye: "#3a241c" },
  bear: { pattern: "plain", coat: "#7a4d33", light: "#cf9f74", mark: "#4f2f20", eye: "#231614" },
  rabbit: { pattern: "plain", coat: "#c9b8a8", light: "#f8f0e6", mark: "#8f7a6b", eye: "#2c1d1c" },
  lamb: { pattern: "plain", coat: "#f5efe3", light: "#f7dccb", mark: "#d8cbb8", eye: "#2c2226" },
  deer: { pattern: "plain", coat: "#a9663a", light: "#f0dcc0", mark: "#5e3422", eye: "#2a1a18" },
  camel: { pattern: "plain", coat: "#cf9a5b", light: "#ecc88f", mark: "#8a5a31", eye: "#3a2419" },
  giraffe: { pattern: "patches", coat: "#eebf6a", light: "#fbe7c0", mark: "#a85a2a", eye: "#2c1c1a" },
  elephant: { pattern: "plain", coat: "#8d9bb0", light: "#e6c4bd", mark: "#5f6d86", eye: "#262a38" },
  duck: { pattern: "plain", coat: "#f8f3e8", light: "#ffffff", mark: "#e99a2c", eye: "#22202a" },
  goose: { pattern: "plain", coat: "#f1eadb", light: "#ffffff", mark: "#e88b3a", eye: "#2c2a33" },
  robot: { pattern: "plain", coat: "#f2f4f3", light: "#1d2b3a", mark: "#2fa7a0", eye: "#7df0e0" },
  rover: { pattern: "plain", coat: "#d2703a", light: "#f1dfb8", mark: "#7b4a36", eye: "#ffd46b" },
};
const COLOURS = ["coat", "light", "mark", "eye", "hatColor", "glassColor", "neckColor", "outfitColor", "trim"] as const;
/** Any recipe, from a person, a file or an AI, made safe: known names, #rrggbb colours, the animal's own colours for what is missing. */
export function creatureOf(v: unknown): Creature {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const one = <T extends readonly string[]>(x: unknown, of: T, or: T[number]): T[number] => (of.includes(x as string) ? (x as T[number]) : or);
  const kind = one(r.kind, KINDS, "cat"), base = BASE[kind];
  const c: Creature = {
    kind, ...base, pattern: one(r.pattern, COATS, base.pattern), finish: one(r.finish, FINISHES, "gouache"), hat: one(r.hat, HATS, "none"), hatColor: "#d6453d", glasses: one(r.glasses, GLASSES, "none"), glassColor: "#1d1b22",
    neck: one(r.neck, NECKS, "none"), neckColor: "#d6453d", outfit: one(r.outfit, OUTFITS, "none"), outfitColor: "#2f5d8c", print: one(r.print, PRINTS, "plain"), trim: "#f6ecd9",
  };
  for (const k of COLOURS) if (typeof r[k] === "string" && /^#[0-9a-f]{6}$/i.test(r[k] as string)) c[k] = (r[k] as string).toLowerCase();
  return c;
}

// ---- tools ----
type XY = [number, number];
type Seg = [number, number, number, number, number, number];
const INK = "#241a24", some = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const dark = (c: string, k = 0.22) => mixed(c, "#2b1540", k), pale = (c: string, k = 0.25) => mixed(c, "#fff4dc", k);
/** A shape that is the same on both sides: only its right half is written, from the top down. */
const sym = (top: number, half: Seg[]) => {
  let d = `M0 ${top}`; for (const s of half) d += `C${s.join(" ")}`;
  for (let i = half.length - 1; i >= 0; i--) { const [ax, ay, bx, by] = half[i], [px, py] = i ? half[i - 1].slice(4) : [0, top]; d += `C${-bx} ${by} ${-ax} ${ay} ${-px} ${py}`; }
  return d + "Z";
};
const inside = (b: Brush, d: string, f: () => void) => { b.c.save(); b.c.clip(b.pen.path(d)); f(); b.c.restore(); };
const both = (b: Brush, f: (side: 1 | -1) => void) => { for (const s of [1, -1] as const) { b.c.save(); b.c.scale(s, 1); f(s); b.c.restore(); } };
type Box = [number, number, number, number]; // left, top, right, bottom
/** One painted shape: colour, a shadow side and the marks of a brush, in the character's finish. */
function paint(b: Brush, c: Creature, d: string, col: string, box: Box, o: { lit?: XY; deep?: number; n?: number } = {}) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, [lx, ly] = o.lit ?? [-0.07, -0.05], low = dark(col, o.deep ?? 0.2);
  if (c.finish === "lines") { b.p(d, c.coat); flow(b, d, c.light, box); return; }
  b.p(d, low);
  inside(b, d, () => {
    if (c.finish === "cutout") { b.p(d, col); b.b((x0 + x1) / 2, y0 - 9, w, h + 18, 0, low); return; }
    b.at(lx * w, ly * h, () => { b.c.fillStyle = c.finish === "print" ? col : b.shade(0, y0, 0, y1, pale(col, 0.12), dark(col, 0.09)); b.c.fill(b.pen.path(d)); });
    if (c.finish === "print") { for (let y = y0; y < y1; y += 11) { const x = x1 - w * (0.16 + 0.1 * some(y)); b.line([[x, y], [x1, y - 7]], INK, 3); } return; }
    b.veil(0.3, () => { for (let i = 0; i < (o.n ?? 26); i++) { const x = x0 + w * some(i + w), y = y0 + h * some(i * 3 + h), l = 7 + 13 * some(i * 7), up = some(i * 5) > 0.5; b.line([[x, y], [x + l * 0.35, y + l]], up ? pale(col, 0.3) : dark(col, 0.11), 2.2 + 2.6 * some(i * 11)); } });
  });
  if (c.finish === "print") b.l(d, INK, 5);
}
// the drawing made of lines only: they swell over the middle of a shape, so it looks round
function flow(b: Brush, d: string, col: string, [x0, y0, x1, y1]: Box) {
  const cx = (x0 + x1) / 2, w = (x1 - x0) / 2, h = y1 - y0;
  inside(b, d, () => { for (let y = y0 - h * 0.4, i = 0; y < y1 + h * 0.2; y += 11, i++) { const pts: XY[] = []; for (let k = -12; k <= 12; k++) { const u = k / 12; pts.push([cx + u * w * 1.05, y + (1 - u * u) * h * 0.2 + Math.sin(u * 5 + y * 0.03) * 4]); } b.line(pts, col, 4.6); } });
}
/** A cloth print inside a shape. */
function cloth(b: Brush, c: Creature, d: string, col: string, box: Box) {
  paint(b, c, d, col, box);
  if (c.print === "plain" || c.finish === "lines") return;
  const [x0, y0, x1, y1] = box;
  inside(b, d, () => {
    if (c.print === "stripes") for (let y = y0 + 14; y < y1 + 30; y += 34) b.l(`M${x0 - 10} ${y - 12}Q${(x0 + x1) / 2} ${y + 26} ${x1 + 10} ${y - 12}`, c.trim, 12);
    else for (let y = y0 + 8, i = 0; y < y1; y += 32, i++) for (let x = x0 + (i % 2 ? 26 : 8); x < x1; x += 38) { if (c.print === "dots") b.o(x, y, 6.5, c.trim); else b.at(x, y, () => { b.p("M0 -15C9 -6 9 6 0 15C-9 6 -9 -6 0 -15Z", i % 2 ? c.trim : pale(col, 0.45)); }, 1, 0.5 + 0.5 * some(x + y)); }
  });
}

// ---- eyes ----
const blinks = (sec: number) => sec % 4.3 > 4.18;
type EyeLook = { slit?: boolean; lash?: boolean; lid?: number; dot?: boolean; tilt?: number; skin: string };
function eye(b: Brush, c: Creature, x: number, y: number, r: number, side: number, now: Now, o: EyeLook) {
  const m = now.mood ?? "calm", look = (now.turn ?? 0) * r * 0.25;
  if (m === "happy" || m === "sleepy" || blinks(now.sec ?? 0)) { const q = m === "happy" ? -r * 0.9 : r * 0.7; b.l(`M${x - r} ${y + (m === "happy" ? r * 0.3 : 0)}Q${x} ${y + q} ${x + r} ${y + (m === "happy" ? r * 0.3 : 0)}`, INK, Math.max(4, r * 0.3)); if (o.lash) b.line([[x + side * r, y], [x + side * r * 1.45, y + r * (m === "happy" ? 0 : 0.35)]], INK, 4); return; }
  const wide = m === "surprised" ? 1.2 : 1, R = r * wide;
  if (o.dot) { b.o(x, y, R * 0.8, c.eye, R * 0.95); if (c.finish === "lines") b.o(x + look, y, R * 0.42, c.coat, R * 0.52); b.o(x - R * 0.25, y - R * 0.35, R * 0.26, "#ffffff"); }
  else {
    b.o(x, y, R * 1.14, INK); b.o(x, y, R, c.eye); b.veil(0.35, () => b.o(x, y - R * 0.35, R * 0.86, dark(c.eye, 0.6), R * 0.6));
    b.o(x + look, y, R * (o.slit && m !== "surprised" ? 0.36 : 0.56), "#15101a", R * 0.7); b.o(x + look - R * 0.24, y - R * 0.34, R * 0.2, "#ffffff");
  }
  // the lid carries the feeling
  const drop = (o.lid ?? 0) + (m === "grumpy" ? 0.42 : m === "worried" ? 0.16 : 0), tilt = m === "grumpy" ? 0.34 : m === "worried" ? -0.42 : m === "calm" ? o.tilt ?? 0 : 0;
  if (drop > 0) { b.c.save(); b.c.beginPath(); b.c.arc(x, y, R * 1.2, 0, Math.PI * 2); b.c.clip(); b.at(x, y - R * 1.2 + R * 2.1 * drop, () => { b.b(-R * 2, -R * 3, R * 4, R * 3, 0, o.skin); b.b(-R * 2, -3, R * 4, 5.5, 0, INK); }, 1, -side * tilt); b.c.restore(); }
  if (o.lash) for (const k of [0, 1]) b.line([[x + side * R * (0.95 - k * 0.3), y - R * (0.25 + k * 0.45) + drop * R], [x + side * R * (1.5 - k * 0.3), y - R * (0.6 + k * 0.5) + drop * R]], INK, 4);
}
function brow(b: Brush, x: number, y: number, w: number, side: number, m: Feeling, col: string) {
  const t = m === "grumpy" ? 9 : m === "worried" ? -9 : 0, up = m === "surprised" ? -12 : 0; if (!t && !up) return;
  if (up) b.l(`M${x - w} ${y + up + 6}Q${x} ${y + up - 8} ${x + w} ${y + up + 6}`, col, 6); else b.line([[x - side * w, y + t], [x + side * w, y - t]], col, 6);
}
function mouth(b: Brush, x: number, y: number, w: number, m: Feeling, col = INK) {
  if (m === "surprised") { b.o(x, y + 9, 8, "#7a2730", 11); return; }
  if (m === "happy") { b.p(`M${x - w} ${y}Q${x - w / 2} ${y + 7} ${x} ${y}Q${x + w / 2} ${y + 7} ${x + w} ${y}Q${x + w * 0.7} ${y + w * 0.95} ${x} ${y + w}Q${x - w * 0.7} ${y + w * 0.95} ${x - w} ${y}Z`, "#7a2730"); b.o(x, y + w * 0.72, w * 0.42, "#e8767a", w * 0.24); return; }
  const k = m === "grumpy" || m === "worried" ? -8 : 7; b.l(k > 0 ? `M${x - w} ${y}Q${x - w / 2} ${y + k * 1.6} ${x} ${y}Q${x + w / 2} ${y + k * 1.6} ${x + w} ${y}` : `M${x - w * 0.8} ${y - k}Q${x} ${y + k} ${x + w * 0.8} ${y - k}`, col, 4.6);
}
const whiskers = (b: Brush, y: number, col: string, x = 48) => both(b, () => { for (const k of [-1, 0, 1]) b.l(`M${x} ${y + k * 9}Q${x + 38} ${y + k * 15 - 5} ${x + 74} ${y + k * 22 - 1}`, col, 2.6); });

// ---- heads, seen from the front ----
type Head = { shape: string; box: Box; eye: XY; r: number; top: number; chin: number; neck: number; temple: number };
const HEAD: Record<Exclude<Kind, "duck" | "goose" | "robot" | "rover">, Head> = {
  cat: { shape: sym(-84, [[44, -86, 84, -66, 98, -16], [108, 34, 70, 84, 0, 86]]), box: [-102, -86, 102, 88], eye: [44, -10], r: 20, top: -78, chin: 78, neck: 62, temple: 92 },
  dog: { shape: sym(-104, [[46, -104, 76, -76, 76, -24], [76, 14, 62, 40, 58, 70], [52, 112, 26, 122, 0, 122]]), box: [-78, -104, 78, 124], eye: [39, -26], r: 15, top: -98, chin: 112, neck: 60, temple: 72 },
  puppy: { shape: sym(-88, [[50, -90, 90, -66, 94, -14], [98, 28, 70, 70, 44, 86], [28, 95, 14, 96, 0, 96]]), box: [-96, -88, 96, 98], eye: [42, -14], r: 17, top: -82, chin: 88, neck: 72, temple: 88 },
  tiger: { shape: sym(-94, [[52, -98, 92, -70, 98, -14], [102, 8, 120, 24, 110, 46], [96, 88, 48, 104, 0, 106]]), box: [-114, -96, 114, 108], eye: [42, -14], r: 15, top: -90, chin: 98, neck: 74, temple: 94 },
  leopard: { shape: sym(-88, [[46, -92, 82, -68, 86, -16], [90, 14, 84, 40, 70, 62], [52, 96, 24, 104, 0, 104]]), box: [-90, -90, 90, 106], eye: [40, -14], r: 15, top: -84, chin: 96, neck: 62, temple: 84 },
  fox: { shape: sym(-76, [[40, -80, 78, -58, 92, -18], [116, 22, 100, 40, 74, 50], [46, 62, 22, 100, 0, 104]]), box: [-106, -78, 106, 106], eye: [42, -8], r: 15, top: -72, chin: 88, neck: 54, temple: 88 },
  bear: { shape: sym(-86, [[52, -88, 96, -60, 100, -6], [104, 50, 62, 92, 0, 94]]), box: [-104, -88, 104, 96], eye: [40, -14], r: 11, top: -80, chin: 88, neck: 78, temple: 94 },
  rabbit: { shape: sym(-78, [[42, -80, 74, -52, 82, -6], [92, 44, 58, 86, 0, 88]]), box: [-88, -80, 88, 90], eye: [44, -10], r: 17, top: -72, chin: 80, neck: 54, temple: 78 },
  lamb: { shape: sym(-62, [[44, -64, 74, -36, 76, 6], [78, 56, 44, 90, 0, 92]]), box: [-78, -64, 78, 94], eye: [40, 2], r: 15, top: -90, chin: 84, neck: 58, temple: 74 },
  deer: { shape: sym(-86, [[42, -88, 68, -62, 68, -22], [66, 22, 40, 56, 34, 86], [28, 112, 14, 116, 0, 116]]), box: [-70, -88, 70, 118], eye: [45, -14], r: 15, top: -80, chin: 104, neck: 46, temple: 64 },
  camel: { shape: sym(-90, [[40, -94, 62, -66, 60, -26], [58, 10, 58, 34, 68, 62], [76, 108, 40, 128, 0, 124]]), box: [-74, -92, 74, 128], eye: [47, -26], r: 17, top: -86, chin: 114, neck: 44, temple: 58 },
  giraffe: { shape: sym(-88, [[40, -90, 60, -64, 58, -24], [54, 14, 46, 44, 52, 76], [54, 112, 28, 126, 0, 126]]), box: [-60, -90, 60, 128], eye: [47, -20], r: 16, top: -84, chin: 114, neck: 38, temple: 56 },
  elephant: { shape: sym(-96, [[52, -100, 92, -70, 90, -18], [88, 34, 62, 72, 0, 78]]), box: [-92, -98, 92, 80], eye: [52, -8], r: 11, top: -90, chin: 80, neck: 84, temple: 84 },
};
type Full = keyof typeof HEAD;

function ears(b: Brush, c: Creature, sec: number, back = false) {
  const k = c.kind, tw = sec % 5.1 < 0.16 ? 0.12 : 0, under = c.hat === "headscarf";
  const ear = (d: string, box: Box, inner?: string, col = c.coat) => { const x = under ? c.hatColor : col; paint(b, c, d, x, box, { n: 10 }); if (inner && !under && !back && c.finish !== "lines") b.p(inner, mixed(c.light, "#e58a7c", 0.45)); };
  both(b, (s) => { b.c.rotate(s > 0 ? tw : 0);
    if (k === "cat" || k === "fox") ear("M18 -72C34 -108 58 -142 76 -150C90 -132 100 -78 96 -22Z", [18, -150, 100, -22], "M40 -78C50 -104 62 -122 72 -128C80 -110 84 -78 82 -48Z", c.kind === "fox" ? c.coat : c.coat);
    if (k === "fox" && !under && c.finish !== "lines") b.p("M58 -138Q70 -148 76 -150C84 -138 89 -118 92 -98Q76 -116 58 -138Z", c.mark);
    if (k === "tiger" || k === "leopard" || k === "bear") { const x = k === "leopard" ? 68 : 78, y = k === "leopard" ? -74 : -76, r = k === "leopard" ? 29 : 34; ear(`M${x - r} ${y}C${x - r} ${y - r * 1.35} ${x + r} ${y - r * 1.35} ${x + r} ${y}C${x + r} ${y + r * 1.2} ${x - r} ${y + r * 1.2} ${x - r} ${y}Z`, [x - r, y - r, x + r, y + r], `M${x - r * 0.55} ${y + 4}C${x - r * 0.55} ${y - r * 0.75} ${x + r * 0.55} ${y - r * 0.75} ${x + r * 0.55} ${y + 4}Z`, k === "tiger" ? c.mark : c.coat); }
    if (k === "rabbit") ear("M14 -58C0 -130 10 -216 40 -226C74 -220 78 -120 58 -48Z", [8, -226, 76, -48], "M28 -70C20 -130 26 -190 41 -200C58 -190 58 -120 48 -64Z");
    if (k === "lamb" || k === "deer" || k === "giraffe") { const y = k === "lamb" ? -28 : k === "deer" ? -52 : -56; ear(`M48 ${y - 10}C84 ${y - 44} 134 ${y - 36} 150 ${y - 8}C134 ${y + 26} 88 ${y + 30} 50 ${y + 14}Z`, [48, y - 40, 150, y + 28], `M70 ${y - 4}C94 ${y - 24} 122 ${y - 22} 134 ${y - 8}C118 ${y + 10} 92 ${y + 14} 70 ${y + 6}Z`); }
    if (k === "camel") ear("M40 -70C52 -104 76 -118 88 -108C92 -86 74 -58 52 -48Z", [40, -118, 90, -48], "M54 -72C62 -92 74 -100 81 -98C80 -84 70 -68 58 -60Z");
    if (k === "elephant") { const d = "M56 -76C104 -128 214 -104 226 -24C232 40 186 78 168 138C150 150 112 122 92 84C78 56 70 36 66 14Z"; paint(b, c, d, c.coat, [56, -120, 228, 146]); if (c.finish !== "lines" && !back) b.p("M88 -58C122 -92 192 -78 200 -20C202 34 164 66 154 112C132 106 112 78 100 44C92 22 88 4 86 -14Z", mixed(c.coat, c.light, 0.6)); }
  });
}
function floppy(b: Brush, c: Creature, sec: number) { // in front of the head
  if (c.kind !== "dog" && c.kind !== "puppy") return; const sway = Math.sin(sec * 1.7) * 0.025;
  both(b, () => { b.c.rotate(sway); if (c.kind === "dog") paint(b, c, "M50 -86C78 -92 104 -40 116 30C128 98 116 146 92 148C64 148 62 84 66 30C66 -6 56 -46 50 -86Z", c.coat, [50, -90, 124, 148], { deep: 0.3 }); else paint(b, c, "M50 -80C92 -88 124 -46 122 8C122 52 104 74 88 68C74 60 80 22 70 -16C64 -44 56 -62 50 -80Z", dark(c.coat, 0.08), [50, -84, 122, 72], { deep: 0.3 }); });
}
function marks(b: Brush, c: Creature, h: Head) {
  if (c.finish === "lines") return; const M = c.mark, [ex, ey] = h.eye;
  inside(b, h.shape, () => {
    if (c.pattern === "tuxedo") b.p(sym(-30, [[10, -20, 16, 8, 40, 22], [70, 40, 60, 110, 0, 130]]), c.light);
    if (c.pattern === "tabby" || c.pattern === "stripes") { const w = c.pattern === "stripes" ? 1 : 0.7;
      for (const [x, d] of [[0, "M-6 -100L6 -100L3 -52L0 -40L-3 -52Z"]] as [number, string][]) b.at(x, 0, () => b.p(d, M));
      both(b, () => { for (const d of ["M16 -100C22 -84 22 -66 14 -50C28 -62 34 -82 32 -100Z", "M46 -92C48 -76 42 -62 32 -52C50 -58 62 -74 62 -88Z", "M104 -44C88 -46 76 -42 66 -34C80 -32 94 -30 104 -30Z", "M112 -10C94 -14 82 -10 72 -2C88 2 100 6 114 8Z", "M116 26C98 18 84 22 74 32C90 32 102 38 112 46Z", "M100 62C86 48 76 48 66 54C78 58 86 68 90 80Z"]) b.at(0, 0, () => b.p(d, M)); if (w === 1) { b.p(`M${ex - 14} ${ey - 24}C${ex} ${ey - 40} ${ex + 24} ${ey - 32} ${ex + 34} ${ey - 14}C${ex + 18} ${ey - 26} ${ex} ${ey - 28} ${ex - 14} ${ey - 24}Z`, M); } }); }
    if (c.pattern === "spots") { for (let i = 0; i < 46; i++) { const x = (some(i * 2 + 1) - 0.5) * 190, y = -96 + some(i * 5 + 2) * 170; if (Math.hypot(Math.abs(x) - ex, y - ey) < h.r + 12 || Math.hypot(x, y - 50) < 52) continue; b.o(x, y, 4 + 4 * some(i), M, 3 + 3.6 * some(i + 9)); } both(b, () => b.l(`M${ex - 16} ${ey + 12}C${ex - 26} 24 ${ex - 18} 44 ${ex - 12} 66`, M, 6)); }
    if (c.pattern === "patches") b.p(sym(-120, [[14, -90, 10, -50, 18, -24], [30, 8, 60, 30, 74, 60], [80, 120, 40, 140, 0, 140]]), c.light);
    if (c.pattern === "patchwork") { const P = [c.mark, c.outfitColor, c.hatColor, c.neckColor, c.trim]; for (let i = 0; i < 5; i++) b.p(["M-90 -110L-4 -110L-12 -58L-90 -48Z", "M8 -110L90 -110L90 -52L14 -62Z", "M-90 -4L-34 -2L-20 44L-90 60Z", "M34 -4L90 -10L90 60L18 40Z", "M-10 -46L10 -46L16 -4L0 26L-16 -4Z"][i], P[i]); }
  });
}
function features(b: Brush, c: Creature, h: Head, now: Now) {
  const m = now.mood ?? "calm", k = c.kind as Full, [ex, ey] = h.eye, L = c.light, dx = (now.turn ?? 0) * 12, sec = now.sec ?? 0, line = c.finish === "lines";
  b.c.save(); b.c.translate(dx, 0);
  const muzzle = (d: string, box: Box) => { if (line) b.p(d, L); else paint(b, c, d, L, box, { n: 10, deep: 0.13 }); };
  if (k === "cat") { muzzle("M0 20C20 14 46 24 44 46C42 68 14 72 0 62C-14 72 -42 68 -44 46C-46 24 -20 14 0 20Z", [-46, 14, 46, 72]); b.p("M-11 22Q0 17 11 22Q8 34 0 37Q-8 34 -11 22Z", "#d9776b"); b.line([[0, 36], [0, 47]], INK, 3.6); mouth(b, 0, 47, 17, m); whiskers(b, 42, c.pattern === "tuxedo" || c.coat < "#777777" ? "#f6ecd9" : INK); }
  if (k === "tiger" || k === "leopard") {
    muzzle("M0 30C30 22 62 34 58 60C54 92 18 98 0 90C-18 98 -54 92 -58 60C-62 34 -30 22 0 30Z", [-60, 22, 60, 98]); both(b, () => { b.p(`M${ex - 20} ${ey + 22}C${ex} ${ey + 34} ${ex + 20} ${ey + 28} ${ex + 26} ${ey + 14}C${ex + 14} ${ey + 22} ${ex - 6} ${ey + 22} ${ex - 20} ${ey + 22}Z`, L); for (const [x, y] of [[26, 54], [40, 52], [32, 66], [46, 64]]) b.o(x, y, 2.6, INK); });
    b.p("M-22 24C-10 16 10 16 22 24C22 38 8 46 0 48C-8 46 -22 38 -22 24Z", "#c9655a"); b.p("M-22 24C-10 16 10 16 22 24Q0 30 -22 24Z", dark("#c9655a", 0.3)); b.line([[0, 48], [0, 64]], INK, 4); mouth(b, 0, 64, 24, m); whiskers(b, 58, k === "tiger" ? "#fff8ea" : INK, 54);
  }
  if (k === "dog" || k === "puppy") { const y = k === "dog" ? 44 : 30; muzzle(`M0 ${y - 26}C34 ${y - 32} 56 ${y} 56 ${y + 30}C54 ${y + 66} 20 ${y + 70} 0 ${y + 58}C-20 ${y + 70} -54 ${y + 66} -56 ${y + 30}C-56 ${y} -34 ${y - 32} 0 ${y - 26}Z`, [-58, y - 32, 58, y + 72]); b.p(`M-28 ${y - 8}C-20 ${y - 26} 20 ${y - 26} 28 ${y - 8}C30 ${y + 14} 10 ${y + 22} 0 ${y + 22}C-10 ${y + 22} -30 ${y + 14} -28 ${y - 8}Z`, INK); b.veil(0.55, () => b.o(-9, y - 10, 9, "#a9b6cc", 5)); b.line([[0, y + 22], [0, y + 36]], INK, 4.4); mouth(b, 0, y + 36, 26, m); if (!line) both(b, () => { for (const [x, q] of [[30, 26], [40, 34], [28, 40]]) b.o(x, y + q - 6, 2.2, dark(L, 0.5)); }); }
  if (k === "fox") { inside(b, h.shape, () => both(b, () => { if (!line) b.p("M0 40C24 30 40 12 60 14C88 14 104 24 116 10L112 74L0 130Z", L); })); b.o(0, 74, 17, INK, 13); b.veil(0.5, () => b.o(-5, 69, 5, "#ffffff", 3)); mouth(b, 0, 88, m === "happy" ? 21 : 14, m); }
  if (k === "bear") { muzzle(sym(6, [[34, 6, 50, 26, 48, 48], [44, 76, 20, 80, 0, 80]]), [-50, 6, 50, 80]); b.p("M-21 22C-12 12 12 12 21 22C22 36 8 42 0 42C-8 42 -22 36 -21 22Z", INK); b.line([[0, 42], [0, 54]], INK, 4); mouth(b, 0, 53, 17, m); }
  if (k === "rabbit") { muzzle("M0 24C20 18 42 30 38 50C34 70 12 72 0 62C-12 72 -34 70 -38 50C-42 30 -20 18 0 24Z", [-40, 18, 40, 72]); b.p("M-10 24Q0 19 10 24Q7 34 0 37Q-7 34 -10 24Z", "#d9776b"); b.line([[0, 36], [0, 46]], INK, 3.4); b.b(-8, 48, 16, 18, 3, "#fffaf0"); b.line([[0, 50], [0, 64]], "#c9b9a8", 2); mouth(b, 0, 46, 15, m === "happy" ? "calm" : m); whiskers(b, 44, dark(c.coat, 0.4), 42); }
  if (k === "lamb") { b.p("M-15 34C-8 26 8 26 15 34C14 44 5 49 0 51C-5 49 -14 44 -15 34Z", "#c98374"); b.line([[0, 51], [0, 59]], INK, 3.4); mouth(b, 0, 58, 16, m); }
  if (k === "deer") { muzzle(sym(46, [[20, 46, 34, 62, 32, 84], [28, 110, 14, 114, 0, 114]]), [-34, 46, 34, 114]); b.p("M-22 66C-12 56 12 56 22 66C22 82 8 88 0 90C-8 88 -22 82 -22 66Z", INK); b.veil(0.5, () => b.o(-7, 67, 6, "#ffffff", 3.4)); mouth(b, 0, 99, 11, m === "happy" ? "calm" : m); if (!line) b.veil(0.8, () => both(b, () => { b.o(16, -56, 5, L); b.o(30, -46, 4, L); b.o(12, -38, 4, L); })); }
  if (k === "camel") { muzzle(sym(30, [[36, 24, 66, 44, 68, 74], [70, 110, 34, 124, 0, 120]]), [-70, 28, 70, 124]); both(b, () => { b.p("M13 60C16 48 28 42 38 46C32 50 24 56 18 66Z", INK); b.l(m === "happy" ? "M0 80C14 98 44 92 58 70" : "M0 80C12 94 38 98 56 90", INK, 5); }); b.line([[0, 56], [0, 81]], INK, 4.6); b.l("M-18 108Q0 114 18 108", dark(L, 0.35), 4); }
  if (k === "giraffe") { muzzle(sym(40, [[32, 36, 52, 54, 52, 80], [52, 116, 26, 124, 0, 124]]), [-54, 38, 54, 124]); both(b, () => b.o(20, 68, 6, INK, 8)); if (m === "happy") mouth(b, 0, 96, 24, m); else b.l(m === "grumpy" || m === "worried" ? "M-28 104Q0 92 28 104" : "M-30 94Q0 110 30 94", INK, 5); }
  if (k !== "elephant" && k !== "fox" && !line && (k === "lamb" || k === "puppy" || k === "rabbit" || k === "bear")) b.veil(0.5, () => both(b, () => b.o(ex + 18, ey + 34, 17, "#f0827a", 11)));
  // eyes last, so nothing covers them
  const o: EyeLook = { skin: c.finish === "lines" ? c.coat : c.pattern === "patchwork" ? c.hatColor : c.coat, slit: k === "cat", lash: k === "camel" || k === "giraffe" || k === "deer", dot: ["lamb", "bear", "rabbit", "puppy", "elephant", "deer", "fox", "dog", "camel", "giraffe"].includes(k), lid: k === "camel" ? 0.36 : k === "dog" ? 0.2 : k === "giraffe" ? 0.22 : k === "tiger" ? 0.27 : k === "leopard" ? 0.2 : 0, tilt: k === "tiger" ? 0.26 : k === "leopard" ? 0.12 : 0 };
  if (c.glasses !== "shades") for (const s of [-1, 1]) { eye(b, c, s * ex, ey, h.r, s, { ...now, sec }, o); if (k !== "cat" || now.mood !== "grumpy") brow(b, s * ex, ey - h.r - 15, h.r * 0.9, s, m, line ? c.light : c.coat < "#777777" ? pale(c.coat, 0.5) : c.mark); }
  if (c.glasses !== "none") specs(b, c, ex, ey, Math.max(h.r + 9, 25), h.temple);
  b.c.restore();
}
function specs(b: Brush, c: Creature, ex: number, ey: number, r: number, temple: number) {
  const G = c.glassColor, dim = c.glasses === "shades";
  b.line([[-ex + r * 0.9, ey - 6], [ex - r * 0.9, ey - 6]], G, 8); both(b, () => b.line([[ex + r, ey - 5], [Math.max(temple, ex + r + 4), ey - 10]], G, 8));
  for (const s of [-1, 1]) { if (dim) { b.at(s * ex, ey, () => { const d = "M-32 -22C-14 -30 18 -30 34 -24C36 2 24 26 2 28C-20 28 -32 6 -32 -22Z"; b.p(d, G); b.at(0, 1, () => b.p(d, mixed("#15131c", G, 0.12)), 0.8); b.veil(0.5, () => b.p("M-20 -14L-4 -17L-14 10Z", "#aeb9d6")); }, r / 28, 0, s < 0); } else { b.c.beginPath(); b.c.arc(s * ex, ey, r, 0, Math.PI * 2); b.c.strokeStyle = G; b.c.lineWidth = 7; b.c.stroke(); b.veil(0.2, () => b.p(`M${s * ex - r * 0.6} ${ey - r * 0.5}L${s * ex - r * 0.1} ${ey - r * 0.8}L${s * ex - r * 0.4} ${ey + r * 0.4}Z`, "#ffffff")); } }
}
function topping(b: Brush, c: Creature, h: Head, sec: number) { // what grows on the head
  const k = c.kind;
  if (k === "lamb") { const W = pale(c.coat, 0.2); for (const [x, y, r] of [[-56, -52, 26], [56, -52, 26], [-34, -74, 30], [34, -74, 30], [0, -86, 34], [0, -58, 26], [-22, -56, 20], [22, -56, 20]]) { b.o(x + 3, y + 5, r, c.mark); b.o(x, y, r, W); } for (const [x, y] of [[-34, -78], [4, -92], [36, -78], [-6, -62]]) b.l(`M${x - 9} ${y + 6}Q${x} ${y - 10} ${x + 9} ${y + 4}`, c.mark, 3.6); }
  if (k === "camel") { for (let i = 0; i < 7; i++) { const x = -30 + i * 10; b.l(`M${x} -76Q${x + (x < 0 ? -8 : 8)} -108 ${x * 1.25} -${112 + 12 * some(i)}`, i % 2 ? c.mark : dark(c.coat, 0.15), 13); } }
  if (k === "giraffe") both(b, () => { b.limb([22, -78], 9, [32, -132], 8, dark(c.coat, 0.12)); b.o(33, -136, 14, c.mark); });
  if (k === "puppy") for (let i = 0; i < 5; i++) b.l(`M${-20 + i * 10} -80Q${-26 + i * 13} -100 ${-14 + i * 11} -${104 + 6 * some(i)}`, i % 2 ? pale(c.coat, 0.3) : c.coat, 11);
  if (k === "deer") both(b, () => { const A = "#e6b98a", D = dark(A, 0.3); b.l("M22 -76C30 -130 78 -140 92 -210", D, 15); b.l("M22 -78C28 -130 74 -142 88 -210", A, 10); for (const d of ["M46 -130C44 -160 34 -176 30 -190", "M74 -158C98 -164 118 -176 126 -196", "M34 -108C62 -108 86 -108 100 -122"]) { b.l(d, D, 12); b.l(d, A, 7.5); } });
  void sec; void h;
}
function hatOf(b: Brush, c: Creature, h: Head, side = false) {
  const H = c.hatColor, y = h.top, k = Math.min(1.15, h.temple / 84);
  if (c.hat === "beret") b.at(-10, y + 16, () => { b.limb([4, -54], 4, [10, -72], 5, dark(H, 0.2)); cloth(b, c, "M-98 6C-112 -36 -40 -62 14 -58C74 -54 104 -26 92 0C80 22 30 12 -10 18C-50 26 -90 28 -98 6Z", H, [-104, -60, 96, 26]); b.l("M-84 14C-40 24 30 6 80 6", dark(H, 0.4), 7); }, k, -0.13);
  if (c.hat === "straw") b.at(0, y + 14, () => { b.o(0, 4, 128, dark(H, 0.3), 24); b.o(0, 0, 128, H, 22); cloth(b, { ...c, print: "plain" }, "M-66 0C-70 -52 -52 -70 0 -70C52 -70 70 -52 66 0Q0 16 -66 0Z", H, [-70, -70, 70, 8]); b.p("M-67 -4C-68 -16 -67 -24 -66 -30Q0 -14 66 -30C67 -22 68 -14 67 -4Q0 14 -67 -4Z", c.trim); }, k, 0.05);
  if (c.hat === "cap") b.at(0, y + 20, () => { cloth(b, c, "M-78 4C-80 -46 -44 -66 0 -66C44 -66 80 -46 78 4Q0 -12 -78 4Z", H, [-80, -66, 80, 4]); b.p(side ? "M8 -10C40 -20 84 -12 128 6C134 16 118 20 96 17C64 13 30 12 6 8Z" : "M-62 -4C-30 -20 30 -20 62 -4C84 16 60 24 0 22C-60 24 -84 16 -62 -4Z", dark(H, 0.25)); b.o(0, -66, 7, c.trim); }, k);
  if (c.hat === "bow") b.at(44, y + 6, () => { both(b, () => cloth(b, c, "M4 0C20 -34 54 -38 58 -26C64 -8 62 14 56 26C46 36 18 24 4 0Z", H, [4, -38, 62, 34])); b.o(0, 0, 13, dark(H, 0.2)); }, 0.85, 0.3);
  if (c.hat === "band") { const t = Math.max(h.temple - 2, h.eye[0] + h.r + 9), q = y + (c.kind === "camel" ? 10 : 24); cloth(b, c, `M${-t} ${q + 12}Q0 ${q - 14} ${t} ${q + 12}L${t + 2} ${q + 32}Q0 ${q + 6} ${-t - 2} ${q + 32}Z`, H, [-t, q - 8, t, q + 34]); both(b, () => { for (const [dx, l] of [[0, 62], [12, 48]]) { b.line([[t + dx, q + 22], [t + dx + 3, q + 22 + l]], H, 6); b.o(t + dx + 3, q + 26 + l, 8, c.trim, 12); } }); b.p(`M-12 ${q + 8}L0 ${q - 6}L12 ${q + 8}L0 ${q + 26}Z`, c.trim); }
  if (c.hat === "flowers") for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.34, x = Math.sin(a) * 88 * k, q = y + 22 - Math.cos(a) * 22 + Math.abs(i - 3) * 7; b.at(x, q, () => { if (i % 2) { b.p("M0 0C14 -20 34 -20 42 -8C30 8 14 10 0 0Z", "#5f8f5a"); } for (let p = 0; p < 5; p++) b.o(Math.cos(p * 1.257) * 11, Math.sin(p * 1.257) * 11, 9.5, i % 2 ? c.trim : H); b.o(0, 0, 7, "#f0b53a"); }, 1.1 - Math.abs(i - 3) * 0.08); }
}
const hood = (h: Head) => ({ out: sym(h.top - 26, [[74, h.top - 28, h.temple + 28, -58, h.temple + 26, 8], [h.temple + 24, 62, 62, h.chin + 8, 0, h.chin + 30]]), face: `M${-h.temple + 4} 400C${-h.temple - 2} 60 ${-h.temple - 2} -10 ${-h.temple + 22} ${h.top + 44}C-40 ${h.top + 4} 40 ${h.top + 4} ${h.temple - 22} ${h.top + 44}C${h.temple + 2} -10 ${h.temple + 2} 60 ${h.temple - 4} 400Z` });
function knot(b: Brush, c: Creature, y: number, col: string, k = 1) { b.at(0, y, () => { both(b, () => cloth(b, c, "M2 -4C18 10 44 44 52 96C36 92 12 66 0 14Z", col, [0, -4, 54, 96])); cloth(b, c, "M-22 -10C-10 -20 10 -20 22 -10C26 6 14 18 0 18C-14 18 -26 6 -22 -10Z", dark(col, 0.12), [-24, -18, 24, 18]); }, k); }

function headOf(b: Brush, c: Creature, now: Now) {
  const h = HEAD[c.kind as Full], sec = now.sec ?? 0, scarf = c.hat === "headscarf" ? hood(h) : null;
  const face = () => { paint(b, c, h.shape, c.coat, h.box, { n: 40 }); if (!now.back || !["tuxedo", "patches"].includes(c.pattern)) marks(b, c, h); if (!scarf) topping(b, c, h, sec); };
  if (c.kind === "puppy") for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, x = Math.cos(a) * 92, y = Math.sin(a) * 88 + 4; b.p(`M${x * 0.8 - y * 0.16} ${y * 0.8 + x * 0.16}L${x * 1.17 + 3} ${y * 1.17 + 8}L${x * 0.8 + y * 0.16} ${y * 0.8 - x * 0.16}Z`, i % 3 ? c.coat : pale(c.coat, 0.3)); }
  if (c.kind === "tiger" && c.finish !== "lines" && !scarf) both(b, () => { const x = 96; b.p(`M${x - 20} 0L${x + 16} 14L${x + 6} 26L${x + 26} 44L${x + 8} 50L${x + 20} 74L${x - 6} 72L${x - 4} 94L${x - 50} 90Z`, c.light); });
  if (scarf && c.kind === "dog") floppy(b, c, sec);
  ears(b, c, sec, now.back);
  if (scarf) { cloth(b, c, scarf.out, c.hatColor, [-h.temple - 28, h.top - 28, h.temple + 28, h.chin + 30]); inside(b, scarf.out, () => inside(b, scarf.face, face)); inside(b, scarf.out, () => b.l(scarf.face, dark(c.hatColor, 0.3), 7)); } else face();
  if (!scarf) floppy(b, c, sec);
  if (c.kind === "elephant" && !now.back) trunk(b, c, now);
  if (!now.back) features(b, c, h, now);
  if (!scarf) hatOf(b, c, h); else knot(b, c, h.chin + 26, c.hatColor);
}
function trunk(b: Brush, c: Creature, now: Now) {
  const sway = Math.sin((now.sec ?? 0) * 1.3) * 6;
  both(b, () => b.p("M30 48C40 80 62 104 92 108C76 88 66 66 62 42Z", "#fbf1de"));
  const d = `M-36 4C-42 70 -38 130 ${-34 + sway} 178C${-30 + sway} 214 ${28 + sway} 222 ${54 + sway} 190C${46 + sway} 182 ${36 + sway} 182 ${28 + sway} 176C30 130 40 70 36 4Z`;
  b.c.fillStyle = c.coat; paint(b, c, d, c.coat, [-42, 0, 56, 214]); if (c.finish !== "lines") { b.p("M-34 30C-36 0 36 0 34 30Z", c.coat); for (let i = 0; i < 6; i++) b.l(`M${-30 + i} ${40 + i * 22}Q0 ${52 + i * 22} ${30 - i * 0.6} ${40 + i * 22}`, dark(c.coat, 0.24), 3.6); }
  if (now.mood === "happy") b.l("M36 58Q58 66 70 40", INK, 5);
}

// ---- birds: seen from the side, looking right ----
function bird(b: Brush, c: Creature, now: Now, tall = 250) {
  const m = now.mood ?? "calm", sec = now.sec ?? 0, nod = Math.sin(sec * 1.1) * 3, B = c.mark, scarf = c.hat === "headscarf";
  if (tall < 300) paint(b, c, `M-62 10C-66 80 -50 ${tall * 0.5} -70 ${tall}L72 ${tall}C40 ${tall * 0.6} 44 90 64 34Z`, c.coat, [-86, 0, 90, tall], { deep: 0.14 });
  b.c.save(); b.c.rotate(nod * 0.006);
  const head = "M-74 4C-76 -50 -38 -84 6 -82C54 -80 78 -46 78 -4C78 40 42 68 0 68C-42 68 -72 46 -74 4Z";
  const beakTop = "M58 -26C92 -30 130 -4 172 6C186 12 182 26 168 28C130 34 88 34 60 26Z", beakLow = m === "happy" || m === "surprised" ? "M58 20C92 30 120 40 150 48C142 62 92 60 54 40Z" : "M58 22C92 32 128 32 158 30C140 46 92 48 54 36Z";
  if (scarf) { cloth(b, c, "M-96 6C-100 -66 -46 -110 14 -106C62 -102 74 -70 62 -58C40 -20 44 40 52 74C20 104 -50 100 -80 70C-92 50 -96 30 -96 6Z", c.hatColor, [-98, -108, 74, 100]); inside(b, "M-26 -8C-24 -54 14 -76 60 -78L200 -80L200 100L30 92C-6 76 -26 40 -26 -8Z", () => paint(b, c, head, c.coat, [-76, -84, 80, 70], { deep: 0.14 })); } else paint(b, c, head, c.coat, [-76, -84, 80, 70], { deep: 0.14 });
  paint(b, c, beakLow, dark(B, 0.16), [54, 20, 158, 60], { n: 4 }); paint(b, c, beakTop, B, [58, -30, 182, 34], { n: 8 }); b.o(104, 2, 6, dark(B, 0.45), 3.6);
  if (c.glasses !== "shades") eye(b, c, 26, -18, 13, 1, now, { skin: c.coat, dot: true, lid: 0 });
  if (c.glasses === "shades") { const G = c.glassColor; b.line([[-58, -28], [20, -24]], G, 9); b.p("M60 -40Q76 -40 78 -26Q76 -10 62 -8Z", G); b.p("M-8 -42C16 -50 46 -48 62 -42C64 -10 48 14 26 14C2 12 -10 -10 -8 -42Z", G); b.veil(0.5, () => b.p("M6 -32L24 -34L10 -4Z", "#aeb9d6")); }
  if (c.glasses === "round") { b.line([[-58, -26], [2, -20]], c.glassColor, 7); b.c.beginPath(); b.c.arc(28, -18, 27, 0, Math.PI * 2); b.c.strokeStyle = c.glassColor; b.c.lineWidth = 7; b.c.stroke(); }
  if (!scarf && c.hat !== "none") b.at(-2, 0, () => hatOf(b, c, { ...HEAD.cat, top: -76, temple: 70 }, true), 1, -0.06);
  b.c.restore(); if (scarf) b.at(8, 0, () => knot(b, c, 92, c.hatColor, 0.9));
}
/** The simple goose: one bending shape, two dots and a beak. */
function bend(b: Brush, c: Creature, now: Now) {
  const t = Math.sin((now.sec ?? 0) * 0.9) * 8; b.l(`M-60 330C-70 180 ${-96 + t} 60 0 0`, c.coat, 116); b.p("M-270 620C-262 440 -122 420 -119 290L-3 290C-2 400 150 400 168 620Z", c.coat);
  b.at(18 + t * 0.4, -8, () => { b.o(0, 0, 72, c.coat, 66); for (const s of [-1, 1]) { if (now.mood === "happy") b.l(`M${s * 44 - 9} -14Q${s * 44} -26 ${s * 44 + 9} -14`, c.eye, 5); else b.o(s * 44, -14, 7.5, c.eye); } b.p("M0 -26C24 -20 34 8 26 34C18 58 -18 58 -26 34C-34 8 -24 -20 0 -26Z", c.mark); b.p("M-25 32C-10 44 10 44 25 32C18 58 -18 58 -25 32Z", dark(c.mark, 0.3)); both(b, () => b.o(8, 2, 3, dark(c.mark, 0.45), 4.4)); }, 1, 0.42 + t * 0.008);
}

// ---- robots ----
function botHead(b: Brush, c: Creature, now: Now) {
  const m = now.mood ?? "calm", sec = now.sec ?? 0, glow = 0.65 + 0.35 * Math.sin(sec * 3), T = c.mark, off = blinks(sec), dx = (now.turn ?? 0) * 9;
  if (now.back) { b.limb([0, -92], 5, [0, -128], 4, dark(c.coat, 0.3)); b.o(0, -138, 11, c.eye); both(b, () => paint(b, c, "M92 -34C122 -34 126 -20 126 2C126 26 120 38 92 38Z", T, [92, -34, 126, 38], { n: 4 })); paint(b, c, c.kind === "robot" ? "M-108 -28C-108 -84 -70 -96 0 -96C70 -96 108 -84 108 -28L108 24C108 74 70 88 0 88C-70 88 -108 74 -108 24Z" : "M-102 -84L102 -84L96 90L-96 90Z", c.coat, [-108, -96, 108, 88], { deep: 0.18, n: 10 }); b.b(-40, -30, 80, 52, 12, dark(c.coat, 0.14)); for (let i = 0; i < 3; i++) b.b(-26, -18 + i * 13, 52, 5, 2, dark(c.coat, 0.4)); return; }
  const lamp = (x: number, y: number, r: number) => { b.veil(0.3 * glow, () => b.o(x, y, r * 2, c.eye)); b.o(x, y, r, c.eye); };
  if (c.kind === "robot") {
    b.limb([0, -92], 5, [0, -128], 4, dark(c.coat, 0.3)); lamp(0, -138, 11);
    both(b, () => { paint(b, c, "M92 -34C122 -34 126 -20 126 2C126 26 120 38 92 38Z", T, [92, -34, 126, 38], { n: 4 }); });
    paint(b, c, "M-108 -28C-108 -84 -70 -96 0 -96C70 -96 108 -84 108 -28L108 24C108 74 70 88 0 88C-70 88 -108 74 -108 24Z", c.coat, [-108, -96, 108, 88], { deep: 0.18, n: 14 });
    b.p("M-84 -24C-84 -62 -56 -70 0 -70C56 -70 84 -62 84 -24L84 18C84 54 56 62 0 62C-56 62 -84 54 -84 18Z", c.light); b.veil(0.14, () => b.p("M-76 -30C-74 -58 -46 -64 -14 -64L-52 40C-72 34 -78 12 -76 -30Z", "#ffffff"));
    for (const s of [-1, 1]) { const x = s * 36 + dx, y = -12; if (m === "happy") b.l(`M${x - 15} ${y + 7}Q${x} ${y - 19} ${x + 15} ${y + 7}`, c.eye, 9); else if (m === "sleepy" || off) b.line([[x - 14, y + 2], [x + 14, y + 2]], c.eye, 8); else { b.veil(0.25 * glow, () => b.o(x, y, 25, c.eye)); b.b(x - 12, y - (m === "surprised" ? 21 : 16), 24, m === "surprised" ? 42 : 32, 12, c.eye); if (m === "grumpy" || m === "worried") b.at(x, y - 15, () => b.b(-24, -16, 48, 18, 0, c.light), 1, (m === "worried" ? -s : s) * -0.34); } }
    if (m === "surprised") b.o(dx, 34, 7, c.eye, 9); else b.l(m === "grumpy" || m === "worried" ? `M${dx - 13} 38Q${dx} 28 ${dx + 13} 38` : `M${dx - 16} 30Q${dx} 44 ${dx + 16} 30`, c.eye, 6);
  } else {
    both(b, () => { b.limb([56, -84], 5, [84, -122], 4, c.mark); b.o(86, -126, 9, dark(c.mark, 0.3)); });
    paint(b, c, "M-92 -84L92 -84C100 -84 102 -78 102 -70L96 78C96 86 90 90 82 90L-82 90C-90 90 -96 86 -96 78L-102 -70C-102 -78 -100 -84 -92 -84Z", c.coat, [-102, -84, 102, 90], { n: 30 });
    b.b(-104, -96, 208, 18, 6, dark(c.coat, 0.35)); for (const [x, y] of [[-84, -62], [84, -62], [-78, 74], [78, 74]]) { b.o(x, y, 6, dark(c.coat, 0.4)); b.o(x - 1.5, y - 2, 3.5, pale(c.coat, 0.3)); }
    for (const s of [-1, 1]) { const r = s < 0 ? 35 : 27, x = s * 42, y = -20, open = m === "sleepy" || off ? 0.1 : m === "surprised" ? 1.15 : 1; b.o(x, y, r + 8, dark(c.mark, 0.2)); b.o(x, y, r, "#2a2230"); b.veil(0.35 * glow, () => b.o(x, y, r * 0.95, c.eye)); b.o(x + dx * 0.8, y + (m === "worried" ? -3 : 0), r * 0.52 * Math.min(open, 1.1), c.eye, r * 0.52 * open); if (m === "happy") { b.c.save(); b.c.beginPath(); b.c.arc(x, y, r, 0, 7); b.c.clip(); b.o(x, y + r * 1.15, r * 1.1, c.coat, r * 0.8); b.c.restore(); } if (m === "worried" || m === "grumpy") b.at(x, y - r - 13, () => b.b(-r, -6, r * 2, 12, 5, dark(c.mark, 0.3)), 1, (m === "worried" ? -s : s) * -0.24); }
    b.b(-48, 34, 96, 36, 8, dark(c.coat, 0.42)); const bend = m === "happy" ? 9 : m === "worried" || m === "grumpy" ? -9 : 0; for (let i = 0; i < 6; i++) { const u = (i - 2.5) / 2.5; b.b(-43 + i * 15, 42 - bend * (1 - u * u) * 0.0 + bend * -(u * u) * 0.8 + (bend > 0 ? 4 : 0), 11, 16, 3, c.light); }
  }
}

// ---- head and shoulders ----
/** Head and shoulders. The shoulders run down to y = 460. */
export function portrait(b: Brush, c: Creature, now: Now = {}) {
  const sec = now.sec ?? 0, breath = Math.sin(sec * 1.6) * 2;
  if (c.kind === "goose" && c.hat === "none" && c.glasses === "none") return bend(b, c, now);
  if (c.kind === "duck" || c.kind === "goose") { paint(b, c, "M-62 10C-66 90 -44 150 -70 200C-110 250 -206 300 -214 480L214 480C206 310 130 250 76 204C44 160 46 90 64 34Z", c.coat, [-214, 0, 214, 480], { deep: 0.14, n: 50 }); if (c.finish !== "lines") for (const [x, y] of [[-120, 340], [-96, 380], [-136, 400]]) b.l(`M${x - 44} ${y}Q${x} ${y + 34} ${x + 60} ${y + 4}`, dark(c.coat, 0.12), 7); bird(b, c, now, 400); neckwear(b, c, 160, 62); return; }
  if (c.kind === "robot" || c.kind === "rover") { both(b, () => { b.limb([150, 210], 34, [196, 420], 26, dark(c.coat, 0.42)); b.o(150, 206, 48, c.mark); b.o(145, 200, 36, pale(c.mark, 0.07)); }); b.b(-30, 80, 60, 90, 6, dark(c.coat, 0.45)); for (let i = 0; i < 4; i++) b.b(-37, 92 + i * 15, 74, 8, 4, dark(c.coat, 0.2)); b.at(0, 300, () => chest(b, c, sec), 1.6); neckwear(b, c, 118, 40); botHead(b, c, now); return; }
  const h = HEAD[c.kind as Full], long = c.kind === "giraffe" ? 300 : c.kind === "camel" ? 190 : c.kind === "deer" ? 170 : 0, y = h.chin - 40, sh = c.kind === "giraffe" ? 150 : 190, low = y + 90 + long, n = h.neck;
  const body = sym(y - 40, [[n * 0.6, y - 40, n, y - 10, n, y + 20], [n + 3, y + 64 + long, sh * 0.66, low + 6, sh * 0.84, low + 96], [sh * 0.98, low + 166, sh + 8, 500, sh + 12, 640], [sh / 2, 640, 40, 640, 0, 640]]), box: Box = [-sh - 10, y - 40, sh + 10, 600];
  b.at(0, breath, () => {
    paint(b, c, body, c.coat, box, { n: 60 }); if (c.finish !== "lines") coatOn(b, c, body, box, n);
    if (c.outfit === "jumper" || c.outfit === "coat") { const top = low - 34, wear = sym(top + 4, [[n * 0.7, top + 8, n + 2, top - 4, n + 10, top - 8], [sh * 0.7, top + 30, sh * 0.86, top + 92, sh * 0.95, top + 150], [sh + 6, top + 220, sh + 16, 500, sh + 18, 640], [sh / 2, 640, 40, 640, 0, 640]]); cloth(b, c, wear, c.outfitColor, [-sh - 16, top - 10, sh + 16, 610]); if (c.outfit === "jumper") { b.l(`M${-n - 12} ${top - 6}Q0 ${top + 34} ${n + 12} ${top - 6}`, dark(c.outfitColor, 0.2), 24); b.l(`M${-n - 12} ${top - 8}Q0 ${top + 30} ${n + 12} ${top - 8}`, c.outfitColor, 16); } else both(b, () => b.p(`M4 ${top + 110}L${n + 6} ${top - 12}L${n + 52} ${top + 24}L${n + 14} ${top + 60}Z`, dark(c.outfitColor, 0.22))); }
    if (c.finish !== "lines" && c.outfit === "none" && ["puppy", "bear"].includes(c.kind)) ruff(b, c, y + 60, n);
    if (c.kind === "lamb" && c.finish !== "lines" && c.outfit === "none") both(b, () => { for (let i = 0; i < 9; i++) { const u = i / 8, x = n + 8 + (sh * 0.94 - n) * Math.min(1, u * 1.5) ** 0.8, q = low - 22 + u * 320; b.o(x, q, 25, dark(c.coat, 0.015)); b.l(`M${x - 6} ${q - 17}Q${x + 20} ${q - 14} ${x + 18} ${q + 10}`, c.mark, 4); } });
    neckwear(b, c, h.chin + (long ? long * 0.45 : 18), n + 4);
  });
  headOf(b, c, now);
}
function ruff(b: Brush, c: Creature, y: number, n: number) { // tufts of fur on the chest
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4 + (r % 2); i++) { const x = (i - (3 + (r % 2)) / 2) * n * 0.44, q = y + 20 + r * 40 + Math.abs(x) * -0.12, s = 1 - r * 0.07; b.l(`M${x - 9 * s} ${q}Q${x - 2} ${q + 14 * s} ${x + 1 - x * 0.06} ${q + 24 * s}`, (r + i) % 3 ? pale(c.coat, 0.26) : pale(c.coat, 0.42), 6 * s); }
}
function coatOn(b: Brush, c: Creature, d: string, [x0, y0, x1, y1]: Box, n: number) {
  inside(b, d, () => {
    if (["tuxedo", "patches"].includes(c.pattern) && c.kind !== "giraffe" || ["fox", "deer", "tiger", "leopard", "rabbit"].includes(c.kind)) b.p(sym(y0, [[n * 0.8, y0 + 40, n * 1.1, y0 + 110, n * 0.86, 250], [n * 0.7, 420, n * 0.6, 520, 0, 620]]), c.light);
    if (c.pattern === "stripes" || c.pattern === "tabby") both(b, () => { for (let i = 0; i < 9; i++) { const y = y0 + 84 + i * 52; b.p(`M${x1 + 10} ${y - 16}C${x1 - 60} ${y - 6} ${n + 10} ${y + 12} ${n * 0.42} ${y + 34}C${n + 10} ${y + 30} ${x1 - 60} ${y + 22} ${x1 + 10} ${y + 12}Z`, c.mark); } });
    if (c.pattern === "spots") for (let i = 0; i < 90; i++) { const x = x0 + (x1 - x0) * some(i * 3), y = y0 + 60 + (y1 - y0) * some(i * 7 + 3), r = 5 + 7 * some(i); if (Math.abs(x) < n * 0.6) continue; b.o(x, y, r, c.mark, r * 0.8); }
    if (c.kind === "giraffe" || c.pattern === "patchwork") { const P = c.pattern === "patchwork" ? [c.mark, c.outfitColor, c.hatColor, c.neckColor, c.trim] : [c.mark]; for (let r = 0, i = 0; r < 12; r++) for (let q = -3; q <= 3; q++, i++) { const x = q * 62 + (r % 2 ? 31 : 0), y = y0 + 70 + r * 58, j = (k: number) => (some(i * 9 + k) - 0.5) * 14; b.p(`M${x - 24 + j(1)} ${y - 22 + j(2)}L${x + 22 + j(3)} ${y - 24 + j(4)}L${x + 27 + j(5)} ${y + 18 + j(6)}L${x + 2 + j(7)} ${y + 27}L${x - 26 + j(8)} ${y + 17}Z`, P[i % P.length]); } }
    if (c.kind === "lamb") for (let i = 0; i < 60; i++) { const x = x0 + (x1 - x0) * some(i * 3 + 1), y = y0 + 60 + 460 * some(i * 5 + 1); b.l(`M${x - 13} ${y}Q${x} ${y - 20} ${x + 13} ${y}`, i % 2 ? c.mark : pale(c.coat, 0.5), 4.4); }
  });
}
function neckwear(b: Brush, c: Creature, y: number, n: number) {
  const N = c.neckColor;
  if (c.neck === "bandana") { cloth(b, c, `M${-n - 2} ${y - 22}Q0 ${y + 22} ${n + 2} ${y - 22}C${n + 18} ${y - 16} ${n + 22} ${y + 6} ${n + 10} ${y + 18}Q${n * 0.6} ${y + 44} 0 ${y + 46}Q${-n * 0.6} ${y + 44} ${-n - 10} ${y + 18}C${-n - 22} ${y + 6} ${-n - 18} ${y - 16} ${-n - 2} ${y - 22}Z`, N, [-n - 18, y - 22, n + 18, y + 46]); knot(b, c, y + 34, N, 0.9); }
  if (c.neck === "scarf") { cloth(b, c, `M${-n - 16} ${y - 26}Q0 ${y + 16} ${n + 16} ${y - 26}C${n + 34} ${y} ${n + 26} ${y + 26} ${n + 10} ${y + 32}Q0 ${y + 62} ${-n - 10} ${y + 32}C${-n - 26} ${y + 26} ${-n - 34} ${y} ${-n - 16} ${y - 26}Z`, N, [-n - 30, y - 26, n + 30, y + 60]); cloth(b, c, `M${n * 0.2} ${y + 30}L${n * 0.9} ${y + 24}L${n * 1.05} ${y + 170}L${n * 0.3} ${y + 176}Z`, N, [n * 0.2, y + 24, n * 1.05, y + 176]); }
  if (c.neck === "collar") { b.l(`M${-n - 2} ${y - 14}Q0 ${y + 26} ${n + 2} ${y - 14}`, N, 17); for (let i = -2; i <= 2; i++) b.o(i * n * 0.36, y + 6 - i * i * 3.6, 4, "#f2c14b"); b.p(`M0 ${y + 48}C-24 ${y + 30} -14 ${y + 12} 0 ${y + 24}C14 ${y + 12} 24 ${y + 30} 0 ${y + 48}Z`, "#f2c14b"); }
  if (c.neck === "tassels") { cloth(b, c, `M${-n} ${y - 20}Q0 ${y + 24} ${n} ${y - 20}L${n + 6} ${y + 10}Q0 ${y + 60} ${-n - 6} ${y + 10}Z`, N, [-n - 6, y - 20, n + 6, y + 56]); for (let i = -4; i <= 4; i++) { const x = (i / 4) * n, q = y + 34 - (i / 4) ** 2 * 26; b.line([[x, q], [x * 1.04, q + 30]], i % 2 ? c.trim : N, 7); b.p(`M${x * 1.04 - 7} ${q + 26}L${x * 1.04 + 7} ${q + 26}L${x * 1.06 + 10} ${q + 56}L${x * 1.06 - 10} ${q + 56}Z`, i % 2 ? N : c.trim); } }
  if (c.neck === "pearls") for (let i = -6; i <= 6; i++) { const x = (i / 6) * (n - 6), q = y - 14 + (1 - (i / 6) ** 2) * 34; b.o(x + 1, q + 2, 9, "#c9b7a6"); b.o(x, q, 8.4, "#fffaf0"); }
}

// ---- on two feet, for stories ----
function chest(b: Brush, c: Creature, sec: number) {
  if (c.kind === "robot") { paint(b, c, "M-84 -92C-60 -112 60 -112 84 -92C100 -40 92 44 66 84C40 98 -40 98 -66 84C-92 44 -100 -40 -84 -92Z", c.coat, [-94, -108, 94, 96], { deep: 0.18, n: 14 }); b.p("M-60 58C-30 70 30 70 60 58L52 82C30 92 -30 92 -52 82Z", c.mark); b.o(0, -18, 25, c.light); b.veil(0.6 + 0.4 * Math.sin(sec * 2.4), () => b.p("M0 0C-22 -16 -13 -34 0 -24C13 -34 22 -16 0 0Z", c.eye)); }
  else { paint(b, c, "M-92 -100L92 -100L84 92L-84 92Z", c.coat, [-92, -100, 92, 92], { n: 30 }); b.b(-62, -72, 124, 74, 10, dark(c.coat, 0.4)); b.o(-30, -36, 24, c.light); const a = -2.3 + 0.5 * Math.sin(sec * 1.4); b.line([[-30, -36], [-30 + Math.cos(a) * 18, -36 + Math.sin(a) * 18]], "#b5342f", 4); for (let i = 0; i < 3; i++) b.o(14 + i * 18, -50, 6, [c.eye, "#d9534a", "#7fc4a0"][i]); for (let i = 0; i < 3; i++) b.b(6, -34 + i * 11, 48, 5, 2, c.mark); for (const x of [-72, 72]) for (const y of [-84, 74]) b.o(x, y, 5, dark(c.coat, 0.4)); b.b(-50, 28, 100, 10, 4, c.mark); b.b(-50, 46, 100, 10, 4, c.mark); }
}
const arm = (act: Action, sec: number, side: 1 | -1): [XY, XY] => { // elbow and hand of the right side; the shoulder is at (56, -338)
  const s = Math.sin(sec * 5.8);
  if (act === "walk") return [[80 + s * 6, -272], [74 + side * s * 30, -212]];
  if (act === "wave" && side > 0) return [[122, -350], [140 + Math.sin(sec * 7) * 18, -428]];
  if (act === "point" && side > 0) return [[114, -326], [178, -362]];
  if (act === "hold") return [[92, -262], [40, -236]];
  if (act === "think" && side > 0) return [[106, -286], [40, -366]];
  if (act === "think") return [[88, -266], [26, -262]];
  return [[84, -266], [86, -200]];
};
/** One animal or robot on two feet, as tall as a person. holds: drawn between its hands. sit: on an edge at y = 0. */
export function critter(b: Brush, c: Creature, o: Now & { act?: Action; holds?: () => void }) {
  const act = o.act ?? "stand", sec = o.sec ?? 0, walk = act === "walk", sit = act === "sit", now = walk && o.turn === undefined ? { ...o, turn: 0.8 } : o, bob = walk ? Math.abs(Math.sin(sec * 5.8)) * 9 : Math.sin(sec * 1.7) * 2, bot = c.kind === "robot" || c.kind === "rover", wing = c.kind === "duck" || c.kind === "goose", wears = c.outfit === "jumper" || c.outfit === "coat";
  const paw = ["tuxedo", "tabby", "patches"].includes(c.pattern) && c.kind !== "giraffe" ? c.light : c.kind === "fox" || c.kind === "deer" ? c.mark : c.coat, legs = wing ? c.mark : wears ? dark(c.outfitColor, 0.5) : c.coat, foot = wing ? c.mark : bot ? dark(c.mark, 0.15) : wears && paw === c.coat ? dark(c.coat, 0.14) : paw === c.coat ? dark(c.coat, 0.2) : paw;
  if (!sit) b.ground(230);
  if (!bot && !wing && !o.back) b.at(0, sit ? 104 : 0, () => tail(b, c, sec));
  if (!sit) for (const s of [-1, 1] as const) { const k = walk ? Math.sin(sec * 5.8) * s : 0, up = walk ? Math.max(0, Math.cos(sec * 5.8) * s) * 24 : 0, x = s * (walk ? 20 : 33), fx = x + k * 44, L = walk && s < 0 ? dark(legs, 0.14) : legs;
    if (bot) { b.line([[x, -140], [x + k * 26, -84 - up], [fx, -24 - up]], dark(c.coat, 0.45), 22); b.o(x + k * 26, -84 - up, 15, c.mark); } else b.limb([x, -138], wing ? 9 : 31, [fx, -24 - up], wing ? 8 : 20, L);
    b.p(`M${fx - 28} ${-up}C${fx - 32} ${-34 - up} ${fx + 4} ${-40 - up} ${fx + 18} ${-32 - up}C${fx + 40 + (walk ? 8 : 0)} ${-26 - up} ${fx + 40 + (walk ? 8 : 0)} ${-up} ${fx + 26} ${-up}Z`, foot); if (!bot && !wing) for (const q of [14, 25]) b.line([[fx + q, -9 - up], [fx + q, -17 - up]], dark(foot, 0.35), 3); }
  b.at(0, (sit ? (bot ? 158 : 104) : 0) - bob, () => {
    const limb = (s: 1 | -1) => { if (o.back && !bot) { b.c.save(); b.c.scale(s, 1); b.l("M52 -330C78 -290 84 -240 70 -190", dark(wears ? c.outfitColor : c.coat, 0.3), 5); b.c.restore(); return; } const [e, h] = bot && act === "think" && s > 0 ? [[98, -218], [14, -360]] as XY[] : arm(o.back ? "stand" : act, sec, s), S: XY = [56, -338], col = bot ? dark(c.coat, 0.4) : wears ? c.outfitColor : c.coat, r = bot ? 10 : 20, edge = dark(col, 0.24);
      b.c.save(); b.c.scale(s, 1); if (!bot) { b.limb(S, r + 5, e, r + 2.5, edge); b.limb(e, r + 2.5, h, r - 0.5, edge); } b.limb(S, r + 2, e, r, walk && s < 0 ? edge : col); b.limb(e, r, h, r - 3, walk && s < 0 ? edge : col);
      if (bot) { b.o(56, -338, 23, c.mark); b.o(e[0], e[1], 14, c.mark); b.o(h[0], h[1], 19, c.kind === "robot" ? mixed(c.coat, c.mark, 0.25) : c.mark); } else { b.o(h[0], h[1], 21.5, dark(paw, 0.24)); b.o(h[0], h[1], 19, paw); } b.c.restore(); };
    if (walk) limb(-1);
    if (bot) b.at(0, -246, () => { chest(b, c, sec); if (o.back) { b.b(-62, -84, 124, 130, 20, dark(c.coat, 0.1)); for (let i = 0; i < 4; i++) b.b(-36, -56 + i * 22, 72, 9, 4, dark(c.coat, 0.36)); } }, 0.98);
    else {
      const t = sym(-392, [[42, -392, 60, -372, 68, -326], [80, -262, 94, -196, 80, -140], [68, -104, 24, -102, 0, -102]]), box: Box = [-90, -392, 90, -102]; paint(b, c, t, c.coat, box, { n: 20 });
      if (c.finish !== "lines") inside(b, t, () => { if (c.pattern === "stripes" || c.pattern === "tabby") both(b, () => { for (let i = 0; i < 6; i++) b.p(`M100 ${-360 + i * 44}Q66 ${-352 + i * 44} 40 ${-336 + i * 44}Q70 ${-336 + i * 44} 100 ${-338 + i * 44}Z`, c.mark); }); if (c.kind === "giraffe" || c.pattern === "spots") for (let i = 0; i < 34; i++) b.o(-90 + 180 * some(i * 3), -380 + 270 * some(i * 7), c.kind === "giraffe" ? 16 : 7, c.mark); if (!o.back) b.o(0, -204, 50, c.kind === "camel" || c.kind === "elephant" ? pale(c.coat, 0.2) : c.light, 94); });
      if (wears) { const w = sym(-386, [[46, -388, 64, -372, 73, -326], [86, -262, 98, -190, 89, -126], [62, -94, 24, -94, 0, -94]]); cloth(b, c, w, c.outfitColor, [-98, -390, 98, -94]); if (c.outfit === "coat" && !o.back) { b.line([[0, -350], [0, -110]], dark(c.outfitColor, 0.35), 5); for (const y of [-290, -236, -182]) b.o(13, y, 6, c.trim); } else b.l("M-84 -122Q0 -88 84 -122", dark(c.outfitColor, 0.25), 11); }
    }
    if (act === "hold" && o.holds) b.at(0, -240, o.holds);
    if (!walk) limb(-1); limb(1);
    const S = c.kind === "giraffe" ? 0.62 : bot ? 0.68 : 0.74, lift = c.kind === "giraffe" ? 120 : c.kind === "camel" ? 46 : 0, chin = bot ? 88 : wing ? 0 : HEAD[c.kind as Full].chin, hy = wing ? -506 : -374 - lift - chin * S;
    if (lift) { const d = `M-26 ${-400 - lift}L26 ${-400 - lift}C28 -400 34 -376 46 -356Q0 -340 -46 -356C-34 -376 -28 -400 -26 ${-400 - lift}Z`; paint(b, c, d, c.coat, [-46, -400 - lift, 46, -346]); if (c.kind === "giraffe") inside(b, d, () => { for (let i = 0; i < 9; i++) b.o((some(i) - 0.5) * 50, -370 - i * 18, 10, c.mark); }); }
    if (wears && !wing) b.l(`M-34 -376Q0 -352 34 -376`, dark(c.outfitColor, 0.14), 20);
    b.at(0, hy, () => { if (bot) { b.b(-22, 60, 44, 60, 6, dark(c.coat, 0.45)); botHead(b, c, now); } else if (wing) bird(b, c, now, 190); else headOf(b, c, now); }, S);
    if (wing && wears) b.l("M-46 -374Q0 -346 52 -374", dark(c.outfitColor, 0.14), 22);
    b.at(0, hy + (wing ? 150 : bot ? 106 : chin + 14) * S, () => neckwear(b, o.back && c.neck === "collar" ? { ...c, neck: "none" } : c, 0, wing || bot ? 50 : 56), S);
    if (o.back && c.neck === "collar") b.l(`M-42 -372Q0 -352 42 -372`, c.neckColor, 12);
    if (!o.back && (act === "think" || act === "wave" || act === "point")) limb(1);
  });
  if (o.back && !bot && !wing) { const w = Math.sin(sec * 1.8) * 16, col = c.coat; if (["cat", "tiger", "leopard", "fox"].includes(c.kind)) { b.l(`M0 -14C6 40 ${-30 + w} 70 ${-10 + w} 120C${4 + w} 150 ${34 + w} 140 ${36 + w} 118`, col, c.kind === "fox" ? 40 : 21); if (c.pattern === "tuxedo" || c.kind === "fox") b.l(`M${16 + w} 139Q${34 + w} 138 ${36 + w} 118`, c.light, c.kind === "fox" ? 40 : 21); } else b.o(0, -20, 22, c.kind === "rabbit" ? c.light : c.coat); }
}
function tail(b: Brush, c: Creature, sec: number) {
  const w = Math.sin(sec * 2.2) * 12, k = c.kind, C = c.coat;
  if (k === "fox") { paint(b, c, `M40 -150C120 -120 190 -170 ${196 + w} -262C${206 + w} -300 ${160 + w} -300 ${146 + w} -262C130 -210 90 -190 40 -190Z`, C, [40, -300, 206, -120]); b.p(`M${196 + w} -262C${206 + w} -300 ${160 + w} -300 ${146 + w} -262Q${168 + w} -240 ${196 + w} -262Z`, c.light); }
  else if (["cat", "tiger", "leopard"].includes(k)) { const d = `M50 -140C150 -100 170 -200 ${150 + w} -260C${140 + w} -290 ${170 + w} -310 ${186 + w} -300`; b.l(d, C, 24); if (c.pattern !== "plain") b.o(186 + w, -300, 13, k === "cat" ? c.light : c.mark); }
  else if (k === "dog" || k === "puppy") b.l(`M60 -150C110 -160 130 -200 ${132 + w} -236`, C, 24);
  else if (k === "rabbit" || k === "lamb") b.o(92, -150, 30, k === "lamb" ? c.coat : c.light);
  else if (k === "bear" || k === "deer") b.o(88, -150, 20, k === "deer" ? c.light : C);
  else { b.l(`M70 -160C120 -140 124 -110 ${120 + w} -90`, C, 11); b.o(120 + w, -84, 13, c.mark, 18); }
}

// ---- on four feet, from the side, looking right ----
type Build = { long: number; deep: number; leg: number; neck: XY; thick: number; head: number };
const BUILD: Partial<Record<Kind, Build>> = {
  camel: { long: 330, deep: 150, leg: 270, neck: [150, -190], thick: 36, head: 1 }, giraffe: { long: 270, deep: 140, leg: 300, neck: [120, -400], thick: 34, head: 0.92 }, deer: { long: 270, deep: 116, leg: 220, neck: [86, -150], thick: 30, head: 0.85 }, elephant: { long: 380, deep: 250, leg: 200, neck: [70, -40], thick: 90, head: 1.7 },
  tiger: { long: 370, deep: 130, leg: 150, neck: [76, -50], thick: 54, head: 1.25 }, leopard: { long: 350, deep: 110, leg: 160, neck: [76, -56], thick: 44, head: 1.05 }, cat: { long: 230, deep: 86, leg: 96, neck: [52, -56], thick: 32, head: 0.95 }, dog: { long: 240, deep: 100, leg: 130, neck: [58, -76], thick: 36, head: 1 }, puppy: { long: 170, deep: 90, leg: 80, neck: [40, -60], thick: 36, head: 0.95 },
  fox: { long: 230, deep: 80, leg: 116, neck: [56, -58], thick: 32, head: 0.9 }, bear: { long: 320, deep: 180, leg: 130, neck: [70, -30], thick: 66, head: 1.25 }, lamb: { long: 210, deep: 130, leg: 100, neck: [44, -56], thick: 34, head: 0.85 }, rabbit: { long: 140, deep: 90, leg: 50, neck: [36, -40], thick: 28, head: 0.8 },
};
export const WALKERS = Object.keys(BUILD) as Kind[];
/** The size of a drawing, for whoever places it: its height, how far it reaches behind and in front, its size beside a person (small ones are drawn larger than life when alone), and how its feet go: a stride, and the seconds it takes. */
export function sizeOf(kind: Kind, four: boolean) {
  const q = four ? BUILD[kind] : undefined; if (!q) return { tall: kind === "giraffe" ? 760 : kind === "camel" ? 680 : 640, back: kind === "elephant" ? 175 : 130, front: kind === "elephant" ? 175 : 130, beside: 1, stride: 88, step: Math.PI / 5.8 };
  return { tall: q.leg + q.deep * 0.7 - q.neck[1] + 64 * q.head, back: q.long / 2 + (kind === "fox" ? 180 : ["cat", "tiger", "leopard"].includes(kind) ? 135 : 40), front: q.long / 2 - 26 + q.neck[0] + 100 * q.head, beside: ({ cat: 0.6, rabbit: 0.6, puppy: 0.66, lamb: 0.8, fox: 0.75, dog: 0.85 } as Partial<Record<Kind, number>>)[kind] ?? 1, stride: q.leg * (["camel", "giraffe", "deer"].includes(kind) ? 0.4 : 0.6), step: Math.PI / 4.2 };
}
/** One animal on four feet, feet at y = 0, the middle of its body at x = 0. go: it is walking. */
export function beast(b: Brush, c: Creature, o: Now & { go?: boolean }) {
  const q = BUILD[c.kind]; if (!q) return critter(b, c, { ...o, act: o.go ? "walk" : "stand" });
  const sec = o.sec ?? 0, w = sec * 4.2, L = q.long / 2, top = -q.leg - q.deep, mid = -q.leg - q.deep / 2, bob = o.go ? Math.sin(w * 2) * 4 : 0, tall = ["camel", "giraffe", "deer"].includes(c.kind), legW = tall ? q.thick * 0.56 : c.kind === "elephant" ? 40 : Math.max(13, q.thick * 0.5), big = c.kind === "elephant" || c.kind === "bear", paw = c.kind === "lamb" || c.kind === "deer" || c.kind === "giraffe" ? c.mark : c.kind === "fox" ? c.mark : dark(c.coat, 0.16);
  b.ground(q.long * 1.35);
  const far = dark(c.coat, 0.26), near = dark(c.coat, 0.075); // the far pair is in shade, the near pair takes the colour of the belly
  const leg = (x: number, ph: number, hind: boolean, col: string) => { // hip, knee (hock), foot
    const s = o.go ? Math.sin(w + ph) : hind ? -0.12 : 0.1, lift = o.go ? Math.max(0, Math.cos(w + ph)) * q.leg * 0.12 : 0, sw = q.leg * (tall ? 0.2 : 0.3), hip: XY = [x, -q.leg - q.deep * 0.2], r3 = legW * (big ? 0.8 : 0.5), ft: XY = [x + s * sw, -r3 - 6 - lift], knee: XY = [(hip[0] + ft[0]) / 2 + (hind ? -legW * 0.5 : legW * 0.24) - (lift / q.leg) * (hind ? -40 : 40) * 0.6, -q.leg * 0.5 - lift * 0.7];
    b.limb(hip, legW * (hind ? 1.5 : 1.3), knee, legW * (big ? 0.95 : 0.72), col); b.limb(knee, legW * (big ? 0.95 : 0.72), ft, r3, col); const f = r3 * (big ? 1.1 : 1.35), y = -lift; b.p(`M${ft[0] - f} ${y}C${ft[0] - f * 1.15} ${y - f * 1.3} ${ft[0] + f * 0.6} ${y - f * 1.7} ${ft[0] + f * 1.2} ${y - f * 0.8}Q${ft[0] + f * 1.7} ${y - 3} ${ft[0] + f * 1.45} ${y}Z`, col !== far ? paw : dark(paw, 0.26)); if (c.kind === "elephant") for (const k of [0.2, 0.75, 1.2]) b.o(ft[0] + f * k, y - 7, 5.5, c.light, 7);
  };
  leg(-L * 0.52, 2.6, true, far); leg(L * 0.62, 5.7, false, far);
  b.at(0, bob, () => {
    const wag = Math.sin(sec * 2) * 14; if (c.kind === "camel" || c.kind === "giraffe" || c.kind === "elephant") { b.l(`M${-L + 6} ${mid - 20}Q${-L - 34} ${mid + 30} ${-L - 26 + wag} ${mid + 96}`, c.coat, 10); b.o(-L - 26 + wag, mid + 104, 9, c.mark, 18); } else if (["tiger", "cat", "leopard"].includes(c.kind)) { b.l(`M${-L + 10} ${mid - 10}C${-L - 90} ${mid + 20} ${-L - 80} ${mid - 100 + wag} ${-L - 130} ${mid - 90 + wag}`, c.coat, q.thick * 0.42); if (c.pattern !== "plain") b.o(-L - 130, mid - 90 + wag, q.thick * 0.24, c.mark); } else if (c.kind === "fox") { const d = `M${-L + 14} ${mid - 18}C${-L - 40} ${mid - 50} ${-L - 120} ${mid - 60} ${-L - 176} ${mid - 6 + wag}C${-L - 130} ${mid + 44} ${-L - 40} ${mid + 40} ${-L + 14} ${mid + 10}Z`; paint(b, c, d, c.coat, [-L - 176, mid - 60, -L + 14, mid + 44]); inside(b, d, () => b.o(-L - 176, mid - 6 + wag, 52, c.light)); } else if (c.kind === "rabbit" || c.kind === "lamb" || c.kind === "bear") b.o(-L - (c.kind === "lamb" ? 16 : 2), mid - 14, c.kind === "bear" ? 14 : 19, c.kind === "rabbit" ? c.light : c.coat); else b.l(`M${-L + 8} ${mid - 20}Q${-L - 30} ${mid - 40} ${-L - 34} ${mid - 70 + wag * 0.5}`, c.kind === "deer" ? c.light : c.coat, 18);
    const nx = L - 26 + q.neck[0], ny = mid - q.deep * 0.2 + q.neck[1], th = q.thick, hump = c.kind === "camel" ? `C${-L * 0.66} ${top - 2} ${-L * 0.42} ${top - 96} ${-L * 0.04} ${top - 98}C${L * 0.3} ${top - 96} ${L * 0.34} ${top + 6} ${L * 0.56} ${top + 16}` : big ? `C${-L * 0.4} ${top - 34} ${L * 0.16} ${top - 30} ${L * 0.5} ${top + 10}` : `C${-L * 0.4} ${top - 4} ${L * 0.2} ${top + 12} ${L * 0.5} ${top + 2}`;
    // body, chest and neck are one outline, so nothing looks joined on
    const neck = c.kind === "camel" ? `C${L * 0.86} ${top + 60} ${nx - th * 1.7} ${ny + 110} ${nx - th * 0.8} ${ny}L${nx + th * 0.7} ${ny + 8}C${nx + th * 0.4} ${ny + 130} ${L * 1.36} ${mid + 66} ${L * 0.88} ${mid + q.deep * 0.4}` : `C${L * (big ? 0.66 : 0.8)} ${top + (big ? 30 : -6)} ${nx - th * 1.3} ${ny + (top - ny) * 0.55} ${nx - th * 0.8} ${ny}L${nx + th * 0.72} ${ny + 6}C${nx + th * 0.8} ${ny + (mid - ny) * 0.5} ${L * 1.12} ${mid - q.deep * 0.12} ${L * 0.88} ${mid + q.deep * 0.4}`;
    const d = `M${-L} ${mid}C${-L - 4} ${top + 40} ${-L * (big ? 1.02 : 0.96)} ${top + (big ? 38 : 8)} ${-L * 0.76} ${top + 4}${hump}${neck}C${L * 0.5} ${mid + q.deep * 0.6} ${-L * 0.4} ${mid + q.deep * 0.42} ${-L * 0.8} ${mid + q.deep * 0.46}C${-L * 0.96} ${mid + q.deep * 0.4} ${-L} ${mid + 30} ${-L} ${mid}Z`, box: Box = [-L, Math.min(top - 30, ny), nx + th, mid + q.deep * 0.6];
    paint(b, c, d, c.coat, box, { lit: [-0.012, -0.05], n: 50 });
    b.at(0, -bob, () => { leg(-L * 0.62, 5.7, true, near); leg(L * 0.56, 2.6, false, near); });
    if (c.finish !== "lines") inside(b, d, () => {
      if (c.pattern === "stripes" || c.pattern === "tabby") for (let i = 0; i < 11; i++) { const x = -L + 14 + (i * (q.long + 20)) / 10, y = top - 20 - Math.max(0, x - L * 0.5) * 0.5, l = q.deep * (0.62 + 0.3 * some(i)); b.p(`M${x - 8} ${y - 20}C${x + 12} ${y + l * 0.4} ${x - 12} ${y + l * 0.7} ${x + 3} ${y + l + 24}C${x + 4} ${y + l * 0.7} ${x + 26} ${y + l * 0.4} ${x + 11} ${y - 20}Z`, c.mark); }
      if (c.pattern === "spots") for (let i = 0; i < 110; i++) { const x = -L + (q.long + q.neck[0]) * some(i * 3), y = ny + (mid + q.deep * 0.3 - ny) * some(i * 7), r = 4 + 4.4 * some(i); b.o(x, y, r, c.mark, r * 0.82); }
      if (["fox", "dog", "deer", "cat", "leopard", "tiger"].includes(c.kind) && c.pattern !== "plain" || c.kind === "fox" || c.kind === "deer") b.p(`M${nx + th * 2} ${ny}L${nx + th * 0.1} ${ny + 14}C${nx} ${ny + (mid - ny) * 0.6} ${L * 0.9} ${mid} ${L * 0.74} ${mid + q.deep}L${L * 2} ${mid + q.deep}Z`, c.light);
      if (c.kind === "giraffe" || c.pattern === "patchwork") { const P = c.pattern === "patchwork" ? [c.mark, c.outfitColor, c.hatColor, c.neckColor, c.trim] : [c.mark]; for (let r = 0, i = 0; ny + r * 40 < mid + q.deep * 0.4; r++) for (let k = 0; k < 9; k++, i++) { const x = -L + k * 44 + (r % 2 ? 22 : 0), y = ny + 26 + r * 40, j = (n: number) => (some(i * 9 + n) - 0.5) * 10; b.p(`M${x - 17 + j(1)} ${y - 14 + j(2)}L${x + 15 + j(3)} ${y - 16 + j(4)}L${x + 18 + j(5)} ${y + 12 + j(6)}L${x + 1 + j(7)} ${y + 18}L${x - 18 + j(8)} ${y + 11}Z`, P[i % P.length]); } }
      if (c.kind === "lamb") for (let i = 0; i < 40; i++) { const x = -L + 10 + q.long * some(i * 3), y = top + q.deep * 0.95 * some(i * 7 + 2); b.l(`M${x - 11} ${y}Q${x} ${y - 16} ${x + 11} ${y}`, i % 2 ? c.mark : pale(c.coat, 0.5), 4); }
      if (c.kind === "deer") for (let i = 0; i < 16; i++) b.o(-L * 0.8 + q.long * 0.7 * some(i * 3), top + 14 + q.deep * 0.4 * some(i * 7), 4.6, c.light);
    });
    if (c.kind === "lamb") for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, x = -L * 0.08 + Math.cos(a) * L * 0.94, y = mid + 2 + Math.sin(a) * q.deep * 0.44, r = 19 + 5 * some(i); b.o(x, y, r, c.coat); b.at(x, y, () => b.l(`M-13 -6Q0 ${-r - 3} 13 -6`, c.mark, 3.6), 1, a + Math.PI / 2); }
    if (c.outfit === "blanket") { const x = c.kind === "camel" ? -L * 0.05 : -L * 0.1, t = c.kind === "camel" ? top - 112 : top - 6, e = mid + q.deep * 0.3, bd = c.kind === "camel" ? `M${x - 74} ${top - 40}C${x - 40} ${t} ${x + 40} ${t} ${x + 74} ${top - 40}L${x + 92} ${e}L${x - 92} ${e}Z` : `M${x - 60} ${t + 6}Q${x} ${t - 8} ${x + 60} ${t + 6}L${x + 70} ${e}L${x - 70} ${e}Z`; cloth(b, c, bd, c.outfitColor, [x - 92, t, x + 92, e]); inside(b, bd, () => { b.b(x - 100, e - 34, 200, 12, 0, c.neckColor); b.b(x - 100, e - 16, 200, 8, 0, c.trim); }); for (let i = 0; i < 9; i++) { const u = (i - 4) / 4, tx = x + u * (c.kind === "camel" ? 88 : 66); b.line([[tx, e], [tx + (o.go ? Math.sin(w * 2 + i) * 3 : 0), e + 17]], c.neckColor, 5); b.o(tx, e + 20, 5, c.trim); } }
    b.at(nx, ny, () => sideHead(b, c, o), q.head);
  });
}
function sideHead(b: Brush, c: Creature, now: Now) { // about 110 long, the neck joins at (0, 0)
  const k = c.kind, C = c.coat, L = c.light, m = now.mood ?? "calm", long = ["camel", "giraffe", "deer"].includes(k);
  const lid = (x: number, y: number, r: number) => eye(b, c, x, y, r, 1, now, { skin: C, dot: true, lid: k === "camel" ? 0.24 : 0 });
  if (k === "elephant") { b.o(20, -16, 56, C, 58); const s = Math.sin((now.sec ?? 0) * 1.6) * 8; b.l(`M58 0C92 30 ${84 + s} 80 ${88 + s} 116Q${92 + s} 136 ${110 + s} 128`, C, 34); b.p("M52 28C70 44 90 46 102 36C88 34 74 24 66 10Z", "#fbf1de"); paint(b, c, "M-24 -58C24 -78 40 -20 24 30C10 60 -40 44 -46 4C-50 -28 -42 -50 -24 -58Z", dark(C, 0.1), [-50, -70, 38, 52]); lid(46, -22, 6); return; }
  if (k === "giraffe") { b.limb([-2, -34], 5, [-6, -66], 5, dark(C, 0.12)); b.o(-6, -70, 8, c.mark); b.limb([14, -34], 5, [16, -66], 5, C); b.o(16, -70, 8, c.mark); }
  if (k === "deer") for (const [x, col] of [[-10, "#b98a60"], [6, "#e6b98a"]] as [number, string][]) { b.l(`M${x} -34C${x - 10} -80 ${x - 40} -90 ${x - 34} -140`, col, 8); b.l(`M${x - 16} -76C${x + 10} -86 ${x + 14} -104 ${x + 14} -120`, col, 6.5); b.l(`M${x - 32} -104Q${x - 56} -110 ${x - 62} -130`, col, 6); }
  const head = long ? "M-30 4C-36 -30 -8 -48 20 -44C46 -40 62 -24 92 -16C112 -10 114 12 100 22C80 32 50 22 26 26C0 32 -26 26 -30 4Z" : k === "dog" || k === "puppy" || k === "fox" ? "M-34 6C-40 -30 -12 -50 16 -46C36 -42 44 -26 78 -16C94 -10 92 10 76 16C52 24 34 30 10 32C-16 34 -32 26 -34 6Z" : "M-36 6C-42 -34 -10 -54 20 -48C46 -42 52 -22 64 -12C74 -2 68 22 48 28C24 36 -32 38 -36 6Z";
  paint(b, c, head, C, [-38, -52, long ? 112 : 88, 36], { n: 12, deep: 0.14 });
  inside(b, head, () => { b.p(long ? "M66 -30L120 -30L120 40L60 40Q78 4 66 -30Z" : "M34 2Q60 -10 100 -20L100 50L10 44Q24 14 34 2Z", k === "cat" && c.pattern === "plain" ? pale(C, 0.14) : L); if (c.pattern === "stripes" || c.pattern === "tabby") for (const x of [-26, -10, 6]) b.p(`M${x} -60Q${x + 8} -30 ${x - 2} -12Q${x + 16} -30 ${x + 12} -60Z`, c.mark); });
  const nose = long ? [98, -4] : k === "dog" || k === "puppy" || k === "fox" ? [82, -8] : [60, -10]; if (k === "camel") { b.l("M92 -6Q100 -10 104 -2", INK, 4); b.l("M104 10Q84 14 70 8", INK, 4); } else { b.o(nose[0], nose[1], k === "giraffe" ? 4 : 8, INK, 6); b.l(`M${nose[0] - 4} ${nose[1] + 17}Q${nose[0] - 22} ${nose[1] + (m === "happy" ? 26 : 20)} ${nose[0] - 34} ${nose[1] + (m === "happy" ? 12 : 16)}`, INK, 3.6); }
  lid(long ? 24 : 26, -18, long ? 9 : 8);
  const er = k === "cat" || k === "fox" ? "M-22 -36L-14 -84L16 -44Z" : k === "rabbit" ? "M-20 -30C-60 -70 -70 -120 -52 -124C-30 -116 -6 -70 2 -40Z" : k === "dog" || k === "puppy" ? "M-20 -40C6 -46 10 -10 2 30C-8 48 -28 44 -30 20Z" : k === "tiger" || k === "leopard" || k === "bear" ? "M-28 -34C-34 -66 2 -70 2 -42Z" : "M-20 -30C-50 -52 -62 -46 -66 -34C-54 -18 -34 -14 -16 -18Z";
  paint(b, c, er, k === "tiger" ? c.mark : dark(C, 0.12), [-66, -84, 16, 44], { n: 4 }); if (k === "camel") for (let i = 0; i < 6; i++) b.l(`M${-20 + i * 7} -36Q${-28 + i * 8} -56 ${-32 + i * 10} -${58 + 8 * some(i)}`, i % 2 ? c.mark : dark(C, 0.18), 8); if (k === "lamb") for (const [x, y, r] of [[-20, -44, 16], [0, -52, 18], [18, -46, 13], [-34, -24, 15]]) b.o(x, y, r, pale(C, 0.3));
}
