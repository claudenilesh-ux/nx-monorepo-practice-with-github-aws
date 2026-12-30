// Creative mode self-check: the storyboard style draws one scene per page on its chosen stage (dark stages get light
// words), the accent phrase is the AI's pick, every scene's widget moves, review catches still / repeated / colourful
// storyboards, the switch reaches the prompt, and a Creative lesson exports at 60 fps by default.
// Run: npm run check
import assert from "node:assert/strict";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { headline, isDark, playBoard, startBoard } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { reviewLesson } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { fromShot } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { parseExport } from "../../../../libs/canvas-core/src";
import { CREATIVE, handleLesson } from "./lesson";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { SAMPLES } from "../../../../libs/canvas-core/src";

test('creative checks', async () => {
  const lesson = playBoard(SAMPLES.creative), scenes = SAMPLES.creative.steps.filter((s) => s.add.some((i) => i.type === "scene")).length;
  assert.equal(lesson.shots.length, scenes, "one page per scene");
  assert.deepEqual(lesson.shots.map((s) => s.glow), ["#7048e8", "#74c0fc", "#7048e8", "#74c0fc", "#7048e8"], "each scene on its chosen stage");
  assert.ok(isDark(lesson.shots[1].paper) && !isDark(lesson.shots[0].paper), "navy is a dark page");
  const words = (p: number) => fromShot(lesson.shots[p]).filter((e) => e.type === "text");
  assert.ok(words(1).every((e) => isDark(lesson.shots[1].paper) && e.stroke !== "#1d1d1f" && parseInt(e.stroke.slice(1, 3), 16) > 90), "words on a dark stage are light");
  assert.ok(words(0).some((e) => e.text === "Millions" && e.stroke === "#7048e8") && words(0).some((e) => e.text === "flowers" && e.stroke !== "#7048e8"), "the AI's accent word is coloured, not the last word");
  assert.ok(words(0).some((e) => e.enter === "count" && e.text === "2,000,000"), "a big number rolls up");
  assert.ok(lesson.shots.slice(1).every((s) => fromShot(s).some((e) => e.type === "anim" && e.w > 300)), "every other scene holds a big moving widget");
  // the accent falls back to the last key word when the pick is not in the headline
  assert.deepEqual(headline("How to start a Next app", 0, 0, 50, 900, { accent: "zebra", hi: "#f00" }).filter((i) => i.parts[0].color === "#f00").map((i) => i.parts[0].text), ["app"], "an accent not in the headline falls back to the last key word");
  assert.deepEqual(reviewLesson(lesson, SAMPLES.creative.steps).map((f) => f.kind), [], "the sample passes review");
  for (const layout of ["portrait", "landscape"] as const) assert.deepEqual(reviewLesson(playBoard(SAMPLES.creative, layout), SAMPLES.creative.steps).map((f) => `${layout} ${f.kind} ${f.detail}`), [], `fits ${layout}`);

  // review: a still scene, the same recipe twice in a row, three stages, too short
  const bad = startBoard({ board: { style: "creative", title: "t" } });
  for (const [i, s] of [{ bg: "lilac" }, { bg: "mint", anim: { kind: "wave" } }, { bg: "rose", anim: { kind: "wave" } }].entries()) bad.add({ say: "x.", add: [{ id: `s${i}`, type: "scene", at: 0, head: "Head line", ...s }] });
  assert.deepEqual(reviewLesson(bad, []).map((f) => f.kind).filter((k) => k !== "no-footer").sort(), ["scene-repeats", "still-scene", "storyboard-length", "too-many-colours"], "review flags a weak storyboard");
  // a scene with no background alternates two stages
  const plain = startBoard({ board: { style: "creative", title: "t" } });
  for (const i of [0, 1, 2]) plain.add({ say: "x.", add: [{ id: `s${i}`, type: "scene", at: 0, head: "Head line", anim: { kind: "cube" } }] });
  assert.equal(new Set(plain.shots.map((s) => s.glow)).size, 2, "default stages alternate");

  // a model that ignores "scene" and sends boxes, a stat, a list and an arrow (seen from Gemini on "Instagram") still gets scenes
  const boxy = startBoard({ board: { style: "creative", title: "Instagram" } });
  for (const add of [[{ id: "a", type: "box", at: 0, title: "Client App", sub: "Phone or web" }], [{ id: "b", type: "box", at: 1, title: "Feed Cache", sub: "Pre-built timelines" }, { type: "link", from: "a", to: "b" }],
    [{ id: "c", type: "stat", at: 0, value: "2B", label: "monthly users" }], [{ id: "d", type: "list", at: 0, title: "Stores", points: ["Photos", "Metadata"] }]]) assert.ok(boxy.add({ say: "x.", add }), "step accepted");
  assert.deepEqual(boxy.items.map((i) => i.type), ["scene", "scene", "scene", "scene"], "boxes, stat and list become scenes, the arrow is dropped");
  assert.equal(boxy.shots.length, 4, "one page per scene");
  assert.ok(boxy.items.filter((i) => i.type === "scene" && i.head !== "monthly users" && i.head !== "Stores").every((i) => i.type === "scene" && i.anim), "a converted box gets a motion that suits its name");
  assert.ok(boxy.items.some((i) => i.type === "scene" && i.widget?.kind === "number") && boxy.items.some((i) => i.type === "scene" && i.widget?.kind === "checklist"), "a stat rolls up, a list becomes a checklist");
  assert.ok(CREATIVE.includes('EVERY item is "type":"scene"'), "the prompt says scenes only");

  // the switch: the prompt asks for a storyboard only when Creative is on
  const prompts: string[] = [];
  process.env.LLM_API_KEY = "test";
  globalThis.fetch = (async (_u: unknown, o: { body: string }) => { prompts.push(JSON.parse(o.body).messages[0].content); return new Response("data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } }); }) as typeof fetch;
  for (const creative of [false, true]) await (await handleLesson(new Request("http://x/api/lesson", { method: "POST", body: JSON.stringify({ purpose: "story", question: "bees", creative }) }))).text();
  assert.ok(!prompts[0].includes("CREATIVE MODE") && !prompts[0].includes('"style":"creative"') && prompts[1].includes(CREATIVE), "Creative prompt only with the switch");
  assert.ok(prompts[1].length < prompts[0].length * 0.6 && prompts[1].length < 13000 /* places and people (V3.06) added about 1,700 */, `the Creative prompt stays small (${prompts[1].length} chars of ${Math.floor(prompts[0].length * 0.6)}): no other style's items or examples`);
  assert.ok(prompts[1].includes('"kind":"stack"') && prompts[1].includes('"type":"footer"') && !prompts[1].includes("EXAMPLES: one per style"), "Creative keeps the motion recipes and footer, drops the style examples");
  // V3.07: the animals are explained only when a question may want one
  await (await handleLesson(new Request("http://x/api/lesson", { method: "POST", body: JSON.stringify({ purpose: "story", question: "How do camels survive?", creative: true }) }))).text();
  assert.ok(!prompts[1].includes("ANIMALS AND ROBOTS") && prompts[2].includes("ANIMALS AND ROBOTS") && prompts[2].length < 14500, `an animal question gets the animals (${prompts[2].length} chars)`);
  // rehearsal (no AI): canned replies play through the real route, and cost no tokens
  prompts.length = 0;
  const played = await (await handleLesson(new Request("http://x/api/lesson", { method: "POST", body: JSON.stringify({ purpose: "story", question: "instagram", creative: true, rehearse: true }) }))).text();
  assert.equal(prompts.length, 0, "rehearsal never calls the AI");
  await (await handleLesson(new Request("http://x/api/lesson", { method: "POST", body: JSON.stringify({ purpose: "story", question: "instagram" }) }))).text();
  assert.equal(prompts.length, 1, "without the switch the question goes to the AI");
  const rehearsed = startBoard({ board: { style: "creative", title: "t" } });
  for (const l of played.trim().split("\n").slice(1)) rehearsed.add(JSON.parse(l));
  assert.ok(rehearsed.items.some((i) => i.type === "scene") && rehearsed.items.every((i) => i.type === "scene" || i.type === "footer"), "the messy Instagram reply becomes scenes");
  assert.equal(parseExport("export as mp4")!.fps, 30, "a board exports at 30 fps");
  assert.equal(parseExport("export as mp4", true)!.fps, 60, "a Creative lesson exports at 60 fps");
  assert.equal(parseExport("export as mp4 30fps", true)!.fps, 30, "a named frame rate wins");
  console.log("creative checks passed");
});
