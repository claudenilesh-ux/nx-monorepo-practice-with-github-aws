"use client";
// V3.01 Living Interface on the web: the Flow backdrop (UI-23 §4, LI-2), the AI state hook and the subject covers (LI-5).
// The Flow backdrop shows only on sign-in and Home (developer decision 2026-12-20): a WebGL smoke shader (canvas-core
// FLOW_SHADER) drifting slowly and continuously; every other screen keeps the static Clear Glass ground.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FLOW_PARK, FLOW_SHADER, FLOW_ZONES, FlowModel, SUBJECTS, flowColors, mergeZones, aiState, aiStatus, coverSeed, seeded, subjectOf, RECEIVING_MS, SUCCESS_MS, type AiSnapshot, type AiState, type FlowOp, type FlowPalette, type FlowScreen, type Subject, type Zone } from "@nx-learning/canvas-core";
import { tokens } from "@nx-learning/design-tokens";

// ---------------------------------------------------------------- the one backdrop's inputs (any screen may set them)

type Mood = { state: AiState; screen: FlowScreen };
let mood: Mood = { state: "idle", screen: "other" };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
/** The backdrop follows the AI state of whatever screen is showing one, and parks the body per screen. */
export const flowBus = {
  mood(state: AiState) { if (state !== mood.state) { mood = { ...mood, state }; emit(); } },
  screen(screen: FlowScreen) { if (screen !== mood.screen) { mood = { ...mood, screen }; emit(); } },
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
  get: () => mood,
};
const useMood = () => useSyncExternalStore(flowBus.subscribe, flowBus.get, flowBus.get);

/** Parks the backdrop's body for the screen this component shows (sign-in upper right, Home lower right, others right). */
export function useFlowScreen(screen: FlowScreen) { useEffect(() => { flowBus.screen(screen); return () => flowBus.screen("other"); }, [screen]); }

/**
 * The AI state of a session (spec 01 §4.2), with the time the busy flag last changed so receiving settles into
 * waiting and success returns to idle. publish: also drive the backdrop's mood (one owner at a time).
 */
export function useAiState(session: AiSnapshot & { getVersion?: () => number }, publish = true): { state: AiState; status: string } {
  const since = useRef({ busy: session.busy, at: Date.now() });
  if (since.current.busy !== session.busy) since.current = { busy: session.busy, at: Date.now() };
  const [, tick] = useState(0);
  const elapsed = Date.now() - since.current.at;
  const state = aiState(session, elapsed);
  // the only timers: re-read the state when the 650 ms settle or the success knot ends (they change no state by themselves)
  useEffect(() => {
    const wait = state === "receiving" ? RECEIVING_MS - elapsed : state === "success" ? SUCCESS_MS - elapsed : -1;
    if (wait < 0) return;
    const id = setTimeout(() => tick((n) => n + 1), wait + 5);
    return () => clearTimeout(id);
  }, [state, elapsed]);
  useEffect(() => { if (publish) flowBus.mood(state); }, [state, publish]);
  useEffect(() => () => { if (publish) flowBus.mood("idle"); }, [publish]);
  return { state, status: aiStatus(state, session) };
}

// ---------------------------------------------------------------- painting

type Ctx = Pick<CanvasRenderingContext2D, "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "roundRect" | "clearRect"> & { globalAlpha: number; fillStyle: string | CanvasGradient | CanvasPattern; globalCompositeOperation: GlobalCompositeOperation; filter: string };

/** Paints FlowModel operations on a 2D context (exported for the unit test with a recording context). */
export function paintFlow(c: Ctx, ops: FlowOp[], w: number, h: number) {
  c.clearRect(0, 0, w, h);
  const path = (pts: [number, number][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
  for (const op of ops) {
    if (op.kind === "blob") { path(op.points); c.globalAlpha = op.alpha; c.fillStyle = op.color; c.fill(); continue; }
    c.globalCompositeOperation = "destination-out"; c.globalAlpha = 1; c.fillStyle = "#000";
    if (op.kind === "erase") { c.filter = `blur(${op.feather}px)`; path(op.points); c.fill(); }
    else { c.filter = `blur(${op.feather}px)`; for (const [x, y, zw, zh] of op.zones) { c.beginPath(); c.roundRect(x - op.margin, y - op.margin * 0.8, zw + op.margin * 2, zh + op.margin * 1.6, 12); c.fill(); } }
    c.filter = "none"; c.globalCompositeOperation = "source-over";
  }
  c.globalAlpha = 1;
}

/** Text, fields and black pills on the backdrop, in quarter-resolution canvas pixels (UI-23 §4.4). */
function textZones(root: Element, box: DOMRect, q: number): Zone[] {
  const out: Zone[] = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  const add = (r: DOMRect) => { if (r.width && r.height && r.bottom > box.top && r.top < box.bottom) out.push([(r.left - box.left) / q, (r.top - box.top) / q, r.width / q, r.height / q]); };
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent?.trim() || el.closest("[data-flow-exempt], canvas, svg") || !el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) add(r);
  }
  for (const el of root.querySelectorAll("input, textarea, [data-flow-ink]")) if (!el.closest("[data-flow-exempt]")) add(el.getBoundingClientRect());
  return out;
}

