// Code Reel scenes (from a developer reel): off-white paper, monospace everywhere, one scene per step. A scene is a small
// spaced-caps kicker, a big mono headline with one phrase in bold green, and one widget (a big number, a terminal, a
// folder tree, agent cards, a flow chart, eval bars, a checklist, a repo card, a "live" pill, stacked words or code).
// The AI only writes words and picks the widget; every size and position is decided here. Each widget is laid out
// around (0, 0) at its natural size, then scaled into the room left under the headline.
import { at, type Icon } from "./shapes";
import { cleanAnim, type Anim } from "./anim";
import type { StageAsk } from "./stage-scene";
import type { PicPart } from "./board";

export const REEL = { paper: "#f2f1ed", ink: "#1d1d1f", muted: "#8b8b8b", green: "#1f7a3a", blue: "#1f6fd1", purple: "#7b4fd0", red: "#d33a3a", amber: "#d6a21e", card: "#ffffff", edge: "#e2e0da" };
const CYCLE = [REEL.blue, REEL.purple, REEL.red, REEL.green, REEL.amber];
const EM = 0.6; // mono letter width in em

type Row = { name: string; status?: string; state?: "done" | "working" | "waiting" };
export type Widget =
  | { kind: "number"; value: string; label?: string; star?: boolean }
  | { kind: "terminal"; lines: string[] }
  | { kind: "tree"; lines: string[] }
  | { kind: "agents"; rows: Row[]; note?: string }
  | { kind: "flow"; steps: string[][]; hi?: number }
  | { kind: "progress"; title?: string; rows: { label: string; pct: number }[] }
  | { kind: "checklist"; title?: string; rows: { text: string; done: boolean }[] }
  | { kind: "link"; title: string; sub?: string; cta?: string }
  | { kind: "live"; url: string }
  | { kind: "words"; words: string[] }
  | { kind: "code"; title?: string; lang?: string; lines: string[] };
// Creative scenes (motion-graphics storyboard): the stage behind each scene. glow: the light and the accent words;
// paper: a dark stage (light words on it). The AI picks a name; two that alternate keep a video to two accent colours
export const BACKGROUNDS = {
  lilac: { glow: "#7048e8" }, peach: { glow: "#e8590c" }, mint: { glow: "#0ca678" }, sky: { glow: "#1c7ed6" }, rose: { glow: "#d6336c" }, lemon: { glow: "#c99700" },
  navy: { glow: "#74c0fc", paper: "#0e1630" }, charcoal: { glow: "#ffa94d", paper: "#18181c" },
} as const satisfies Record<string, { glow: string; paper?: string }>;
export type Background = keyof typeof BACKGROUNDS;
export type Scene = { kicker?: string; head: string; green?: string; widget?: Widget; anim?: Anim; bg?: Background; idea?: string; pic?: PicPart[]; lay?: number; again?: string; stage?: StageAsk }; // from anim on: Creative only. idea, pic: what to draw and its drawing; lay: how a clip arranges the scene (clip-scene.ts); again: the earlier scene whose object comes back
export const WIDGETS = ["number", "terminal", "tree", "agents", "flow", "progress", "checklist", "link", "live", "words", "code"] as const;

