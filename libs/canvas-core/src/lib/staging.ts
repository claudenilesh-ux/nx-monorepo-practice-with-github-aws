// V3.06 stage 2: the ready-made parts a story is staged with. Places, props, people and a route map, drawn by us from flat
// shapes; the AI only names, colours and arranges them. One drawing for the web, the MP4 and the iPhone (Surface).
// Units: a grown-up is about 620 tall. y = 0 is the floor a person stands on, up is negative. A place is 2400 wide.
import { isDark, mixed } from "./colour";
import type { Pen, Surface } from "./elements";

export type Tones = { wall: string; wall2: string; floor: string; floor2: string; edge: string; dark: string; paper: string; accent: string; second: string; wood: string; wood2: string; glass: string; leaf: string; leaf2: string; metal: string };
const hsl = (h: number, s: number, l: number) => { const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return `#${f(0)}${f(8)}${f(4)}`; };
/** The colours of one story's world: every place, prop and piece of clothing is drawn from these, so scenes belong together. */
export function tonesOf(seed: number, night = false): Tones {
  const day = (seed * 47) % 360, h = night ? 195 + (day % 90) : day, warm = h > 20 && h < 75 ? ["#2b8c93", "#3f78c9", "#d6536d"] : h > 90 && h < 185 ? ["#ee7a4d", "#f0a634", "#d6536d"] : ["#f0a634", "#ee7350", "#2f9e94"], accent = night ? mixed(warm[seed % 3], "#ffffff", 0.12) : warm[seed % 3], m = (c: string, k = 0.12) => mixed(c, hsl(h, 0.5, night ? 0.2 : 0.8), night ? k + 0.3 : k);
  return night
    ? { wall: hsl(h, 0.32, 0.23), wall2: hsl(h, 0.34, 0.185), floor: hsl(h, 0.28, 0.3), floor2: hsl(h, 0.3, 0.26), edge: hsl(h, 0.36, 0.13), dark: hsl(h, 0.4, 0.1), paper: hsl(h, 0.25, 0.86), accent, second: hsl(h, 0.42, 0.5), wood: m("#a8713f"), wood2: m("#86562e"), glass: hsl(h, 0.5, 0.34), leaf: m("#3f8f5f"), leaf2: m("#2f6f4c"), metal: hsl(h, 0.14, 0.52) }
    : { wall: hsl(h, 0.42, 0.915), wall2: hsl(h, 0.36, 0.86), floor: hsl(h, 0.26, 0.82), floor2: hsl(h, 0.25, 0.775), edge: hsl(h, 0.26, 0.68), dark: hsl(h, 0.34, 0.19), paper: "#fffdf8", accent, second: hsl(h, 0.42, 0.56), wood: m("#c98f5a"), wood2: m("#a66f3f"), glass: hsl(205, 0.55, 0.86), leaf: m("#4fa56c"), leaf2: m("#3a8456"), metal: hsl(h, 0.12, 0.62) };
}

const deeper = (c: string, k: number) => mixed(c, "#24163a", k); // the shadow side of a colour

// ---- a few brushes ----
type XY = [number, number];
export type Brush = ReturnType<typeof brush>;
export function brush(c: Surface, pen: Pen) {
  const fill = (col: unknown) => { c.fillStyle = col; c.fill(); };
  const o = {
    c, pen,
    keep: (_key: string, draw: () => void) => draw(), // a part that looks the same every frame; the phone records it once under this name (stage-scene.ts)
    p: (d: string, col: string) => { c.fillStyle = col; c.fill(pen.path(d)); }, // a fixed outline (kept by the pen, so never one that changes from frame to frame)
    l: (d: string, col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = "round"; c.lineJoin = "round"; c.stroke(pen.path(d)); },
    o: (x: number, y: number, rx: number, col: string, ry = rx) => { c.save(); c.translate(x, y); c.scale(1, ry / rx); c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); fill(col); c.restore(); },
    b: (x: number, y: number, w: number, h: number, r: number, col: unknown) => { const q = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + q, y); c.lineTo(x + w - q, y); c.quadraticCurveTo(x + w, y, x + w, y + q); c.lineTo(x + w, y + h - q); c.quadraticCurveTo(x + w, y + h, x + w - q, y + h); c.lineTo(x + q, y + h); c.quadraticCurveTo(x, y + h, x, y + h - q); c.lineTo(x, y + q); c.quadraticCurveTo(x, y, x + q, y); c.closePath(); fill(col); },
    // a tapering limb from a to b
    limb: ([x0, y0]: XY, r0: number, [x1, y1]: XY, r1: number, col: string) => { const n = Math.hypot(x1 - x0, y1 - y0) || 1, u = (y0 - y1) / n, v = (x1 - x0) / n; c.beginPath(); c.moveTo(x0 + u * r0, y0 + v * r0); c.lineTo(x1 + u * r1, y1 + v * r1); c.lineTo(x1 - u * r1, y1 - v * r1); c.lineTo(x0 - u * r0, y0 - v * r0); c.closePath(); fill(col); o.o(x0, y0, r0, col); o.o(x1, y1, r1, col); },
    line: (pts: XY[], col: string, w: number, dash: number[] = []) => { c.save(); c.setLineDash(dash); c.strokeStyle = col; c.lineWidth = w; c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.restore(); },
    at: (x: number, y: number, f: () => void, s = 1, rot = 0, flip = false) => { c.save(); c.translate(x, y); if (rot) c.rotate(rot); c.scale(flip ? -s : s, s); f(); c.restore(); },
    veil: (a: number, f: () => void) => { c.save(); c.globalAlpha *= a; f(); c.restore(); },
    t: (s: string, x: number, y: number, size: number, col: string, align = "center", w = 800) => { c.font = `${w} ${size}px ${pen.fonts.sans}`; c.textAlign = align; c.textBaseline = "middle"; c.fillStyle = col; c.fillText(s, x, y); },
    shade: (x0: number, y0: number, x1: number, y1: number, a: string, b: string) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; },
    ground: (w: number, x = 0) => o.o(x, 2, w / 2, "rgba(20,14,40,0.13)", w * 0.045), // what stands on the floor touches it
  };
  return o;
}
const some = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }; // the same "random" every frame

// ---- people ----
export const HAIRS = ["short", "crop", "curls", "bald", "bob", "long", "bun", "ponytail"] as const;
export const WEARS = ["tee", "hoodie", "shirt", "jacket", "dress"] as const;
export type Who = { hair: (typeof HAIRS)[number]; wear: (typeof WEARS)[number]; build: "man" | "woman"; skin: string; hairColor: string; top: string; legs: string; shoes: string; bag?: string; beard?: boolean; glasses?: boolean };
export type Facing = "front" | "back" | "side";
export type Act = "stand" | "walk" | "wave" | "point" | "hold" | "think" | "shrug";
export type Mood = "calm" | "happy" | "worried" | "surprised";
export type Showing = { view: Facing; act: Act; mood?: Mood; sec: number; holds?: PropName; flip?: boolean; tones: Tones };
const HIP = -304, NECK = -500, HEAD = -566;
const ink = "#2a1d2e";

