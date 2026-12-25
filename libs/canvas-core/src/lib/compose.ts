// Icon composer. A small model cannot place coordinates, but it can say what a thing is made of: "a round base, a sauce disc
// inside it, six pepperoni scattered inside, basil on top". Each part names its shape, size, colour and WHERE it sits
// (relative to the canvas or to another part, listed before or after it); this file turns that into the shapes board.ts draws (primitive()).
// Canvas: 100 x 100, y down. Parts are drawn in order, back to front.
//   {"id":"base","s":"circle","w":70,"fill":"#e8c58a","at":"center"}
//   {"s":"circle","w":12,"fill":"#c0392b","at":"scatter:base","n":6}
// s: circle, ellipse, rect, tri, wedge, leaf, drop, star, ring (hollow circle), line (pts, canvas units; curve:true smooths)
// at: center, top, bottom, left, right, top-left, top-right, bottom-left, bottom-right (of the canvas), or a relation to a part:
//   in:ID (centred inside), in:ID top|bottom|left|right, on:ID (sitting on its top edge), under:ID, left:ID, right:ID,
//   ring:ID (n copies on its rim, pointing out), ring:ID out (n copies just outside it, like sun rays), scatter:ID (n copies spread inside it), row:ID (n copies in a line across it)
// Sizes: w, h in canvas units (h defaults to w for circle/rect/star, 0.6 w for ellipse/leaf/drop/tri); r rounds a rect; rot turns it.
// move: what the part DOES, so the picture shows the idea working (see VERBS), e.g. "drain", "spin", "flow from:phone to:cloud".
type Obj = Record<string, unknown>;

// ---- motion: a part names a verb, code turns it into a pose at any moment ----
// A pose depends only on the seconds since the card appeared, so live play and video export match. Every verb loops each
// LOOP seconds; a still picture (sec 0) shows the middle of the motion, so PNG and PDF pages read too.
//   pop: comes in with a spring   pulse: breathes   spin: turns round   swing: rocks (from its top; "swing bottom": a needle)
//   bob: floats up and down   blink: fades on and off   fill: rises from its foot (liquid, a pile)   drain: sinks to its foot
//   (sand, a battery)   grow: stretches from its left (a bar, a road)   flow from:A to:B: travels from part A to part B
export const VERBS = ["pop", "pulse", "spin", "swing", "bob", "blink", "fill", "drain", "grow", "flow"] as const;
export type Verb = (typeof VERBS)[number];
export const PINS = ["top", "bottom", "left", "right"] as const;
type Pin = (typeof PINS)[number];
// at: share of a loop it starts late (0-1); box: the part's own bounds [x, y, w, h]; o: the point it turns about when not its
// centre (copies round a parent turn about the parent); dx, dy: where flow goes; pin: the side that holds still
export type Move = { v: Verb; at: number; box: [number, number, number, number]; o?: [number, number]; dx?: number; dy?: number; pin?: Pin };
export const LOOP = 3;
export type Pose = { tx: number; ty: number; ox: number; oy: number; rot: number; sx: number; sy: number; alpha: number; cut?: [number, number, number, number] }; // cut: only this rect shows (a level)
const back = (u: number) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2; // 0 -> 1 with a small overshoot
export function pose(m: Move, sec: number): Pose {
  const [x, y, w, h] = m.box, p = (((sec / LOOP + m.at + 0.4) % 1) + 1) % 1, wave = Math.sin(2 * Math.PI * p), level = Math.min(1, p / 0.8);
  const side = m.pin ?? (m.v === "swing" ? "top" : m.v === "fill" || m.v === "drain" ? "bottom" : m.v === "grow" ? "left" : undefined);
  const [ox, oy] = side === "top" ? [x + w / 2, y] : side === "bottom" ? [x + w / 2, y + h] : side === "left" ? [x, y + h / 2] : side === "right" ? [x + w, y + h / 2] : m.o ?? [x + w / 2, y + h / 2];
  const q: Pose = { tx: 0, ty: 0, ox, oy, rot: 0, sx: 1, sy: 1, alpha: 1 }, tiny = 0.001;
  switch (m.v) {
    case "pop": { const k = Math.max(tiny, back(Math.min(1, p / 0.3))); q.sx = q.sy = k; q.alpha = Math.min(1, p * 8, (1 - p) * 8); break; }
    case "pulse": q.sx = q.sy = 1 + 0.1 * wave; break;
    case "spin": q.rot = 2 * Math.PI * p; break;
    case "swing": q.rot = 0.35 * wave; break;
    case "bob": q.ty = -4 * wave; break;
    case "blink": q.alpha = 0.3 + 0.35 * (1 + Math.cos(2 * Math.PI * (p - 0.4))); break; // brightest in a still
    case "fill": case "drain": case "grow": { // a true level: the shape keeps its outline, only the part below the level shows
      const k = m.v === "drain" ? 1 - level : level, pad = 3;
      q.cut = side === "top" ? [x - pad, y - pad, w + 2 * pad, h * k + pad] : side === "left" ? [x - pad, y - pad, w * k + pad, h + 2 * pad]
        : side === "right" ? [x + w * (1 - k), y - pad, w * k + pad, h + 2 * pad] : [x - pad, y + h * (1 - k), w + 2 * pad, h * k + pad];
      q.alpha = m.v === "drain" ? Math.min(1, p * 10) : Math.min(1, (1 - p) * 10); break;
    }
    case "flow": q.tx = (m.dx ?? 0) * p; q.ty = (m.dy ?? 0) * p; q.alpha = Math.min(1, p * 6, (1 - p) * 6); break;
  }
  return q;
}
// "flow from:a to:b 0.3" -> its parts; the number is how late in the loop it starts. Models name motions in their own words and
// mix in the placement syntax ("from:in:belt1"), so synonyms map to a verb and a target is read as the part (or canvas spot) it names
const ALIAS: Record<string, Verb> = { drip: "flow", fall: "flow", slide: "flow", move: "flow", travel: "flow", roll: "flow", scroll: "flow", rotate: "spin", turn: "spin", rock: "swing", wave: "swing", tilt: "swing", flash: "blink", flicker: "blink", rise: "fill", empty: "drain", shrink: "drain", float: "bob", breathe: "pulse", glow: "pulse", appear: "pop" };
const target = (s: string, key: string) => { const m = new RegExp(`${key}:(?:(?:in|on|under|left|right|scatter|ring|row):)?(\\S+)(?:\\s+(top|bottom|left|right)\\b)?`).exec(s); return m && { id: m[1], side: m[2] }; }; // "to:in:glass bottom": the glass's lower part
const moveOf = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "", word = s.split(/\s+/)[0]?.toLowerCase() ?? "", verb = VERBS.includes(word as Verb) ? (word as Verb) : ALIAS[word];
  if (!verb) return undefined;
  const pin = s.split(/\s+/).slice(1).find((w): w is Pin => PINS.includes(w.toLowerCase() as Pin))?.toLowerCase() as Pin | undefined;
  return { v: verb, at: clampN(n(Number(/\s(0?\.\d+|1)(?=\s|$)/.exec(s)?.[1])), 0, 1), pin, from: target(s, "from"), to: target(s, "to") };
};
type Box = { x: number; y: number; w: number; h: number }; // centre and size
const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ANCHOR: Record<string, [number, number]> = { center: [50, 50], top: [50, 24], bottom: [50, 76], left: [24, 50], right: [76, 50], "top-left": [26, 26], "top-right": [74, 26], "bottom-left": [26, 74], "bottom-right": [74, 74] };

