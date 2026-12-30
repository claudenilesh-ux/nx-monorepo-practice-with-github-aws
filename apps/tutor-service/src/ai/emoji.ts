// Ready-made pictures of everyday things for the icon studio: Fluent Emoji Flat by Microsoft (MIT, npm @iconify-json/fluent-emoji-flat).
// The illustrator names one with its emoji character ({"s":"emoji","of":"🐝"}) and the composer places it like any other part; here it
// becomes plain path parts, so the board, the phone and every export draw, light and move it as they do the AI's own shapes.
import { readFileSync } from "node:fs";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { MAX_PARTS, MAX_PATH, channels, cleanPic, compose, mixed, type PicPart } from "../../../../libs/canvas-core/src";

type Obj = Record<string, unknown>;
type Piece = { fill: string; path: Seg[] };
type Seg = [cmd: "M" | "L" | "C" | "Z", ...at: number[]]; // absolute, in units of the picture's half size (-1 to 1)

const read = (file: string) => JSON.parse(readFileSync(require.resolve(`@iconify-json/fluent-emoji-flat/${file}.json`), "utf8"));
let library: { chars: Record<string, string>; icons: Record<string, { body: string }> } | undefined; // 9 MB: read once, when first asked for
const cache = new Map<string, Piece[] | undefined>();
let byName: Map<string, string> | undefined;

// an arc as cubic curves (SVG 1.1 appendix F.6), a quarter turn each at most
function arc(x1: number, y1: number, rx: number, ry: number, deg: number, large: number, sweep: number, x2: number, y2: number): Seg[] {
  if (!rx || !ry) return [["L", x2, y2]];
  const f = (deg * Math.PI) / 180, c = Math.cos(f), s = Math.sin(f), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, px = c * dx + s * dy, py = c * dy - s * dx;
  const grow = Math.max(1, Math.sqrt((px / rx) ** 2 + (py / ry) ** 2)); rx = Math.abs(rx) * grow; ry = Math.abs(ry) * grow;
  const den = (rx * py) ** 2 + (ry * px) ** 2, k = den ? (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * ry) ** 2 - den) / den) : 0;
  const ux = (k * rx * py) / ry, uy = (-k * ry * px) / rx, cx = c * ux - s * uy + (x1 + x2) / 2, cy = s * ux + c * uy + (y1 + y2) / 2;
  const from = Math.atan2((py - uy) / ry, (px - ux) / rx); let turn = Math.atan2((-py - uy) / ry, (-px - ux) / rx) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI; else if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6)), step = turn / n, h = (4 / 3) * Math.tan(step / 4);
  const at = (x: number, y: number) => [cx + c * rx * x - s * ry * y, cy + s * rx * x + c * ry * y];
  return Array.from({ length: n }, (_, i): Seg => {
    const a = from + step * i, b = a + step, [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    return ["C", ...at(ca - h * sa, sa + h * ca), ...at(cb + h * sb, sb - h * cb), ...(i === n - 1 ? [x2, y2] : at(cb, sb))];
  });
}