const blinks = (sec: number) => sec % 3.7 > 3.58;
function face(b: Brush, w: Who, mood: Mood, sec: number) {
  const blink = blinks(sec) ? 0.15 : 1, up = mood === "surprised" ? -5 : 0, lip = deeper(w.skin, 0.32);
  for (const s of [-1, 1]) { b.o(s * 18, HEAD + 4, 4.6, ink, 6 * blink); const tilt = mood === "worried" ? -s * 5 : 0; b.line([[s * 11, HEAD - 11 + up + (tilt ? s * tilt : 0)], [s * 26, HEAD - 11 + up - (tilt ? s * tilt : 0)]], deeper(w.hairColor, 0.1), 4.4); b.veil(0.35, () => b.o(s * 28, HEAD + 18, 8.5, "#f07a6a", 5.5)); }
  b.l(`M1 ${HEAD + 8}Q6 ${HEAD + 15} 0 ${HEAD + 17}`, lip, 3.4);
  if (mood === "happy") b.p(`M-13 ${HEAD + 25}Q0 ${HEAD + 28} 13 ${HEAD + 25}Q9 ${HEAD + 39} 0 ${HEAD + 39}Q-9 ${HEAD + 39} -13 ${HEAD + 25}Z`, "#8a2f3b");
  else if (mood === "surprised") b.o(0, HEAD + 30, 6, "#8a2f3b", 8);
  else b.l(mood === "worried" ? `M-10 ${HEAD + 31}Q0 ${HEAD + 24} 10 ${HEAD + 31}` : `M-10 ${HEAD + 27}Q0 ${HEAD + 34} 10 ${HEAD + 27}`, "#8a3a3f", 3.8);
  if (w.glasses) { for (const s of [-1, 1]) { b.c.beginPath(); b.c.arc(s * 18, HEAD + 4, 13.5, 0, Math.PI * 2); b.c.strokeStyle = ink; b.c.lineWidth = 3.4; b.c.stroke(); } b.line([[-5, HEAD + 3], [5, HEAD + 3]], ink, 3.4); }
}
function beard(b: Brush, w: Who) { if (w.beard) b.p(`M-49 ${HEAD + 2}C-50 ${HEAD + 36} -30 ${HEAD + 62} 0 ${HEAD + 62}C30 ${HEAD + 62} 50 ${HEAD + 36} 49 ${HEAD + 2}C42 ${HEAD + 18} 26 ${HEAD + 17} 15 ${HEAD + 19}Q0 ${HEAD + 15} -15 ${HEAD + 19}C-26 ${HEAD + 17} -42 ${HEAD + 18} -49 ${HEAD + 2}Z`, w.hairColor); }
// hair behind the head and shoulders
function hairUnder(b: Brush, w: Who, view: Facing) {
  const H = w.hairColor;
  if (w.hair === "long") b.p(view === "side" ? "M-8 -624C-66 -622 -74 -560 -66 -512C-62 -474 -72 -448 -60 -432C-36 -426 -10 -440 0 -470Z" : "M-58 -566C-60 -642 60 -642 58 -566C62 -512 74 -470 62 -436C40 -424 -40 -424 -62 -436C-74 -470 -62 -512 -58 -566Z", H);
  if (w.hair === "bob") b.p(view === "side" ? "M-6 -624C-66 -624 -70 -548 -62 -512C-40 -500 -16 -506 -2 -524Z" : "M-58 -566C-60 -642 60 -642 58 -566C62 -536 64 -516 56 -506C34 -500 -34 -500 -56 -506C-64 -516 -62 -536 -58 -566Z", H);
  if (w.hair === "curls") for (const [x, y, r] of [[-46, -590, 27], [-54, -556, 25], [-46, -526, 22], [0, -620, 32], [-26, -614, 28], [26, -614, 28], [46, -590, 27], [54, -556, 25], [46, -526, 22]]) if (view !== "side" || x < 30) b.o(x, y, r, H);
  if (w.hair === "bun") b.o(view === "side" ? -34 : 0, view === "side" ? -630 : -636, 25, H);
  if (w.hair === "ponytail" && view !== "back") b.p(view === "side" ? "M-40 -600C-92 -604 -98 -540 -80 -484C-66 -500 -56 -540 -38 -566Z" : "M34 -610C78 -604 84 -540 66 -486C52 -506 48 -550 30 -580Z", H);
}
function hairOver(b: Brush, w: Who, view: Facing) {
  const H = w.hairColor, shine = mixed(H, "#ffffff", 0.14);
  if (w.hair === "bald") return;
  if (view === "back") { // the whole back of the head
    b.p("M-54 -560C-60 -646 60 -646 54 -560C54 -534 40 -516 28 -512H-28C-40 -516 -54 -534 -54 -560Z", H);
    if (w.hair === "long") b.p("M-56 -566C-60 -644 60 -644 56 -566C60 -512 70 -470 58 -432C36 -420 -36 -420 -58 -432C-70 -470 -60 -512 -56 -566Z", H);
    if (w.hair === "bob") b.p("M-57 -566C-61 -644 61 -644 57 -566C61 -536 62 -512 54 -500C32 -494 -32 -494 -54 -500C-62 -512 -61 -536 -57 -566Z", H);
    if (w.hair === "curls") for (const [x, y, r] of [[-34, -590, 30], [34, -590, 30], [0, -606, 34], [-40, -552, 28], [40, -552, 28], [0, -550, 36], [-22, -524, 24], [22, -524, 24]]) b.o(x, y, r, H);
    if (w.hair === "bun") { b.o(0, -628, 27, H); b.l("M-14 -622Q0 -610 14 -622", shine, 4); }
    if (w.hair === "ponytail") { b.p("M-15 -590C-34 -550 -24 -500 0 -448C24 -500 34 -550 15 -590Z", deeper(H, 0.12)); b.b(-14, -596, 28, 12, 6, w.top); }
    b.veil(0.6, () => b.l("M-30 -592Q-12 -608 12 -604", shine, 5)); return;
  }
  if (view === "side") {
    if (w.hair === "short") b.p("M46 -584C44 -630 -8 -636 -36 -612C-58 -592 -56 -552 -44 -528C-36 -526 -28 -534 -26 -548C-18 -566 -2 -578 14 -582C26 -584 38 -582 46 -584Z", H);
    else if (w.hair === "crop") b.p("M42 -590C32 -622 -16 -626 -38 -604C-54 -586 -54 -556 -46 -534C-34 -536 -28 -548 -26 -560C-10 -580 20 -590 42 -590Z", H);
    else if (w.hair === "curls") for (const [x, y, r] of [[26, -608, 20], [2, -616, 26], [-26, -604, 28], [-42, -576, 26], [-42, -546, 22]]) b.o(x, y, r, H);
    else b.p("M46 -578C46 -630 -4 -634 -34 -614C-60 -592 -58 -544 -50 -516C-34 -514 -22 -524 -18 -542C-10 -566 8 -590 46 -578Z", H);
    b.veil(0.6, () => b.l("M-26 -602Q-6 -618 18 -612", shine, 5)); return;
  }
  if (w.hair === "short") b.p("M-53 -560C-64 -640 -16 -642 6 -632C42 -640 62 -606 53 -560C48 -574 44 -584 38 -592C14 -586 -14 -588 -30 -596C-42 -588 -48 -576 -53 -560Z", H);
  else if (w.hair === "crop") b.p("M-53 -560C-58 -644 58 -644 53 -560C48 -582 38 -594 24 -596H-24C-38 -594 -48 -582 -52 -562Z", H);
  else if (w.hair === "curls") for (const [x, y, r] of [[-34, -606, 22], [-10, -612, 22], [14, -612, 22], [36, -604, 21], [-49, -582, 17], [50, -582, 17]]) b.o(x, y, r, H);
  else if (w.hair === "bob") b.p("M-56 -540C-66 -654 66 -654 56 -540C50 -556 48 -572 46 -588C20 -578 -20 -578 -46 -588C-48 -572 -50 -556 -56 -540Z", H); // a fringe
  else b.p("M-55 -540C-66 -654 66 -654 55 -540C50 -570 30 -592 -8 -602C-20 -588 -46 -576 -55 -540Z", H); // parted at the side
  b.veil(0.6, () => b.l("M-30 -604Q-14 -616 8 -614", shine, 5));
}

