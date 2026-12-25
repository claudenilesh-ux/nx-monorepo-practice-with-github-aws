// She on the phone: the tree the character engine writes (character-dom.ts) drawn with Skia. Only the SVG and CSS the
// engine uses is understood here; what a part looks like and how she moves stays in the engine file, shared with the web.
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { ClipOp, FilterMode, FontWeight, PaintStyle, Skia, SkiaPictureView, StrokeCap, StrokeJoin, TextAlign, TileMode, type SkCanvas, type SkPaint, type SkPath, type SkPicture, type SkShader } from "@shopify/react-native-skia";
import { CHARACTER_PLACES, placeOf, type CharacterLook, type CharacterPlace } from "@nx-learning/canvas-core";
import { engine, type Actor, type Node } from "./character-dom.ts";
import { bake, useMotion } from "./ui.tsx";

/** The engine's own text, for Export. */
// eslint-disable-next-line @nx/enforce-module-boundaries -- one engine file, shared with the web
export const { source: ENGINE_SOURCE } = require("../../next-app/public/characters/archloom-character.js") as { source: string };

export const VIEW = [-70, 5, 807, 605] as const; // the engine's viewBox
export const newActor = (look: CharacterLook): Actor => { const her = new (engine())(); her.calm = { matches: false }; her.look = look; return her; };
const svgOf = (her: Actor) => her.shadowRoot.children.find((n) => n.tag === "svg")!;