const SIZE: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
/** SVG path data as absolute moves, lines and cubic curves; undefined when it is not understood. */
export function segments(d: string): Seg[] | undefined {
  const out: Seg[] = []; let i = 0, x = 0, y = 0, sx = 0, sy = 0, bx = 0, by = 0, cmd = "", last = "";
  const skip = () => { while (/[\s,]/.test(d[i] ?? "")) i++; };
  const num = (flag: boolean) => { skip(); const m = (flag ? /^[01]/ : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i).exec(d.slice(i, i + 40)); if (!m) return NaN; i += m[0].length; return Number(m[0]); };
  for (skip(); i < d.length; skip()) {
    if (/[a-z]/i.test(d[i])) cmd = d[i++]; else if (!cmd || /z/i.test(cmd)) return undefined;
    const C = cmd.toUpperCase(), rel = cmd !== C, need = SIZE[C];
    if (need === undefined) return undefined;
    const v = Array.from({ length: need }, (_, k) => num(C === "A" && (k === 3 || k === 4)));
    if (v.some(Number.isNaN)) return undefined;
    if (rel) v.forEach((_, k) => { if (C === "A" ? k > 4 : true) v[k] += C === "V" || (C === "A" ? k === 6 : C !== "H" && k % 2 === 1) ? y : x; });
    const near = "CS".includes(last) && last ? [2 * x - bx, 2 * y - by] : [x, y], nearQ = "QT".includes(last) && last ? [2 * x - bx, 2 * y - by] : [x, y];
    const quad = (qx: number, qy: number, ex: number, ey: number): Seg => { [bx, by] = [qx, qy]; return ["C", x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey]; };
    if (C === "Z") { out.push(["Z"]); [x, y] = [sx, sy]; last = C; continue; }
    if (C === "M") { out.push(["M", v[0], v[1]]); [sx, sy] = v; cmd = rel ? "l" : "L"; }
    else if (C === "L") out.push(["L", v[0], v[1]]);
    else if (C === "H") out.push(["L", v[0], y]);
    else if (C === "V") out.push(["L", x, v[0]]);
    else if (C === "C") { out.push(["C", ...v]); [bx, by] = [v[2], v[3]]; }
    else if (C === "S") { out.push(["C", ...near, ...v]); [bx, by] = v; }
    else if (C === "Q") out.push(quad(v[0], v[1], v[2], v[3]));
    else if (C === "T") out.push(quad(nearQ[0], nearQ[1], v[0], v[1]));
    else out.push(...arc(x, y, v[0], v[1], v[2], v[3], v[4], v[5], v[6]));
    [x, y] = (out.at(-1) as unknown as number[]).slice(-2); last = C;
  }
  return out[0]?.[0] === "M" ? out : undefined;
}

// The board fills by winding, so each ring of an even-odd path is turned to run against the ring around it: a hole stays a hole.
function wound(path: Seg[]): Seg[] {
  const rings: Seg[][] = []; for (const s of path) if (s[0] === "M") rings.push([s]); else rings.at(-1)!.push(s);
  const pts = rings.map((r) => r.filter((s) => s.length > 1).map((s) => (s as unknown as number[]).slice(-2)));
  const area = (p: number[][]) => p.reduce((sum, q, i) => { const z = p[(i + 1) % p.length]; return sum + q[0] * z[1] - z[0] * q[1]; }, 0);
  const inside = ([px, py]: number[], p: number[][]) => p.reduce((odd, [ax, ay], i) => { const [cx, cy] = p[(i + 1) % p.length]; return (ay > py) !== (cy > py) && px < ((cx - ax) * (py - ay)) / (cy - ay) + ax ? !odd : odd; }, false);
  return rings.flatMap((r, i) => {
    const deep = pts.filter((p, k) => k !== i && inside(pts[i][0], p)).length % 2 === 1;
    if (area(pts[i]) > 0 !== deep) return r;
    const steps = r.filter((s) => s.length > 1), out: Seg[] = [["M", ...pts[i].at(-1)!]];
    for (let k = steps.length - 1; k > 0; k--) { const [cmd, ...v] = steps[k], to = pts[i][k - 1]; out.push(cmd === "C" ? ["C", v[2], v[3], v[0], v[1], ...to] : ["L", ...to]); }
    return [...out, ["Z"]];
  });
}

