// V3.01 LI-2: the AI state and the Flow backdrop's mood, shared by web (canvas 2D) and mobile (Skia). Platform-free.
// The state is a pure function of session state that already exists (spec 01 §4.2): no timer changes it. The only
// clock input is how long the current busy period (or rest) has lasted, which decides the 650 ms receiving settle and
// the short success knot before idle; neither claims progress.
// The Flow model is the UI-23 §4 backdrop (r25, mono): a black body (white fog in dark) on the right, a lime glow in the
// bottom-left corner that never touches it, two grey washes and a faint light fold, sized by min(w, 0.6 h). It returns
// draw operations; each platform paints them (blob outlines, erase rings and text keep-outs) and applies the CSS / Skia blur.
import { STORY_LABEL, type Msg } from "./session";

export type AiState = "idle" | "receiving" | "waiting" | "streaming" | "generating" | "success" | "interrupted" | "failed";
/** What the adapter reads: the session's own fields (Session and CanvasSession have both). */
export type AiSnapshot = { busy: boolean; messages: readonly Msg[] };

/** receiving settles into waiting after this long with no response line (a visual settle, not a progress claim) */
export const RECEIVING_MS = 650;
/** success knots once, then returns to idle */
export const SUCCESS_MS = 700;
const STOPPED = "Stopped.";

/** The request now in flight or last finished: its user message, the tutor reply and any note after it. */
function lastTurn(messages: readonly Msg[]) {
  const at = messages.findLastIndex((m) => m.role === "tutor");
  if (at < 0) return undefined;
  const user = messages.slice(0, at).findLast((m) => m.role === "user");
  const notes = messages.slice(at + 1).filter((m) => m.role === "note");
  return { user, reply: messages[at], note: notes.find((m) => m.error) };
}
const isStory = (user?: Msg) => !!user?.text.startsWith(STORY_LABEL);

/**
 * The AI state of a session (spec 01 §4.2). elapsedMs: time since the busy flag last changed (since the request
 * started while busy; since it ended while not busy). Omitted: the state as if long settled.
 */
export function aiState(s: AiSnapshot, elapsedMs = Infinity): AiState {
  const turn = lastTurn(s.messages);
  if (s.busy) {
    if (!turn) return elapsedMs < RECEIVING_MS ? "receiving" : "waiting";
    const { user, reply } = turn;
    if (isStory(user)) { if (reply.lesson || reply.text) return "generating"; }
    else if (reply.parts?.length) return "streaming";
    return elapsedMs < RECEIVING_MS ? "receiving" : "waiting";
  }
  if (!turn) return "idle";
  const { reply, note } = turn;
  if (reply.file) return elapsedMs < SUCCESS_MS ? "success" : "idle"; // an export finished (exports are not answers)
  const stopped = (reply.error && reply.text === STOPPED) || note?.text === STOPPED;
  if (stopped) return "interrupted";
  if (reply.error || note) return "failed";
  const done = reply.ready || !!reply.parts?.length || !!reply.text;
  if (!done) return "idle";
  return elapsedMs < SUCCESS_MS ? "success" : "idle";
}

