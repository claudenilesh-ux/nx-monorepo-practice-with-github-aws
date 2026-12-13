// C2b.1: scenesOf / storiesOf, the Creator Studio's one derived read of a story (c2b-studio-ui.spec.md §2).
import assert from "node:assert/strict";
import { BEFORE_AFTER, MOTION, SAMPLES } from "./samples";
import { KAFKA, type Board } from "./board";
import { DEFAULT } from "./elements";
import { filmOf } from "./timeline";
import { compileLesson, type Compiled } from "./compile";
import { parseCanvasDocument, type CanvasDocument, type CanvasElement } from "./document";
import { sceneIndexAt, scenesOf, storiesOf } from "./scenes";

type Ok = Extract<Compiled, { ok: true }>;
const BOARDS: [string, Board][] = [...(Object.entries(SAMPLES) as [string, Board][]), ["motion", MOTION], ["before_after", BEFORE_AFTER], ["kafka", KAFKA]];
const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps: steps as unknown[] }; };
const compiled = (key: string, b: Board, y = 0) => { const c = compileLesson({ key, ...split(b) }, { x: 0, y }); assert.ok(c.ok, key); return c as Ok; };
const docOf = (cs: Ok[]): CanvasDocument => { const d: CanvasDocument = { format: 1, elements: cs.flatMap((c) => c.elements), frames: cs.flatMap((c) => c.frames), lessons: cs.map((c) => c.lesson) }; assert.ok(parseCanvasDocument(d).ok); return d; };
const board = (name: string) => BOARDS.find(([k]) => k === name)![1];

test("C2b.1 every fixture: one scene per frame, in film order, contiguous from 0 to the film's duration", () => {
  for (const [key, b] of BOARDS) {
    const d = docOf([compiled(key, b)]), f = filmOf(d, key)!, s = scenesOf(d, key);
    assert.equal(s.length, d.frames.length, key);
    assert.deepEqual(s.map((x) => x.index), s.map((_, i) => i), key);
    assert.deepEqual(s.map((x) => x.frame.id), d.frames.map((x) => x.id), `${key}: Film.pages order`);
    assert.equal(s[0].start, 0, key);
    assert.equal(s.at(-1)!.end, f.duration, key);
    s.forEach((x, i) => { assert.ok(x.end >= x.start, `${key} ${i}`); if (i) assert.equal(x.start, s[i - 1].end, `${key} ${i}: contiguous`); });
    assert.ok(s.every((x) => x.title.length > 0 && x.title.length <= 48), key);
  }
});

test("C2b.1 multi-scene stories: scene starts are the film's page turns; titles are each page's headline", () => {
  for (const key of ["creative", "codereel", "spotlight"]) {
    const d = docOf([compiled(key, board(key))]), f = filmOf(d, key)!, s = scenesOf(d, key);
    assert.ok(s.length > 1, key);
    assert.deepEqual(s.map((x) => x.start), f.shots.map((x) => x.at), `${key}: starts`);
    assert.ok(new Set(s.map((x) => x.title)).size > 1, `${key}: scenes have their own titles, not only the story title`);
  }
});

test("C2b.1 a scene card's title is its headline, not its widget's number", () => {
  const d = docOf([compiled("creative", board("creative"))]), heads = d.lessons[0].items.flatMap((i) => (i.type === "scene" ? [i.head] : []));
  assert.deepEqual(scenesOf(d, "creative").map((x) => x.title).slice(0, heads.length), heads);
});

test("C2b.1 sceneIndexAt: the scene on screen at t; zero-length scenes are skipped", () => {
  const d = docOf([compiled("creative", board("creative"))]), s = scenesOf(d, "creative");
  assert.equal(sceneIndexAt(s, 0), 0);
  s.forEach((x, i) => assert.equal(sceneIndexAt(s, x.start + 0.01), i));
  assert.equal(sceneIndexAt(s, 1e9), s.length - 1);
  const gap = [{ ...s[0], end: 2 }, { ...s[1], start: 2, end: 2 }, { ...s[2], start: 2, end: 5 }];
  assert.equal(sceneIndexAt(gap, 3), 2);
});

test("C2b.1 several stories: listed oldest first with held flags; an unknown key or a story without frames has no scenes", () => {
  const a = compiled("creative", board("creative")), b = compiled("kafka", KAFKA, 2000);
  const d = docOf([a, { ...b, lesson: { ...b.lesson, held: true } }]);
  assert.deepEqual(storiesOf(d).map((x) => [x.key, x.held]), [["creative", false], ["kafka", true]]);
  assert.equal(storiesOf(d)[1].title, b.frames[0].title);
  assert.ok(scenesOf(d, "kafka").length > 0, "a held story still has its scenes (preview reads, never draws it)");
  assert.deepEqual(scenesOf(d, "nope"), []);
  const noFrames = { ...d, frames: d.frames.filter((x) => x.lesson !== "kafka") };
  assert.deepEqual(storiesOf(noFrames).map((x) => x.key), ["creative"]);
  assert.deepEqual(scenesOf(noFrames, "kafka"), []);
});

test("C2b.1 manual content inside a scene changes neither its timing nor its title", () => {
  const d = docOf([compiled("creative", board("creative"))]), fr = d.frames[1];
  const note: CanvasElement = { ...DEFAULT, id: "manual-1", type: "text", seed: 1, x: fr.x + 20, y: fr.y + 20, w: 300, h: 80, size: 200, text: "My own giant note" };
  const withNote: CanvasDocument = { ...d, elements: [...d.elements, note] };
  assert.ok(parseCanvasDocument(withNote).ok);
  assert.deepEqual(scenesOf(withNote, "creative").map((x) => [x.start, x.end, x.title]), scenesOf(d, "creative").map((x) => [x.start, x.end, x.title]));
});

test("C2b.1 derived, not stored: a document change (text edit, story removed) shows in the next read", () => {
  // a page without a scene card is titled by its biggest words, so editing them renames the scene
  const d = docOf([compiled("kafka", KAFKA)]), s = scenesOf(d, "kafka");
  const head = d.elements.find((e) => e.of?.[0] === "kafka" && e.type === "text" && e.text?.trim().split("\n")[0] === s[0].title)!;
  const edited: CanvasDocument = { ...d, elements: d.elements.map((e) => (e === head ? { ...e, text: "Renamed scene" } : e)) };
  assert.equal(scenesOf(edited, "kafka")[0].title, "Renamed scene");
  assert.equal(scenesOf(d, "kafka")[0].title, s[0].title, "the earlier document is untouched");
  const gone: CanvasDocument = { format: 1, elements: [], frames: [], lessons: [] };
  assert.deepEqual(storiesOf(gone), []);
  assert.deepEqual(scenesOf(gone, "creative"), []);
});
