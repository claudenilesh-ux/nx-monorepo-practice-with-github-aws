// Painting the board: the live canvas and the video export draw with these, so a video looks exactly like the app.
import { STROKES, drawEl, enterSeconds, drawFlow, easeOut, type El, type Pen } from "@nx-learning/canvas-core";
import { APPEAR, clipAt, lookAt, sceneAt, type Film, type Rect } from "@nx-learning/canvas-core";
import { REEL } from "@nx-learning/canvas-core";
import { isDark } from "@nx-learning/canvas-core";
import { tokens } from "@nx-learning/design-tokens";

export type Cam = { x: number; y: number; z: number }; // world point at the frame's centre, and zoom
export const fit = (r: Rect, w: number, h: number, pad = 48): Cam => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, z: Math.max(0.15, Math.min(1.6, (w - pad) / r.w, (h - pad) / r.h)) });

// what the camera can see, in board units (plus a margin for shadows and strokes): a lesson scrolled far off screen is not painted
// and does not keep the canvas repainting. Both the live canvas and the video use it.
export type View = { x1: number; y1: number; x2: number; y2: number };
export const viewOf = (c: Cam, w: number, h: number, pad = 80): View => ({ x1: c.x - w / (2 * c.z) - pad, x2: c.x + w / (2 * c.z) + pad, y1: c.y - h / (2 * c.z) - pad, y2: c.y + h / (2 * c.z) + pad });
export const seen = (v: View, x: number, y: number, w: number, h: number) => Math.max(x, x + w) >= v.x1 && Math.min(x, x + w) <= v.x2 && Math.max(y, y + h) >= v.y1 && Math.min(y, y + h) <= v.y2;

// dotted paper, the lesson pages, then every shape that has started to appear.
// w, h: frame size in layout pixels; k: device pixels per layout pixel; bornAt: when a shape starts to appear (undefined: hidden)
// the board around the lesson pages, in the host's V2 theme (dark theme: a dark desk; pages keep their own paper)
export type World = { canvas: string; dot: string; edge: string };
const L = tokens.color.light;
export const LIGHT_WORLD: World = { canvas: L.canvas, dot: L.canvasDot, edge: L.divider };
export function paint(ctx: CanvasRenderingContext2D, pages: (Rect & { paper?: string; glow?: string; wash?: string })[], els: El[], c: Cam, w: number, h: number, k: number, pen: Pen, bornAt: (e: El) => number | undefined, now: number, world: World = LIGHT_WORLD) {
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = world.canvas; ctx.fillRect(0, 0, w, h);
  let step = 24 * c.z; while (step < 12) step *= 2; // never denser than 12px
  ctx.fillStyle = world.dot;
  const ox = (w / 2 - c.x * c.z) % step, oy = (h / 2 - c.y * c.z) % step;
  for (let x = ox; x < w; x += step) for (let y = oy; y < h; y += step) ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
  ctx.setTransform(k * c.z, 0, 0, k * c.z, k * (w / 2 - c.x * c.z), k * (h / 2 - c.y * c.z));
  const view = viewOf(c, w, h);
  pages.forEach((p, i) => { // each lesson page is a sheet on the board
    if (!seen(view, p.x, p.y, p.w, p.h)) return;
    ctx.save(); ctx.shadowColor = "rgba(23,36,84,0.06)"; ctx.shadowBlur = 20 * k * c.z; ctx.shadowOffsetY = 4 * k * c.z; ctx.fillStyle = p.paper ?? "#fff";
    ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, 14); ctx.fill(); ctx.restore();
    if (p.glow || p.wash) { ctx.save(); ctx.clip(); backdrop(ctx, p, p.paper ?? "#fff", (p.glow ?? p.wash)!, i, now, !!p.wash && !p.glow); ctx.restore(); } // a wash: the same moving light, calm (no doodles)
    ctx.strokeStyle = world.edge; ctx.lineWidth = 1 / c.z; ctx.stroke();
  });
  // U5 F6: on a dark desk the default dark ink is drawn light, so free drawing stays readable; on a lesson page (its own paper) it is kept
  const dark = isDark(world.canvas), inside = (e: El) => pages.some((p) => Math.min(e.x, e.x + e.w) >= p.x && Math.max(e.x, e.x + e.w) <= p.x + p.w && Math.min(e.y, e.y + e.h) >= p.y && Math.max(e.y, e.y + e.h) <= p.y + p.h);
  const ink = (e: El) => (dark && e.stroke === STROKES[0] && e.type !== "node" && !inside(e) ? { ...e, stroke: tokens.color.dark.textPrimary } : e);
  shapes(ctx, els.filter((e) => seen(view, e.x, e.y, e.w, e.h)).map(ink), pen, bornAt, now);
}

