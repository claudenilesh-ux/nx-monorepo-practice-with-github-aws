// Scene edit self-test (developer, 2026-12-16): plain requests a member types in the Studio, planned without a provider
// and applied to the story. Each one must plan and apply, or refuse with the expected code.
import assert from "node:assert/strict";
import { SAMPLES } from "./samples";
import { type Board } from "./board";
import { compileLesson, type Compiled } from "./compile";
import { parseCanvasDocument2, type CanvasDocument2 } from "./document";
import { parseInstruction, scopeSummary, type Base, type Scope } from "./edit-plan";
import { scopeGuard } from "./guard";
import { applyOps, mustConfirm } from "./ops";

const story = (key: string, b: Board): CanvasDocument2 => {
  const { steps, ...board } = b, c = compileLesson({ key, header: { board }, steps }, { x: 0, y: 0 }, {}) as Extract<Compiled, { ok: true }>;
  const p = parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  assert.ok(p.ok, key);
  return (p as { document: CanvasDocument2 }).document;
};
type Case = [instruction: string, scope: "scene" | "story" | number, want: string, select?: string];
function run(doc: CanvasDocument2, key: string, cases: Case[]): string[] {
  const base: Base = { projectId: "p1", story: key, revision: 1, documentHash: "a".repeat(64) }, misses: string[] = [];
  for (const [ins, where, want, select] of cases) {
    const f = doc.frames[typeof where === "number" ? where : 0].id, picked = select ? doc.elements.filter((e) => e.type === "text" && e.text === select).map((e) => e.id) : undefined;
    const scope: Scope = where === "story" ? { story: true } : { scenes: [f], ...(picked && { elements: picked }) };
    const s = scopeSummary(doc, base, scope);
    assert.ok(s.ok, ins);
    const r = parseInstruction(ins, { base, scope, summary: (s as { summary: never }).summary });
    // the Studio's own path: the engine, then the independent scope guard (canvas-session build)
    const got = "refusal" in r ? r.refusal.code : (() => {
      const a = applyOps(doc, r.plan);
      if (!a.ok) return a.reason;
      const g = scopeGuard(doc, a.document, { projectId: base.projectId, story: key, scope, ops: [...new Set(r.plan.ops.map((o) => o.op))] });
      return g.ok ? "ok" : `${g.reason} ${g.at}`;
    })();
    if (got !== want) misses.push(`${ins}: want ${want}, got ${got}`);
  }
  return misses;
}

test("self-test: a board page (the web page story)", () => {
  const doc = story("wb", SAMPLES.whiteboard as Board);
  assert.deepEqual(run(doc, "wb", [
    ["make the heading blue", "scene", "ok"],
    ["change the background to light yellow", "scene", "ok"], // ink on the cards reads against the cards
    ["change the background to #fef3c7", "scene", "ok"],
    ["change the title to How the web loads", "scene", "ok"], // unquoted new words, the board's page title
    ["change the subtitle to \"From URL to pixels\"", "scene", "ok"],
    ["Change the title to “How a website loads”", "scene", "ok"], // iOS smart quotes
    ["change \"Browser\" to \"Web browser\"", "scene", "ok"],
    ["change this text to \"Web browser\"", "scene", "EDIT_UNSUPPORTED", "Browser"], // new words redraw the card: a selection only restyles
    // round 2 on the phone: other ways people say the same change
    ["Use a handwritten font for the heading", "scene", "ok"],
    ["set the heading in a rounded font", "scene", "ok"],
    ["make the heading font marker", "scene", "ok"],
    ["make it 25 seconds", "scene", "ok"],
    ["make it 15 seconds", "scene", "ok"], // planned (a floor, C3 contract); the preview says the scene stays 20.7 s
    ["shorten this scene to 10 seconds", "scene", "ok"],
    ["make the scene longer", "scene", "EDIT_AMBIGUOUS"], // how long is asked back
    ["change the Cache card to purple", "scene", "ok"],
    ["make the DNS lookup subtitle orange", "scene", "ok"],
    ["Change Browser’s subtitle to “Chrome or Safari”", "scene", "ok"], // a card the header adds
    ["Change Cache’s subtitle to “Saved for next time”", "scene", "ok"], // the same amber ink as before: not made worse
    ["reset the DNS lookup card", "scene", "NO_CHANGE"], // planned; already the generated look here
    ["change ask to “request”", "scene", "EDIT_UNSUPPORTED"], // an arrow label, never a word inside another card
    ["make this scene 30 seconds long", "scene", "ok"],
    ["use the Handwritten font for the heading", "scene", "ok"],
    ["change the font of the heading to serif", "scene", "ok"],
    ["change \"Render\" to \"Paint\"", "scene", "ok"],
    ["make the wash cream", "scene", "ok"], // the colour drawn over a board's background
    ["change the colour wash to white", "scene", "ok"],
    ["rename Cache to Browser cache", "scene", "ok"],
    ["replace the word answer with reply", "scene", "ok"],
    ["make all the text black", "scene", "ok"],
    ["make the arrows red", "scene", "ok"],
    ["make the cache card green", "scene", "ok"],
    ["make the subtitle green", "scene", "ok"],
    ["make the footer text blue", "scene", "ok"],
    ["rename the footer to Save time on every page", "scene", "ok"],
    ["make it red", "scene", "ok", "Cache"],
    ["make this bold", "scene", "ok", "Cache"],
    ["make the background navy", "scene", "LOW_CONTRAST"], // dark text on a dark page
    ["make the heading italic", "scene", "EDIT_UNSUPPORTED"], // not "could mean more than one thing": the word is not a style
    ["make the cache card bigger", "scene", "EDIT_UNSUPPORTED"],
  ]), []);
});

