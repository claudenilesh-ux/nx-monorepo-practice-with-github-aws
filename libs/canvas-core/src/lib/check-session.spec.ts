// Chat session self-check with a fake AI stream: Create visual story draws a story and sends only its allowed fields
// (C1 S2), a chat question is answered privately and never draws (C1 D-6), and everything survives a reload.
// Run: npm run check
import assert from "node:assert/strict";
import { PICTURE_NOTE, Session, answerSource, blocks, keyLine, readMessages, repairLine, storyBody } from "./session";
import { learn, promptNotes, remember, EMPTY } from "./memory";

test('session checks', async () => {
  const lines = (...objs: unknown[]) => objs.map((o) => JSON.stringify(o)).join("\n");
  const replies: string[] = [], sent: Record<string, unknown>[] = [], urls: string[] = [];
  const fakeFetch = (async (url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body)); urls.push(url);
    const text = replies.shift()!, bytes = new TextEncoder().encode(text);
    // two chunks split mid-line, like a real stream
    return new Response(new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close(); } }));
  }) as unknown as typeof fetch;
  const saved = new Map<string, string>(), store = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
  const spoken: string[] = [], quiet = (t: string) => (spoken.push(t), Promise.resolve()); // "spoken" instantly, so the check does not wait reading time

  const s = new Session({ endpoint: "/api/lesson", answer: "/api/answer", store, fetch: fakeFetch, speak: quiet });
  s.memory = { ...s.memory, prefs: ["Keep lessons short"] }; // private memory: never part of a story request
  replies.push(lines(
    { remember: "Keep lessons short" }, // an old model line: ignored, a story stores no preference
    { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office" } },
    { say: "The producer writes.", add: [{ id: "producer", type: "box", at: 0, title: "Producer" }] },
    { say: "The broker stores.", add: [{ id: "broker", type: "box", at: 1, title: "Broker" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
  ));
  await s.createStory({ brief: "What is Kafka?" });
  assert.equal(s.busy, false);
  assert.deepEqual(urls, ["/api/lesson"]);
  assert.deepEqual(sent[0], { purpose: "story", question: "What is Kafka?" }, "S2: exactly the allowed fields, no history, prefs, notes, design or board");
  assert.deepEqual(s.messages.map((m) => m.role), ["user", "tutor"], "request and reply: the layout plan and review stay out of the chat");
  assert.equal(s.messages[1].title, "Kafka");
  assert.equal(s.messages[1].text, "The producer writes.\n\nThe broker stores."); // one paragraph per step
  s.messages.unshift({ role: "user", text: "keeps the indexes the checks below use" });
  // a reply shows as blocks: paragraphs, and "## " headings where a new page starts; an old one-line reply stays one paragraph
  assert.deepEqual(blocks("One.\n\n## Page two\n\nTwo.\n\n\nThree."), [{ head: false, text: "One." }, { head: true, text: "Page two" }, { head: false, text: "Two." }, { head: false, text: "Three." }]);
  assert.deepEqual(blocks("A. B."), [{ head: false, text: "A. B." }]);
  // an older reply saved as one long paragraph breaks where the lesson moves on
  const long = blocks(`First, a model maps inputs to outputs. ${"It learns from many examples over a long time. ".repeat(3)}Next, we collect the data and clean it. ${"It is sorted and labelled by people who know it well. ".repeat(3)}Finally, we ship it.`);
  assert.ok(long.length >= 2 && long.every((b) => !b.head) && long[1].text.startsWith("Next,"), "a long reply splits at Next");
  // a line the model closed in the wrong order (seen live: "}]}}" for "}}]}") is repaired instead of losing its card
  const bad = '{"say":"Fifth, evaluation.","add":[{"id":"eval","type":"box","at":4,"title":"Evaluation","anim":{"kind":"gauge","value":92}]}}';
  assert.deepEqual(repairLine(bad), { say: "Fifth, evaluation.", add: [{ id: "eval", type: "box", at: 4, title: "Evaluation", anim: { kind: "gauge", value: 92 } }] });
  assert.deepEqual(repairLine('{"say":"a } in words ]","add":[]}}'), { say: "a } in words ]", add: [] }, "brackets inside words are words; an extra closer at the end goes");
  assert.equal(repairLine('{"say":"cut off'), undefined, "a line cut mid-string stays lost");
  assert.deepEqual(s.memory.prefs, ["Keep lessons short"]);
  assert.ok(s.messages[2].ready && !s.messages[2].asks, "a new story is a preview, ready to play; no chat-made changes are offered (C3)");
  assert.equal(spoken.length, 0, "the preview is silent; words are said on Play");
  assert.ok(!s.held(s.messages[2].lesson) && s.scene().pages.length === 1, "asked for explicitly, a story is drawn at once, never held");
  assert.ok(s.scene().els.some((e) => e.type === "text" && e.text === "The broker stores."), "a missing footer is drawn from the last sentence");
  assert.notEqual(s.latestLesson!.steps.at(-1) && (s.latestLesson!.steps.at(-1) as { say: string }).say, "The broker stores.", "the footer step does not repeat the sentence");
  assert.ok(!s.memory.notes.some((n) => n.kind === "no-footer"), "so the review has nothing to say about it");
  assert.ok(s.memory.notes.some((n) => n.kind === "sparse-page" && n.style === "Whiteboard"), "review notes the half-empty page");
  const scene = s.scene();
  assert.equal(scene.pages.length, 1);
  assert.ok(scene.els.some((e) => e.type === "text" && e.text.toLowerCase() === "producer") && scene.els.some((e) => e.type === "arrow"));
  assert.deepEqual(scene.focus, scene.pages[0]);

  // D-6: a chat question is answered privately (/answer) and never draws, stages or changes the canvas
  const drawn = JSON.stringify(s.scene()), lessonCalls = urls.filter((u) => u === "/api/lesson").length;
  replies.push(lines({ h: "Adding a consumer" }, { p: "A consumer reads from the broker." }));
  await s.ask("Add a consumer");
  assert.equal(urls.at(-1), "/api/answer");
  assert.equal(urls.filter((u) => u === "/api/lesson").length, lessonCalls, "no /lesson call from the chat");
  assert.equal(JSON.stringify(s.scene()), drawn, "the canvas is unchanged");
  assert.deepEqual(sent.at(-1)!.prefs, ["Keep lessons short"], "the private answer may use private preferences");
  assert.ok(!("board" in sent.at(-1)!), "but never the board");
  assert.deepEqual(s.messages.at(-1)!.parts?.map((p) => p.kind), ["h", "p"]);
  assert.equal(answerSource(s.messages.at(-1)!), "## Adding a consumer\n\nA consumer reads from the broker.", "the source a story would take is the answer as plain text");
  // Q2: a picture in the chat is not sent anywhere; it is pointed to Create visual story
  const calls = urls.length;
  await s.ask("What is this?", "data:image/png;base64,AAAA");
  assert.equal(urls.length, calls, "no request for a chat picture");
  assert.equal(s.messages.at(-1)!.text, PICTURE_NOTE);
  s.messages.splice(-4); // keep the message order the checks below expect
  // the story body builder: style and picture only when chosen, the source clipped to what the dialog previews
  assert.deepEqual(storyBody({ brief: " Bees ", style: "creative", source: "x".repeat(5000), shape: "portrait" }), { purpose: "story", question: "Bees", source: "x".repeat(4000), creative: true });
  assert.deepEqual(storyBody({ brief: "Bees", style: "mindmap", image: "data:image/png;base64,AAAA" }, true), { purpose: "story", question: "Bees", image: "data:image/png;base64,AAAA", style: "mindmap", rehearse: true });
  assert.deepEqual(storyBody({ brief: "Bees", style: "not-a-style" }), { purpose: "story", question: "Bees" });

  // a new topic goes below, and below the learner's own drawing too (it never lands on top of their shapes);
  // errors and empty answers are reported, not drawn
  const doodleY = s.scene().pages[0].y + s.scene().pages[0].h + 900;
  const { text: _t, ...shape } = s.scene().els[0];
  s.edit([...s.scene().els, { ...shape, id: "doodle", type: "rect", x: 0, y: doodleY, w: 300, h: 200 }]);
  replies.push(lines({ board: { style: "mindmap", title: "Trees" } }, { say: "A root.", add: [{ id: "root", type: "box", at: 0, title: "Root" }] }));
  await s.createStory({ brief: "What is a tree?" });
  assert.equal(s.scene().pages.length, 2);
  assert.ok(s.scene().pages[1].y > s.scene().pages[0].y, "new lesson goes below");
  assert.ok(s.scene().pages[1].y >= doodleY + 200, "and below the learner's own shapes");
  replies.push(lines({ error: "Too many questions right now. Try again shortly." }));
  await s.createStory({ brief: "Again" });
  assert.equal(s.messages.at(-1)!.text, "Too many questions right now. Try again shortly.");
  assert.equal(s.messages.at(-1)!.error, true);

  // a picture model that skips the header line still gets a board, titled by the question
  replies.push(lines({ say: "I see three boxes.", add: [{ id: "sensor", type: "box", at: 0, title: "Sensor" }] }));
  await s.createStory({ brief: "My IoT notes", image: "data:image/png;base64,AAAA" });
  assert.equal(s.scene().pages.length, 3);
  assert.equal(s.messages.findLast((m) => m.role === "tutor")!.title, "My IoT notes");
  assert.equal(sent.at(-1)!.image, "data:image/png;base64,AAAA");

  // a source: sent as previewed; a story that rewords it is noted for next time
  replies.push(lines({ board: { style: "roadmap", title: "Bread" } }, { say: "Mix.", add: [{ id: "mix", type: "box", at: 0, title: "Combine flour", sub: "Stir it" }] }));
  await s.createStory({ brief: "", source: "Mix flour and water. Knead the dough. Bake it." });
  assert.equal(sent.at(-1)!.source, "Mix flour and water. Knead the dough. Bake it.");
  assert.ok(s.memory.notes.some((n) => n.kind === "off-source"), "reworded material is noted");
  replies.push(lines({ board: { style: "roadmap", title: "Bread" } }, { say: "Knead.", add: [{ id: "knead", type: "box", at: 0, title: "Knead", sub: "the dough" }, { type: "footer", text: "Mix, knead, bake." }] }));
  const notes = s.memory.notes.find((n) => n.kind === "off-source")!.seen;
  await s.createStory({ brief: "", source: "Mix flour and water. Knead the dough. Bake it." });
  assert.equal(s.memory.notes.find((n) => n.kind === "off-source")!.seen, notes, "a lesson in the material's words is not");

  // the learner's edits sit on top of the AI drawing: change, add, delete, reorder; they survive a reload
  const before = s.scene().els, card = before.find((e) => e.text?.toLowerCase() === "producer")!; // a design may write titles in capitals
  s.edit([{ ...card, x: card.x + 50, font: "sans" }, ...before.filter((e) => e !== card && e.text?.toLowerCase() !== "consumer"), { ...card, id: "mine", text: "Mine" }]);
  assert.equal(s.scene().els[0].id, card.id, "edited order kept");
  assert.equal(s.scene().els[0].x, card.x + 50);
  assert.ok(!s.scene().els.some((e) => e.text?.toLowerCase() === "consumer"), "deleted shape stays gone");
  assert.equal(s.scene().els.at(-1)!.text, "Mine");
  await new Promise((r) => setTimeout(r, 450)); // edits are saved once a drag settles

  // reload: the canvas rebuilds from saved lines with the same ids; memory comes back
  const again = new Session({ endpoint: "/api/lesson", store, fetch: fakeFetch, speak: quiet });
  await again.load();
  assert.deepEqual(again.scene().els, s.scene().els, "AI drawing and edits come back the same");
  assert.deepEqual(again.memory.prefs, ["Keep lessons short"]);
  // replay: plays the saved steps again (camera on each card), then the board, edits and save are as before
  const shown = again.scene().els, saves = saved.get("tutor"), focusSeen: unknown[] = [];
  const unsubscribe = again.subscribe(() => focusSeen.push(again.scene().focus));
  assert.ok(again.canReplay);
  await again.replay();
  unsubscribe();
  assert.ok(!again.busy && again.canReplay, "replay ends");
  assert.deepEqual(again.scene().els, shown, "board and edits come back after a replay");
  assert.equal(saved.get("tutor"), saves, "a replay saves nothing");
  assert.ok(focusSeen.length > 2, "the camera moved during the replay");
  const pages = again.scene().pages;
  const lastKey = again.scene().pages.at(-1)!.key, firstOfLast = pages.find((q) => q.key === lastKey)!;
  assert.deepEqual(again.scene().focus, firstOfLast, "a told lesson is handed over on its first page, whole and large (not all pages, too small)");
  for (const f of focusSeen as ({ x: number; y: number; w: number; h: number } | undefined)[]) if (f) { // never more than 30% closer than the whole page it is on, never off it
    const page = pages.find((q) => f.y >= q.y - 1e-6 && f.y < q.y + q.h) ?? pages[0];
    assert.ok(f.w >= Math.min(page.w, page.w / 1.3) - 1e-6 && f.h >= Math.min(page.h, page.h / 1.3) - 1e-6, `camera zooms in too far: ${JSON.stringify(f)}`);
  }
  again.forget();
  assert.deepEqual(again.memory, EMPTY);

  // memory: restated preferences move to the end, notes rank by how often they come back
  let m = remember(remember(remember(EMPTY, "a"), "b"), "A");
  assert.deepEqual(m.prefs, ["b", "A"]);
  m = learn(learn(m, [{ kind: "no-footer", where: "", detail: "" }], "X"), [{ kind: "sparse-page", where: "", detail: "" }, { kind: "no-footer", where: "", detail: "" }], "X");
  assert.equal(m.notes[0].kind, "no-footer");
  assert.equal(promptNotes(m).length, 2);
  console.log("session checks passed");

  // the app's own key-idea line stays short (<= 80) and is never cut with "…"
  assert.equal(keyLine("RAG lets a model look things up first."), "RAG lets a model look things up first.", "a short sentence stays whole");
  const rag = keyLine("RAG gives a model fresh facts by retrieving the right documents first, so its answers stay grounded and current even when the world changes.");
  assert.equal(rag, "RAG gives a model fresh facts by retrieving the right documents first");
  assert.ok(keyLine("Retrieval augmented generation combines search over your private documents with a large language model that writes answers in plain words for everyone").length <= 80);
  assert.ok(!/\b(the|and|of|to)$/.test(keyLine("Retrieval augmented generation combines search over your private documents with a large language model that writes answers in plain words for everyone")), "no dangling joiner");
  console.log("key line: ok");


  // bare item lines (no say/add): a footer on its own line counts as the footer; a box on its own as the last line still
  // gets the auto-footer from the last sentence the tutor said (seen: a Whiteboard lesson ended with no footer)
  {
    const four = [0, 1, 2, 3].map((i) => ({ say: `Step ${i} explains part ${i}.`, add: [{ id: `b${i}`, type: "box", at: i, title: `Part ${i}` }] }));
    const run = async (...tail: unknown[]) => {
      const body = lines({ board: { style: "whiteboard", title: "W" } }, ...four, ...tail), x = new Session({ endpoint: "/x", fetch: (async () => new Response(body)) as unknown as typeof fetch, speak: quiet });
      await x.createStory({ brief: "q" });
      return { texts: x.scene().els.filter((e) => e.type === "text").map((e) => e.text), review: x.messages.at(-1)!.text };
    };
    const a = await run({ type: "footer", text: "Parts work together." });
    assert.ok(a.texts.includes("Parts work together.") && !/footer/.test(a.review), "a bare footer line is the footer, and the review knows it");
    const b = await run({ id: "b4", type: "box", at: 4, title: "Part 4" });
    assert.ok(b.texts.some((t) => t?.toLowerCase() === "part 4") && b.texts.includes("Step 3 explains part 3."), "a bare last item still ends on the key idea");
    console.log("bare lines: ok");
  }
  // a lesson held by an older version: "Draw it on the board" on a Creative video (one scene per page) plays it scene by
  // scene, aloud; shown on page 1 alone it sat on its first scene (seen on the phone)
  {
    const scene = (i: number) => ({ say: `Scene ${i} says it.`, add: [{ id: `s${i}`, type: "scene", at: 0, kicker: "Step", head: `Scene ${i}`, green: "Scene", bg: "mint", widget: { kind: "words", words: ["one", "two"] } }] });
    const body = lines({ board: { style: "creative", title: "Video" } }, scene(1), scene(2), scene(3)), said: string[] = [];
    const x = new Session({ endpoint: "/x", fetch: (async () => new Response(body)) as unknown as typeof fetch, speak: (t) => (said.push(t), Promise.resolve()) });
    await x.createStory({ brief: "q", style: "creative" });
    assert.ok(!x.held(x.messages.at(-1)!.lesson) && said.length === 0, "a video story is drawn silently, never held");
    x.replay([]);
    assert.ok(x.busy, "Play story plays it");
    while (x.busy) await new Promise((r) => setTimeout(r, 50));
    assert.ok(["Scene 1 says it.", "Scene 2 says it.", "Scene 3 says it."].every((t) => said.includes(t)), `every scene is told: ${said.join(" | ")}`);
    console.log("draw plays a video: ok");
  }

  // picking lessons: Play and export use the picked lessons (board order), else the latest; Pause holds the step and its speech
  {
    const one = lines({ board: { style: "whiteboard", title: "First" } }, { say: "One A.", add: [{ id: "a", type: "box", at: 0, title: "A" }] }, { say: "One B.", add: [{ id: "b", type: "box", at: 1, title: "B" }] });
    const two = lines({ board: { style: "whiteboard", title: "Second" } }, { say: "Two A.", add: [{ id: "a", type: "box", at: 0, title: "A" }] });
    const queue = [one, two], said: string[] = [], speech: boolean[] = [], made: string[] = [];
    const x = new Session({
      endpoint: "/x", fetch: (async () => new Response(queue.shift()!)) as unknown as typeof fetch,
      speak: (t) => (said.push(t), Promise.resolve()), pauseSpeech: (on) => void speech.push(on),
      exporter: async (lesson) => (made.push(lesson.title), { text: "Done." }),
    });
    await x.createStory({ brief: "q1" }); await x.createStory({ brief: "q2" });
    assert.deepEqual(x.lessons.map((l) => l.title), ["First", "Second"]);
    said.length = 0;
    await x.replay();
    assert.ok(said.length && said.every((t) => t.startsWith("Two") || !t.startsWith("One")), `nothing picked: the latest plays (${said})`);
    x.pick([x.lessons[0].key]);
    said.length = 0;
    await x.replay();
    assert.ok(said.includes("One A.") && !said.includes("Two A."), `the picked lesson plays (${said})`);
    x.pick(x.lessons.map((l) => l.key));
    said.length = 0;
    await x.replay();
    assert.ok(said.indexOf("One B.") < said.indexOf("Two A.") && said.indexOf("One A.") >= 0, `both play, in board order (${said})`);

    // pause: no new step while paused, speech paused and resumed, then the lesson finishes
    x.pick([x.lessons[0].key]);
    said.length = 0;
    x.pause(true);
    assert.equal(x.paused, false, "nothing to pause while no lesson plays");
    const playing = x.replay();
    x.pause(true);
    const heard = said.length;
    await new Promise((r) => setTimeout(r, 350));
    assert.equal(said.length, heard, "no new step while paused");
    assert.ok(x.busy && x.paused);
    x.pause(false);
    await playing;
    assert.ok(said.includes("One B.") && !x.busy && !x.paused, "it goes on after resume and ends");
    assert.deepEqual(speech, [true, false], "speech is paused and resumed");

    // export: one file per picked lesson
    x.pick(x.lessons.map((l) => l.key));
    await x.ask("export it as PDF");
    assert.deepEqual(made, ["First", "Second"], "each picked lesson is exported");
    // delete a lesson: its page and shapes go, the other lesson stays
    const second = x.lessons[1].key;
    x.removeLessons([x.lessons[0].key]);
    assert.deepEqual(x.lessons.map((l) => l.key), [second]);
    assert.ok(x.scene().pages.every((p) => p.key === second) && x.scene().els.every((e) => e.id.startsWith(`${second}p`)), "only the second lesson is left");
    console.log("pick + pause: ok");
  }
});

test('a saved answer made of parts stays an answer after reload; only an empty one was interrupted', () => {
  const [answer, cut] = readMessages([
    { role: "tutor", text: "", parts: [{ type: "text", text: "A CDN keeps copies near users." }] },
    { role: "tutor", text: "" },
  ]);
  assert.equal(answer.error, undefined, "a parts answer is not an error (it was drawn in red)");
  assert.equal(answer.text, "");
  assert.equal(cut.error, true);
  assert.equal(cut.text, "Interrupted. Please ask again.");
});
