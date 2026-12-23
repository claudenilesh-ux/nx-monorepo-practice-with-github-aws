// The board designer: every story gets a faultless design of its own, the same input gives the same design, and it learns.
import assert from "node:assert/strict";
import { startBoard } from "./board";
import { CanvasSession } from "./canvas-session";
import { alike, cleanMade, cleanTaste, designFor, designStory, drawWith, feedback, type Made } from "./designer";
import { compileLesson, unedited, type LessonSource } from "./compile";
import { parseCanvasDocument, pathOk, type AnyCanvasDocument } from "./document";
import { fromShot } from "./elements";
import { EMPTY, learnedLines } from "./memory";
import { SAMPLES } from "./samples";

const box = (id: string, at: number, title: string, sub: string) => ({ id, type: "box", at, title, sub, icon: "server" });
const story = (title: string, n: number) => ({
  header: { board: { style: "whiteboard", title, subtitle: "How the parts work together" } },
  steps: Array.from({ length: n }, (_, i) => ({ say: `Part ${i + 1}.`, add: [box(`c${i}`, i, `Part number ${i + 1}`, "Does one clear job"), ...(i ? [{ type: "link", from: `c${i - 1}`, to: `c${i}` }] : [])] })),
});

test("designs are faultless, repeatable and different from the ones before", () => {
  const recent: Made[] = [];
  for (const [title, n] of [["Rivers", 3], ["Engines", 5], ["Markets", 6]] as const) {
    const s = { ...story(title, n), shape: "landscape" as const, recent: [...recent], drafts: 24, rounds: 2 }, r = designStory(s);
    assert.deepEqual(r.best.look.findings, [], title);
    assert.deepEqual(designStory(s).best.made, r.best.made, "same story, seed and history: same design");
    assert.ok(r.best.look.score >= r.first.look.score, "improving never makes it worse");
    assert.ok(recent.every((m) => alike(m, r.best.made) < 0.7), `${title} looks like an earlier board`);
    assert.equal(JSON.stringify(drawWith(s, r.best.made).shots), JSON.stringify(drawWith(s, JSON.parse(JSON.stringify(r.best.made))).shots), "a saved design draws the same");
    recent.push(r.best.made);
  }
});

test("a rejected choice becomes rarer and a kept one likelier", () => {
  const made = designStory({ ...story("Rivers", 3), drafts: 4, rounds: 0 }).best.made, key = `corner:${made.corner}`;
  assert.ok(feedback({}, made, -1)[key] < 0 && feedback({}, made, 1)[key] > 0);
});

const lines = (header: object, steps: object[]) => [header, ...steps].map((l) => JSON.stringify(l)).join("\n");
const sessionWith = (body: string) => new CanvasSession({ endpoint: "/api/lesson", fetch: (async (url: string) => new Response(String(url).endsWith("/lesson") ? body : "{}")) as unknown as typeof fetch });

test("a Best fit story is designed and saved with its design; a named style is not", async () => {
  const s = story("Rivers", 4), body = lines(s.header, s.steps);
  const fit = sessionWith(body); await fit.createStory({ brief: "Rivers" });
  const lesson = fit.doc.lessons[0], made = cleanMade((lesson.header as { board: { made?: unknown } }).board.made);
  assert.ok(made, "the design is in the story's header");
  const saved = parseCanvasDocument(JSON.parse(JSON.stringify(fit.doc)));
  assert.ok(saved.ok, "a designed story is a valid document");
  const card = fit.doc.elements.find((e) => e.text?.toLowerCase().includes("number 1") || e.text?.toLowerCase() === "part"), mates = fit.doc.elements.filter((e) => e.of?.[1] === "c0" && e.type !== "arrow");
  assert.ok(card?.group && mates.every((e) => e.group === card.group), "a card moves as one: words, picture, outline and shadow");
  assert.deepEqual(fit.doc.frames[0].paper, saved.ok && saved.document.frames[0].paper);
  assert.equal(fit.doc.elements.filter((e) => e.type === "arrow").length, 3, "every link is drawn");
  assert.ok(["Part number 1", "Part number 4"].every((t) => t.split(" ").every((w) => JSON.stringify(fit.doc.elements).toLowerCase().includes(w.toLowerCase()))));
  await fit.createStory({ brief: "Rivers" });
  const again = cleanMade((fit.doc.lessons[1].header as { board: { made?: unknown } }).board.made);
  assert.ok(again && alike(made, again) < 0.7, "the same story again looks different");
  const named = sessionWith(body); await named.createStory({ brief: "Rivers", style: "whiteboard" });
  assert.equal((named.doc.lessons[0].header as { board: { made?: unknown } }).board.made, undefined);
}, 60_000);