/** One person, feet at (0, 0). sec: seconds since they came on (the walk, the breath and the blink follow it). */
export function person(b: Brush, w: Who, s: Showing) {
  const { c } = b, { view, act, sec } = s, mood = s.mood ?? "calm", side = view === "side", wide = w.build === "man" ? 1 : 0.88, T = w.top, T2 = deeper(T, 0.2), L2 = deeper(w.legs, 0.22), S2 = deeper(w.skin, 0.16), dress = w.wear === "dress"; let T3 = T;
  const walk = act === "walk", ph = sec * Math.PI * 2 * 0.92, breath = walk ? 0 : Math.sin(sec * 1.9) * 1.8;
  c.save(); if (s.flip) c.scale(-1, 1);
  b.ground(side && walk ? 190 : 170);
  const shoe = (x: number, y: number, turn: number, near = true) => b.at(x, y, () => { if (side) { b.p("M-17 -18H12C20 -8 46 -10 48 6C48 12 46 14 42 14H-17C-22 6 -22 -8 -17 -18Z", near ? w.shoes : deeper(w.shoes, 0.18)); b.b(-19, 9, 67, 7, 3, "#fffdf8"); } else { b.p(view === "front" ? "M-19 -16H19C25 0 25 14 18 15H-18C-25 14 -25 0 -19 -16Z" : "M-17 -18H17C20 0 20 14 16 15H-16C-20 14 -20 0 -17 -18Z", w.shoes); b.b(-20, 10, 40, 6, 3, "#fffdf8"); } }, 1, turn);
  const hand = (x: number, y: number) => b.o(x, y, 15.5, w.skin);
  const sleeve = w.wear === "tee" || dress ? 0.45 : 1; // how much of the arm is covered
  const arm = (from: XY, el: XY, to: XY, near = true) => { const col = near ? T3 : T2, sk = near ? w.skin : S2, k = (a: XY, z: XY, q: number): XY => [a[0] + (z[0] - a[0]) * q, a[1] + (z[1] - a[1]) * q]; b.limb(from, 22, el, 17, sleeve < 1 ? sk : col); b.limb(el, 17, to, 14, sleeve < 1 ? sk : col); if (sleeve < 1) b.limb(from, 23.5, k(from, el, 0.62), 21.5, col); hand(to[0] + (to[0] - el[0]) * 0.1, to[1] + (to[1] - el[1]) * 0.1); };
  const swing = (o: XY, a: number, bend: number, l1: number, l2: number): [XY, XY] => { const e: XY = [o[0] + Math.sin(a) * l1, o[1] + Math.cos(a) * l1]; return [e, [e[0] + Math.sin(a + bend) * l2, e[1] + Math.cos(a + bend) * l2]]; };
  // legs: where each foot is; the body rides on the lower one, so feet never slide off the floor
  const step = (k: number) => { const a = ph + k * Math.PI, th = walk ? 0.46 * Math.sin(a) : k ? -0.05 : 0.06, kn = walk ? 0.1 + 0.85 * Math.max(0, Math.cos(a)) ** 1.4 : 0.03; const [knee, foot] = swing([0, HIP], th, -kn, 144, 138); return { knee, foot, turn: walk ? -(th - kn) * 0.75 : 0 }; };
  const legs = side ? [step(1), step(0)] : [], low = side ? Math.max(...legs.map((l) => l.foot[1])) : 0, lift = side ? -16 - low : walk ? -Math.abs(Math.sin(ph)) * 7 : 0;
  c.translate(0, lift);
  if (side) {
    const lean = walk ? 0.045 : 0, sh: XY = [-2, NECK + 26 + breath], holds = act === "hold" || act === "point";
    const armA = walk ? 0.5 * Math.sin(ph) : 0.04, far = holds ? swing(sh, act === "point" ? 1.45 : 0.75, act === "point" ? 0.1 : 0.75, 98, 92) : swing(sh, armA, 0.32, 98, 90), near = act === "point" ? swing(sh, 0.02, 0.2, 98, 90) : holds ? swing(sh, 0.62, 0.9, 98, 92) : swing(sh, -armA, 0.32, 98, 90);
    c.save(); c.translate(0, HIP); c.rotate(lean); c.translate(0, -HIP); arm(sh, far[0], far[1], false); c.restore();
    legs.forEach((l, i) => { const col = i ? (dress ? w.skin : w.legs) : dress ? S2 : L2, h: XY = [i ? -2 : 4, HIP]; b.limb(h, dress ? 27 : 35, l.knee, dress ? 19 : 25, col); b.limb(l.knee, dress ? 19 : 25, [l.foot[0], l.foot[1] - 6], dress ? 13 : 19, col); shoe(l.foot[0], l.foot[1], l.turn, !!i); });
    c.save(); c.translate(0, HIP); c.rotate(lean); c.translate(0, -HIP);
    b.keep(`side ${blinks(sec)}`, () => { hairUnder(b, w, view);
    b.limb([4, NECK + 6], 18, [8, HEAD + 26], 18, S2);
    if (dress) b.p("M-36 -478C-30 -500 26 -502 32 -474C40 -420 34 -372 36 -340C52 -280 64 -230 66 -196C20 -184 -40 -184 -70 -198C-58 -260 -42 -300 -42 -346C-46 -400 -44 -440 -36 -478Z", T);
    else { b.p("M-38 -476C-32 -502 26 -504 34 -474C44 -420 42 -340 38 -282C14 -272 -22 -272 -42 -282C-48 -350 -48 -430 -38 -476Z", T); if (w.wear === "hoodie") { b.p("M-34 -500C-52 -492 -56 -462 -36 -458C-14 -458 12 -470 22 -496Z", T2); b.b(-43, -296, 82, 16, 7, T2); } if (w.wear === "jacket") { b.p("M20 -500C40 -470 44 -340 40 -282H20C26 -350 24 -430 8 -500Z", "#f4efe6"); } if (w.wear === "shirt") b.p("M-10 -506H24L30 -486L2 -482Z", "#fffdf8"); }
    if (w.bag) { b.p("M-38 -480C-86 -484 -98 -450 -98 -400C-98 -350 -92 -326 -72 -324H-40C-34 -370 -34 -440 -38 -480Z", w.bag); b.b(-94, -388, 44, 50, 10, deeper(w.bag, 0.2)); b.l("M-24 -494C-2 -470 -2 -400 -26 -350", deeper(w.bag, 0.25), 11); }
    // the head, looking along the way
    b.p("M-44 -566C-46 -618 42 -622 46 -574C47 -566 54 -556 57 -549C58 -544 50 -543 49 -540C50 -520 38 -508 18 -508C-20 -506 -42 -530 -44 -566Z", w.skin);
    b.o(30, HEAD + 2, 4.6, ink, blinks(sec) ? 1 : 6.2); b.line([[22, HEAD - 13], [39, HEAD - 12 - (mood === "surprised" ? 5 : 0)]], deeper(w.hairColor, 0.1), 4.4); b.veil(0.35, () => b.o(24, HEAD + 20, 8.5, "#f07a6a", 6));
    if (w.beard) b.p("M50 -538C52 -516 36 -500 12 -502C-6 -504 -16 -520 -16 -548C-2 -532 12 -540 26 -540C36 -540 42 -534 50 -538Z", w.hairColor);
    b.l(mood === "happy" ? "M30 -534Q40 -526 47 -534" : mood === "worried" ? "M34 -527Q41 -533 47 -530" : "M34 -531Q41 -528 47 -532", "#8a3a3f", 3.8);
    hairOver(b, w, view); if (w.hair !== "long" && w.hair !== "bob" && w.hair !== "curls") { b.o(-10, HEAD + 8, 10, w.skin, 13); b.l(`M-10 ${HEAD + 3}Q-15 ${HEAD + 9} -9 ${HEAD + 13}`, S2, 3); }
    if (w.glasses) { c.beginPath(); c.arc(31, HEAD + 3, 13, 0, Math.PI * 2); c.strokeStyle = ink; c.lineWidth = 3.4; c.stroke(); b.line([[18, HEAD + 1], [-6, HEAD - 2]], ink, 3.4); } });
    if (s.holds && holds && act === "hold") b.at((near[1][0] + far[1][0]) / 2 + 26, near[1][1] + 12, () => prop({ ...b, ground: () => undefined }, s.holds as PropName, s.tones, sec), HELD[s.holds] ?? 0.6);
    arm(sh, near[0], near[1]); c.restore(); c.restore(); return;
  }
  // from the front, or from behind
  const back = view === "back", sx = 60 * wide, hx = 27 * wide, sway = walk ? Math.sin(ph) * 5 : 0;
  const part = (name: string, draw: () => void) => (walk ? draw() : b.keep(`${view} ${name}`, draw)); // standing still, only the arms and the eyes move
  part("legs", () => { if (!back) hairUnder(b, w, view);
  for (const q of [-1, 1]) { // legs; walking towards or away from us each foot lifts in turn
    const up = walk ? Math.max(0, Math.sin(ph + (q > 0 ? 0 : Math.PI))) * 34 : 0, col = dress ? w.skin : q > 0 ? w.legs : mixed(w.legs, L2, 0.45), x = q * hx;
    b.limb([x, HIP + 8], dress ? 25 : 32, [x + q * 3, -158 - up * 0.4], dress ? 18 : 25, col); b.limb([x + q * 3, -158 - up * 0.4], dress ? 18 : 25, [x + q * 4, -26 - up], dress ? 13 : 20, col); shoe(x + q * 5, -15 - up, 0);
  } });
  c.translate(sway, 0);
  const sh = (q: number): XY => [q * (sx - 9), NECK + 30 + breath], rest = (q: number): [XY, XY] => { const a = walk ? Math.sin(ph) * q * 0.12 : 0; return [[q * (sx + 13), NECK + 128 + a * 60], [q * (sx + 12), NECK + 212 + a * 110]]; };
  const wave = Math.sin(sec * 7) * 0.22;
  const pose = (q: number): [XY, XY] => act === "wave" && q > 0 ? [[sx + 58, NECK - 6], [sx + 62 + Math.sin(wave) * 90, NECK - 96]] : act === "point" && q > 0 ? [[sx + 74, NECK + 22], [sx + 160, NECK - 18]] : act === "hold" ? [[q * (sx + 20), NECK + 122], [q * 34, NECK + 128]] : act === "think" && q > 0 ? [[sx + 26, NECK + 118], [26, NECK + 14]] : act === "think" ? [[-sx - 18, NECK + 126], [24, NECK + 132]] : act === "shrug" ? [[q * (sx + 26), NECK + 116], [q * (sx + 92), NECK + 70]] : rest(q);
  const front = (q: number) => act !== "stand" && act !== "walk" && !(act === "wave" || act === "point" ? q < 0 : false);
  for (const q of [-1, 1]) if (!front(q) || back) { const [e, h] = pose(q); arm(sh(q), e, h, q > 0); }
  part(`body ${blinks(sec)}`, () => {
  if (!back) { b.limb([0, NECK + 10], 19, [0, HEAD + 30], 19, S2); }
  const X = (n: number) => +(n * wide).toFixed(1), waist = w.build === "man" ? 56 : 47;
  if (dress) b.p(`M${X(-66)} -466C${X(-60)} -496 -26 -502 0 -502C26 -502 ${X(60)} -496 ${X(66)} -466L${X(52)} -356C66 -290 84 -236 88 -196C50 -180 -50 -180 -88 -196C-84 -236 -66 -290 ${X(-52)} -356Z`, T);
  else b.p(`M${X(-70)} -464C${X(-64)} -496 -28 -503 0 -503C28 -503 ${X(64)} -496 ${X(70)} -464C${X(66)} -400 ${waist} -350 ${X(61)} -284C40 -272 -40 -272 ${X(-61)} -284C-${waist} -350 ${X(-66)} -400 ${X(-70)} -464Z`, T);
  b.veil(0.5, () => b.p(`M${X(-70)} -464C${X(-66)} -400 -${waist} -350 ${X(-61)} -284C-50 -278 -40 -275 -30 -275C-44 -350 -46 -430 -40 -498C${X(-60)} -494 ${X(-66)} -482 ${X(-70)} -464Z`, T2)); // the side away from the light
  if (dress) b.b(-X(52), -366, X(104), 13, 6, T2);
  if (w.wear === "hoodie") { b.b(-X(62), -298, X(124), 17, 7, T2); if (back) b.p("M-40 -506C-46 -456 -22 -434 0 -434C22 -434 46 -456 40 -506Z", T2); else { b.p("M-34 -504C-30 -478 -12 -468 0 -468C12 -468 30 -478 34 -504C44 -494 40 -462 0 -456C-40 -462 -44 -494 -34 -504Z", T2); b.l("M-11 -462V-430M11 -462V-436", "#fffdf8", 4.4); b.p("M-34 -372H34L44 -318H-44Z", T2); } }
  if (w.wear === "jacket" && !back) { b.p("M-20 -503H20L26 -277H-26Z", "#f4efe6"); b.p("M-24 -503L-6 -440L-26 -400L-38 -498ZM24 -503L6 -440L26 -400L38 -498Z", T2); }
  if (w.wear === "shirt" && !back) { b.p("M-22 -506L0 -478L22 -506L28 -490L8 -464L0 -476L-8 -464L-28 -490Z", "#fffdf8"); b.l("M0 -470V-280", T2, 3.6); for (const y of [-440, -400, -360, -320]) b.o(0, y, 3.6, "#fffdf8"); }
  if (w.wear === "tee" && !back) b.p("M-24 -504C-16 -484 16 -484 24 -504C14 -500 -14 -500 -24 -504Z", w.skin);
  if (w.bag) { if (back) { b.p("M-46 -486C-50 -506 50 -506 46 -486C60 -440 60 -370 54 -326C40 -312 -40 -312 -54 -326C-60 -370 -60 -440 -46 -486Z", w.bag); b.b(-36, -400, 72, 66, 14, deeper(w.bag, 0.2)); b.b(-14, -508, 28, 12, 6, deeper(w.bag, 0.3)); b.l("M-28 -450H28", deeper(w.bag, 0.28), 5); } else for (const q of [-1, 1]) b.line([[q * 36, NECK + 2], [q * 44, NECK + 60], [q * 42, NECK + 122]], deeper(w.bag, 0.1), 13); }
  if (back) { b.limb([0, NECK + 4], 19, [0, HEAD + 30], 19, S2); hairUnder(b, w, view); }
  for (const q of [-1, 1]) if (w.hair !== "long" && w.hair !== "bob" && w.hair !== "curls") b.o(q * 50, HEAD + 6, 9, S2, 12);
  b.p("M-50 -570C-52 -628 52 -628 50 -570C50 -530 30 -506 0 -506C-30 -506 -50 -530 -50 -570Z", w.skin);
  if (!back) { beard(b, w); face(b, w, mood, sec); }
  hairOver(b, w, view); });
  if (act === "hold" && s.holds && !back) b.at(0, NECK + 150, () => prop({ ...b, ground: () => undefined }, s.holds as PropName, s.tones, sec), HELD[s.holds] ?? 0.6);
  if (!back) for (const q of [-1, 1]) if (front(q)) { const [e, h] = pose(q); if (act !== "think") arm(sh(q), e, h, true); else { const [x, y] = sh(q), l = T; T3 = mixed(T, "#ffffff", 0.13); arm([x, y], e, h, true); T3 = l; } }
  c.restore();
}

