// Diagram review: after every lesson the finished pages are measured (texts, cards, pictures and arrows get bounding
// boxes) and checked for what makes a diagram hard to read. Each finding kind maps to a design note the next prompt
// carries, so the tutor avoids the same mistake next time. The overlap check script runs the same code on samples.
import { STYLES, picturesWell, type BoardPage } from "./board";
import { pathRuns as points } from "./elements";
import type { Icon, Part, Shot } from "./shapes";

export type Kind = "cards-overlap" | "texts-overlap" | "text-spills" | "picture-spills" | "arrow-crosses-card" | "arrow-crosses-text"
  | "text-cut" | "label-dropped" | "items-dropped" | "sparse-page" | "no-footer" | "no-motion" | "motion-repeats"
  | "off-source" | "blank-picture" | "broken-line" | "still-scene" | "scene-repeats" | "too-many-colours" | "storyboard-length";
export type Finding = { kind: Kind; where: string; detail: string };

// the design note each kind of problem teaches
export const ADVICE: Record<Kind, string> = {
  "cards-overlap": "Give each item its own slot; never two items in one slot.",
  "texts-overlap": "Keep titles to 2-3 words and subs short so words never collide.",
  "text-spills": "Shorten text that does not fit its card: titles 2-3 words, subs under 40 characters.",
  "text-cut": "Write less per card: titles 2-3 words, subs under 30 characters, note lines under 20, so nothing is cut off.",
  "picture-spills": "Use an icon only in boxes that have room for it, or leave the icon out.",
  "arrow-crosses-card": "Link neighbouring items; avoid links that jump across other items.",
  "arrow-crosses-text": "Link neighbours with short labels (1-2 words) so arrows stay clear of text.",
  "label-dropped": "Arrow labels must be 1-2 words; long ones do not fit and are dropped.",
  "items-dropped": "Use only the listed item types, a free slot and a new unique id for every item.",
  "sparse-page": "Fill most slots of a page; a half-empty page teaches less.",
  "no-footer": "End with a footer that states the key idea in one line.",
  "off-source": "When the learner gives their own material, copy its words onto the cards; never reword it or add facts.",
  "blank-picture": "Give every card a picture that shows: an \"anim\" from the list with its words filled in, or a \"pic\" in colour, never white on white.",
  "broken-line": "Write every line as one complete JSON object and close each { and [ in the order you opened them, so no step is lost.",
  "no-motion": "In the concepts style give every box an \"anim\" whose motion shows the idea; a still icon teaches less.",
  "motion-repeats": "Use a different anim recipe for each card on a page, matched to what that concept does.",
  "still-scene": "In Creative mode give every scene an \"anim\" (or a number widget); a scene of words only stands still.",
  "scene-repeats": "In Creative mode change something big every scene: never the same anim recipe twice in a row.",
  "too-many-colours": "In Creative mode pick two backgrounds and alternate them, so the video keeps two accent colours.",
  "storyboard-length": "In Creative mode tell the story in 4 to 10 scenes.",
};

type Box = { x1: number; y1: number; x2: number; y2: number };
type Pt = [number, number];
const area = (b: Box) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
const meet = (a: Box, b: Box, pad = 0): Box => ({ x1: Math.max(a.x1, b.x1) + pad, y1: Math.max(a.y1, b.y1) + pad, x2: Math.min(a.x2, b.x2) - pad, y2: Math.min(a.y2, b.y2) - pad });
const hits = (a: Box, b: Box, pad = 1) => area(meet(a, b, pad)) > 0;
const inside = (a: Box, b: Box, slack = 2) => a.x1 >= b.x1 - slack && a.y1 >= b.y1 - slack && a.x2 <= b.x2 + slack && a.y2 <= b.y2 + slack;
const show = (b: Box) => `[${b.x1.toFixed(0)},${b.y1.toFixed(0)} ${b.x2.toFixed(0)},${b.y2.toFixed(0)}]`;
const bound = (pts: Pt[]): Box => ({ x1: Math.min(...pts.map((p) => p[0])), y1: Math.min(...pts.map((p) => p[1])), x2: Math.max(...pts.map((p) => p[0])), y2: Math.max(...pts.map((p) => p[1])) });
const place = (icon: Icon, [px, py]: Pt): Pt => [icon.x + px * icon.s, icon.y + py * icon.s];