// a stage for one-idea-at-a-time pages (Spotlight), from the theme's accent. Modern, not 90s: no hard shapes, only
// big soft light. A pale wash (near-white at the top, a pastel of the accent at the floor), three soft blobs in
// neighbouring muted hues, a white haze where the card sits, two faint dashed doodle loops near the edges, and a
// film grain that stops the gradient banding in video. Drawn in code, the same every frame, so board, video and
// pictures match
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1, 7), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const hsl = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16), [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l * 100];
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, (d / (1 - Math.abs(2 * l - 1))) * 100, l * 100];
};
// the stage's colours from one accent: [top, floor, blob, blob, blob]. Soft: saturation <= 70, lightness 82-97,
// hues within 40 degrees of the accent (a grey accent gives a grey stage)
// scene: the page's number: each scene's floor leans a little warmer or cooler, so a change of scene is felt
// dark: a night stage (Creative's navy and charcoal): the paper's own hue at lightness 8-22, the blobs a deep accent glow
export function stageColors(accent: string, scene = 0, dark?: string): string[] {
  const [h, sat] = hsl(accent), s = Math.min(70, sat), c = (dh: number, ss: number, l: number, hue = h) => `hsl(${Math.round((hue + dh + 360) % 360)} ${Math.round(ss)}% ${l}%)`;
  if (dark) { const [ph, ps, pl] = hsl(dark); return [c(0, ps, pl, ph), c([0, 8, -8, 14][scene % 4], ps, pl + 6, ph), c(-30, s * 0.7, 22), c(20, s * 0.8, 20), c(0, s, 26)]; }
  return [c(0, s * 0.25, 97), c(10 + [0, 15, -15, 25][scene % 4], s * 0.75, 88), c(-40, s * 0.6, 86), c(25, s * 0.8, 84), c(0, s, 82)];
}
// [x, y, radius] of the blobs as shares of the page (each scene mirrors them its own way, and they drift slowly); the doodles as cubic paths in 0-1 page units (a loop each)
const BLOBS = [[0.1, 0.18, 0.55], [0.92, 0.78, 0.6], [0.78, 0.08, 0.4]];
const DOODLES = [[[-0.05, 0.3], [0.25, 0.22], [0.3, 0.52], [0.14, 0.48], [0, 0.45], [0.06, 0.66], [0.22, 0.7]], [[1.05, 0.62], [0.78, 0.66], [0.72, 0.92], [0.86, 0.9], [1, 0.88], [0.95, 0.74], [0.8, 0.8]]];
let grain: CanvasPattern | null | undefined;
const noise = (ctx: CanvasRenderingContext2D) => { // one 128px tile of fixed noise, made once
  if (grain !== undefined || typeof document === "undefined") return grain ?? null;
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!, img = g.createImageData(128, 128);
  let seed = 7; for (let i = 0; i < img.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const v = seed % 256; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return (grain = ctx.createPattern(c, "repeat"));
};
// scene: the page's number (layout and floor tint); t: seconds into the film (the light drifts; a still picture uses 0)
// calm: for a page of cards (the Whiteboard and its kin): the drifting colour only, no doodles and no haze
export function backdrop(ctx: CanvasRenderingContext2D, r: Rect, paper: string, glow: string, scene = 0, t = 0, calm = false) {
  const dark = isDark(paper), { x, y, w, h } = r, big = Math.max(w, h), [top, floor, ...blobs] = stageColors(glow, scene, dark ? paper : undefined), fx = scene % 2 === 1, fy = scene % 4 >= 2;
  let g: CanvasGradient = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top); g.addColorStop(0.55, top); g.addColorStop(1, floor);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.save(); ctx.globalAlpha = calm ? 0.8 : 0.55;
  BLOBS.forEach(([bx, by, br], i) => { // soft light, no edges: each fades to nothing
    const dx = 0.04 * Math.sin(t * 0.35 + i * 2.1), dy = 0.03 * Math.cos(t * 0.27 + i * 1.3);
    const cx = x + ((fx ? 1 - bx : bx) + dx) * w, cy = y + ((fy ? 1 - by : by) + dy) * h, rad = br * big;
    g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, blobs[i]); g.addColorStop(1, blobs[i].replace(")", " / 0)"));
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  });
  ctx.restore();
  const cx = x + w / 2, cy = y + h * 0.55;
  if (calm) return;
  g = ctx.createRadialGradient(cx, cy, 0, cx, cy, big * 0.42); // a white haze where the card sits (night: a faint glow of the accent)
  g.addColorStop(0, dark ? rgba(glow, 0.16) : "rgba(255,255,255,0.75)"); g.addColorStop(1, dark ? rgba(glow, 0) : "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.save(); ctx.strokeStyle = rgba(glow, 0.28); ctx.lineWidth = Math.max(1.2, big / 700); ctx.setLineDash([big / 110, big / 110]); ctx.lineCap = "round";
  for (const d of DOODLES) {
    const p = d.map(([px, py]) => [x + (fx ? 1 - px : px) * w, y + py * h]);
    ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); ctx.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]); ctx.bezierCurveTo(p[4][0], p[4][1], p[5][0], p[5][1], p[6][0], p[6][1]); ctx.stroke();
  }
  ctx.restore();
  const n = noise(ctx);
  if (n) { ctx.save(); ctx.globalAlpha = 0.035; ctx.globalCompositeOperation = "overlay"; ctx.fillStyle = n; ctx.fillRect(x, y, w, h); ctx.restore(); }
}