const turn = ([px, py]: [number, number], [cx, cy]: [number, number], deg: number): [number, number] => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c]; };
const poly = (pts: [number, number][], o: Obj, extra: Obj = {}): Obj => ({ s: "poly", pts: pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), ...(o.fill !== undefined && { fill: o.fill }), ...(o.color !== undefined && { color: o.color }), ...extra });

// one part at centre (cx, cy) as a drawable primitive
function shape(o: Obj, cx: number, cy: number, w: number, h: number, rot: number): Obj | undefined {
  const keep = { ...(o.fill !== undefined && { fill: o.fill }), ...(o.color !== undefined && { color: o.color }) };
  const at = (x: number, y: number) => turn([x, y], [cx, cy], rot);
  switch (o.s) {
    case "circle": return { s: "circle", x: cx, y: cy, r: w / 2, ...keep };
    case "ellipse": return { s: "ellipse", x: cx, y: cy, rx: w / 2, ry: h / 2, rot, ...keep };
    case "ring": return { s: "circle", x: cx, y: cy, r: w / 2, fill: "none", color: o.color ?? o.fill };
    case "rect": return { s: "rect", x: cx - w / 2, y: cy - h / 2, w, h, r: n(o.r), rot, ...keep };
    case "emoji": return { s: "emoji", of: o.of, x: cx, y: cy, w, rot, ...(typeof o.dye === "string" && { dye: o.dye }) }; // a ready-made picture: the tutor service puts its shapes here
    case "tri": return poly([at(cx, cy - h / 2), at(cx + w / 2, cy + h / 2), at(cx - w / 2, cy + h / 2)], o);
    case "star": { const pts: [number, number][] = [], k = clampN(Math.round(n(o.n, 5)), 4, 8); for (let i = 0; i < k * 2; i++) { const a = (i * Math.PI) / k - Math.PI / 2, r = i % 2 ? w * 0.22 : w / 2; pts.push(at(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); } return poly(pts, o); }
    case "wedge": { // a slice of a circle of diameter w, point at the bottom of the box, opening upward; span degrees wide
      const span = clampN(n(o.span, 60), 10, 180), r = w / 2, pts: [number, number][] = [at(cx, cy + r / 2)];
      for (let i = 0; i <= 8; i++) { const a = ((-90 - span / 2 + (span * i) / 8) * Math.PI) / 180; pts.push(at(cx + Math.cos(a) * r, cy + r / 2 + Math.sin(a) * r)); }
      return poly(pts, o);
    }
    case "leaf": case "drop": {
      const top = o.s === "leaf" ? [cx - w / 2, cy] : [cx, cy - h / 2], bottom = o.s === "leaf" ? [cx + w / 2, cy] : [cx, cy + h / 2];
      const side = o.s === "leaf" ? h / 2 : w / 2, mid = o.s === "leaf" ? [[cx, cy - side * 1.1], [cx, cy + side * 1.1]] : [[cx + side * 1.2, cy + h * 0.15], [cx - side * 1.2, cy + h * 0.15]];
      const p = (q: number[]) => at(q[0], q[1]);
      const [a, b, c1, c2] = [p(top), p(bottom), p(mid[0]), p(mid[1])];
      return { s: "path", d: `M${a[0].toFixed(1)} ${a[1].toFixed(1)} Q${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)} Q${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${a[0].toFixed(1)} ${a[1].toFixed(1)} Z`, ...keep };
    }
    case "line": return Array.isArray(o.pts) ? { s: "line", pts: o.pts, ...(o.curve ? { curve: true } : {}), color: o.color ?? o.fill } : undefined;
  }
  return undefined;
}

const sizeOf = (o: Obj): [number, number] => {
  const w = clampN(n(o.w, 20), 2, 100), square = o.s === "circle" || o.s === "rect" || o.s === "star" || o.s === "ring" || o.s === "wedge" || o.s === "emoji";
  return [w, clampN(n(o.h, square ? w : w * 0.6), 2, 100)];
};

// The order to PLACE parts in: petals behind a flower's centre are listed (and drawn) before it, but need its place first.
// A part waits for the later parts it names; parts that wait for each other are placed in the order they came.
function placing(list: Obj[]): number[] {
  const order: number[] = [], done = new Set<number>();
  const needs = list.map((o, i) => {
    const at = typeof o.at === "string" ? o.at.trim() : "", mv = moveOf(o.move);
    return [ANCHOR[at] ? undefined : at.split(":")[1]?.trim().split(/\s+/)[0], mv?.from?.id, mv?.to?.id].flatMap((id) => {
      if (!id || list.slice(0, i + 1).some((p) => p.id === id)) return []; // named itself or an earlier part: nothing to wait for
      const later = list.findIndex((p) => p.id === id);
      return later < 0 ? [] : [later];
    });
  });
  while (order.length < list.length) {
    const left = list.map((_, i) => i).filter((i) => !done.has(i)), ready = left.filter((i) => needs[i].every((k) => done.has(k)));
    for (const i of ready.length ? ready : left.slice(0, 1)) { done.add(i); order.push(i); }
  }
  return order;
}

// parts -> primitives (the format board.ts primitive() draws). Anything that is not understood is skipped.
export function compose(parts: unknown): Obj[] {
  const list = (Array.isArray(parts) ? parts : []).slice(0, 40).map((raw) => (raw && typeof raw === "object" ? raw : {}) as Obj), drawn: Obj[][] = list.map(() => []), seen = new Map<string, Box>();
  for (const i of placing(list)) {
    const o = list[i], mv = moveOf(o.move), out = drawn[i], first = 0;
    if (typeof o.at !== "string" && mv?.v !== "flow") { out.push(mv ? { ...o, move: { v: mv.v, at: mv.at, pin: mv.pin } } : o); continue; } // no "at": already placed in canvas units (coordinates, a path); a move already cleaned rides along
    const [w, h] = sizeOf(o), rot = n(o.rot), at = typeof o.at === "string" ? o.at.trim() : "center", [rel, tail = ""] = at.split(":"), [target, where = ""] = tail.trim().split(/\s+/), b = seen.get(target);
    const place = (cx: number, cy: number, pw = w, ph = h, prot = rot) => { const s = shape(o, clampN(cx, 0, 100), clampN(cy, 0, 100), pw, ph, prot); if (s) out.push(s); return { x: cx, y: cy, w: pw, h: ph }; };
    let box: Box | undefined;
    if (ANCHOR[at]) box = place(...ANCHOR[at]);
    else if (b) {
      const count = clampN(Math.round(n(o.n, 1)), 1, 12);
      const dx = where.includes("left") ? -0.25 : where.includes("right") ? 0.25 : 0, dy = where.includes("top") ? -0.25 : where.includes("bottom") ? 0.25 : 0;
      if (rel === "in") box = place(b.x + b.w * dx, b.y + b.h * dy);
      else if (rel === "on") box = place(b.x, b.y - b.h / 2 - h / 2 + Math.min(h, b.h) * 0.2);
      else if (rel === "under") box = place(b.x, b.y + b.h / 2 + h / 2 - Math.min(h, b.h) * 0.2);
      else if (rel === "left") box = place(b.x - b.w / 2 - w / 2 + 3, b.y);
      else if (rel === "right") box = place(b.x + b.w / 2 + w / 2 - 3, b.y);
      else if (rel === "scatter") { // spread inside the parent, evenly, never on its edge or its centre pile
        for (let i = 0; i < count; i++) { const rr = Math.sqrt((i + 0.6) / count) * 0.74, a = i * 2.39996 + n(o.seed); place(b.x + Math.cos(a) * rr * (b.w / 2), b.y + Math.sin(a) * rr * (b.h / 2), w, h, rot + (i * 47) % 360); }
        box = { ...b };
      } else if (rel === "ring") { // around the parent's rim, each pointing outward (spokes, rays, petals, teeth)
        for (let i = 0; i < count; i++) { const deg = -90 + (360 * i) / count, a = (deg * Math.PI) / 180; const d = where.includes("out") ? 1 + (h / Math.max(b.w, b.h)) * 0.9 : 0.9; place(b.x + Math.cos(a) * (b.w / 2) * d, b.y + Math.sin(a) * (b.h / 2) * d, w, h, deg + 90 + rot); }
        box = { ...b };
      } else if (rel === "row") { // in a line across the parent (windows, slices, bars)
        for (let i = 0; i < count; i++) place(b.x - b.w * 0.32 + (b.w * 0.64 * (count === 1 ? 0.5 : i / (count - 1))), b.y + b.h * dy, w, h, rot);
        box = { ...b };
      }
    }
    if (box && o.s === "wedge") box = { x: box.x, y: box.y - w * 0.08, w: Math.max(10, w * Math.sin((clampN(n(o.span, 60), 10, 180) * Math.PI) / 360) * 0.95), h: w * 0.4 }; // a slice fills only its triangle
    if (box && mv) { // the move rides on every shape this part became; copies take turns, copies round a parent turn about it
      const spot = (t?: { id: string; side?: string } | null): Box | undefined => {
        const at = t ? seen.get(t.id) ?? (ANCHOR[t.id] && { x: ANCHOR[t.id][0], y: ANCHOR[t.id][1], w: 0, h: 0 }) : undefined, k = 0.3;
        return at && t?.side ? { ...at, x: at.x + (t.side === "left" ? -at.w * k : t.side === "right" ? at.w * k : 0), y: at.y + (t.side === "top" ? -at.h * k : t.side === "bottom" ? at.h * k : 0) } : at;
      };
      const from = spot(mv.from), copies = clampN(Math.round(n(o.n, 1)), 1, 12);
      let to = spot(mv.to);
      if (mv.v === "flow" && from) { out.length = first; box = place(from.x, from.y); } // a flow starts at its source part
      if (mv.v === "flow" && (!to || Math.hypot(to.x - box.x, to.y - box.y) < 4)) { // nowhere real to go: slide across what it sits on (a parcel along its belt)
        const lane = from ?? b;
        if (lane && lane.w > 8) { out.length = first; box = place(lane.x - lane.w * 0.35, lane.y); to = { x: lane.x + lane.w * 0.35, y: lane.y, w: 0, h: 0 }; } else to = undefined;
      }
      if (mv.v === "flow" && out.length - first === 1) for (let i = 1; i < copies; i++) out.push({ ...out[first] });
      const mine = out.slice(first), turns = (mv.v === "spin" || mv.v === "swing") && b && (rel === "ring" || rel === "scatter"), stagger = ["pop", "pulse", "bob", "blink", "flow"].includes(mv.v);
      if (mv.v !== "flow" || to) mine.forEach((s, i) => { s.move = { v: mv.v, at: (mv.at + (stagger ? i / mine.length : 0)) % 1, ...(mv.pin && { pin: mv.pin }), ...(turns && { o: [b.x, b.y] }), ...(to && { dx: to.x - box!.x, dy: to.y - box!.y }) }; });
    }
    if (box && typeof o.id === "string") seen.set(o.id, box);
  }
  return drawn.flat();
}