// circles, ovals and boxes as paths, and a group's colour written on its paths; what is left over is not understood
const solid = (body: string) => body
  .replace(/<(circle|ellipse|rect)((?: (?:fill|cx|cy|r|rx|ry|x|y|width|height)="[^"]*")+)\/>/g, (_, kind: string, attrs: string) => {
    const v = (k: string, d = 0) => Number(new RegExp(` ${k}="([^"]+)"`).exec(attrs)?.[1] ?? d), fill = / fill="[^"]+"/.exec(attrs)?.[0] ?? "";
    const [w, h] = [v("width"), v("height")], rx = kind === "rect" ? Math.min(v("rx", v("ry")), w / 2) : v(kind === "circle" ? "r" : "rx"), ry = kind === "rect" ? Math.min(v("ry", v("rx")), h / 2) : v(kind === "circle" ? "r" : "ry");
    const turn = (x: number, y: number) => `a${rx} ${ry} 0 0 1 ${x} ${y}`;
    return `<path${fill} d="${kind === "rect" ? `M${v("x") + rx} ${v("y")}h${w - 2 * rx}${turn(rx, ry)}v${h - 2 * ry}${turn(-rx, ry)}h${2 * rx - w}${turn(-rx, -ry)}v${2 * ry - h}${turn(rx, -ry)}z` : `M${v("cx") - rx} ${v("cy")}${turn(2 * rx, 0)}${turn(-2 * rx, 0)}z`}"/>`;
  })
  .replace(/<g((?: (?:fill|fill-rule|clip-rule)="[^"]*")+)>((?:<path[^>]*\/>)+)<\/g>/g, (all, own: string, inner: string) => (own === ' fill="none"' ? all : inner.replace(/<path/g, `<path${own.replace(' fill="none"', "")}`)));

// a library picture as solid pieces, centred, its longer side 2; undefined for the few that need more than solid paths
function pieces(name: string): Piece[] | undefined {
  if (cache.has(name)) return cache.get(name);
  const body = solid(library!.icons[name]?.body ?? ""), found: Piece[] = [];
  const rest = body.replace(/<path((?: (?:fill|d|fill-rule|clip-rule)="[^"]*")+)\/>/g, (_, attrs: string) => {
    const fill = / fill="(#[0-9a-f]{3}(?:[0-9a-f]{3})?)"/i.exec(attrs)?.[1], path = segments(/ d="([^"]+)"/.exec(attrs)?.[1] ?? "");
    if (!fill || !path) return "!";
    found.push({ fill, path: /evenodd/.test(attrs) ? wound(path) : path });
    return "";
  }).replace(/<\/?g(?: fill="none")?>/g, "");
  let out: Piece[] | undefined;
  if (!rest && found.length) {
    const all = found.flatMap((p) => p.path.map((s) => (s as unknown as number[]).slice(-2))).filter((q) => q.length === 2 && typeof q[0] === "number"), xs = all.map((q) => q[0]), ys = all.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], k = 2 / Math.max(x1 - x0, y1 - y0, 1);
    out = found.map((p) => ({ fill: p.fill, path: p.path.map(([cmd, ...v]): Seg => [cmd, ...v.map((n, i) => (n - (i % 2 ? y0 + y1 : x0 + x1) / 2) * k)]) }));
  }
  cache.set(name, out);
  return out;
}

// short path data: steps from the last written point, one decimal, no letter or space where none is needed
function written(path: Seg[]): string {
  let d = "", x = 0, y = 0, sx = 0, sy = 0, last = "";
  const r = (v: number) => Math.round(v * 10) / 10, put = (v: number) => { const s = String(r(v)).replace(/^(-?)0\./, "$1."); d += /[a-z]$/i.test(d) || s[0] === "-" ? s : ` ${s}`; };
  for (const [cmd, ...v] of path) {
    if (cmd === "Z") { d += "z"; [x, y] = [sx, sy]; last = ""; continue; }
    const c = cmd === "M" ? "M" : cmd.toLowerCase();
    if (c !== last) d += last = c;
    v.forEach((n, i) => put(cmd === "M" ? n : r(n) - (i % 2 ? y : x)));
    [x, y] = v.slice(-2).map(r);
    if (cmd === "M") { [sx, sy] = [x, y]; last = ""; }
  }
  return d;
}

const nameOf = (of: unknown) => {
  if (typeof of !== "string" || !of.trim() || of.length > 40) return undefined;
  library ??= { chars: read("chars"), icons: read("icons").icons };
  const code = [...of.trim()].map((c) => c.codePointAt(0)!.toString(16).padStart(4, "0")), bare = code.filter((c) => c !== "fe0f"); // the "show as a picture" mark is optional
  return [code, bare].map((c) => library!.chars[c.join("-")]).find(Boolean);
};