// ---- checking what the AI sent ----
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const clip = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max).replace(/[\ud800-\udbff]$/, "") : ""); // never half an emoji
const list = <T>(v: unknown, n: number, f: (x: unknown) => T | undefined) => (Array.isArray(v) ? v.slice(0, n).map(f).filter((x): x is T => x !== undefined && x !== "") : []);
const word = (max: number) => (x: unknown) => clip(x, max) || undefined;
// code lines keep their indentation; `code` cleans them (board.ts), so the window is drawn the same as a code item
export function cleanScene(r: Obj, codeLines: (v: unknown) => string[]): Scene | null {
  const head = clip(r.head ?? r.title, 48);
  if (!head) return null;
  const kicker = clip(r.kicker, 32), green = clip(r.green, 40), w = obj(r.widget), kind = w.kind ?? (w.value !== undefined ? "number" : undefined); // a number card sent without its kind left the scene empty
  let widget: Widget | undefined;
  if (kind === "number") { const value = clip(w.value, 10); if (value) widget = { kind, value, ...(clip(w.label, 24) && { label: clip(w.label, 24) }), ...(w.star === true && { star: true }) }; }
  else if (kind === "terminal" || kind === "tree") { const lines = list(w.lines, kind === "tree" ? 6 : 5, word(44)); if (lines.length) widget = { kind, lines }; }
  else if (kind === "agents") {
    const rows = list(w.rows, 4, (x) => { const o = obj(x), name = clip(o.name, 22); return name ? { name, ...(clip(o.status, 28) && { status: clip(o.status, 28) }), ...((o.state === "done" || o.state === "working" || o.state === "waiting") && { state: o.state }) } as Row : undefined; });
    if (rows.length) widget = { kind, rows, ...(clip(w.note, 24) && { note: clip(w.note, 24) }) };
  } else if (kind === "flow") {
    const steps = list(w.steps, 5, (x) => { const row = list(Array.isArray(x) ? x : String(x ?? "").split("|"), 3, word(30)); return row.length ? row : undefined; });
    const hi = Number(w.hi);
    if (steps.length >= 2) widget = { kind, steps, ...(Number.isInteger(hi) && hi >= 0 && hi < steps.length && { hi }) };
  } else if (kind === "progress") {
    const rows = list(w.rows, 4, (x) => { const o = obj(x), label = clip(o.label, 18); return label ? { label, pct: Math.max(0, Math.min(100, Math.round(Number(o.pct) || 0))) } : undefined; });
    if (rows.length) widget = { kind, rows, ...(clip(w.title, 24) && { title: clip(w.title, 24) }) };
  } else if (kind === "checklist") {
    const rows = list(w.rows, 5, (x) => { const o = obj(x), text = clip(o.text ?? x, 30); return text ? { text, done: o.done !== false } : undefined; });
    if (rows.length) widget = { kind, rows, ...(clip(w.title, 24) && { title: clip(w.title, 24) }) };
  } else if (kind === "link") { const title = clip(w.title, 40); if (title) widget = { kind, title, ...(clip(w.sub, 40) && { sub: clip(w.sub, 40) }), ...(clip(w.cta, 30) && { cta: clip(w.cta, 30) }) }; }
  else if (kind === "live") { const url = clip(w.url, 36); if (url) widget = { kind, url }; }
  else if (kind === "words") { const words = list(w.words, 5, word(24)); if (words.length) widget = { kind, words }; }
  else if (kind === "code") { const lines = codeLines(w.lines).slice(0, 12); while (lines.length && !lines.at(-1)) lines.pop(); if (lines.some(Boolean)) widget = { kind, lines, ...(clip(w.title, 30) && { title: clip(w.title, 30) }), ...(clip(w.lang, 10) && { lang: clip(w.lang, 10).toLowerCase() }) }; }
  const anim = cleanAnim(r.anim), bg = typeof r.bg === "string" && Object.hasOwn(BACKGROUNDS, r.bg) ? (r.bg as Background) : undefined;
  return { head, ...(kicker && { kicker }), ...(green && { green }), ...(widget && { widget }), ...(anim && { anim }), ...(bg && { bg }) };
}

// ---- drawing pieces (local coordinates) ----
// mono text: centred on x unless left
const t = (s: string, x: number, y: number, size: number, color = REEL.ink, o: { left?: boolean; bold?: boolean; max?: number } = {}): Icon => {
  const sz = Math.min(size, o.max ? o.max / (Math.max(1, s.length) * EM) : size), w = s.length * sz * EM;
  return at([{ d: `M${o.left ? 0 : -w / 2} 0 h${Math.max(1, w)}`, text: s, size: sz, color, left: !!o.left, mono: true, ...(o.bold && { bold: true }) }], x, y);
};
const round = (w: number, h: number, r: number) => `M${-w / 2 + r} ${-h / 2} H${w / 2 - r} Q${w / 2} ${-h / 2} ${w / 2} ${-h / 2 + r} V${h / 2 - r} Q${w / 2} ${h / 2} ${w / 2 - r} ${h / 2} H${-w / 2 + r} Q${-w / 2} ${h / 2} ${-w / 2} ${h / 2 - r} V${-h / 2 + r} Q${-w / 2} ${-h / 2} ${-w / 2 + r} ${-h / 2} Z`;
const card = (x: number, y: number, w: number, h: number, line = REEL.edge, fill = REEL.card, r = 10): Icon => at([{ d: round(w, h, r), color: line, fill }], x, y);
const dot = (x: number, y: number, r: number, color: string, fill = color): Icon => at([{ d: `M${-r} 0 a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`, color, fill }], x, y);
// a connector: an arrow with data dots moving along it (the renderer animates flow parts)
const arrow = (x1: number, y1: number, x2: number, y2: number, color = "#9a9a9a"): Icon => at([{ d: `M${x1} ${y1} L${x2} ${y2}`, color, flow: true }], 0, 0);
const folder = (x: number, y: number, k = 1): Icon => at([{ d: `M${-11 * k} ${-7 * k} h${8 * k} l${3 * k} ${3 * k} h${11 * k} v${11 * k} h${-22 * k} Z`, color: "#4a9be8", fill: "#5aa7f0" }], x, y);
const spaced = (s: string) => s.toUpperCase().split("").join(" ");