// every shape that has started to appear (in world units: the transform is already set)
function shapes(ctx: CanvasRenderingContext2D, els: El[], pen: Pen, bornAt: (e: El) => number | undefined, now: number) {
  for (const e of els) {
    const b = bornAt(e);
    if (b === undefined) continue;
    const t = Math.min(1, Math.max(0, (now - b) / (e.enter ? enterSeconds(e) : APPEAR)));
    if (t > 0) drawEl(ctx, e, pen, e.enter ? t : 1 - (1 - t) ** 3, now - b); // an entrance shapes its own timing
    if (t >= 1) drawFlow(ctx, e, now);
  }
}

// where a page may sit in a frame of lw x lh layout pixels: room for the watermark above and the captions below
const safe = (lw: number, lh: number, captions: boolean) => ({ side: 40, top: 96, bottom: lh - (captions ? (lh > lw ? 300 : 190) : 64) });
// width / height of that area in a w x h pixel frame (picks the page layout, see bestFilm)
export const safeAspect = (w: number, h: number, captions: boolean) => { const k = Math.min(w, h) / 1080, lw = w / k, lh = h / k, s = safe(lw, lh, captions); return (lw - 2 * s.side) / (s.bottom - s.top); };

export type FrameOptions = { pen: Pen; captions: boolean; watermark: string | false };
const SANS = "Inter, system-ui, sans-serif";
// one frame of a film at time t, on a w x h pixel canvas, laid out on 1080 layout pixels across the short side so every
// resolution frames it the same. Like a poster, not a camera: one paper background with a faint grid fills the frame,
// and the whole page sits in the safe area between the watermark and the captions (never cropped, never zoomed in)
export function drawFilm(ctx: CanvasRenderingContext2D, f: Film, t: number, w: number, h: number, o: FrameOptions) {
  const k = Math.min(w, h) / 1080, lw = w / k, lh = h / k, r = lookAt(f, t), cut = sceneAt(f, t);
  const here = f.pages.find((p) => p.x === r.x) ?? f.pages[0], paper = here?.paper ?? "#fbfaf7";
  const stage = (i: number, alpha: number) => { // a scene page's background over the whole frame
    const p = f.pages[i]; ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = p.paper ?? "#fbfaf7"; ctx.fillRect(0, 0, lw, lh);
    if (p.glow) backdrop(ctx, { x: 0, y: 0, w: lw, h: lh }, p.paper ?? "#fbfaf7", p.glow, i, t);
    ctx.restore();
  };
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = paper; ctx.fillRect(0, 0, lw, lh);
  if (cut.from !== undefined) { stage(cut.from, 1); stage(cut.to, easeOut(cut.k)); } // one stage melts into the next
  else if (here?.glow) stage(f.pages.indexOf(here), 1); // the stage fills the whole frame
  else if (here?.wash) backdrop(ctx, { x: 0, y: 0, w: lw, h: lh }, paper, here.wash, f.pages.indexOf(here), t, true); // a page of cards: the same drifting colour
  else if (!here?.keys) { // a faint grid (Code Reel paper stays plain)
    ctx.strokeStyle = "rgba(23,36,84,0.055)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = (lw / 2) % 40; x < lw; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, lh); }
    for (let y = (lh / 2) % 40; y < lh; y += 40) { ctx.moveTo(0, y); ctx.lineTo(lw, y); }
    ctx.stroke();
  }
  const { side, top, bottom } = safe(lw, lh, o.captions);
  const page = (r: Rect, alpha: number, grow: number) => { // a page's shapes, fitted to the safe area, scaled by grow round its centre
    const z = Math.min((lw - 2 * side) / r.w, (bottom - top) / r.h) * grow, cx = lw / 2, cy = (top + bottom) / 2;
    ctx.setTransform(k * z, 0, 0, k * z, k * (cx - (r.x + r.w / 2) * z), k * (cy - (r.y + r.h / 2) * z));
    ctx.save(); ctx.globalAlpha = alpha; ctx.beginPath(); ctx.rect(r.x - 20, r.y - 20, r.w + 40, r.h + 40); ctx.clip(); // only this page: its neighbours slide in, never peek in
    shapes(ctx, f.els, o.pen, (e) => { const b = f.born.get(e.id); return b === undefined || b > t ? undefined : b; }, t);
    ctx.restore();
  };
  if (cut.from === undefined) page(r, 1, 1);
  else { // the old scene drifts toward the viewer and is gone in the first 40% (no muddy overlap); the new one settles
    // in from slightly small while its own shapes make their entrances
    const out = easeOut(Math.min(1, cut.k / 0.4));
    page(f.pages[cut.from], 1 - out, 1 + 0.08 * out);
    page(f.pages[cut.to], 1, 0.96 + 0.04 * easeOut(cut.k));
  }
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const clip = o.captions ? clipAt(f, t) : undefined;
  if (clip && here?.keys) reelCaption(ctx, clip.text, here.keys, lw, lh, o.pen.fonts.code ?? SANS);
  else if (clip) { // the sentence being said, in up to three centred lines on a dark band
    const size = 34, line = size * 1.3, max = Math.min(lw - 120, 1300);
    ctx.font = `600 ${size}px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const rows: string[] = [];
    for (const word of clip.text.split(" ")) if (rows.length && ctx.measureText(`${rows[rows.length - 1]} ${word}`).width <= max) rows[rows.length - 1] += ` ${word}`; else rows.push(word);
    const shown = rows.slice(0, 3), bw = Math.min(max, Math.max(...shown.map((r) => ctx.measureText(r).width))) + 48, bh = shown.length * line + 28, by = lh - (lh > lw ? 300 : 190) + ((lh > lw ? 300 : 190) - bh) / 2;
    ctx.fillStyle = "rgba(23,36,84,0.82)"; ctx.beginPath(); ctx.roundRect(lw / 2 - bw / 2, by, bw, bh, 18); ctx.fill();
    ctx.fillStyle = "#ffffff"; shown.forEach((r, i) => ctx.fillText(r, lw / 2, by + 14 + line * (i + 0.5), max));
  }
  if (o.watermark) stamp(ctx, o.watermark, lw - 36, 50, 1); // small, top right: never under the captions
}

// Code Reel captions: mono words on the paper, no band; the scene's green words in bold green
function reelCaption(ctx: CanvasRenderingContext2D, text: string, keys: string[], lw: number, lh: number, mono: string) {
  const size = 34, line = size * 1.5, max = Math.min(lw - 120, 1300), key = new Set(keys);
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = `400 ${size}px ${mono}`;
  const space = ctx.measureText(" ").width, rows: string[][] = [[]], width = (ws: string[]) => ws.reduce((n, w) => n + ctx.measureText(w).width, 0) + space * Math.max(0, ws.length - 1);
  for (const w of text.split(" ")) { if (rows.at(-1)!.length && width([...rows.at(-1)!, w]) > max) rows.push([]); rows.at(-1)!.push(w); }
  const band = lh > lw ? 300 : 190, shown = rows.slice(0, 3), y0 = lh - band + (band - shown.length * line) / 2 + line / 2;
  shown.forEach((ws, i) => {
    let x = lw / 2 - width(ws) / 2;
    for (const w of ws) {
      const hot = (w.toLowerCase().match(/[\p{L}\p{N}+]+/gu) ?? []).some((k) => key.has(k));
      ctx.font = `${hot ? 700 : 400} ${size}px ${mono}`; ctx.fillStyle = hot ? REEL.green : REEL.ink;
      ctx.fillText(w, x, y0 + i * line); x += ctx.measureText(w).width + space;
    }
  });
}

// the watermark pill, its right edge at x (layout pixels, transform already set), s: size
function stamp(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, s: number) {
  ctx.font = `600 ${24 * s}px ${SANS}`; ctx.textAlign = "right"; ctx.textBaseline = "middle";
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = "rgba(255,255,255,0.86)"; ctx.beginPath(); ctx.roundRect(x - tw - 46 * s, y - 22 * s, tw + 64 * s, 44 * s, 22 * s); ctx.fill();
  ctx.fillStyle = "#fc575b"; ctx.beginPath(); ctx.arc(x - tw - 22 * s, y, 7 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#172454"; ctx.fillText(text, x, y);
}

// one finished page of a film as a still (PNG, PDF): the page at its own shape, so no empty space around it.
// The canvas must be pageSize(f, p, scale, mark); scale: pixels per world unit. The watermark gets its own strip under
// the page, so it never covers the lesson
const STRIP = 36;
export const pageSize = (f: Film, p: number, scale: number, mark: boolean) => ({ w: Math.round(f.pages[p].w * scale), h: Math.round((f.pages[p].h + (mark ? STRIP : 0)) * scale) });
export function drawPage(ctx: CanvasRenderingContext2D, f: Film, p: number, scale: number, o: Omit<FrameOptions, "captions">) {
  const r = f.pages[p];
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = r.paper ?? "#fbfaf7"; ctx.fillRect(0, 0, r.w, r.h + (o.watermark ? STRIP : 0));
  if (r.glow) backdrop(ctx, { x: 0, y: 0, w: r.w, h: r.h }, r.paper ?? "#fbfaf7", r.glow, p);
  else if (r.wash) backdrop(ctx, { x: 0, y: 0, w: r.w, h: r.h }, r.paper ?? "#fbfaf7", r.wash, p, 0, true);
  ctx.setTransform(scale, 0, 0, scale, -r.x * scale, -r.y * scale);
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  shapes(ctx, f.els, o.pen, () => 0, f.duration); // everything drawn, animations at their last moment
  ctx.restore();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (o.watermark) stamp(ctx, o.watermark, r.w - 16, r.h + STRIP / 2 - 4, 0.55);
}
