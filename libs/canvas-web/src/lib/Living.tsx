"use client";
// V3.01 Living Interface on the web: the AI state hook (LI-2) and the subject covers (LI-5).
import { useEffect, useRef, useState } from "react";
import { SUBJECTS, aiState, aiStatus, coverSeed, seeded, subjectOf, RECEIVING_MS, SUCCESS_MS, type AiSnapshot, type AiState, type Subject } from "@nx-learning/canvas-core";
import { tokens } from "@nx-learning/design-tokens";

/**
 * The AI state of a session (spec 01 §4.2), with the time the busy flag last changed so receiving settles into
 * waiting and success returns to idle.
 */
export function useAiState(session: AiSnapshot & { getVersion?: () => number }): { state: AiState; status: string } {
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
  return { state, status: aiStatus(state, session) };
}

const reducedQuery = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** V3.01 02 §5: false under the system's Reduce Motion (the in-app Motion setting was removed 2026-12-22). */
export const motionAllowed = () => !reducedQuery();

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
  if (coverCache.size > 400) coverCache.clear(); // as the phone (ui.tsx): drop all when full
  coverCache.set(key, url);
  return url;
}

/** The subject's label for a project title, if the fixed table names one. */
export const subjectLabel = (title: string, story?: string) => { const s = subjectOf(title, story); return s ? SUBJECTS[s].label : undefined; };
