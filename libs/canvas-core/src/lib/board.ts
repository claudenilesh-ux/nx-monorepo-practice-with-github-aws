// Whiteboard lessons: plain data (what to draw, in which slot, what to say). Each style is a page layout, a list of
// slots; code decides every coordinate and the hand-drawn wobble, so an AI only writes words and picks slots.
// Everything an AI sends is checked and clipped here before it is drawn.
import { H, W, at, type Icon, type Part, type Shot } from "./shapes";
import { cleanAnim, drawAnim, type Anim } from "./anim";
import { pathRuns, type Font } from "./elements";
import { PINS, VERBS, compose, type Move } from "./compose";
import { MORE_ICONS, STUDIO_ICONS } from "./icons";
import { castOf, cleanAsk } from "./stage-scene";
import { isDark } from "./colour";
export { isDark };
import { clipFoot, clipPage, clipScene } from "./clip-scene"; // the same kind of cycle as reel
import { BACKGROUNDS, REEL, cleanScene, drawScene, fitWidget, type Scene } from "./reel"; // a cycle (elements reads board constants), safe: both only use each other inside functions
import type { Theme } from "./design";
import { cleanMade, drawer, fitPage } from "./designer"; // a cycle, safe like reel's: both only use each other inside functions

const NAVY = "#1f2a52", BLUE = "#3b6fd8", BROWN = "#b0652b", RED = "#e05a5a", SLATE = "#6b7690", GREEN = "#3f8f4f";
const TONES = {
  blue: { line: BLUE, fill: "#eef5fe", text: NAVY },
  amber: { line: BROWN, fill: "#fdf0c4", text: "#6e4318" },
  green: { line: GREEN, fill: "#eaf6e4", text: "#24502c" },
  red: { line: RED, fill: "#fdecec", text: "#7a2626" },
};
type Tone = keyof typeof TONES;

// A look is how a style is drawn. "sketch": pencil, wobbly lines, handwriting. "build": crisp cards that pop in,
// a sans font, and data dots flowing along arrows (the renderer reads shot.look).
type Look = "sketch" | "build";
const PALETTES = {
  sketch: { ink: NAVY, muted: SLATE, accent: BLUE, arrow: NAVY, label: SLATE, frameLine: "#c9c3b4", frameFill: "#f3efe4", cell: "#dbe8fd", em: 0.53, hi: BLUE, tones: TONES },
  build: { ink: "#111827", muted: "#6b7280", accent: "#2f9e44", arrow: "#94a3b8", label: "#2f9e44", frameLine: "#dfe6da", frameFill: "#f3f7f1", cell: "#f1f5f9", em: 0.56, hi: "#4c8b57", tones: {
    blue: { line: "#cbd5e1", fill: "#ffffff", text: "#111827" },
    amber: { line: "#e9c46a", fill: "#fff8e1", text: "#5b4300" },
    green: { line: "#86c79a", fill: "#ecf8ef", text: "#14532d" },
    red: { line: "#f3a5a5", fill: "#fdf0f0", text: "#7f1d1d" } } },
};
export const FRAME_FILLS: string[] = Object.values(PALETTES).map((p) => p.frameFill); // lane panels, told apart from cards when a board becomes editable
// ponytail: module-level "current look", set before each synchronous drawing call; pass it explicitly if drawing ever goes async
let P: (typeof PALETTES)[Look] = PALETTES.sketch, crisp = false, sk: Skin | undefined;
// A skin gives one style its own look instead of the shared handwritten one: the fonts of titles and words, a card palette,
// the corner radius, a shadow and an accent tab, arrow colour and the panel colours. The AI never sees it; code applies it.
// width of one letter in em, per font (fitting words to their box; the real fonts differ a little, so it is an upper bound)
export const FACE_EM: Record<Font, number> = { hand: 0.53, sans: 0.62, code: 0.6, codebold: 0.6, serif: 0.4, rounded: 0.56, marker: 0.56, display: 0.46, italic: 0.42 };
type Skin = {
  title?: Font; bold?: boolean; upper?: boolean; face?: Font; // card titles (bold: heavier weight, upper: CAPITALS) and the other words
  tones: typeof TONES; cycle?: boolean; by?: (at: number) => Tone; // card colours: cycled by slot (or chosen by `by`: a column, a lane) when the AI names none
  radius: number; round?: boolean; shadow?: boolean; tab?: boolean; badge?: boolean; cards?: boolean; cardsFrom?: number; tinted?: boolean; // round: pill-shaped cards; badge: coloured number discs; cards: a box with an "anim" becomes a Concepts-style card (hairline, number, mono tagline, moving picture)
  arrow?: string; pill?: boolean; head?: "editorial" | "title"; panel?: { line: string; fill: string }[]; // panel: lane / side panel colours
};
const tone4 = (blue: string[], green: string[], amber: string[], red: string[]): typeof TONES => ({ blue: { line: blue[0], fill: blue[1], text: blue[2] }, green: { line: green[0], fill: green[1], text: green[2] }, amber: { line: amber[0], fill: amber[1], text: amber[2] }, red: { line: red[0], fill: red[1], text: red[2] } });
// the Whiteboard: clean rounded cards in four saturated tones, a soft shadow and an accent tab on each, bold titles over hand-lettered notes,
// a serif-italic headline and white pills behind arrow labels
const STUDIO = tone4(["#4f6df5", "#eef1ff", "#1d2a6b"], ["#2fa37b", "#e5f6ee", "#124d38"], ["#e8a23a", "#fff4de", "#6a4300"], ["#e5566d", "#ffebee", "#7a1f2e"]);
const SKINS: Partial<Record<string, Skin>> = {
  whiteboard: { title: "sans", face: "sans", tones: STUDIO, cycle: true, radius: 20, shadow: true, tab: true, cards: true, arrow: "#6b7396", pill: true, head: "editorial" },
  // Mind Map: soft bubbles, one pastel per branch, rounded lettering on a lilac page
  mindmap: { title: "rounded", bold: true, face: "rounded", cycle: true, radius: 60, round: true, shadow: true, cards: true, cardsFrom: 1, tinted: true, arrow: "#a9a4d8", pill: true, head: "title",
    tones: tone4(["#7c9cff", "#e9efff", "#1f2f6e"], ["#4cc9a0", "#e3f8f0", "#0f4d3a"], ["#ffb84d", "#fff2d9", "#6b4300"], ["#ff7d9c", "#ffe6ed", "#7a1b38"]) },
  // Pipeline (and roadmaps): a blueprint, mono bold step names, the first lane blue and the second amber
  pipeline: { title: "code", bold: true, face: "rounded", by: (at) => (at < 4 ? "blue" : at < 8 ? "amber" : "green"), radius: 6, tab: true, cards: true, tinted: true, arrow: "#5b86b8", pill: true, head: "title",
    panel: [{ line: "#c9d8ea", fill: "#e1ebf6" }, { line: "#f1d9bd", fill: "#fbeedd" }],
    tones: tone4(["#5b86b8", "#ffffff", "#12294a"], ["#3a9d78", "#ecf8f3", "#0e4a34"], ["#e0883a", "#fff3e3", "#5a2e00"], ["#d6584f", "#fdeeed", "#6e1d17"]) },
  // Versus (and before / after): an editorial page, italic serif names, the left side coral and the right teal
  versus: { title: "italic", face: "rounded", by: (at) => (at % 6 < 3 ? "red" : "blue"), radius: 8, tab: true, cards: true, tinted: true, arrow: "#8a8f98", pill: true, head: "title",
    panel: [{ line: "#ecd5cd", fill: "#fbeee9" }, { line: "#cfe3e1", fill: "#e9f4f3" }],
    tones: tone4(["#3f8f8a", "#ffffff", "#17403d"], ["#3f8f8a", "#ffffff", "#17403d"], ["#d89a3a", "#fff6e2", "#5a3b00"], ["#d4604a", "#fff1ed", "#6b2113"]) },
  // Toolbox: a catalogue, tall condensed CAPITALS for each option, white rows with a coloured edge
  toolbox: { title: "display", upper: true, face: "rounded", cycle: true, radius: 10, shadow: true, cards: true, tinted: true, arrow: "#94a3b8", head: "title",
    tones: tone4(["#64748b", "#ffffff", "#0f172a"], ["#10b981", "#ecfdf5", "#064e3b"], ["#f59e0b", "#fffbeb", "#78350f"], ["#f43f5e", "#fff1f2", "#881337"]) },
};
for (const k of Object.values(SKINS)) for (const q of k?.panel ?? []) FRAME_FILLS.push(q.fill); // panels are told apart from cards when a board becomes editable
const toneOf = (item: { tone?: Tone; at: number }) => (sk ? sk.tones[item.tone ?? (sk.by ? sk.by(item.at) : sk.cycle ? CYCLE[item.at % CYCLE.length] : "blue")] : P.tones[item.tone ?? "blue"]);
const CYCLE: Tone[] = ["blue", "green", "amber", "red"];
// a theme (from a design the learner showed) recolours the look: accent for underlines, marks and title words; ink for text
const useLook = (look: Look = "sketch", t?: Theme) => {
  P = t?.accent || t?.ink ? { ...PALETTES[look], ...(t.ink && { ink: t.ink }), ...(t.accent && { accent: t.accent, label: t.accent, hi: t.accent }) } : PALETTES[look];
  crisp = look === "build";
};

// ---- styles: one page layout each ----
type Rect = { x: number; y: number; w: number; h: number }; // centre and size
const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const row = (y: number, w: number, h: number, xs: number[]) => xs.map((x) => R(x, y, w, h));
// pick: when auto mode should choose it. guide: the slot map the AI is told. fill: items take the whole slot.
// frames: labelled panels behind the slots. spokes: arrows from slot 0 to every other item.
// timed: its lanes are one process, so slot order is the order things happen.
// lanes: slots that read in order; each new item gets an arrow from the one before it in its lane. numbered: a number badge on each item.
type Style = { name: string; pick: string; guide: string; slots: Rect[]; fill?: boolean; frames?: Rect[]; spokes?: boolean; lanes?: number[][]; timed?: boolean; numbered?: boolean; look?: Look; rows?: [number, number][]; foot?: number; h?: number; w?: number; paper?: string; accent?: string; portrait?: Layout; landscape?: Layout; few?: Few; glow?: boolean; bare?: boolean; motion?: boolean; more?: { from: number; base: Layout } }; // bare: no page heading (the scene has its own); motion: Creative scenes
/** The slots of a process, in the order its steps happen; none for a style that shows no process. */
export const processSlots = (style: StyleId): number[] => { const s: Style = STYLES[style]; return s.timed ? s.lanes!.flat() : []; };
/** The steps of a process in the order they happen: one the AI added late (a slot it had skipped) moves to its place. Other styles keep the written order. */
export function inOrder(style: StyleId, steps: Record<string, unknown>[]): Record<string, unknown>[] {
  const last = processSlots(style).length;
  const at = (st: Record<string, unknown>) => Math.min(...(Array.isArray(st.add) ? st.add : []).map((i: { at?: unknown }) => (typeof i?.at === "number" && i.at < last ? i.at : Infinity)));
  const moved = steps.filter((st) => at(st) < last).sort((a, b) => at(a) - at(b)); let k = 0;
  return steps.map((st) => (at(st) < last ? moved[k++] : st));
}
// the same lesson laid out again for a tall or a wide video: every slot keeps its meaning (lanes, spokes and numbers
// follow the slot index), only the geometry changes. Never used on the live board
type Layout = Pick<Style, "slots" | "frames" | "rows" | "foot" | "h" | "w">;
export type LayoutId = "portrait" | "landscape";
// the board page's shape, the learner's choice: square 1:1 (default), portrait 9:16 or landscape 16:9. It starts from the
// style's own, tall or wide layout (the ones videos use, so every style has them) and stretches everything under the
// heading to the exact ratio; the width stays, so words keep their size
export type PageShape = "square" | "portrait" | "landscape";
export const PAGE_SHAPES: PageShape[] = ["square", "portrait", "landscape"];
// a page shape asked for in the question ("draw it in portrait", "as a reel", "16:9", "make it landscape"). Only format
// wording counts, so "square root" or "a landscape painter" stay questions about those things
const SHAPE_WORDS: [PageShape, string][] = [["portrait", "portrait|vertical(?:ly)?|reels?|9\\s*[:x×]\\s*16"], ["landscape", "landscape|horizontal(?:ly)?|widescreen|16\\s*[:x×]\\s*9"], ["square", "square|1\\s*[:x×]\\s*1"]];
export function shapeAsked(text: string): PageShape | undefined {
  const t = text.toLowerCase();
  for (const [shape, w] of SHAPE_WORDS) {
    const asked = new RegExp(`\\b(in|as|on|into|to|for|with)\\s+(an?\\s+|the\\s+)?(${w})\\b|\\b(${w})\\s+(format|mode|layout|page|orientation|view|dimensions?|size|ratio|shape|style|board|canvas|video)\\b|\\b(${w})[\\s.!?]*$|(^|\\s)(${w.split("|").filter((x) => /\\d/.test(x)).join("|") || "$^"})`);
    if (asked.test(t)) return shape;
  }
}
const RATIO: Record<PageShape, number> = { square: 1, portrait: 16 / 9, landscape: 9 / 16 }; // height / width
// few: other layouts for a lesson that uses at most `upTo` slots (6 concepts: two groups, not two of three rows), used
// when the whole lesson is known (videos, pictures); base for the page itself, the others before tall() / as they are
type Few = { upTo: number; base: Layout; portrait: Layout; landscape: Layout };
// a wide video for a style without its own wide layout: the same rows, spread sideways so the page is about 2:1 like
// the frame (cards get wider, so their text sits beside the picture)
const WIDE = 1.6, TALL = 1360, TOP = 150; // TALL: page height that fills a 9:16 frame above its captions; TOP: below the heading
// a tall video: everything under the heading stretched down to TALL, so cards get taller and their words grow with them
const tall = (s: Style, to = TALL): Layout => {
  const k = (to - TOP) / ((s.h ?? H) - TOP), y = (v: number) => TOP + (v - TOP) * k, r = (b: Rect) => R(b.x, y(b.y), b.w, b.h * k);
  return { w: s.w, h: to, foot: y(s.foot ?? 592), slots: s.slots.map(r), ...(s.frames && { frames: s.frames.map(r) }), ...(s.rows && { rows: s.rows.map(([x, v]) => [x, y(v)] as [number, number]) }) };
};
const wide = (s: Style): Layout => ({ w: Math.round((s.w ?? W) * WIDE), slots: s.slots.map((r) => R(r.x * WIDE, r.y, r.w * WIDE, r.h)),
  ...(s.frames && { frames: s.frames.map((r) => R(r.x * WIDE, r.y, r.w * WIDE, r.h)) }), ...(s.rows && { rows: s.rows.map(([x, y]) => [x * WIDE, y] as [number, number]) }) });