// ---- props: each stands on (0, 0) ----
type Draw = (b: Brush, T: Tones, sec: number) => void;
const pot = (b: Brush, T: Tones) => { b.p("M-46 -84H46L36 0H-36Z", T.accent); b.b(-52, -96, 104, 22, 8, deeper(T.accent, 0.16)); };
const leaf = (b: Brush, x: number, y: number, s: number, rot: number, col: string, rib: string) => b.at(x, y, () => { b.p("M0 0C-46 -50 -40 -130 0 -180C40 -130 46 -50 0 0Z", col); b.l("M0 -8V-150", rib, 4); }, s, rot);
const crown = (b: Brush, T: Tones, sec: number) => { const w = Math.sin(sec * 1.1) * 4; for (const [x, y, r, k] of [[-92, -430, 92, 1], [88, -420, 96, 1], [0, -500, 128, 0], [-46, -390, 84, 0], [52, -384, 82, 1]]) b.o(x + w * (y / -400), y, r, k ? T.leaf2 : T.leaf); b.veil(0.35, () => { b.o(-26 + w, -540, 58, "#ffffff", 34); b.o(-100 + w, -462, 34, "#ffffff", 20); }); };
const wheel = (b: Brush, x: number, y: number, r: number, T: Tones, turn = 0) => { b.o(x, y, r, T.dark); b.o(x, y, r * 0.56, T.metal); b.at(x, y, () => { for (let i = 0; i < 3; i++) b.at(0, 0, () => b.b(-r * 0.5, -r * 0.06, r, r * 0.12, 2, T.dark), 1, (i * Math.PI) / 3); }, 1, turn); b.o(x, y, r * 0.16, T.paper); };
const shelfOf = (b: Brush, T: Tones, fill: number) => { b.ground(430); b.b(-204, -640, 408, 640, 10, T.wood2); b.b(-190, -626, 380, 604, 4, deeper(T.wood2, 0.16)); const C = [T.accent, T.paper, T.second, "#f2b544", T.leaf, "#e5735f"]; for (let r = 0; r < 4; r++) { const y = -484 + r * 152; for (let i = 0; i < 9; i++) { const n = r * 9 + i, h = 62 + some(n + fill) * 46, x = -182 + i * 41, k = Math.floor(some(n + 40 + fill) * 3), col = C[(Math.floor(i / 2) + r * 2 + Math.floor(some(fill + r) * 6)) % 6]; if (k === 0) { b.b(x, y - h, 34, h, 5, col); b.b(x + 5, y - h * 0.62, 24, h * 0.3, 3, mixed(col, "#ffffff", 0.5)); } else if (k === 1) { b.b(x + 11, y - h, 12, 20, 3, deeper(col, 0.24)); b.b(x + 3, y - h + 15, 28, h - 15, 9, col); } else { b.b(x + 2, y - h * 0.7, 31, h * 0.7, 8, col); b.b(x + 2, y - h * 0.7, 31, 11, 5, T.metal); } } b.b(-196, y, 392, 15, 3, T.wood); } };
const PROPS = {
  sofa: (b, T) => { b.ground(520); const A = T.second, D = deeper(A, 0.16); b.b(-236, -250, 472, 200, 44, D); b.b(-222, -236, 218, 150, 30, A); b.b(4, -236, 218, 150, 30, A); b.b(-222, -132, 218, 74, 22, mixed(A, "#ffffff", 0.14)); b.b(4, -132, 218, 74, 22, mixed(A, "#ffffff", 0.14)); b.b(-262, -186, 66, 158, 30, D); b.b(196, -186, 66, 158, 30, D); b.b(-240, -62, 480, 38, 14, D); for (const x of [-216, 200]) b.b(x, -28, 16, 28, 5, T.wood2); b.at(-150, -116, () => b.b(-44, -78, 88, 88, 18, T.accent), 1, -0.16); },
  lamp: (b, T) => { b.ground(120); b.b(-5, -480, 10, 476, 4, T.dark); b.b(-46, -12, 92, 12, 6, T.dark); if (isDark(T.wall)) b.veil(0.22, () => b.p("M-84 -470L-190 -60H190L84 -470Z", "#ffd98a")); b.p("M-54 -596H54L88 -466H-88Z", T.accent); b.veil(0.35, () => b.p("M-54 -596H-14L-34 -466H-88Z", "#ffffff")); },
  plant: (b, T, s) => { b.ground(120); const w = Math.sin(s * 0.9) * 0.02; for (const [x, k, r, z] of [[-14, 0.92, -0.95, 1], [14, 0.95, 0.95, 1], [-8, 1.2, -0.5, 0], [8, 1.22, 0.52, 1], [0, 1.4, 0.02, 0]]) leaf(b, x, -88, k, r + w, z ? T.leaf2 : T.leaf, z ? T.leaf : T.leaf2); pot(b, T); },
  tv: (b, T) => { b.ground(480); b.b(-240, -128, 480, 112, 12, T.wood); b.b(-228, -116, 222, 88, 8, T.wood2); b.b(6, -116, 222, 88, 8, T.wood2); for (const x of [-30, 30]) b.o(x, -72, 6, T.paper); for (const x of [-210, 190]) b.b(x, -18, 20, 18, 4, T.dark); b.b(-24, -160, 48, 36, 4, T.dark); b.b(-214, -412, 428, 256, 16, T.dark); b.b(-200, -398, 400, 228, 8, T.glass); b.p("M-200 -230L-90 -320L-10 -250L70 -330L200 -220V-178Q200 -170 192 -170H-192Q-200 -170 -200 -178Z", T.leaf); b.o(110, -348, 26, "#ffd35c"); b.veil(0.2, () => b.p("M-200 -398H-60L-160 -170H-200Z", "#ffffff")); },
  clock: (b, T, s) => { b.o(0, -70, 70, T.dark); b.o(0, -70, 58, T.paper); for (let i = 0; i < 12; i++) b.at(0, -70, () => b.b(-2.5, -52, 5, i % 3 ? 7 : 13, 2, T.dark), 1, (i * Math.PI) / 6); b.at(0, -70, () => b.b(-4, -32, 8, 36, 4, T.dark), 1, 5.2 + s * 0.02); b.at(0, -70, () => b.b(-3, -46, 6, 52, 3, T.accent), 1, s * 0.5); b.o(0, -70, 6, T.dark); },
  desk: (b, T) => { b.ground(520); b.b(-250, -226, 500, 24, 8, T.wood); b.b(-250, -208, 500, 8, 2, T.wood2); b.b(-232, -202, 18, 202, 4, T.wood2); b.b(86, -202, 148, 190, 8, T.wood); for (const y of [-194, -134, -74]) { b.b(96, y, 128, 52, 6, T.wood2); b.b(142, y + 22, 36, 8, 4, T.paper); } },
  chair: (b, T) => { b.ground(190); b.b(-70, -390, 140, 178, 34, T.second); b.b(-56, -376, 112, 150, 26, mixed(T.second, "#ffffff", 0.14)); b.b(-9, -220, 18, 60, 4, T.dark); b.b(-86, -190, 172, 40, 18, T.second); b.b(-8, -152, 16, 110, 4, T.dark); b.line([[-74, -16], [0, -46], [74, -16]], T.dark, 14); for (const x of [-76, 0, 76]) b.o(x, -10, 11, T.dark); },
  laptop: (b, T) => { b.p("M-104 -150Q-104 -160 -94 -160H94Q104 -160 104 -150V-16H-104Z", T.dark); b.b(-92, -148, 184, 124, 5, T.paper); b.b(-78, -132, 88, 12, 6, T.accent); for (const [y, w] of [[-110, 140], [-90, 116], [-70, 150]]) b.b(-78, y, w, 9, 4, T.edge); b.p("M-124 -16H124L134 -4Q134 0 128 0H-128Q-134 0 -134 -4Z", T.metal); },
  cup: (b, T, s) => { for (let i = 0; i < 2; i++) { const p = (s * 0.4 + i / 2) % 1; b.veil(0.5 * (1 - p) * Math.min(1, p * 5), () => b.line([[-12 + i * 24, -106 - p * 46], [-4 + i * 24 + Math.sin(p * 7) * 7, -124 - p * 46], [-12 + i * 24, -142 - p * 46]], T.paper, 7)); } b.l("M42 -74C78 -78 78 -28 38 -28", deeper(T.accent, 0.14), 12); b.p("M-46 -92H46V-34Q46 0 14 0H-14Q-46 0 -46 -34Z", T.accent); b.o(0, -92, 46, "#6b4028", 9); b.veil(0.3, () => b.b(-34, -78, 12, 56, 6, "#ffffff")); },
  books: (b, T) => { b.b(-90, -34, 180, 34, 5, T.second); b.b(-76, -28, 160, 22, 3, T.paper); b.b(-78, -66, 164, 32, 5, T.accent); b.b(-70, -60, 150, 20, 3, T.paper); b.b(-84, -96, 158, 30, 5, T.leaf2); b.b(-70, -90, 138, 18, 3, T.paper); for (const [y, h, col] of [[-34, 34, T.second], [-66, 32, T.accent], [-96, 30, T.leaf2]] as const) b.b(-90 + (y === -66 ? 12 : y === -96 ? 6 : 0), y, 26, h, 5, col); },
  shelf: (b, T) => shelfOf(b, T, 0),
  bookcase: (b, T) => { b.ground(430); b.b(-204, -640, 408, 640, 10, T.wood); b.b(-190, -626, 380, 604, 4, deeper(T.wood2, 0.2)); const C = [T.accent, T.second, "#f2e6cf", T.leaf2, "#e5a13f", deeper(T.second, 0.3)]; for (let r = 0; r < 4; r++) { const y = -484 + r * 152; let x = -182, i = r * 17; const end = [182, 60, 182, 96][r]; while (x < end) { const w = 17 + some(i) * 17, h = 84 + some(i + 7) * 38, col = C[Math.floor(some(i + 90) * 6)]; if (x + w > end) break; b.b(x, y - h, w, h, 3, col); b.b(x + 3, y - h + 13, w - 6, 6, 2, mixed(col, "#ffffff", 0.45)); x += w + 2; i++; } if (r === 1) b.at(124, y, () => b.at(0, 0, () => { leaf(b, -6, -30, 0.36, -0.6, T.leaf, T.leaf2); leaf(b, 6, -30, 0.36, 0.6, T.leaf, T.leaf2); leaf(b, 0, -30, 0.42, 0, T.leaf2, T.leaf); b.p("M-24 -40H24L18 0H-18Z", T.paper); })); if (r === 3) { b.b(112, y - 72, 60, 72, 6, T.accent); b.b(124, y - 50, 36, 28, 4, T.paper); } b.b(-196, y, 392, 15, 3, T.wood); } },
  fridge: (b, T) => { b.ground(260); b.b(-124, -600, 248, 594, 18, T.metal); b.b(-112, -588, 224, 500, 8, T.dark); b.b(-104, -580, 208, 484, 5, mixed(T.glass, "#ffffff", 0.4)); for (let r = 0; r < 4; r++) { const y = -472 + r * 120; for (let i = 0; i < 5; i++) { const x = -92 + i * 38; if (r % 2) { b.b(x, y - 62, 32, 62, 5, i % 2 ? T.second : T.accent); } else { b.p(`M${x + 2} ${y}V${y - 54}L${x + 10} ${y - 72}V${y - 84}H${x + 24}V${y - 72}L${x + 32} ${y - 54}V${y}Z`, "#fffdf8"); b.b(x + 9, y - 90, 16, 10, 3, T.second); b.b(x + 2, y - 40, 30, 20, 2, T.second); } } b.b(-104, y, 208, 8, 2, T.metal); } b.veil(0.28, () => b.p("M-104 -580H-10L-90 -96H-104Z", "#ffffff")); b.b(96, -420, 12, 150, 6, T.paper); b.b(-112, -76, 224, 58, 6, deeper(T.metal, 0.2)); },
  cart: (b, T, s) => { b.ground(280); for (const [x, y, r, col] of [[-52, -196, 34, "#e5735f"], [6, -204, 38, "#f2b544"], [58, -196, 32, T.leaf]] as const) b.o(x, y, r, col); b.b(-20, -286, 34, 96, 8, T.paper); b.b(-14, -300, 22, 20, 4, T.second); b.veil(0.5, () => b.p("M-110 -214H122L98 -96H-88Z", T.paper)); b.l("M-164 -272H-134L-88 -84H104M-112 -206H124L100 -96H-90M-60 -206L-52 -96M-4 -206V-96M58 -206L50 -96M-104 -160H114", T.metal, 9); b.l("M-172 -272H-138", T.accent, 18); b.l("M-88 -84L-72 -42H94", T.metal, 9); wheel(b, -62, -20, 20, T, s * 4); wheel(b, 84, -20, 20, T, s * 4); },
  till: (b, T) => { b.ground(440); b.b(-214, -212, 428, 204, 10, T.second); b.b(-196, -190, 392, 160, 6, deeper(T.second, 0.14)); b.b(-228, -232, 456, 28, 8, T.wood); b.b(-206, -240, 220, 12, 5, T.dark); b.b(96, -272, 18, 44, 3, T.dark); b.b(48, -374, 118, 108, 10, T.dark); b.b(58, -364, 98, 72, 5, T.glass); b.b(68, -350, 56, 11, 5, T.accent); b.b(68, -330, 74, 9, 4, T.metal); b.b(-150, -312, 56, 72, 6, "#e5735f"); b.b(-86, -290, 44, 50, 6, "#f2b544"); },
  parcel: (b, T) => { b.ground(200); b.b(-92, -150, 184, 150, 8, "#d3a26a"); b.b(-92, -150, 184, 42, 8, "#deb27e"); b.b(-18, -150, 36, 150, 0, "#efd2a4"); b.b(34, -58, 46, 36, 3, T.paper); b.b(40, -50, 30, 5, 2, T.dark); b.b(40, -40, 22, 5, 2, T.dark); },
  suitcase: (b, T) => { b.ground(130); b.l("M-24 -196V-268H24V-196", T.metal, 8); b.b(-32, -276, 64, 14, 7, T.dark); b.b(-60, -200, 120, 186, 20, "#e8a93c"); for (const x of [-34, -6, 22]) b.b(x, -186, 12, 158, 6, "#cf8f28"); for (const x of [-40, 40]) b.o(x, -9, 11, T.dark); },
  bench: (b, T) => { b.ground(400); for (const y of [-196, -160]) b.b(-190, y, 380, 26, 8, T.wood); b.b(-196, -106, 392, 26, 8, T.wood); b.b(-196, -84, 392, 9, 3, T.wood2); for (const x of [-156, 140]) { b.b(x, -204, 14, 204, 5, T.dark); b.b(x - 18, -8, 50, 8, 4, T.dark); } },
  tree: (b, T, s) => { b.ground(190); b.p("M-26 0C-16 -120 -20 -240 -14 -340H14C20 -240 16 -120 26 0Z", T.wood2); b.l("M0 -230L52 -310M-2 -270L-46 -330", T.wood2, 14); crown(b, T, s); },
  streetlight: (b, T) => { b.ground(80); b.b(-8, -900, 16, 896, 5, T.dark); b.b(-24, -40, 48, 40, 8, T.dark); b.l("M0 -890C0 -950 50 -954 112 -950", T.dark, 14); if (isDark(T.wall)) b.veil(0.2, () => b.p("M80 -936L-60 0H340L172 -936Z", "#ffe09a")); b.b(76, -962, 100, 26, 12, T.dark); b.b(86, -942, 80, 12, 6, "#ffe9b0"); },
  car: (b, T, s) => { b.ground(620); const A = T.accent, D = deeper(A, 0.16); b.p("M-166 -196C-136 -276 -106 -298 -56 -300H76C126 -298 162 -254 196 -192Z", D); b.p("M-134 -198C-112 -258 -92 -276 -52 -278H4V-198ZM22 -278H72C108 -276 136 -240 160 -198H22Z", T.glass); b.veil(0.35, () => b.p("M-88 -272L-120 -198H-86L-50 -278ZM70 -278L46 -198H70L98 -272Z", "#ffffff")); b.p("M-300 -118C-300 -180 -270 -196 -200 -200H200C264 -192 306 -170 306 -110V-70Q306 -48 282 -48H-280Q-300 -48 -300 -70Z", A); b.b(-300, -88, 606, 16, 6, D); b.b(270, -146, 34, 26, 10, "#fff1c4"); b.b(-300, -150, 24, 30, 8, "#e5573f"); b.b(-40, -170, 40, 9, 4, D); wheel(b, -178, -52, 54, T, s * 6); wheel(b, 184, -52, 54, T, s * 6); },
  laser: (b, T, s) => { b.ground(200); const a = Math.sin(s * 1.3) * 0.5; b.at(0, -330, () => { b.veil(0.26, () => b.p("M0 0L330 -90V90Z", "#ff4d5e")); b.line([[0, 0], [330, 0]], "#ff4d5e", 7); b.o(330, 0, 15, "#ff4d5e"); }, 1, -Math.PI / 2 + a); b.line([[-86, -6], [0, -230], [86, -6]], T.dark, 14); b.line([[0, -230], [0, -6]], T.dark, 12); b.b(-46, -262, 92, 40, 12, T.metal); b.b(-58, -376, 116, 118, 26, T.dark); b.b(-42, -346, 84, 34, 14, "#ff4d5e"); b.veil(0.5, () => b.b(-34, -340, 26, 10, 5, "#ffffff")); },
  floorplan: (b, T, s) => { b.ground(420); b.line([[-150, -4], [-96, -230]], T.wood2, 16); b.line([[150, -4], [96, -230]], T.wood2, 16); b.b(-230, -590, 460, 390, 16, T.dark); b.b(-214, -574, 428, 358, 8, "#1f5fae"); b.veil(0.18, () => { for (let i = 1; i < 10; i++) b.b(-214 + i * 43, -574, 3, 358, 0, "#ffffff"); for (let i = 1; i < 8; i++) b.b(-214, -574 + i * 45, 428, 3, 0, "#ffffff"); });
    const W = "#ffffff"; b.line([[-60, -240], [-186, -240], [-186, -548], [186, -548], [186, -240], [0, -240]], W, 11); b.line([[36, -548], [36, -470]], W, 11); b.line([[36, -404], [36, -240]], W, 11); b.b(-168, -530, 118, 46, 12, "#9fd0ff"); b.b(-168, -530, 118, 16, 8, W); b.o(-86, -400, 30, "#9fd0ff"); b.b(66, -530, 100, 74, 8, "#9fd0ff"); b.b(74, -522, 34, 58, 6, W); b.b(120, -300, 48, 42, 6, "#9fd0ff"); // walls, a door, a sofa, a table, a bed, a chair
    const way: [number, number][] = [[-160, -262], [-160, -450], [-128, -450], [-128, -262], [-40, -262], [-40, -440], [8, -440], [8, -436], [70, -436], [70, -266], [98, -266], [98, -436], [160, -436]], n = Math.min(way.length - 1, (s * 1.6) % (way.length + 3)), i = Math.floor(n), f = n - i, end = i < way.length - 1 ? [way[i][0] + (way[i + 1][0] - way[i][0]) * f, way[i][1] + (way[i + 1][1] - way[i][1]) * f] as [number, number] : way[i]; b.line([...way.slice(0, i + 1), end], "#ffd35c", 7); b.o(end[0], end[1], 14, "#ffd35c"); },
  shoe: (b, T) => { b.ground(210); const D = deeper(T.accent, 0.2); b.p("M-104 -118C-84 -108 -50 -108 -34 -122C-10 -92 26 -66 70 -58C104 -52 114 -40 114 -20H-108C-114 -50 -112 -86 -104 -118Z", T.accent); b.p("M70 -58C104 -52 114 -40 114 -20H60C56 -38 60 -50 70 -58Z", D); b.p("M-104 -118C-110 -86 -112 -50 -108 -20H-72C-68 -60 -80 -92 -104 -118Z", D); b.b(-116, -26, 236, 26, 12, "#ffffff"); b.b(-116, -12, 236, 12, 6, T.metal); for (const [x, y] of [[-22, -104], [2, -86], [28, -72]]) b.line([[x - 16, y + 26], [x + 8, y - 4]], "#ffffff", 9); },
  stairs: (b, T) => { b.ground(440); for (let i = 0; i < 5; i++) { b.b(-200 + i * 80, -70 * (i + 1), 400 - i * 80, 70 * (i + 1), 0, i % 2 ? T.wood : mixed(T.wood, T.wood2, 0.4)); b.b(-208 + i * 80, -70 * (i + 1) - 4, 88 + (i === 4 ? 0 : 4), 14, 4, T.wood2); } for (let i = 0; i < 5; i++) b.b(-164 + i * 80, -70 * (i + 1) - 150, 9, 150, 3, T.paper); b.line([[-172, -222], [166, -510]], T.dark, 17); },
} satisfies Record<string, Draw>;
export type PropName = keyof typeof PROPS;
export const PROP_NAMES = Object.keys(PROPS) as PropName[];
export const HELD: Partial<Record<PropName, number>> = { cup: 0.62, books: 0.7, laptop: 0.72, parcel: 0.86, plant: 0.5, clock: 0.7 };
export const prop = (b: Brush, name: PropName, T: Tones, sec = 0) => { if (MOVES.includes(name)) (PROPS as Record<PropName, Draw>)[name](b, T, sec); else b.keep(name, () => (PROPS as Record<PropName, Draw>)[name](b, T, sec)); };
const MOVES: PropName[] = ["plant", "clock", "cup", "cart", "tree", "car", "laser", "floorplan"];