type Built = { icons: Icon[]; w: number; h: number }; // icons around (0, 0); w, h: natural size
function widget(wd: Widget, code: (lines: string[], title: string | undefined, lang: string | undefined, w: number, h: number) => Icon[]): Built {
  const icons: Icon[] = [];
  switch (wd.kind) {
    case "number": {
      const vs = 120, w = Math.max(wd.value.length * vs * EM, (wd.label?.length ?? 0) * 2 * 16 * EM), top = wd.star ? -150 : -70;
      if (wd.star) icons.push(at([{ d: "M0 -34 L10 -11 L34 -10 L15 5 L21 30 L0 16 L-21 30 L-15 5 L-34 -10 L-10 -11 Z", color: REEL.amber, fill: REEL.amber }], 0, -105));
      icons.push(t(wd.value, 0, 40, vs));
      if (wd.label) icons.push(t(spaced(wd.label), 0, 90, 16, REEL.muted, { bold: true }));
      return { icons, w, h: (wd.label ? 110 : 80) - top };
    }
    case "terminal": case "tree": {
      const size = 22, step = 40, n = wd.lines.length, rows = wd.lines.map((l) => (wd.kind === "terminal" && !l.startsWith("$") ? `$ ${l}` : l));
      const indent = wd.kind === "tree" ? 26 : 0, w = Math.max(...rows.map((l, i) => i * indent + (indent ? 34 : 0) + l.length * size * EM)), left = -w / 2;
      rows.forEach((l, i) => {
        const y = -((n - 1) * step) / 2 + i * step, x = left + i * indent, last = i === n - 1;
        if (indent) icons.push(folder(x + 11, y - 7));
        icons.push(t(l, x + (indent ? 32 : 0), y, size, wd.kind === "terminal" && last ? REEL.green : REEL.ink, { left: true, bold: wd.kind === "tree" && last }));
      });
      return { icons, w, h: n * step };
    }
    case "agents": {
      const cw = 480, ch = 76, gap = 18, n = wd.rows.length, h = n * ch + (n - 1) * gap + (wd.note ? 70 : 0);
      wd.rows.forEach((r, i) => {
        const y = -h / 2 + ch / 2 + i * (ch + gap), c = CYCLE[i % CYCLE.length], state = r.state ?? "working", on = state !== "waiting";
        icons.push(card(0, y, cw, ch, on ? c : REEL.edge), dot(-cw / 2 + 36, y, 17, c), dot(-cw / 2 + 30, y - 2, 2.6, "#fff"), dot(-cw / 2 + 42, y - 2, 2.6, "#fff"),
          t(r.name, -cw / 2 + 66, y - 4, 19, REEL.ink, { left: true, bold: true, max: cw - 130 }));
        if (r.status) icons.push(t(r.status, -cw / 2 + 66, y + 20, 14, on ? c : REEL.muted, { left: true, max: cw - 130 }));
        if (state === "done") icons.push(dot(cw / 2 - 30, y, 11, c), at([{ d: "M-5 0 l3.5 4 l7 -8", color: "#fff" }], cw / 2 - 30, y));
      });
      if (wd.note) { const y = h / 2 - 22, nw = Math.max(220, wd.note.length * 16 * EM + 60); icons.push(card(0, y, nw, 40, REEL.red, REEL.red, 20), t(wd.note, 0, y + 6, 16, "#fff", { bold: true })); }
      return { icons, w: cw, h };
    }
    case "flow": {
      const nw = 170, nh = 58, gapY = 70, gapX = 24, rows = wd.steps.length, h = rows * nh + (rows - 1) * gapY;
      const w = Math.max(...wd.steps.map((r) => r.length * nw + (r.length - 1) * gapX));
      const centres = wd.steps.map((r, i) => r.map((_, j) => [(j - (r.length - 1) / 2) * (nw + gapX), -h / 2 + nh / 2 + i * (nh + gapY)] as [number, number]));
      centres.slice(1).forEach((row, i) => row.forEach(([x2, y2]) => centres[i].forEach(([x1, y1]) => { // every node to every node of the next row
        icons.push(arrow(x1, y1 + nh / 2 + 4, x2, y2 - nh / 2 - 6));
      })));
      wd.steps.forEach((r, i) => r.forEach((s, j) => {
        const [x, y] = centres[i][j], [name, sub] = s.split(":").map((p) => p.trim()), hi = wd.hi === i, c = r.length > 1 ? CYCLE[j % CYCLE.length] : REEL.ink;
        icons.push(card(x, y, nw, nh, hi ? REEL.green : c, hi ? REEL.green : REEL.card, 8), t(name, x, y + (sub ? 0 : 6), 17, hi ? "#fff" : REEL.ink, { bold: true, max: nw - 16 }));
        if (sub) icons.push(t(sub, x, y + 18, 12, hi ? "#e7f3ea" : REEL.muted, { max: nw - 16 }));
      }));
      return { icons, w, h };
    }
    case "progress": case "checklist": {
      const cw = 480, rh = 40, n = wd.rows.length, top = wd.title ? 54 : 26, h = top + n * rh + 10;
      icons.push(card(0, 0, cw, h));
      if (wd.title) icons.push(t(wd.title, -cw / 2 + 24, -h / 2 + 34, 15, REEL.muted, { left: true }));
      if (wd.kind === "progress") wd.rows.forEach((r, i) => {
        const y = -h / 2 + top + rh * (i + 0.5), bx = 10, bw = 150;
        icons.push(t(r.label, -cw / 2 + 24, y + 5, 16, REEL.ink, { left: true, max: 200 }), card(bx + bw / 2, y, bw, 10, "#e4e4e4", "#e4e4e4", 5),
          ...(r.pct > 0 ? [card(bx + (bw * r.pct) / 200, y, Math.max(10, (bw * r.pct) / 100), 10, REEL.green, REEL.green, 5)] : []), t(`${r.pct}%`, cw / 2 - 24 - 4 * 14 * EM, y + 5, 14, REEL.ink, { left: true, bold: true }));
      });
      else wd.rows.forEach((r, i) => {
        const y = -h / 2 + top + rh * (i + 0.5), bx = -cw / 2 + 36;
        icons.push(card(bx, y, 22, 22, r.done ? REEL.green : "#c8c8c8", r.done ? REEL.green : REEL.card, 5), t(r.text, bx + 24, y + 6, 17, r.done ? REEL.ink : REEL.muted, { left: true, max: cw - 90 }));
        if (r.done) icons.push(at([{ d: "M-5 0 l3.5 4 l7 -8", color: "#fff" }], bx, y));
      });
      return { icons, w: cw, h };
    }
    case "link": {
      const cw = 480, ch = wd.sub ? 84 : 64;
      icons.push(card(0, 0, cw, ch, REEL.green), folder(-cw / 2 + 36, 4, 1.2), t(wd.title, -cw / 2 + 64, wd.sub ? -4 : 6, 16, REEL.ink, { left: true, bold: true, max: cw - 90 }));
      if (wd.sub) icons.push(t(wd.sub, -cw / 2 + 64, 20, 13, REEL.muted, { left: true, max: cw - 90 }));
      if (wd.cta) { const s = 14, w = wd.cta.length * s * EM; icons.push(t(wd.cta, cw / 2 - w, ch / 2 + 34, s, REEL.green, { left: true, bold: true })); }
      return { icons, w: cw, h: ch + (wd.cta ? 80 : 0) };
    }
    case "live": {
      const label = `live · ${wd.url}`, w = label.length * 17 * EM + 70;
      icons.push(card(0, 0, w, 54, REEL.green, REEL.card, 8), dot(-w / 2 + 28, 0, 6, REEL.green), t(label, -w / 2 + 46, 6, 17, REEL.ink, { left: true }));
      return { icons, w, h: 54 };
    }
    case "words": {
      const s = 44, step = 70, n = wd.words.length;
      wd.words.forEach((x, i) => icons.push(t(x, 0, -((n - 1) * step) / 2 + i * step + s * 0.35, s, [REEL.green, REEL.blue, REEL.purple, REEL.red, REEL.amber][i % 5], { bold: true })));
      return { icons, w: Math.max(...wd.words.map((x) => x.length * s * EM)), h: n * step };
    }
    case "code": {
      const cols = Math.max(24, ...wd.lines.map((l) => l.length)), w = Math.min(760, cols * 18 * EM + 60), h = 60 + wd.lines.length * 18 * 1.45 + 30;
      return { icons: code(wd.lines, wd.title, wd.lang, w, h), w, h };
    }
  }
}

