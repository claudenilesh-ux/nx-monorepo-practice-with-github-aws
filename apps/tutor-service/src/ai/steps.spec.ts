// AC.04: the recorder and its checks. A made-up provider answers here: no AI call leaves.
import { recordLines } from "./lines";
import assert from "node:assert/strict";
import { recordSteps, refusesSteps, stepsWish, wantsSteps, writeSteps } from "./steps";
import { resetSpent } from "./usage";
import type { Llm } from "./key";

const WINDOW = `function maxSumFixedWindow(nums, k) {
    let windowSum = 0;
    let maxSum = -Infinity;

    for (let right = 0; right < nums.length; right++) {
        // 1. Add the incoming element on the right
        windowSum += nums[right];

        // 2. Once we hit size 'k', record the answer and slide forward
        if (right >= k - 1) {
            maxSum = Math.max(maxSum, windowSum);
            windowSum -= nums[right - (k - 1)]; // Subtract the element falling off the left
        }
    }

    return maxSum;
}
console.log(maxSumFixedWindow([2, 1, 5, 1, 3, 2], 3)); // 9 (from)`;
const line = "maxSum = Math.max(maxSum, windowSum);";
const WINDOW_PLAN = { title: "Biggest sum of {k} numbers in a row", call: "maxSumFixedWindow([2, 1, 5, 1, 3, 2], 3)", views: [{ kind: "row", of: "nums", window: ["right - k + 1", "right"] }],
  tiles: [{ label: "Window sum", value: "windowSum" }, { label: "Best so far", value: "maxSum", best: true }], start: { after: "let maxSum = -Infinity;", say: "Find {k} numbers next to each other with the biggest sum." },
  steps: [{ after: line, when: "right === k - 1", say: "Add the first {k} numbers. The sum is {windowSum}." }, { after: line, when: "windowSum > was.maxSum", say: "{nums[right - k]} leaves and {nums[right]} joins. {was.windowSum} − {nums[right - k]} + {nums[right]} = {windowSum}, a new best." }, { after: line, say: "{nums[right - k]} leaves and {nums[right]} joins. {was.windowSum} − {nums[right - k]} + {nums[right]} = {windowSum}. The best stays {maxSum}." }],
  end: "Done. The biggest sum is {result}." };
const refused = (change: object, code = WINDOW) => { try { recordSteps({ ...WINDOW_PLAN, ...change }, code); } catch (e) { return (e as Error).message; } return "accepted"; };