/** A hand holding a phone, close up; (0, 0) is the middle of the screen. show: what is on it. */
export function handPhone(b: Brush, w: Who, T: Tones, sec: number, show?: () => void, still = false) { // still: what is on its screen has stopped moving
  const S2 = deeper(w.skin, 0.14);
  const hold = () => {
  b.p("M-70 620C-90 480 -190 420 -196 260C-198 180 -150 120 -110 100L160 130C190 260 150 420 120 620Z", w.skin); b.b(-108, 560, 260, 400, 40, w.top); b.b(-122, 548, 288, 66, 26, deeper(w.top, 0.18));
  b.b(-178, -330, 356, 690, 52, T.dark); b.b(-160, -312, 320, 654, 38, T.paper);
  b.c.save(); b.c.beginPath(); b.c.moveTo(-160, -290); b.c.lineTo(160, -290); b.c.lineTo(160, 320); b.c.lineTo(-160, 320); b.c.closePath(); b.c.clip();
  if (show) show(); else { b.b(-132, -250, 150, 24, 12, T.dark); b.b(-132, -206, 264, 220, 26, mixed(T.accent, "#ffffff", 0.75)); const h = [70, 110, 90, 150, 176]; h.forEach((v, i) => { const k = Math.min(1, Math.max(0, sec * 1.4 - i * 0.18)); b.b(-108 + i * 46, -12 - v * k, 30, v * k + 2, 8, i === 4 ? T.accent : T.second); }); for (const [y, n] of [[46, 264], [84, 210]]) b.b(-132, y, n, 18, 9, T.wall2); b.b(-132, 132, 264, 66, 33, T.accent); b.t("Buy now", 34, 166, 30, isDark(T.accent) ? "#ffffff" : T.dark); }
  b.c.restore(); b.b(-46, -300, 92, 20, 10, T.dark);
  for (const [y, r] of [[-20, 0.1], [62, 0.06], [142, 0.02], [218, -0.03]]) b.at(196, y, () => { b.limb([-30, 0], 30, [30, 6], 34, S2); b.limb([-34, -2], 28, [26, 2], 31, w.skin); b.b(-54, -15, 26, 26, 11, mixed(w.skin, "#ffffff", 0.45)); }, 1, r); // fingers round the edge
  };
  if (still) b.keep("phone", hold); else hold();
  const tap = Math.max(0, Math.sin(sec * 2.4)) ** 6 * 16; b.limb([-96, 452], 84, [-176, 330], 54, w.skin); b.limb([-176, 330], 54, [-150, 246], 40, w.skin); b.limb([-150, 246], 40, [-72 + tap, 190 + tap * -0.5], 29, w.skin); b.at(-66 + tap, 186 - tap * 0.5, () => b.b(-15, -16, 30, 25, 12, mixed(w.skin, "#ffffff", 0.45)), 1, -0.5);
}

