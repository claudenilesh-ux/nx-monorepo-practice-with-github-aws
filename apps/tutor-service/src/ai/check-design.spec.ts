// Design reference self-check: AI design answers are cleaned (bad colours, unreadable pairs and unknown styles dropped),
// the route rejects bad frames and reads a fenced answer, a board draws in a theme, and a session stores the design,
// sends it with the next question, draws the new lesson in it, keeps that look after a reload, and forgets it.
// Run: npm run check
import assert from "node:assert/strict";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { startBoard } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { cleanDesign, contrast, themeOf } from "../../../../libs/canvas-core/src";
import { handleReference } from "./reference";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { Session } from "../../../../libs/canvas-core/src";

// cleaning

test('design checks', async () => {
  assert.equal(cleanDesign({ style: "concepts" }), undefined, "a design needs a summary");
  assert.deepEqual(cleanDesign({ summary: " Cards ", style: "nope", look: "neon", paper: "#fff", ink: "red", accent: "#FC575B" }), { summary: "Cards", accent: "#fc575b" });
  assert.deepEqual(cleanDesign({ summary: "dark", paper: "#101019", ink: "#ffffff" }), { summary: "dark" }, "dark pages are not used: lesson pages stay light");
  assert.equal(cleanDesign({ summary: "pale", ink: "#cccccc" })!.ink, undefined, "unreadable ink is dropped");
  const teal = cleanDesign({ summary: "pastel", paper: "#f6f4ef", accent: "#9ecfcb" })!.accent!;
  assert.ok(teal !== "#9ecfcb" && contrast(teal, "#f6f4ef") >= 3, "a pastel accent is darkened until it reads, not dropped");
  assert.ok(contrast("#000000", "#ffffff") > 20);
  const d = cleanDesign({ summary: "Numbered cards in rows", style: "concepts", look: "sketch", paper: "#fdf6e3", ink: "#1b1b1b", accent: "#d94841" })!;
  assert.deepEqual(themeOf(d), { look: "sketch", accent: "#d94841", ink: "#1b1b1b", paper: "#fdf6e3" });
  assert.equal(themeOf({ summary: "only words" }), undefined);

  // a themed board: paper, look and accent reach the drawing
  const header = { board: { style: "whiteboard", title: "Caching", subtitle: "A pantry" } };
  const plain = startBoard(header), themed = startBoard(header, [], [], undefined, 12, themeOf(d));
  assert.equal(plain.shots[0].paper, "#fbf9f4", "the Whiteboard has its own warm paper; a design the learner shows still wins");
  assert.equal(themed.shots[0].paper, "#fdf6e3");
  assert.equal(themed.shots[0].look, "sketch");
  assert.ok(JSON.stringify(themed.shots[0].icons).includes("#d94841"), "accent colours the underline");
  assert.ok(!JSON.stringify(plain.shots[0].icons).includes("#d94841"));

  // built-in looks: Versus draws cream and teal with no design shown; a shown design still wins
  const deep = startBoard({ board: { style: "versus", title: "Attention", subtitle: "Focus", labels: ["Before", "After"] } });
  assert.equal(deep.shots[0].paper, "#f7f4ee");
  assert.equal(deep.shots[0].look, "build");
  assert.ok(JSON.stringify(deep.shots[0].icons).includes("#4f8f8a"), "built-in teal accent");
  const deepThemed = startBoard({ board: { style: "versus", title: "Attention", subtitle: "Focus" } }, [], [], undefined, 12, themeOf(d));
  assert.equal(deepThemed.shots[0].paper, "#fdf6e3");
  assert.ok(!JSON.stringify(deepThemed.shots[0].icons).includes("#4f8f8a"), "the learner's design replaces the built-in accent");
  // a long sub on a small card shrinks to fit instead of being cut
  deep.add({ say: "Each word makes three vectors.", add: [{ id: "qkv", type: "box", at: 0, title: "Q K V", sub: "turn words into query, key and value vectors" }] });
  assert.ok(!JSON.stringify(deep.shots[0].icons).includes("…"), "no text cut on a small card");

  // the route
  const fake = (content: string) => (async () => Response.json({ choices: [{ message: { content } }] })) as unknown as typeof fetch;
  process.env.LLM_API_KEY = "test";
  const pic = "data:image/jpeg;base64,AAAA";
  const post = (body: unknown) => handleReference(new Request("http://x/api/reference", { method: "POST", body: JSON.stringify(body) }));
  globalThis.fetch = fake("```json\n" + JSON.stringify({ style: "concepts", look: "build", paper: "#ffffff", ink: "#111111", accent: "#2f9e44", summary: "Three rows of numbered cards" }) + "\n```");
  assert.equal((await post({ frames: [] })).status, 400);
  assert.equal((await post({ frames: ["http://evil/x.png"] })).status, 400, "only image data URLs");
  assert.equal((await post({ frames: [pic, pic, pic, pic] })).status, 400, "at most 3 frames");
  const ok = await post({ frames: [pic, pic], note: "I like the colours" });
  assert.equal(ok.status, 200);
  assert.deepEqual({ ...(await ok.json()).design }, { style: "concepts", look: "build", paper: "#ffffff", ink: "#111111", accent: "#2f9e44", summary: "Three rows of numbered cards" });
  globalThis.fetch = fake("I cannot see a design here.");
  assert.equal((await post({ frames: [pic] })).status, 502);

  // the session
  const sent: { url: string; body: Record<string, unknown> }[] = [], replies: string[] = [];
  const sessionFetch = (async (url: string, init: { body: string }) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return new Response(replies.shift()!);
  }) as unknown as typeof fetch;
  const saved = new Map<string, string>(), store = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
  const s = new Session({ endpoint: "/api/lesson", store, fetch: sessionFetch, speak: () => Promise.resolve() });
  replies.push(JSON.stringify({ design: { style: "versus", look: "sketch", paper: "#fdf6e3", ink: "#1b1b1b", accent: "#d94841", summary: "Two columns compared" } }));
  await s.reference([pic, pic], "like this");
  assert.equal(sent[0].url, "/api/reference", "posts next to the lesson endpoint");
  assert.deepEqual(sent[0].body, { frames: [pic, pic], note: "like this" });
  assert.equal(s.memory.design?.summary, "Two columns compared");
  assert.match(s.messages.at(-1)!.text, /^Design noted \(Versus layout\)/);

  replies.push([{ board: { style: "versus", title: "SQL vs NoSQL", subtitle: "Shelves vs bins" } }, { say: "Tables.", add: [{ id: "sql", type: "box", at: 0, title: "SQL" }] }].map((o) => JSON.stringify(o)).join("\n"));
  await s.ask("SQL or NoSQL?"); s.draw(); // the learner asks for the drawing
  assert.equal((sent[1].body.design as { summary: string }).summary, "Two columns compared", "the design rides with the question");
  assert.equal(s.scene().pages[0].paper, "#fdf6e3", "the new lesson is drawn in the design");

  const again = new Session({ endpoint: "/api/lesson", store, fetch: sessionFetch });
  await again.load();
  assert.equal(again.memory.design?.accent, "#d94841", "the design survives a reload");
  assert.equal(again.scene().pages[0].paper, "#fdf6e3", "the lesson keeps its look after a reload");
  again.forget();
  assert.equal(again.memory.design, undefined);
  assert.equal(again.scene().pages[0].paper, "#fdf6e3", "forgetting a design does not repaint drawn lessons");

  const failing = new Session({ endpoint: "/api/lesson", fetch: (async () => new Response(JSON.stringify({ error: "I could not read that design." }), { status: 502 })) as unknown as typeof fetch });
  await failing.reference([pic]);
  assert.ok(failing.messages.at(-1)!.error && failing.memory.design === undefined && !failing.busy);
  assert.equal(failing.messages.at(-1)!.text, "I could not read that design.");
  console.log("design checks passed");
});
