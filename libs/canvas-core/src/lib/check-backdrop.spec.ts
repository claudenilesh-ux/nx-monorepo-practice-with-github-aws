// A colour is checked against what is really behind each text: a title band, a card, a panel, not only the page.
import assert from "node:assert/strict";
import { backdrops, reads } from "./backdrop";
import { contrast } from "./design";
import { compileLesson, type Compiled } from "./compile";
import type { Made } from "./designer";
import { parseCanvasDocument2, type CanvasDocument2, type CanvasElement } from "./document";
import { DEFAULT, pathRuns } from "./elements";
import { EDIT_LIMITS, parseEditRequest, parseInstruction, scopeSummary, type Base, type Scope } from "./edit-plan";
import { scopeGuard } from "./guard";
import { applyOps } from "./ops";

const el = (id: string, type: CanvasElement["type"], x: number, y: number, w: number, h: number, more: Partial<CanvasElement> = {}): CanvasElement => ({ ...DEFAULT, id, type, x, y, w, h, seed: 1, ...more });
const word = el("t", "text", 40, 40, 100, 20, { text: "Hi" });

test("what is behind a text: the last solid shape under it, see-through ones mixed in, later ones ignored", () => {
  const on = (...under: CanvasElement[]) => backdrops([...under, word, el("late", "rect", 0, 0, 500, 500, { fill: "#000000" })])(word, "#FFFFFF");
  assert.deepEqual(on(), ["#ffffff"]);
  assert.deepEqual(on(el("a", "rect", 0, 0, 300, 200, { fill: "#14532d" })), ["#14532d"]);
  assert.deepEqual(on(el("a", "rect", 0, 0, 300, 200, { fill: "#14532d" }), el("b", "rect", 20, 20, 200, 90, { fill: "#fef9c3" })), ["#fef9c3"]);
  assert.deepEqual(on(el("a", "rect", 0, 0, 300, 200, { fill: "#00000000" })), ["#ffffff"], "an unseen fill");
  assert.deepEqual(on(el("a", "rect", 0, 0, 300, 200, { fill: "#000000", opacity: 50 })), ["#808080"]);
  assert.deepEqual(on(el("a", "rect", 0, 0, 90, 200, { fill: "#14532d" })), ["#14532d", "#ffffff"], "across an edge: both");
  assert.deepEqual(on(el("a", "ellipse", 0, 0, 180, 100, { fill: "#14532d" })), ["#14532d"]);
  assert.deepEqual(on(el("a", "path", 0, 0, 180, 100, { fill: "#14532d", d: "M-90 0 Q-90 -50 0 -50 Q90 -50 90 0 Q90 50 0 50 Q-90 50 -90 0 Z", tx: 90, ty: 50, s: 1 })), ["#14532d"], "a drawn card");
  assert.deepEqual(on(el("a", "path", 0, 0, 180, 100, { fill: "#14532d", d: "M-90 -50 H90 L-90 -49 Z", tx: 90, ty: 50, s: 1 })), ["#ffffff"], "inside its box, not its shape");
});

test("a rounded outline follows its curves", () => {
  const ys = pathRuns("M-10 0 a10 10 0 1 1 20 0 a10 10 0 1 1 -20 0", true)[0].map((p) => p[1]);
  assert.ok(Math.abs(Math.min(...ys) + 10) < 0.01 && Math.abs(Math.max(...ys) - 10) < 0.01);
});

// a designed board like the one a member edited: a dark title band and drawn cards on a pale page
const MADE: Made = { v: 1, hue: 110, spread: 30, sat: 45, dark: false, deep: 0.6, title: "marker", body: "serif", upper: true, head: "band", rule: "none",
  lay: { flow: "col", drift: 0, share: [1, 1, 1], of: [0, 3, 6].map((k) => ({ flow: "row" as const, drift: 0.1, share: [1, 1, 1], of: [k, k + 1, k + 2] })) }, gap: 30,
  fill: "solid", edge: 2, dash: "solid", rough: 1, corner: "blob", shadow: "soft", num: "none", bar: "top", centre: true, flip: false, bend: 0.1, ground: "dots", panels: false };