test("D1: the developer's code gives the six steps of UI-29", () => {
  const c = recordSteps(WINDOW_PLAN, WINDOW);
  assert.equal(c.title, "Biggest sum of 3 numbers in a row");
  assert.deepEqual(c.frames.map((f) => [f.say, ...f.tiles, (f.views[0] as { on?: number[] }).on?.join("-")]), [
    ["Find 3 numbers next to each other with the biggest sum.", "0", "none yet", undefined],
    ["Add the first 3 numbers. The sum is 8.", "8", "8", "0-2"],
    ["2 leaves and 1 joins. 8 − 2 + 1 = 7. The best stays 8.", "7", "8", "1-3"],
    ["1 leaves and 3 joins. 7 − 1 + 3 = 9, a new best.", "9", "9", "2-4"],
    ["5 leaves and 2 joins. 9 − 5 + 2 = 6. The best stays 9.", "6", "9", "3-5"],
    ["Done. The biggest sum is 9.", "9", "9", "2-4"],
  ]);
});
test("a stack, a map, a grid, pointers and code that returns nothing", () => {
  const two = recordSteps({ title: "Two numbers that make {target}", call: "f([2, 7, 11, 15], 9)", views: [{ kind: "row", of: "a", marks: { now: "i" } }, { kind: "map", of: "seen", label: "Seen", at: "a[i]" }], start: { after: "const seen = new Map();", say: "Look for a pair." },
    steps: [{ after: "if (seen.has(target - a[i])) return [seen.get(target - a[i]), i];", when: "seen.has(target - a[i])", say: "{a[i]} needs {target - a[i]}, and it was seen before." }, { after: "seen.set(a[i], i);", say: "Remember {a[i]}." }], end: "The places are {result}." },
    "function f(a, target) {\n  const seen = new Map();\n  for (let i = 0; i < a.length; i++) {\n    if (seen.has(target - a[i])) return [seen.get(target - a[i]), i];\n    seen.set(a[i], i);\n  }\n}");
  assert.deepEqual(two.frames.map((f) => f.say), ["Look for a pair.", "Remember 2.", "7 needs 2, and it was seen before.", "The places are [0, 1]."]);
  assert.deepEqual(two.frames[1].views, [{ kind: "row", items: ["2", "7", "11", "15"], marks: [["now", 0]] }, { kind: "map", label: "Seen", pairs: [["2", "0"]], at: "2" }]);
  const grid = recordSteps({ title: "Ways to the last square", call: "f(2, 3)", views: [{ kind: "grid", of: "d", at: ["r", "c"], from: [["r - 1", "c"], ["r", "c - 1"]] }], start: { after: "const d = Array.from({ length: m }, () => Array(n).fill(1));", say: "Go right or down." }, steps: [{ after: "d[r][c] = d[r - 1][c] + d[r][c - 1];", say: "{d[r - 1][c]} from above and {d[r][c - 1]} from the left make {d[r][c]}." }], end: "There are {result} ways." },
    "function f(m, n) {\n  const d = Array.from({ length: m }, () => Array(n).fill(1));\n  for (let r = 1; r < m; r++)\n    for (let c = 1; c < n; c++)\n      d[r][c] = d[r - 1][c] + d[r][c - 1];\n  return d[m - 1][n - 1];\n}");
  assert.deepEqual(grid.frames[2], { say: "1 from above and 2 from the left make 3.", tiles: [], views: [{ kind: "grid", rows: [["1", "1", "1"], ["1", "2", "3"]], at: [1, 2], from: [[0, 2], [1, 1]] }] });
  const swap = recordSteps({ title: "Turn the word around", call: "f(['a', 'b', 'c', 'd'])", views: [{ kind: "row", of: "s", marks: { l: "l", r: "r" } }], start: { after: "let l = 0, r = s.length - 1;", say: "Start at both ends." }, steps: [{ after: "[s[l], s[r]] = [s[r], s[l]];", say: "Swap {s[r]} and {s[l]}." }], end: "It now reads {s}." },
    "function f(s) {\n  let l = 0, r = s.length - 1;\n  while (l < r) {\n    [s[l], s[r]] = [s[r], s[l]];\n    l++;\n    r--;\n  }\n}");
  assert.deepEqual(swap.frames.map((f) => f.say), ["Start at both ends.", "Swap a and d.", "Swap b and c.", "It now reads [d, c, b, a]."]);
});
test("an if is told as it is reached, a loop at the start of each turn, any other line after it ran", () => {
  const code = "function f(s) {\n  const st = [];\n  for (const c of s) {\n    if (c === '(') {\n      st.push(c);\n    } else if (st.pop() !== '(') {\n      return false;\n    }\n  }\n  return !st.length;\n}";
  const c = recordSteps({ title: "Do they match?", call: "f('()')", views: [{ kind: "stack", of: "st" }], start: { after: "const st = [];", say: "Read them one by one." }, steps: [{ after: "for (const c of s) {", say: "Read {c}." }, { after: "st.push(c);", say: "Keep {c}, now {st.length} open." }, { after: "} else if (st.pop() !== '(') {", when: "st[st.length - 1] === '('", say: "{c} closes {st[st.length - 1]}." }], end: "The answer is {result}." }, code);
  assert.deepEqual(c.frames.map((f) => f.say), ["Read them one by one.", "Read (.", "Keep (, now 1 open.", "Read ).", ") closes (.", "The answer is true."]);
});
test("the last picture shows the end, also when a watched value belonged to the loop", () => {
  const c = recordSteps({ title: "Add up", call: "f([1, 2])", views: [{ kind: "row", of: "o" }], tiles: [{ label: "Now", value: "x * 2", best: true }], start: { after: "const o = [];", say: "Start." }, steps: [{ after: "o.push(x * 2);", say: "Keep {o[i]}." }], end: "It is {result}." }, "function f(a) {\n  const o = [];\n  for (let i = 0; i < a.length; i++) {\n    const x = a[i];\n    o.push(x * 2);\n  }\n  return o;\n}");
  assert.deepEqual([c.frames.at(-1)?.tiles, (c.frames.at(-1)?.views[0] as { items: string[] }).items], [["4"], ["2", "4"]]);
});
test("a program without a function is run from the top", () => {
  const c = recordSteps({ title: "Add them up", call: "", views: [{ kind: "row", of: "nums", marks: { now: "i" } }], tiles: [{ label: "Total", value: "t" }], start: { after: "let t = 0;", say: "Start with {t}." }, steps: [{ after: "t += nums[i];", say: "Add {nums[i]}." }], end: "The total is {t}." }, "const nums = [4, 5];\nlet t = 0;\nfor (let i = 0; i < nums.length; i++) {\n  t += nums[i];\n}\nconsole.log(t);");
  assert.deepEqual(c.frames.map((f) => [f.say, f.tiles[0]]), [["Start with 0.", "0"], ["Add 4.", "4"], ["Add 5.", "9"], ["The total is 9.", "9"]]);
});
test("R3, R4, R5: a plan that could mislead is refused, with a reason", () => {
  assert.match(refused({ title: "Biggest sum of 3" }), /digit typed by hand/);
  assert.match(refused({ steps: [{ after: line, say: "The sum is 8." }] }), /digit typed by hand/);
  assert.match(refused({ steps: [{ after: line, say: "This is the first window, with {windowSum}." }] }), /not the first each time/);
  assert.match(refused({ steps: [{ after: line, say: "{nums[right - k]} leaves." }] }), /no value at that moment/);
  assert.match(refused({ steps: [{ after: line, say: "{best}" }] }), /no variable "best"/);
  assert.match(refused({ steps: [{ after: "}", say: "x" }] }), /not a statement line/);
  assert.match(refused({ views: [{ kind: "grid", of: "nums" }] }), /not a list of rows/);
  assert.match(refused({ call: "maxSumFixedWindow([1,1,1,1,1,1,1,1,1,1,1,1,1], 3)" }, WINDOW.replace(/\nconsole.*/, "")), /more than 12 boxes/);
  assert.match(refused({ steps: [{ after: line, say: "{nums.push(1)}" }] }), /changes the value/);
});
test("R1: when a card is wanted", () => {
  for (const q of ["Can you visualize this in a simple way?", "walk me through it", "dry run this", "Show me how it works", "explain step by step"]) assert.ok(wantsSteps(q, "x"), q);
  for (const q of ["What is wrong here?", "visualize this, only text", "step by step, no diagram"]) assert.ok(!wantsSteps(q, "x"), q);
  assert.ok(refusesSteps("only code please")); assert.ok(!wantsSteps("visualize the water cycle", ""));
  assert.equal(stepsWish('{"steps":{"problem":"Two sum"}}'), "Two sum"); assert.equal(stepsWish('{"steps":["a","b"]}'), undefined); assert.equal(stepsWish('{"p":"steps"}'), undefined);
});

