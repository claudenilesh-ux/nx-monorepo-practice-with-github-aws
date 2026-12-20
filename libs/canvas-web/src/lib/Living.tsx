"use client";
// V3.01 Living Interface on the web: the Flow backdrop (UI-23 §4, LI-2), the AI state hook and the subject covers (LI-5).
// One backdrop canvas behind every V2 screen, drawn at a quarter of the CSS size and softened by a CSS blur. It holds
// still while the tab is hidden, under reduced motion / Calm / Minimal (a still picture of the mood, redrawn only on a
// state change), at idle rest after 10 s, and for 6 s after the person scrolls, selects, types or touches the board or
// Studio stage (the reading pause). The shapes come from canvas-core's FlowModel; colours from the design tokens.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FlowModel, ReadingPause, SUBJECTS, aiState, aiStatus, coverSeed, seeded, subjectOf, RECEIVING_MS, SUCCESS_MS, type AiSnapshot, type AiState, type FlowOp, type FlowPalette, type FlowScreen, type Subject, type Zone } from "@nx-learning/canvas-core";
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

/**
 * The Flow backdrop. root: the element whose text the shapes keep away from (the V2 root). dark: theme. reduced /
 * calm: the app's Motion setting (Minimal / Calm); the system's reduced motion is read here as well, the stricter wins.
 */
export function FlowBackdrop({ root, dark, reduced = false, calm = false }: { root: () => Element | null; dark: boolean; reduced?: boolean; calm?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { state, screen } = useMood();
  const model = useRef<FlowModel | null>(null);
  model.current ??= new FlowModel();
  const live = useRef({ dark, reduced, calm, root });
  live.current = { dark, reduced, calm, root };
  const wake = useRef(() => {});

  useEffect(() => { model.current!.mood(state); wake.current(); }, [state]);
  useEffect(() => { model.current!.screen(screen); wake.current(); }, [screen]);
  useEffect(() => { model.current!.wake(); wake.current(); }, [dark, reduced, calm]);

  useEffect(() => {
    const cv = canvas.current, f = model.current!;
    if (!cv) return;
    const q = tokens.flow.quarter, pause = new ReadingPause();
    let raf = 0, last = performance.now(), zones: Zone[] = [], zonesAt = 0, drawn = false;
    const hold = () => pause.hold(performance.now());
    const select = () => { if (String(getSelection() ?? "").trim()) hold(); };
    const touch = (e: Event) => { if ((e.target as Element | null)?.closest?.("[data-reading-pause], canvas")) hold(); };
    const frame = (now: number) => {
      raf = 0;
      if (document.hidden) return; // paused while the tab is hidden; visibilitychange restarts it
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const { dark, reduced, calm, root } = live.current, still = reduced || reducedQuery();
      const r = cv.getBoundingClientRect(), w = Math.max(1, Math.round(r.width / q)), h = Math.max(1, Math.round(r.height / q));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; f.wake(); drawn = false; }
      const holding = pause.holding(now) && drawn && !still;
      const need = holding ? false : f.step(dt, { still, calm });
      if (need || !drawn) {
        const el = root();
        if (el && (now - zonesAt > 200 || !drawn)) { zones = textZones(el, r, q); zonesAt = now; }
        const palette: FlowPalette = dark ? tokens.flow.dark : tokens.flow.light;
        const ctx = cv.getContext("2d"); if (ctx) paintFlow(ctx, f.shapes(w, h, palette, zones), w, h); // null: no 2D context (lost, or none)
        drawn = true;
      }
      // keep the loop only while something can move: a still or resting backdrop sleeps until woken
      if (holding || (!still && !calm && !f.resting)) raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    wake.current = start;
    const onResize = () => { f.wake(); start(); };
    document.addEventListener("visibilitychange", start);
    addEventListener("resize", onResize);
    document.addEventListener("scroll", hold, true);
    addEventListener("wheel", hold, { passive: true });
    document.addEventListener("selectionchange", select);
    document.addEventListener("input", hold, true);
    document.addEventListener("pointerdown", touch, true);
    const mq = typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    mq?.addEventListener("change", onResize);
    start();
    return () => {
      cancelAnimationFrame(raf); wake.current = () => {};
      document.removeEventListener("visibilitychange", start); removeEventListener("resize", onResize);
      document.removeEventListener("scroll", hold, true); removeEventListener("wheel", hold);
      document.removeEventListener("selectionchange", select); document.removeEventListener("input", hold, true);
      document.removeEventListener("pointerdown", touch, true); mq?.removeEventListener("change", onResize);
    };
  }, []);
  return <canvas ref={canvas} className="flow-backdrop" aria-hidden="true" data-flow-state={state} />;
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
