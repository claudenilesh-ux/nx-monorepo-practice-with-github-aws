// The layout brain. Before the learner presses Play, a finished lesson is planned, measured and repaired:
//   plan   - what goes where: the cards of each page as rows of a grid, and how many arrows join them
//   check  - review.ts measures every card, text, picture and arrow and finds what collides or is cut
//   repair - the lesson fixes itself, in rounds, until clean: collisions are removed in THIS lesson, not "next time"
// Repairs only trim words (shorter titles, subs and arrow labels) and drop arrows that cannot be drawn cleanly; the
// narration still says everything, and no card is moved or added. Pure code: the AI never has to get the geometry right.
import { STYLES, type BoardPage } from "./board";
import { reviewLesson, type Finding, type Kind } from "./review";

type Obj = Record<string, unknown>;
export type Plan = { steps: Obj[]; lesson: BoardPage; fixes: string[]; left: Finding[]; summary: string };

// the problems code can repair (the others, like a sparse page, are the AI's to learn from)
const LAYOUT: Kind[] = ["cards-overlap", "texts-overlap", "text-spills", "text-cut", "picture-spills", "arrow-crosses-card", "arrow-crosses-text", "label-dropped"];
const TEXT_KEYS = ["title", "sub", "tag", "caption", "text", "label", "head", "kicker"];
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const adds = (steps: Obj[]) => steps.flatMap((s) => (Array.isArray(s.add) ? (s.add as unknown[]).map(obj) : []));
const clone = (steps: Obj[]): Obj[] => JSON.parse(JSON.stringify(steps));

// fewer words, cut at a word boundary, never ending on a joining word or symbol
const SHORT_END = /\s+(?:and|or|of|the|a|an|to|for|with|in|on|at|by|&|\+|-)$/i;
export function shorten(v: string, keep: number, min = 8): string {
  const max = Math.max(min, Math.floor(v.length * keep));
  if (v.length <= max) return v;
  let out = "";
  for (const w of v.split(/\s+/)) { const next = out ? `${out} ${w}` : w; if (next.length > max) break; out = next; }
  if (!out) return v; // one long word: never cut it ("fan-out" must not become "fan-ou"); a later round drops an arrow label instead
  return out.replace(SHORT_END, "").replace(/[,;:\s]+$/, "");
}

// the words a finding names, without quotes or the cut mark
const named = (f: Finding) => { const m = f.detail.match(/^"(.*?)"/); return m ? m[1].replace(/…$/, "") : ""; };

// one round of repairs; round 0 trims gently, later rounds trim hard and drop arrow labels
function mend(steps: Obj[], found: Finding[], round: number, fixes: string[]): Obj[] {
  const next = clone(steps), items = adds(next), words = new Set(found.flatMap((f) => (named(f) ? [named(f)] : [])));
  const keep = round === 0 ? 0.75 : 0.55;
  for (const it of items) {
    const isLink = it.type === "link";
    for (const k of TEXT_KEYS) {
      const v = it[k];
      if (typeof v !== "string" || !v) continue;
      const hit = words.has(v) || [...words].some((w) => w && (v.startsWith(w) || w.startsWith(v)));
      if (!hit) continue;
      if (isLink && k === "label" && round > 0) { delete it[k]; fixes.push(`dropped the arrow label "${v}"`); continue; }
      const short = shorten(v, isLink ? 0.6 : keep, isLink ? 6 : 10);
      if (short !== v) { it[k] = short; fixes.push(`shortened "${v}" to "${short}"`); }
    }
  }
  return next;
}

// arrows no layout can route cleanly: try dropping each explicit one, keep the drops that clear a finding
function prune(steps: Obj[], found: Finding[], make: (s: Obj[]) => BoardPage, name: string, fixes: string[]): { steps: Obj[]; left: Finding[]; lesson?: BoardPage } {
  let cur = steps, left = found, lesson: BoardPage | undefined;
  const links = adds(steps).filter((i) => i.type === "link").length;
  for (let n = 0; n < links && left.some((f) => f.kind.startsWith("arrow")); n++) {
    const trial = clone(cur);
    const at = trial.flatMap((s) => (Array.isArray(s.add) ? (s.add as Obj[]).map((i, k) => ({ s, k, i })) : [])).filter((x) => x.i.type === "link")[n];
    if (!at) break;
    (at.s.add as Obj[]).splice(at.k, 1);
    const page = make(trial), f2 = reviewLesson(page, trial, name).filter((f) => LAYOUT.includes(f.kind));
    if (f2.length < left.length) { fixes.push(`dropped the arrow ${String(at.i.from)} to ${String(at.i.to)}, which crossed other cards`); cur = trial; left = f2; lesson = page; }
  }
  return { steps: cur, left, lesson };
}

