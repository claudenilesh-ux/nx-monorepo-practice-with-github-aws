// Animation engine: small looping diagrams ("recipes") drawn inside a card. The AI only picks a recipe and its words;
// code owns every position and every moment. A frame is a pure function of time (t seconds since the card appeared),
// so the same lesson can be played live or rendered frame by frame (video export) with identical results.
// Draws on the same Surface as elements.ts (browser canvas as it is; a Skia wrapper on React Native). No DOM here.
import type { Font, Surface } from "./elements";
import { cleanStage, type StageAnim } from "./stage-scene";

export type Anim =
  | StageAnim // a staged scene of a clip story: drawn by drawEl (it needs paths), never offered as a recipe
  | { kind: "stack"; box: string; chips: string[] }
  | { kind: "cluster"; groups: string[]; probe: string; near: number }
  | { kind: "retrieve"; to: string; out: string }
  | { kind: "call"; from: string; to: string; ask: string; done: string }
  | { kind: "hub"; hub: string; left: string[]; right: string[] }
  | { kind: "loop"; nodes: string[] }
  | { kind: "gate"; label: string; from: string; to: string }
  | { kind: "grid"; tag: string; total: number; pass: number; note: string }
  | { kind: "trace"; rows: { label: string; ms: number }[]; total: string }
  | { kind: "graph"; label: string; values: number[]; unit: string }
  | { kind: "bars"; bars: { label: string; value: number }[]; unit: string }
  | { kind: "progress"; label: string; steps: string[] }
  | { kind: "wave"; label: string }
  | { kind: "flow"; nodes: string[] }
  | { kind: "cube"; label: string }
  | { kind: "carousel"; cards: string[] }
  | { kind: "focus"; items: string[]; pick: number }
  | { kind: "prompt"; text: string; reply: string }
  | { kind: "keys"; tracks: string[] }
  | { kind: "orbit"; core: string; sats: string[] }
  | { kind: "balance"; left: string; right: string; lean: number }
  | { kind: "belt"; stages: string[] }
  | { kind: "bloom"; core: string; tips: string[] }
  | { kind: "gauge"; label: string; value: number; unit: string }
  | { kind: "layers"; layers: string[] }
  | { kind: "links"; words: string[]; focus: number }
  | { kind: "slider"; left: string; right: string; value: number }
  | { kind: "attend"; words: string[]; focus: number; to: { at: number; pct: number }[] };
export type AnimKind = Anim["kind"];

// what the AI is told (one line per recipe: its shape, then what it is for)
export const ANIM_GUIDE = `{"kind":"stack","box":"<= 16 chars","chips":["<= 13 chars", up to 4]}   things placed into a container in order
{"kind":"cluster","groups":["<= 12 chars", 3 of them],"probe":"<= 9 chars","near":0}   similar things sit close; the probe moves to group number "near"
{"kind":"retrieve","to":"<= 14 chars","out":"<= 14 chars"}   look something up, then answer from it
{"kind":"call","from":"<= 7 chars","to":"<= 10 chars","ask":"<= 16 chars","done":"<= 9 chars"}   a request goes out and a result comes back
{"kind":"hub","hub":"<= 5 chars","left":["<= 6 chars", 3],"right":["<= 6 chars", 3]}   many things connect through one point
{"kind":"loop","nodes":["<= 6 chars", 3]}   a cycle that repeats until done
{"kind":"gate","label":"<= 8 chars","from":"<= 5 chars","to":"<= 5 chars"}   a check that lets good things pass and blocks bad ones
{"kind":"grid","tag":"<= 11 chars","total":32,"pass":30,"note":"<= 34 chars"}   many tests run and scored
{"kind":"trace","rows":[{"label":"<= 9 chars","ms":410}, 2 to 4 rows],"total":"<= 16 chars"}   steps over time
{"kind":"graph","label":"<= 14 chars","values":[3 to 8 numbers],"unit":"<= 4 chars"}   a number changing over time (growth, decline, a trend); the line draws itself
{"kind":"bars","bars":[{"label":"<= 8 chars","value":42}, 2 to 5 bars],"unit":"<= 4 chars"}   compare amounts side by side
{"kind":"progress","label":"<= 14 chars","steps":["<= 10 chars", 2 to 4]}   a job that fills up stage by stage until done
{"kind":"wave","label":"<= 14 chars"}   sound, voice, audio, signals
{"kind":"flow","nodes":["<= 8 chars", 3 to 4]}   data streaming through a chain of steps
{"kind":"cube","label":"<= 12 chars"}   a 3D object, a model, a container, a block of data
{"kind":"carousel","cards":["<= 10 chars", 3 to 5]}   options, versions or examples shown one after another
{"kind":"focus","items":["<= 9 chars", 4 to 6],"pick":0}   choosing the best one from many; "pick" is its number
{"kind":"prompt","text":"<= 26 chars","reply":"<= 60 chars"}   asking an AI or a chatbot and getting a reply
{"kind":"keys","tracks":["<= 8 chars", 2 to 3]}   timing, scheduling, animation keyframes
{"kind":"orbit","core":"<= 8 chars","sats":["<= 7 chars", 3]}   a platform with services or parts circling it, an ecosystem
{"kind":"balance","left":"<= 9 chars","right":"<= 9 chars","lean":0}   a trade-off: a scale tips toward the heavier side ("lean": 0 left, 1 right)
{"kind":"belt","stages":["<= 8 chars", 2 to 3]}   things moving down a line, changed at each station
{"kind":"bloom","core":"<= 8 chars","tips":["<= 7 chars", 3 to 5]}   one idea growing into its branches, types or parts
{"kind":"gauge","label":"<= 12 chars","value":72,"unit":"<= 4 chars"}   one measured level (0 to 100) shown on a dial
{"kind":"layers","layers":["<= 9 chars", 3 to 4]}   a stack of layers pulled apart one by one (architecture, levels)
{"kind":"links","words":["<= 6 chars", 3 to 4],"focus":1}   one item looking at all the others at once (relationships, dependencies, who talks to whom; for attention over a sentence use attend); "focus" is its number
{"kind":"slider","left":"<= 9 chars","right":"<= 9 chars","value":30}   a question with two readings and a dial that slides to how likely each is (0 all left, 100 all right): ambiguity, a setting, a probability
{"kind":"attend","words":["<= 8 chars", a sentence of 3 to 10 words],"focus":7,"to":[{"at":1,"pct":64},{"at":5,"pct":26}, 1 to 3]}   self-attention on a real sentence: word number "focus" weighs the words it looks at ("at" is a word's number, "pct" its weight, the true answer biggest). Any lesson on attention, transformers or how a model reads context MUST use attend once, on a sentence like "The animal didnt cross the street because it was tired" with focus on "it"`;

// ---- checking AI output ----
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
// words over the limit are dropped whole (models ignore character limits; "Prompt + Docs" must not become "Prompt +")
const fit = (s: string, max: number) => {
  if (s.length <= max) return s;
  let out = "";
  for (const w of s.split(" ")) { const next = out ? `${out} ${w}` : w; if (next.length > max) break; out = next; }
  out = out.replace(/(\s|^)[^\p{L}\p{N}]+$/u, "").trim(); // no dangling "+", "&" or "-"
  return out || s.slice(0, max).replace(/[\ud800-\udbff]$/, ""); // never half an emoji
};
const str = (v: unknown, max: number, dflt = "") => (typeof v === "string" || typeof v === "number" ? fit(String(v).replace(/\s+/g, " ").trim(), max) : "") || dflt;
const strs = (v: unknown, count: number, max: number, dflt: string[]) => {
  const out = (Array.isArray(v) ? v : []).slice(0, count).map((x) => str(x, max)).filter(Boolean);
  return out.length ? out : dflt;
};
const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : dflt);

