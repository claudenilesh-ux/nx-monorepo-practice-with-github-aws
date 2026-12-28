// The finish on a story's pictures: one light from the top left. Each solid part is shaded from light to deep, catches a
// rim of light and rests on the part behind it. It is worked out from the part's own
// colour while painting, so nothing is stored: stories made before it, recoloured parts and moving parts all get it, on
// web, phone and in every export. No blur, so a moving board stays cheap to draw.
import { STUDIO_ICONS } from "./icons";
import type { El, Surface } from "./elements";

const HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i, NAMED = new Set(Object.values(STUDIO_ICONS).flatMap((parts) => parts.map((p) => p.d)));
type Tones = { light: string; base: string; deep: string };
const tones = new Map<string, Tones>();
export function tonesOf(fill: string): Tones {
  let t = tones.get(fill); if (t) return t;
  const n = parseInt(fill.length === 4 ? [...fill.slice(1)].map((c) => c + c).join("") : fill.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const css = (f: (v: number) => number) => `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, f(v))) * 255).toString(16).padStart(2, "0")).join("")}`;
  if (tones.size > 2000) tones.clear();
  tones.set(fill, (t = { light: css((v) => 1 - (1 - v) * 0.74), base: css((v) => v), deep: css((v) => v ** 1.2 * 0.9) })); // deep: a power keeps the colour rich where plain black would grey it
  return t;
}
/** A part of a card's own picture or of a built-in icon, in a solid colour. A card, a page's ground or a user's drawing is not. */
export const finished = (e: El) => e.type === "path" && HEX.test(e.fill) && ((e as { of?: string[] }).of?.[2] === "pic" || NAMED.has(e.d!));

/** Paints path p of element e; the surface is already in the part's own coordinates. */
export function paintFinished(ctx: Surface, e: El, p: unknown) {
  const s = e.s!, x = (e.x - e.tx!) / s, y = (e.y - e.ty!) / s, w = e.w / s, h = e.h / s, least = Math.min(w, h), t = tonesOf(e.fill), line = ctx.lineWidth;
  const shade = ctx.createLinearGradient(x + w * 0.2, y, x + w * 0.8, y + h);
  shade.addColorStop(0, t.light); shade.addColorStop(0.5, t.base); shade.addColorStop(1, t.deep);
  if (least * s >= 6) { ctx.save(); ctx.globalAlpha *= 0.13; ctx.translate(0, 2.4 / s); ctx.fillStyle = "#101a3a"; ctx.fill(p); ctx.restore(); }
  ctx.fillStyle = shade; ctx.fill(p);
  ctx.strokeStyle = e.stroke === e.fill ? shade : e.stroke; ctx.stroke(p);
  if (least * s < 12) return; // too small to show an edge
  const rim = Math.min(least * 0.05, 2.5 / s); // the outline pushed inwards from the light leaves a crescent of it
  ctx.save(); ctx.clip(p); ctx.globalAlpha *= 0.3; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = rim * 2; ctx.translate(rim, rim); ctx.stroke(p); ctx.restore();
  ctx.lineWidth = line;
}
