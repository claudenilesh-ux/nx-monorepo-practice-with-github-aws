// V3.06 stage 1: a Creative story played as one clip. The camera pushes in, pulls back and travels into the next scene,
// a flat world in the story's own colours moves behind it at its own speed, and captions are short phrases. A film is a
// clip only when its story says so (`board.clip` in the header), so older stories play exactly as before. Web, MP4 and
// iPhone all draw with drawClip, so they cannot differ. Pure: the same film and time always give the same picture.
import { channels, hex, isDark, mixed } from "./colour";
import { drawEl, drawFlow, enterSeconds, easeOut, spring, type El, type Pen, type Surface } from "./elements";
import { drawStage, stageFocus, stageGround, type StageAnim } from "./stage-scene";
import type { Clip, Film, Rect } from "./timeline";
export { mixed };

// ---- colours: one palette for each story ----
const hsl = (h: number, s: number, l: number) => { const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n: number) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); return hex([f(0), f(8), f(4)]); };
const lum = (c: string) => { const [r, g, b] = channels(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrastOf = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const LIGHT = "#f7f5f0", DARK = "#1b1a24", DEEP = 0.13;
/** The page's own colour, stronger: the world, the ground and what stands behind an object. Never mixed with the accent, which would turn it grey. */
export const deeper = (paper: string, k: number) => { const c = channels(paper), top = Math.max(...c), dark = isDark(paper); return hex(c.map((v) => (dark ? v + (v + 26) * k * 3.2 : top - (top - v) * (1 + k * 9) - 40 * k))); };
const tint = (paper: string) => deeper(paper, DEEP);
export const inkOn = (paper: string) => (isDark(paper) ? LIGHT : DARK);
/** The page colour and the accent of a scene. seed: the story's; night: the scene that turns the colours round. */
export function clipPalette(seed: number, night: boolean): { paper: string; glow: string } {
  const hue = (seed * 47) % 360, turn = [165, 195, 140, 215, 30][seed % 5], dark = (seed % 3 === 2) !== night;
  const paper = dark ? hsl(hue, 0.42, 0.13) : hsl(hue, 0.62, 0.925);
  let l = dark ? 0.6 : 0.48, glow = hsl((hue + turn) % 360, 0.78, l);
  while (contrastOf(glow, tint(paper)) < 4.5 && l > 0.1 && l < 0.95) glow = hsl((hue + turn) % 360, 0.78, (l += dark ? 0.02 : -0.02)); // readable on the page and on the ground
  return { paper, glow };
}

// ---- captions: short phrases ----
export type Phrase = { words: string[]; hot: number; start: number; end: number }; // hot: the word in the accent colour (-1: none)
export const PHRASE_WORDS = 7;
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const PLAIN = new Set("about after again because before being could every first their there these thing things those through under until where which while whose would should still other another without really".split(" "));
/** A spoken sentence cut into phrases of at most 7 words, each for its share of the sentence. accent: the scene's own key words. */
export function phrasesOf(c: Clip, accent: ReadonlySet<string> = new Set(), hold = 0): Phrase[] {
  const words = c.text.split(/\s+/).filter(Boolean), rows: string[][] = [[]];
  words.forEach((w, i) => {
    const row = rows[rows.length - 1], left = words.length - i;
    const full = row.length >= PHRASE_WORDS || (row.length >= 3 && [...row, w].join(" ").length > 34 && left > 1), pause = row.length >= 2 && /[.,;:!?…]$/.test(row[row.length - 1]);
    if (row.length && (full || pause)) rows.push([w]); else row.push(w);
  });
  const share = rows.map((r) => r.reduce((n, w) => n + w.length + 2, 0)), all = share.reduce((a, b) => a + b, 0) || 1;
  let t = c.start;
  return rows.filter((r) => r.length).map((r, i) => {
    const start = t; t += ((c.end - c.start) * share[i]) / all;
    let hot = r.findIndex((w) => accent.has(norm(w)));
    if (hot < 0) hot = r.reduce((best, w, k) => (norm(w).length >= 5 && !PLAIN.has(norm(w)) && norm(w).length > (best < 0 ? 0 : norm(r[best]).length) ? k : best), -1);
    return { words: r, hot, start, end: i === rows.length - 1 ? t + hold : t };
  });
}

// ---- the plan: what a film's clip needs, worked out once ----
type Pose = { cx: number; cy: number; z: number }; // the page point in the middle of the frame, and the zoom (1: the whole page)
type Key = Pose & { at: number };
export type Join = "into" | "pull" | "left" | "right" | "up";
type Run = { els: El[]; done: number; word: boolean }; // shapes in a row that stand still once they have all arrived (done): the phone records them once and replays them
type SceneOf = { page: number; at: number; end: number; thing?: Rect; keys: Key[]; join: Join; els: El[]; group: Set<El>; from: Map<El, number>; runs: Map<El, Run>; paper: string; glow: string; stage?: StageAnim; ground: string }; // stage: the scene plays in a place, which fills the page; ground: what the captions stand on
export type ClipPlan = { scenes: SceneOf[]; phrases: Phrase[] };
export const JOIN = 1; // seconds the camera takes from one scene into the next
const IN = 0.8; // seconds an object takes to arrive
const TRAVEL = 1.3; // seconds between two views of one scene
const plans = new WeakMap<Film, ClipPlan>();
const SHOWN = ["laser", "floorplan", "shoe", "stairs"]; // the things a story has only to show them
const staged = (e: El) => (e.anim?.kind === "stage" ? e.anim : undefined);
const ofEl = (e: El) => (e as { of?: string[] }).of;
const bounds = (els: El[]): Rect | undefined => { if (!els.length) return undefined; const x = Math.min(...els.map((e) => e.x)), y = Math.min(...els.map((e) => e.y)); return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y }; };

export function clipPlan(f: Film): ClipPlan {
  let plan = plans.get(f);
  if (plan) return plan;
  const scenes: SceneOf[] = [];
  f.shots.forEach((s, i) => {
    const page = Math.max(0, f.pages.findIndex((p) => p.x === s.rect.x && p.y === s.rect.y)), p = f.pages[page], end = f.shots[i + 1]?.at ?? f.duration, L = end - s.at;
    const els = f.els.filter((e) => { const cx = e.x + e.w / 2, cy = e.y + e.h / 2; return cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h; });
    const things = els.filter((e) => ofEl(e)?.[2] === "pic" || (e.type === "anim" && !staged(e))), stage = els.map(staged).find((x) => x), focus = stage && stageFocus(stage, p), drawn = bounds(things), both = drawn && focus && stage.place !== "phone" ? bounds([...things, focus as El]) : undefined, thing = both ?? drawn ?? focus; // a person beside the drawing, or a long animal, is never cut by a close view
    const whole: Pose = { cx: p.x + p.w / 2, cy: p.y + p.h / 2, z: 1 };
    const drawing = !!stage || things.some((e) => e.type !== "anim"); // a drawing may fill the frame and more; a diagram has words, so it is never cut
    const shows = !drawn && !!stage?.props.length && stage.who.some((w) => w.act === "point" && (w.is || SHOWN.includes(stage.props[0]))); // somebody pointing at the thing the words are about: it stays in view
    const near = (more: number, dx: number): Pose => { if (!thing) return { ...whole, z: 1.04 }; if (shows) return { ...whole, z: more > 1.1 ? 1.12 : 1.06 }; const fit = Math.min((p.w * (drawing ? 1.02 : 0.9)) / thing.w, (p.h * 0.74) / thing.h); let z = drawing ? Math.min(1.75, Math.max(1.14, fit)) * more : (fit < 1.1 ? 1.04 : Math.min(1.5, fit)); if (!drawing) dx = 0; const long = !both && stage?.who.some((w) => w.four); if (both || long) { dx = 0; z = Math.min(z, Math.max(long ? 1 : 1.05, (p.w * (more > 1.1 && !long ? 1 : 0.94)) / thing.w)); } return { z, cx: thing.x + thing.w * (0.5 + dx), cy: thing.y + thing.h / 2 + (0.05 * p.h) / z }; };
    // the views: whole, close, a detail, whole ... never the same one for more than 4 s, and whole again before the scene ends
    const foot = Math.min(...els.filter((e) => ofEl(e)?.[1] === "footer").map((e) => f.born.get(e.id) ?? Infinity)); // the closing line is read on the whole page
    const keys: Key[] = [{ ...whole, at: s.at }], last = Math.min(L - 1.6, foot - s.at - 0.4), side = i % 2 ? 1 : -1;
    if (last >= 2.4) { const room = last - 2, n = Math.max(1, Math.round(room / 3.4)), views = [near(1, 0), near(1.16, 0.1 * side), whole, near(1.08, -0.1 * side)]; for (let k = 0; k < n; k++) keys.push({ ...views[k % 4], at: s.at + 2 + (room * k) / n }); keys.push({ ...whole, at: s.at + last }); }
    const was = scenes[i - 1], order: Join[] = ["into", "right", "pull", "up", "left"], start = ((f.clip ?? 0) + i * 2) % 5;
    const join = [0, 1, 2, 3, 4].map((k) => order[(start + k) % 5]).find((j) => (j !== "into" || (was?.thing && (!was.stage || was.group.size || was.stage.place === "phone"))) && (j !== "pull" || (thing && !stage)) && j !== was?.join) ?? "right";
    // the object arrives as one thing; the words follow. Coming out of the last scene's object, or pulling back from this one, it is already there
    const from = new Map<El, number>(), there = i > 0 && (join === "into" || join === "pull"), group = new Set(things);
    let n = 0;
    for (const e of els) { const b = f.born.get(e.id); if (b === undefined) continue; if (b < s.at || b - s.at > 4 || ofEl(e)?.[1] === "footer") from.set(e, b); else if (staged(e)) from.set(e, s.at); else if (group.has(e)) from.set(e, stage || there ? s.at - 1 : s.at + 0.1); else from.set(e, s.at + (e.type === "text" ? 0.35 + 0.07 * n++ : there ? -1 : 0)); }
    const runs = new Map<El, Run>(), wordOf = (e: El) => !!thing && !group.has(e) && e.type === "text" && ofEl(e)?.[1] !== "footer";
    let run: Run | undefined;
    for (const e of els) {
      const b = from.get(e); if (b === undefined || e.move || e.flow || e.type === "anim") { run = undefined; continue; }
      if (!run || run.word !== wordOf(e)) runs.set(e, (run = { els: [], done: 0, word: wordOf(e) }));
      run.els.push(e); run.done = Math.max(run.done, b + (group.has(e) ? IN : e.enter ? enterSeconds(e) : 0.45));
    }
    scenes.push({ page, at: s.at, end, thing, keys, join, els, group, from, runs, paper: p.paper ?? LIGHT, glow: p.glow ?? "#4f46e5", ...(stage && { stage }), ground: stage ? stageGround(stage).ground : tint(p.paper ?? LIGHT) });
  });
  const shown = new Set(scenes.map((s) => norm(s.els.filter((e) => ofEl(e)?.[1] === "footer").map((e) => e.text ?? "").join("")))); // the closing line stands on the page already
  const phrases = f.clips.filter((c) => !shown.has(norm(c.text.replace(/\s/g, "")))).flatMap((c) => {
    const s = scenes.findLast((x) => x.at <= c.start + 0.01) ?? scenes[0];
    return phrasesOf(c, new Set(s.els.filter((e) => e.type === "text" && e.stroke === s.glow).flatMap((e) => (e.text ?? "").split(/\s+/).map(norm)).filter((w) => w.length > 2)), 0.35);
  });
  plans.set(f, (plan = { scenes, phrases }));
  return plan;
}

// ---- the camera ----
const ease = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
const blend = (a: Pose, b: Pose, k: number): Pose => ({ cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, z: a.z * (b.z / a.z) ** k });
const drift = (s: number) => 1 + 0.009 * Math.min(8, Math.max(0, s));
// a scene's own view: it never stands still, every view goes on drifting a little closer
function poseIn(s: SceneOf, t: number): Pose {
  const view = (k: Key): Pose => ({ cx: k.cx, cy: k.cy, z: k.z < 1.1 ? Math.min(1.075, k.z * drift(t - k.at)) : k.z * drift(t - k.at) }); // the whole page stays whole
  let pose = view(s.keys[0]);
  for (const k of s.keys.slice(1)) if (t > k.at) pose = blend(pose, view(k), ease((t - k.at) / TRAVEL));
  return pose;
}
type Layer = Pose & { scene: SceneOf; sx: number; sy: number; alpha: number; hole?: number }; // sx, sy: moved by this share of the frame; hole: seen only inside a circle of this share
/** What is on screen at time t, back to front: one scene, or two while the camera travels between them. */
export function layersAt(f: Film, t: number): Layer[] {
  const { scenes } = clipPlan(f);
  let i = 0; while (i + 1 < scenes.length && scenes[i + 1].at <= t) i++;
  const b = scenes[i], a = scenes[i - 1], still = { sx: 0, sy: 0, alpha: 1 }, here = poseIn(b, t), k = (t - b.at) / JOIN;
  if (!a || k >= 1) return [{ scene: b, ...here, ...still }];
  const there = poseIn(a, t), e = ease(k), to = (s: SceneOf, from: Pose, z: number): Pose => (s.thing ? { cx: s.thing.x + s.thing.w / 2, cy: s.thing.y + s.thing.h / 2, z } : { ...from, z });
  if (b.join === "into") { const h = Math.min(1, Math.max(0, (k - 0.3) / 0.7)); return [{ scene: a, ...blend(there, to(a, there, 6), k * k), ...still }, { scene: b, ...here, z: here.z * (0.5 + 0.5 * easeOut(h)), ...still, hole: h * h }]; }
  if (b.join === "pull") return [{ scene: a, ...blend(there, to(a, there, 1.7), e), ...still }, { scene: b, ...blend(to(b, here, 2.3), here, e), ...still, alpha: Math.min(1, k / 0.4) }];
  const [dx, dy] = b.join === "left" ? [-1, 0] : b.join === "right" ? [1, 0] : [0, 1];
  return [{ scene: a, ...there, ...still, sx: -dx * e, sy: -dy * e }, { scene: b, ...here, ...still, sx: dx * (1 - e), sy: dy * (1 - e) }];
}
/** Where the page on screen sits in a w x h frame: for finding what a tap touches. */
export function clipView(f: Film, t: number, w: number, h: number): { r: Rect; z: number; ox: number; oy: number } {
  const l = layersAt(f, t).at(-1) as Layer, r = f.pages[l.scene.page], z = Math.min(w / r.w, h / r.h) * l.z;
  return { r, z, ox: w / 2 + l.sx * w - l.cx * z, oy: h / 2 + l.sy * h - l.cy * z };
}

// ---- drawing ----
const disc = (ctx: Surface, x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
// the world behind the page: a large soft shape far away, small marks nearer, and the ground the captions stand on
function world(ctx: Surface, l: Layer, r: Rect, w: number, h: number, seed: number, t: number) {
  const { paper, glow, page } = l.scene, big = Math.max(w, h), rnd = (n: number) => { const x = Math.sin((seed % 997) * 12.9 + page * 78.2 + n * 37.7) * 43758.5; return x - Math.floor(x); };
  const layer = (depth: number, draw: () => void) => { const z = 1 + (l.z - 1) * depth, k = Math.min(w / r.w, h / r.h); ctx.save(); ctx.translate(w / 2 + l.sx * w - (l.cx - r.x - r.w / 2) * k * z * depth, h / 2 + l.sy * h - (l.cy - r.y - r.h / 2) * k * z * depth); ctx.scale(z, z); ctx.translate(-w / 2, -h / 2); draw(); ctx.restore(); };
  layer(0.25, () => disc(ctx, w * (0.15 + 0.7 * rnd(1)), h * (0.18 + 0.3 * rnd(2)), big * (0.24 + 0.14 * rnd(3)), deeper(paper, 0.05)));
  layer(0.5, () => { for (let i = 0; i < 9; i++) disc(ctx, w * rnd(10 + i), h * (0.05 + 0.66 * rnd(20 + i)) + Math.sin(t * 0.7 + i * 2) * big * 0.006, big * (0.003 + 0.005 * rnd(30 + i)), mixed(paper, glow, 0.28)); });
  layer(0.7, () => { // wider than the frame, so no edge shows when the camera travels
    const y = h * (0.8 + 0.03 * rnd(4)), lift = h * (0.02 + 0.05 * rnd(5)) * (rnd(6) > 0.5 ? 1 : -1);
    ctx.fillStyle = tint(paper); ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(w * 0.5, y - lift * 2, w * 2, y); ctx.lineTo(w * 2, h * 2.5); ctx.lineTo(-w, h * 2.5); ctx.closePath(); ctx.fill();
  });
}
const fullRect = (ctx: Surface, w: number, h: number) => { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); };
// one shape at time t (done: everything has arrived)
function shape(ctx: Surface, e: El, pen: Pen, b: number, t: number) {
  const k = Math.min(1, Math.max(0, (t - b) / (e.enter ? enterSeconds(e) : 0.45)));
  if (k > 0) drawEl(ctx, e, pen, e.enter ? k : easeOut(k), t - b);
  if (k >= 1) drawFlow(ctx, e, t);
}
function scenePart(ctx: Surface, l: Layer, r: Rect, w: number, h: number, pen: Pen, t: number) {
  const z = Math.min(w / r.w, h / r.h) * l.z, { group, from, thing } = l.scene;
  ctx.save(); if (l.scene.stage) { const x = l.sx * w, y = l.sy * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.clip(); } // a place ends at the edge of its own frame, also while the camera travels to the next
  ctx.translate(w / 2 + l.sx * w, h / 2 + l.sy * h); ctx.scale(z, z); ctx.translate(-l.cx, -l.cy);
  const read = 1 - Math.min(1, Math.max(0, (l.z - 1.08) / 0.04)); // close to the object its words make room, so none is ever cut at the edge
  const { els, runs } = l.scene;
  for (let i = 0; i < els.length; i++) {
    const e = els[i], run = ctx.still && ctx.globalAlpha === 1 ? runs.get(e) : undefined;
    if (run && t >= run.done && (!run.word || read >= 1)) { ctx.still?.(run, () => run.els.forEach((x) => drawEl(ctx, x, pen, 1, 0))); i += run.els.length - 1; continue; }
    const b = from.get(e); if (b === undefined || b > t) continue;
    if (staged(e)) { drawStage(ctx, pen, staged(e) as StageAnim, r, t - b, thing && l.scene.stage?.place !== "phone" ? read : 1); continue; }
    if (!group.has(e) || !thing) { const word = !!thing && e.type === "text" && ofEl(e)?.[1] !== "footer"; if (word && read <= 0) continue; ctx.save(); if (word) ctx.globalAlpha *= read; shape(ctx, e, pen, b, t); ctx.restore(); continue; }
    const p = Math.min(1, (t - b) / IN), s = p < 1 ? 0.72 + 0.28 * spring(p) : 1, cx = thing.x + thing.w / 2, cy = thing.y + thing.h / 2; // the parts of an object come in together, about its middle
    ctx.save(); if (p < 1) { ctx.globalAlpha *= Math.min(1, p * 5); ctx.translate(cx * (1 - s), cy * (1 - s)); ctx.scale(s, s); }
    drawEl(ctx, e, pen, 1, Math.max(0, t - b)); ctx.restore();
  }
  ctx.restore();
}
function caption(ctx: Surface, p: Phrase, s: SceneOf, w: number, h: number, pen: Pen, t: number) {
  const k = Math.min(w, h) / 1080, ground = s.ground, y0 = h * 0.74, ink = inkOn(s.paper);
  const fade = ctx.createLinearGradient(0, y0, 0, h * 0.83), [r, g, b] = channels(ground);
  fade.addColorStop(0, `rgba(${r},${g},${b},0)`); fade.addColorStop(1, `rgba(${r},${g},${b},0.96)`); // whatever the camera brings behind the words, they stay readable
  ctx.fillStyle = fade; ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(w, y0); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  let size = 62 * k; const font = () => { ctx.font = `800 ${size}px ${pen.fonts.sans}`; }, wide = (ws: string[]) => ws.reduce((n, x) => n + ctx.measureText(x).width, 0) + (ws.length - 1) * size * 0.28;
  font();
  let rows = [p.words], from = [0];
  if (wide(p.words) > w * 0.86) { const cut = p.words.reduce((best, _, i) => (i && Math.abs(wide(p.words.slice(0, i)) - wide(p.words.slice(i))) < Math.abs(wide(p.words.slice(0, best)) - wide(p.words.slice(best))) ? i : best), 1); rows = [p.words.slice(0, cut), p.words.slice(cut)].filter((x) => x.length); from = [0, cut]; }
  const most = Math.max(...rows.map(wide)); if (most > w * 0.9) { size *= (w * 0.9) / most; font(); }
  const pop = easeOut(Math.min(1, (t - p.start) / 0.18 + 0.15)), line = size * 1.2, mid = h * 0.895;
  ctx.save(); ctx.globalAlpha *= pop; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  rows.forEach((row, n) => { let x = w / 2 - wide(row) / 2; const y = mid + (n - (rows.length - 1) / 2) * line + (1 - pop) * size * 0.35; row.forEach((word, i) => { ctx.fillStyle = from[n] + i === p.hot ? s.glow : ink; ctx.fillText(word, x, y); x += ctx.measureText(word).width + size * 0.28; }); });
  ctx.restore();
}
/** One frame of a clip story on a w x h surface whose transform is already set. */
export function drawClip(ctx: Surface, f: Film, t: number, w: number, h: number, pen: Pen, captions: boolean) {
  const layers = layersAt(f, t), top = layers[layers.length - 1], a = layers[0], sliding = layers.length > 1 && (!!top.sx || !!top.sy);
  const seed = f.clip ?? 0, share = sliding ? 1 - Math.abs(top.sx + top.sy) : 0, rect = (l: Layer) => f.pages[l.scene.page];
  ctx.save(); fullRect(ctx, w, h); ctx.clip();
  if (sliding) { ctx.fillStyle = mixed(a.scene.paper, top.scene.paper, share); fullRect(ctx, w, h); ctx.fill(); } // two scenes of one world: its colour turns while the camera travels
  for (const l of layers) {
    if (l.alpha <= 0 || l.hole === 0) continue;
    ctx.save();
    if (l.hole !== undefined) { ctx.beginPath(); ctx.arc(w / 2, h / 2, (Math.hypot(w, h) / 2) * l.hole, 0, Math.PI * 2); ctx.clip(); }
    if (l.alpha < 1) ctx.globalAlpha *= l.alpha;
    if (!sliding) { ctx.fillStyle = l.scene.paper; fullRect(ctx, w, h); ctx.fill(); }
    if (l.scene.stage) { scenePart(ctx, l, rect(l), w, h, pen, t); ctx.restore(); continue; }
    ctx.save(); if (sliding) ctx.globalAlpha *= l === top ? share : 1 - share; world(ctx, l, rect(l), w, h, seed, t); ctx.restore();
    scenePart(ctx, l, rect(l), w, h, pen, t);
    ctx.restore();
  }
  const say = captions ? clipPlan(f).phrases.find((p) => p.start <= t && t < p.end) : undefined;
  if (say) caption(ctx, say, top.scene, w, h, pen, t);
  ctx.restore();
}
/** A scene as a finished picture (storyboard, PNG, PDF): the whole page, everything arrived. */
export function drawClipPage(ctx: Surface, f: Film, page: number, w: number, h: number, pen: Pen) {
  const s = clipPlan(f).scenes.find((x) => x.page === page), r = f.pages[page]; if (!s) return;
  const l: Layer = { scene: { ...s, from: new Map([...s.from.keys()].map((e) => [e, 0])) }, cx: r.x + r.w / 2, cy: r.y + r.h / 2, z: 1, sx: 0, sy: 0, alpha: 1 };
  ctx.save(); fullRect(ctx, w, h); ctx.clip(); ctx.fillStyle = s.paper; ctx.fill(); world(ctx, l, r, w, h, f.clip ?? 0, 0); scenePart(ctx, l, r, w, h, pen, Math.max(5, f.duration)); ctx.restore();
}