test("group names and a style's own arrows are kept; scenes keep their style", async () => {
  for (const id of ["versus", "pipeline", "mindmap", "concepts"] as const) {
    const { steps, ...board } = SAMPLES[id], b = { header: { board }, steps, seed: 3 }, made = await designFor(b, 20_000);
    if (!made) { assert.equal(id, "pipeline", `${id} got no design`); continue; } // ten cards on a square page: its own style draws it when no design is faultless
    const page = drawWith(b, made), shot = page.shots[0], drawn = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].flatMap((i) => i.parts), words = drawn.map((p) => p.text?.toLowerCase()).filter(Boolean);
    for (const l of board.labels ?? []) assert.ok(words.includes(l.toLowerCase()), `${id}: "${l}" is on the board`);
    if (id !== "concepts") assert.ok(drawn.some((p) => p.flow), `${id} keeps its arrows`);
  }
  for (const id of ["creative", "codereel", "spotlight"] as const) { const { steps, ...board } = SAMPLES[id]; assert.equal(await designFor({ header: { board }, steps }), undefined, id); }
}, 120_000);

test("a broken design in a saved story is ignored, never drawn", () => {
  const s = story("Rivers", 3), made = designStory({ ...s, drafts: 2, rounds: 0 }).best.made, plain = JSON.stringify(startBoard(s.header).shots);
  assert.ok(cleanMade(made));
  for (const bad of [null, 7, {}, { ...made, hue: "x" }, { ...made, gap: 1e9 }, { ...made, title: "comic" }, { ...made, lay: 0.5 }, { ...made, lay: { path: [0, 0, 1], wave: 0, beats: 1, rise: 0 } }, { ...made, lay: { flow: "row", of: [0, 1], share: [1], drift: 0 } }]) {
    assert.equal(cleanMade(bad), undefined, JSON.stringify(bad));
    assert.equal(JSON.stringify(startBoard({ board: { ...s.header.board, made: bad } }).shots), plain, "drawn as if it had none");
  }
});

test("every background fits a saved document, on every page shape", () => {
  const s = story("Rivers", 5), base = designStory({ ...s, drafts: 2, rounds: 0 }).best.made;
  for (const shape of ["square", "portrait", "landscape"] as const) for (const ground of ["dots", "grid", "lines", "waves", "blobs"] as const) for (const corner of ["round", "square", "cut", "blob", "ticket"] as const) {
    const page = drawWith({ ...s, shape }, { ...base, ground, corner }).shots[0];
    for (const e of fromShot(page, "p-")) if (e.d) assert.ok(pathOk(e.d), `${shape} ${ground} ${corner}`);
  }
});