// ---- places: 2400 wide, the floor runs from the wall's foot (y = -150) to the front ----
export const FLOOR = -150, WIDE = 2400;
const L = -900, W = WIDE + 1800, UP = -2300, DOWN = 1100;
const room = (b: Brush, T: Tones, floor = T.floor) => { b.b(L, UP, W, FLOOR - UP, 0, b.shade(0, UP, 0, FLOOR, T.wall2, T.wall)); b.b(L, FLOOR, W, DOWN - FLOOR, 0, b.shade(0, FLOOR, 0, 500, floor, mixed(floor, T.floor2, 0.8))); b.b(L, FLOOR - 26, W, 26, 0, T.paper); b.b(L, FLOOR - 3, W, 5, 0, T.edge); };
const planks = (b: Brush, T: Tones) => b.veil(0.55, () => { for (const [y, n] of [[-96, 0], [-14, 1], [104, 0], [270, 1], [500, 0], [800, 1]]) { b.b(L, y, W, 5, 0, T.floor2); for (let x = L + n * 210; x < L + W; x += 420) b.b(x, y, 5, y < 0 ? 82 : 166, 0, T.floor2); } });
const windowAt = (b: Brush, T: Tones, x: number, y: number, w: number, h: number, sky: () => void) => { b.b(x - 18, y - 18, w + 36, h + 36, 14, T.paper); b.c.save(); b.c.beginPath(); b.c.moveTo(x, y); b.c.lineTo(x + w, y); b.c.lineTo(x + w, y + h); b.c.lineTo(x, y + h); b.c.closePath(); b.c.clip(); sky(); b.veil(0.22, () => { b.c.fillStyle = "#ffffff"; b.c.beginPath(); b.c.moveTo(x + w * 0.1, y + h); b.c.lineTo(x + w * 0.45, y); b.c.lineTo(x + w * 0.62, y); b.c.lineTo(x + w * 0.27, y + h); b.c.closePath(); b.c.fill(); }); b.c.restore(); };
const skyOf = (b: Brush, T: Tones, x: number, y: number, w: number, h: number) => { const night = isDark(T.wall); b.b(x, y, w, h, 0, b.shade(0, y, 0, y + h, night ? "#161a40" : "#a9d6f2", night ? "#3a3470" : "#e8f5fb")); if (night) for (let i = 0; i < 46; i++) b.o(x + some(i) * w, y + some(i + 60) * h * 0.8, 2 + some(i + 9) * 3, "#fff6da"); };
const cloud = (b: Brush, x: number, y: number, s: number, T: Tones) => b.veil(isDark(T.wall) ? 0.14 : 0.9, () => b.at(x, y, () => { b.o(-70, 0, 46, "#ffffff"); b.o(-14, -28, 64, "#ffffff"); b.o(58, -8, 52, "#ffffff"); b.b(-116, -4, 226, 48, 24, "#ffffff"); }, s));
const towers = (b: Brush, T: Tones, x0: number, x1: number, y: number, tall: number, far: boolean, n = 0) => { const night = isDark(T.wall), base = far ? mixed(T.wall2, night ? "#2a2a5c" : "#b9d4e6", 0.55) : T.wall2; for (let x = x0, i = n; x < x1; i++) { const w = 130 + some(i) * 130, h = tall * (0.55 + some(i + 31) * 0.45); b.b(x, y - h, w - 10, h, 6, base); for (let r = 0; r < Math.floor(h / 72) - 1; r++) for (let q = 0; q < Math.floor(w / 54); q++) b.b(x + 20 + q * 48, y - h + 30 + r * 70, 24, 36, 3, night && some(i * 90 + r * 7 + q) > 0.45 ? "#ffd98a" : mixed(base, night ? "#000000" : "#ffffff", 0.35)); x += w; } };
const light = (b: Brush, T: Tones, x: number, len: number) => { b.b(x - 3, UP, 6, 2300 - 1240 + len, 0, T.dark); b.p(`M${x - 34} ${-1240 + len}H${x + 34}L${x + 86} ${-1160 + len}H${x - 86}Z`, T.accent); b.o(x, -1158 + len, 40, "#fff0c0", 14); };
const board = (b: Brush, T: Tones, s: string, x: number, y: number, w: number) => { b.b(x - w / 2, y - 48, w, 96, 12, T.dark); b.t(s, x, y + 2, 46, T.paper); };