// h, paper, accent: page height, page colour and accent colour when not the default (a design the learner shows still wins)
// rows: [x, y] of the section headings (labels) above each group of numbered cards; foot: footer baseline (default 592); w: page width (default W)
export const STYLES = {
  whiteboard: { name: "Whiteboard", pick: "system design (the parts of a system and how they talk), and a cheat sheet or summary of a few related ideas", guide: "slots 0-2 top row left to right, 3-5 bottom row (7 to 9 parts: a third row, slots 6-8). Arrows join neighbours: link the parts of a system; for a cheat sheet or a summary use no links, a box with icon, title and a sub of one or two short sentences each", paper: "#fbf9f4", accent: "#5b4bdb",
    h: 830, foot: 800, slots: [...row(290, 280, 262, [140, 450, 760]), ...row(630, 280, 262, [140, 450, 760])], // tall cards: the moving picture needs room (as in Concepts)
    portrait: { h: 1110, foot: 1080, slots: [320, 600, 880].flatMap((y) => row(y, 300, 220, [240, 660])) },
    landscape: { w: 1900, h: 880, foot: 860, slots: [295, 665].flatMap((y) => [330, 950, 1570].map((x) => R(x, y, 480, 290))) },
    // 7 to 9 parts: a third row on one page, not a second page holding two cards (the layout brain; videos keep their own pages)
    more: { from: 7, base: { h: 890, foot: 802, slots: [245, 455, 665].flatMap((y) => row(y, 280, 190, [140, 450, 760])) } } },
  pipeline: { name: "Pipeline", paper: "#eef3f9", accent: "#2f6fb5", pick: "a process, a data pipeline or a roadmap (a learning path, a plan, steps in order) in two phases, plus where it shines and where it breaks",
    guide: 'labels (required) name the two lanes (for a roadmap: the two halves of the path). Slots 0-3 first lane left to right, 4-7 second lane, in the order the steps happen (list every step to yourself first, then write them), as boxes with titles of 1 or 2 words (arrows between neighbours are drawn for you). Slot 8 a list of strengths (mark "check"), 9 a list of limits (mark "cross")',
    h: 940, foot: 915, fill: true, look: "build", timed: true, lanes: [[0, 1, 2, 3], [4, 5, 6, 7]], frames: [R(450, 290, 840, 260), R(450, 570, 840, 260)],
    slots: [...row(300, 180, 220, [125, 335, 545, 755]), ...row(580, 180, 220, [125, 335, 545, 755]), ...row(800, 400, 170, [235, 665])],
    landscape: { w: 1900, h: 880, foot: 860, frames: [R(950, 270, 1840, 250), R(950, 540, 1840, 250)], slots: [...row(288, 340, 190, [330, 770, 1210, 1650]), ...row(558, 340, 190, [330, 770, 1210, 1650]), ...row(750, 900, 140, [480, 1420])] },
    portrait: { h: 1330, foot: 1300, frames: [R(235, 610, 410, 780), R(665, 610, 410, 780)], // down the left lane, up the right: the hand-off is a short hop
      slots: [...[335, 515, 695, 875].map((y) => R(235, y, 340, 150)), ...[875, 695, 515, 335].map((y) => R(665, y, 340, 150))].concat([R(235, 1150, 400, 220), R(665, 1150, 400, 220)]) } },
  // glow: a stage behind the card, light from above in the accent (frame.ts backdrop)
  spotlight: { name: "Spotlight", pick: "quick facts, big numbers, one idea at a time (great for young kids), and code walkthroughs: one code window per scene",
    guide: "one big item per scene, and every step with an item opens a new scene. Use stat for a number, icon or box for an idea", fill: true, glow: true, slots: [R(450, 370, 700, 330)],
    portrait: { h: 1060, foot: 1020, slots: [R(450, 590, 780, 700)] }, landscape: { w: 1440, slots: [R(720, 370, 720, 340)] } }, // one big card, centred (wider would make a box a wide row)
  // from a developer reel: off-white paper, mono everywhere, one scene per step (kicker, headline with a green phrase, one widget)
  codereel: { name: "Code Reel", pick: "developer topics told like a reel: a repo, a tool, a project, how to build, run or ship something, an AI agent system",
    guide: 'one scene item per step, and every scene opens a new page, like slides: a kicker, a headline with one green phrase, and one widget that shows it. Open with a hook scene, end with what to do next',
    fill: true, bare: true, look: "build", paper: REEL.paper, accent: REEL.green, foot: 650, slots: [R(450, 330, 860, 580)],
    portrait: { h: 1360, foot: 1320, slots: [R(450, 650, 860, 1180)] }, landscape: { w: 1600, foot: 650, slots: [R(800, 330, 1400, 580)] } },
  // Creative mode (from a motion-design short): a storyboard of scenes on soft or dark stages, each a kicker, an
  // editorial headline with an accent phrase, and one moving widget. The chat's Creative switch asks for it
  creative: { name: "Creative", pick: "a short motion-graphics video (only when Creative mode is on)",
    guide: 'a storyboard: one scene item per step at slot 0, 4 to 10 scenes, every scene opens a new page. See CREATIVE',
    fill: true, bare: true, glow: true, motion: true, look: "build", foot: 650, slots: [R(450, 330, 860, 580)],
    portrait: { h: 1360, foot: 1320, slots: [R(450, 650, 860, 1180)] }, landscape: { w: 1600, foot: 650, slots: [R(800, 330, 1400, 580)] } },
  mindmap: { name: "Mind Map", paper: "#f7f5ff", accent: "#7a5af8", pick: "the types, parts or categories of one thing",
    guide: "slot 0 the central idea (box without icon), slots 1-5 the branches (box with icon and a short sub). Arrows from the centre are drawn for you",
    h: 880, foot: 860, fill: true, spokes: true, slots: [R(450, 470, 260, 100), ...row(265, 250, 230, [140, 450, 760]), ...row(700, 250, 230, [250, 650])], // the hub in the middle, three branches above and two below, each a tall card
    landscape: { w: 1900, h: 880, foot: 860, slots: [R(950, 470, 400, 100), ...row(265, 480, 230, [330, 950, 1570]), ...row(700, 480, 230, [630, 1270])] },
    portrait: { h: 1300, foot: 1270, slots: [R(450, 600, 320, 110), ...row(330, 300, 190, [240, 660]), R(660, 870, 300, 190), R(240, 870, 300, 190), R(450, 1110, 300, 190)] } }, // branches clockwise round the centre
  toolbox: { name: "Toolbox", paper: "#f3f5f7", accent: "#0f766e", pick: "comparing tools, options or products, and when to use each",
    guide: "slots 0-3 are wide rows, one option each: a box with icon, title, sub (what it is) and tag (when to use it). More options continue on a new page",
    h: 860, foot: 830, fill: true, slots: [245, 405, 565, 725].map((y) => R(450, y, 820, 150)), // wide cards: the words left, the picture right
    landscape: { w: 1900, h: 880, foot: 860, slots: [300, 580].flatMap((y) => [480, 1420].map((x) => R(x, y, 880, 220))) },
    portrait: { h: 1150, foot: 1120, slots: [290, 510, 730, 950].map((y) => R(450, y, 820, 190)) } },
  versus: { name: "Versus", look: "build", paper: "#f7f4ee", accent: "#4f8f8a", pick: "X versus Y comparisons, and how or why one idea works as the world before it versus after it (attention, RAG, vaccines)", guide: "labels (required) name the two sides (X and Y, or Before and After). Slots 0-2 left column top to bottom, 3-5 right column, each read top to bottom (arrows are drawn for you). The footer is the verdict",
    h: 860, foot: 830, fill: true, lanes: [[0, 1, 2], [3, 4, 5]], frames: [R(235, 465, 410, 640), R(665, 465, 410, 640)], slots: [...[270, 450, 630].map((y) => R(235, y, 370, 150)), ...[270, 450, 630].map((y) => R(665, y, 370, 150))],
    landscape: { w: 1900, h: 860, foot: 830, frames: [R(480, 465, 900, 640), R(1420, 465, 900, 640)], slots: [480, 1420].flatMap((x) => [270, 450, 630].map((y) => R(x, y, 860, 150))) },
    portrait: { h: 1130, foot: 1100, frames: [R(235, 600, 410, 860), R(665, 600, 410, 860)], slots: [235, 665].flatMap((x) => [340, 600, 860].map((y) => R(x, y, 370, 220))) } },
  concepts: { name: "Concepts", pick: "an overview of a WHOLE field as 6-9 key concepts in 3 groups, only when the question asks for an overview, the basics of a field, or \"N concepts\"",
    guide: 'labels (required) name the 3 rows, like "Knowledge · what the model can draw on". Header "accent": 1-3 words copied exactly from the title, drawn in colour. Always 6 or 9 boxes, so every row is full (never stop at 4 or 5). Add one box per step, in slot order, and explain that one concept in the say of its step (the camera zooms to it). Slots 0-2 first row, 3-5 second, 6-8 third; each a box with title (1-2 words), sub (a tagline of <= 26 chars), tag (two words joined by " / ", like "pick / order") and a picture: for software and abstract ideas "anim", a small moving diagram (see ANIMATIONS); for anything you can see or do (cooking, sport, yoga, driving, travel, nature, the body) "idea" and "pic", a drawing you invent for that card (see DRAWING), and no anim; icon only when neither fits. Cards are numbered for you',
    fill: true, look: "build", h: 1100, paper: "#f1efe9", rows: [[46, 160], [46, 466], [46, 772]], foot: 1080, slots: [304, 610, 916].flatMap((y) => row(y, 260, 264, [170, 450, 730])),
    // wide video: the three groups side by side, each a column of three wide cards
    landscape: { w: 1900, h: 880, foot: 860, rows: [[50, 160], [670, 160], [1290, 160]], slots: [330, 950, 1570].flatMap((x) => [280, 496, 712].map((y) => R(x, y, 560, 200))) },
    // six concepts: two full groups. Page: two rows of three; tall video: the groups side by side, three cards down each; wide video: two rows of three wide cards
    few: { upTo: 6, base: { h: 800, foot: 780, rows: [[46, 160], [46, 466]], slots: [304, 610].flatMap((y) => row(y, 260, 264, [170, 450, 730])) },
      portrait: { h: 1100, foot: 1080, rows: [[46, 160], [476, 160]], slots: [235, 665].flatMap((x) => [307, 597, 887].map((y) => R(x, y, 410, 270))) },
      landscape: { w: 1900, h: 880, foot: 860, rows: [[50, 160], [50, 512]], slots: [322, 674].flatMap((y) => [330, 950, 1570].map((x) => R(x, y, 560, 300))) } } },
} satisfies Record<string, Style>;
export type StyleId = keyof typeof STYLES;
export const isStyle = (v: unknown): v is StyleId => typeof v === "string" && Object.hasOwn(STYLES, v);
// styles that were merged into another that looked the same: lessons saved or written under the old name still open
const MERGED: Record<string, StyleId> = { cheatsheet: "whiteboard", deepdive: "versus", roadmap: "pipeline" };
export const styleOf = (v: unknown): StyleId | undefined => (isStyle(v) ? v : typeof v === "string" && Object.hasOwn(MERGED, v) ? MERGED[v] : undefined);

// ---- items ----
export const ICON_NAMES = ["house", "server", "database", "user", "phone", "cloud", "lock", "globe", "mail", "clock", "document", "search", "gear", "code", "robot", "chart", ...MORE_ICONS] as const;
type IconName = (typeof ICON_NAMES)[number];
// a picture the AI designed for one card: SVG paths in a 100 x 100 box, solid hex colours (a stroke the same colour as its fill gives a flat, rounded icon)
export type PicPart = { d: string; color: string; fill?: string; move?: Move }; // move: what the part does (compose.ts VERBS)
const MARKS = ["num", "roman", "check", "cross", "dot"] as const;
type Mark = (typeof MARKS)[number];
export type Item =
  | { id: string; type: "box"; at: number; title: string; sub?: string; icon?: IconName; pic?: PicPart[]; idea?: string; tag?: string; tone?: Tone; anim?: Anim }
  | { id: string; type: "log"; at: number; title: string; cells: string[] }
  | { id: string; type: "icon"; at: number; name: IconName; caption: string }
  | { id: string; type: "note"; at: number; lines: string[] }
  | { id: string; type: "list"; at: number; title?: string; points: string[]; mark: Mark }
  | { id: string; type: "stat"; at: number; value: string; label?: string; tone?: Tone }
  | { id: string; type: "code"; at: number; title?: string; lang?: string; lines: string[] }
  | ({ id: string; type: "scene"; at: number } & Scene)
  | { id: string; type: "art"; at: number; caption?: string; pattern?: Pattern; paths: { d: string; color: Ink; fill?: Ink }[] }
  | { type: "link"; from: string; to: string; label?: string }
  | { type: "footer"; text: string };
// the owner name of what an item draws on the canvas: its id, its link or the footer (document.ts `of`)
export const ownerOf = (i: Item) => (i.type === "link" ? `link:${i.from}>${i.to}` : i.type === "footer" ? "footer" : i.id);
export const INKS = ["ink", "muted", "accent", "blue", "red", "green", "amber", "white"] as const;
type Ink = (typeof INKS)[number];
export const PATTERNS = ["dots", "grid", "lines", "waves", "stars"] as const;
type Pattern = (typeof PATTERNS)[number];
export type Board = { style?: StyleId; title: string; subtitle: string; labels?: string[]; accent?: string; steps: { say: string; add: Item[] }[] };

