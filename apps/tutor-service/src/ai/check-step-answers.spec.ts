// AC.04: a step card inside a chat answer. A made-up provider answers here: no AI call leaves.
import assert from "node:assert/strict";
import { handleAnswer } from "./answer";
import { OVERLOAD_WAITS } from "./demo";
import { resetSpent } from "./usage";

type Sent = { stream?: boolean; messages: { role: string; content: string }[] };
const realFetch = globalThis.fetch;
let sent: Sent[] = [];
OVERLOAD_WAITS.fill(1); // no real waiting in tests
beforeEach(() => { sent = []; process.env.LLM_API_KEY = "gsk_test"; process.env.CHAT_STEP_CARDS = "on"; resetSpent(); jest.spyOn(console, "error").mockImplementation(() => undefined); jest.spyOn(console, "log").mockImplementation(() => undefined); });
afterEach(() => { globalThis.fetch = realFetch; delete process.env.LLM_API_KEY; delete process.env.CHAT_STEP_CARDS; resetSpent(); jest.restoreAllMocks(); });

const CODE = "function total(nums) {\n  let t = 0;\n  for (let i = 0; i < nums.length; i++) {\n    t += nums[i];\n  }\n  return t;\n}";
const PLAN = { title: "Add them up", call: "total([4, 5])", views: [{ kind: "row", of: "nums", marks: { now: "i" } }], tiles: [{ label: "Total", value: "t" }], start: { after: "let t = 0;", say: "Start with {t}." }, steps: [{ after: "t += nums[i];", say: "Add {nums[i]}." }], end: "The total is {result}." };
const TEXT = '{"p":"It adds every number."}\n';
/** the answer stream first, then every plan reply */
const model = (answer: string, plan: unknown = PLAN) => { globalThis.fetch = (async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body)) as Sent; sent.push(body);
  if (body.stream) return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: answer } }] })}\n\ndata: [DONE]\n`);
  return typeof plan === "number" ? Response.json({ error: { message: "busy" } }, { status: plan }) : Response.json({ choices: [{ message: { content: typeof plan === "string" ? plan : JSON.stringify(plan) } }] });
}) as unknown as typeof fetch; };
const ask = async (body: object) => (await (await handleAnswer(new Request("http://x/answer", { method: "POST", body: JSON.stringify(body) }))).text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
const keys = (lines: object[]) => lines.map((l) => Object.keys(l)[0]);

test("the words first, then the card; drawings of the model are left out", async () => {
  model(`${TEXT}{"flow":["a","b"]}\n`);
  const lines = await ask({ question: "Visualize this code", code: CODE });
  assert.deepEqual(keys(lines), ["p", "building", "steps"]);
  assert.deepEqual(lines[2].steps.frames.map((f: { say: string }) => f.say), ["Start with 0.", "Add 4.", "Add 5.", "The total is 9."]);
  assert.match(sent[0].messages[1].content, /<code>\nfunction total/); assert.equal(sent.length, 2);
});
test("by default: the learner's own JavaScript, every line, and no extra AI call", async () => {
  delete process.env.CHAT_STEP_CARDS; model(`${TEXT}{"flow":["a","b"]}\n`);
  const lines = await ask({ question: "Visualize this code", code: `${CODE}\nconsole.log(total([4, 5]));` }), card = lines.at(-1).steps;
  assert.deepEqual(keys(lines), ["p", "building", "steps"]); assert.equal(sent.length, 1); assert.doesNotMatch(sent[0].messages[0].content, /"steps"/);
  assert.deepEqual([card.first, card.frames.length], ["lines", 0]); assert.match(card.lines.frames.at(-1).say, /9/);
});
test("by default: an example kept in a variable, and code without a function, are run too", async () => {
  delete process.env.CHAT_STEP_CARDS; model(TEXT);
  for (const code of [`${CODE}\nconst answer = total([4, 5]);\nconsole.log(answer);`, "const nums = [4, 5];\nlet t = 0;\nfor (let i = 0; i < nums.length; i++) {\n  t += nums[i];\n}"])
    assert.match(JSON.stringify((await ask({ question: "Visualize this code", code })).at(-1).steps), /4 \+ 5 = 9/);
});
test("an example kept in a variable is not run ahead: no answer on the first step, and its list is still unchanged", async () => {
  delete process.env.CHAT_STEP_CARDS; model(TEXT);
  const swap = "function flip(a) {\n  const t = a[0];\n  a[0] = a[1];\n  a[1] = t;\n  return a;\n}\nconst list = [1, 2];\nconst answer = flip(list);\nconst size = answer.length;\nconsole.log(answer, size);";
  const lines = (await ask({ question: "Visualize this code", code: swap })).at(-1).steps.lines;
  assert.match(lines.frames[0].say, /^Take 1 from box 0/); assert.match(lines.frames.at(-1).say, /\[2, 1\]/);
  assert.ok(lines.frames.every((f: { views: { label: string }[] }) => f.views.every((v) => v.label !== "answer")) && !lines.tiles.includes("size"));
});
test("by default: code that cannot be shown says what to do; other languages get the usual answer", async () => {
  delete process.env.CHAT_STEP_CARDS; model(TEXT);
  const last = async (code: string) => (await ask({ question: "Visualize this code", code })).at(-1), note = async (code: string) => { const { note, steps } = await last(code); return note?.text ?? `${steps?.stuck?.why} ${steps?.stuck?.todo}`; };
  assert.equal((await last(CODE)).steps.lines.example.picked, true, "AC.05 R4: no call in the code, so ARCHLOOM picks an example");
  assert.match((await last(`${CODE.replace("i++", "i += 0")}\ntotal([4, 5]);`)).steps.lines.frames.at(-1).say, /^This never finishes, so ARCHLOOM stopped it here/);
  assert.match(await note("async function f() {\n  return await fetch('x');\n}\nf();"), /waits for something outside the code/);
  assert.deepEqual(keys(await ask({ question: "Visualize this code", code: "def f(n):\n    return n\nprint(f(2))" })), ["p"]);
  assert.ok(sent.every((b) => b.stream), "no planning call");
});
test("CHAT_STEP_CARDS=off: no card at all", async () => {
  process.env.CHAT_STEP_CARDS = "off"; model(TEXT);
  assert.deepEqual(keys(await ask({ question: "Visualize this code", code: `${CODE}\ntotal([4, 5]);` })), ["p"]);
});
test("a learner who wants only words gets only words", async () => {
  model(TEXT); assert.ok(!keys(await ask({ question: "Explain this code, no diagram", code: CODE })).includes("steps"));
});
test("D5: a card that cannot be made leaves the answer and an honest note", async () => {
  for (const bad of ["not json", 503]) { model(TEXT, bad); const lines = await ask({ question: "Visualize this code", code: CODE }); assert.equal(lines[0].p, "It adds every number."); assert.equal(lines.at(-1).note.title, "No steps to show"); }
  model(TEXT); const endless = await ask({ question: "Visualize this code", code: CODE.replace("i++", "i += 0") });
  assert.equal(endless.at(-1).note.title, "No steps to show");
});
test("a right card is kept when the reply that should improve it fails", async () => {
  const replies = [{ ...PLAN, steps: [{ after: "t += nums[i];", say: "Add the next one." }] }, "not json"]; let plans = 0;
  model(TEXT); const inner = globalThis.fetch;
  globalThis.fetch = (async (u: string, init: RequestInit) => { if ((JSON.parse(String(init.body)) as Sent).stream) return inner(u, init); const r = replies[plans++]; return Response.json({ choices: [{ message: { content: typeof r === "string" ? r : JSON.stringify(r) } }] }); }) as typeof fetch;
  const lines = await ask({ question: "Visualize this code", code: CODE });
  assert.equal(plans, 2); assert.equal(lines.at(-1).steps.frames.at(-1).say, "The total is 9.");
});