// what goes where: the cards of each page as rows (top to bottom, left to right), plus the arrows
export function describe(lesson: BoardPage): string {
  const base = STYLES[lesson.style] as { name: string; slots: { x: number; y: number }[]; more?: { from: number; base: { slots: { x: number; y: number }[] } } }, top = Math.max(-1, ...lesson.items.map((i) => ("at" in i ? i.at : -1))) + 1;
  const style = lesson.shots.length === 1 && base.more && top >= base.more.from ? { ...base, slots: base.more.base.slots } : base, per = style.slots.length; // the three-row page of 7 to 9 parts
  const cards = lesson.items.flatMap((i) => (i.type === "link" || i.type === "footer" || !("at" in i) ? [] : [i]));
  const links = lesson.items.filter((i) => i.type === "link").length;
  const label = (i: (typeof cards)[number]) => String(("title" in i && i.title) || ("caption" in i && i.caption) || ("head" in i && i.head) || ("value" in i && i.value) || i.type);
  const pages = Math.max(1, lesson.shots.length);
  const rowsOf = (list: typeof cards) => {
    const ys = [...new Set(style.slots.map((s) => Math.round(s.y)))].sort((a, b) => a - b);
    return ys.map((y) => list.filter((i) => Math.round(style.slots[i.at % per]?.y ?? -1) === y).sort((a, b) => style.slots[a.at % per].x - style.slots[b.at % per].x).map(label)).filter((r) => r.length);
  };
  const where = Array.from({ length: pages }, (_, p) => rowsOf(cards.filter((i) => Math.floor(i.at / per) === p)))
    .map((rows, p) => `${pages > 1 ? `page ${p + 1}: ` : ""}${rows.map((r) => r.join(" · ")).join("  /  ")}`).filter((t) => t.replace(/page \d+: /, ""));
  return `${style.name}: ${cards.length} card${cards.length === 1 ? "" : "s"}${links ? `, ${links} arrow${links === 1 ? "" : "s"}` : ""}${where.length ? `. ${where.join("  ||  ")}` : ""}`;
}

// plan, check and repair. make: builds the lesson from steps (the caller knows the header, previous items and theme)
export function planLesson(steps: Obj[], make: (s: Obj[]) => BoardPage, name?: string): Plan {
  let cur = steps, lesson = make(cur);
  const label = name ?? STYLES[lesson.style].name, measure = (p: BoardPage, s: Obj[]) => reviewLesson(p, s, label).filter((f) => LAYOUT.includes(f.kind));
  let left = measure(lesson, cur);
  const fixes: string[] = [];
  for (let round = 0; round < 3 && left.length; round++) {
    const used: string[] = [], next = mend(cur, left, round, used), page = make(next), f2 = measure(page, next);
    if (f2.length > left.length) break; // a repair that makes it worse is thrown away
    if (JSON.stringify(next) !== JSON.stringify(cur)) { cur = next; lesson = page; left = f2; fixes.push(...used); }
  }
  if (left.some((f) => f.kind.startsWith("arrow") || f.kind === "label-dropped")) {
    const pruned = prune(cur, left, make, label, fixes);
    cur = pruned.steps; left = pruned.left; if (pruned.lesson) lesson = pruned.lesson;
  }
  const unique = [...new Set(fixes)];
  const summary = `${describe(lesson)}. ${left.length ? `Still tight: ${[...new Set(left.map((f) => f.kind.replace(/-/g, " ")))].join(", ")}.` : "Checked: nothing overlaps."}${unique.length ? ` Fixed before playing: ${unique.slice(0, 4).join("; ")}${unique.length > 4 ? ` and ${unique.length - 4} more` : ""}.` : ""}`;
  return { steps: cur, lesson, fixes: unique, left, summary };
}