// ---- hand-drawn pieces ----
// a line that bows slightly, like a quick hand stroke
const stroke = (x1: number, y1: number, x2: number, y2: number, bow = 2.5) => crisp ? `L${x2} ${y2}` : `Q${(x1 + x2) / 2 + (y1 === y2 ? 0 : bow)} ${(y1 + y2) / 2 + (y1 === y2 ? bow : 0)} ${x2} ${y2}`;
const rough = (w: number, h: number, r = 12) => {
  const x = w / 2, y = h / 2;
  if (crisp) return `M${-x + r} ${-y} H${x - r} Q${x} ${-y} ${x} ${-y + r} V${y - r} Q${x} ${y} ${x - r} ${y} H${-x + r} Q${-x} ${y} ${-x} ${y - r} V${-y + r} Q${-x} ${-y} ${-x + r} ${-y} Z`;
  return `M${-x + r} ${-y} ${stroke(-x + r, -y, x - r, -y, -3)} Q${x} ${-y} ${x} ${-y + r} ${stroke(x, -y + r, x, y - r)} Q${x} ${y} ${x - r} ${y + 1} ${stroke(x - r, y + 1, -x + r, y + 1, 3)} Q${-x} ${y} ${-x} ${y - r} ${stroke(-x, y - r, -x, -y + r, -2)} Q${-x} ${-y} ${-x + r + 3} ${-y - 1}`;
};
// written text; shrinks to fit width (P.em: average letter width in em for the look's font)
export const MONO_EM = 0.6, SERIF_EM = 0.42, HEAVY_EM = 0.62; // serif: Instrument Serif italic, narrow; heavy: bold sans
export const text = (value: string, x: number, y: number, size: number, color = P.ink, width = Infinity, left = false, mono = false, serif = false): Icon => {
  const face = !mono && !serif ? sk?.face : undefined, em = mono ? MONO_EM : serif ? SERIF_EM : face ? FACE_EM[face] : P.em, s = Math.min(size, Math.floor(width / (Math.max(1, value.length) * em))), w = value.length * s * em;
  return at([{ d: `M${left ? 0 : -w / 2} 0 h${Math.max(1, w)}`, text: value, size: s, color, left, ...(mono && { mono }), ...(serif && { serif }), ...(face && { face }) }], x, y);
};
// a card title: bold sans in the studio look (wider letters, so it is fitted with HEAVY_EM), the page's own lettering otherwise
const ttl = (v: string, x: number, y: number, size: number, color = P.ink, width = Infinity, left = false): Icon => {
  if (!sk?.title) return text(v, x, y, size, color, width, left);
  const value = sk.upper ? v.toUpperCase() : v, em = FACE_EM[sk.title], s = Math.min(size, Math.floor(width / (Math.max(1, value.length) * em))), w = value.length * s * em;
  return at([{ d: `M${left ? 0 : -w / 2} 0 h${Math.max(1, w)}`, text: value, size: s, color, left, face: sk.title, ...(sk.bold && { bold: true }) }], x, y);
};
// an editorial headline (Spotlight): small words in serif italic, the rest in heavy sans, the last of those in the
// accent, as in a motion-design reel ("the REEL and my RECORDING"). One part per word, so each word can come in on
// its own; all share a baseline at y, left-aligned from x, shrunk together to fit width
const SMALL = new Set("the a an and or of in on at to for my your our is are was with by from how why what vs its it as be this that into about".split(" "));
// o.accent: the words to colour (the AI's pick; else the last key word), o.center: centred on x, o.ink / o.hi: colours
type HeadOpts = { accent?: string; center?: boolean; ink?: string; hi?: string };
// letter advances (per mille of the size, ASCII 32-126) of the bold sans and the serif italic, measured in the browser from the
// shipped fonts: headline words are placed by these, so no gap opens before the next word (an average em left 40px or more)
export const BOLD_W = [178,370,498,914,647,1046,793,311,379,379,540,660,357,600,378,506,708,403,597,611,654,614,602,559,632,602,378,398,660,660,660,583,927,712,691,774,740,595,585,808,733,279,393,679,543,893,741,878,648,878,661,647,542,718,697,1020,661,660,571,415,506,415,660,663,381,580,671,608,671,612,406,651,593,252,252,576,252,924,593,652,671,671,374,513,413,593,566,883,558,585,481,398,394,398,660], ITALIC_W = [170,275,374,629,424,591,525,235,346,346,449,531,219,426,219,258,461,248,404,373,394,387,411,365,437,414,299,301,531,531,531,358,665,457,479,475,536,454,411,514,545,250,251,499,414,665,542,540,469,541,525,424,461,537,458,653,545,478,427,326,256,326,431,372,355,474,431,351,474,348,273,401,476,288,266,447,240,745,521,414,450,425,368,302,272,508,412,609,450,418,385,320,252,320,531];
export const advance = (t: string, tbl: number[]) => [...t].reduce((n, ch) => n + (tbl[ch.charCodeAt(0) - 32] ?? 560) / 1000, 0);
const isSmall = (w: string) => SMALL.has(w.toLowerCase().replace(/[^a-z]/g, "")) || !/[a-z0-9]/i.test(w);
// a headline's width at `size` before it is shrunk to fit
export const headWidth = (value: string, size: number) => { const words = value.split(/\s+/).filter(Boolean); return words.reduce((n, w) => n + (isSmall(w) ? advance(w, ITALIC_W) * 0.8 : advance(w, BOLD_W)) * size, 0) + (words.length - 1) * size * 0.28; };
export function headline(value: string, x: number, y: number, size: number, width: number, o: HeadOpts = {}): Icon[] {
  const words = value.split(/\s+/).filter(Boolean), small = words.map(isSmall), norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const picked = new Set((o.accent ?? "").split(/\s+/).map(norm).filter(Boolean)), lit = (i: number) => (picked.size && words.some((w) => picked.has(norm(w))) ? picked.has(norm(words[i])) : i === small.lastIndexOf(false));
  const sz = (i: number) => (small[i] ? 0.8 : 1);
  const natural = headWidth(value, size), k = Math.min(1, width / Math.max(1, natural));
  let cx = o.center ? x - Math.min(natural, width) / 2 : x;
  return words.map((w, i) => {
    const s = size * k * sz(i), wd = advance(w, small[i] ? ITALIC_W : BOLD_W) * s, icon = at([{ d: `M0 0 h${Math.max(1, wd)}`, text: w, size: s, color: lit(i) ? o.hi ?? P.accent : o.ink ?? P.ink, left: true, ...(small[i] ? { serif: true } : { heavy: true }) }], cx, y);
    cx += wd + size * k * 0.28;
    return icon;
  });
}
const wrap = (s: string, chars: number, max: number) => {
  const rows: string[] = [];
  for (const word of s.split(" ")) if (rows.length && `${rows[rows.length - 1]} ${word}`.length <= chars) rows[rows.length - 1] += ` ${word}`; else rows.push(word);
  if (rows.length > max && max > 0) rows[max - 1] += "…"; // show that something was cut
  return rows.slice(0, max);
};
export const shape = (x: number, y: number, ...parts: Part[]) => at(parts, x, y);
// a skin draws a straight rule, not the wobbly hand underline
const flat = (x1: number, x2: number, y: number, color: string) => shape(0, 0, { d: `M${x1} ${y} L${x2} ${y}`, color });
const underline = (x1: number, x2: number, y: number, color: string) => sk ? flat(x1, x2, y, color) : shape(0, 0, { d: `M${x1} ${y} ${stroke(x1, y, x2, y, -5)}`, color });
const ring = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;

// small pictures drawn around (0,0), about 185 x 145 (y from -88 to 57)
const LIGHT = "#dbe8fd", PAPER = "#f6f8fb", SUN = "#fdf3c9";
const PICTURES: Record<IconName, Part[]> = {
  house: [
    { d: "M-92 -38 L-2 -88 L92 -38 Z", color: BLUE, fill: LIGHT },
    { d: "M-76 -38 L-76 52 L76 52 L76 -38", color: SLATE, fill: PAPER },
    { d: "M-17 52 L-17 -14 L17 -14 L17 52 Z", color: SLATE, fill: SUN },
    { d: "M-62 -22 h26 v24 h-26 Z M36 -22 h26 v24 h-26 Z", color: SLATE, fill: "#fff" },
    { d: "M-66 20 h30 v21 h-30 Z M-66 20 L-51 32 L-36 20", color: SLATE }],
  server: [
    { d: "M-62 -82 h124 v40 h-124 Z M-62 -34 h124 v40 h-124 Z M-62 14 h124 v40 h-124 Z", color: SLATE, fill: PAPER },
    { d: "M-46 -62 h44 M-46 -14 h44 M-46 34 h44", color: BLUE },
    { d: `${ring(40, -62, 5)} ${ring(40, -14, 5)} ${ring(40, 34, 5)}`, color: GREEN, fill: "#cdeab6" }],
  database: [
    { d: "M-62 -62 v100 a62 18 0 0 0 124 0 v-100", color: BLUE, fill: LIGHT },
    { d: ring(0, -62, 62, 18), color: BLUE, fill: "#eef5fe" },
    { d: "M-62 -12 a62 18 0 0 0 124 0", color: BLUE }],
  user: [
    { d: ring(0, -52, 28), color: SLATE, fill: SUN },
    { d: "M-58 52 q0 -64 58 -64 q58 0 58 64 Z", color: BLUE, fill: LIGHT }],
  phone: [
    { d: "M-36 -84 h72 q10 0 10 10 v128 q0 10 -10 10 h-72 q-10 0 -10 -10 v-128 q0 -10 10 -10 Z", color: SLATE, fill: PAPER },
    { d: "M-34 -66 h68 v98 h-68 Z", color: BLUE, fill: LIGHT },
    { d: ring(0, 46, 6), color: SLATE }],
  cloud: [{ d: "M-58 40 q-38 0 -34 -36 q5 -30 38 -26 q10 -42 56 -36 q42 6 42 42 q36 0 34 30 q-2 26 -30 26 Z", color: BLUE, fill: LIGHT }],
  lock: [
    { d: "M-32 -16 v-28 a32 32 0 0 1 64 0 v28", color: SLATE },
    { d: "M-54 -16 h108 v72 h-108 Z", color: BROWN, fill: SUN },
    { d: `${ring(0, 12, 9)} M0 21 v16`, color: BROWN }],
  globe: [
    { d: ring(0, -14, 62), color: BLUE, fill: LIGHT },
    { d: `M-62 -14 h124 M-54 -44 q54 14 108 0 M-54 16 q54 -14 108 0 ${ring(0, -14, 26, 62)}`, color: BLUE }],
  mail: [
    { d: "M-70 -54 h140 v96 h-140 Z", color: SLATE, fill: PAPER },
    { d: "M-70 -54 L0 4 L70 -54", color: RED }],
  clock: [
    { d: ring(0, -14, 64), color: SLATE, fill: PAPER },
    { d: "M0 -14 v-40 M0 -14 l30 18", color: NAVY },
    { d: "M0 -74 v8 M60 -14 h-8 M0 46 v-8 M-60 -14 h8", color: SLATE }],
  document: [
    { d: "M-48 -84 h66 l30 30 v108 h-96 Z", color: SLATE, fill: PAPER },
    { d: "M18 -84 v30 h30", color: SLATE },
    { d: "M-30 -30 h60 M-30 -6 h60 M-30 18 h40", color: BLUE }],
  search: [
    { d: ring(-14, -30, 42), color: BLUE, fill: LIGHT },
    { d: "M16 2 L58 46 M24 -6 L66 38 M58 46 L66 38", color: NAVY }],
  gear: [
    { d: Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return `M${40 * c} ${-15 + 40 * s} L${58 * c} ${-15 + 58 * s}`; }).join(" "), color: SLATE },
    { d: ring(0, -15, 42), color: SLATE, fill: PAPER },
    { d: ring(0, -15, 14), color: BLUE, fill: LIGHT }],
  code: [
    { d: "M-86 -84 h172 v136 h-172 Z", color: SLATE, fill: PAPER },
    { d: "M-86 -62 h172", color: SLATE },
    { d: "M-28 -40 L-54 -12 L-28 16 M28 -40 L54 -12 L28 16", color: BLUE },
    { d: "M12 -48 L-12 24", color: RED }],
  robot: [
    { d: `M0 -60 v-18 ${ring(0, -84, 6)}`, color: SLATE },
    { d: "M-56 -60 h112 v86 h-112 Z", color: BLUE, fill: LIGHT },
    { d: `${ring(-24, -26, 10)} ${ring(24, -26, 10)}`, color: NAVY, fill: NAVY },
    { d: "M-22 6 h44 M-56 -34 h-12 v24 h12 M56 -34 h12 v24 h-12", color: SLATE }],
  chart: [
    { d: "M-60 52 v-50 h28 v50 M-20 52 v-90 h28 v90 M20 52 v-70 h28 v70", color: BLUE, fill: LIGHT },
    { d: "M-80 -84 v136 h164", color: SLATE },
    { d: "M-50 -24 L-6 -62 L34 -44 L72 -82", color: RED }],
  rocket: STUDIO_ICONS.rocket, shield: STUDIO_ICONS.shield, bolt: STUDIO_ICONS.bolt, key: STUDIO_ICONS.key, bell: STUDIO_ICONS.bell, target: STUDIO_ICONS.target, book: STUDIO_ICONS.book, chip: STUDIO_ICONS.chip,
};
// a style with a skin draws the flat studio icons; the sketch look keeps its hand-drawn ones
const pics = (name: IconName): Part[] => (sk ? STUDIO_ICONS[name] : PICTURES[name]);
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi"];

// picture whose height is ph, centred on (x, y)
const picture = (name: IconName, x: number, y: number, ph: number) => { const s = ph / 145; return at(pics(name), x, y + 15.5 * s, s); };
// paths of any size, scaled so their own bounds fill a size x size square centred on (cx, cy)
export const fitted = (paths: PicPart[], cx: number, cy: number, size: number): Icon => {
  const pts = paths.flatMap((p) => pathRuns(p.d).flat()), bx = Math.min(...pts.map((q) => q[0])), by = Math.min(...pts.map((q) => q[1]));
  const bw = Math.max(10, Math.max(...pts.map((q) => q[0])) - bx), bh = Math.max(10, Math.max(...pts.map((q) => q[1])) - by), k = size / Math.max(bw, bh);
  return at(paths, cx - (bx + bw / 2) * k, cy - (by + bh / 2) * k, k);
};
// a card's picture: the one the brain drew for it, else the named icon
export const drawnPicture = (item: { icon?: IconName; pic?: PicPart[] }, x: number, y: number, ph: number): Icon => drawn(item, x, y, ph);
const drawn = (item: { icon?: IconName; pic?: PicPart[] }, x: number, y: number, ph: number): Icon => item.pic ? { ...fitted(item.pic, x, y, ph * 0.92), pic: true } : picture(item.icon!, x, y, ph); // pic: the card's own picture (document.ts reads it back)

