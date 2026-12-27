// The chat answer as rich parts (headings, lists, tables, diagrams, numbers, a simulator, a quiz), the way a good study
// note looks. The answer model writes one part per JSON line; cleanPart checks and clips each one, so a renderer (web or
// React Native) can trust every field. Platform-free.
import { cleanDemo, demoText, type Demo } from "./demo";
import { cleanSteps, stepsText, type StepCard } from "./steps";

export type Tone = "blue" | "green" | "amber" | "red" | "violet";
export type Node = { t: string; s?: string; icon?: string; tone?: Tone };
export type Part =
  | { kind: "h"; text: string }                                             // a section heading
  | { kind: "p"; text: string }                                             // a short paragraph; **bold** and `code` inside
  | { kind: "list"; items: string[]; ordered: boolean }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "flow"; title?: string; rows: { nodes: Node[]; via?: string }[] } // rows top to bottom; via: the label on the arrow to the next row
  | { kind: "bars"; title?: string; sub?: string; unit: string; rows: { label: string; value: number; tone?: Tone }[]; stats: { label: string; value: string }[]; note?: string }
  | { kind: "cards"; items: Node[] }
  | { kind: "sim"; title: string; intro?: string; nodes: Node[]; runs: { label: string; path: number[]; result: string; tone?: Tone }[] } // each press plays the next run; the last repeats
  | { kind: "demo"; demo: Demo }                                            // AC.03: an interactive demo or a free diagram, checked by cleanDemo
  | { kind: "steps"; card: StepCard }                                      // AC.04: a coding problem, run and shown one step at a time
  | { kind: "quiz"; q: string; options: string[]; answer: number; why?: string }
  | { kind: "code"; lang: string; lines: string[] }
  | { kind: "note"; tone: "example" | "tip" | "warn" | "key"; title?: string; text: string };

const TONES = new Set(["blue", "green", "amber", "red", "violet"]);
const NOTES = new Set(["example", "tip", "warn", "key"]);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max).replace(/[\ud800-\udbff]$/, "") : ""); // never half an emoji
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
// 2026-12-17 live Gemini: a quiz explanation came as "]] Plants make oxygen…": JSON brackets the model left before the
// prose. Only the quiz explanation is cleaned (prose by its nature), never code, cells or list items, where "}}" or "]0, 1]" are real
const STRAY = /^[\]}]{2,}\s+(?=\p{Lu})/u; // then a capital: a sentence starts there
const strs = (v: unknown, count: number, max: number) => arr(v, count).map((x) => str(x, max)).filter(Boolean);
const tone = (v: unknown): Tone | undefined => (TONES.has(v as string) ? (v as Tone) : undefined);
const opt = <T extends Obj>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
const node = (v: unknown): Node | undefined => {
  const o = typeof v === "string" ? { t: v } : obj(v), t = str(o.t ?? o.title ?? o.name, 40);
  return t ? opt({ t, s: str(o.s ?? o.sub, 60), icon: str(o.icon, 4), tone: tone(o.tone) }) : undefined;
};
const nodes = (v: unknown, max: number) => arr(v, max).map(node).filter((n): n is Node => !!n);