const realFetch = globalThis.fetch, ai = { key: "k", base: "http://x", model: "m", provider: "other", tokens: "max_tokens" } as unknown as Llm;
beforeEach(() => { resetSpent(); jest.spyOn(console, "error").mockImplementation(() => undefined); jest.spyOn(console, "log").mockImplementation(() => undefined); });
afterEach(() => { globalThis.fetch = realFetch; jest.restoreAllMocks(); });
const write = async (code: string, ...replies: unknown[]) => {
  const sent: string[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => { sent.push(String(init.body)); const r = replies.shift(); return typeof r === "number" ? Response.json({}, { status: r }) : Response.json({ choices: [{ message: { content: JSON.stringify(r) } }] }); }) as unknown as typeof fetch;
  return { out: await writeSteps(ai, { question: "visualize", code, problem: "", answer: "" }, new AbortController().signal), sent };
};
test("R6: the learner's own code is run, never the AI's copy; a refused plan gets one repair with the reason", async () => {
  const good = await write(WINDOW, { ...WINDOW_PLAN, title: "Sum of 3" }, { ...WINDOW_PLAN, code: "function maxSumFixedWindow() { return 0; }" });
  assert.ok(good.out?.card); assert.equal(good.out.card.frames.at(-1)?.say, "Done. The biggest sum is 9."); assert.equal(good.out.card.note, undefined);
  assert.equal(good.sent.length, 2); assert.match(good.sent[1], /digit typed by hand/);
  // no plan came out right, or the AI is down: the learner still gets their own code, line by line, with nothing from the AI in it
  for (const out of [(await write(WINDOW, { ...WINDOW_PLAN, title: "Sum of 3" }, { ...WINDOW_PLAN, title: "Sum of 3" })).out, (await write(WINDOW, 400)).out]) {
    assert.deepEqual(out?.card?.frames, []); assert.equal(out?.card?.title, "Your code, line by line"); assert.equal(out?.card?.lines?.frames.at(-1)?.say, "Return the answer: 9.");
  }
  assert.equal((await write("", 400)).out, undefined);
});
test("no code, or another language: the AI's version is run, and the card says so", async () => {
  const none = await write("", { ...WINDOW_PLAN, code: WINDOW });
  assert.ok(none.out?.card); assert.match(none.out.card.note ?? "", /You sent no code/);
  const python = await write("def f(a):\n  return max(a)", { ...WINDOW_PLAN, code: WINDOW });
  assert.ok(python.out?.card); assert.match(python.out.card.note ?? "", /from your code/);
});
test("code that cannot be shown gets an honest reason", async () => {
  const endless = await write(WINDOW.replace("right++", ""), WINDOW_PLAN, WINDOW_PLAN);
  assert.deepEqual(endless.out, { why: "ARCHLOOM ran your code as maxSumFixedWindow([2, 1, 5, 1, 3, 2], 3) and it never finished." });
  const klass = await write("class A {}\nfunction f() { return new A(); }", { ...WINDOW_PLAN, call: "f()" });
  assert.deepEqual(klass.out, { why: "This code uses classes, which the step-by-step view cannot run yet." }); assert.equal(klass.sent.length, 0);
  assert.deepEqual((await write("", { none: "This is a web page." })).out, { why: "This is a web page." });
});