export function cleanAnim(raw: unknown): Anim | undefined {
  const r = obj(raw);
  switch (r.kind) {
    case "stage": return cleanStage(r);
    case "stack": return { kind: "stack", box: str(r.box, 16, "context"), chips: strs(r.chips ?? r.items, 4, 13, ["one", "two", "three"]) };
    case "cluster": { const groups = strs(r.groups, 3, 12, ["a · b", "c · d", "e · f"]); return { kind: "cluster", groups, probe: str(r.probe, 9, "new"), near: num(r.near, 0, groups.length - 1, 0) }; }
    case "retrieve": return { kind: "retrieve", to: str(r.to, 14, "prompt"), out: str(r.out, 14, "answer") };
    case "call": return { kind: "call", from: str(r.from, 7, "model"), to: str(r.to, 10, "your code"), ask: str(r.ask, 16, "request()"), done: str(r.done, 9, "checked") };
    case "hub": return { kind: "hub", hub: str(r.hub, 5, "hub"), left: strs(r.left, 3, 6, ["a", "b", "c"]), right: strs(r.right, 3, 6, ["x", "y", "z"]) };
    case "loop": return { kind: "loop", nodes: strs(r.nodes, 3, 6, ["think", "act", "check"]) };
    case "gate": return { kind: "gate", label: str(r.label, 8, "check"), from: str(r.from, 5, "in"), to: str(r.to, 5, "out") };
    case "grid": { const total = num(r.total, 8, 32, 32); return { kind: "grid", tag: str(r.tag, 11, "version 2"), total, pass: num(r.pass, 0, total, total - 2), note: str(r.note, 34) }; }
    case "trace": {
      const rows = (Array.isArray(r.rows) ? r.rows : []).slice(0, 4).map((x) => { const o = obj(x); return { label: str(o.label ?? o.name, 9), ms: num(o.ms, 1, 60000, 100) }; }).filter((x) => x.label);
      return rows.length >= 2 ? { kind: "trace", rows, total: str(r.total, 16) } : undefined;
    }
    case "graph": {
      const values = (Array.isArray(r.values) ? r.values : []).filter((v): v is number => typeof v === "number" && Number.isFinite(v)).slice(0, 8).map((v) => Math.min(1e9, Math.max(-1e9, v)));
      return values.length >= 2 ? { kind: "graph", label: str(r.label, 14), values, unit: str(r.unit, 4) } : undefined;
    }
    case "bars": {
      const bars = (Array.isArray(r.bars) ? r.bars : []).slice(0, 5).map((x) => { const o = obj(x); return { label: str(o.label ?? o.name, 8), value: typeof o.value === "number" && Number.isFinite(o.value) ? Math.min(1e9, Math.max(0, o.value)) : -1 }; }).filter((x) => x.label && x.value >= 0);
      return bars.length >= 2 && bars.some((b) => b.value > 0) ? { kind: "bars", bars, unit: str(r.unit, 4) } : undefined;
    }
    case "progress": return { kind: "progress", label: str(r.label, 14, "working"), steps: strs(r.steps, 4, 10, ["start", "build", "done"]) };
    case "wave": return { kind: "wave", label: str(r.label, 14, "audio") };
    case "flow": { const nodes = strs(r.nodes, 4, 8, ["in", "process", "out"]); return { kind: "flow", nodes: nodes.length >= 3 ? nodes : ["in", "process", "out"] }; }
    case "cube": return { kind: "cube", label: str(r.label, 12) };
    case "carousel": { const cards = strs(r.cards, 5, 10, ["one", "two", "three"]); return { kind: "carousel", cards: cards.length >= 3 ? cards : [...cards, "more", "next"].slice(0, 3) }; }
    case "focus": { const items = strs(r.items, 6, 9, ["a", "b", "c", "d"]); if (items.length < 4) return undefined; return { kind: "focus", items, pick: num(r.pick, 0, items.length - 1, 0) }; }
    case "prompt": return { kind: "prompt", text: str(r.text, 26, "explain this"), reply: str(r.reply, 60, "Sure, here it is.") };
    case "orbit": return { kind: "orbit", core: str(r.core, 8, "core"), sats: strs(r.sats, 3, 7, ["a", "b", "c"]) };
    case "balance": return { kind: "balance", left: str(r.left, 9, "this"), right: str(r.right, 9, "that"), lean: num(r.lean, 0, 1, 0) };
    case "belt": { const stages = strs(r.stages, 3, 8, []); return { kind: "belt", stages: stages.length >= 2 ? stages : ["raw", "made"] }; }
    case "bloom": { const tips = strs(r.tips, 5, 7, []); return { kind: "bloom", core: str(r.core, 8, "idea"), tips: tips.length >= 3 ? tips : ["one", "two", "three"] }; }
    case "gauge": return { kind: "gauge", label: str(r.label, 12, "level"), value: num(r.value, 0, 100, 70), unit: str(r.unit, 4) };
    case "layers": { const layers = strs(r.layers, 4, 9, []); return { kind: "layers", layers: layers.length >= 3 ? layers : ["top", "middle", "base"] }; }
    case "links": { const words = strs(r.words, 4, 6, []); return words.length >= 3 ? { kind: "links", words, focus: num(r.focus, 0, words.length - 1, 1) } : undefined; }
    case "attend": { // weights come from the model, so they are checked: real words, not the focus, no repeats, a total of at most 100
      const words = strs(r.words, 10, 8, []); if (words.length < 3) return undefined;
      const focus = num(r.focus, 0, words.length - 1, words.length - 1), seen = new Set<number>();
      const at = (v: unknown) => (typeof v === "string" ? words.findIndex((w) => w.toLowerCase() === v.trim().toLowerCase()) : num(v, 0, words.length - 1, -1));
      const to = (Array.isArray(r.to) ? r.to : []).map(obj).map((o) => ({ at: at(o.at ?? o.word), pct: num(o.pct, 1, 100, 0) }))
        .filter((x) => x.at >= 0 && x.at !== focus && x.pct > 0 && !seen.has(x.at) && !!seen.add(x.at)).slice(0, 3);
      if (!to.length) return undefined;
      const sum = to.reduce((n, x) => n + x.pct, 0), scaled = to.map((x) => ({ at: x.at, pct: sum > 100 ? Math.max(1, Math.round((x.pct * 100) / sum)) : x.pct }));
      return { kind: "attend", words, focus, to: scaled.sort((a, b) => b.pct - a.pct) };
    }
    case "slider": return { kind: "slider", left: str(r.left, 9, "this"), right: str(r.right, 9, "that"), value: num(r.value, 0, 100, 50) };
    case "keys": { const tracks = strs(r.tracks, 3, 8, []); return { kind: "keys", tracks: tracks.length >= 2 ? tracks : ["move", "scale", "fade"] }; }
  }
  return undefined;
}

// ---- drawing ----
// every recipe is drawn in a 228 x 164 design box, scaled to fit the space it is given
const DW = 228, DH = 164;
const INK = "#1f2421", MUTED = "#8c8a82", LINE = "#d9d5cc", PAPER = "#fbfaf7", TRACK = "#ecebe6";
const PURPLE = "#7c6fd6", GREEN = "#6f9e64", ORANGE = "#d0763f", RED = "#d65a4a";
const TINTS = [PURPLE, GREEN, ORANGE, INK];
// the studio family: the Whiteboard's four tones with a navy ink
const S_INDIGO = "#4f6df5", S_TEAL = "#2fa37b", S_AMBER = "#e8a23a", S_ROSE = "#e5566d", S_NAVY = "#1d2a6b", S_TINTS = [S_INDIGO, S_TEAL, S_AMBER, S_ROSE];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (u: number, a: number, b: number) => clamp((u - a) / (b - a)); // 0 before a, 1 after b
const ease = (v: number) => v * v * (3 - 2 * v);
const pop = (v: number) => { const k = clamp(v) - 1; return 1 + 2.7 * k ** 3 + 1.7 * k ** 2; }; // a spring: overshoots a little, then settles
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const loopOf = (t: number, period: number) => ((t % period) + period) % period / period;