// everyday words the library files under another name
const ALSO: Record<string, string> = { suitcase: "luggage", baggage: "luggage", parcel: "package", box: "package", plane: "airplane", aircraft: "airplane", jet: "airplane", car: "automobile", phone: "mobile-phone", smartphone: "mobile-phone", computer: "desktop-computer", truck: "delivery-truck", lorry: "delivery-truck", van: "delivery-truck", bee: "honeybee", tag: "label", padlock: "locked", letter: "envelope", clock: "alarm-clock", bulb: "light-bulb", lightbulb: "light-bulb", lightning: "high-voltage", map: "world-map", tree: "deciduous-tree", plant: "potted-plant", boat: "sailboat", bin: "wastebasket", coffee: "hot-beverage", earth: "globe-showing-europe-africa", globe: "globe-showing-europe-africa", heart: "red-heart" };
const NOUN = /\b(?:an?|the|of|your|its|his|her|their|each|every|this|that|one|two|three)\s+(?=((?:[a-z]+\s+){0,4}[a-z]+))/g; // "flying to the hive" names no fly
/** The things these words name that the library has a picture of, first named first. loose: also before a plain verb ("your suitcase flies"), so sometimes the first half of a "coffee grinder". */
export function named(words: string, loose = false): { said: string; of: string; name: string }[] {
  nameOf("x"); // reads the library
  const codes = (byName ??= new Map(Object.entries(library!.chars).map(([code, name]) => [name, code]))), out = new Map<string, { said: string; of: string; name: string }>();
  for (const [, run] of words.toLowerCase().matchAll(NOUN)) {
    const w = run.split(/\s+(?:on|in|at|to|of|with|and|or|by|for|from|under|over|into|onto|an?|the)\b/)[0].split(/\s+/).flatMap((x) => (codes.has(x) || ALSO[x] ? [x] : [x.replace(/s$/, "")]));
    for (let i = 0; i < w.length; i++) for (const n of [3, 2, 1]) {
      const said = w.slice(i, i + n).join("-"), name = ALSO[said] ?? said, code = i + n <= w.length && (loose || i + n === w.length || /(?:ing|ed)$/.test(w[i + n])) ? codes.get(name) : undefined; // the thing itself: a coffee grinder is no coffee
      if (code && pieces(name)) { if (!out.has(name)) out.set(name, { said: said.replace(/-/g, " "), of: String.fromCodePoint(...code.split("-").map((c) => parseInt(c, 16))), name: name.replace(/-/g, " ") }); break; }
    }
  }
  return [...out.values()];
}
/** What an idea can show with a ready picture: the thing itself, else what it works on (a coffee grinder with dark beans: the beans). */
export const readyIn = (idea: string) => { const own = readyFor(idea); return own.length ? own : readyFor(idea.split(/\s+(?:on|in|at|to|of|with|and|or|by|for|from|under|over|into|onto|through)\s+/).map((x) => `the ${x}`).join(". ")); };
/** The same as the illustrator is told it, so it does not build them from blocks: ["🧳 luggage"]. */
export const readyFor = (words: string) => named(words).slice(0, 4).map((n) => `${n.of} ${n.name}`);