const weakOf = (change: object, code = WINDOW) => { const weak: string[] = []; const card = recordSteps({ ...WINDOW_PLAN, ...change }, code, weak); return { card, weak: weak.join("; ") }; };
test("a false comparison is refused, a true one stays", () => {
  const cmp = (say: string) => refused({ steps: [{ after: line, say }] });
  assert.match(cmp("{k} is not lower than {k + 5}."), /"3 is not lower than 8", which is not true/);
  assert.match(cmp("{k + 5} is smaller than or equal to {k}."), /not true/); assert.match(cmp("{k} is greater than {k}."), /not true/); assert.match(cmp("{-k} is larger than {k}."), /not true/);
  for (const ok of ["{k} is not greater than {k}.", "{k} is shorter than or equal to {k}.", "{k + 5} is larger than {k}.", "{-k} is less than {k}."]) assert.equal(cmp(ok), "accepted", ok);
});
test("a card that is right but could be better says what to improve", () => {
  assert.match(weakOf({ steps: [{ after: line, say: "The best is the same." }] }).weak, /names no value/);
  const end = weakOf({ end: "Done." }); assert.match(end.weak, /\{result\}/); assert.equal(end.card.frames.at(-1)?.say, "Done. The answer is 9.");
  assert.match(weakOf({ steps: [{ after: line, when: "right < 0", say: "{k}" }, { after: line, say: "{windowSum}" }] }).weak, /step entry 1 was never shown/);
  assert.equal(weakOf({ steps: [...WINDOW_PLAN.steps, { after: "return maxSum;", say: "Done, it is {result}." }] }).weak, "", "the answer said early is left to the end");
  assert.equal(weakOf({ end: "It is [{[k, k]}] and {result}." }).card.frames.at(-1)?.say, "It is [3, 3] and 9.");
});
test("R2: the learner's own example is used, unless it is too long for a card", () => {
  assert.equal(weakOf({ call: "maxSumFixedWindow([1, 1, 1], 2)" }).card.frames.length, 6);
  assert.equal(weakOf({ call: "maxSumFixedWindow([1, 1, 1], 2)" }, WINDOW.replace("[2, 1, 5, 1, 3, 2]", "[1,2,3,4,5,6,7,8,9,1,2,3,4]")).card.frames[0].views[0].kind === "row" && weakOf({ call: "maxSumFixedWindow([1, 1, 1], 2)" }, WINDOW.replace("[2, 1, 5, 1, 3, 2]", "[1,2,3,4,5,6,7,8,9,1,2,3,4]")).card.frames.length, 4);
});
test("code that never ends is told as that, also when every turn is a step", () => {
  assert.throws(() => recordSteps({ title: "Go on", call: "f([1])", views: [{ kind: "row", of: "a" }], start: { after: "let i = 0;", say: "Start." }, steps: [{ after: "n = n + 1;", say: "Now {n}." }], end: "{result}" }, "function f(a) {\n  let n = 0;\n  let i = 0;\n  while (i < a.length) {\n    n = n + 1;\n  }\n  return n;\n}"), /never finished/);
});