type Thing = { kind: "text" | "card" | "frame" | "picture" | "arrow" | "badge"; box: Box; name: string; segs?: [Pt, Pt][] };
function things(icons: Icon[]): Thing[] {
  const out: Thing[] = [];
  for (const icon of icons) {
    const texts = icon.parts.filter((p) => p.text !== undefined), shapes = icon.parts.filter((p) => p.text === undefined && !p.deco); // deco: shadows, tabs and pills are not cards
    for (const p of texts) {
      const [[a, b]] = points(p.d).map((r) => r.map((q) => place(icon, q))), s = (p.size ?? 28) * icon.s;
      out.push({ kind: "text", name: `"${p.text}"`, box: { x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y1: a[1] - s * 0.78, y2: a[1] + s * 0.22 } });
    }
    if (!shapes.length) continue;
    const runs = shapes.flatMap((p: Part) => points(p.d)).map((r) => r.map((q) => place(icon, q)));
    if (shapes.some((p) => p.flow)) { out.push({ kind: "arrow", name: "arrow", box: bound(runs.flat()), segs: runs.flatMap((r) => r.slice(1).map((q, k) => [r[k], q] as [Pt, Pt])) }); continue; }
    const box = bound(runs.flat());
    // a filled shape on its own is a card (a small one is a number badge pinned on a card's corner); a picture has several parts
    const kind = shapes.length > 1 || !shapes[0].fill ? "picture" : box.x2 - box.x1 < 40 ? "badge" : "card";
    out.push({ kind, name: kind, box });
  }
  // cards that hold other cards are frames (lane panels)
  for (const t of out) if (t.kind === "card" && out.some((u) => u !== t && u.kind === "card" && inside(u.box, t.box, 0) && area(u.box) < area(t.box) * 0.9)) t.kind = "frame";
  return out;
}

// a segment crosses a box (shrunk by pad) if it enters it
function crosses([a, b]: [Pt, Pt], box: Box, pad: number) {
  const r = { x1: box.x1 + pad, y1: box.y1 + pad, x2: box.x2 - pad, y2: box.y2 - pad };
  for (let k = 0; k <= 40; k++) { const x = a[0] + ((b[0] - a[0]) * k) / 40, y = a[1] + ((b[1] - a[1]) * k) / 40; if (x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2) return true; }
  return false;
}

// collisions on one page
export function reviewPage(shot: Shot, where: string): Finding[] {
  const out: Finding[] = [], add = (kind: Kind, detail: string) => out.push({ kind, where, detail });
  const all = things([...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])]);
  const cards = all.filter((t) => t.kind === "card"), texts = all.filter((t) => t.kind === "text"), arrows = all.filter((t) => t.kind === "arrow");
  const badges = all.filter((t) => t.kind === "badge"), home = (b: Box) => cards.find((c) => hits(b, c.box, 0));
  cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => hits(a.box, b.box) && !inside(a.box, b.box) && !inside(b.box, a.box) && add("cards-overlap", `${show(a.box)} ${show(b.box)}`)));
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => hits(a.box, b.box, 2) && add("texts-overlap", `${a.name} ${b.name}`)));
  for (const t of texts) for (const c of cards) if (hits(t.box, c.box, 2) && !inside(t.box, c.box, 3) && !badges.some((b) => inside(t.box, b.box, 3))) add("text-spills", `${t.name} ${show(t.box)} ${show(c.box)}`);
  for (const t of texts) if (t.name.endsWith('…"')) add("text-cut", t.name);
  for (const p of all.filter((t) => t.kind === "picture")) { const c = home(p.box); if (c && !inside(p.box, c.box, 4)) add("picture-spills", show(p.box)); }
  // arrows: no card or text in their way, except the two cards they join
  for (const a of arrows) {
    const ends = cards.filter((c) => a.segs!.some(([p, q]) => [p, q].some((e) => Math.abs(e[0] - Math.min(Math.max(e[0], c.box.x1), c.box.x2)) < 9 && Math.abs(e[1] - Math.min(Math.max(e[1], c.box.y1), c.box.y2)) < 9)));
    for (const c of cards) if (!ends.includes(c) && a.segs!.some((s) => crosses(s, c.box, 2))) add("arrow-crosses-card", show(c.box));
    for (const t of texts) if (a.segs!.some((s) => crosses(s, t.box, 1))) add("arrow-crosses-text", t.name);
  }
  return out;
}