// a card with neither a picture nor a motion of its own gets one made from its own words, a different recipe by title so a row of
// plain steps does not repeat itself (the AI is told to pick its own; this is the safety net)
export const spareAnim = (title: string, sub?: string) => autoAnim(title, sub);
const autoAnim = (title: string, sub = ""): Anim | undefined => {
  const words = sub.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).slice(0, 3), n = [...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 5;
  const base = words.length >= 3 ? words : [...words, "in", "out", "next"].slice(0, 3);
  return cleanAnim([{ kind: "bloom", core: title, tips: base }, { kind: "orbit", core: title, sats: base }, { kind: "layers", layers: base }, { kind: "belt", stages: base.slice(0, 3) }, { kind: "flow", nodes: [base[0], title, base[1]] }][n]);
};

// the draw test a card's picture takes before the learner sees it: an anim must put marks on the card at a few moments
// of its loop (drawn on a surface that only counts), a picture needs a part that is not paper white. A card that fails
// gets a working animation instead (and the review notes it, so the next prompt does better)
const PAPERISH = /^#(f{3}|f{6}|f[ef][ef]{4}|fbfaf7|fbf9f4)$/i;
export function picturesWell(item: { anim?: Anim; pic?: PicPart[]; icon?: IconName }): boolean {
  if (item.pic) return item.pic.some((p) => !PAPERISH.test(p.fill ?? p.color));
  if (item.icon) return true; // the studio and hand-drawn icons are fixed drawings, checked by the checks
  if (!item.anim) return false;
  let marks = 0;
  const count = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { if (k === "fill" || k === "stroke" || k === "fillText" || k === "strokeText") marks++; void a; return { width: 10 }; }), set: (o, k: string, v) => { o[k] = v; return true; } });
  try { for (const t of [0.6, 1.8, 3.2]) drawAnim(count as never, item.anim, { x: 0, y: 0, w: 228, h: 164 }, t, new Proxy({}, { get: () => "sans-serif" }) as Record<Font, string>); } catch { return false; }
  return marks >= 3;
}

function box(item: Extract<Item, { type: "box" }>, { x, y, w, h }: Rect): Icon[] {
  const c = toneOf(item);
  if (sk?.cards && item.at >= (sk.cardsFrom ?? 0) && h >= (w > h * 1.8 ? 130 : 160)) { // the Concepts card for every box of the lesson, so colours, fonts and scale match: a moving picture (or the icon) under the words
    return card(item, R(x, y, w, h), item.at + 1 - (sk.cardsFrom ?? 0), c.line, c);
  }
  const top = y - h / 2, left = x - w / 2, rad = Math.min(sk?.radius ?? 12, sk?.round ? h / 2.4 : h / 5);
  const out = sk
    ? [...(sk.shadow ? [shape(x + 4, y + 9, { d: rough(w, h, rad), color: `${c.line}00`, fill: `${c.line}2b`, deco: true })] : []), shape(x, y, { d: rough(w, h, rad), color: c.line, fill: c.fill }), ...(sk.tab ? [shape(left + 34, top, { d: rough(48, 9, 4.5), color: c.line, fill: c.line, deco: true })] : [])]
    : [shape(x, y, { d: rough(w, h, rad), color: c.line, fill: c.fill })];
  // the sub wraps; when it still does not fit, the letters shrink (down to 13) before anything is cut
  const notes = (from: number, step: number, size: number, tx: number, width: number, centre = false) => {
    let s = size, rows: string[] = [];
    for (let t = size; t >= 13; t--) {
      s = t; rows = wrap(item.sub ?? "", Math.floor(width / (t * P.em * 1.05)), Math.max(0, Math.floor((y + h / 2 - 8 - from) / (step * t / size)) + 1));
      if (!rows.at(-1)?.endsWith("…")) break;
    }
    rows.forEach((r, i) => out.push(text(r, tx, from + i * step * s / size, s, c.text, width, !centre)));
  };
  const has = item.icon || item.pic;
  if (has && w >= 2.2 * h && w >= 300) { // wide row: picture on the left, text beside it
    const t = h - 14, tx = left + t + 22, tw = w - t - 40;
    out.push(drawn(item, left + 7 + t / 2, y, t * 0.85), ttl(item.title, tx, y - (item.sub || item.tag ? h * 0.1 : -h * 0.1), Math.min(34, h * 0.36), c.text, tw, true));
    if (item.sub) out.push(text(item.sub, tx, y + h * 0.17, Math.min(24, h * 0.26), c.text, tw, true));
    if (item.tag) out.push(text(`Use for: ${item.tag}`, tx, y + h * 0.4, Math.min(21, h * 0.22), BROWN, tw, true));
  } else if (has && h >= 150 && w < 1.4 * h) { // tall card: picture on top
    const ph = Math.min(h * 0.38, w * 0.7), ty = top + ph + 34;
    out.push(drawn(item, x, top + 10 + ph / 2, ph), ttl(item.title, x, ty, Math.min(30, w * 0.2), c.text, w - 16));
    notes(ty + 22, 20, 19, x, w - 12, true);
  } else if (has && h >= 110) { // panel: small picture beside the title, notes underneath
    const ph = Math.min(64, h * 0.36), tx = left + 26 + ph * 1.3;
    out.push(drawn(item, left + 14 + ph * 0.65, top + 12 + ph / 2, ph), ttl(item.title, tx, top + 22 + ph / 2, Math.min(30, h * 0.3), c.text, x + w / 2 - tx - 12, true));
    notes(top + ph + 44, 25, 22, left + 16, w - 32);
  } else { // plain: centred title and sub (grow on big slots)
    const ts = Math.min(Math.max(36, h * 0.22), 80, h * 0.42), ss = Math.min(Math.max(27, h * 0.09), h * 0.3), sub = item.sub ?? "";
    const oneLine = sub.length * ss * P.em <= (w - 16) * 1.25, s2 = Math.min(ss, 22), rows = Math.floor((h * 0.36 - 6) / (s2 * 1.1)) + 1;
    if (!sub || oneLine || rows < 2) { // title with a one-line sub (shrunk to fit if needed)
      out.push(ttl(item.title, x, sub ? y - h * 0.07 : y + ts * 0.3, ts, c.text, w - 20));
      if (sub) out.push(text(sub, x, y + h * 0.27, ss, c.text, w - 16));
    } else { // long sub: wrap it under a raised title
      out.push(ttl(item.title, x, y - h * 0.12, ts, c.text, w - 20));
      notes(y + h * 0.14, s2 * 1.1, s2, x, w - 16, true);
    }
  }
  return out;
}

// ---- code window: a macOS editor (dark, three lights, the file name) with coloured code ----
const CODE = { bg: "#161b26", edge: "#2a3142", bar: "#232a38", plain: "#d7dae0", key: "#e5c07b", type: "#e8875b", str: "#98c379", num: "#d19a66", tag: "#8fa1c7", fn: "#61afef", note: "#6b7385" };
const KEYWORDS = new Set("import from export default class extends return const let var function if else for while do switch case break continue new this super true false null undefined None True False def async await yield try catch finally throw raise with as in of is not and or lambda pass public private protected static interface type enum struct impl fn pub use mod go func package select where match void int string bool echo".split(" "));
// one line of code as [text, colour] runs; hash: "#" starts a comment (Python, shell, Ruby, YAML)
export function tokens(line: string, hash: boolean): [string, string][] {
  const out: [string, string][] = [], re = new RegExp(`(\\/\\/.*${hash ? "|#.*" : ""})|("(?:\\\\.|[^"\\\\])*"?|'(?:\\\\.|[^'\\\\])*'?|\`[^\`]*\`?)|(<\\/?[A-Za-z][\\w.-]*|\\/?>)|(\\b\\d[\\d._]*\\b)|([A-Za-z_$][\\w$]*)|(\\s+)|(.)`, "g");
  let inside = false; // between a JSX/HTML tag's ">" and the next "<": plain words
  for (const m of line.matchAll(re)) {
    const [t, comment, str, tag, num, word] = m;
    if (tag) inside = tag.endsWith(">");
    const color = comment ? CODE.note : tag ? CODE.tag : inside ? CODE.plain : str ? CODE.str : num ? CODE.num
      : word ? (KEYWORDS.has(word) ? CODE.key : /^[A-Z]/.test(word) ? CODE.type : line[m.index! + word.length] === "(" ? CODE.fn : CODE.plain) : CODE.plain;
    if (out.length && out[out.length - 1][1] === color) out[out.length - 1][0] += t; else out.push([t, color]); // runs of one colour join
  }
  return out;
}
export const panel = (w: number, h: number, r: number) => `M${-w / 2 + r} ${-h / 2} H${w / 2 - r} Q${w / 2} ${-h / 2} ${w / 2} ${-h / 2 + r} V${h / 2 - r} Q${w / 2} ${h / 2} ${w / 2 - r} ${h / 2} H${-w / 2 + r} Q${-w / 2} ${h / 2} ${-w / 2} ${h / 2 - r} V${-h / 2 + r} Q${-w / 2} ${-h / 2} ${-w / 2 + r} ${-h / 2} Z`;
function code(item: Extract<Item, { type: "code" }>, { x, y, w, h }: Rect): Icon[] {
  const bar = Math.min(40, Math.max(24, h * 0.1)), pad = Math.max(14, w * 0.045), room = h - bar - 2 * pad, MIN = 10;
  // more lines than fit at the smallest readable size: show what fits, then how many are left (never spill out of the window)
  const fit = Math.max(2, Math.floor(room / (MIN * 1.45))), lines = item.lines.length > fit ? [...item.lines.slice(0, fit - 1), `⋯ ${item.lines.length - fit + 1} more lines`] : item.lines;
  const cols = Math.max(12, ...lines.map((l) => l.length));
  const size = Math.max(MIN, Math.min(30, (w - 2 * pad) / (cols * MONO_EM), room / (lines.length * 1.45))), lh = size * 1.45;
  const top = y - h / 2, left = x - w / 2, hash = /^(py|python|sh|bash|shell|zsh|rb|ruby|yaml|yml|toml|r)$/i.test(item.lang ?? "");
  const out: Icon[] = [shape(x, y, { d: panel(w, h, 12), color: CODE.edge, fill: CODE.bg }, { d: `M${-w / 2} ${-h / 2 + bar} H${w / 2}`, color: CODE.bar })];
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => out.push(shape(left + bar * 0.6 + i * bar * 0.55, top + bar / 2, { d: ring(0, 0, bar * 0.17), color: c, fill: c })));
  if (item.title) out.push(text(item.title, x, top + bar / 2 + bar * 0.17, bar * 0.42, CODE.note, w - bar * 4, false, true));
  const block = lines.length * lh, y0 = top + bar + Math.max(pad, (h - bar - block) / 2) + size * 0.85; // code sits in the middle of the window
  lines.forEach((line, row) => {
    if (line !== item.lines[row]) return void out.push(text(line, left + pad, y0 + row * lh, size, CODE.note, w - 2 * pad, true, true));
    let col = 0;
    for (const [t, c] of tokens(line, hash)) { if (t.trim()) out.push(text(t, left + pad + col * size * MONO_EM, y0 + row * lh, size, c, Infinity, true, true)); col += t.length; }
  });
  return out;
}

// ---- art: a drawing the AI writes as SVG paths in a 100 x 100 box, scaled into the slot, on an optional pattern ----
const inkOf = (k: Ink) => ({ ink: P.ink, muted: P.muted, accent: P.accent, blue: BLUE, red: RED, green: GREEN, amber: "#e0a020", white: "#ffffff" })[k];
const fillOf = (k: Ink) => (k === "ink" || k === "muted" || k === "white" ? inkOf(k) : k === "accent" ? `${P.accent}33` : ({ blue: "#dbe8fd", red: "#fdecec", green: "#eaf6e4", amber: "#fdf0c4" })[k]);
const star = (cx: number, cy: number, a: number) => { const b = a * 0.3; return `M${cx} ${cy - a} L${cx + b} ${cy - b} L${cx + a} ${cy} L${cx + b} ${cy + b} L${cx} ${cy + a} L${cx - b} ${cy + b} L${cx - a} ${cy} L${cx - b} ${cy - b} Z`; };
// a pattern filling a w x h panel centred on (0, 0), as one path
export function patternPath(kind: Pattern, w: number, h: number): string {
  const step = Math.max(16, Math.min(w, h) / 9), xs: number[] = [], ys: number[] = [];
  for (let v = -w / 2 + step / 2; v < w / 2; v += step) xs.push(v);
  for (let v = -h / 2 + step / 2; v < h / 2; v += step) ys.push(v);
  if (kind === "dots") return xs.flatMap((px) => ys.map((py) => ring(px, py, step * 0.07))).join(" ");
  if (kind === "grid") return [...xs.map((px) => `M${px} ${-h / 2} V${h / 2}`), ...ys.map((py) => `M${-w / 2} ${py} H${w / 2}`)].join(" ");
  if (kind === "lines") { const out: string[] = []; for (let v = -w / 2 - h; v < w / 2; v += step) out.push(`M${Math.max(v, -w / 2)} ${v < -w / 2 ? -h / 2 + (-w / 2 - v) : -h / 2} L${Math.min(v + h, w / 2)} ${v + h > w / 2 ? h / 2 - (v + h - w / 2) : h / 2}`); return out.join(" "); }
  if (kind === "waves") return ys.map((py) => `M${-w / 2} ${py} ${xs.map((px) => `Q${px} ${py - step * 0.35} ${px + step / 2} ${py} T${Math.min(w / 2, px + step)} ${py}`).join(" ")}`).join(" ");
  return xs.flatMap((px, i) => ys.filter((_, j) => (i * 7 + j * 3) % 5 === 0).map((py) => star(px, py, step * 0.16))).join(" "); // stars, scattered
}
function art(item: Extract<Item, { type: "art" }>, { x, y, w, h }: Rect): Icon[] {
  const cap = item.caption ? Math.min(30, Math.max(18, h * 0.08)) : 0, side = Math.min(w - 16, h - 16 - cap * 1.6), top = y - h / 2 + (h - side - cap * 1.6) / 2;
  const out: Icon[] = [];
  if (item.pattern) out.push(shape(x, y, { d: panel(w, h, 12), color: P.frameLine, fill: P.frameFill }, { d: patternPath(item.pattern, w - 4, h - 4), color: P.frameLine, ...(item.pattern !== "grid" && item.pattern !== "lines" && item.pattern !== "waves" && { fill: P.frameLine }) }));
  // the drawing's own bounds fill the square (models often draw small, in a corner of the box)
  out.push(fitted(item.paths.map((p) => ({ d: p.d, color: inkOf(p.color), ...(p.fill && { fill: fillOf(p.fill) }) })), x, top + side / 2, side * 0.92));
  if (item.caption) out.push(text(item.caption, x, top + side + cap * 1.25, cap, P.ink, w - 16));
  return out;
}