type Pen = { ctx: Surface; mono: string; sans: string };
function rr(ctx: Surface, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function box(p: Pen, x: number, y: number, w: number, h: number, r: number, fill?: string, line?: string, width = 1.2) {
  rr(p.ctx, x, y, w, h, r);
  if (fill) { p.ctx.fillStyle = fill; p.ctx.fill(); }
  if (line) { p.ctx.strokeStyle = line; p.ctx.lineWidth = width; p.ctx.stroke(); }
}
function circle(p: Pen, x: number, y: number, r: number, fill?: string, line?: string, width = 1.5) {
  p.ctx.beginPath(); p.ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  if (fill) { p.ctx.fillStyle = fill; p.ctx.fill(); }
  if (line) { p.ctx.strokeStyle = line; p.ctx.lineWidth = width; p.ctx.stroke(); }
}
const LABEL = 1.4; // small labels are drawn this much bigger, so they read at a glance in a video too
// max: the room it has (inside a circle or a fixed box): a long word squeezes instead of spilling out
function write(p: Pen, s: string, x: number, y: number, size: number, color: string, align: "left" | "center" | "right" = "center", sans = false, max?: number) {
  if (size <= 10) size *= LABEL;
  p.ctx.fillStyle = color; p.ctx.font = `${sans ? 600 : 500} ${size}px ${sans ? p.sans : p.mono}`;
  p.ctx.textAlign = align; p.ctx.textBaseline = "middle"; if (max) p.ctx.fillText(s, x, y, max); else p.ctx.fillText(s, x, y);
}
function path(p: Pen, pts: [number, number][], color: string, width = 1.2, dash: number[] = []) {
  p.ctx.beginPath(); p.ctx.moveTo(...pts[0]); for (const q of pts.slice(1)) p.ctx.lineTo(...q);
  p.ctx.setLineDash(dash); p.ctx.strokeStyle = color; p.ctx.lineWidth = width; p.ctx.stroke(); p.ctx.setLineDash([]);
}
const chipW = (s: string, size = 8) => s.length * size * LABEL * 0.62 + 12;
function chip(p: Pen, s: string, cx: number, cy: number, fill: string, color = "#fff", alpha = 1) {
  if (alpha <= 0) return;
  const w = chipW(s), a = p.ctx.globalAlpha; p.ctx.globalAlpha = a * alpha;
  box(p, cx - w / 2, cy - 9, w, 18, 3, fill); write(p, s, cx, cy + 0.5, 8, color);
  p.ctx.globalAlpha = a;
}
// a point along a quadratic curve
const bez = (a: [number, number], c: [number, number], b: [number, number], k: number): [number, number] =>
  [(1 - k) ** 2 * a[0] + 2 * (1 - k) * k * c[0] + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * (1 - k) * k * c[1] + k * k * b[1]];
function curve(p: Pen, a: [number, number], c: [number, number], b: [number, number], color: string) {
  p.ctx.beginPath(); p.ctx.moveTo(...a); p.ctx.quadraticCurveTo(c[0], c[1], b[0], b[1]); p.ctx.strokeStyle = color; p.ctx.lineWidth = 1.2; p.ctx.stroke();
}
function gear(p: Pen, x: number, y: number, r: number, color: string) {
  p.ctx.save(); p.ctx.fillStyle = color;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; p.ctx.beginPath(); p.ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.3, 0, Math.PI * 2); p.ctx.fill(); }
  circle(p, x, y, r * 0.9, color); circle(p, x, y, r * 0.38, "#fff");
  p.ctx.restore();
}

// a number the way the topic wrote it: commas, the same decimals (at most 2)
const fmt = (v: number, like: number[]) => v.toLocaleString("en-US", { maximumFractionDigits: Math.min(2, Math.max(0, ...like.map((x) => (String(x).split(".")[1] ?? "").length))), minimumFractionDigits: 0 });
function poly(p: Pen, pts: [number, number][], fill: string) {
  p.ctx.beginPath(); p.ctx.moveTo(...pts[0]); for (const q of pts.slice(1)) p.ctx.lineTo(...q); p.ctx.closePath(); p.ctx.fillStyle = fill; p.ctx.fill();
}
const faded = (p: Pen, k: number, draw: () => void) => { if (k <= 0) return; const a = p.ctx.globalAlpha; p.ctx.globalAlpha = a * k; draw(); p.ctx.globalAlpha = a; };