const reducedQuery = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** V3.01 02 §5: false under the system's Reduce Motion or the person's Motion "Minimal" (the V2 root's data-motion). */
export const motionAllowed = () => !reducedQuery() && !document.querySelector('[data-motion="minimal"]');

const RES = 0.5; // shader pixels per CSS pixel: the smoke is soft, the browser's upscale keeps it smooth
const MARGIN = 56; // CSS px: the text keep-out (UI-23 §4.4)
const CALM = 0.35; // Calm: the drift runs at this share of its speed

/** One WebGL program for FLOW_SHADER, or undefined where WebGL (or the shader) is not available. */
function glFlow(cv: HTMLCanvasElement) {
  const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return undefined;
  const shader = (type: number, src: string) => { const sh = gl.createShader(type)!; gl.shaderSource(sh, src); gl.compileShader(sh); return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : undefined; };
  const vs = shader(gl.VERTEX_SHADER, "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }");
  const fs = shader(gl.FRAGMENT_SHADER, `#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n${FLOW_SHADER}\nvoid main() { gl_FragColor = flow(vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y)); }`);
  if (!vs || !fs) return undefined;
  const prog = gl.createProgram()!; gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return undefined;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (n: string) => gl.getUniformLocation(prog, n), zones = new Float32Array(FLOW_ZONES * 4);
  const u = { res: at("uRes"), time: at("uTime"), energy: at("uEnergy"), park: at("uPark"), grey: at("uGrey"), washA: at("uWashA"), washB: at("uWashB"), body: at("uBody"), glow: at("uGlow"), alpha: at("uAlpha"), n: at("uZoneN"), margin: at("uMargin"), zones: at("uZones") };
  return (w: number, h: number, t: number, f: FlowModel, p: FlowPalette, z: Zone[]) => {
    const c = flowColors(p);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.res, w, h); gl.uniform1f(u.time, t); gl.uniform1f(u.energy, f.e); gl.uniform2f(u.park, f.ax ?? FLOW_PARK.other[0], f.ay ?? FLOW_PARK.other[1]); gl.uniform1f(u.grey, f.grey);
    gl.uniform3fv(u.washA, c.uWashA); gl.uniform3fv(u.washB, c.uWashB); gl.uniform3fv(u.body, c.uBody); gl.uniform3fv(u.glow, c.uGlow); gl.uniform3fv(u.alpha, c.uAlpha);
    zones.fill(0); z.forEach((r, i) => zones.set(r, i * 4));
    gl.uniform1f(u.n, z.length); gl.uniform1f(u.margin, MARGIN * RES); gl.uniform4fv(u.zones, zones);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

/**
 * The Flow backdrop (developer decision 2026-12-20): only on sign-in and Home, a WebGL smoke shader with a slow,
 * continuous drift at display rate; every other screen keeps the static Clear Glass ground. It stops while the tab is
 * hidden; under reduced motion or Minimal it is one still frame (redrawn on a mood, size or theme change); Calm drifts
 * slower. Without WebGL it falls back to one still canvas 2D frame under the CSS blur. root: the element whose text
 * the smoke keeps away from (the V2 root).
 */
export function FlowBackdrop({ root, dark, reduced = false, calm = false }: { root: () => Element | null; dark: boolean; reduced?: boolean; calm?: boolean }) {
  const { state, screen } = useMood();
  return screen === "other" ? null : <FlowShader root={root} dark={dark} reduced={reduced} calm={calm} state={state} screen={screen} />;
}

function FlowShader({ root, dark, reduced, calm, state, screen }: { root: () => Element | null; dark: boolean; reduced: boolean; calm: boolean; state: AiState; screen: FlowScreen }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [gl, setGl] = useState(true);
  const model = useRef<FlowModel | null>(null);
  model.current ??= new FlowModel();
  const live = useRef({ dark, reduced, calm, root });
  live.current = { dark, reduced, calm, root };
  const wake = useRef(() => {});

  useEffect(() => { model.current!.mood(state); wake.current(); }, [state]);
  useEffect(() => { model.current!.screen(screen); wake.current(); }, [screen]);
  useEffect(() => { wake.current(); }, [dark, reduced, calm]);

  useEffect(() => {
    const cv = canvas.current, f = model.current!;
    if (!cv) return;
    const draw = glFlow(cv);
    if (!draw) setGl(false);
    let raf = 0, last = performance.now(), t = 0, zones: Zone[] = [], zonesAt = -Infinity, dirty = true;
    const frame = (now: number) => {
      raf = 0;
      if (document.hidden) return; // stopped while the tab is hidden; visibilitychange restarts it
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const { dark, reduced, calm, root } = live.current, still = reduced || reducedQuery();
      const r = cv.getBoundingClientRect(), q = draw ? 1 / RES : tokens.flow.quarter;
      const w = Math.max(1, Math.round(r.width / q)), h = Math.max(1, Math.round(r.height / q));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; dirty = true; }
      const moved = f.step(dt, { still, calm: false }); // eases the mood's energy and the park; the drift is the clock below
      if (!still) t += dt * ((0.25 + 0.9 * f.e) / 3) * (calm ? CALM : 1);
      if (still && !dirty && !moved) return; // a still frame sleeps until woken
      const el = root(), palette: FlowPalette = dark ? tokens.flow.dark : tokens.flow.light;
      if (el && now - zonesAt > 250) { zones = textZones(el, r, q); zonesAt = now; }
      if (draw) draw(w, h, t, f, palette, mergeZones(zones, MARGIN / q));
      else { const ctx = cv.getContext("2d"); if (ctx) paintFlow(ctx, f.shapes(w, h, palette, zones), w, h); }
      dirty = false;
      if (draw && !still) raf = requestAnimationFrame(frame); // continuous drift: no idle rest (2026-12-20)
      else if (moved) raf = requestAnimationFrame(frame); // a still frame finishes easing to the new mood, then sleeps
    };
    const start = () => { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const redraw = () => { dirty = true; zonesAt = -Infinity; start(); };
    wake.current = redraw;
    document.addEventListener("visibilitychange", start);
    addEventListener("resize", redraw);
    const mq = typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    mq?.addEventListener("change", redraw);
    start();
    return () => {
      cancelAnimationFrame(raf); wake.current = () => {};
      document.removeEventListener("visibilitychange", start); removeEventListener("resize", redraw); mq?.removeEventListener("change", redraw);
    };
  }, []);
  return <canvas ref={canvas} className="flow-backdrop" aria-hidden="true" data-flow-state={state} data-flow-gl={gl ? "1" : "0"} />;
}

// ---------------------------------------------------------------- subject covers (UI-23 §3.2, spec 04 §4)

const coverCache = new Map<string, string>();
/** A procedural cover as a data URL, cached per size, seed and subject: a luminous field, never an image from the network. */
export function coverUrl(id: string, title: string, w: number, h: number, story?: string): string {
  const subject: Subject | "neutral" = subjectOf(title, story) ?? "neutral", seed = coverSeed(id, title), dpr = typeof devicePixelRatio === "number" ? Math.min(2, devicePixelRatio) : 1;
  const key = `${seed}:${subject}:${w}x${h}@${dpr}`;
  const hit = coverCache.get(key); if (hit) return hit;
  if (typeof document === "undefined") return "";
  const cv = document.createElement("canvas"); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const c = cv.getContext("2d"); if (!c) return "";
  c.scale(dpr, dpr);
  const pal = tokens.subject[subject], rnd = seeded(seed);
  const field = (x: number, y: number, r: number, color: string, a: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, `${color}00`);
    c.globalAlpha = a; c.fillStyle = g; c.fillRect(0, 0, w, h);
  };
  c.fillStyle = pal.edge; c.globalAlpha = 0.85; c.fillRect(0, 0, w, h);
  field(w * (0.15 + rnd() * 0.2), h * (0.75 + rnd() * 0.2), Math.max(w, h) * 0.75, pal.deep, 1);
  field(w * (0.45 + rnd() * 0.3), h * (0.55 + rnd() * 0.3), Math.max(w, h) * 0.6, pal.luminous, 0.95);
  field(w * (0.75 + rnd() * 0.2), h * (0.85 + rnd() * 0.1), Math.max(w, h) * 0.45, pal.pale, 0.8);
  field(w * (0.6 + rnd() * 0.3), h * 1.05, Math.max(w, h) * 0.3, pal.highlight, 0.5);
  const url = cv.toDataURL("image/png");
  coverCache.set(key, url);
  return url;
}

/** The subject's label for a project title, if the fixed table names one. */
export const subjectLabel = (title: string, story?: string) => { const s = subjectOf(title, story); return s ? SUBJECTS[s].label : undefined; };
