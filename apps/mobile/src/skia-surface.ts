// Core draws with a small Canvas2D-style API (Surface in @tutor/core/elements.ts). Skia has no current path or
// style state, so this keeps that state and turns each stroke()/fill()/fillText() into one Skia draw call.
import { Platform } from "react-native";
import { ClipOp, PaintStyle, Skia, StrokeCap, StrokeJoin, TileMode, type SkCanvas, type SkFont, type SkPath, type SkPathBuilder, type SkPicture, type SkShader, type SkTypeface } from "@shopify/react-native-skia";
import { STAGE_BLOBS, STAGE_DOODLES, isDark, stageColors, type Font, type Pen, type Surface } from "@nx-learning/canvas-core";

// Font -> the family name a Surface's font string carries; faces() turns it into a typeface
export const FONT_KEYS: Record<Font, string> = { hand: "hand", sans: "sans", code: "code", codebold: "code", serif: "serif", italic: "serif", rounded: "rounded", marker: "marker", display: "display" };
// platform faces for every key (no download); "hand" is replaced by Excalifont once it loads
const SYSTEM: Record<string, string> = Platform.OS === "ios"
  ? { hand: "Chalkboard SE", sans: "Helvetica Neue", code: "Menlo", serif: "Georgia", rounded: "Avenir Next", marker: "Marker Felt", display: "Avenir Next Condensed" }
  : { hand: "casual", sans: "sans-serif", code: "monospace", serif: "serif", rounded: "sans-serif", marker: "casual", display: "sans-serif-condensed" };

const typefaces = new Map<string, SkTypeface>(), skFonts = new Map<string, SkFont>();
let hand: SkTypeface | null = null;
export function setHandFace(t: SkTypeface | null) { hand = t; skFonts.clear(); kept = new WeakMap(); }
function face(key: string, weight: number): SkTypeface {
  if (key === "hand" && hand) return hand;
  const id = `${key}/${weight}`;
  let t = typefaces.get(id);
  if (!t) typefaces.set(id, (t = Skia.FontMgr.System().matchFamilyStyle(SYSTEM[key] ?? SYSTEM.sans, { weight })));
  return t;
}
// "700 24px sans" -> SkFont (cached: a frame asks for the same few fonts hundreds of times)
function fontOf(css: string): SkFont {
  let f = skFonts.get(css);
  if (f) return f;
  const m = /(?:(\d{3})\s+)?([\d.]+)px\s+(.+)$/.exec(css), key = (m?.[3] ?? "sans").trim();
  f = Skia.Font(face(SYSTEM[key] ? key : "sans", Number(m?.[1] ?? 400)), Number(m?.[2] ?? 16));
  if (skFonts.size > 1000) skFonts.clear();
  skFonts.set(css, f);
  return f;
}
// Skia does no font fallback: a glyph the face lacks (an arrow such as "↗" in Helvetica) draws as a box, so such text
// takes the first system face that has every glyph, at the same size
const FALLBACK = Platform.OS === "ios" ? ["Hiragino Sans", "Apple Symbols", "Menlo"] : ["sans-serif", "monospace"];
const covered = new Map<string, SkFont>();
function covering(f: SkFont, text: string): SkFont {
  if (!f.getGlyphIDs(text).includes(0)) return f;
  const id = `${f.getSize()}/${text}`;
  let got = covered.get(id);
  if (got) return got;
  got = f;
  for (const name of FALLBACK) {
    const t = Skia.FontMgr.System().matchFamilyStyle(name, { weight: 400 });
    const g = t && Skia.Font(t, f.getSize());
    if (g && !g.getGlyphIDs(text).includes(0)) { got = g; break; }
  }
  if (covered.size > 1000) covered.clear(); // keyed by the text itself
  covered.set(id, got);
  return got;
}
const width = (f: SkFont, text: string) => f.getGlyphWidths(f.getGlyphIDs(text)).reduce((a, b) => a + b, 0);
export const measureText = (css: string, text: string) => width(fontOf(css), text);