/** Scenes a story being generated has shown so far: its first page plus one per page heading (spec 01 §4.2 generating). */
export function scenesReady(s: AiSnapshot): number {
  const turn = lastTurn(s.messages);
  if (!turn || !isStory(turn.user) || !(turn.reply.lesson || turn.reply.text)) return 0;
  return 1 + (turn.reply.text.match(/^## /gm)?.length ?? 0);
}

/** The one short, true status text for a state (spec 01 §4.3): announced once per change, never per part. */
export function aiStatus(state: AiState, s?: AiSnapshot): string {
  switch (state) {
    case "receiving": case "waiting": return "Thinking";
    case "streaming": return "Answering";
    case "generating": { const n = s ? scenesReady(s) : 0; return n ? `${n} scene${n === 1 ? "" : "s"} ready` : "Weaving"; }
    case "success": return "Done";
    case "interrupted": return "Stopped";
    case "failed": return "Not finished";
    default: return "";
  }
}

// ---------------------------------------------------------------- Flow: the backdrop's mood and shapes (UI-23 §4)

/** Backdrop energy per state (UI-23 §4.5). interrupted is slack and neutral: no error grey. */
export const MOOD_ENERGY: Record<AiState, number> = { idle: 0.15, receiving: 0.7, waiting: 0.9, streaming: 1, generating: 1, success: 0.3, interrupted: 0.15, failed: 0.25 };
/** Where the body parks on each screen (fractions of the canvas): in that screen's empty space (UI-23 §4.5). */
export const FLOW_PARK = { signin: [0.96, 0.2], home: [1.06, 0.7], other: [1.06, 0.62] } as const;
export type FlowScreen = keyof typeof FLOW_PARK;
/** UI-23 §4.5-4.6 timings, seconds */
export const FLOW_TIME = { sweep: 2.4, mood: 1.2, rest: 10 } as const;

/** The backdrop's colours (from @nx-learning/design-tokens tokens.flow; this module keeps no colour of its own). */
export type FlowPalette = { washA: string; body: string; washB: string; fold: string; glow: string; bodyAlpha: number; foldAlpha: number; glowAlpha: number };
/** A rectangle in canvas pixels: text, a field or a black pill that the shapes must part around (UI-23 §4.4). */
export type Zone = [x: number, y: number, w: number, h: number];
export type FlowOp =
  | { kind: "blob"; points: [number, number][]; color: string; alpha: number }
  | { kind: "erase"; points: [number, number][]; feather: number }
  | { kind: "keepout"; zones: Zone[]; margin: number; feather: number };

/** A soft blob outline: three sine harmonics ripple the edge (the r10 liquid). */
export function blobPoints(cx: number, cy: number, R: number, seed: number, t: number, n = 48): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const q = (i / n) * Math.PI * 2;
    const r = R * (1 + 0.16 * Math.sin(2 * q + t * 0.8 + seed) + 0.09 * Math.sin(3 * q - t * 1.1 + seed * 2) + 0.05 * Math.sin(5 * q + t * 1.7 + seed));
    out.push([cx + Math.cos(q) * r * 1.25, cy + Math.sin(q) * r * 0.85]);
  }
  return out;
}
const greyOf = (hex: string, k: number) => {
  if (!k) return hex;
  const n = parseInt(hex.slice(1, 7), 16), R = n >> 16, G = (n >> 8) & 255, B = n & 255, m = (R + G + B) / 3;
  const c = (v: number) => Math.round(v + (m - v) * k).toString(16).padStart(2, "0");
  return `#${c(R)}${c(G)}${c(B)}`;
};

export type FlowStep = { still: boolean; calm: boolean };

/** The drift clock's speed (shader time per second) at mood energy e. Idle must read as moving within a second or two
 * (developer, 2026-12-21: the old idle rate, 0.13/s, looked static); streaming runs about half again as fast. */
export const flowRate = (e: number) => 0.9 * (0.6 + 0.4 * e);

/**
 * The backdrop's state over time. step() advances it and says whether a new frame is needed; shapes() returns the
 * frame. still (reduced motion, Minimal, low power): the mood jumps and nothing moves. calm: ambient drift stops, a
 * mood change still eases (spec 02 §5). After 10 s of idle rest it stops asking for frames until something wakes it.
 */
export class FlowModel {
  e = MOOD_ENERGY.idle; eGoal = MOOD_ENERGY.idle; grey = 0; greyGoal = 0;
  sweep = 1; t = 0; sp = 0; rest = 0; ax?: number; ay?: number;
  private park: FlowScreen = "other"; private drawnAtRest = false; private dirty = true;

  mood(state: AiState) {
    const e = MOOD_ENERGY[state], g = state === "failed" ? 1 : 0;
    if (e !== this.eGoal || g !== this.greyGoal) { this.eGoal = e; this.greyGoal = g; this.wake(); }
  }
  /** a screen change: one 2.4 s sweep (one already under way is not restarted, so the liquid never jumps) */
  screen(park: FlowScreen) { if (park !== this.park) { this.park = park; this.wake(); } if (this.sweep >= 1) this.sweep = 0; }
  wake() { this.rest = 0; this.drawnAtRest = false; this.dirty = true; }
  get resting() { return this.rest > FLOW_TIME.rest; }

  /** Advance by dt seconds. true: draw a new frame. */
  step(dt: number, { still, calm }: FlowStep): boolean {
    const k = still ? 1 : 1 - Math.exp(-dt / FLOW_TIME.mood);
    const before = [this.e, this.grey, this.ax, this.ay];
    this.e += (this.eGoal - this.e) * k; this.grey += (this.greyGoal - this.grey) * k;
    const [tx, ty] = FLOW_PARK[this.park];
    this.ax = this.ax === undefined || still ? tx : this.ax + (tx - this.ax) * k;
    this.ay = this.ay === undefined || still ? ty : this.ay + (ty - this.ay) * k;
    if (still || calm) this.sweep = 1;
    else if (!this.resting) {
      this.t += dt * flowRate(this.e);
      const s0 = this.sweep; this.sweep = Math.min(1, this.sweep + dt / FLOW_TIME.sweep); this.sp += (this.sweep - s0) * Math.PI * 0.8;
    }
    const settled = Math.abs(this.e - this.eGoal) < 0.01 && Math.abs(this.grey - this.greyGoal) < 0.01 && Math.abs((this.ax ?? 0) - tx) < 0.002 && Math.abs((this.ay ?? 0) - ty) < 0.002;
    this.rest = this.eGoal <= MOOD_ENERGY.idle && this.sweep >= 1 && settled ? this.rest + dt : 0;
    const moved = before[0] !== this.e || before[1] !== this.grey || before[2] !== this.ax || before[3] !== this.ay;
    if (still || calm) { const need = this.dirty || (moved && !settled) || (moved && settled && !this.drawnAtRest); this.dirty = false; this.drawnAtRest = settled; return need; }
    if (this.resting) { const need = !this.drawnAtRest; this.drawnAtRest = true; return need; }
    this.dirty = false; this.drawnAtRest = false;
    return true;
  }

