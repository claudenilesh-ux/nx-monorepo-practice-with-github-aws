// AC.03 stage 2: the AI writes demos. A made-up provider answers here: no AI call leaves.
import assert from "node:assert/strict";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { Session, cleanDemo, readDemo } from "../../../../libs/canvas-core/src";
import { handleAnswer } from "./answer";
import { OVERLOAD_WAITS, DIAGRAM_EXAMPLE, PANEL_EXAMPLE, demoWish, playedDemo } from "./demo";
import { resetSpent } from "./usage";

type Sent = { stream?: boolean; response_format?: unknown; messages: { role: string; content: string }[] };
const realFetch = globalThis.fetch;
let sent: Sent[] = [], reviews: Sent[] = [], verdicts: (string[] | number)[] = []; // sent: every call but the reviews
beforeEach(() => { sent = []; reviews = []; verdicts = []; process.env.LLM_API_KEY = "gsk_test"; resetSpent(); jest.spyOn(console, "error").mockImplementation(() => undefined); jest.spyOn(console, "log").mockImplementation(() => undefined); });
afterEach(() => { globalThis.fetch = realFetch; delete process.env.LLM_API_KEY; resetSpent(); jest.restoreAllMocks(); });

const wish = (kind: string) => JSON.stringify({ demo: { kind, teach: "How a tank overflows" } });
/** the answer stream first, then each demo reply in order (an object, a text, or a status to fail with) */
const model = (answer: string, ...demos: unknown[]) => { globalThis.fetch = (async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body)) as Sent; sent.push(body);
  if (body.stream) return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: answer } }] })}\n\ndata: [DONE]\n`);
  if (body.messages[0].content.startsWith("You are a strict")) { reviews.push(body); sent.pop(); const wrong = verdicts.shift() ?? []; return typeof wrong === "number" ? Response.json({}, { status: wrong }) : Response.json({ choices: [{ message: { content: JSON.stringify({ wrong }) } }] }); }
  const next = demos.shift();
  return typeof next === "number" ? Response.json({ error: { message: "busy" } }, { status: next }) : Response.json({ choices: [{ message: { content: typeof next === "string" ? next : JSON.stringify(next) } }] });
}) as unknown as typeof fetch; };
const request = (body: unknown) => new Request("http://x/answer", { method: "POST", body: JSON.stringify(body) });
const ask = async (question = "How does a tank overflow?") => (await (await handleAnswer(request({ question }))).text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
const broken = { ...PANEL_EXAMPLE, tests: [{ name: "wrong", do: ["wait"], expect: "level == 99" }] };
const { boxes: _b, lines: _l, ...panelOnly } = PANEL_EXAMPLE;

OVERLOAD_WAITS.fill(1); // no real waiting in tests
beforeEach(() => { process.env.CHAT_DEMO_PANELS = "on"; }); // the panels are off in the app; their code stays tested for the next model
afterAll(() => { delete process.env.CHAT_DEMO_PANELS; });

test("panels are off by default: every demo is a drawing, whatever the model asks for, and the small simulator is back", async () => {
  delete process.env.CHAT_DEMO_PANELS;
  for (const kind of ["panel", "both", "diagram"]) {
    sent = []; reviews = []; model(wish(kind), PANEL_EXAMPLE);
    const { demo } = (await ask()).at(-1);
    assert.ok(demo.boxes.length); assert.equal(demo.controls, undefined, kind); assert.equal(demo.diagramOnly, undefined);
    assert.match(sent[1].messages[1].content, /DIAGRAM alone/); assert.equal(reviews.length, 0);
  }
  assert.match(sent[0].messages[0].content, /\{"sim":/); assert.doesNotMatch(sent[0].messages[0].content, /"kind":"both"|with a panel/);
  sent = []; model(wish("panel"), "not json", "not json");
  assert.match((await ask()).at(-1).note.title, /No diagram/);
});

test("the examples in the prompt pass the check, and a checked demo reads the same again", () => {
  for (const e of [PANEL_EXAMPLE, DIAGRAM_EXAMPLE, panelOnly]) {
    const { demo, problems } = readDemo(e);
    assert.deepEqual(problems, []); assert.ok(demo && !demo.diagramOnly);
    assert.deepEqual(cleanDemo(JSON.parse(JSON.stringify(demo))), JSON.parse(JSON.stringify(demo)));
  }
  const fallback = cleanDemo(broken); assert.equal(fallback?.diagramOnly, true);
  assert.equal(cleanDemo(fallback)?.diagramOnly, true, "the client still says why it is only a diagram");
});

test("the wish line", () => {
  assert.deepEqual(demoWish(wish("panel")), { kind: "panel", teach: "How a tank overflows" });
  assert.equal(demoWish('{"demo":{"kind":"odd"}}')?.kind, "both");
  assert.equal(demoWish('{"demo":{"kind":"diagram","teach":"cut')?.kind, "diagram", "a broken line still asks");
  assert.equal(demoWish('{"p":"a demo"}'), undefined);
});

test("text first, then the building line, then the demo; one call each", async () => {
  model(`{"p":"Water comes in."}\n${wish("both")}`, PANEL_EXAMPLE);
  const lines = await ask();
  assert.deepEqual(lines.map((l) => Object.keys(l)[0]), ["p", "building", "demo"]);
  assert.equal(lines[2].demo.title, PANEL_EXAMPLE.title);
  assert.equal(sent.length, 2); assert.deepEqual(sent[1].response_format, { type: "json_object" });
  assert.match(sent[1].messages[1].content, /Water comes in\./, "the demo agrees with the text");
});

test("no wish: no second call and no building line", async () => {
  model('{"p":"An API is a contract."}');
  assert.deepEqual((await ask()).map((l) => Object.keys(l)[0]), ["p"]); assert.equal(sent.length, 1);
});

test("the pieces are independent: only what was asked for is kept", async () => {
  model(wish("panel"), PANEL_EXAMPLE); let demo = (await ask()).at(-1).demo;
  assert.equal(demo.boxes.length, 0); assert.ok(demo.controls.length); assert.equal(sent.length, 2, "a demo alone is a whole answer: no continuation");
  model(wish("diagram"), PANEL_EXAMPLE); demo = (await ask()).at(-1).demo;
  assert.ok(demo.boxes.length); assert.equal(demo.controls, undefined); assert.equal(demo.diagramOnly, undefined);
});

test("one repair with the exact mistakes, then the diagram, then an honest note", async () => {
  model(wish("both"), broken, PANEL_EXAMPLE);
  assert.ok((await ask()).at(-1).demo.controls); assert.equal(sent.length, 3); assert.match(sent[2].messages.at(-1)!.content, /test failed: wrong/);
  sent = []; model(wish("both"), broken, broken);
  assert.equal((await ask()).at(-1).demo.diagramOnly, true); assert.equal(sent.length, 3, "never a third try");
  sent = []; model(wish("panel"), "not json", broken);
  assert.match((await ask()).at(-1).note.title, /No interactive demo/); assert.equal(sent.length, 3);
  sent = []; model(wish("both"), panelOnly, broken);
  assert.ok((await ask()).at(-1).demo.controls, "a working panel is not given up for a diagram alone");
});

test("a panel is reviewed as it plays: a mistake gets one repair, and a panel known to be wrong is never shown", async () => {
  const played = playedDemo(cleanDemo(PANEL_EXAMPLE)!);
  assert.match(played, /START default/); assert.match(played, /Pump = 0/); assert.match(played, /then "Pump" back to 1/); assert.match(played, /The tank overflowed/);
  model(wish("both"), PANEL_EXAMPLE); await ask();
  assert.equal(reviews.length, 1); assert.match(reviews[0].messages[1].content, /What happens when it is played:\nSTART/);
  const fixed = { ...PANEL_EXAMPLE, title: "Fixed" };
  verdicts = [["rain is ignored"]]; sent = []; model(wish("both"), PANEL_EXAMPLE, fixed);
  assert.equal((await ask()).at(-1).demo.title, "Fixed"); assert.match(sent.at(-1)!.messages.at(-1)!.content, /subject expert.*\n- rain is ignored/); assert.equal(reviews.length, 2, "reviewed once per demo");
  verdicts = [["rain is ignored"]]; model(wish("both"), PANEL_EXAMPLE, broken);
  let demo = (await ask()).at(-1).demo; assert.equal(demo.controls, undefined); assert.equal(demo.diagramOnly, true);
  verdicts = [["rain is ignored"]]; model(wish("panel"), PANEL_EXAMPLE, 429);
  assert.ok((await ask()).at(-1).note, "no diagram to fall back to");
  verdicts = [429]; model(wish("both"), PANEL_EXAMPLE);
  demo = (await ask()).at(-1).demo; assert.ok(demo.controls, "no review to be had: the checked demo is shown");
  reviews = []; model(wish("diagram"), DIAGRAM_EXAMPLE); await ask(); assert.equal(reviews.length, 0, "a diagram has nothing to play");
});

test("a busy AI is not called again, and the call limit counts demo calls", async () => {
  model(wish("both"), 429, PANEL_EXAMPLE);
  assert.ok((await ask()).at(-1).note); assert.equal(sent.length, 2);
  sent = []; model(wish("both"), 503, PANEL_EXAMPLE);
  assert.ok((await ask()).at(-1).demo, "an overloaded AI gets the second try"); assert.equal(sent.length, 3);
  sent = []; model(wish("both"), 503, broken, PANEL_EXAMPLE);
  assert.ok((await ask()).at(-1).demo.controls, "an overload does not use up the repair"); assert.equal(sent.length, 4);
  sent = []; model(wish("both"), 503, 503, PANEL_EXAMPLE);
  assert.ok((await ask()).at(-1).demo, "and a third"); assert.equal(sent.length, 4);
  sent = []; model(wish("both"), 503, 503, 503, PANEL_EXAMPLE);
  assert.ok((await ask()).at(-1).note); assert.equal(sent.length, 4);
  sent = []; process.env.AI_PROVIDER_CALL_LIMIT = "1"; resetSpent();
  try { model(wish("both"), PANEL_EXAMPLE); assert.ok((await ask()).at(-1).note); assert.equal(sent.length, 1); } finally { delete process.env.AI_PROVIDER_CALL_LIMIT; }
});

test("the chat shows the building state, then the demo as a part", async () => {
  model(`{"p":"Water comes in."}\n${wish("both")}`, PANEL_EXAMPLE);
  let seen = false;
  const s = new Session({ endpoint: "/lesson", answer: "/answer", speak: () => undefined, fetch: (async (_u: string, init: RequestInit) => handleAnswer(new Request("http://x/answer", { method: "POST", body: init.body }))) as unknown as typeof fetch });
  s.subscribe(() => { seen ||= s.building; });
  await s.ask("How does a tank overflow?");
  assert.ok(seen); assert.equal(s.building, false);
  assert.deepEqual(s.messages.at(-1)?.parts?.map((p) => p.kind), ["p", "demo"]);
});

test("an answer that is only a cut-off line is asked for again", async () => {
  model('{"sim":{"title":"Garage","nodes":[{"t":"Gate"'); await (await handleAnswer(request({ question: "Let me simulate a garage." }))).text();
  assert.equal(sent.length, 2); assert.ok(!sent[1].messages.some((m) => m.content.includes("Garage")), "the broken line is not shown to it as done");
  sent = []; model('{"p":"Whole."}\n{"p":"cut'); await (await handleAnswer(request({ question: "What is DNS?" }))).text(); assert.equal(sent.length, 1, "an answer with content is never padded");
});