// a gradient as the shared painter asks for it; the shader is made once and kept, since a frame asks for the same ones again
class Shade {
  private stops: [number, string][] = [];
  constructor(private ends: number[]) {}
  addColorStop(at: number, color: string) { this.stops.push([at, color]); }
  shader(): SkShader {
    const id = `${this.ends.map((v) => v.toFixed(1))}|${this.stops}`; let made = shades.get(id);
    if (!made) {
      if (shades.size > 2000) shades.clear(); // a long session of new stories does not grow for ever
      const [x0, y0, x1, y1] = this.ends;
      shades.set(id, (made = Skia.Shader.MakeLinearGradient(Skia.Point(x0, y0), Skia.Point(x1, y1), this.stops.map((v) => Skia.Color(v[1])), this.stops.map((v) => v[0]), TileMode.Clamp)));
    }
    return made;
  }
}
const shades = new Map<string, SkShader>();

type State = { globalAlpha: number; lineWidth: number; font: string; strokeStyle: unknown; fillStyle: unknown; lineCap: unknown; lineJoin: unknown; textAlign: unknown; textBaseline: unknown; shadowColor: unknown; shadowBlur: number; shadowOffsetY: number; filter?: string; dash: number[] };
const KEYS: (keyof State)[] = ["globalAlpha", "lineWidth", "font", "strokeStyle", "fillStyle", "lineCap", "lineJoin", "textAlign", "textBaseline", "shadowColor", "shadowBlur", "shadowOffsetY", "filter", "dash"];

// what does not change from frame to frame, by element (an edit makes a new element, so it is recorded again)
let kept = new WeakMap<object, SkPicture>();