test("self-test: a creative story, scene by scene", () => {
  const doc = story("cr", SAMPLES.creative as Board);
  assert.deepEqual(run(doc, "cr", [
    ["change the heading to Bees move pollen around", 1, "ok"],
    ["make the number bigger", 0, "ok"],
    ["make this scene last 6 seconds", 2, "ok"],
    ["set the duration to 7 seconds", 3, "ok"],
    ["make the heading rounded", 4, "ok"],
    ["change \"Plant a bee garden\" to \"Grow flowers for bees\"", 4, "ok"],
    ["rename the footer to Save the bees", 4, "ok"],
    ["make the text white", 1, "ok"],
    ["make the heading red and change the background to cream", 0, "ok"],
    ["add a scene titled \"Recap\" after scene 5", "story", "ok"],
  ]), []);
});

test("§4.5: text changes are listed, only a member's own change asks to confirm", () => {
  assert.equal(mustConfirm([{ kind: "text", target: "cache", property: "sub", old: "Faster next visit", proposed: "Saved" }]), false);
  assert.equal(mustConfirm([{ kind: "text", target: "cache" }, { kind: "style", target: "e1", property: "text" }]), true); // a user-edited text
  assert.equal(mustConfirm([]), false);
});

test("a vague wish asks what to change; a style the editor lacks says it is not supported", () => {
  const doc = story("wb", SAMPLES.whiteboard as Board), base: Base = { projectId: "p1", story: "wb", revision: 1, documentHash: "a".repeat(64) };
  const scope: Scope = { scenes: [doc.frames[0].id] }, s = scopeSummary(doc, base, scope) as { summary: never };
  const ask = (ins: string) => { const r = parseInstruction(ins, { base, scope, summary: s.summary }); return "refusal" in r ? r.refusal : undefined; };
  assert.match(ask("make it nicer")?.message ?? "", /^Say what to change/);
  assert.equal(ask("make the heading italic")?.code, "EDIT_UNSUPPORTED");
});

test("self-test round 2: arrows, their labels, colour phrasings and resets on a board page", () => {
  const doc = story("wb", SAMPLES.whiteboard as Board);
  assert.deepEqual(run(doc, "wb", [
    ["make the Web server card blue", "scene", "ok"],
    ["make the footer bold", "scene", "ok"],
    ["make the DNS lookup title bigger", "scene", "ok"],
    ["make the subtitle smaller", "scene", "ok"],
    ["make the arrow labels orange", "scene", "ok"], // the small words on the arrows, not the arrows
    ["make the tags grey", "scene", "ok"],
    ["make the labels on the arrows bold", "scene", "ok"],
    ["make the HTML arrow red", "scene", "ok"], // one arrow, by its label
    ["make the connect arrow blue", "scene", "ok"],
    ["make the Nowhere arrow blue", "scene", "EDIT_UNSUPPORTED"],
    ["make the heading teal and bold", "scene", "ok"],
    ["change the font of all the text to Rounded", "scene", "ok"],
    ["make the numbers bigger", "scene", "ok"],
    ["make the cards half transparent", "scene", "ok"],
    ["change the title colour to navy", "scene", "ok"],
    ["change the arrow colour to grey", "scene", "ok"],
    ["reset the heading colour", "scene", "NO_CHANGE"], // planned; already the generated ink
    ["reset the arrows", "scene", "NO_CHANGE"],
    ["make the Browser card green and the DNS lookup card blue", "scene", "ok"], // one verb, two targets
    ["make the Web card's subtitle grey", "scene", "ok"], // a card by the start of its title
    ["make the Web card’s subtitle grey", "scene", "ok"], // the phone keyboard types ’
    ["make the heading purple", "story", "ok"],
    ["make the ask arrow dashed", "scene", "EDIT_UNSUPPORTED"], // line style is not an edit key
    ["make the arrows thicker", "scene", "EDIT_UNSUPPORTED"],
    ["remove the footer", "scene", "EDIT_UNSUPPORTED"], // only whole scenes are removed
  ]), []);
});
