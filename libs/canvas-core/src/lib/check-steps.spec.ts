// AC.04: the step card's data. A saved or hostile card is cut to its limits, and code in a chat message is told from words.
import assert from "node:assert/strict";
import { cleanPart, partsText } from "./answer";
import { STEP_LIMITS, cleanSteps, codeIn, codeMessage, keeps, litIn, marksAt, stepText, viewText, wraps, type StepView } from "./steps";

const row = { kind: "row", items: ["2", "1", "5"], on: [0, 1], marks: [["left", 0], ["right", 1]] };
const card = { title: "Biggest pair", tiles: ["Sum"], frames: [{ say: "Start.", tiles: ["0"], views: [{ ...row, on: undefined, marks: [] }] }, { say: "2 and 1 make 3.", tiles: ["3"], views: [row] }] };

test("a good card reads the same again, as an answer part and as text", () => {
  const c = cleanSteps(card); assert.ok(c);
  assert.deepEqual(cleanSteps(JSON.parse(JSON.stringify(c))), JSON.parse(JSON.stringify(c)));
  const part = cleanPart({ steps: card }); assert.equal(part?.kind, "steps");
  assert.equal(part && partsText([part]), "Biggest pair\n1. Start.\n2. 2 and 1 make 3.");
  assert.equal(stepText(c, 1), "Step 2 of 2. 2 and 1 make 3. Sum: 3.");
  assert.equal(viewText(c.frames[1].views[0]), "2, 1, 5. Active: 2, 1. left at 2. right at 1");
  assert.deepEqual(keeps(c, 0), { marks: true, window: true }, "the first step keeps the space the second needs");
});
test("broken, oversized and hostile data never reaches a learner", () => {
  for (const bad of [null, 5, [], {}, { ...card, title: "" }, { ...card, frames: "x" }, { ...card, frames: [card.frames[0]] }, { ...card, frames: card.frames.map((f) => ({ ...f, views: [{ kind: "odd" }] })) }]) assert.equal(cleanSteps(bad), undefined);
  const many = Array.from({ length: 500 }, () => "x".repeat(500));
  const c = cleanSteps({ title: "T", tiles: many, frames: many.map((s) => ({ say: s, tiles: many, views: [{ kind: "row", items: many, on: [0, 99] }, { kind: "grid", rows: many.map(() => many), at: [99, 0], from: [[0, 0], [99, 99]] }, row] })) }); assert.ok(c);
  assert.equal(c.frames.length, STEP_LIMITS.frames); assert.equal(c.tiles.length, 2);
  const [a, b, none] = c.frames[0].views; assert.equal(none, undefined);
  assert.ok(a.kind === "row" && a.items.length === 12 && a.items[0].length === 14 && !a.on, "a window outside the row is dropped");
  assert.ok(b.kind === "grid" && b.rows.length === 8 && b.rows[0].length === 6 && !b.at && b.from.length === 1);
});
test("which boxes are lit, and when boxes become chips", () => {
  const v = cleanSteps(card)?.frames[1].views[0] as Extract<StepView, { kind: "row" }>;
  assert.deepEqual([0, 1, 2].map((i) => litIn(v, i)), [true, true, false]); assert.equal(marksAt(v, 1), "right");
  assert.equal(wraps(["1", "22", "333"]), false); assert.equal(wraps(["banana"]), true); assert.equal(wraps(Array(12).fill("1000")), true); assert.equal(wraps([]), false);
});
test("R8: code in a message, in several languages, with the words around it", () => {
  const js = "function f(a) {\n  let t = 0;\n  for (const x of a) t += x;\n  return t;\n}";
  assert.deepEqual(codeMessage(`${js}\nCan you visualize this?`), { code: js, words: "Can you visualize this?", lines: 5 });
  assert.deepEqual(codeMessage("Why?\n```py\nprint(1)\n```"), { code: "print(1)", words: "Why?", lines: 1 });
  assert.equal(codeIn("def f(n):\n    if n < 2:\n        return n\n    return f(n - 1) + f(n - 2)\nexplain it")?.words, "explain it");
  assert.equal(codeIn("int sum(int[] a) {\n  int t = 0;\n  for (int x : a) t += x;\n  return t;\n}")?.lines, 5);
  for (const words of ["What is a sliding window?", "First, I want to learn arrays.\nThen lists.\nThen trees (all of them).\nThanks", ""]) assert.equal(codeMessage(words), undefined);
  assert.equal(codeMessage(`${js}\n${"long study notes ".repeat(60)}`), undefined, "notes with some code in them are study material");
});
