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
test("off by default: the code is still explained, and no card or extra call is made", async () => {
  delete process.env.CHAT_STEP_CARDS; model(TEXT);
  const lines = await ask({ question: "Visualize this code", code: CODE });
  assert.ok(!keys(lines).includes("steps") && !keys(lines).includes("building")); assert.doesNotMatch(sent[0].messages[0].content, /"steps"/);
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