// poster heading (rows styles): the title with its last words in colour, a typewriter subtitle
function heading(title: string, accent: string, subtitle: string, pw: number): Icon[] {
  if (accent && !title.toLowerCase().includes(accent.toLowerCase())) accent = accent.split(" ").at(-1)!; // models paraphrase: colour its last word
  const s = Math.min(54, Math.floor((pw - 80) / advance(title, BOLD_W))), from = accent ? title.toLowerCase().indexOf(accent.toLowerCase()) : -1;
  const parts = from < 0 ? [[title, P.ink]] : [[title.slice(0, from), P.ink], [title.slice(from, from + accent.length), P.hi], [title.slice(from + accent.length), P.ink]];
  let x = 40;
  const words = parts.filter(([t]) => t).map(([t, color]) => { const wd = advance(t, BOLD_W) * s, icon = at([{ d: `M0 0 h${Math.max(1, wd)}`, text: t, size: s, color, left: true, heavy: true }], x, 70); x += wd; return icon; });
  return [...words,
    text(subtitle, 40, 108, 15, P.ink, pw - 80, true, true)];
}

// a numbered concept card (rows styles): title and number, a tagline in the row's colour, a picture, a "• TAG ↗" foot
const ROWS = ["#6d5bd0", "#c8692f", "#4c8b57"];
function card(item: Extract<Item, { type: "box" }>, { x, y, w, h }: Rect, n: number, color: string, tone?: { line: string; fill: string }): Icon[] {
  if (!picturesWell(item)) { const anim = autoAnim(item.title, item.sub); item = { ...item, pic: undefined, icon: undefined, ...(anim && { anim }) }; } // the draw test: never an empty card
  const top = y - h / 2, left = x - w / 2, right = x + w / 2, bottom = y + h / 2;
  const mono = !sk?.face, tint = sk?.tinted && tone; // a skin with its own lettering keeps it for the small words too
  const out = [shape(x, y, { d: rough(w, h, tint ? 30 : 14), color: tint ? tone.line : "#e6e1d6", fill: tint ? tone.fill : "#fbfaf7" }), ...(sk?.cards && !tint ? [shape(left + 34, top, { d: rough(48, 8, 4), color, fill: color, deco: true })] : [])]; // the Whiteboard's cards wear their tone as a tab
  if (w > h * 1.8) { // a wide card (landscape video): big words on the left, the picture fills the right, number beside the tag
    const tw = w * 0.4, subs = wrap(item.sub ?? "", Math.floor(tw / (16 * MONO_EM)), 3), pl = left + tw + 24;
    out.push(text(item.title, left + 18, top + 40, 30, P.ink, tw + 10, true));
    subs.forEach((r, i) => out.push(text(r, left + 18, top + 68 + 21 * i, 16, color, tw, true, mono)));
    out.push(text(`${String(n).padStart(2, "0")}${item.tag ? `  •  ${item.tag.toUpperCase()}` : ""}`, left + 18, bottom - 16, 14, "#52525b", tw + 10, true, mono));
    if (item.pic) out.push(drawn(item, (pl + right - 10) / 2, y, Math.min(150, h - 24)));
    else if (item.anim) out.push(shape(0, 0, { d: `M${pl} ${top + 10} H${right - 10} V${bottom - 10} H${pl} Z`, anim: item.anim }));
    else if (item.icon) out.push(picture(item.icon, (pl + right - 10) / 2, y, Math.min(150, h - 24)));
    return out;
  }
  const f = Math.min(1.3, Math.max(1, h / 264)); // a taller card (portrait video) gets bigger words
  out.push((sk?.cards ? ttl : text)(item.title, left + 16, top + 30 * f, 22 * f, P.ink, w - 64, true), text(String(n).padStart(2, "0"), right - 32, top + 26 * f, 12 * f, P.muted, 24 * f, true, mono));
  const tw = w - 32, subs = wrap(item.sub ?? "", Math.floor(tw / (12 * f * MONO_EM)), 2), pt = top + (56 + 15 * subs.length) * f; // a long tagline wraps, never shrinks
  subs.forEach((r, i) => out.push(text(r, left + 16, top + (50 + 15 * i) * f, 12 * f, color, tw, true, mono)));
  const pl = left + 12, px = (pl + right - 12) / 2, b = bottom - 30 * f;
  if (item.pic) out.push(drawn(item, px, (pt + b + 4) / 2, Math.min(120 * f, b + 4 - pt))); // a picture the brain designed for this very card
  else if (item.anim) out.push(shape(0, 0, { d: `M${pl} ${pt} H${right - 12} V${b} H${pl} Z`, anim: item.anim })); // the engine animates it
  else if (item.icon) out.push(picture(item.icon, px, (pt + b + 4) / 2, Math.min(120 * f, b + 4 - pt)));
  if (item.tag) out.push(text(`• ${item.tag.toUpperCase()}`, left + 16, bottom - 12 * f, 11 * f, "#52525b", w - 60, true, mono), text("↗", right - 26, bottom - 12 * f, 13 * f, P.muted, 16 * f, true));
  return out;
}

function list(item: Extract<Item, { type: "list" }>, { x, y, w, h }: Rect, start: number): Icon[] {
  const tone = item.mark === "check" ? P.tones.green : item.mark === "cross" ? P.tones.red : undefined, left = x - w / 2 + 16;
  const out: Icon[] = tone ? [shape(x, y, { d: rough(w, h, 10), color: tone.line, fill: tone.fill })] : [];
  let top = y - h / 2 + 8;
  if (item.title) { out.push(text(item.title, left, top + 22, 25, tone?.text ?? P.muted, w - 32, true)); top += 32; }
  const rowH = Math.min(48, (y + h / 2 - 6 - top) / item.points.length), size = Math.min(28, rowH * 0.66);
  item.points.forEach((p, i) => {
    const by = top + rowH * (i + 0.5) + size * 0.32, my = by - size * 0.32;
    out.push(item.mark === "check" ? shape(left + 10, my, { d: "M-9 0 l6 7 l12 -14", color: GREEN })
      : item.mark === "cross" ? shape(left + 10, my, { d: "M-7 -7 l14 14 M7 -7 l-14 14", color: RED })
      : item.mark === "dot" ? shape(left + 10, my, { d: ring(0, 0, 4), color: P.ink, fill: P.ink })
      : text(item.mark === "roman" ? `${ROMAN[i]}.` : `${start + i}.`, left, by, size, item.mark === "roman" ? BROWN : P.accent, 40, true),
      text(p, left + 40, by, size, P.ink, w - 72, true));
  });
  return out;
}

type Placed = Rect;
type Pt = [number, number];
// does the segment come within pad of the rect?
const near = ([x1, y1]: Pt, [x2, y2]: Pt, r: Rect, pad: number) => {
  for (let k = 0; k <= 30; k++) { const x = x1 + ((x2 - x1) * k) / 30, y = y1 + ((y2 - y1) * k) / 30; if (Math.abs(x - r.x) < r.w / 2 + pad && Math.abs(y - r.y) < r.h / 2 + pad) return true; }
  return false;
};
const clearOf = (pts: Pt[], obstacles: Rect[], pad = 5) => pts.slice(1).every((q, i) => obstacles.every((r) => !near(pts[i], q, r, pad)));

// An arrow from card a to card b that goes around everything in `obstacles` (other cards, lane titles, earlier labels):
// the first clear route of straight, elbow, detour over or under the row, or entering b from the side.
// ponytail: fixed candidate routes, not a grid path-finder; add one if boards ever get dense enough to need it
// wires: earlier arrows' segments; a route that keeps off them wins, else the first route clear of cards as before
function arrow(a: Placed, b: Placed, label: string | undefined, obstacles: Rect[], pw = W, wires: Rect[] = [], frames: Rect[] = []): { icons: Icon[]; label?: Rect; wires: Rect[] } {
  const flat = Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2, dx = Math.sign(b.x - a.x) || 1, dy = Math.sign(b.y - a.y) || 1;
  const aEdge = (side: "x" | "y", s: number): Pt => side === "x" ? [a.x + (s * a.w) / 2 + s * 3, a.y] : [a.x, a.y + (s * a.h) / 2 + s * 5];
  const bEdge = (side: "x" | "y", s: number): Pt => side === "x" ? [b.x - (s * b.w) / 2 - s * 6, b.y] : [b.x, b.y - (s * b.h) / 2 - s * 7];
  const routes: Pt[][] = [];
  if (flat) {
    routes.push([aEdge("x", dx), bEdge("x", dx)]);
    for (const off of [-60, 60, -100, 100]) if (Math.abs(off) < Math.min(a.h, b.h) / 2 - 16) routes.push([[a.x + dx * (a.w / 2) + dx * 3, a.y + off], [b.x - dx * (b.w / 2) - dx * 6, b.y + off]]); // a card sits between: hop past it level, out of one side and into the other, no detour round the row
    for (const off of [16, 26, 36]) for (const s of [-1, 1]) { // over the top, then under the bottom
      const y = s < 0 ? Math.min(a.y - a.h / 2, b.y - b.h / 2) - off : Math.max(a.y + a.h / 2, b.y + b.h / 2) + off;
      routes.push([[a.x, a.y + (s * a.h) / 2], [a.x, y], [b.x, y], [b.x, b.y + (s * b.h) / 2 + s * 7]]);
    }
  } else {
    const [x1, y1] = aEdge("y", dy), yEnd = bEdge("y", dy)[1], ym = (y1 + yEnd) / 2;
    if (Math.abs(b.x - a.x) < Math.min(a.w, b.w) / 2) routes.push([[(a.x + b.x) / 2, y1], [(a.x + b.x) / 2, yEnd]]);
    for (const k of [0, 0.3, -0.3]) { const xd = b.x + dx * k * b.w; routes.push([[x1, y1], [x1, ym], [xd, ym], [xd, yEnd]]); }
    for (const s of [-dx, dx]) { const xs = b.x + s * (b.w / 2 + 18); routes.push([[x1, y1], [x1, ym], [xs, ym], [xs, b.y], [b.x + (s * b.w) / 2 + s * 6, b.y]]); }
    routes.push([[x1, y1], [b.x, yEnd]]);
    for (const s of [-dx, dx]) { // a bracket round the outside: out of a's side, along, into b's side (when the gap between them is taken)
      const xs = s < 0 ? Math.min(a.x - a.w / 2, b.x - b.w / 2) - 18 : Math.max(a.x + a.w / 2, b.x + b.w / 2) + 18;
      if (xs > 10 && xs < pw - 10) routes.push([[a.x + (s * a.w) / 2 + s * 3, a.y], [xs, a.y], [xs, b.y], [b.x + (s * b.w) / 2 + s * 6, b.y]]);
    }
  }
  const pts = routes.find((r) => clearOf(r, obstacles) && clearOf(r, wires, 11)) ?? routes.find((r) => clearOf(r, obstacles)) ?? routes[0]; // 11: arrows closer than that read as one line
  const used = pts.slice(1).map((t, i) => R((t[0] + pts[i][0]) / 2, (t[1] + pts[i][1]) / 2, Math.abs(t[0] - pts[i][0]), Math.abs(t[1] - pts[i][1])));
  const [p, q] = pts.slice(-2), angle = Math.atan2(q[1] - p[1], q[0] - p[0]), [x2, y2] = q;
  const head = (side: number) => `M${x2} ${y2} L${x2 - 15 * Math.cos(angle + side)} ${y2 - 15 * Math.sin(angle + side)}`;
  const d = `M${pts[0][0]} ${pts[0][1]} ${pts.slice(1).map((t, i) => stroke(pts[i][0], pts[i][1], t[0], t[1], 3)).join(" ")} ${head(0.5)} ${head(-0.5)}`;
  const line = shape(0, 0, { d, color: sk?.arrow ?? P.arrow, flow: true });
  if (!label) return { icons: [line], wires: used };
  // label: beside a segment (middle first, then a third along), wherever it is clear of everything and of the arrow itself
  const heads = [0.5, -0.5].map((side) => [q, [x2 - 15 * Math.cos(angle + side), y2 - 15 * Math.sin(angle + side)]] as [Pt, Pt]); // the arrowhead is in the way too
  const segs = pts.slice(1).map((t, i) => [pts[i], t] as [Pt, Pt]).sort((u, v) => Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1]) - Math.hypot(u[1][0] - u[0][0], u[1][1] - u[0][1]));
  // a label that straddles a lane panel's edge reads as part of neither lane: first try labels wholly inside or wholly outside every panel
  const split = (r: Rect) => frames.some((f) => Math.abs(r.x - f.x) < (r.w + f.w) / 2 && Math.abs(r.y - f.y) < (r.h + f.h) / 2 && (r.x - r.w / 2 < f.x - f.w / 2 || r.x + r.w / 2 > f.x + f.w / 2 || r.y - r.h / 2 < f.y - f.h / 2 || r.y + r.h / 2 > f.y + f.h / 2));
  for (const strict of [true, false]) for (const size of crisp && !sk ? [25, 20] : [21, 18, 15]) { // hand-drawn letters are wider: a smaller size keeps the same footprint
    const lw = Math.min(label.length * size * P.em, 160), lh = size + 2;
    for (const t of [0.5, 0.33, 0.67]) for (const [u, v] of segs) {
      const mx = u[0] + (v[0] - u[0]) * t, my = u[1] + (v[1] - u[1]) * t, horiz = Math.abs(v[1] - u[1]) < Math.abs(v[0] - u[0]);
      for (const r of horiz ? [R(mx, my - lh / 2 - 5, lw, lh), R(mx, my + lh / 2 + 5, lw, lh)] : [R(mx + lw / 2 + 10, my, lw, lh), R(mx - lw / 2 - 10, my, lw, lh)])
        if (!(strict && split(r)) && r.x - r.w / 2 >= 8 && r.x + r.w / 2 <= pw - 8 && [...obstacles, ...wires].every((o) => !near([r.x - r.w / 2, r.y], [r.x + r.w / 2, r.y], o, r.h / 2 + 2)) && [a, b].every((o) => !near([r.x - r.w / 2, r.y], [r.x + r.w / 2, r.y], o, 8)) && [...segs, ...heads].every(([a1, b1]) => !near(a1, b1, r, 2)))
          return { icons: [line, ...(sk?.pill ? [shape(r.x, r.y, { d: rough(r.w + 8, r.h + 4, 8), color: "#e3e6f0", fill: "#ffffff", deco: true })] : []), text(label, r.x, r.y + size * 0.35, size, P.ink, r.w)], label: r, wires: used };
    }
  }
  return { icons: [line], wires: used }; // no room anywhere: the narration still says it
}

