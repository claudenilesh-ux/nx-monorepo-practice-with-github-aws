// The chat answer as rich parts: every part the prompt shows is accepted, junk is dropped, fields are clipped, and a Session
// with an answer URL puts the parts on its reply while the board is still prepared out of sight.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { cleanPart, inline, partsText } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { Session } from "../../../../libs/canvas-core/src";
import { handleAnswer } from "./answer";

// every example line in the prompt is a valid part (the prompt and the parser agree)

test('answer checks', async () => {
  const src = readFileSync(join(__dirname, "answer.ts"), "utf8");
  const examples = [...src.matchAll(/^(\{"(?:h|p|list|table|flow|bars|sim|cards|note|code|quiz)".*\})\s{3}/gm)].map((m) => JSON.parse(m[1].replace(/\\`/g, "`")));
  assert.equal(examples.length, 11, "one example per part type");
  for (const e of examples) assert.ok(cleanPart(e), `prompt example parses: ${JSON.stringify(e).slice(0, 60)}`);

  assert.equal(cleanPart({ board: { title: "x" } }), undefined, "a board line is not a part");
  // 2026-12-08 live Gemini run: "🧑‍💻" (5 UTF-16 units) clipped to 4 left a lone surrogate that Postgres jsonb refuses
  const cards = cleanPart({ cards: [{ t: "Dev", icon: "🧑‍💻" }, { t: "Ops", icon: "👩🏽‍🚀" }] }) as { items: { icon?: string }[] };
  for (const { icon } of cards.items) assert.ok(icon && icon.length <= 4 && !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(icon), `icon clipped whole: ${JSON.stringify(icon)}`);
  assert.equal(cleanPart({ table: { head: ["only"], rows: [["a"]] } }), undefined, "a table needs two columns");
  assert.equal(cleanPart({ quiz: { q: "?", options: ["a", "b"], answer: 5 } }), undefined, "the right answer must be an option");
  const sim = cleanPart({ sim: { nodes: ["A", "B"], runs: [{ label: "Go", path: [0, 1, 9], result: "done" }] } });
  assert.deepEqual(sim && sim.kind === "sim" && sim.runs[0].path, [0, 1], "paths keep real nodes only");
  const table = cleanPart({ table: { head: ["a", "b"], rows: [["1"], ["1", "2", "3"]] } });
  assert.deepEqual(table && table.kind === "table" && table.rows, [["1", ""], ["1", "2"]], "rows fit the header");
  assert.equal((cleanPart({ p: "x".repeat(2000) }) as { text: string }).text.length, 700, "long text is clipped");
  assert.deepEqual(inline("a **b** `c`"), [{ t: "a " }, { t: "b", b: true }, { t: " " }, { t: "c", c: true }]);
  assert.equal(partsText([{ kind: "h", text: "T" }, { kind: "p", text: "**Bold** words" }]), "## T\n\nBold words");

  // rehearsal (a sample answer) and bad questions never call the AI
  const rehearsed = (await (await handleAnswer(new Request("http://x/api/answer", { method: "POST", body: JSON.stringify({ question: "q", rehearse: true }) }))).text()).split("\n").filter(Boolean).map((l) => cleanPart(JSON.parse(l)));
  assert.ok(rehearsed.length > 20 && rehearsed.every(Boolean), "every rehearsal line is a part");
  assert.equal(new Set(rehearsed.map((p) => p!.kind)).size, 10, "the sample uses every kind of part but code");
  assert.equal((await handleAnswer(new Request("http://x/api/answer", { method: "POST", body: JSON.stringify({ question: "" }) }))).status, 400);

  // the session (C1 D-6): a chat question calls /answer only; nothing is drawn or prepared
  const lines = (...o: unknown[]) => o.map((x) => JSON.stringify(x)).join("\n");
  const urls: string[] = [];
  const fake = (async (url: string) => (urls.push(url), new Response(url.endsWith("answer")
    ? lines({ h: "Lesson — Kafka" }, { p: "Kafka moves **messages**." }, { junk: true }, { list: ["one", "two"] })
    : lines({ board: { style: "whiteboard", title: "Kafka" } }, { say: "The producer writes.", add: [{ id: "p", type: "box", at: 0, title: "Producer" }] })))) as unknown as typeof fetch;
  const s = new Session({ endpoint: "/api/lesson", answer: "/api/answer", fetch: fake, speak: () => undefined });
  await s.ask("What is Kafka?");
  const reply = s.messages.find((m) => m.role === "tutor")!;
  assert.deepEqual(reply.parts?.map((p) => p.kind), ["h", "p", "list"], "parts in order, junk dropped");
  assert.deepEqual(urls, ["/api/answer"], "no /lesson call");
  assert.ok(!reply.ready && !reply.lesson && !s.scene().els.length, "nothing is drawn or prepared");
  console.log("answer parts: ok");
});