test("New design redraws the same story as one undo step, keeps the learner's own shapes and learns; Keep remembers", async () => {
  const s = story("Rivers", 4), x = sessionWith(lines(s.header, s.steps)); await x.createStory({ brief: "Rivers" });
  const key = x.doc.lessons[0].key, first = x.designed(key), mine = { ...x.scene().els[0], id: "mine", of: undefined, group: undefined, y: -900 };
  assert.ok(first);
  x.checkpoint(); x.edit([...x.scene().els, mine as never]);
  const before = x.doc, words = (els: { text?: string }[]) => els.flatMap((e) => e.text?.toLowerCase().split(/\s+/) ?? []);
  assert.ok(await x.redesign(key), JSON.stringify(x.messages.at(-1)));
  const second = x.designed(key);
  assert.ok(second && alike(first, second) < 0.7 && !x.designing, "another look");
  assert.ok(x.doc.elements.some((e) => e.id === "mine"), "their own shape stays");
  assert.deepEqual(x.doc.lessons[0].items, before.lessons[0].items, "the same story");
  for (const w of ["rivers", "number", "clear", "1", "4"]) assert.ok(words(x.doc.elements).includes(w), w);
  assert.ok((x.memory.taste?.[`corner:${first.corner}`] ?? 0) !== 0, "it learned from the no");
  assert.ok(!x.kept(key)); x.keepDesign(key); assert.ok(x.kept(key));
  const taste = x.memory.taste; x.keepDesign(key); assert.equal(x.memory.taste, taste, "one Keep counts once");
  assert.ok(x.undo()); assert.equal(JSON.stringify(x.doc.elements), JSON.stringify(before.elements), "Undo brings the first design back");
  const named = sessionWith(lines(s.header, s.steps)); await named.createStory({ brief: "Rivers", style: "whiteboard" });
  assert.equal(named.designed(), undefined); assert.equal(await named.redesign(), false, "a named style is not redesigned");
}, 60_000);

test("a stored taste keeps only what the designer knows", () => {
  assert.deepEqual(cleanTaste({ "dark:true": 1.5, "corner:cut": 9, "<b>": 1, "title:hand": "x" }), { "dark:true": 1.5 });
  assert.equal(cleanTaste([1]), undefined); assert.equal(cleanTaste(null), undefined);
});

test("a card's own picture is never left out, however often the design changes", async () => {
  const s = story("Rivers", 5), pic = [{ d: "M0 0 H60 V50 H0 Z", fill: "#e4572e" }, { d: "M10 10 H40 V30 H10 Z", fill: "#ffb133" }];
  for (const st of s.steps) Object.assign(st.add[0], { pic });
  const x = sessionWith(lines(s.header, s.steps)); await x.createStory({ brief: "Rivers", shape: "square" });
  assert.equal(x.doc.lessons[0].pictures.length, 5);
  for (let i = 0; i < 4; i++) { await x.redesign(); assert.equal(x.doc.lessons[0].pictures.length, 5, `design ${i + 1}`); }
}, 60_000);

test("a design chosen before the pictures are drawn has room for every one of them", async () => {
  const s = story("How bread is made", 8), pic = [{ d: "M0 0 H100 V100 H0 Z", fill: "#b5651d" }, { d: "M20 20 H80 V80 H20 Z", fill: "#e8b06a" }];
  const cards = (extra: object) => s.steps.map((st) => ({ ...st, add: st.add.map((i) => (i.type === "box" ? { ...i, icon: undefined, ...extra } : i)) }));
  let designed = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const made = await designFor({ header: s.header, steps: cards({ idea: "a loaf" }), seed }, 20_000);
    if (!made) continue; // no design with the room: the style's own page is used, which shows them all
    designed++;
    const shot = drawWith({ header: s.header, steps: cards({ idea: "a loaf", pic }) }, made).shots[0];
    assert.equal([...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].filter((i) => i.pic).length, 8, `seed ${seed} leaves a picture out`);
  }
  assert.ok(designed >= 6, `only ${designed} of 12 have a design`);
}, 60_000);