// the whole lesson: every page, plus what the AI sent that could not be drawn. sent: the raw steps as they arrived.
export function reviewLesson(lesson: BoardPage, sent: unknown[], name: string = lesson.style): Finding[] {
  const out = lesson.shots.flatMap((s, n) => reviewPage(s, `${name} p${n + 1}`));
  const raw = sent.flatMap((s) => (Array.isArray((s as { add?: unknown })?.add) ? (s as { add: unknown[] }).add : []));
  const drawn = new Set(lesson.shots.flatMap((s) => [...s.icons, ...s.lines.flatMap((l) => l.draw ?? [])]).flatMap((i) => i.parts.map((x) => x.text)));
  for (const i of lesson.items) if (i.type === "link" && i.label && !drawn.has(i.label)) out.push({ kind: "label-dropped", where: name, detail: `"${i.label}"` });
  const slotted = (t: unknown) => !["footer", "link"].includes((t as { type?: string })?.type ?? ""); // links can be drawn for you, so only slot items count
  const lost = raw.filter(slotted).length - lesson.items.filter(slotted).length;
  if (lost > 0) out.push({ kind: "items-dropped", where: name, detail: `${lost} of ${raw.filter(slotted).length}` });
  const slots = STYLES[lesson.style].slots.length, fill = lesson.items.filter((i) => "at" in i).length / (lesson.shots.length * slots || 1);
  if (lesson.steps && slots > 1 && fill < 0.5) out.push({ kind: "sparse-page", where: name, detail: `${Math.round(fill * 100)}% of slots used` });
  if (lesson.steps && !lesson.items.length) out.push({ kind: "items-dropped", where: name, detail: "nothing drawn" });
  if (lesson.steps && !raw.some((r) => (r as { type?: unknown })?.type === "footer")) out.push({ kind: "no-footer", where: name, detail: "" });
  if ("rows" in STYLES[lesson.style]) { // animated styles: every card should move, each in its own way
    const boxes = lesson.items.filter((i) => i.type === "box"), kinds = boxes.flatMap((b) => (b.type === "box" && b.anim ? [b.anim.kind] : [])), drawn = boxes.filter((b) => b.type === "box" && !b.anim && (b.pic || b.idea)).length; // a card with its own picture (or the idea the studio is drawing) is not "still"
    const blank = boxes.filter((b) => b.type === "box" && (b.anim || b.pic || b.icon) && !picturesWell(b)).length; // the card draw test (board.ts) swapped in a working animation
    if (blank) out.push({ kind: "blank-picture", where: name, detail: `${blank} of ${boxes.length} cards drew nothing` });
    if (boxes.length > kinds.length + drawn) out.push({ kind: "no-motion", where: name, detail: `${boxes.length - kinds.length - drawn} of ${boxes.length} cards still` });
    if (new Set(kinds).size < kinds.length) out.push({ kind: "motion-repeats", where: name, detail: `${kinds.length - new Set(kinds).size} repeated` });
  }
  if ("motion" in STYLES[lesson.style] && lesson.steps) { // Creative: every scene moves, each changes something big, two accent colours
    const scenes = lesson.items.flatMap((i) => (i.type === "scene" ? [i.anim?.kind ?? i.widget?.kind ?? ""] : []));
    const still = scenes.filter((k) => !k).length, repeats = scenes.filter((k, i) => k && k === scenes[i - 1]).length, glows = new Set(lesson.shots.map((p) => p.glow));
    if (still) out.push({ kind: "still-scene", where: name, detail: `${still} of ${scenes.length} scenes have no moving widget` });
    if (repeats) out.push({ kind: "scene-repeats", where: name, detail: `${repeats} scene(s) repeat the one before` });
    if (glows.size > 2) out.push({ kind: "too-many-colours", where: name, detail: `${glows.size} accent colours` });
    if (scenes.length < 4 || scenes.length > 10) out.push({ kind: "storyboard-length", where: name, detail: `${scenes.length} scenes` });
  }
  return out;
}

// a lesson built from the learner's own material should wear its words: the share of card words (3+ letters) that come
// from the material. Below `min` the lesson was reworded or invented, so the next prompt is reminded
const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
export function offSource(lesson: BoardPage, source: string, name: string = lesson.style, min = 0.6): Finding[] {
  const known = new Set(words(source)), said = (i: Record<string, unknown>) => ["title", "sub", "tag", "caption", "value", "label", "text", "lines", "points", "cells"].flatMap((k) => i[k] ?? []).join(" ");
  const card = lesson.items.flatMap((i) => (i.type === "link" ? [] : words(said(i))));
  const own = card.filter((w) => known.has(w)).length / (card.length || 1);
  return card.length && own < min ? [{ kind: "off-source", where: name, detail: `${Math.round(own * 100)}% of card words from the material` }] : [];
}