export function skiaSurface(target: SkCanvas): Surface {
  let c = target;
  let b: SkPathBuilder = Skia.PathBuilder.Make(), built: SkPath | undefined;
  const path = () => (built ??= b.build()); // build once per beginPath, however many times it is stroked/filled
  const stack: unknown[][] = [];
  const s: State = { globalAlpha: 1, lineWidth: 1, font: "400 16px sans", strokeStyle: "#000", fillStyle: "#000", lineCap: "butt", lineJoin: "miter", textAlign: "start", textBaseline: "alphabetic", shadowColor: "transparent", shadowBlur: 0, shadowOffsetY: 0, filter: "none", dash: [] };
  const color = (v: unknown) => Skia.Color(typeof v === "string" ? v : "#000");
  const paint = (style: "fill" | "stroke") => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    const ink = style === "fill" ? s.fillStyle : s.strokeStyle;
    p.setColor(color(ink)); if (ink instanceof Shade) p.setShader(ink.shader());
    p.setAlphaf(p.getAlphaf() * Math.max(0, Math.min(1, s.globalAlpha)));
    if (style === "stroke") {
      p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(s.lineWidth);
      p.setStrokeCap(s.lineCap === "round" ? StrokeCap.Round : s.lineCap === "square" ? StrokeCap.Square : StrokeCap.Butt);
      p.setStrokeJoin(s.lineJoin === "round" ? StrokeJoin.Round : s.lineJoin === "bevel" ? StrokeJoin.Bevel : StrokeJoin.Miter);
      if (s.dash.length) p.setPathEffect(Skia.PathEffect.MakeDash(s.dash.length % 2 ? [...s.dash, ...s.dash] : s.dash, 0));
    }
    const blur = /blur\(([\d.]+)px\)/.exec(s.filter ?? "")?.[1]; // the "blur" entrance
    if (blur && Number(blur) > 0) p.setImageFilter(Skia.ImageFilter.MakeBlur(Number(blur), Number(blur), 0 /* TileMode.Clamp */, null));
    else if (s.shadowBlur > 0 && s.shadowColor !== "transparent") p.setImageFilter(Skia.ImageFilter.MakeDropShadow(0, s.shadowOffsetY, s.shadowBlur / 2, s.shadowBlur / 2, color(s.shadowColor), null));
    return p;
  };
  const ctx = Object.assign(s, {
    save() { c.save(); stack.push(KEYS.map((k) => s[k])); },
    restore() { c.restore(); const v = stack.pop(); if (v) KEYS.forEach((k, i) => ((s as Record<string, unknown>)[k] = v[i])); },
    translate: (x: number, y: number) => c.translate(x, y),
    scale: (x: number, y: number) => c.scale(x, y),
    rotate: (a: number) => c.rotate((a * 180) / Math.PI, 0, 0), // Skia turns by degrees about a point
    clip(p?: unknown) { c.clipPath((p as SkPath) ?? path(), ClipOp.Intersect, true); }, // to a path or the current one, until restore()
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => new Shade([x0, y0, x1, y1]),
    still(key: object, draw: () => void) {
      let pic = kept.get(key);
      if (!pic) {
        const rec = Skia.PictureRecorder(), outer = c, was = KEYS.map((k) => s[k]);
        c = rec.beginRecording();
        try { draw(); } finally { c = outer; KEYS.forEach((k, i) => ((s as Record<string, unknown>)[k] = was[i])); }
        kept.set(key, (pic = rec.finishRecordingAsPicture()));
      }
      c.drawPicture(pic);
    },
    beginPath() { b = Skia.PathBuilder.Make(); built = undefined; },
    closePath() { b.close(); built = undefined; },
    moveTo(x: number, y: number) { b.moveTo(x, y); built = undefined; },
    lineTo(x: number, y: number) { b.lineTo(x, y); built = undefined; },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) { b.quadTo(cx, cy, x, y); built = undefined; },
    // Canvas2D arc, clockwise: a sweep of a full turn or more is a whole circle
    arc(x: number, y: number, r: number, a0: number, a1: number) {
      const oval = Skia.XYWHRect(x - r, y - r, 2 * r, 2 * r), turn = 2 * Math.PI;
      if (a1 - a0 >= turn) b.addOval(oval);
      else b.arcToOval(oval, (a0 * 180) / Math.PI, ((((a1 - a0) % turn) + turn) % turn * 180) / Math.PI, false);
      built = undefined;
    },
    stroke(p?: unknown) { c.drawPath((p as SkPath) ?? path(), paint("stroke")); },
    fill(p?: unknown) { c.drawPath((p as SkPath) ?? path(), paint("fill")); },
    setLineDash(d: number[]) { s.dash = d; },
    measureText: (text: string) => ({ width: width(fontOf(s.font), text) }),
    fillText(text: string, x: number, y: number, maxWidth?: number) {
      const f = covering(fontOf(s.font), text), w = width(f, text), m = f.getMetrics(); // Skia: ascent < 0, descent > 0
      const k = maxWidth && w > maxWidth ? maxWidth / w : 1, tw = w * k;
      const dx = s.textAlign === "center" ? -tw / 2 : s.textAlign === "right" || s.textAlign === "end" ? -tw : 0;
      // as in a browser: "top", "middle" and "bottom" are those of the em square, not of the font's own taller line (Avenir's is 1.37 em)
      const em = f.getSize(), top = (-m.ascent * em) / (m.descent - m.ascent || 1);
      const dy = s.textBaseline === "middle" ? top - em / 2 : s.textBaseline === "top" || s.textBaseline === "hanging" ? top : s.textBaseline === "bottom" ? top - em : 0;
      // weight the face cannot give (Excalifont has one weight; system faces stop at bold) is drawn as an outline
      const wt = Number(/^(\d{3})\s/.exec(s.font)?.[1] ?? 400), handFace = !!hand && / hand$/.test(s.font);
      const over = wt - (handFace ? 400 : 700), extra = over > 0 ? (over / 500) * f.getSize() * 0.08 : 0;
      const ink = (px: number, py: number) => {
        c.drawText(text, px, py, paint("fill"), f);
        if (extra > 0) { const p = paint("fill"); p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(extra); p.setStrokeJoin(StrokeJoin.Round); c.drawText(text, px, py, p, f); }
      };
      if (k === 1) return ink(x + dx, y + dy);
      c.save(); c.translate(x + dx, y + dy); c.scale(k, 1); ink(0, 0); c.restore();
    },
  });
  return ctx as unknown as Surface;
}