  /** The frame for a w×h canvas (already at the renderer's own scale). zones: text keep-outs, in the same pixels. */
  shapes(w: number, h: number, p: FlowPalette, zones: Zone[] = [], scale = 1): FlowOp[] {
    const sw = Math.sin(Math.PI * this.sweep), e = Math.min(1, this.e + sw * 0.35), t = this.t, th = t * 0.7 + this.sp, g = this.grey;
    const S = Math.min(w, h * 0.6), A = 0.62 * (0.55 + 0.45 * e), R0 = S * (0.34 + 0.14 * e);
    const spot = (k: number, rx: number, ry: number): [number, number] => { const a = th + k * 2.1; return [rx + (w * 0.5 + Math.cos(a) * w * 0.5 - rx) * e, ry + (h * 0.48 + Math.sin(a) * h * 0.42 - ry) * e]; };
    const blob = (c: [number, number], R: number, seed: number, color: string, alpha: number): FlowOp => ({ kind: "blob", points: blobPoints(c[0], c[1], R, seed, t), color: greyOf(color, g), alpha });
    const ops: FlowOp[] = [
      blob(spot(0, w * 0.92, h * 0.06), R0, 1, p.washA, A * 0.7),
      blob(spot(2, w * 0.1, h * 0.98), R0 * 0.7, 5, p.washB, A * 0.7),
    ];
    const bx = w * ((this.ax ?? FLOW_PARK.other[0]) - 0.14 * e) + Math.sin(th * 0.9) * w * 0.04;
    const by = h * ((this.ay ?? FLOW_PARK.other[1]) + 0.2 * e * Math.sin(th * 0.7)) + (1 - this.sweep) * h * 0.06;
    const Rb = R0 * (1.3 + 0.25 * e), Rg = R0 * (0.8 + 0.2 * e) * 1.15, gx = w * (0.02 + 0.06 * Math.sin(th * 0.6)), gy = h * (0.98 - 0.1 * e);
    ops.push(blob([bx, by], Rb, 3, p.body, p.bodyAlpha));
    // no blending: a ring wider than the CSS blur is erased around the lime before it is drawn (UI-23 §4.2)
    ops.push({ kind: "erase", points: blobPoints(gx, gy, Rg + S * 0.09, 9, t), feather: 3 * scale });
    ops.push(blob([gx, gy], Rg, 9, p.glow, p.glowAlpha));
    const [lx, ly] = spot(1.2, w * 0.86, h * 0.42), rot = -0.9 + Math.sin(t * 0.5) * 0.2, cos = Math.cos(rot), sin = Math.sin(rot);
    ops.push({ kind: "blob", points: blobPoints(0, 0, R0 * 0.3, 7, t).map(([x, y]) => [lx + x * cos - y * sin, ly + x * sin + y * cos]), color: p.fold, alpha: p.foldAlpha });
    // text keep-out (r26: 56 px, wider than the 30 px CSS blur, so no smoke bleeds back under text)
    if (zones.length) ops.push({ kind: "keepout", zones, margin: 14 * scale, feather: 7 * scale });
    return ops;
  }
}


// ---------------------------------------------------------------- Flow as a GPU shader (developer decision 2026-12-20)

/**
 * The Flow backdrop as one fragment shader, shared by WebGL (web) and Skia RuntimeEffect / SkSL (iOS). Only the
 * vec/float subset both languages accept is used; each renderer wraps flow() in its own main(). p: the pixel, origin
 * top-left, in the same units as uRes and uZones. The result is premultiplied (both renderers expect that).
 * Smooth fbm smoke: a black body (white fog in dark) parked by uPark, a lime glow bottom-left that the body fades out
 * before (no blending, UI-23 §4.2), two grey washes, all parted around the text keep-outs (UI-23 §4.4).
 */