// natural size of each item; styles with fill: true stretch items to the whole slot instead
const SIZE = { box: [200, 120], log: [270, 130], icon: [190, 180], note: [250, 90], list: [270, 170], stat: [200, 110], code: [280, 190], art: [190, 180], scene: [860, 580] };
// first: how many slots earlier pages had, so numbering continues across pages
// marks: things arrows must stay clear of besides cards (lane titles, arrow labels); atOf: the slot of each placed id
type Page = { shot: Shot; placed: Map<string, Placed>; used: Set<number>; num: number; hub?: string; bySlot: Map<number, string>; first: number; marks: Rect[]; atOf: Map<string, number>; wires: Map<string, Rect[]>; clip?: number; pics?: Map<string, PicPart[]>; cast?: ReturnType<typeof castOf> }; // clip, pics: a clip story's seed, and its drawn objects by scene id (V3.06)

// the room a card has sideways: the distance to the nearest slot beside it on the same row (arrow labels need 110 of it between two cards)
const sideRoom = (style: Style, slot: Rect) => Math.min(slot.w + 100, ...style.slots.filter((o) => o !== slot && Math.abs(o.y - slot.y) < slot.h / 2).map((o) => Math.abs(o.x - slot.x)));

function draw(item: Item, page: Page, style: Style, marker: boolean): Icon[] {
  if (item.type === "footer") {
    if (page.clip !== undefined) return clipFoot(item.text, page.shot, page.clip);
    // one line at full size, else two lines (still big) rather than one small one
    const pw = style.w ?? W, fy = style.foot ?? 592;
    if (style.bare) { // a reel's closing line: centred mono words, no highlighter (wraps to two lines like the rest)
      const rows = wrap(item.text, Math.floor((pw - 80) / (26 * MONO_EM)), 2);
      if (rows.length > 1) page.shot.h = (page.shot.h ?? H) + 36;
      return rows.map((l, i) => text(l, pw / 2, fy + i * 36, 26, isDark(page.shot.paper) ? LIGHT_INK : P.ink, pw - 80, false, true));
    }
    const one = Math.floor((pw - 80) / (item.text.length * P.em));
    const lines = one >= 24 ? [item.text] : wrap(item.text, Math.floor((pw - 80) / (26 * P.em)), 2), s = Math.min(29, one >= 24 ? one : 26);
    if (lines.length > 1) page.shot.h = (page.shot.h ?? H) + 36; // the second line goes under the first: the page grows, nothing moves
    return lines.flatMap((l, i) => { const y = fy + i * 36, bw = l.length * s * P.em;
      return [...(marker ? [sk ? shape(40 + bw / 2, y - 9, { d: rough(bw + 28, 38, 19), color: sk.tones.blue.line, fill: sk.tones.blue.fill, deco: true }) : shape(40 + bw / 2, y - 9, { d: rough(bw + 16, 36, 8), color: "#f2d860", fill: "#fbefa6" })] : []), text(l, 40, y, s, P.ink, pw - 80, true)]; });
  }
  if (item.type === "link") {
    const a = page.placed.get(item.from), b = page.placed.get(item.to);
    if (!a || !b) return [];
    const ends = [page.atOf.get(item.from), page.atOf.get(item.to)], [nw, nh] = [270, 180]; // empty slots: the biggest item that could land there
    const cards = style.slots.flatMap((slot, i) => ends.includes(i) ? [] : [page.placed.get(page.bySlot.get(i) ?? "") ?? (style.fill ? slot : R(slot.x, slot.y, Math.min(nw, slot.w), Math.min(nh, slot.h)))]);
    const pw = style.w ?? W, footer = R(pw / 2, (style.foot ?? 592) - 9, pw - 64, 40); // where the footer line goes, drawn or not
    const { icons, label, wires } = arrow(a, b, item.label, [...cards, ...page.marks, footer], pw, [...page.wires].flatMap(([k, w]) => k.startsWith(`${item.from}>`) ? [] : w), style.frames); // arrows out of one card may share a trunk
    if (label) page.marks.push(label);
    page.wires.set(`${item.from}>${item.to}`, wires); // a link drawn again replaces its own
    return icons;
  }
  const slot = style.slots[item.at], [nw, nh] = SIZE[item.type];
  const r = style.fill ? slot : item.type === "box" && sk?.cards ? R(slot.x, slot.y, Math.min(slot.w, sideRoom(style, slot) - 110), slot.h) : R(slot.x, slot.y, Math.min(nw, slot.w), Math.min(nh, slot.h)), { x, y, w, h } = r; // an animated card is as tall as its slot (room for the picture) but not wider than 200, so arrow labels still fit between cards
  page.placed.set(item.id, r); page.atOf.set(item.id, item.at);
  if (style.motion && item.type === "scene") return page.clip !== undefined ? clipScene(item.idea && !item.stage && !item.pic && !item.widget && !item.anim ? { ...item, anim: cleanAnim(motionFor(item.head)) } : item /* a diagram until its drawing is there, or when it fails; never saved */, { shot: page.shot, clip: page.clip, pics: page.pics as Map<string, PicPart[]>, cast: page.cast ?? castOf(undefined, page.clip) }) : creativeScene(item, r, page);
  if (style.rows && item.type === "box") return card(item, r, page.first + item.at + 1, ROWS[Math.floor(item.at / 3) % ROWS.length]);
  if (style.numbered) { // badge in the top-left corner: the item's place in the whole lesson
    const n = String(page.first + item.at + 1), bx = x - w / 2 + 4, by = y - h / 2 + 4;
    return [...drawSlot(item, r, page), shape(bx, by, { d: ring(0, 0, 15), color: BROWN, fill: SUN }), text(n, bx, by + 8, 22, BROWN, 26)];
  }
  return drawSlot(item, r, page);
}

// a dark page colour (Creative's navy and charcoal stages): words on it are drawn light
const LIGHT_INK = "#f3f4f8";
// a Creative scene: the stage (its background preset, else two that alternate), a small kicker, the headline with the
// AI's accent phrase (two lines when one would be small), and one widget filling the rest: a moving recipe on a card,
// a big number that rolls up, or any other Code Reel widget (code, checklist, flow ...)
function creativeScene(item: Extract<Item, { type: "scene" }>, { x, y, w, h }: Rect, page: Page): Icon[] {
  const bg = BACKGROUNDS[item.bg ?? (page.shot.chapter % 2 ? "lilac" : "peach")], dark = "paper" in bg;
  page.shot.glow = bg.glow; if (dark) page.shot.paper = bg.paper;
  const ink = dark ? LIGHT_INK : P.ink, muted = dark ? "#a3abc4" : "#6b6b72", top = y - h / 2, out: Icon[] = [];
  let cy = top + 18;
  if (item.kicker) { out.push(text(item.kicker.toUpperCase(), x, cy + 6, 22, muted, w - 40, false, true)); cy += 40; }
  const size = Math.min(84, h * 0.12), words = item.head.split(" "), one = headWidth(item.head, size) <= (w - 40) * 1.25;
  const cut = one ? words.length : words.reduce((best, _, i) => (Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length) < Math.abs(words.slice(0, best).join(" ").length - words.slice(best).join(" ").length) ? i : best), 1);
  const lines = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")].filter(Boolean), s = Math.min(size, ...lines.map((l) => (size * (w - 40)) / headWidth(l, size)));
  lines.forEach((l) => { cy += s; out.push(...headline(l, x, cy, s, w - 40, { center: true, accent: item.green, ink, hi: bg.glow })); cy += s * 0.25; });
  const room = { top: cy + 28, bottom: y + h / 2 - 8 }, rh = room.bottom - room.top;
  if (item.anim) { // the recipe's 228 x 164 box, as big as the room allows, on a card
    const cw = Math.min(w - 40, (rh * 228) / 164), ch = (cw * 164) / 228, cx0 = x - cw / 2, cy0 = room.top + (rh - ch) / 2;
    out.push(shape(x, cy0 + ch / 2, { d: panel(cw, ch, 22), color: dark ? "#2b3352" : "#e6e1d6", fill: "#fbfaf7" }),
      shape(0, 0, { d: `M${cx0 + 14} ${cy0 + 12} H${cx0 + cw - 14} V${cy0 + ch - 12} H${cx0 + 14} Z`, anim: item.anim }));
  } else if (item.widget?.kind === "number") { // a big number in the accent: rolls up as it comes in
    const vs = Math.min(220, rh * 0.55, ((w - 40) / Math.max(1, item.widget.value.length)) / HEAVY_EM), ny = room.top + rh / 2 + vs * 0.3 - (item.widget.label ? vs * 0.11 + 20 : 0);
    out.push(...headline(item.widget.value, x, ny, vs, w - 40, { center: true, ink: bg.glow, hi: bg.glow }));
    if (item.widget.label) out.push(text(item.widget.label.toUpperCase(), x, ny + vs * 0.22 + 40, 26, muted, w - 40, false, true));
  } else if (item.widget) { // every other widget keeps its own colours, so it sits on a light card; code brings its own window
    const cw = Math.min(w - 40, 900), pad = item.widget.kind === "code" ? 0 : 24;
    if (pad) out.push(shape(x, room.top + rh / 2, { d: panel(cw, rh, 22), color: dark ? "#2b3352" : "#e6e1d6", fill: "#fbfaf7" }));
    out.push(...fitWidget(item.widget, x, room.top + pad, cw - 2 * pad, rh - 2 * pad, sceneCode(item.id)));
  }
  return out;
}
// the code window inside a scene is drawn the same as a code item
export const sceneCode = (id: string) => (lines: string[], title: string | undefined, lang: string | undefined, w: number, h: number) =>
  code({ id, type: "code", at: 0, lines, ...(title && { title }), ...(lang && { lang }) }, R(0, 0, w, h));

function drawSlot(item: Exclude<Item, { type: "link" | "footer" }>, r: Rect, page: Page): Icon[] {
  const { x, y, w, h } = r;
  switch (item.type) {
    case "box": return box(item, r);
    case "code": return code(item, r);
    case "art": return art(item, r);
    case "scene": { // its green words colour the video captions of this page
      const made = drawScene(item, x, y, w, h, sceneCode(item.id));
      page.shot.keys = [...(page.shot.keys ?? []), ...made.keys];
      return made.icons;
    }
    case "list": {
      if (h < 100) return box({ id: item.id, type: "box", at: item.at, title: item.title ?? item.points[0], sub: item.points.slice(item.title ? 0 : 1).join(", ") }, r); // too small for rows
      const icons = list(item, r, page.num); if (item.mark === "num") page.num += item.points.length; return icons; }
    case "log": {
      const k = Math.min(1.4, h / 130), cw = (w - 44) / Math.max(1, item.cells.length);
      return [shape(x, y, { d: rough(w, h), color: P.tones.blue.line, fill: P.tones.blue.fill }), text(item.title, x, y - 22 * k, 36 * k, P.ink, w - 20),
        ...item.cells.flatMap((c, i) => { const cx = x - (w - 44) / 2 + cw * (i + 0.5); return [shape(cx, y + 24 * k, { d: rough(cw - 3, 42 * k, 5), color: P.tones.blue.line, fill: P.cell }), text(c, cx, y + 33 * k, 27 * k, P.ink, cw - 8)]; })];
    }
    case "icon": {
      const s = Math.min(w / 190, h / 180, 1.8);
      return [at(pics(item.name), x, y, s), text(item.caption, x, y + 84 * s, 27 * Math.min(1.5, Math.max(0.8, s)), P.ink, w + 80)];
    }
    case "note": {
      const k = Math.min(1.8, Math.max(0.8, h / 90));
      return [...item.lines.map((l, i) => text(l, x, y - 14 * k + i * 36 * k, 31 * k, P.ink, w)), underline(x - w / 2 + 14, x + w / 2 - 14, y - 2 * k + (item.lines.length - 1) * 36 * k, RED)];
    }
    case "stat": {
      const c = toneOf(item), vs = Math.min(h * (item.label ? 0.5 : 0.65), 160);
      return [shape(x, y, { d: rough(w, h, 12), color: c.line, fill: c.fill }), text(item.value, x, y + vs * 0.32 - (item.label ? h * 0.1 : 0), vs, c.text, w - 24),
        ...(item.label ? [text(item.label, x, y + h * 0.36, Math.min(Math.max(22, h * 0.1), h * 0.22), c.text, w - 20)] : [])];
    }
  }
}

const frame = (r: Rect, label?: string, i = 0): Icon[] => [shape(r.x, r.y, { d: rough(r.w, r.h, 14), color: sk?.panel?.[i]?.line ?? P.frameLine, fill: sk?.panel?.[i]?.fill ?? P.frameFill }),
  ...(label ? [text(label.toUpperCase(), r.x - r.w / 2 + 16, r.y - r.h / 2 + 24, 22, P.label, r.w - 32, true)] : [])];
// where a frame's title sits, so arrows keep clear of it
const frameTitle = (r: Rect, label: string) => { const w = Math.min(label.length * 22 * P.em, r.w - 32); return R(r.x - r.w / 2 + 16 + w / 2, r.y - r.h / 2 + 16, w, 24); };

// ---- checking AI output ----
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const clip = (v: unknown, max: number) => {
  let s = typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "";
  if (s.length > max) { s = s.slice(0, max).replace(/[\ud800-\udbff]$/, ""); const cut = s.lastIndexOf(" "); if (cut > max / 2) s = s.slice(0, cut); s = s.replace(/\s+(?:and|or|of|the|a|an|to|for|with|in|on|at|by|&|\+|-)$/i, ""); } // stop at a whole word, not on a joining word
  return /^[.…\s_-]*$/.test(s) ? "" : s; // "..." and similar filler counts as empty
};
const idOf = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20) : "");
const many = (v: unknown, count: number, max: number) => (Array.isArray(v) ? v.slice(0, count).map((x) => clip(x, max)).filter(Boolean) : []);
const isIcon = (v: unknown): v is IconName => ICON_NAMES.includes(v as IconName);
const isTone = (v: unknown): v is Tone => typeof v === "string" && Object.hasOwn(TONES, v);
const SLOT_TYPES = new Set(["box", "log", "icon", "house", "note", "list", "stat", "code", "art", "scene"]);
// code keeps its indentation (tabs become 2 spaces); long lines are cut
  // eslint-disable-next-line no-control-regex -- strips control characters from AI code lines