// ---- colours: the variables of the engine's :host and svg rules, read from its own <style> ----
type RGB = [number, number, number];
const rgb = (hex: string): RGB => { const h = hex.slice(1), x = h.length === 3 ? [...h].map((c) => c + c).join("") : h; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as RGB; };
const hexOf = (c: RGB) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
type Vars = Record<string, string>;
function palette(her: Actor): Vars {
  const css = her.shadowRoot.children.find((n) => n.tag === "style")!.text, vars: Vars = {};
  for (const rule of css.matchAll(/(?::host|svg)\{([^}]*)\}/g)) for (const [, k, v] of rule[1].matchAll(/(--[\w-]+):((?:[^;(]|\([^)]*(?:\([^)]*\)[^)]*)*\))+)/g)) {
    const mix = /^color-mix\(in srgb,var\((--[\w-]+)\),(#\w+) (\d+)%\)$/.exec(v);
    if (!mix) { vars[k] = her.vars[k] ?? v; continue; }
    const a = rgb(vars[mix[1]]), b = rgb(mix[2]), t = +mix[3] / 100;
    vars[k] = hexOf(a.map((x, i) => x * (1 - t) + b[i] * t) as RGB);
  }
  return vars;
}
function resolve(value: string, vars: Vars): string { // var(--a,var(--b,#fff))
  const m = /^var\((--[\w-]+)(?:,(.*))?\)$/.exec(value);
  return m ? vars[m[1]] ?? resolve(m[2] ?? "none", vars) : value;
}

// ---- transforms and shapes ----
type M = [number, number, number, number, number, number]; // as SVG's matrix(a b c d e f)
const times = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const back = ([a, b, c, d, e, f]: M, x: number, y: number): [number, number] => { const k = a * d - b * c || 1e-9; return [(d * (x - e) - c * (y - f)) / k, (a * (y - f) - b * (x - e)) / k]; };
function matrix(t: string): M {
  let m: M = [1, 0, 0, 1, 0, 0];
  for (const [, op, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a, b, c] = args.trim().split(/[\s,]+/).map(Number);
    if (op === "translate") m = times(m, [1, 0, 0, 1, a, b ?? 0]);
    else if (op === "scale") m = times(m, [a, 0, 0, b ?? a, 0, 0]);
    else if (op === "rotate") { const r = (a * Math.PI) / 180, s = Math.sin(r), k = Math.cos(r), x = b ?? 0, y = c ?? 0; m = times(m, [k, s, -s, k, x - k * x + s * y, y - s * x - k * y]); }
  }
  return m;
}
const num = (n: Node, k: string, or = 0) => { const v = n.attrs[k]; return v === undefined ? or : +v; };
function shape(n: Node): SkPath | null {
  if (n.tag === "path") return n.attrs.d ? Skia.Path.MakeFromSVGString(n.attrs.d) : null;
  if (n.tag === "rect") { const r = Skia.XYWHRect(num(n, "x"), num(n, "y"), num(n, "width"), num(n, "height")), q = Math.min(num(n, "rx"), r.width / 2, r.height / 2); return q ? Skia.Path.RRect(Skia.RRectXY(r, q, q)) : Skia.Path.Rect(r); }
  if (n.tag === "circle" || n.tag === "ellipse") { const rx = num(n, n.tag === "circle" ? "r" : "rx"), ry = n.tag === "circle" ? rx : num(n, "ry"); return Skia.Path.Oval(Skia.XYWHRect(num(n, "cx") - rx, num(n, "cy") - ry, 2 * rx, 2 * ry)); }
  return null;
}

// ---- one element's look: attributes, then the engine's few class rules, then its style ----
type Ink = { fill: string; fillOpacity: number; stroke: string; width: number; cap: string; join: string };
const PLAIN: Ink = { fill: "#000", fillOpacity: 1, stroke: "none", width: 1, cap: "butt", join: "miter" };
const KEY: Record<string, keyof Ink> = { fill: "fill", "fill-opacity": "fillOpacity", stroke: "stroke", "stroke-width": "width", "stroke-linecap": "cap", "stroke-linejoin": "join" };
function inkOf(n: Node, from: Ink): Ink {
  const own: Record<string, string | number> = {}, put = (k: string, v: string) => { const key = KEY[k]; if (key) own[key] = key === "width" || key === "fillOpacity" ? +v : v; };
  for (const k in KEY) if (n.attrs[k] !== undefined) put(k, n.attrs[k]);
  if (n.hasClass("l")) Object.assign(own, { fill: "none", stroke: "var(--ink)", cap: "round", join: "round" });
  if (n.hasClass("ring")) own.fill = "none";
  for (const rule of (n.attrs.style ?? "").split(";")) { const [k, v] = rule.split(":"); if (v) put(k.trim(), v.trim()); }
  return { ...from, ...own };
}
const hidden = (n: Node) => (n.dataset.v !== undefined && !n.hasClass("on")) || n.id === "mark" || n.tag === "defs" || n.tag === "title";
/** Is this element one of `selectors` ("#id" or "[data-v=x]" or "[data-v^=x]", as CHARACTER_PLACES.glow writes them)? */
const matches = (n: Node, selectors: string) => selectors.split(",").some((q) => q[0] === "#" ? n.id === q.slice(1) : q.includes("^=") ? !!n.dataset.v?.startsWith(q.slice(9, -1)) : n.dataset.v === q.slice(8, -1));

/** Draws one character. Keeps the shapes, the paints and every group that did not change since the last frame. */
export class Painter {
  private shapes = new WeakMap<Node, { rev: number; path: SkPath | null; ink: Ink; m?: M }>();
  private groups = new WeakMap<Node, { key: string; seen: number; picture?: SkPicture }>();
  private paints = new Map<string, SkPaint>();
  private tiles = new Map<string, SkShader>();
  private vars: Vars = {}; private varsKey = -1; private epoch = 0; private glow?: string;
  private defs = new Map<string, Node>();
  private her: Actor; private still: boolean;
  constructor(her: Actor, still = false) {
    this.her = her; this.still = still;
    for (const d of svgOf(her).children.filter((n) => n.tag === "defs")) for (const n of d.children) this.defs.set(n.id, n);
  }
  draw(cv: SkCanvas, place?: CharacterPlace | null) {
    const glow = place ? CHARACTER_PLACES[place].glow : undefined;
    if (this.varsKey !== this.her.rev || glow !== this.glow) { this.vars = palette(this.her); this.varsKey = this.her.rev; this.glow = glow; this.paints.clear(); this.tiles.clear(); this.epoch++; }
    for (const n of svgOf(this.her).children) this.node(cv, n, PLAIN);
  }
  private kept(n: Node, from: Ink) {
    let k = this.shapes.get(n);
    if (!k || k.rev !== n.rev) this.shapes.set(n, k = { rev: n.rev, path: shape(n), ink: inkOf(n, from), m: n.attrs.transform ? matrix(n.attrs.transform) : undefined });
    return k;
  }
  private node(cv: SkCanvas, n: Node, from: Ink) {
    if (hidden(n) || (this.still && n.id === "wave")) return;
    const { path, ink, m } = this.kept(n, from), clip = /^url\(#(.+)\)$/.exec(n.attrs["clip-path"] ?? "")?.[1];
    const lit = !!this.glow && matches(n, this.glow), alpha = num(n, "opacity", 1);
    if (alpha <= 0) return;
    const saves = cv.save();
    if (m) cv.concat([m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1]);
    if (clip) { const shapes = this.defs.get(clip)?.children[0], p = shapes && this.kept(shapes, PLAIN).path; if (p) cv.clipPath(p, ClipOp.Intersect, true); }
    if (lit) { const p = Skia.Paint(); p.setImageFilter(Skia.ImageFilter.MakeDropShadow(0, 0, 4, 4, Skia.Color("#7aa5ff"), Skia.ImageFilter.MakeDropShadow(0, 0, 1.5, 1.5, Skia.Color("#ffffff"), null))); cv.saveLayer(p); }
    if (n.tag === "g") {
      if (alpha < 1) { const p = Skia.Paint(); p.setAlphaf(alpha); cv.saveLayer(p); }
      this.inside(cv, n, ink);
    } else if (n.tag === "text") this.text(cv, n, ink);
    else if (path) this.shape(cv, path, ink, alpha, n);
    cv.restoreToCount(saves);
  }
  /** What is in a group: from its picture when nothing in it changed. */
  private inside(cv: SkCanvas, n: Node, ink: Ink) {
    const all = (to: SkCanvas) => { for (const c of n.children) this.node(to, c, ink); };
    if (n.children.length < 2 && n.children[0]?.tag !== "g") return all(cv);
    const key = `${n.inner}:${this.epoch}`, had = this.groups.get(n);
    if (had?.key !== key) { this.groups.set(n, { key, seen: 1 }); return all(cv); }
    if (!had.picture && had.seen++ > 2) { const rec = Skia.PictureRecorder(); all(rec.beginRecording(Skia.XYWHRect(-400, -400, 1500, 1500))); had.picture = rec.finishRecordingAsPicture(); }
    if (had.picture) cv.drawPicture(had.picture); else all(cv);
  }
  private shape(cv: SkCanvas, path: SkPath, ink: Ink, alpha: number, n: Node) {
    const bar = n.parent?.id === "wave", vars = bar && n.parent ? { ...this.vars, ...n.parent.vars } : this.vars;
    const fill = bar ? "var(--wave,var(--w,#ffd9a0))" : ink.fill;
    if (fill !== "none") cv.drawPath(path, this.paint(fill, alpha * ink.fillOpacity, vars));
    if (ink.stroke !== "none" && ink.width > 0) cv.drawPath(path, this.paint(ink.stroke, alpha, vars, ink));
  }
  private paint(colour: string, alpha: number, vars: Vars, line?: Ink): SkPaint {
    const value = resolve(colour, vars), key = `${value}|${alpha}|${line ? `${line.width},${line.cap},${line.join}` : ""}`, had = this.paints.get(key);
    if (had) return had;
    if (this.paints.size > 300) this.paints.clear(); // the wave's many shades of see-through
    const p = Skia.Paint(), tile = /^url\(#(.+)\)$/.exec(value)?.[1]; p.setAntiAlias(true);
    if (tile) p.setShader(this.tile(tile)); else p.setColor(Skia.Color(value));
    p.setAlphaf(p.getColor()[3] * alpha);
    if (line) { p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(line.width); p.setStrokeCap(line.cap === "round" ? StrokeCap.Round : StrokeCap.Butt); p.setStrokeJoin(line.join === "round" ? StrokeJoin.Round : StrokeJoin.Miter); }
    this.paints.set(key, p);
    return p;
  }
  private tile(id: string): SkShader {
    const had = this.tiles.get(id); if (had) return had;
    const n = this.defs.get(id)!, box = Skia.XYWHRect(0, 0, num(n, "width"), num(n, "height")), rec = Skia.PictureRecorder(), cv = rec.beginRecording(box);
    for (const c of n.children) this.node(cv, c, PLAIN);
    const made = rec.finishRecordingAsPicture().makeShader(TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, undefined, box);
    this.tiles.set(id, made);
    return made;
  }
  /** the words on her sign: centred on x and y, any script the phone has */
  private text(cv: SkCanvas, n: Node, ink: Ink) {
    const size = num(n, "font-size", 38), w = 400;
    const p = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center, maxLines: 1 }).pushStyle({ color: Skia.Color(resolve(ink.fill, this.vars)), fontSize: size, fontFamilies: ["Plus Jakarta Sans", "System"], fontStyle: { weight: FontWeight.ExtraBold } }).addText(n.textContent).build();
    p.layout(w); p.paint(cv, num(n, "x") - w / 2, num(n, "y") - p.getHeight() / 2);
  }

  /** The place of her that is drawn on top at (x, y) of her drawing, as the web's composedPath() finds it. */
  at(x: number, y: number): CharacterPlace | null {
    let found: CharacterPlace | null = null;
    const walk = (n: Node, px: number, py: number, from: Ink, place: CharacterPlace | null) => {
      if (hidden(n) || n.id === "wave") return;
      const { path, ink, m } = this.kept(n, from), [qx, qy] = m ? back(m, px, py) : [px, py];
      const clip = /^url\(#(.+)\)$/.exec(n.attrs["clip-path"] ?? "")?.[1], mask = clip && this.defs.get(clip)?.children[0];
      if (mask && !this.kept(mask, PLAIN).path?.contains(qx, qy)) return;
      const here = placeOf(n.id, n.dataset.v ?? "") ?? place;
      if (path) {
        const line = ink.stroke !== "none" && ink.width > 0 ? Skia.Path.Stroke(path, { width: ink.width, cap: ink.cap === "round" ? StrokeCap.Round : StrokeCap.Butt, join: StrokeJoin.Round }) : null;
        if (((ink.fill !== "none" || n.attrs["pointer-events"] === "all") && path.contains(qx, qy)) || line?.contains(qx, qy)) found = here;
      }
      for (const c of n.children) walk(c, qx, qy, ink, here);
    };
    for (const n of svgOf(this.her).children) walk(n, x, y, PLAIN, null);
    return found;
  }
}

/** Her, alive, `width` wide. `glow` lights up a part; `quiet` leaves out the voice wave. The view reports where it was tapped in her drawing's own numbers. */
export function CharacterView({ her, width, glow, quiet }: { her: Actor; width: number; glow?: CharacterPlace | null; quiet?: boolean }) {
  const { reduceMotion } = useMotion(), k = width / VIEW[2], height = width * VIEW[3] / VIEW[2];
  const painter = useMemo(() => new Painter(her, quiet), [her, quiet]), lit = useRef(glow); lit.current = glow;
  const frame = () => { const rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, width, height)); cv.scale(k, k); cv.translate(-VIEW[0], -VIEW[1]); painter.draw(cv, lit.current); return rec.finishRecordingAsPicture(); };
  const [picture, setPicture] = useState<SkPicture>(), draw = useRef(frame); draw.current = frame;
  useEffect(() => { her.calm = { matches: reduceMotion }; }, [her, reduceMotion]);
  useEffect(() => {
    let raf = 0, last = performance.now();
    const loop = (now: number) => { raf = requestAnimationFrame(loop); her.tick(Math.min(0.05, Math.max(0, now - last) / 1000)); last = now; setPicture(draw.current()); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [her]);
  return <View pointerEvents="none" style={{ width, height }}>{picture && <SkiaPictureView picture={picture} style={{ width, height }} />}</View>;
}

/** A small picture of her with one part changed: drawn once, kept as an image. */
export function characterStill(look: CharacterLook, box: string | undefined, w: number, h: number): string | undefined {
  const [x, y, bw, bh] = box ? box.split(" ").map(Number) : VIEW;
  return bake(`character:${JSON.stringify(look)}:${box}:${w}:${h}`, w, h, (cv) => {
    const her = newActor(look); her.setAttribute("still", ""); her.connectedCallback();
    const k = Math.min(w / bw, h / bh);
    cv.translate((w - bw * k) / 2, (h - bh * k) / 2); cv.scale(k, k); cv.translate(-x, -y);
    new Painter(her, true).draw(cv);
  });
}