// the headline in rows of whole words; the green phrase (or, when the model's phrase is not in it, the last word) in bold
function headline(head: string, green: string | undefined, width: number, maxSize: number): { rows: [string, boolean][][]; size: number } {
  let from = green ? head.toLowerCase().indexOf(green.toLowerCase()) : -1, to = from + (green?.length ?? 0);
  if (from < 0) { from = head.lastIndexOf(" ") + 1; to = head.length; }
  for (let size = maxSize; ; size -= 4) {
    const per = Math.floor(width / (size * EM)), rows: [number, number][] = [];
    let start = 0;
    for (const m of head.matchAll(/\S+/g)) { const end = m.index! + m[0].length; if (end - start > per && rows.length < 9 && m.index! > start) { rows.push([start, m.index! - 1]); start = m.index!; } }
    rows.push([start, head.length]);
    if ((rows.length <= 2 && rows.every(([a, b]) => b - a <= per)) || size <= 28) {
      return { size, rows: rows.map(([a, b]) => { // runs of plain and green letters
        const runs: [string, boolean][] = [];
        for (let i = a; i < b; i++) { const g = i >= from && i < to; if (runs.length && runs[runs.length - 1][1] === g) runs[runs.length - 1][0] += head[i]; else runs.push([head[i], g]); }
        return runs;
      }) };
    }
  }
}

