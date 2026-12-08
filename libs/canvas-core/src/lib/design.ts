// A design the learner showed (a picture or video frames of a layout they like), as a vision model read it: the closest
// lesson style, a look, three colours and a one-line summary. Every new lesson is drawn in it until another replaces it.
// Everything here comes from an AI, so it is checked: unknown style or look dropped, colours must be hex and readable.
import { styleOf, type StyleId } from "./board";

export type Theme = { look?: "sketch" | "build"; accent?: string; ink?: string; paper?: string };
export type Design = Theme & { style?: StyleId; summary: string };

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : undefined);
// WCAG relative luminance and contrast ratio
const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// the same hue, darker until it reads on `page` (pastel accents are common in designs; dropping them loses the look)
const deepen = (h: string, page: string, min: number) => {
  for (let k = 0; k <= 10; k++) {
    const c = "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - k / 10)).toString(16).padStart(2, "0")).join("");
    if (contrast(c, page) >= min) return c;
  }
};

export function cleanDesign(raw: unknown): Design | undefined {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const summary = typeof o.summary === "string" ? o.summary.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (!summary) return undefined;
  const d: Design = { summary };
  const st = styleOf(o.style); if (st) d.style = st;
  if (o.look === "sketch" || o.look === "build") d.look = o.look;
  // lesson pages stay light: dark text on a light page, or no colours at all (the style's own stay)
  const paper = hex(o.paper), ink = hex(o.ink), accent = hex(o.accent);
  if (paper && lum(paper) > 0.6) d.paper = paper;
  const page = d.paper ?? "#ffffff";
  if (ink && contrast(ink, page) >= 7) d.ink = ink;
  const strong = accent && deepen(accent, page, 3);
  if (strong) d.accent = strong;
  return d;
}

// the part of a design that changes how a board is drawn
export const themeOf = (d?: Design): Theme | undefined =>
  d && (d.look || d.accent || d.ink || d.paper) ? { ...(d.look && { look: d.look }), ...(d.accent && { accent: d.accent }), ...(d.ink && { ink: d.ink }), ...(d.paper && { paper: d.paper }) } : undefined;