// one line from the model as a part, or undefined when it is not one (or too broken to show)
export function cleanPart(raw: unknown): Part | undefined {
  const o = obj(raw);
  if (typeof o.h === "string") { const text = str(o.h, 90); return text ? { kind: "h", text } : undefined; }
  if (typeof o.p === "string") { const text = str(o.p, 700); return text ? { kind: "p", text } : undefined; }
  if (Array.isArray(o.list) || Array.isArray(o.steps)) { const items = strs(o.list ?? o.steps, 10, 400); return items.length ? { kind: "list", items, ordered: o.ordered === true || Array.isArray(o.steps) } : undefined; }
  if (o.table) {
    const t = obj(o.table), head = strs(t.head, 4, 40), rows = arr(t.rows, 10).map((r) => strs(r, head.length || 4, 120)).filter((r) => r.length);
    return head.length >= 2 && rows.length ? { kind: "table", head, rows: rows.map((r) => head.map((_, i) => r[i] ?? "")) } : undefined;
  }
  if (o.flow) {
    const f = obj(o.flow), rows = arr(f.rows, 6).map((r) => { const ro = Array.isArray(r) ? { nodes: r } : obj(r); return opt({ nodes: nodes(ro.nodes, 4), via: str(ro.via, 30) }); }).filter((r) => r.nodes.length);
    return rows.length >= 2 ? opt({ kind: "flow" as const, title: str(f.title, 60), rows }) : undefined;
  }
  if (o.bars) {
    const b = obj(o.bars), rows = arr(b.rows, 6).map((r) => { const ro = obj(r); return opt({ label: str(ro.label, 30), value: Number(ro.value), tone: tone(ro.tone) }); }).filter((r) => r.label && Number.isFinite(r.value) && r.value >= 0);
    const stats = arr(b.stats, 3).map((s) => ({ label: str(obj(s).label, 30), value: str(obj(s).value, 12) })).filter((s) => s.label && s.value);
    return rows.length >= 2 && rows.some((r) => r.value > 0) ? opt({ kind: "bars" as const, title: str(b.title, 60), sub: str(b.sub, 90), unit: str(b.unit, 8), rows, stats, note: str(b.note, 160) }) : undefined;
  }
  if (Array.isArray(o.cards)) { const items = nodes(o.cards, 6); return items.length >= 2 ? { kind: "cards", items } : undefined; }
  if (o.sim) {
    const s = obj(o.sim), ns = nodes(s.nodes, 4);
    const runs = arr(s.runs, 5).map((r) => { const ro = obj(r); return opt({ label: str(ro.label, 40), path: arr(ro.path, 12).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < ns.length), result: str(ro.result, 120), tone: tone(ro.tone) }); }).filter((r) => r.label && r.result && r.path.length >= 2);
    return ns.length >= 2 && runs.length ? opt({ kind: "sim" as const, title: str(s.title, 50) || "Try it", intro: str(s.intro, 200), nodes: ns, runs }) : undefined;
  }
  if (o.steps && !Array.isArray(o.steps)) { const card = cleanSteps(o.steps); return card && { kind: "steps", card }; }
  if (o.demo) { const demo = cleanDemo(o.demo); return demo && { kind: "demo", demo }; }
  if (o.quiz || (typeof o.q === "string" && Array.isArray(o.options))) { // a model sometimes leaves out the "quiz" wrapper
    const q = obj(o.quiz ?? o), options = strs(q.options, 4, 90), answer = Number(q.answer);
    return str(q.q, 200) && options.length >= 2 && Number.isInteger(answer) && answer >= 0 && answer < options.length ? opt({ kind: "quiz" as const, q: str(q.q, 200), options, answer, why: str(q.why, 220).replace(STRAY, "") }) : undefined;
  }
  if (o.code) { const c = obj(o.code), lines = arr(c.lines, 20).filter((l): l is string => typeof l === "string").map((l) => l.slice(0, 90)); return lines.length ? { kind: "code", lang: str(c.lang, 12) || "text", lines } : undefined; }
  if (o.note) {
    const n = typeof o.note === "string" ? { text: o.note } : obj(o.note), text = str(n.text, 400);
    return text ? opt({ kind: "note" as const, tone: NOTES.has(n.tone as string) ? (n.tone as "tip") : "tip", title: str(n.title, 50), text }) : undefined;
  }
  return undefined;
}

// **bold** and `code` inside a paragraph, list item or cell, as runs to style
export const inline = (text: string) => text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((t) => t.startsWith("**") && t.endsWith("**") && t.length > 4 ? { t: t.slice(2, -2), b: true } : t.startsWith("`") && t.endsWith("`") && t.length > 2 ? { t: t.slice(1, -1), c: true } : { t });

// the answer as plain text (copy, share, read aloud)
export const partsText = (parts: Part[]) => parts.map((p) => {
  switch (p.kind) {
    case "h": return `## ${p.text}`;
    case "p": return p.text;
    case "list": return p.items.map((x, i) => `${p.ordered ? `${i + 1}.` : "•"} ${x}`).join("\n");
    case "table": return [p.head, ...p.rows].map((r) => r.join(" | ")).join("\n");
    case "flow": return [p.title, p.rows.map((r) => r.nodes.map((n) => n.t).join(", ")).join(" → ")].filter(Boolean).join("\n");
    case "bars": return [p.title, ...p.rows.map((r) => `${r.label}: ${r.value} ${p.unit}`)].filter(Boolean).join("\n");
    case "cards": return p.items.map((n) => `• ${n.t}${n.s ? ` — ${n.s}` : ""}`).join("\n");
    case "sim": return [p.title, ...p.runs.map((r) => `${r.label}: ${r.result}`)].join("\n"); // what each run shows, so a follow-up and a copy keep it
    case "demo": return demoText(p.demo);
    case "steps": return stepsText(p.card);
    case "quiz": return `Quick check: ${p.q}`;
    case "code": return p.lines.join("\n");
    case "note": return [p.title, p.text].filter(Boolean).join(": ");
  }
}).filter(Boolean).join("\n\n").replace(/\*\*|`/g, "");