export const FLOW_ZONES = 16; // keep-out rectangles the shader takes; more are merged (mergeZones)
export const FLOW_SHADER = `
uniform vec2 uRes;
uniform float uTime;
uniform float uEnergy;
uniform vec2 uPark;
uniform float uGrey;
uniform vec3 uWashA;
uniform vec3 uWashB;
uniform vec3 uBody;
uniform vec3 uGlow;
uniform vec3 uAlpha;
uniform float uZoneN;
uniform float uMargin;
uniform vec4 uZones[${FLOW_ZONES}];

float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } // cell coordinates stay small, so sin keeps its precision
float fnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fhash(i), fhash(i + vec2(1.0, 0.0)), u.x), mix(fhash(i + vec2(0.0, 1.0)), fhash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float ffbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * fnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
vec4 fover(vec4 dst, vec3 c, float a) { return vec4(dst.rgb * (1.0 - a) + c * a, dst.a * (1.0 - a) + a); }

vec4 flow(vec2 p) {
  float S = min(uRes.x, uRes.y * 0.6);
  vec2 q = p / S; vec2 box = uRes / S; float t = uTime;
  vec2 w = vec2(ffbm(q * 1.3 + vec2(0.0, t * 0.6)), ffbm(q * 1.3 + vec2(5.2, -t * 0.5)));
  vec2 r = q + 0.55 * (w - 0.5);
  float smoke = ffbm(r * 2.2 + vec2(t * 0.35, -t * 0.25));
  vec2 bc = uPark * box - vec2(0.2, 0.0) + vec2(0.06 * sin(t * 0.9), 0.08 * cos(t * 0.7));
  float db = length((r - bc) * vec2(0.85, 1.1)) / (0.7 + 0.15 * uEnergy);
  float body = smoothstep(1.0, 0.2, db + (smoke - 0.5) * 0.9) * (0.7 + 0.45 * smoke);
  vec2 gc = vec2(0.02, 0.98) * box + vec2(0.04 * sin(t * 0.6), 0.03 * cos(t * 0.5));
  float dg = length(r - gc) / 0.42;
  float glow = smoothstep(1.0, 0.15, dg + (smoke - 0.5) * 0.6);
  body *= smoothstep(1.05, 1.7, length(q - gc) / 0.42);
  float washA = smoothstep(1.0, 0.0, length(r - vec2(0.92, 0.06) * box) / 0.95);
  float washB = smoothstep(1.0, 0.0, length(r - vec2(0.1, 0.98) * box) / 0.75);
  float k = 1.0;
  for (int i = 0; i < ${FLOW_ZONES}; i++) {
    if (float(i) < uZoneN) {
      vec4 z = uZones[i]; vec2 d = abs(p - z.xy - z.zw * 0.5) - z.zw * 0.5;
      k = min(k, smoothstep(0.0, uMargin, length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0)));
    }
  }
  vec3 lime = mix(uGlow, vec3(dot(uGlow, vec3(0.299, 0.587, 0.114))), uGrey);
  vec4 o = vec4(0.0);
  o = fover(o, uWashA, washA * uAlpha.z * k);
  o = fover(o, uWashB, washB * uAlpha.z * k);
  o = fover(o, uBody, clamp(body, 0.0, 1.0) * uAlpha.x * k);
  o = fover(o, lime, glow * uAlpha.y * k);
  return o;
}
`;

/** Shader colour inputs from a palette: rgb 0–1, and [body, glow, wash] alphas. */
export function flowColors(p: FlowPalette) {
  const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1, 7), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  return { uWashA: rgb(p.washA), uWashB: rgb(p.washB), uBody: rgb(p.body), uGlow: rgb(p.glow), uAlpha: [p.bodyAlpha, p.glowAlpha, 0.45] as [number, number, number] };
}

/**
 * Text keep-outs for the shader: rectangles closer than gap are joined, then the pair whose union grows least is joined
 * until at most max remain. A joined box only ever covers more, so text is never left uncovered.
 */
export function mergeZones(zones: readonly Zone[], gap: number, max = FLOW_ZONES): Zone[] {
  const out = zones.map((z) => [...z] as Zone);
  const join = (a: Zone, b: Zone): Zone => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };
  const near = (a: Zone, b: Zone) => a[0] - gap < b[0] + b[2] && b[0] - gap < a[0] + a[2] && a[1] - gap < b[1] + b[3] && b[1] - gap < a[1] + a[3];
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) for (let j = i + 1; j < out.length; j++) if (near(out[i], out[j])) { out[i] = join(out[i], out[j]); out.splice(j, 1); merged = true; break; }
  }
  // ponytail: O(n³) pair search, fine for the tens of boxes a screen has after the join above
  while (out.length > max) {
    let bi = 0, bj = 1, best = Infinity;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { const u = join(out[i], out[j]), grow = u[2] * u[3] - out[i][2] * out[i][3] - out[j][2] * out[j][3]; if (grow < best) { best = grow; bi = i; bj = j; } }
    out[bi] = join(out[bi], out[bj]); out.splice(bj, 1);
  }
  return out;
}