const codeLines = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : []).slice(0, 16).map((l) => (typeof l === "string" ? l.replace(/\t/g, "  ").replace(/[\r\u0000-\u0008]/g, "").trimEnd().slice(0, 60) : ""));
// an art path: SVG path commands only, every point inside the 100 x 100 box (a little bleed allowed)
export const MAX_PATH = 2400, MAX_PARTS = 40; // one shape's path data, and the shapes in one card's picture
const PATH = /^[MmLlHhVvQqCcSsTtAaZz0-9eE.,\s-]+$/;
const artPath = (v: unknown) => {
  const d = typeof v === "string" ? v.trim() : "";
  if (!d || d.length > MAX_PATH || !PATH.test(d) || !/^[Mm]/.test(d)) return "";
  const pts = pathRuns(d).flat();
  return pts.length && pts.every(([px, py]) => Number.isFinite(px) && Number.isFinite(py) && px >= -10 && px <= 110 && py >= -10 && py <= 110) ? d : "";
};
const isInk = (v: unknown): v is Ink => INKS.includes(v as Ink);
// a card's own picture: 2 to 16 solid shapes inside the 100 x 100 box, hex colours; anything else is dropped (the card keeps its icon or motion).
// A shape is a primitive the model can place without path maths (circle, ellipse, rect, poly, line) or a raw path.
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i, PIC_FALLBACK = ["#4f6df5", "#2fa37b", "#e8a23a", "#e5566d"];
const n1 = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const f1 = (v: number) => String(Math.round(v * 10) / 10);
const turn = (px: number, py: number, cx: number, cy: number, deg: number): [number, number] => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = px - cx, dy = py - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
export function primitive(o: Obj): string {
  const kind = o.s, rot = n1(o.rot), pts = (Array.isArray(o.pts) ? o.pts.slice(0, 24) : []).map((q): [number, number] => (Array.isArray(q) ? [n1(q[0]), n1(q[1])] : [0, 0]));
  if (kind === "circle" || kind === "ellipse") {
    const x = n1(o.x), y = n1(o.y), rx = kind === "circle" ? n1(o.r) : n1(o.rx), ry = kind === "circle" ? rx : n1(o.ry);
    if (rx <= 0 || ry <= 0 || rx > 60 || ry > 60) return "";
    const [ax, ay] = turn(x - rx, y, x, y, rot), [bx, by] = turn(x + rx, y, x, y, rot), arc = `A${f1(rx)} ${f1(ry)} ${f1(rot)} 1 0`;
    return `M${f1(ax)} ${f1(ay)} ${arc} ${f1(bx)} ${f1(by)} ${arc} ${f1(ax)} ${f1(ay)} Z`;
  }
  if (kind === "rect") {
    const x = n1(o.x), y = n1(o.y), w = n1(o.w), h = n1(o.h), r = Math.max(0, Math.min(n1(o.r), w / 2, h / 2));
    if (w <= 0 || h <= 0) return "";
    if (!rot && r > 0) return `M${f1(x + r)} ${f1(y)} H${f1(x + w - r)} Q${f1(x + w)} ${f1(y)} ${f1(x + w)} ${f1(y + r)} V${f1(y + h - r)} Q${f1(x + w)} ${f1(y + h)} ${f1(x + w - r)} ${f1(y + h)} H${f1(x + r)} Q${f1(x)} ${f1(y + h)} ${f1(x)} ${f1(y + h - r)} V${f1(y + r)} Q${f1(x)} ${f1(y)} ${f1(x + r)} ${f1(y)} Z`;
    return `M${[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => turn(px, py, x + w / 2, y + h / 2, rot).map(f1).join(" ")).join(" L")} Z`;
  }
  if (kind === "poly") return pts.length >= 3 ? `M${pts.map(([px, py]) => `${f1(px)} ${f1(py)}`).join(" L")} Z` : "";
  if (kind === "line") {
    if (pts.length < 2) return "";
    if (!o.curve || pts.length < 3) return `M${pts.map(([px, py]) => `${f1(px)} ${f1(py)}`).join(" L")}`;
    const mid = (a: [number, number], b: [number, number]) => `${f1((a[0] + b[0]) / 2)} ${f1((a[1] + b[1]) / 2)}`; // smooth: each point is a control, the path passes through the midpoints
    return `M${f1(pts[0][0])} ${f1(pts[0][1])} ${pts.slice(1, -1).map((q, i) => `Q${f1(q[0])} ${f1(q[1])} ${mid(q, pts[i + 2])}`).join(" ")} L${f1(pts.at(-1)![0])} ${f1(pts.at(-1)![1])}`;
  }
  return typeof o.d === "string" ? o.d : "";
}
// a part's move as the renderer takes it: a known verb, numbers clamped, its own bounds measured here (never trusted)
const MAX_MOVES = 12, cl = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, n1(v)));
function cleanMove(v: unknown, d: string): Move | undefined {
  const o = obj(v), verb = o.v as Move["v"], pts = pathRuns(d).flat();
  if (!VERBS.includes(verb) || !pts.length) return undefined;
  const x = Math.min(...pts.map((q) => q[0])), y = Math.min(...pts.map((q) => q[1])), pin = PINS.find((p) => p === o.pin);
  const flow = verb === "flow" && (n1(o.dx) || n1(o.dy)), turn = Array.isArray(o.o) && o.o.length === 2;
  if (verb === "flow" && !flow) return undefined; // a flow needs somewhere to go
  return { v: verb, at: ((n1(o.at) % 1) + 1) % 1, box: [x, y, Math.max(...pts.map((q) => q[0])) - x, Math.max(...pts.map((q) => q[1])) - y], ...(pin && { pin }),
    ...(flow && { dx: cl(o.dx, -110, 110), dy: cl(o.dy, -110, 110) }), ...(turn && { o: [cl((o.o as unknown[])[0], -10, 110), cl((o.o as unknown[])[1], -10, 110)] as [number, number] }) };
}
export function cleanPic(v: unknown): PicPart[] | undefined {
  const parts = compose(v).slice(0, MAX_PARTS).flatMap((x, i) => { // parts that say where they sit are placed first (compose.ts)
    const o = obj(x), d = artPath(primitive(o)), line = o.fill === "none" || o.s === "line" || (!o.s && o.fill === undefined && HEX.test(String(o.color))) /* a checked picture checked again: its open line stays a line */, fill = HEX.test(String(o.fill)) ? String(o.fill) : line ? undefined : PIC_FALLBACK[i % 4];
    const color = HEX.test(String(o.color)) ? String(o.color) : fill ?? PIC_FALLBACK[0], move = d && cleanMove(o.move, d);
    return d ? [{ d, color, ...(fill && { fill }), ...(move && { move }) }] : [];
  });
  let moves = 0, last = ""; // a few moving parts read (a ring of blades is several shapes); more is noise. Shapes that move together about one point are one thing
  for (const p of parts) if (p.move) { const { v, at, o, dx, dy } = p.move, key = o ? [v, at, o, dx, dy].join() : ""; if (!key || key !== last) moves++; last = key; if (moves > MAX_MOVES) delete p.move; }
  const pts = parts.flatMap((p) => pathRuns(p.d).flat());
  return parts.length >= 2 && Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0])) >= 25 && Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1])) >= 25 ? parts : undefined;
}
// split a step into sentences so each gets its own caption and pause
export const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).reduce<string[]>((out, x) => (out.length && x.length < 14 ? (out[out.length - 1] += ` ${x}`) : out.push(x), out), []).slice(0, 8);

// used: taken slots on this page (absent when only re-checking items sent back by a client)
type Ctx = { motion?: boolean; slots: number; used?: Set<number>; ids: Set<string>; here: Set<string>; links: Set<string>; footer: boolean };

// the asked-for slot ([col,row] is accepted for the 3-column whiteboard) if free, else the first free one; null when full
function slotFor(v: unknown, ctx: Ctx): number | null {
  const want = Array.isArray(v) ? Number(v[0]) + 3 * Number(v[1]) : Number(v), ok = Number.isInteger(want) && want >= 0 && want < ctx.slots;
  if (!ctx.used) return ok ? want : 0;
  if (ok && !ctx.used.has(want)) return want;
  for (let i = 0; i < ctx.slots; i++) if (!ctx.used.has(i)) return i;
  return null;
}

// Creative shows scenes only. Models often answer with the ordinary items (box, stat, list, code), so each one becomes the
// scene that says the same thing: its title is the headline, a number or a list becomes the moving widget.
// a converted box has no motion of its own, so code gives it one that suits its name (a store holds, a service passes things on)
const motionFor = (title: string): Obj => /data|db|store|storage|cache|redis|memory|index|metadata|disk/i.test(title) ? { kind: "cube", label: title } : { kind: "flow", nodes: ["request", title, "result"] };
function asScene(r: Obj): Obj {
  const head = r.head ?? r.title ?? r.label ?? r.caption, base = { ...r, type: "scene", head };
  if (r.type === "stat" && !r.widget) return { ...base, head: r.label ?? r.value, widget: { kind: "number", value: r.value, label: r.label } };
  if (r.type === "list" && !r.widget) return { ...base, widget: { kind: "checklist", title: r.title, rows: (Array.isArray(r.points ?? r.items) ? (r.points ?? r.items) as unknown[] : []).map((text) => ({ text })) } };
  if (r.type === "code" && !r.widget) return { ...base, widget: { kind: "code", title: r.title, lang: r.lang, lines: r.lines ?? r.code } };
  if (r.type === "note" && !r.widget) return { ...base, head: Array.isArray(r.lines) ? r.lines.join(" ") : r.head, widget: undefined };
  return { ...base, kicker: r.kicker ?? r.tag ?? r.sub, ...(r.type === "box" && !r.anim && { anim: motionFor(String(head ?? "")) }) };
}

// an item the icon studio may draw a picture for: a card, or a scene whose widget (a list, code ...) is not its picture already
export const drawable = (i: Obj) => i.type === "box" || (i.type === "scene" && (!i.widget || (obj(i.widget).kind ?? "number") === "number"));
// the number a Creative story made as one clip carries in its header (V3.06); undefined for every other story
export const clipOf = (header: unknown): number | undefined => { const b = obj(obj(header).board), v = b.clip; return styleOf(b.style) === "creative" && Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1_000_000 ? (v as number) : undefined; };

export function cleanItem(raw: unknown, ctx: Ctx): Item | null {
  let r = obj(raw);
  if (ctx.motion && ["box", "stat", "list", "code", "note", "icon", "house"].includes(r.type as string)) r = asScene(r);
  const type = r.type === "house" ? "icon" : r.type;
  if (ctx.motion && type === "link") return null; // scenes are not wired together
  if (type === "link") {
    const from = idOf(r.from), to = idOf(r.to), key = `${from}>${to}`, label = clip(r.label, 20);
    if (from === to || !ctx.here.has(from) || !ctx.here.has(to) || ctx.links.has(key)) return null;
    ctx.links.add(key);
    return { type, from, to, ...(label && { label }) };
  }
  if (type === "footer") {
    const text = clip(r.text, 140); // the prompt asks for <= 60; a longer line shrinks to fit rather than losing words
    if (!text || ctx.footer) return null;
    ctx.footer = true;
    return { type, text };
  }
  const id = idOf(r.id);
  if (!SLOT_TYPES.has(type as string) || !id || ctx.ids.has(id)) return null;
  const at = slotFor(r.at, ctx);
  if (at === null) return null;
  const tone = isTone(r.tone) ? r.tone : undefined;
  let item: Item | null = null;
  if (type === "box" || (type === "icon" && !isIcon(r.name))) { // unknown picture: fall back to a labelled box
    const title = clip(r.title ?? r.caption ?? r.name, 24), sub = clip(r.sub, 70), tag = clip(r.tag, 24), icon = isIcon(r.icon) ? r.icon : undefined, anim = cleanAnim(r.anim), pic = cleanPic(r.pic ?? r.paths), idea = clip(r.idea, 60);
    if (title) item = { id, type: "box", at, title, ...(sub && { sub }), ...(icon && { icon }), ...(pic && { pic }), ...(idea && { idea }), ...(tag && { tag }), ...(tone && { tone }), ...(anim && { anim }) };
  } else if (type === "log") {
    const title = clip(r.title, 18);
    if (title) item = { id, type, at, title, cells: many(r.cells, 6, 4) };
  } else if (type === "icon") {
    item = { id, type, at, name: r.name as IconName, caption: clip(r.caption, 24) };
  } else if (type === "note") {
    const lines = many(r.lines, 3, 22);
    if (lines.length) item = { id, type, at, lines };
  } else if (type === "list") {
    const points = many(r.points ?? r.items, 6, 44), title = clip(r.title, 28), mark = MARKS.includes(r.mark as Mark) ? (r.mark as Mark) : "dot";
    if (points.length) item = { id, type, at, points, mark, ...(title && { title }) };
  } else if (type === "code") {
    const lines = codeLines(r.lines ?? r.code), title = clip(r.title, 30), lang = clip(r.lang, 10).toLowerCase();
    while (lines.length && !lines.at(-1)) lines.pop();
    if (lines.some(Boolean)) item = { id, type, at, lines, ...(title && { title }), ...(lang && { lang }) };
  } else if (type === "scene") {
    const scene = cleanScene(r, codeLines);
    if (scene) {
      const own = drawable({ ...r, type }), pic = own ? cleanPic(r.pic) : undefined, idea = own ? clip(r.idea, 60) : "", again = idOf(r.again), stage = own && !scene.anim && (!scene.widget || scene.widget.kind === "number") ? cleanAsk(r.stage) : undefined, lay = Number.isInteger(r.lay) && (r.lay as number) >= 0 && (r.lay as number) < 20_000 ? (r.lay as number) : undefined;
      item = { id, type, at, ...scene, ...(idea && { idea }), ...(pic && { pic }), ...(lay !== undefined && { lay }), ...(again && { again }), ...(stage && { stage }) };
    }
  } else if (type === "art") {
    const paths = (Array.isArray(r.paths) ? r.paths.slice(0, 12) : []).flatMap((x) => { const o = obj(x), d = artPath(o.d); return d ? [{ d, color: isInk(o.color) ? o.color : "ink", ...(isInk(o.fill) && { fill: o.fill }) }] : []; });
    const caption = clip(r.caption ?? r.title, 24), pattern = PATTERNS.includes(r.pattern as Pattern) ? (r.pattern as Pattern) : undefined;
    if (paths.length) item = { id, type, at, paths, ...(caption && { caption }), ...(pattern && { pattern }) };
  } else if (type === "stat") {
    const value = clip(r.value, 8), label = clip(r.label, 24);
    if (value) item = { id, type, at, value, ...(label && { label }), ...(tone && { tone }) };
  }
  if (!item) return null;
  ctx.ids.add(id); ctx.here.add(id); ctx.used?.add(at);
  return item;
}