// SVG path strings (lesson pictures, icons) parsed once
const parsed = new Map<string, SkPath>();
export const skiaPen: Pen = {
  fonts: FONT_KEYS,
  path: (d) => { let p = parsed.get(d); if (!p && parsed.size > 3000) parsed.clear(); /* a person who moves is a new path every frame */ if (!p) parsed.set(d, (p = Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make())); return p; },
};

// The stage behind a Spotlight or card page (the web's frame.ts backdrop, drawn with Skia shaders). glow: the full
// stage; calm (a wash): the drifting colour only. t: seconds (the light drifts); a still picture uses 0.
// ponytail: no film grain; it only stops gradient banding in the web's video export, which the phone does not make
const hslColor = (css: string, alpha = 1) => {
  const [h, s, l] = (css.match(/[\d.]+/g) ?? ["0", "0", "100"]).map(Number), k = (n: number) => (n + h / 30) % 12;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100), f = (n: number) => Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return Skia.Color(`rgba(${f(0)},${f(8)},${f(4)},${alpha})`);
};
const hexA = (hex: string, a: number) => { const n = parseInt(hex.slice(1, 7), 16); return Skia.Color(`rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`); };
export function backdrop(c: SkCanvas, r: { x: number; y: number; w: number; h: number }, paper: string, glow: string, scene = 0, t = 0, calm = false) {
  const dark = isDark(paper), { x, y, w, h } = r, big = Math.max(w, h), [top, floor, ...blobs] = stageColors(glow, scene, dark ? paper : undefined), fx = scene % 2 === 1, fy = scene % 4 >= 2;
  const rect = Skia.XYWHRect(x, y, w, h), p = Skia.Paint();
  p.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, y), Skia.Point(0, y + h), [hslColor(top), hslColor(top), hslColor(floor)], [0, 0.55, 1], TileMode.Clamp));
  c.drawRect(rect, p);
  STAGE_BLOBS.forEach(([bx, by, br], i) => { // soft light, no edges: each fades to nothing
    const dx = 0.04 * Math.sin(t * 0.35 + i * 2.1), dy = 0.03 * Math.cos(t * 0.27 + i * 1.3), q = Skia.Paint();
    q.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(x + ((fx ? 1 - bx : bx) + dx) * w, y + ((fy ? 1 - by : by) + dy) * h), br * big, [hslColor(blobs[i]), hslColor(blobs[i], 0)], null, TileMode.Clamp));
    q.setAlphaf(calm ? 0.8 : 0.55);
    c.drawRect(rect, q);
  });
  if (calm) return;
  const cx = x + w / 2, cy = y + h * 0.55, haze = Skia.Paint(); // a white haze where the card sits (night: a faint glow of the accent)
  haze.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(cx, cy), big * 0.42, dark ? [hexA(glow, 0.16), hexA(glow, 0)] : [Skia.Color("rgba(255,255,255,0.75)"), Skia.Color("rgba(255,255,255,0)")], null, TileMode.Clamp));
  c.drawRect(rect, haze);
  const ink = Skia.Paint(); ink.setAntiAlias(true); ink.setStyle(PaintStyle.Stroke); ink.setColor(hexA(glow, 0.28)); ink.setStrokeWidth(Math.max(1.2, big / 700)); ink.setStrokeCap(StrokeCap.Round);
  ink.setPathEffect(Skia.PathEffect.MakeDash([big / 110, big / 110], 0));
  for (const d of STAGE_DOODLES) {
    const q = d.map(([px, py]) => [x + (fx ? 1 - px : px) * w, y + py * h]), b = Skia.PathBuilder.Make();
    b.moveTo(q[0][0], q[0][1]); b.cubicTo(q[1][0], q[1][1], q[2][0], q[2][1], q[3][0], q[3][1]); b.cubicTo(q[4][0], q[4][1], q[5][0], q[5][1], q[6][0], q[6][1]);
    c.drawPath(b.build(), ink);
  }
}
