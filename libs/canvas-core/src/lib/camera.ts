// Camera maths shared by the web renderer (canvas-web frame.ts) and the native Skia board (V2.03B unit 08a): no DOM.
import type { Rect } from './session';

export type Cam = { x: number; y: number; z: number }; // world point at the frame's centre, and zoom
export const fit = (r: Rect, w: number, h: number, pad = 48): Cam => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, z: Math.max(0.15, Math.min(1.6, (w - pad) / r.w, (h - pad) / r.h)) });

// what the camera can see, in board units (plus a margin for shadows and strokes): a lesson scrolled far off screen is not painted
// and does not keep the canvas repainting. Both the live canvas and the video use it.
export type View = { x1: number; y1: number; x2: number; y2: number };
export const viewOf = (c: Cam, w: number, h: number, pad = 80): View => ({ x1: c.x - w / (2 * c.z) - pad, x2: c.x + w / (2 * c.z) + pad, y1: c.y - h / (2 * c.z) - pad, y2: c.y + h / (2 * c.z) + pad });
export const seen = (v: View, x: number, y: number, w: number, h: number) => Math.max(x, x + w) >= v.x1 && Math.min(x, x + w) <= v.x2 && Math.max(y, y + h) >= v.y1 && Math.min(y, y + h) <= v.y2;

/**
 * Is this shape wholly on one of the lesson pages? A page brings its own paper, so in the dark theme what sits on it
 * keeps its colours, and only ink on the board around the pages turns light. Shared by the web and native boards.
 */
export const onPage = (e: Rect, pages: Rect[]): boolean => pages.some((p) => Math.min(e.x, e.x + e.w) >= p.x && Math.max(e.x, e.x + e.w) <= p.x + p.w && Math.min(e.y, e.y + e.h) >= p.y && Math.max(e.y, e.y + e.h) <= p.y + p.h);