const DYES: Record<string, string> = { green: "#5fa052", red: "#d6453d", yellow: "#f0c02e", orange: "#ee8a2c", blue: "#3f86d8", purple: "#8a5cc4", pink: "#ec7fa9", brown: "#8a5a3a" };
const light = (c: string) => { const [r, g, b] = channels(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
// a library colour in another dye, as light or dark as it was, so the shading stays
const dyed = (fill: string, dye: string) => { const full = fill.length === 4 ? `#${[...fill.slice(1)].map((x) => x + x).join("")}` : fill, l = light(full), d = light(dye); return l < d ? mixed("#000000", dye, l / d) : mixed(dye, "#ffffff", (l - d) / (1 - d)); };
/** Library pictures come in one colour. When the words give the thing another (green coffee beans), its emoji part is dyed so. */
export function dye(parts: unknown, words: string): unknown {
  if (!Array.isArray(parts)) return parts;
  return parts.map((p) => {
    const last = p?.s === "emoji" ? nameOf(p.of)?.split("-").pop() : undefined, said = last && new RegExp(`\\b(${Object.keys(DYES).join("|")})\\s+(?:[a-z]+\\s+)?${last}\\b`, "i").exec(words)?.[1].toLowerCase();
    return said ? { ...p, dye: DYES[said] } : p;
  });
}

const MOVES = ["pop", "pulse", "spin", "bob", "blink", "flow"]; // a whole picture can do these as one; levels and hinges need a shape of their own
/** Placed parts (compose.ts), with every {"s":"emoji"} replaced by the library picture's own shapes. One that is unknown or no longer fits is left out. */
export function withEmoji(parts: Obj[]): Obj[] {
  let room = MAX_PARTS - parts.filter((p) => p.s !== "emoji").length;
  return parts.flatMap((o) => {
    if (o.s !== "emoji") return [o];
    const name = nameOf(o.of), drawn = name && pieces(name);
    if (!drawn || drawn.length > room) return [];
    const x = Number(o.x), y = Number(o.y), half = Number(o.w) / 2, a = (Number(o.rot ?? 0) * Math.PI) / 180, c = Math.cos(a) * half, s = Math.sin(a) * half, m = o.move as Obj | undefined;
    const move = m && { ...m, v: MOVES.includes(String(m.v)) ? m.v : "bob", pin: undefined, o: m.o ?? [x, y] }; // one centre for all its shapes, so it moves as one thing
    const spot = (px: number, py: number) => [x + px * c - py * s, y + px * s + py * c];
    const paths = drawn.map(({ path }) => written(path.map(([cmd, ...v]): Seg => [cmd, ...v.flatMap((n, i) => (i % 2 ? [] : spot(n, v[i + 1])))])));
    if (paths.some((d) => d.length > MAX_PATH)) return []; // whole or not at all
    room -= drawn.length;
    return drawn.map(({ fill: own }, i) => { const fill = typeof o.dye === "string" ? dyed(own, o.dye) : own; return { s: "path", fill, color: fill, d: paths[i], ...(move && { move }) }; });
  });
}

/** A picture made without the AI: one finished library picture, large, on a soft round ground (or bare, to stand beside somebody). */
export const plainPic = (of: string, bare = false): PicPart[] | undefined => cleanPic(withEmoji(compose([...(bare ? [] : [{ s: "circle", w: 96, fill: "#eaf2fb", at: "center" }]), { s: "emoji", of, w: bare ? 88 : 62, at: "center", move: "bob" }])));
/** Can a viewer tell what it is? Only finished library pictures are sure to be recognised; what a model builds from plain shapes is not. */
export const clear = (parts: unknown) => Array.isArray(parts) && compose(parts).some((o) => o.s === "emoji" && Number(o.w) >= 30 && withEmoji([o]).length > 0);

/** What is wrong with how an illustrator's parts are arranged, each as one sentence it can act on. Empty: nothing found. ready: pictures of what the idea names (readyFor). */
export function faults(parts: unknown, asked: string[] = []): string[] {
  const raw = (Array.isArray(parts) ? parts : []).filter((p): p is Obj => !!p && typeof p === "object"), out: string[] = [];
  const ready = compose(raw).filter((o) => o.s === "emoji"), num = (v: unknown) => Number(v) || 0;
  const missing = [...new Set(ready.map((o) => o.of))].filter((of) => !withEmoji([{ s: "emoji", of, x: 50, y: 50, w: 50 }]).length);
  if (missing.length) out.push(`${missing.join(" ")} is not available as an emoji part: draw it from shapes.`);
  const shown = ready.filter((o) => !missing.includes(o.of));
  for (const of of new Set(shown.map((o) => o.of))) { // the same thing twice: a honey pot emoji standing on a drawn jar of honey
    const words = nameOf(of)?.split("-") ?? [], twin = raw.find((p) => p.s !== "emoji" && Math.max(num(p.w), num(p.h)) >= 25 && words.includes(String(p.id ?? "").toLowerCase().replace(/[\d_-]+$/, "")));
    if (twin) out.push(`${of} and your own "${twin.id}" show the same thing twice: keep one. If its level must rise or fall, draw it from shapes and leave the emoji out; if not, keep only the emoji, w 60.`);
  }
  const level = raw.some((p) => /^(fill|drain)/.test(String(p.move ?? ""))); // a jar that empties has to be drawn
  if (asked.length && !level && !shown.some((o) => asked.some((r) => nameOf(r.split(" ")[0]) === nameOf(o.of)))) out.push(`The idea names something with a ready picture (${asked.join(", ")}), but yours does not use it: make it the main picture, w 50 to 65, and build the rest around it.`);
  if (shown.length && Math.max(...shown.map((o) => num(o.w))) < 34) out.push("The main emoji is too small to recognise: give it w 45 to 65.");
  if (shown.some((o) => [o.x, o.y].some((v) => num(v) - num(o.w) / 2 < -4 || num(v) + num(o.w) / 2 > 104))) out.push("An emoji runs off the edge: move it inwards or make it smaller.");
  const still = shown.filter((o) => (o.move as Obj | undefined)?.v !== "flow");
  if (still.some((a, i) => still.slice(i + 1).some((b) => { const [s, l] = [num(a.w), num(b.w)].sort((x, y) => x - y); return s > l * 0.6 && Math.hypot(num(a.x) - num(b.x), num(a.y) - num(b.y)) < (s + l) * 0.3; }))) out.push("Two emoji cover each other: set them apart, or make one a small detail at the other's corner."); // a small lock on a laptop is fine
  return out;
}
