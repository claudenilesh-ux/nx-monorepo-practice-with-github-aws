// Animation engine self-check: AI input is cleaned, every recipe draws at many moments without errors, a frame
// depends only on its time (needed for video export), and the concepts sample turns its cards into animated elements.
// Run: npm run check
import assert from "node:assert/strict";
import { ANIM_GUIDE, ANIM_KINDS, cleanAnim, drawAnim, type Anim } from "./anim";
import { picturesWell, playBoard, startBoard } from "./board";
import { reviewLesson } from "./review";
import { fromShot, type Surface } from "./elements";
import { MOTION, SAMPLES } from "./samples";

// a surface that records every call, so two frames can be compared

test('anim checks', async () => {
  const recorder = () => {
    const log: string[] = [], calls: { k: string; a: unknown[] }[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => k in o ? o[k] : (...a: unknown[]) => { calls.push({ k, a }); log.push(`${k}(${a.map((x) => typeof x === "number" ? x.toFixed(2) : String(x)).join(",")})`); return { width: 10 }; },
      set: (o, k: string, v) => { o[k] = v; log.push(`${k}=${typeof v === "number" ? v.toFixed(3) : v}`); return true; },
    }) as unknown as Surface;
    return { ctx, log, calls };
  };
  const fonts = { hand: "h", sans: "s", code: "c" };
  const frame = (a: Anim, t: number) => { const r = recorder(); drawAnim(r.ctx, a, { x: 0, y: 0, w: 228, h: 164 }, t, fonts); return r.log.join(";"); };

  assert.equal(cleanAnim({ kind: "nope" }), undefined, "unknown recipe dropped");
  // over-long words are dropped whole, never cut mid-word or left ending in "+" (Gemini wrote "Prompt + Docs" for an 8-char slot)
  assert.deepEqual(cleanAnim({ kind: "retrieve", to: "Prompt + Docs", out: "Accurate Reply" }), { kind: "retrieve", to: "Prompt + Docs", out: "Accurate Reply" }, "fits the roomier slot");
  assert.deepEqual(cleanAnim({ kind: "flow", nodes: ["Query + Embedding", "Search", "LLM"] }), { kind: "flow", nodes: ["Query", "Search", "LLM"] }, "a dangling + is dropped");
  assert.equal((cleanAnim({ kind: "wave", label: "Supercalifragilistic sound" }) as { label: string }).label, "Supercalifragi", "one long word is cut at the limit");
  assert.equal(cleanAnim({ kind: "trace", rows: [{ label: "only" }] }), undefined, "a trace needs two rows");
  const stack = cleanAnim({ kind: "stack", box: "x".repeat(99), chips: ["a", 5, null, "b", "c", "d", "e"] }) as Extract<Anim, { kind: "stack" }>;
  assert.equal(stack.box.length, 16, "words clipped");
  assert.deepEqual(stack.chips, ["a", "5", "b"], "bad chips dropped, at most 4 kept");
  assert.equal((cleanAnim({ kind: "grid", total: 999, pass: 5000 }) as { total: number; pass: number }).pass, 32, "numbers clamped");

  assert.equal(cleanAnim({ kind: "graph", values: [5] }), undefined, "a graph needs two numbers");
  assert.equal(cleanAnim({ kind: "bars", bars: [{ label: "a", value: 0 }, { label: "b", value: 0 }] }), undefined, "bars need something to show");
  assert.equal(cleanAnim({ kind: "focus", items: ["a", "b"] }), undefined, "focus needs four tiles");
  assert.equal((cleanAnim({ kind: "focus", items: ["a", "b", "c", "d"], pick: 9 }) as { pick: number }).pick, 3, "the pick is one of the tiles");
  assert.equal((cleanAnim({ kind: "flow", nodes: ["a"] }) as { nodes: string[] }).nodes.length, 3, "a flow keeps three nodes");

  // attend: the model's weights are checked (real words, not the focus, no repeats, total <= 100, biggest first); a word may be named instead of numbered
  const ATTEND = { kind: "attend", words: ["The", "animal", "didn't", "cross", "the", "street", "because", "it", "was", "tired"], focus: 7, to: [{ at: 5, pct: 26 }, { at: "animal", pct: 64 }, { at: 3, pct: 2 }] };
  const att = cleanAnim(ATTEND) as Extract<Anim, { kind: "attend" }>;
  assert.deepEqual(att.to, [{ at: 1, pct: 64 }, { at: 5, pct: 26 }, { at: 3, pct: 2 }], "weights kept, biggest first, a named word found");
  const odd = cleanAnim({ kind: "attend", words: ["a", "b", "c"], focus: 0, to: [{ at: 0, pct: 50 }, { at: 1, pct: 90 }, { at: 1, pct: 5 }, { at: 2, pct: 90 }, { at: 9, pct: 20 }] }) as Extract<Anim, { kind: "attend" }>;
  assert.deepEqual(odd.to, [{ at: 1, pct: 50 }, { at: 2, pct: 50 }], "the focus, repeats and missing words are dropped; a total over 100 is scaled down");
  assert.equal(cleanAnim({ kind: "attend", words: ["a", "b", "c"], focus: 1, to: [] }), undefined, "attend needs a weight to show");
  assert.equal(cleanAnim({ kind: "attend", words: ["a", "b"], to: [{ at: 0, pct: 9 }] }), undefined, "attend needs a sentence of three words");
  const animsOf = (b: typeof MOTION) => b.steps.flatMap((s) => s.add).flatMap((i) => "anim" in i && i.anim ? [cleanAnim(i.anim)!] : []);
  const kinds = [...animsOf(SAMPLES.concepts), ...animsOf(SAMPLES.whiteboard), ...animsOf(MOTION), cleanAnim({ kind: "bars", bars: [{ label: "TikTok", value: 8800 }, { label: "Reels", value: 5100 }, { label: "Shorts", value: 12400.5 }], unit: "" })!, ...[{ kind: "orbit", core: "Kafka", sats: ["billing", "search", "email"] }, { kind: "balance", left: "speed", right: "safety", lean: 1 }, { kind: "links", words: ["The", "animal", "was", "tired"], focus: 1 }, { kind: "slider", left: "animal?", right: "street?", value: 30 }, ATTEND].map((a) => cleanAnim(a)!)];
  assert.deepEqual([...new Set(kinds.map((k) => k.kind))].sort(), [...ANIM_KINDS].sort(), "every recipe is in a sample");
  for (const k of ANIM_KINDS) assert.ok(ANIM_GUIDE.includes(`"kind":"${k}"`), `the AI is told about ${k}`);
  // everything a recipe draws stays inside its 228 x 164 design box (a stray label would spill out of the card)
  const inside = (a: Anim, t: number) => { const r = recorder(); drawAnim(r.ctx, a, { x: 0, y: 0, w: 228, h: 164 }, t, fonts); return r.calls.filter((c) => ["fillText", "moveTo", "lineTo", "arc"].includes(c.k)).map((c) => (c.k === "fillText" ? [c.k, c.a[0], ...c.a.slice(1, 3)] : [c.k, ...c.a.slice(0, 2)]) as [string, unknown, ...number[]]).filter((c) => { const [x, y] = c.slice(-2) as number[]; return x < -2 || x > 230 || y < -2 || y > 166; }); };
  // a canvas throws on a negative arc radius, and one throw stops the page repainting: no recipe may ask for one, at any moment of its loop
  for (const a of kinds) for (let t = 0; t < 12; t += 0.07) {
    const r = recorder(); drawAnim(r.ctx, a, { x: 0, y: 0, w: 228, h: 164 }, t, fonts);
    assert.ok(r.calls.filter((c) => c.k === "arc").every((c) => (c.a[2] as number) >= 0), `${a.kind}: arc radius never negative (t=${t.toFixed(2)})`);
  }
  for (const a of kinds.slice(9)) for (let t = 0; t < 9; t += 0.53) assert.deepEqual(inside(a, t), [], `${a.kind} at ${t.toFixed(2)}s stays in its box`);
  for (const a of kinds) {
    for (let t = 0; t < 12; t += 0.37) assert.doesNotThrow(() => frame(a, t), a.kind);
    assert.equal(frame(a, 3.3), frame(a, 3.3), `${a.kind}: a frame depends only on its time`);
    assert.notEqual(frame(a, 1), frame(a, 3), `${a.kind}: it moves`);
  }

  const els = fromShot(playBoard(SAMPLES.concepts).shots[0]);
  const anims = els.filter((e) => e.type === "anim");
  assert.equal(anims.length, 9, "each card holds one animated element");
  // the card draw test: a picture that would show nothing is swapped for a working animation before the learner sees it
  assert.ok(picturesWell({ anim: cleanAnim({ kind: "loop", nodes: ["a", "b", "c"] }) }), "a real recipe draws");
  assert.ok(!picturesWell({ pic: [{ d: "M0 0 L50 0 L50 50 Z", color: "#ffffff", fill: "#ffffff" }, { d: "M0 0 L40 40", color: "#fff" }] }), "white on white is blank");
  assert.ok(!picturesWell({}), "no picture is blank");
  const blankLesson = structuredClone(SAMPLES.concepts), firstBox = blankLesson.steps.flatMap((s) => s.add).find((i) => i.type === "box") as Record<string, unknown>;
  delete firstBox.anim; firstBox.pic = [{ d: "M0 0 L50 0 L50 50 Z", color: "#ffffff", fill: "#ffffff" }, { d: "M0 0 L40 0 L40 40 Z", color: "#fff", fill: "#fff" }];
  assert.equal(fromShot(playBoard(blankLesson).shots[0]).filter((e) => e.type === "anim").length, 9, "a blank card gets a moving picture");
  assert.ok(anims.every((e) => e.w > 200 && e.h > 120), "animations get a real area of the card");
  // self-review: still or repeated motion becomes a design note for the next lesson
  const still = startBoard({ board: { style: "concepts", title: "t" } });
  still.add({ say: "Two.", add: [{ id: "a", type: "box", at: 0, title: "A", icon: "gear" }, { id: "b", type: "box", at: 1, title: "B", anim: { kind: "loop" } }, { id: "c", type: "box", at: 2, title: "C", anim: { kind: "loop" } }] });
  const kindsFound = reviewLesson(still, []).map((f) => f.kind);
  assert.ok(kindsFound.includes("no-motion") && kindsFound.includes("motion-repeats"), "review flags still and repeated motion");
  assert.ok(!reviewLesson(playBoard(SAMPLES.concepts), SAMPLES.concepts.steps).some((f) => f.kind === "no-motion" || f.kind === "motion-repeats"), "the sample moves, each card its own way");
  console.log("anim checks passed");
});