const steps = Array.from({ length: 9 }, (_, i) => ({ say: `Part ${i + 1}.`, add: [{ id: `c${i}`, type: "box", at: i, title: `Prompt part ${i + 1}`, sub: "crafting better inputs" }] }));
const header = { board: { style: "whiteboard", title: "AI engineering in 9 concepts", subtitle: "Building reliable systems", made: MADE } };
const story = (): CanvasDocument2 => {
  const c = compileLesson({ key: "s", header, steps, shape: "portrait" } as never, { x: 0, y: 0 }, {}) as Extract<Compiled, { ok: true }>;
  assert.ok(c.ok, JSON.stringify(c));
  const p = parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  assert.ok(p.ok); return (p as { document: CanvasDocument2 }).document;
};
const base: Base = { projectId: "p1", story: "s", revision: 1, documentHash: "a".repeat(64) };
const ask = (doc: CanvasDocument2, instruction: string, scope: Scope = { scenes: [doc.frames[0].id] }) => {
  const s = scopeSummary(doc, base, scope); assert.ok(s.ok);
  const sent = parseEditRequest(JSON.parse(JSON.stringify({ base, scope, instruction, summary: (s as { summary: unknown }).summary }))); // as the server reads it
  assert.ok(sent.ok, JSON.stringify(sent));
  return parseInstruction(instruction, (sent as Extract<typeof sent, { ok: true }>).request);
};
const texts = (d: CanvasDocument2) => d.elements.filter((e) => e.type === "text" && !e.of?.[2] && !e.of?.[1].startsWith("link:"));

test("\"change fonts color to yellow\": the title on its dark band turns yellow, text it would hide stays, and the preview says so", () => {
  const doc = story(), r = ask(doc, "change fonts color to yellow");
  assert.ok("plan" in r, JSON.stringify(r));
  const plan = (r as Extract<typeof r, { plan: unknown }>).plan, a = applyOps(doc, plan);
  assert.ok(a.ok, JSON.stringify(a));
  const after = (a as Extract<typeof a, { ok: true }>).document, yellow = texts(after).filter((e) => e.stroke === "#facc15"), all = texts(doc);
  assert.ok(yellow.length > 0 && yellow.length < all.length, `${yellow.length} of ${all.length}`);
  assert.ok(yellow.some((e) => /ENGINEERING/i.test(e.text ?? "")), "the title");
  const behind = backdrops(after.elements), paper = after.frames[0].paper as string;
  assert.ok(contrast("#facc15", paper) < 3 && yellow.every((e) => reads("#facc15", behind(e, paper))));
  assert.match(plan.summary, new RegExp(`^change fonts color to yellow \\(Colours ${yellow.length} of ${all.length} text lines: yellow is hard to read on the rest`));
  assert.ok(plan.summary.length <= EDIT_LIMITS.summary);
  assert.ok(scopeGuard(doc, after, { projectId: "p1", story: "s", scope: plan.scope, ops: ["setStyle"] }).ok);
});

test("everyday ways to say it all plan the same change", () => {
  const doc = story(), ops = (ins: string) => { const r = ask(doc, ins); return "plan" in r ? r.plan.ops : r.refusal; }, want = ops("make all text yellow");
  assert.ok(Array.isArray(want));
  for (const ins of ["change fonts color to yellow", "Change the font colour to yellow", "change font color yellow", "make the fonts yellow", "make all the fonts yellow", "change the text color to yellow", "make the text color yellow", "set the colour of the fonts to yellow",
    "change the letters to yellow", "make all the words yellow", "turn the writing yellow", "use yellow for the text", "use a yellow font", "give the text a yellow color", "change this scene's font color to yellow", "color the text yellow"]) assert.deepEqual(ops(ins), want, ins);
  assert.deepEqual(ops("change the fonts to serif"), ops("make all text serif"));
  assert.deepEqual(ops("change font color to #facc15"), want);
  assert.match(JSON.stringify(ops("change font color to sparkly")), /EDIT_UNSUPPORTED.*colour name/);
});

test("a colour that is hard to read stays refused, and names colours that work", () => {
  const doc = story(), refused = (ins: string) => { const r = ask(doc, ins); return "refusal" in r ? r.refusal : undefined; };
  assert.equal(refused("make the heading green")?.code, "LOW_CONTRAST"); // green on its green band
  assert.match(refused("make the heading green")?.message ?? "", /Colours that read well here: .*white/);
  assert.equal(refused("make the heading yellow"), undefined);
  // the engine keeps the same answer for a plan that did not come from the planner
  const title = texts(doc).find((e) => /ENGINEERING/i.test(e.text ?? "")) as CanvasElement, card = texts(doc).find((e) => e.of?.[1] === "c0") as CanvasElement;
  const set = (id: string) => applyOps(doc, { v: 1, base, scope: { scenes: [doc.frames[0].id] }, ops: [{ op: "setStyle", target: { elements: [id] }, style: { stroke: "#facc15" } }], summary: "x" });
  assert.ok(set(title.id).ok);
  assert.equal((set(card.id) as { reason?: string }).reason, "LOW_CONTRAST");
});