// how one story's copy of a place differs from the next: what stands where, what hangs on the wall, what the signs say
export type Dressing = { seed: number; signs: string[] };
const shuffled = <X,>(seed: number, xs: readonly X[]): X[] => { const out = [...xs]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(some(seed * 3.7 + i * 13.3) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
const homeKit = (seed: number) => shuffled(seed + 7, ["sofa", "plant", "tv", "bookcase", "lamp"] as PropName[]), HOME_AT = [180, 700, 1230, 1740, 2230];
/** Where the standing lamp is at home: its shade is at head height, so nobody stops in front of it. */
export const lampAt = (seed: number) => HOME_AT[homeKit(seed).indexOf("lamp")];
type Dress = (b: Brush, T: Tones, d: Dressing) => void;
const PLACES = {
  plain: (b, T, d) => { b.b(L, UP, W, FLOOR - UP, 0, b.shade(0, -1400, 0, FLOOR, T.wall2, T.wall)); b.b(L, FLOOR, W, DOWN - FLOOR, 0, b.shade(0, FLOOR, 0, 500, T.floor, T.floor2)); const x = 700 + some(d.seed) * 1000; b.o(x, -620, 520, mixed(T.wall2, T.second, 0.1)); b.o(x + (some(d.seed + 1) > 0.5 ? 620 : -620), -980, 170, mixed(T.wall2, T.accent, 0.14)); b.b(L, FLOOR, W, 1500, 0, b.shade(0, FLOOR, 0, 500, T.floor, T.floor2)); },
  home: (b, T, d) => { room(b, T); planks(b, T);
    const wall: Record<string, (x: number) => void> = {
      window: (x) => { windowAt(b, T, x - 235, -1010, 470, 520, () => { skyOf(b, T, x - 235, -1010, 470, 520); cloud(b, x + (some(d.seed + 5) - 0.5) * 300, -850, 0.8, T); towers(b, T, x - 245, x + 255, -470, 300, true, d.seed % 40); }); b.b(x - 5, -1010, 12, 520, 0, T.paper); b.b(x - 235, -760, 470, 12, 0, T.paper);
        b.at(x - 565, 0, () => { b.p("M250 -1070H400C390 -900 372 -700 300 -470H250Z", T.accent); b.p("M880 -1070H730C740 -900 758 -700 830 -470H880Z", T.accent); }); b.b(x - 345, -1086, 690, 20, 10, T.wood2); },
      pictures: (x) => { b.at(x - 1215, 0, () => { b.b(1010, -960, 230, 290, 10, T.wood); b.b(1030, -940, 190, 250, 4, T.paper); b.p("M1030 -760L1100 -840L1150 -790L1190 -830L1220 -790V-694H1030Z", T.second); b.o(1085, -880, 24, T.accent); b.b(1270, -930, 150, 190, 10, T.wood); b.b(1286, -914, 118, 158, 4, T.accent); b.o(1345, -835, 36, T.paper); }); },
      clock: (x) => b.at(x, -800, () => prop(b, "clock", T, 9), 1.3),
      shelves: (x) => { for (const [y, w] of [[-880, 300], [-720, 220]]) { b.b(x - w / 2, y, w, 16, 4, T.wood); for (let i = 0; i < 5; i++) { const h = 60 + some(d.seed + i + y) * 40; b.b(x - w / 2 + 24 + i * 32, y - h, 26, h, 3, [T.accent, T.second, T.leaf2, T.paper, "#e5a13f"][(i + d.seed) % 5]); } } },
    };
    shuffled(d.seed, Object.keys(wall)).forEach((k, i) => wall[k]([330, 960, 1540, 2110][i]));
    const kit = homeKit(d.seed), at = HOME_AT, sofa = at[kit.indexOf("sofa")];
    b.at(sofa - 1000, 0, () => b.p("M560 60C760 20 1240 20 1440 60C1520 130 1420 210 1000 214C580 210 480 130 560 60Z", mixed(T.second, T.floor, 0.5))); kit.forEach((k, i) => b.at(at[i], -76, () => prop(b, k, T, i), 1.13)); },
  street: (b, T, d) => { skyOf(b, T, L, UP, W, 2300); cloud(b, 300 + some(d.seed) * 500, -1330, 1.3, T); cloud(b, 1500 + some(d.seed + 1) * 500, -1480, 1.7, T); towers(b, T, L, L + W, -120, 1080, true, d.seed % 50);
    const shop = (x: number, w: number, h: number, col: string, name: string, n: number) => { b.b(x, -h, w, h - 110, 8, col); b.b(x - 8, -h - 22, w + 16, 34, 6, deeper(col, 0.14)); for (let r = 0; r < Math.floor((h - 560) / 190); r++) for (let i = 0; i < Math.floor(w / 150); i++) { const wx = x + 40 + i * ((w - 80) / Math.floor(w / 150)) + 8, wy = -h + 70 + r * 190; b.b(wx - 8, wy - 8, 96, 136, 8, deeper(col, 0.12)); b.b(wx, wy, 80, 120, 4, isDark(T.wall) && some(n + r * 5 + i) > 0.4 ? "#ffd98a" : T.glass); b.b(wx - 14, wy + 126, 108, 12, 4, T.paper); }
      b.b(x + 30, -430, w - 230, 290, 8, T.glass); b.veil(0.35, () => { b.c.save(); b.p(`M${x + 60} -140L${x + 150} -430H${x + 210}L${x + 120} -140Z`, "#ffffff"); b.c.restore(); }); b.b(x + w - 170, -430, 130, 322, 8, T.wood2); b.b(x + w - 154, -412, 98, 180, 5, T.glass); b.o(x + w - 60, -200, 7, T.paper); const k = Math.round(w / 64); for (let i = 0; i < k; i++) { const q = w / k; b.b(x + i * q, -520, q + 1, 84, 0, i % 2 ? T.paper : T.accent); b.o(x + (i + 0.5) * q, -438, q / 2, i % 2 ? T.paper : T.accent, 18); } board(b, T, name, x + w / 2, -576, 300); };
    const names = [...new Set([...d.signs, ...shuffled(d.seed, ["BAKERY", "BOOKS", "CAFE", "FLOWERS", "TOYS", "MUSIC", "SHOES", "PIZZA", "HATS", "TEA"])])], paint = shuffled(d.seed + 3, [mixed(T.second, T.wall, 0.35), mixed(T.accent, T.wall, 0.72), T.wall2, mixed(T.second, T.wall, 0.6), mixed("#e0b080", T.wall, 0.45), mixed(T.leaf, T.wall, 0.55)]);
    const order = [1, 2, 0, 3, 4, 5]; // the first name stands in the middle of the street
    const gaps: number[] = []; let x = -900; for (let i = 0; i < 6; i++) { const w = 600 + Math.floor(some(d.seed + i * 5) * 5) * 32; shop(x, w, 960 + Math.floor(some(d.seed + i * 9) * 5) * 90, paint[i], names[order[i]], 5 + i * 20 + (d.seed % 17)); x += w + 24; gaps.push(x - 12); }
    b.b(L, -112, W, 250, 0, T.floor); for (let q = L; q < L + W; q += 190) b.b(q, -112, 5, 250, 0, T.floor2); b.b(L, 138, W, 26, 0, T.paper); b.b(L, 164, W, DOWN, 0, isDark(T.wall) ? T.dark : "#6d6a7c"); for (let q = L; q < L + W; q += 330) b.b(q, 420, 190, 20, 4, T.paper);
    shuffled(d.seed + 5, ["tree", "streetlight", "bench", "tree", "streetlight", "plant"] as PropName[]).forEach((k, i) => { let at = 90 + i * 440 + some(d.seed + i) * 90; if ((k === "tree" || k === "streetlight") && gaps.length) { gaps.sort((p, q) => Math.abs(p - at) - Math.abs(q - at)); at = gaps.shift() as number; } /* tall things stand between two shops, never in front of a name */ b.at(at, -58, () => prop(b, k, T, i), 1.08); }); },
  shop: (b, T, d) => { room(b, T); b.veil(0.55, () => { for (let i = 0; i < 14; i++) b.line([[L + i * 320, FLOOR], [L + i * 320 + (i - 6.5) * 170, 900]], T.floor2, 4); for (const y of [-60, 90, 320, 640]) b.b(L, y, W, 4, 0, T.floor2); }); b.b(L, UP, W, 1050, 0, T.dark); for (let i = 0; i < 9; i++) b.b(L + 120 + i * 480, -1330, 280, 22, 8, "#fff6dc"); b.b(L, -1250, W, 14, 0, T.edge);
    const cold = Math.floor(some(d.seed) * 3), names = d.signs.length ? d.signs : shuffled(d.seed, ["SNACKS", "BREAD", "FRUIT", "DRINKS", "TOYS", "SOAP"]); // which third of the wall is fridges
    for (let i = -2; i < 8; i++) { const x = i * 440 + 40, third = Math.floor(((i + 6) % 6) / 2); if (third !== cold) b.at(x, -140, () => shelfOf(b, T, d.seed + i * 3), 1.26); else if (i % 2 === 0) for (const q of [0, 293, 586]) b.at(x - 73 + q, -132, () => prop(b, "fridge", T), 1.18); }
    names.slice(0, 3).forEach((n, i) => { const x = 420 + i * 780, w = Math.max(230, n.length * 40 + 70); b.b(x - w / 2 + 40, UP, 5, 2300 - 930, 0, T.metal); b.b(x + w / 2 - 45, UP, 5, 2300 - 930, 0, T.metal); board(b, T, n, x, -885, w); }); },
  office: (b, T, d) => { room(b, T); planks(b, T); const chart = Math.floor(some(d.seed) * 4), kit = shuffled(d.seed + 2, ["desk", "plant", "desk", "bookcase", "desk"] as const);
    for (let i = 0; i < 4; i++) { const x = i * 610; if (i === chart) { b.b(x + 60, -960, 440, 330, 12, T.metal); b.b(x + 74, -946, 412, 302, 6, T.paper); const y = [0, 1, 2, 3, 4].map((k) => -700 - k * 34 - some(d.seed + k) * 60); b.line(y.map((v, k): XY => [x + 116 + k * 80, v]), T.accent, 12); b.b(x + 110, -690, 340, 6, 3, T.edge); if (d.signs[0]) b.t(d.signs[0], x + 280, -905, 34, T.dark); } else { windowAt(b, T, x + 10, -1130, 540, 680, () => { skyOf(b, T, x + 10, -1130, 540, 680); cloud(b, x + 120 + some(d.seed + i) * 300, -960 + i * 30, 0.9, T); towers(b, T, x - 10, x + 570, -440, 420, true, i * 9 + (d.seed % 30)); }); b.b(x + 274, -1130, 12, 680, 0, T.paper); } }
    for (const x of [330, 1250, 2170]) light(b, T, x, 20);
    kit.forEach((k, i) => { const x = 200 + i * 500; b.at(x, -50, () => prop(b, k, T, i), 1.05); if (k === "desk") { b.at(x - 60, -286, () => prop(b, "laptop", T), 0.92); b.at(x + 160, -286, () => prop(b, some(d.seed + i) > 0.5 ? "cup" : "books", T, 1), 0.6); } }); },
  airport: (b, T, d) => { room(b, T); b.veil(0.6, () => { for (let i = 0; i < 14; i++) b.line([[L + i * 320, FLOOR], [L + i * 320 + (i - 6.5) * 170, 900]], T.floor2, 4); b.b(L, 40, W, 4, 0, T.floor2); b.b(L, 280, W, 4, 0, T.floor2); }); windowAt(b, T, L, -1190, W, 960, () => { skyOf(b, T, L, -1190, W, 960); cloud(b, 200 + some(d.seed) * 400, -1010, 1.2, T); cloud(b, 1500 + some(d.seed + 2) * 400, -930, 0.9, T); b.b(L, -400, W, 170, 0, isDark(T.wall) ? "#2c3052" : "#b9c6bd"); b.b(L, -330, W, 10, 0, "#f2c55c");
      b.at(500 + some(d.seed) * 1300, -350, () => { b.p("M-430 -34C-470 -34 -500 -64 -470 -74L330 -128C420 -126 480 -90 496 -60C480 -36 420 -28 340 -28Z", "#ffffff"); b.p("M-470 -72L-540 -200H-470L-372 -80Z", T.accent); b.p("M-60 -50L-260 34H-190L90 -44Z", mixed("#cfd8e4", T.wall2, 0.3)); for (let i = 0; i < 15; i++) b.b(-330 + i * 42, -84 - i * 1.6, 16, 18, 6, "#5b7ea6"); b.b(396, -96, 50, 18, 8, "#5b7ea6"); b.o(-60, -4, 15, T.dark); b.o(-28, -4, 15, T.dark); b.o(330, -6, 13, T.dark); }, 1.15); });
    for (let x = L + 260; x < L + W; x += 420) b.b(x, -1190, 16, 960, 0, T.paper); b.b(L, -250, W, 34, 0, T.paper);
    const bx = [120, 900, 1560][d.seed % 3], gx = bx > 800 ? bx - 330 : bx + 1090, names = [...d.signs, ...shuffled(d.seed, ["Lisbon", "Mumbai", "Nairobi", "Tokyo", "Lima", "Oslo", "Cairo", "Toronto"])].slice(0, 4), how = shuffled(d.seed + 1, ["On time", "Boarding", "On time", "Gate 7"]);
    b.b(bx + 60, UP, 6, 2300 - 920, 0, T.metal); b.b(bx + 610, UP, 6, 2300 - 920, 0, T.metal); b.at(bx - 380, 160, () => { b.b(380, -1090, 670, 330, 14, T.dark); b.t("DEPARTURES", 420, -1040, 38, "#ffd35c", "left"); names.forEach((n, i) => { b.t(`14:${String(5 + i * 15).padStart(2, "0")}`, 420, -982 + i * 54, 30, "#fffdf8", "left", 600); b.t(n, 550, -982 + i * 54, 30, "#fffdf8", "left", 600); b.t(how[i], 1010, -982 + i * 54, 30, how[i] === "Boarding" ? "#8fe3a5" : "#ffd35c", "right", 600); }); });
    for (const q of [-140, 140]) b.b(gx + q, UP, 6, 2300 - 860, 0, T.metal); board(b, T, `GATES ${1 + (d.seed % 5) * 10}-${9 + (d.seed % 5) * 10}`, gx, -820, 400); shuffled(d.seed + 4, ["bench", "plant", "bench", "suitcase", "bench"] as PropName[]).forEach((k, i) => b.at(200 + i * 500, -80, () => prop(b, k, T, i), 1.12)); },
  park: (b, T, d) => { skyOf(b, T, L, UP, W, 2300); const night = isDark(T.wall), far = (some(d.seed + 1) - 0.5) * 700; b.o(500 + some(d.seed) * 1500, -1180, 92, night ? "#f4ecd2" : "#ffd35c"); cloud(b, 420 + some(d.seed + 3) * 300, -1240, 1.4, T); cloud(b, 1400 + some(d.seed + 4) * 500, -1000, 1, T); b.b(L, -330, W, 200, 0, mixed(T.leaf, night ? "#1b2150" : "#dff0e0", 0.32)); b.at(far, 0, () => { b.p(`M${L} -120V-520C-500 -700 -100 -420 300 -560C700 -700 1000 -430 1500 -590C1900 -720 2500 -450 3300 -640V-120Z`, mixed(T.leaf, night ? "#1b2150" : "#cfe9f2", 0.58)); b.p(`M${L} -100V-330C-300 -450 200 -270 700 -370C1200 -460 1700 -260 2300 -390C2700 -460 3000 -360 3300 -380V-100Z`, mixed(T.leaf, night ? "#1b2150" : "#dff0e0", 0.32)); });
    b.b(L, -190, W, 1500, 0, b.shade(0, -190, 0, 500, T.leaf, T.leaf2)); b.p(`M${L} 30C-200 -30 500 -60 1200 -20C1900 20 2500 -40 3300 0V190C2500 150 1900 220 1200 180C500 130 -200 170 ${L} 230Z`, mixed("#ecd3a4", T.floor, night ? 0.6 : 0.2)); for (let i = 0; i < 46; i++) { const x = L + some(i) * W, y = i % 2 ? -160 + some(i + 70) * 70 : 260 + some(i + 70) * 380, k = y > 0 ? 1.5 : 0.8; b.at(x, y, () => { if (i % 3) b.l("M-10 0L-14 -26M0 0V-34M10 0L15 -24", T.leaf2, 5); else { b.b(-2, -30, 4, 30, 2, T.leaf2); for (let q = 0; q < 5; q++) b.o(Math.cos(q * 1.257) * 9, -36 + Math.sin(q * 1.257) * 9, 7, i % 2 ? "#fffdf8" : T.accent); b.o(0, -36, 5, "#ffd35c"); } }, k); }
    shuffled(d.seed + 6, ["tree", "bench", "tree", "streetlight", "tree", "none"] as const).forEach((k, i) => { if (k !== "none") b.at(130 + i * 440 + some(d.seed + i * 3) * 120, -105 + (k === "bench" ? 40 : 0), () => prop(b, k, T, i), k === "tree" ? 1.15 + some(d.seed + i) * 0.45 : k === "bench" ? 1.05 : 0.85); }); },
} satisfies Record<string, Dress>;
export type PlaceName = keyof typeof PLACES;
export const PLACE_NAMES = Object.keys(PLACES) as PlaceName[];
export const place = (b: Brush, name: PlaceName, T: Tones, d: Dressing) => { (PLACES as Record<PlaceName, Dress>)[name](b, T, d); };

// ---- the route map: rooms seen from above, and the way through them ----
export type RouteMap = { rooms: { name: string; x: number; y: number; w: number; h: number }[]; route: XY[] }; // 0..100 each way
/** Rooms for these stops, first at the bottom (or left), each on the other side of the way. */
export function mapOf(stops: string[], wide: number, dice: number): RouteMap {
  const n = stops.length, first = dice % 2, tall = wide === 100, each = (tall ? 94 : wide - 6) / n, j = (i: number) => (some(dice + i * 7) - 0.5) * 6;
  const rooms = stops.map((name, i) => { const side = (i + first) % 2; if (tall) { const h = Math.min(21, each - 6), w = 38 + j(i); return { name, w, h, x: side ? 95 - w : 5, y: 97 - each * i - h }; } const w = Math.min(46, each - 5), h = 34 + j(i); return { name, w, h, x: 3 + each * i + (each - w) / 2, y: side ? 60 : 12 }; });
  return { rooms, route: rooms.map((q): XY => [q.x + q.w / 2, q.y + q.h * 0.62]) };
}
/** at: 0..1, how much of the way has been walked. Drawn in a square of `size`, its middle at (0, 0). */
export function routeMap(b: Brush, m: RouteMap, T: Tones, size: number, at: number, wide = 100) {
  const k = size / 100, P = ([x, y]: XY): XY => [(x - wide / 2) * k, (y - 50) * k], deep = 3.2 * k;
  b.keep("rooms", () => {
  for (const r of m.rooms) { const [x, y] = P([r.x, r.y]); b.b(x + deep * 0.6, y + deep * 1.5, r.w * k, r.h * k, 10, "rgba(20,14,40,0.14)"); }
  for (const r of m.rooms) { const [x, y] = P([r.x, r.y]); b.b(x, y, r.w * k, r.h * k + deep, 10, T.edge); b.b(x, y, r.w * k, r.h * k, 10, T.paper); b.b(x + k, y + k, (r.w - 2) * k, (r.h - 2) * k, 6, T.wall); const nx = Math.max(1, Math.floor((r.w - 6) / 9)), ny = Math.max(1, Math.floor((r.h - 9) / 7.5)), gx = (r.w - 6) / nx, gy = (r.h - 9) / ny; for (let i = 0; i < nx * ny; i++) b.b(x + (3 + (i % nx) * gx + 0.9) * k, y + (6 + Math.floor(i / nx) * gy + 1) * k, (gx - 1.8) * k, Math.min(3.6, gy - 2) * k, 6, some(i + r.x * 3 + r.y) > 0.68 ? mixed(T.second, T.wall, 0.35) : T.wall2); }
  });
  // the way, softened at its corners, drawn as far as it has been walked
  const way: XY[] = []; m.route.forEach((p, i) => { const a = m.route[i - 1] ?? p, z = m.route[i + 1] ?? p, n = m.route[i + 2] ?? z; if (i < m.route.length - 1) for (let t = 0; t < 1; t += 0.05) { const q = (u: number) => 0.5 * (2 * p[u] + (z[u] - a[u]) * t + (2 * a[u] - 5 * p[u] + 4 * z[u] - n[u]) * t * t + (3 * p[u] - a[u] - 3 * z[u] + n[u]) * t ** 3); way.push(P([q(0), q(1)])); } else way.push(P(p)); });
  const done = way.slice(0, Math.max(1, Math.round(at * (way.length - 1)) + 1)), here = done[done.length - 1];
  b.line(way, mixed(T.accent, T.wall, 0.72), 1.5 * k, [0.1, 3 * k]); if (done.length > 1) { b.veil(0.25, () => b.line(done, T.accent, 4.4 * k)); b.line(done, T.accent, 1.9 * k); }
  b.o(...way[0], 2 * k, T.dark); b.o(...here, 3.4 * k, T.paper); b.o(...here, 2.3 * k, T.accent);
  b.keep("names", () => { for (const r of m.rooms) if (r.name) { const [x, y] = P([r.x + r.w / 2, r.y]), size = 3.9 * k; b.c.font = `800 ${size}px ${b.pen.fonts.sans}`; const w = b.c.measureText(r.name).width + 3.4 * k; b.b(x - w / 2, y - 3 * k, w, 6 * k, 1.4 * k, T.dark); b.t(r.name, x, y + 0.1 * k, size, T.paper); } });
}