// a widget scaled to fit w by h (at most twice its natural size), centred under (x, top)
export function fitWidget(wd: Widget, x: number, top: number, w: number, h: number, code: Parameters<typeof widget>[1]): Icon[] {
  const b = widget(wd, code), k = Math.min(2, h / b.h, w / b.w);
  return b.icons.map((i) => ({ ...i, x: x + i.x * k, y: top + h / 2 + i.y * k, s: i.s * k }));
}

// a scene in its slot (x, y: centre). Returns the icons and the green words, which the captions colour
export function drawScene(s: Scene, x: number, y: number, w: number, h: number, code: Parameters<typeof widget>[1]): { icons: Icon[]; keys: string[] } {
  const top = y - h / 2, out: Icon[] = [];
  let cy = top + h * 0.06;
  if (s.kicker) { out.push(t(spaced(s.kicker), x, cy + 12, 15, REEL.muted, { max: w - 40 })); cy += 50; }
  const big = Math.min(76, h * 0.12, w * 0.09), { rows, size } = headline(s.head, s.green, w * 0.92, big);
  for (const runs of rows) {
    const len = runs.reduce((n, [r]) => n + r.length, 0);
    let cx = x - (len * size * EM) / 2;
    cy += size * 1.12;
    for (const [r, g] of runs) { if (r.trim()) out.push(t(r, cx, cy - size * 0.18, size, g ? REEL.green : REEL.ink, { left: true, bold: g })); cx += r.length * size * EM; }
  }
  const keys = rows.flatMap((runs) => runs.filter(([, g]) => g).flatMap(([r]) => r.toLowerCase().match(/[\p{L}\p{N}+]+/gu) ?? []));
  // scaled into the room left under the headline, never wider than a phone column
  if (s.widget) out.push(...fitWidget(s.widget, x, cy + 36, Math.min(w * 0.86, 820), top + h - 10 - (cy + 36), code));
  return { icons: out, keys };
}