test("a process is told in the order it happens, also when a skipped step was written last", async () => {
  const names = ["Wheat field", "The mill", "Kneading", "Resting", "Baking", "Toasting"], step = (i: number) => ({ say: `${names[i]}.`, add: [{ id: `c${i}`, type: "box", at: i, title: names[i], sub: "Does one clear job" }] });
  const head = (style: string) => ({ board: { style, title: "How bread is made", labels: ["Growing", "Baking"] } }), end = { say: "Done.", add: [{ type: "footer", text: "Bread takes time." }] };
  const x = sessionWith(lines(head("pipeline"), [...[0, 1, 2, 4, 5, 3].map(step), end])); await x.createStory({ brief: "Bread" });
  const l = x.doc.lessons[0];
  assert.deepEqual((l.steps as { say: string }[]).map((s) => s.say), [...names.map((n) => `${n}.`), "Done."]);
  assert.ok(cleanMade((l.header as { board: { made?: unknown } }).board.made), "it still gets a design of its own");
  assert.ok(x.messages.at(-1)!.text.indexOf("Resting") < x.messages.at(-1)!.text.indexOf("Baking"), "the words follow the same order");
  const y = sessionWith(lines({ board: { style: "whiteboard", title: "Parts" } }, [1, 0, 2].map(step))); await y.createStory({ brief: "Parts" });
  assert.deepEqual((y.doc.lessons[0].steps as { say: string }[]).slice(0, 3).map((s) => s.say), [1, 0, 2].map((i) => `${names[i]}.`), "other styles keep the written order");
}, 60_000);

test("a title in a band stays inside it", () => {
  for (const shape of ["square", "portrait", "landscape"] as const) for (const title of ["hand", "sans", "code", "serif", "rounded", "marker", "display", "italic"] as const) {
    const s = story("How bread is made", 3), b = { ...s, shape }, made: Made = { ...designStory({ ...b, drafts: 1, rounds: 0 }).best.made, head: "band", title }, shot = drawWith(b, made).shots[0], K = (shot.w ?? 900) > 1200 ? 1.28 : 1;
    const rows = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].flatMap((i) => i.parts.flatMap((p) => (p.text !== undefined && i.y < 16 + 112 * K + 20 ? [{ y: i.y, size: (p.size ?? 28) * i.s }] : [])));
    assert.equal(rows.length, 2, `${shape} ${title}`);
    assert.ok(rows.every((r) => r.y - r.size * 0.75 >= 16 + 9 * K && r.y + r.size * 0.2 <= 16 + 103 * K), `${shape} ${title}: ${JSON.stringify(rows)}`);
  }
});

test("a saved story reads back exactly, with an arrow the design had no room for and a picture part that has no fill", () => {
  const s = story("Rivers", 6), pic = [{ d: "M0 0 H60 V50 H0 Z", fill: "#e4572e" }, { d: "M5 40 L55 10", fill: "none", color: "#dcefcf" }];
  Object.assign(s.steps[0].add[0], { pic });
  for (const [i, to] of [[3, "c0"], [4, "c0"], [5, "c0"], [5, "c2"]] as const) s.steps[i].add.push({ type: "link", from: `c${i}`, to });
  let hidden = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const made = designStory({ ...s, seed, drafts: 1, rounds: 0 }).best.made, c = compileLesson({ key: "k", header: { board: { ...s.header.board, made } }, steps: s.steps } as LessonSource, { x: 0, y: 0 });
    assert.ok(c.ok);
    const shown = new Set(c.lesson.steps.flatMap((x) => x.items));
    if (c.lesson.items.some((i) => i.type === "link" && !shown.has(`link:${i.from}>${i.to}`))) hidden++;
    assert.ok(unedited({ format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] } as unknown as AnyCanvasDocument, "k"), `design ${seed}`);
  }
  assert.ok(hidden, "some design left an arrow out");
});

test("Settings lists what the designer learned, and Forget all clears it", async () => {
  assert.deepEqual(learnedLines(EMPTY), []);
  const s = story("Rivers", 3), x = sessionWith(lines(s.header, s.steps)); await x.createStory({ brief: "Rivers" }); x.keepDesign(x.doc.lessons[0].key);
  assert.ok(learnedLines(x.memory).some((l) => l.startsWith("Whiteboard designs")), "even when it is all the app has learned");
  x.forget();
  assert.deepEqual(learnedLines(x.memory), []); assert.equal(x.memory.taste, undefined);
}, 60_000);