test("a change nobody tells, a true or false in a sentence and a tile that points into an array are all caught", async () => {
  const MOVE = "function move(nums) {\n  let k = 0;\n  for (let i = 0; i < nums.length; i++) {\n    if (nums[i] !== 0) {\n      nums[k] = nums[i];\n      if (i !== k) nums[i] = 0;\n      k++;\n    }\n  }\n  return nums;\n}";
  const plan = { title: "Move zeroes", call: "move([0, 1, 0, 3])", views: [{ kind: "row", of: "nums" }], tiles: [{ label: "Item", value: "nums[k]" }, { label: "Place", value: "k" }], start: { after: "let k = 0;", say: "Start with {nums}." }, end: "Done: {result}." };
  const iff = "if (nums[i] !== 0) {", skip = { after: iff, when: "nums[i] === 0", say: "{nums[i]} is zero, so skip it." };
  const found = (steps: object[]) => { const weak: string[] = []; return { card: recordSteps({ ...plan, steps }, MOVE, weak), weak: weak.join("; ") }; };
  const silent = found([skip]); assert.match(silent.weak, /the picture changes after "if \(nums/); assert.deepEqual(silent.card.tiles, ["Place"]);
  assert.equal(found([skip, { after: iff, say: "{nums[i]} is not zero, so move it left." }]).weak, "");
  assert.match(found([{ after: iff, say: "Is it zero? {nums[i] === 0}." }]).weak, /reads as true/);
  const out = (await write(`${MOVE}\nmove([0, 1, 0, 3]);`, { ...plan, steps: [skip] }, { ...plan, steps: [skip] })).out;
  assert.deepEqual(out?.card?.frames, [], "still silent after the repair: every line is shown instead"); assert.ok(out?.card?.lines);
});

test("every line: a variable keeps its own spelling at the start of a sentence", () => {
  const said = JSON.stringify(recordLines("function f(n) {\n  const dp = [[1, 1], [1, 1]];\n  for (let j = 1; j < n; j++) {\n    dp[1][j] = dp[0][j] + dp[1][j - 1];\n  }\n  return dp[1][1];\n}", "f(2)"));
  assert.match(said, /dp\[1\]\[1\] becomes 2\./);
  assert.doesNotMatch(said, /Dp/);
});