const RECIPES: { [K in Exclude<AnimKind, "stage">]: (p: Pen, a: Extract<Anim, { kind: K }>, t: number) => void } = {
  stack(p, a, t) { // chips fly from the left into the container, stack in order, hold, then start over
    const u = loopOf(t, 7), fade = 1 - seg(u, 0.92, 1);
    box(p, 120, 8, 96, 148, 8, PAPER, INK, 1.4); write(p, a.box, 168, 22, 8, INK);
    const starts: [number, number][] = [[42, 30], [50, 62], [36, 94], [46, 126]];
    a.chips.forEach((c, i) => {
      const k = ease(seg(u, 0.08 + i * 0.14, 0.2 + i * 0.14)), [sx, sy] = starts[i];
      chip(p, c, mix(sx, 168, k), mix(sy, 44 + i * 22, k) - Math.sin(k * Math.PI) * 10, TINTS[i % TINTS.length], "#fff", fade);
    });
    const done = seg(u, 0.72, 0.8) * fade;
    if (done > 0) { p.ctx.globalAlpha *= done; write(p, "→ in order", 52, 148, 8, MUTED); p.ctx.globalAlpha /= done; }
  },
  cluster(p, a, t) { // groups of near meanings; the probe word drifts to its nearest group
    const u = loopOf(t, 6), fade = 1 - seg(u, 0.9, 1);
    path(p, [[14, 8], [14, 150], [220, 150]], LINE);
    const at: [number, number][] = [[62, 62], [176, 44], [120, 112]], tint = [GREEN, PURPLE, ORANGE];
    a.groups.forEach((g, i) => {
      const [x, y] = at[i];
      circle(p, x, y, 19, tint[i] + "33");
      for (let d = 0; d < 3; d++) circle(p, x + Math.cos(d * 2.1 + i) * 8, y + Math.sin(d * 2.1 + i) * 8, 2.6, tint[i]);
      write(p, g, x, y + 30, 8, INK);
    });
    const k = ease(seg(u, 0.15, 0.55)), [nx, ny] = at[a.near];
    chip(p, a.probe, mix(196, nx, k), mix(118, ny - 2, k), INK, "#fff", fade);
    const said = seg(u, 0.58, 0.66) * fade;
    if (said > 0) { p.ctx.globalAlpha *= said; write(p, `near ${a.groups[a.near]}`, 22, 16, 8, INK, "left"); p.ctx.globalAlpha /= said; }
  },
  retrieve(p, a, t) { // a line is found in the documents, copied into the prompt, then the answer is written
    const u = loopOf(t, 6), fade = 1 - seg(u, 0.92, 1);
    for (let i = 2; i >= 0; i--) box(p, 10 + i * 6, 18 + i * 6, 78, 104, 4, "#fff", LINE);
    for (let r = 0; r < 7; r++) { const y = 42 + r * 11; box(p, 30, y, r % 3 === 2 ? 40 : 54, 3, 1.5, TRACK); }
    const hit = seg(u, 0.08, 0.22) * fade;
    box(p, 30, 64, 54 * hit, 3, 1.5, PURPLE); box(p, 30, 75, 40 * hit, 3, 1.5, ORANGE);
    curve(p, [100, 70], [114, 40], [128, 34], INK);
    box(p, 128, 12, 92, 52, 7, "#fff", INK, 1.4); write(p, a.to, 138, 24, 8, INK, "left", false, 76);
    const inP = seg(u, 0.25, 0.45) * fade;
    box(p, 138, 36, 66 * inP, 4, 2, ORANGE); box(p, 138, 46, 48 * seg(u, 0.32, 0.5) * fade, 4, 2, ORANGE);
    box(p, 128, 76, 92, 76, 7, INK); write(p, a.out, 138, 88, 8, "#d9d7cf", "left", false, 76);
    [0.52, 0.6, 0.68, 0.76].forEach((s, i) => box(p, 138, 102 + i * 11, [66, 58, 70, 40][i] * seg(u, s, s + 0.08) * fade, 4, 2, "#ffffff"));
  },
  call(p, a, t) { // the request travels over the top arc, the result comes back along the bottom
    const u = loopOf(t, 6);
    p.ctx.beginPath(); p.ctx.arc(114, 84, 64, 0, Math.PI * 2); p.ctx.setLineDash([2, 4]); p.ctx.strokeStyle = LINE; p.ctx.lineWidth = 1.2; p.ctx.stroke(); p.ctx.setLineDash([]);
    box(p, 26, 62, 46, 44, 7, INK); write(p, a.from, 49, 84, 8, "#fff");
    box(p, 156, 62, 46, 44, 7, "#fff", INK, 1.6); gear(p, 179, 84, 9, PURPLE); write(p, a.to, 179, 116, 8, INK);
    const out = seg(u, 0.1, 0.45), back = seg(u, 0.52, 0.86);
    if (out > 0 && out < 1) { const g = Math.PI + ease(out) * Math.PI; chip(p, a.ask, 114 + Math.cos(g) * 64, 84 + Math.sin(g) * 64, ORANGE, "#fff", Math.min(1, out * 8, (1 - out) * 8)); }
    if (back > 0 && back < 1) { const g = ease(back) * Math.PI; chip(p, "result", 114 + Math.cos(g) * 64, 84 + Math.sin(g) * 64, GREEN, "#fff", Math.min(1, back * 8, (1 - back) * 8)); }
    const ok = seg(u, 0.86, 0.9) * (1 - seg(u, 0.97, 1));
    if (ok > 0) { p.ctx.globalAlpha *= ok; write(p, `✓ ${a.done}`, 200, 50, 8, GREEN, "right"); p.ctx.globalAlpha /= ok; }
  },
  hub(p, a, t) { // dots travel from each source into the hub and out to each client
    const ys = [34, 84, 134], tint = [GREEN, PURPLE, ORANGE], H: [number, number] = [114, 84];
    a.left.forEach((s, i) => { box(p, 8, ys[i] - 11, 44, 22, 4, "#fff", INK); write(p, s, 30, ys[i] + 0.5, 8, INK, "center", false, 40); curve(p, [52, ys[i]], [86, ys[i]], [96, 84], LINE); });
    a.right.forEach((s, i) => { curve(p, [132, 84], [146, ys[i]], [182, ys[i]], LINE); circle(p, 196, ys[i], 15, tint[i]); write(p, s, 196, ys[i] + 0.5, 8, "#fff", "center", false, 27); });
    p.ctx.beginPath(); p.ctx.arc(H[0], H[1], 22, 0, Math.PI * 2); p.ctx.setLineDash([3, 3]); p.ctx.strokeStyle = INK; p.ctx.lineWidth = 1.2; p.ctx.stroke(); p.ctx.setLineDash([]);
    circle(p, H[0], H[1], 16, INK); write(p, a.hub, H[0], H[1] + 0.5, 8, "#fff", "center", false, 29);
    for (let i = 0; i < 3; i++) {
      const k1 = loopOf(t + i * 0.7, 2.2), k2 = loopOf(t + i * 0.7 + 1.1, 2.2);
      circle(p, ...bez([52, ys[i]], [86, ys[i]], [96, 84], k1), 2.6, [ORANGE, PURPLE, GREEN][i]);
      circle(p, ...bez([132, 84], [146, ys[i]], [182, ys[i]], k2), 2.6, [GREEN, PURPLE, ORANGE][i]);
    }
  },
  loop(p, a, t) { // a dot circles the steps; each step lights up as it is reached; the counter goes up, then done
    const u = loopOf(t, 8), C: [number, number] = [114, 82], R = 50, angles = [-90, 30, 150].map((d) => (d * Math.PI) / 180);
    circle(p, C[0], C[1], R, undefined, LINE, 1.2);
    const laps = Math.min(6, Math.floor(u * 7)), g = -Math.PI / 2 + (u * 7 % 1) * Math.PI * 2;
    a.nodes.forEach((n, i) => {
      const x = C[0] + Math.cos(angles[i]) * R, y = C[1] + Math.sin(angles[i]) * R;
      const near = Math.abs(Math.atan2(Math.sin(g - angles[i]), Math.cos(g - angles[i]))) < 0.35 && laps < 6;
      circle(p, x, y, 9, near ? PURPLE : "#fff", INK, 1.6);
      write(p, n, x + [0, 28, -28][i], y + [-19, 14, 14][i], 8, INK); // clear of its ring at the bigger label size
    });
    if (laps < 6) circle(p, C[0] + Math.cos(g) * R, C[1] + Math.sin(g) * R, 4, ORANGE);
    write(p, String(laps + 1 > 6 ? 6 : laps + 1), C[0], C[1] - 4, 15, INK, "center", true); write(p, "step", C[0], C[1] + 11, 8, MUTED);
    if (laps >= 6) chip(p, "done ✓", 196, 82, GREEN);
  },
  gate(p, a, t) { // three items walk through the check; the bad one is stopped
    const u = loopOf(t, 7), Y = 112;
    path(p, [[10, Y], [218, Y]], LINE, 1.4);
    path(p, [[104, Y + 6], [104, Y - 38], [124, Y - 38], [124, Y + 6]], INK, 5);
    write(p, a.label, 114, Y - 50, 8, INK); write(p, a.from, 18, Y + 14, 8, INK, "left"); write(p, a.to, 210, Y + 14, 8, INK, "right");
    [0, 1, 2].forEach((i) => {
      const bad = i === 1, k = seg(u, 0.05 + i * 0.28, 0.3 + i * 0.28);
      if (k <= 0) return;
      const x = bad ? mix(24, 96, ease(Math.min(1, k * 1.6))) : mix(24, 204, ease(k));
      const a0 = p.ctx.globalAlpha;
      p.ctx.globalAlpha = a0 * (bad ? 1 - seg(k, 0.75, 1) : 1); // the stopped one fades out where it was stopped
      box(p, x - 11, Y - 14, 22, 10, 2, bad ? RED : GREEN); write(p, bad ? "✕" : "✓", x, Y - 9, 7, "#fff");
      p.ctx.globalAlpha = a0;
      if (bad && k > 0.6 && k < 1) write(p, "blocked", 114, Y + 26, 8, RED);
    });
  },
  grid(p, a, t) { // tests run cell by cell; a scan line sweeps; the pass counter climbs; regressions are flagged
    const u = loopOf(t, 8), cols = 8, rows = Math.ceil(a.total / cols), cw = 15, chh = 12, X = 8, Y = 34;
    box(p, 8, 8, chipW(a.tag) + 6, 16, 3, INK); write(p, a.tag, 8 + (chipW(a.tag) + 6) / 2, 16.5, 8, "#fff");
    write(p, "new change →", 30 + chipW(a.tag), 16.5, 8, INK, "left");
    const fails = new Set(Array.from({ length: a.total - a.pass }, (_, i) => (11 + i * 9) % a.total)), done = Math.floor(seg(u, 0.08, 0.78) * a.total);
    let passed = 0;
    for (let i = 0; i < a.total; i++) {
      const x = X + (i % cols) * (cw + 3), y = Y + Math.floor(i / cols) * (chh + 3), ran = i < done;
      if (ran && !fails.has(i)) passed++;
      box(p, x, y, cw, chh, 2, ran ? (fails.has(i) ? RED : GREEN) : TRACK);
    }
    if (done < a.total) { const x = X + (done % cols) * (cw + 3) + cw / 2; path(p, [[x, Y - 4], [x, Y + rows * (chh + 3)]], PURPLE, 2); }
    write(p, String(passed), 196, 64, 20, INK, "center", true); write(p, `of ${a.total} pass`, 196, 84, 8, MUTED);
    const n = seg(u, 0.8, 0.86) * (1 - seg(u, 0.96, 1));
    if (n > 0 && a.note) { p.ctx.globalAlpha *= n; box(p, 8, 140, chipW(a.note) + 4, 16, 3, RED + "2a"); write(p, a.note, 10 + chipW(a.note) / 2, 148.5, 8, RED); p.ctx.globalAlpha /= n; }
  },
  trace(p, a, t) { // a waterfall: each step's bar grows in turn behind a moving time cursor
    const u = loopOf(t, 7), all = a.rows.reduce((s, r) => s + r.ms, 0), X = 64, BW = 156, tint = [PURPLE, ORANGE, GREEN, ORANGE];
    const now = seg(u, 0.05, 0.8) * all, rows = [{ label: "request", ms: all }, ...a.rows];
    let start = 0;
    rows.forEach((r, i) => {
      const y = 16 + i * 24, s = i ? start : 0;
      write(p, r.label, 8, y, 8, INK, "left"); box(p, X, y - 4, BW, 8, 4, TRACK);
      const grown = Math.max(0, Math.min(r.ms, now - s));
      if (grown > 0) {
        box(p, X + (s / all) * BW, y - 4, Math.max(3, (grown / all) * BW), 8, 4, i ? tint[(i - 1) % tint.length] : INK);
        if (i && grown >= r.ms) write(p, `${r.ms}ms`, X + ((s + r.ms) / all) * BW + 4, y, 7, MUTED, "left");
      }
      if (i) start += r.ms;
    });
    const cx = X + (now / all) * BW; path(p, [[cx, 8], [cx, 16 + rows.length * 24 - 14]], RED, 1.2);
    if (a.total && u > 0.8) write(p, a.total, 220, 150, 8, INK, "right");
  },
  graph(p, a, t) { // the line draws itself left to right; a dot rides its tip carrying the value; the area fills in under it
    const u = loopOf(t, 7), fade = 1 - seg(u, 0.92, 1), X = 16, Y = 28, W = 196, H = 100, v = a.values, n = v.length;
    const lo = Math.min(0, ...v), hi = Math.max(...v), at = (i: number): [number, number] => [X + (i / (n - 1)) * W, Y + H - ((v[i] - lo) / (hi - lo || 1)) * H];
    for (let g = 0; g <= 4; g++) path(p, [[X, Y + (g * H) / 4], [X + W, Y + (g * H) / 4]], g === 4 ? LINE : TRACK, 1);
    write(p, a.label, X, Y + H + 18, 8, MUTED, "left");
    const k = ease(seg(u, 0.06, 0.66)) * (n - 1), i = Math.min(n - 2, Math.floor(k)), f = k - i;
    const tip: [number, number] = [mix(at(i)[0], at(i + 1)[0], f), mix(at(i)[1], at(i + 1)[1], f)], line = [...Array.from({ length: i + 1 }, (_, j) => at(j)), tip];
    faded(p, fade, () => {
      poly(p, [...line, [tip[0], Y + H], [X, Y + H]], PURPLE + "24");
      path(p, line, PURPLE, 2.6);
      circle(p, tip[0], tip[1], 9, ORANGE + "38"); circle(p, tip[0], tip[1], 4.5, ORANGE, "#fff", 1.5);
      write(p, `${fmt(mix(v[i], v[i + 1], f), v)}${a.unit}`, Math.min(X + W - 28, Math.max(X + 28, tip[0])), Math.max(14, tip[1] - 16), 9, INK, "center", true);
    });
  },
  bars(p, a, t) { // bars spring up one after another; each value counts up on top; the biggest is in colour
    const u = loopOf(t, 7), fade = 1 - seg(u, 0.92, 1), n = a.bars.length, max = Math.max(...a.bars.map((b) => b.value)), base = 128, H = 92, slot = 204 / n, bw = Math.min(34, slot * 0.56);
    path(p, [[10, base], [218, base]], LINE, 1.4);
    a.bars.forEach((b, i) => {
      const x = 12 + slot * (i + 0.5), k = seg(u, 0.06 + i * 0.09, 0.34 + i * 0.09), grow = ease(k) + Math.sin(k * Math.PI) * 0.12, h = (H * b.value) / max * grow * fade;
      write(p, b.label, x, base + 13, 8, INK, "center", false, slot - 4);
      if (h <= 0) return;
      box(p, x - bw / 2, base - h, bw, h, 3, b.value === max ? ORANGE : PURPLE);
      write(p, `${fmt(b.value * ease(k), a.bars.map((q) => q.value))}${a.unit}`, x, base - h - 10, 8, INK, "center", true, slot - 2);
    });
  },
  progress(p, a, t) { // the bar fills, a shine runs over it, the percent counts up and each stage ticks as it is passed
    const u = loopOf(t, 7), fade = 1 - seg(u, 0.93, 1), k = ease(seg(u, 0.06, 0.78)) * fade, n = a.steps.length;
    write(p, a.label, 16, 18, 8, MUTED, "left");
    write(p, `${Math.round(k * 100)}%`, 212, 44, 22, INK, "right", true);
    box(p, 16, 64, 196, 12, 6, TRACK);
    if (k > 0) {
      box(p, 16, 64, Math.max(12, 196 * k), 12, 6, PURPLE);
      const sx = 16 + loopOf(t, 1.4) * 196 * k; faded(p, 0.35, () => box(p, Math.max(16, sx - 10), 66, Math.min(20, 16 + 196 * k - Math.max(16, sx - 10)), 8, 4, "#fff"));
    }
    a.steps.forEach((s, i) => {
      const y = 96 + i * 18, done = k >= (i + 1) / n - 0.001;
      circle(p, 24, y, 6, done ? GREEN : "#fff", done ? GREEN : LINE, 1.4); if (done) write(p, "✓", 24, y + 0.5, 6, "#fff");
      write(p, s, 38, y, 8, done ? INK : MUTED, "left");
    });
  },
  wave(p, a, t) { // audio plays: the playhead sweeps, bars it has passed light up, the bars around it pulse
    const u = loopOf(t, 6), N = 34, X = 16, W = 196, C = 80, head = X + seg(u, 0.04, 0.92) * W;
    poly(p, [[16, 12], [16, 26], [28, 19]], INK); write(p, a.label, 36, 19, 8, INK, "left");
    write(p, `0:${String(Math.floor(seg(u, 0.04, 0.92) * 12)).padStart(2, "0")} / 0:12`, 212, 19, 7, MUTED, "right");
    for (let i = 0; i < N; i++) {
      const x = X + (i + 0.5) * (W / N), near = Math.max(0, 1 - Math.abs(x - head) / 18);
      const h = (0.18 + 0.82 * Math.abs(Math.sin(i * 0.71) * Math.sin(i * 0.23 + 1.3))) * 40 * (1 + near * 0.3 * Math.abs(Math.sin(t * 14 + i)));
      box(p, x - 2, C - h, 4, h * 2, 2, x < head ? PURPLE : LINE);
    }
    path(p, [[head, 34], [head, 130]], ORANGE, 2); circle(p, head, 34, 4, ORANGE);
    path(p, [[X, 146], [X + W, 146]], TRACK, 4); path(p, [[X, 146], [head, 146]], INK, 4);
  },
  flow(p, a, t) { // packets of light stream along the chain; each node glows as a packet arrives
    const n = a.nodes.length, xs = a.nodes.map((_, i) => 30 + (i * 168) / (n - 1)), Y = 70, tint = [PURPLE, ORANGE, GREEN, PURPLE];
    path(p, [[xs[0], Y], [xs[n - 1], Y]], LINE, 2);
    for (const off of [0, 0.5]) {
      const g = loopOf(t / 3.2 + off, 1) * (n - 1 + 0.6) - 0.3; // node units, a little past each end so it enters and leaves
      for (let tr = 0; tr < 4; tr++) { const q = g - tr * 0.06; if (q >= 0 && q <= n - 1) circle(p, xs[0] + (q / (n - 1)) * (xs[n - 1] - xs[0]), Y, 4 - tr * 0.8, ORANGE + ["", "aa", "66", "33"][tr]); }
      a.nodes.forEach((_, j) => { const d = g - j; if (d >= 0 && d < 0.5) circle(p, xs[j], Y, 16 + d * 26, undefined, tint[j % 4] + Math.round((1 - d / 0.5) * 200).toString(16).padStart(2, "0"), 2); });
    }
    a.nodes.forEach((s, j) => {
      circle(p, xs[j], Y, 20, tint[j % 4] + "22"); circle(p, xs[j], Y, 14, tint[j % 4]); circle(p, xs[j], Y, 5, "#fff");
      write(p, s, xs[j], Y + 34, 8, INK, "center", false, 168 / (n - 1) - 4);
    });
    write(p, "data →", 114, 140, 8, MUTED);
  },
  cube(p, a, t) { // a wireframe cube turns and floats above its shadow
    const ang = t * 0.9, tilt = 0.5, bob = Math.sin(t * 1.7) * 5, C = [114, 70 + bob], S = 32;
    const V = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
    const P = V.map(([x, y, z]) => {
      const x1 = x * Math.cos(ang) - z * Math.sin(ang), z1 = x * Math.sin(ang) + z * Math.cos(ang);
      const y2 = y * Math.cos(tilt) - z1 * Math.sin(tilt), z2 = y * Math.sin(tilt) + z1 * Math.cos(tilt), f = 4 / (4 + z2);
      return { x: C[0] + x1 * S * f, y: C[1] + y2 * S * f, z: z2 };
    });
    const sh = 1 - bob / 30; p.ctx.save(); p.ctx.translate(114, 138); p.ctx.scale(1, 0.18); circle(p, 0, 0, 46 * sh, INK + "1c"); p.ctx.restore();
    poly(p, [0, 2, 6, 4].map((i) => [P[i].x, P[i].y] as [number, number]), PURPLE + "30"); // the top face (y = -1)
    const edges = V.flatMap((v, i) => V.flatMap((w, j) => (j > i && v.filter((c, k) => c !== w[k]).length === 1 ? [[i, j]] : [])));
    for (const [i, j] of edges) { const back = P[i].z + P[j].z > 0.6; path(p, [[P[i].x, P[i].y], [P[j].x, P[j].y]], back ? MUTED : INK, back ? 1 : 1.8, back ? [3, 3] : []); }
    P.forEach((q) => { if (q.z < 0.3) circle(p, q.x, q.y, 2.6, ORANGE); });
    if (a.label) write(p, a.label, 114, 156, 8, INK);
  },
  carousel(p, a, t) { // cards slide past; the one in front is big, the next ones peek in from the sides
    const n = a.cards.length, tt = t / 1.8, s = Math.floor(tt) + ease(seg(tt % 1, 0.65, 1)), tint = [PURPLE, ORANGE, GREEN, INK, RED];
    const at = a.cards.map((c, j) => ({ c, j, rel: ((((j - s) % n) + n + n / 2) % n) - n / 2 })).sort((x, y) => Math.abs(y.rel) - Math.abs(x.rel));
    for (const { c, j, rel } of at) {
      const d = Math.abs(rel), k = 1 - Math.min(1, d) * 0.24, alpha = d <= 1 ? 1 - d * 0.45 : 0.55 * clamp((1.5 - d) / 0.5), w = 82 * k, h = 100 * k, x = 114 + Math.sign(rel) * (Math.min(1, d) * 74 + Math.max(0, d - 1) * 12), y = 72; // past the peek it fades in place
      faded(p, alpha, () => {
        box(p, x - w / 2, y - h / 2, w, h, 8, "#fff", d < 0.5 ? INK : LINE, d < 0.5 ? 1.6 : 1.2);
        box(p, x - w / 2 + 8, y - h / 2 + 8, w - 16, h * 0.42, 5, tint[j % 5] + "44");
        write(p, c, x, y + h * 0.18, 9 * k, INK, "center", true, w - 10);
        write(p, `${String(j + 1).padStart(2, "0")}/${String(n).padStart(2, "0")}`, x, y + h * 0.36, 7 * k, MUTED);
      });
    }
    a.cards.forEach((_, j) => circle(p, 114 + (j - (n - 1) / 2) * 12, 148, 3, j === Math.round(s) % n ? INK : LINE));
  },
  focus(p, a, t) { // a ring hops from tile to tile, settles on the pick; the rest dim
    const u = loopOf(t, 7), n = a.items.length, cols = 3, tw = 64, th = 46, X = 10, Y = 18;
    const pos = (i: number): [number, number] => [X + (i % cols) * (tw + 8), Y + Math.floor(i / cols) * (th + 10)];
    const hops = [(a.pick + 1) % n, (a.pick + 3) % n, (a.pick + 2) % n, a.pick], k = seg(u, 0.08, 0.6) * (hops.length - 1);
    const h = Math.min(hops.length - 2, Math.floor(k)), f = ease(clamp((k - h) * 1.6)), settled = seg(u, 0.62, 0.7) * (1 - seg(u, 0.92, 1));
    a.items.forEach((s, i) => faded(p, i === a.pick ? 1 : 1 - settled * 0.65, () => {
      const [x, y] = pos(i); box(p, x, y, tw, th, 6, i === a.pick && settled > 0 ? ORANGE + "22" : PAPER, LINE);
      write(p, s, x + tw / 2, y + th / 2, 8, INK, "center", false, tw - 8);
    }));
    const [ax, ay] = pos(hops[h]), [bx, by] = pos(hops[h + 1]), rx = mix(ax, bx, f), ry = mix(ay, by, f);
    box(p, rx - 3, ry - 3, tw + 6, th + 6, 8, undefined, ORANGE, 2.6);
    faded(p, settled, () => chip(p, `✓ ${a.items[a.pick]}`, 114, 146, GREEN));
  },
  prompt(p, a, t) { // the question types into the box, it is sent, dots wait, then the reply writes itself
    const u = loopOf(t, 8), fade = 1 - seg(u, 0.93, 1), typed = Math.floor(seg(u, 0.04, 0.34) * a.text.length);
    faded(p, fade, () => {
      box(p, 8, 10, 212, 32, 16, "#fff", INK, 1.4);
      const shown = a.text.slice(0, typed); write(p, shown, 22, 26, 8, INK, "left", false, 160);
      if (typed < a.text.length && Math.floor(t * 2.5) % 2 === 0) { p.ctx.font = `500 ${8 * LABEL}px ${p.mono}`; const cw = Math.min(160, p.ctx.measureText(shown).width); path(p, [[23 + cw, 19], [23 + cw, 33]], INK, 1.4); }
      const pulse = Math.sin(seg(u, 0.36, 0.44) * Math.PI); circle(p, 204, 26, 11 + pulse * 3, typed >= a.text.length ? PURPLE : LINE); write(p, "↑", 204, 26, 9, "#fff", "center", true);
      const lines = a.reply.match(/.{1,22}(\s|$)/g)?.map((x) => x.trim()) ?? [a.reply], show = seg(u, 0.56, 0.86) * a.reply.length;
      if (u > 0.44) { circle(p, 20, 66, 9, ORANGE); write(p, "✦", 20, 66.5, 8, "#fff"); box(p, 36, 54, 184, 26 + 16 * Math.max(1, lines.length - 1), 10, TRACK); }
      if (u > 0.44 && u < 0.56) for (let d = 0; d < 3; d++) circle(p, 52 + d * 12, 67 - Math.max(0, Math.sin(t * 9 - d)) * 3, 3, MUTED);
      let left = show;
      lines.forEach((l, i) => { const k = Math.max(0, Math.min(l.length, Math.floor(left))); left -= l.length + 1; if (k) write(p, l.slice(0, k), 46, 67 + i * 16, 8, INK, "left", false, 168); });
    });
  },
  keys(p, a, t) { // a playhead runs over the tracks; each keyframe diamond flashes as it is passed
    const u = loopOf(t, 6), X = 70, W = 146, head = X + seg(u, 0.05, 0.88) * W, tint = [PURPLE, ORANGE, GREEN];
    for (let i = 0; i <= 6; i++) { const x = X + (i * W) / 6; path(p, [[x, 18], [x, i % 2 ? 22 : 26]], MUTED, 1); if (i % 2 === 0) write(p, `${i / 2}s`, x, 10, 7, MUTED); }
    a.tracks.forEach((s, r) => {
      const y = 46 + r * 32, ks = [0, 0.3 + r * 0.12, 0.62 + r * 0.06, 1].map((k) => X + k * W);
      write(p, s, 8, y, 8, INK, "left", false, 58);
      path(p, [[X, y], [X + W, y]], TRACK, 6); path(p, [[X, y], [Math.max(X, head), y]], tint[r] + "66", 6);
      ks.forEach((x) => {
        const flash = clamp(1 - (head - x) / 14) * (head >= x ? 1 : 0), d = 5 + flash * 3;
        poly(p, [[x, y - d], [x + d, y], [x, y + d], [x - d, y]], head >= x ? tint[r] : "#fff");
        p.ctx.beginPath(); p.ctx.moveTo(x, y - d); p.ctx.lineTo(x + d, y); p.ctx.lineTo(x, y + d); p.ctx.lineTo(x - d, y); p.ctx.closePath(); p.ctx.strokeStyle = tint[r]; p.ctx.lineWidth = 1.4; p.ctx.stroke();
      });
    });
    path(p, [[head, 16], [head, 46 + (a.tracks.length - 1) * 32 + 14]], RED, 1.6); poly(p, [[head - 5, 12], [head + 5, 12], [head, 18]], RED);
    write(p, `▶ ${(seg(u, 0.05, 0.88) * 3).toFixed(1)}s`, 8, 150, 8, INK, "left");
  },
  // ---- the studio family: solid colour, rounded shapes, a little spring, one idea each ----
  orbit(p, a, t) { // parts circle a core on two tilted rings; the core pulses a ripple now and then
    const u = loopOf(t, 9), cx = 114, cy = 84, ripple = loopOf(t, 3);
    for (const [rx, ry] of [[52, 32], [80, 54]]) path(p, Array.from({ length: 49 }, (_, i) => [cx + Math.cos((i / 48) * Math.PI * 2) * rx, cy + Math.sin((i / 48) * Math.PI * 2) * ry] as [number, number]), LINE, 1.4, [3, 5]);
    const grown = pop(seg(t, 0, 0.6)), r0 = 24 * grown;
    p.ctx.globalAlpha *= 1 - ripple; circle(p, cx, cy, r0 + ripple * 26, undefined, S_INDIGO, 2); p.ctx.globalAlpha /= Math.max(0.001, 1 - ripple);
    const sats = a.sats.map((s, i) => { const ang = u * Math.PI * 2 * (i % 2 ? -1 : 1) + (i * Math.PI * 2) / a.sats.length, [rx, ry] = i % 2 ? [52, 32] : [80, 54]; return { s, i, x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry }; });
    const draw = (back: boolean) => sats.filter((q) => (q.y < cy) === back).forEach((q) => chip(p, q.s, Math.min(190, Math.max(38, q.x)), q.y, S_TINTS[(q.i + 1) % S_TINTS.length], "#fff", back ? 0.55 : 1));
    draw(true); circle(p, cx, cy, r0, S_INDIGO); write(p, a.core, cx, cy + 0.5, 8, "#fff", "center", true, 40); draw(false);
  },
  balance(p, a, t) { // a scale wobbles, then tips toward the heavier side, holds, and rights itself
    const u = loopOf(t, 7), goal = (a.lean ? 1 : -1) * 0.2, tilt = goal * pop(seg(u, 0.2, 0.5)) * (1 - ease(seg(u, 0.82, 0.98))) + Math.sin(u * 40) * 0.05 * (1 - seg(u, 0.1, 0.4)) * seg(u, 0, 0.1);
    const px = 114, py = 96, L = 82, ex = Math.cos(tilt) * L, ey = Math.sin(tilt) * L;
    poly(p, [[px, py], [px - 20, 140], [px + 20, 140]], S_NAVY); box(p, px - 34, 138, 68, 10, 5, S_NAVY);
    p.ctx.beginPath(); p.ctx.moveTo(px - ex, py - ey); p.ctx.lineTo(px + ex, py + ey); p.ctx.strokeStyle = S_NAVY; p.ctx.lineWidth = 7; p.ctx.lineCap = "round"; p.ctx.stroke(); p.ctx.lineCap = "butt";
    circle(p, px, py, 7, "#fff", S_NAVY, 3);
    const hang = (x: number, y: number, label: string, fill: string, big: number) => {
      path(p, [[x, y], [x, y - 14]], S_NAVY, 1.6); chip(p, label, Math.min(190, Math.max(38, x)), y - 14 - 12 - big, fill);
      box(p, x - 11 - big, y - 14 - big, 22 + big * 2, 14 + big, 4, fill);
    };
    hang(px - ex, py - ey, a.left, S_INDIGO, a.lean ? 0 : 6); hang(px + ex, py + ey, a.right, S_ROSE, a.lean ? 6 : 0);
  },
  links(p, a, t) { // one word looks at all the others: arcs grow from it, the strongest links thickest, and the weights settle
    const u = loopOf(t, 8), n = a.words.length, x = (i: number) => 6 + ((i + 0.5) * 216) / n, y = 118, fade = 1 - seg(u, 0.9, 1);
    faded(p, fade, () => {
      a.words.forEach((w, i) => { if (i === a.focus) return; const k = pop(seg(u, 0.18 + i * 0.1, 0.42 + i * 0.1)), weight = 0.25 + ((i * 37 + a.words[i].length * 11) % 10) / 13, mid: [number, number] = [(x(i) + x(a.focus)) / 2, y - 18 - Math.abs(i - a.focus) * 24];
        if (k > 0) { const [bx, by] = bez([x(a.focus), y - 9], mid, [x(i), y - 9], Math.min(1, k)); p.ctx.beginPath(); p.ctx.moveTo(x(a.focus), y - 9); for (let q = 1; q <= 16; q++) { const [qx, qy] = bez([x(a.focus), y - 9], mid, [x(i), y - 9], (Math.min(1, k) * q) / 16); p.ctx.lineTo(qx, qy); } p.ctx.strokeStyle = S_TINTS[(i + 1) % 4]; const ga = p.ctx.globalAlpha; p.ctx.globalAlpha = ga * (0.35 + weight * 0.65); p.ctx.lineWidth = 1 + weight * 4; p.ctx.lineCap = "round"; p.ctx.stroke(); p.ctx.lineCap = "butt"; p.ctx.globalAlpha = ga; circle(p, bx, by, 2.4, S_TINTS[(i + 1) % 4]); }
        if (k > 0.9) write(p, `${Math.round(weight * 100)}%`, mid[0], mid[1] + 6, 7, S_NAVY); });
      a.words.forEach((w, i) => { const lit = i === a.focus, k = pop(seg(u, i * 0.04, 0.12 + i * 0.04)); chip(p, w, x(i), y, lit ? S_INDIGO : "#e6ebf7", lit ? "#fff" : S_NAVY, clamp(k)); });
    });
  },
  slider(p, a, t) { // a question with two readings: the dial slides to the likelier one and the percentage counts up
    const u = loopOf(t, 7), k = pop(seg(u, 0.2, 0.6)), v = 0.5 + ((a.value / 100 - 0.5) * k), x0 = 28, x1 = 200, kx = x0 + (x1 - x0) * v, y = 104, fade = 1 - seg(u, 0.9, 1);
    faded(p, fade, () => {
      box(p, 14, 60, 200, 70, 10, "#fff", "#dfe4f0"); write(p, a.left, 28, 76, 8, S_AMBER, "left", true, 80); write(p, a.right, 200, 76, 8, S_ROSE, "right", true, 80);
      box(p, x0, y - 3, x1 - x0, 6, 3, "#e9edf6"); box(p, x0, y - 3, Math.max(1, kx - x0), 6, 3, S_AMBER); box(p, kx, y - 3, Math.max(1, x1 - kx), 6, 3, `${S_ROSE}`);
      circle(p, kx, y, 9, "#fff", S_INDIGO, 3);
      const shown = Math.round(100 * (1 - v)), other = 100 - shown; write(p, `${shown}% · ${other}%`, 114, 118, 8, S_NAVY, "center", true);
    });
  },
  attend(p, a, t) { // the sentence on top; the focus word drops below as the query, curves rise from it to the words it weighs, then the weights fill as bars
    const u = loopOf(t, 9), fade = 1 - seg(u, 0.92, 1), w = (s: string) => s.length * 7 * LABEL * 0.6 + 10, n = a.to.length;
    const rows: number[][] = [[]];
    a.words.forEach((s, i) => { const r = rows[rows.length - 1], used = r.reduce((m, j) => m + w(a.words[j]) + 5, 0); if (r.length && used + w(s) > 218) rows.push([i]); else r.push(i); });
    const height = (rows.length - 1) * 21 + 16 + 22 + 16 + 14 + n * 15, y0 = Math.max(10, (164 - height) / 2) + 8; // centred in the box
    const spots: [number, number][] = [];
    rows.forEach((r, k) => { let x = 114 - (r.reduce((m, i) => m + w(a.words[i]), 0) + (r.length - 1) * 5) / 2; for (const i of r) { spots[i] = [x + w(a.words[i]) / 2, y0 + k * 21]; x += w(a.words[i]) + 5; } });
    const qy = y0 + (rows.length - 1) * 21 + 38, by = qy + 26, top = a.to[0].at, tint = (i: number) => (i === top ? S_TEAL : S_TINTS[(a.to.findIndex((x) => x.at === i) + 2) % 4]);
    const focusWord = a.words[a.focus], qw = w(focusWord);
    faded(p, fade, () => {
      a.to.forEach(({ at, pct }, k) => { // drawn first: the chips sit on top of the curves
        const g = seg(u, 0.24 + k * 0.07, 0.46 + k * 0.07); if (g <= 0) return;
        const [tx, ty] = spots[at], from: [number, number] = [114, qy - 8], to: [number, number] = [tx, ty + 8], c: [number, number] = [tx, qy - 8];
        p.ctx.beginPath(); p.ctx.moveTo(...from); for (let q = 1; q <= 18; q++) p.ctx.lineTo(...bez(from, c, to, (g * q) / 18));
        const ga = p.ctx.globalAlpha; p.ctx.globalAlpha = ga * (0.4 + (pct / 100) * 0.6); p.ctx.strokeStyle = tint(at); p.ctx.lineWidth = 1 + (pct / 100) * 3.5; p.ctx.lineCap = "round"; p.ctx.stroke(); p.ctx.lineCap = "butt"; p.ctx.globalAlpha = ga;
        if (g < 1) circle(p, ...bez(from, c, to, g), 2.4, tint(at));
      });
      a.words.forEach((s, i) => { // the sentence pops in word by word; the top match fills teal once its bar is full
        const k = pop(seg(u, i * 0.012, 0.08 + i * 0.012)); if (k <= 0) return;
        const [cx, cy] = spots[i], lit = i === a.focus, won = i === top && u > 0.72, weighed = a.to.some((x) => x.at === i) && u > 0.3, ww = w(s), ga = p.ctx.globalAlpha;
        p.ctx.globalAlpha = ga * clamp(k); box(p, cx - ww / 2, cy - 8, ww, 16, 4, lit ? "#dfe5fd" : won ? S_TEAL : "#eef1f8", lit ? S_INDIGO : weighed && !won ? tint(i) : undefined, 1.4);
        write(p, s, cx, cy + 0.5, 7, won ? "#fff" : S_NAVY); p.ctx.globalAlpha = ga;
      });
      const q = pop(seg(u, 0.12, 0.22)); // the focus word drops down as the query
      if (q > 0) faded(p, clamp(q), () => { box(p, 114 - qw / 2, qy - 8, qw, 16, 4, S_INDIGO); write(p, focusWord, 114, qy + 0.5, 7, "#fff"); });
      a.to.forEach(({ at, pct }, k) => { // the weights, top match first: a bar fills to each one
        const g = seg(u, 0.5 + k * 0.06, 0.72 + k * 0.06), yy = by + k * 15; if (g <= 0) return;
        faded(p, clamp(g * 3), () => {
          write(p, a.words[at], 52, yy, 7, S_NAVY, "right", true, 46); box(p, 58, yy - 4, 132, 8, 4, "#e9edf6"); box(p, 58, yy - 4, Math.max(1, 132 * (pct / 100) * g), 8, 4, tint(at));
          write(p, `${Math.round(pct * g)}%`, 222, yy, 7, S_NAVY, "right", true);
        });
      });
    });
  },
  belt(p, a, t) { // items ride a conveyor; each station changes their colour and shape
    const n = a.stages.length, sx = (i: number) => (228 * (i + 1)) / (n + 1), y = 112, off = (t * 34) % 14;
    box(p, 4, y, 220, 18, 9, S_NAVY);
    for (let x = 4 - 14 + off; x < 224; x += 14) if (x > 8 && x < 214) path(p, [[x, y + 9], [x + 6, y + 9]], "#5b67a8", 2);
    for (let k = 0; k < 5; k++) {
      const x = ((t * 34 + k * 52) % 262) - 16, stage = a.stages.reduce((m, _s, i) => (x > sx(i) ? i + 1 : m), 0), col = S_TINTS[stage % S_TINTS.length];
      const bob = Math.sin(t * 6 + k) * 1.2, edge = seg(x, 14, 34) * (1 - seg(x, 192, 212));
      if (edge <= 0) continue;
      p.ctx.globalAlpha *= edge;
      if (stage === 0) box(p, x - 9, y - 18 + bob, 18, 18, 3, col); else if (stage === 1) circle(p, x, y - 9 + bob, 9, col); else poly(p, [[x, y - 20 + bob], [x + 10, y - 2 + bob], [x - 10, y - 2 + bob]], col);
      p.ctx.globalAlpha /= edge;
    }
    a.stages.forEach((s, i) => {
      const x = sx(i); box(p, x - 20, 46, 40, 56, 7, "#fff", S_NAVY, 2.4); box(p, x - 20, 46, 40, 12, 6, S_TINTS[(i + 1) % S_TINTS.length]);
      write(p, s, x, 80, 8, S_NAVY, "center", true, 38);
    });
    write(p, "▶", 14, 140, 8, S_NAVY, "left");
  },
  bloom(p, a, t) { // a seed pops open and sends out one branch per part, each ending in its own label
    const u = loopOf(t, 8), n = a.tips.length, cx = 114, cy = 84, fade = 1 - seg(u, 0.9, 1);
    faded(p, fade, () => {
      a.tips.forEach((s, i) => {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n, tx = cx + Math.cos(ang) * 76, ty = cy + Math.sin(ang) * 54, k = pop(seg(u, 0.12 + i * 0.1, 0.34 + i * 0.1));
        const mx = cx + Math.cos(ang + 0.5) * 38, my = cy + Math.sin(ang + 0.5) * 28, col = S_TINTS[(i + 1) % S_TINTS.length];
        const [bx, by] = bez([cx, cy], [mx, my], [tx, ty], Math.min(1, k)); p.ctx.beginPath(); p.ctx.moveTo(cx, cy);
        for (let q = 1; q <= 12; q++) { const [qx, qy] = bez([cx, cy], [mx, my], [tx, ty], (Math.min(1, k) * q) / 12); p.ctx.lineTo(qx, qy); }
        p.ctx.strokeStyle = col; p.ctx.lineWidth = 3; p.ctx.lineCap = "round"; p.ctx.stroke(); p.ctx.lineCap = "butt";
        circle(p, bx, by, 4 * Math.min(1, k) + 1, col);
        faded(p, seg(k, 0.7, 1), () => chip(p, s, Math.min(192, Math.max(36, tx)), ty, col));
      });
      circle(p, cx, cy, Math.max(0, 20 * pop(seg(u, 0, 0.14)) + Math.sin(t * 3) * 1.2), S_TEAL); write(p, a.core, cx, cy + 0.5, 8, "#fff", "center", true, 38);
    });
  },
  gauge(p, a, t) { // the needle swings out past the value, settles on it, and the number counts up to match
    const u = loopOf(t, 6), cx = 114, cy = 108, R = 76, k = pop(seg(u, 0.1, 0.5)) * (1 - ease(seg(u, 0.88, 1))), shown = Math.round(a.value * clamp(k)), ang = Math.PI + (Math.PI * a.value * k) / 100;
    [[0, 0.4, S_ROSE], [0.4, 0.7, S_AMBER], [0.7, 1, S_TEAL]].forEach(([from, to, col]) => { p.ctx.beginPath(); p.ctx.arc(cx, cy, R, Math.PI + Math.PI * (from as number), Math.PI + Math.PI * (to as number)); p.ctx.strokeStyle = col as string; p.ctx.lineWidth = 14; p.ctx.stroke(); });
    for (let i = 0; i <= 10; i++) { const g = Math.PI + (Math.PI * i) / 10; path(p, [[cx + Math.cos(g) * (R + 12), cy + Math.sin(g) * (R + 12)], [cx + Math.cos(g) * (R + (i % 5 ? 16 : 20)), cy + Math.sin(g) * (R + (i % 5 ? 16 : 20))]], MUTED, 1.2); }
    p.ctx.beginPath(); p.ctx.moveTo(cx, cy); p.ctx.lineTo(cx + Math.cos(ang) * (R - 10), cy + Math.sin(ang) * (R - 10)); p.ctx.strokeStyle = S_NAVY; p.ctx.lineWidth = 4; p.ctx.lineCap = "round"; p.ctx.stroke(); p.ctx.lineCap = "butt";
    circle(p, cx, cy, 8, S_NAVY); circle(p, cx, cy, 3, "#fff");
    write(p, `${shown}${a.unit}`, cx, 136, 12, S_NAVY, "center", true, 90); write(p, a.label, cx, 154, 8, MUTED, "center", true, 150);
  },
  layers(p, a, t) { // a stack pulls apart; each layer lights up in turn with its name, then the stack closes again
    const u = loopOf(t, 8), n = a.layers.length, open = ease(seg(u, 0.1, 0.32)) * (1 - ease(seg(u, 0.84, 0.98))), gap = mix(11, 34, open), lit = u > 0.3 && u < 0.84 ? Math.min(n - 1, Math.floor(((u - 0.3) / 0.54) * n)) : -1, base = 128;
    for (let i = 0; i < n; i++) {
      const y = base - i * gap - (i === lit ? 6 : 0), x0 = 14, col = S_TINTS[i % S_TINTS.length], on = i === lit;
      poly(p, [[x0, y + 8], [x0 + 110, y + 8], [x0 + 130, y - 14 + 8], [x0 + 20, y - 14 + 8]], on ? col : col + "cc");
      poly(p, [[x0, y + 8], [x0 + 110, y + 8], [x0 + 110, y + 18], [x0, y + 18]], S_NAVY + "55");
      poly(p, [[x0 + 110, y + 8], [x0 + 130, y - 6], [x0 + 130, y + 4], [x0 + 110, y + 18]], S_NAVY + "88");
      if (open > 0.15) faded(p, open, () => { path(p, [[x0 + 134, y + 2], [x0 + 148, y + 2]], on ? col : LINE, 1.6); write(p, a.layers[i], x0 + 152, y + 2, 8, on ? S_NAVY : MUTED, "left", true, 62); });
    }
  },
};

export const ANIM_KINDS = Object.keys(RECIPES) as Exclude<AnimKind, "stage">[];

// draw recipe `a` inside x, y, w, h at time t (seconds since it appeared); alpha: how far the card has faded in
export function drawAnim(ctx: Surface, a: Anim, r: { x: number; y: number; w: number; h: number }, t: number, fonts: Record<Font, string>, alpha = 1) {
  if (a.kind === "stage") return;
  const s = Math.min(r.w / DW, r.h / DH);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(r.x + (r.w - DW * s) / 2, r.y + (r.h - DH * s) / 2); ctx.scale(s, s);
  (RECIPES[a.kind] as (p: Pen, a: Anim, t: number) => void)({ ctx, mono: fonts.code, sans: fonts.sans }, a, Math.max(0, t));
  ctx.restore();
}