// A lesson that grows one step at a time, so drawing can start before the AI has finished.
// Pages are pushed into `shots` as they open: a full page continues on a new one (up to 5; a bare style's scenes up to 12).
// keep: ids from the previous version that stay where they were (follow-up edits); they are drawn first.
// force: the style the user picked, which wins over the one the AI wrote.
// maxSteps: the length the learner chose; models sometimes write more than asked.
// theme: drawn in the look and colours of a design the learner showed (undefined: the style's own)
// layout: lay the page out for a tall or wide video instead (styles without that layout keep their own)
// count: how many slots the whole lesson uses, when known (a film): a style may have a layout for fewer cards
// pageShape: the board page's shape (see PageShape); a video's layout wins over it
export function startBoard(header: unknown, previous: Item[] = [], shots: Shot[] = [], force?: StyleId, maxSteps = 12, theme?: Theme, layout?: LayoutId, count?: number, pageShape?: PageShape) {
  const shaped = pageShape && !layout ? pageShape : undefined; // a video layout wins over the page shape
  if (shaped && shaped !== "square") layout = shaped;
  const hd = obj(header), h = obj(hd.board), id: StyleId = force ?? styleOf(h.style) ?? "whiteboard", styled: Style = STYLES[id], few = count !== undefined && styled.few && count <= styled.few.upTo ? styled.few : undefined;
  const more = count !== undefined && !layout && !few && styled.more && count >= styled.more.from ? styled.more : undefined;
  const base: Style = few ? { ...styled, ...few.base } : more ? { ...styled, ...more.base } : styled;
  const style: Style = layout === "portrait" ? { ...base, ...tall({ ...base, ...(few ? few.portrait : base.portrait) }) } : { ...base, ...(layout === "landscape" && ((few ? few.landscape : base.landscape) ?? wide(base))) };
  if (shaped && !style.motion) Object.assign(style, tall(style, Math.round((style.w ?? W) * RATIO[shaped]))); // motion styles keep their video frame
  // a design made for this story (designer.ts) replaces the style's page: its slots, page, words, cards and arrows (a lane's and a mind map's own arrows stay)
  const made = h.made && !style.motion && !style.bare ? cleanMade(h.made) : undefined, mw = layout === "landscape" ? 1900 : W, mh = shaped ? Math.round(mw * RATIO[shaped]) : layout === "portrait" ? TALL : layout === "landscape" ? 1000 : 900;
  const fitted = made && fitPage(made, mw, mh), pencil = made && fitted && drawer(made, fitted);
  if (fitted) { for (const k of ["rows", "frames", "glow", "numbered"] as const) delete style[k]; Object.assign(style, { w: mw, h: mh, fill: true, slots: fitted.slots.map((q) => R(q.x, q.y, q.w, q.h)) }); }
  const clipped = id === "creative" ? clipOf(header) : undefined, pics = new Map<string, PicPart[]>();
  if (clipped !== undefined) Object.assign(style, clipPage(layout));
  const pw = style.w ?? W;
  const title = clip(h.title, 40) || style.name, subtitle = clip(h.subtitle, 70), labels = many(h.labels, 3, 44), accent = clip(h.accent, 30);
  const kept = hd.keep ?? h.keep, keep = new Set(Array.isArray(kept) ? kept.map(idOf) : []); // models sometimes nest keep inside board
  const ctx: Ctx = { motion: !!style.motion, slots: style.slots.length, ids: new Set(), here: new Set(), links: new Set(), footer: false };
  const items: Item[] = [];
  let pages = 0, steps = 0, talks = 0;
  const look = theme?.look ?? (SKINS[id] ? "build" : style.look), paper = theme?.paper ?? style.paper;
  if (style.accent && !theme?.accent) theme = { ...theme, accent: style.accent };
  const open = (): Page => {
    pages++; useLook(look, theme); sk = SKINS[id]; if (sk) { crisp = true; if (sk.face) P = { ...P, em: FACE_EM[sk.face] }; }
    const name = pages > 1 ? `${title} (${pages})` : title;
    if (pencil) {
      const shot: Shot = { chapter: pages, title, angle: style.name, tilt: 0, close: 0, board: true, look: "build", lines: [], h: mh, w: mw, paper: theme?.paper ?? pencil.palette.paper, icons: [...pencil.ground(), ...pencil.panels(labels), ...pencil.head(name, subtitle)] };
      shots.push(shot); ctx.used = new Set(); ctx.here = new Set();
      return { shot, placed: new Map(), used: ctx.used, num: 1, bySlot: new Map(), first: (pages - 1) * style.slots.length, marks: [], atOf: new Map(), wires: new Map() };
    }
    const head = style.bare ? [] : style.rows ? heading(name, accent, subtitle, pw) : [...(style.glow || sk?.head === "editorial" ? headline(name, 40, 66, sk ? 54 : 56, pw - 80) : [sk?.title ? ttl(name, 40, 66, 52, P.ink, pw - 80, true) : text(name, 40, 66, 52, P.ink, pw - 80, true)]), style.glow || sk?.head === "editorial" ? text(subtitle, 40, 110, sk ? 33 : 36, sk ? P.muted : P.ink, pw - 80, true, false, true) : text(subtitle, 40, 106, 29, P.ink, pw - 80, true), underline(40, 430, 138, P.accent)];
    const shot: Shot = { chapter: pages, title, angle: style.name, tilt: 0, close: 0, board: true, look, lines: [], ...(style.h && { h: style.h }), ...(style.w && { w: style.w }), ...(paper && { paper }), ...(style.glow && { glow: P.accent }), ...(sk && !style.glow && { wash: theme?.accent ?? style.accent ?? P.accent }), icons: [
      ...head,
      ...(style.frames ?? []).flatMap((r, i) => frame(r, labels[i], i)),
      ...(style.rows ?? []).flatMap(([x, y], i) => labels[i] ? [shape(x, y - 5, { d: ring(0, 0, 4), color: ROWS[i % ROWS.length], fill: ROWS[i % ROWS.length] }), text(labels[i].toUpperCase(), x + 12, y, 13, "#3f3f46", Math.min(pw - x - 60, 480), true, true)] : [])] };
    shots.push(shot);
    ctx.used = new Set(); ctx.here = new Set();
    const marks = (style.frames ?? []).flatMap((r, i) => labels[i] ? [frameTitle(r, labels[i])] : []);
    return { shot, placed: new Map(), used: ctx.used, num: 1, bySlot: new Map(), first: (pages - 1) * style.slots.length, marks, atOf: new Map(), wires: new Map(), ...(clipped !== undefined && { clip: clipped, pics, cast: castOf(h.cast, clipped) }) };
  };
  let page = open();
  const sketchOf = (item: Item): Icon[] => {
    if (item.type === "footer") return pencil!.foot(item.text);
    if (item.type === "link") {
      const a = page.placed.get(item.from), b = page.placed.get(item.to), ends = [page.atOf.get(item.from), page.atOf.get(item.to)]; if (!a || !b) return [];
      const l = pencil!.link(a, b, style.slots.filter((_, i) => !ends.includes(i)), page.marks, item.label); if (l?.label) page.marks.push(l.label); return l?.icons ?? [];
    }
    const own = pencil!.tile(item, page.first + item.at); if (!own) return draw(item, page, style, false);
    page.placed.set(item.id, style.slots[item.at]); page.atOf.set(item.id, item.at); return own.map((i) => ({ ...i, tie: `t${pages}-${item.at}` }));
  };
  const put = (raw: unknown): Icon[] => {
    useLook(look, theme); sk = SKINS[id]; if (sk) { crisp = true; if (sk.face) P = { ...P, em: FACE_EM[sk.face] }; }
    const item = cleanItem(raw, ctx);
    if (!item) return [];
    if (item.type !== "footer") items.push(item);
    const owner = ownerOf(item), icons = (pencil ? sketchOf(item) : draw(item, page, style, id !== "whiteboard")).map((i): Icon => ({ ...i, of: owner })); // which item drew it (document.ts)
    if ("at" in item) {
      page.bySlot.set(item.at, item.id);
      const lane = style.lanes?.find((l) => l.includes(item.at)), before = lane && page.bySlot.get(lane[lane.indexOf(item.at) - 1]);
      if (style.spokes && item.at === 0) page.hub = item.id;
      const from = style.spokes ? (item.at ? page.hub : undefined) : before;
      if (from) icons.unshift(...put({ type: "link", from, to: item.id })); // the arrow first, then the card
    }
    return icons;
  };
  page.shot.icons.push(...previous.filter((i) => i.type === "link" || (i.type !== "footer" && keep.has(i.id))).flatMap(put));
  let focus: { x: number; y: number; w: number; h: number } | undefined; // top-left box of what the latest drawing step added
  const api = {
    shots, items, style: id,
    get steps() { return steps; },
    // where the camera should look while this step is explained (undefined: the whole page)
    get focus() { return focus; },
    // one checked step; false when nothing usable came in
    add(step: unknown) {
      const s = asStep(step);
      const say = clip(s.say, 900), raw = Array.isArray(s.add) ? s.add.slice(0, 4) : []; // say: a beginner script, 2-4 sentences a step
      if (!say || (raw.length ? steps : talks) >= maxSteps) return false; // words-only steps have their own budget, so they never crowd out drawing
      if (raw.length) steps++; else talks++;
      const need = raw.filter((r) => SLOT_TYPES.has(obj(r).type as string)).length;
      if (need && need > style.slots.length - page.used.size && page.used.size && pages < (style.bare ? 12 : 5)) page = open();
      const drawn = raw.flatMap(put);
      const boxes = raw.flatMap((r) => { const b = page.placed.get(idOf(obj(r).id)); return b && page.bySlot.get(page.atOf.get(idOf(obj(r).id)) ?? -1) ? [b] : []; });
      if (boxes.length) {
        const x1 = Math.min(...boxes.map((b) => b.x - b.w / 2)), y1 = Math.min(...boxes.map((b) => b.y - b.h / 2));
        focus = { x: x1, y: y1, w: Math.max(...boxes.map((b) => b.x + b.w / 2)) - x1, h: Math.max(...boxes.map((b) => b.y + b.h / 2)) - y1 };
      } else if (raw.some((r) => obj(r).type === "footer")) focus = undefined; // the closing line: show the whole page
      sentences(say).forEach((text, i) => page.shot.lines.push({ who: "teller", text, ...(i === 0 && { draw: drawn }) }));
      return true;
    },
  };
  if (hd.say) api.add(hd); // models sometimes put the first step on the header line
  return api;
}
// models sometimes run the JSON objects together on one line: end a line after every top-level object (strings are skipped).
// They also sometimes forget one closing bracket, which used to lose the whole scene: the missing one is added when an outer one closes
export function liner() {
  const open: string[] = []; // the closers still owed, innermost last; a list around the objects is not counted
  let str = false, esc = false;
  return (text: string) => {
    let out = "";
    for (const ch of text) {
      if (str) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') str = false; }
      else if (ch === '"') str = true;
      else if (ch === "{" || (ch === "[" && open.length)) open.push(ch === "{" ? "}" : "]");
      else if ((ch === "}" || ch === "]") && open.includes(ch)) {
        while (open[open.length - 1] !== ch) out += open.pop();
        open.pop();
        if (ch === "}" && !open.length) { out += "}\n"; continue; }
      }
      else if ((ch === "}" || ch === "]") && open.length) continue; // a closer nothing is waiting for ("add":{...}]})
      out += ch;
    }
    return out;
  };
}
export type BoardPage = ReturnType<typeof startBoard>;
// how many slots a whole lesson uses (the highest slot + 1), from its header and steps as sent
export const slotsUsed = (lines: unknown[]) => 1 + Math.max(-1, ...lines.flatMap((l) => { const a = obj(l).add; return Array.isArray(a) ? a.map((i) => (typeof obj(i).at === "number" ? (obj(i).at as number) : -1)) : []; }));

// items a client sent back for a follow-up edit: re-checked from scratch before they reach the prompt
// a step as {say, add}: a bare item line (models send footers and boxes on their own) becomes its own step, so the board,
// the saved steps, the review and replays all see the same thing
export function asStep(step: unknown): Obj {
  const s = obj(step);
  return !s.say && s.type ? { say: s.type === "footer" ? s.text : s.type === "link" ? `${idOf(s.from)} to ${idOf(s.to)}.` : s.title ?? s.caption ?? s.head, add: [s] } : s.add && typeof s.add === "object" && !Array.isArray(s.add) ? { ...s, add: [s.add] } : s; // models sometimes write the one item without its list
}

export function cleanItems(raw: unknown): Item[] {
  const ids = new Set<string>(), ctx: Ctx = { slots: 12, ids, here: ids, links: new Set(), footer: true };
  return (Array.isArray(raw) ? raw.slice(0, 40) : []).map((i) => cleanItem(i, ctx)).filter((i): i is Item => !!i);
}

export function playBoard(board: Board, layout?: LayoutId, pageShape?: PageShape): BoardPage {
  const page = startBoard({ board }, [], [], board.style, 12, undefined, layout, slotsUsed(board.steps), pageShape);
  board.steps.forEach((s) => page.add(s));
  return page;
}

export const KAFKA: Board = {
  title: "Kafka — a durable event stream",
  subtitle: "Think of a post office that keeps a copy of every letter.",
  steps: [
    { say: "Imagine a post office that never throws a copy away.", add: [{ id: "post", type: "icon", name: "house", at: 3, caption: "Post office analogy" }] },
    { say: "The order service is the producer. It writes events.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", sub: "Order service" }] },
    { say: "It publishes them to the Kafka broker, in order: 0, 1, 2, 3.", add: [{ id: "broker", type: "log", at: 1, title: "Kafka broker", cells: ["0", "1", "2", "3"] }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
    { say: "The notification service is a consumer. It polls when it is ready.", add: [{ id: "consumer", type: "box", at: 2, title: "Consumer", sub: "Notification" }, { type: "link", from: "broker", to: "consumer", label: "poll" }] },
    { say: "Events stay in a retained log, so they can be replayed from any offset.", add: [{ id: "log", type: "box", at: 4, title: "Retained log", sub: "Replay from an offset", tone: "amber" }, { type: "link", from: "broker", to: "log" }] },
    { say: "So a consumer can go offline, come back and catch up.", add: [{ id: "tip", type: "note", at: 5, lines: ["Consumers can be", "offline and catch up!"] }] },
    { say: "That is why Kafka is called a durable event stream.", add: [{ type: "footer", text: "Key idea: storage and consumption are independent." }] },
  ],
};
