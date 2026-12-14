// V2.03C-U2: Play and export from the document (U2.P1-P6, U2.9-U2.11, G5) and the lesson source rebuilt from it (Q2).
import assert from "node:assert/strict";
import { BEFORE_AFTER, MOTION, SAMPLES } from "./samples";
import { KAFKA, type Board } from "./board";
import { DEFAULT, move, type El } from "./elements";
import { film, filmOf, lessonScope, type Film } from "./timeline";
import { compileLesson, scriptOf, unedited, type Compiled } from "./compile";
import { canonical, parseCanvasDocument, type CanvasDocument, type CanvasElement } from "./document";

type Ok = Extract<Compiled, { ok: true }>;
const BOARDS: [string, Board][] = [...(Object.entries(SAMPLES) as [string, Board][]), ["motion", MOTION], ["before_after", BEFORE_AFTER], ["kafka", KAFKA]];
const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps: steps as unknown[] }; };
const compiled = (key: string, b: Board, y = 0) => { const c = compileLesson({ key, ...split(b) }, { x: 0, y }); assert.ok(c.ok, key); return c as Ok; };
const docOf = (cs: Ok[]): CanvasDocument => ({ format: 1, elements: cs.flatMap((c) => c.elements), frames: cs.flatMap((c) => c.frames), lessons: cs.map((c) => c.lesson) });
const valid = (d: CanvasDocument) => { const p = parseCanvasDocument(d); assert.ok(p.ok, JSON.stringify(p)); return d; };
const json = (v: unknown) => JSON.stringify(canonical(v), (_k, x) => (typeof x === "number" ? Math.round(x * 1e6) / 1e6 || 0 : x));
const mine = (over: Partial<El> & Pick<El, "type">): CanvasElement => ({ ...DEFAULT, id: `m${Math.random().toString(36).slice(2, 8)}`, seed: 1, x: 0, y: 0, w: 40, h: 40, ...over });
const sameShape = (a: Film) => ({ born: [...a.born.values()], clips: a.clips, shots: a.shots.map((s) => s.at), duration: a.duration, pages: a.pages.length, keys: a.pages.map((p) => p.keys ?? null) }); // what a film shows, without ids or positions
const textOf = (d: CanvasDocument, owner: string) => d.elements.filter((e) => e.of?.[1] === owner && e.type === "text");

test("U2.9 an unedited lesson: filmOf equals today's film() (els, born, clips, shots) for 12/12 fixtures", () => {
  for (const [key, b] of BOARDS) {
    const c = compiled(key, b, 500), d = docOf([c]), f = film({ title: "x", ...split(b), previous: [] }), g = filmOf(d, key);
    assert.ok(g, key);
    assert.equal(json(sameShape(g)), json(sameShape(f)), `${key}: timing`);
    assert.equal(g.els.length, f.els.length, key);
    // same drawing in the same order, positions taken relative to their page
    const page = (fm: Film, e: El) => fm.pages.findIndex((p) => e.x + e.w / 2 >= p.x - 1 && e.x + e.w / 2 <= p.x + p.w + 1) ;
    g.els.forEach((e, i) => { const o = f.els[i], pg = Math.max(0, page(f, o)), rel = (x: El, fm: Film, p: number) => json({ ...move(x, -fm.pages[p].x, -fm.pages[p].y), id: "", group: !!x.group, start: !!x.start, end: !!x.end, of: undefined, made: undefined });
      assert.equal(rel(e, g, pg), rel(o, f, pg), `${key} element ${i}`); });
    assert.deepEqual(g.els.map((e) => g.born.get(e.id)), f.els.map((e) => f.born.get(e.id)), `${key}: born in drawing order`);
  }
});

test("U2.11 scriptOf round trip: compiling the rebuilt source gives the stored lesson (12/12); unedited agrees", () => {
  for (const [key, b] of BOARDS) {
    const c = compiled(key, b, 80), d = docOf([c]), s = scriptOf(d, key);
    assert.ok(s, `${key}: rebuilt`);
    const again = compileLesson(s, { x: 0, y: 80 });
    assert.ok(again.ok, key);
    assert.equal(json((again as Ok).lesson), json(c.lesson), `${key}: lesson`);
    assert.equal(json((again as Ok).elements), json(c.elements), `${key}: elements`);
    assert.ok(unedited(d, key), `${key}: unedited`);
  }
});

test("U2.11 scriptOf round trip for an edit that keeps earlier items (header keep, previous)", () => {
  let checked = 0;
  for (const [key, b] of BOARDS) {
    const base = compiled(key, b), { header, steps } = split(b), last = steps.at(-1) as { add?: { id?: string }[] };
    const later = new Set((last.add ?? []).flatMap((i) => (i.id ? [i.id] : [])));
    const keep = base.lesson.items.flatMap((i) => (i.type === "box" && !later.has(i.id) ? [i.id] : []));
    if (!keep.length) continue;
    const c = compileLesson({ key: `${key}2`, header: { ...header, keep }, steps: [last], previous: base.lesson.items }, { x: 0, y: 0 });
    if (!c.ok) continue;
    const d = docOf([c as Ok]), s = scriptOf(d, `${key}2`);
    assert.ok(s?.previous?.length, `${key}: previous rebuilt`);
    assert.equal(json((compileLesson(s, { x: 0, y: 0 }) as Ok).elements), json((c as Ok).elements), `${key}: elements`);
    assert.ok(unedited(d, `${key}2`), `${key}: unedited`);
    checked++;
  }
  assert.ok(checked >= 6, `checked ${checked}`);
});

test("U2.Q2 footers: empty, multiline, edited and deleted", () => {
  const base = KAFKA, foot = (text: string): Board => ({ ...base, steps: base.steps.map((s) => ({ ...s, add: s.add.map((i) => ((i as { type: string }).type === "footer" ? { type: "footer", text } : i)) })) as Board["steps"] });
  const none: Board = { ...base, steps: base.steps.map((s) => ({ ...s, add: s.add.filter((i) => (i as { type: string }).type !== "footer") })).filter((s) => s.add.length || s.say) as Board["steps"] };
  const empty = compiled("e", none), de = docOf([empty]);
  assert.equal(textOf(de, "footer").length, 0, "no footer drawn");
  assert.ok(scriptOf(de, "e") && unedited(de, "e"), "a lesson without a footer rebuilds");
  const long = "Storage and consumption are independent, so many readers can replay the same durable stream at their own pace without slowing the writers down";
  const multi = compiled("m", foot(long)), dm = docOf([multi]);
  assert.ok(textOf(dm, "footer").length >= 2, "the footer wrapped into two rows");
  const sm = scriptOf(dm, "m");
  assert.ok(sm && unedited(dm, "m"), "a two-row footer rebuilds exactly");
  // edited: the learner rewrote a footer row; the source follows the drawing when it wraps back the same, and the lesson is no longer unedited
  const one = compiled("o", base), d1 = docOf([one]), row = textOf(d1, "footer")[0];
  const edited: CanvasDocument = { ...d1, elements: d1.elements.map((e) => (e === row ? { ...e, text: "My own words" } : e)) };
  const se = scriptOf(edited, "o");
  assert.ok(se && JSON.stringify(se.steps).includes("My own words"), "the edited words are the footer now");
  assert.equal(unedited(edited, "o"), undefined, "edited: no Fit to video");
  // deleted: no rows left; the source fails closed, nothing else depends on it
  const deleted: CanvasDocument = { ...d1, elements: d1.elements.filter((e) => e.of?.[1] !== "footer"), lessons: d1.lessons.map((l) => ({ ...l, intro: l.intro.filter((id) => !d1.elements.some((e) => e.id === id && e.of?.[1] === "footer")), steps: l.steps.map((s) => ({ ...s, show: s.show.filter((id) => !d1.elements.some((e) => e.id === id && e.of?.[1] === "footer")) })) })) };
  valid(deleted);
  assert.equal(scriptOf(deleted, "o"), undefined, "a deleted footer cannot be rebuilt: undefined, not a guess");
  assert.ok(filmOf(deleted, "o"), "Play and export still work");
  // a footer whose rows do not wrap back the same is refused: a row the learner made too long for two rows
  const rows = textOf(dm, "footer");
  const overlong: CanvasDocument = { ...dm, elements: dm.elements.map((e) => (e === rows[0] ? { ...e, text: `${long} ${long}` } : e)) };
  assert.equal(scriptOf(overlong, "m"), undefined, "rows that do not wrap back the same: fail closed");
});

test("U2.P1-P6 Play from the document keeps learner modifications, z-order, narration, animation and references", () => {
  const c = compiled("k", KAFKA, 0), d0 = docOf([c]), f0 = filmOf(d0, "k") as Film;
  const card = d0.elements.find((e) => e.of?.[1] === "producer" && e.type !== "text") as CanvasElement;
  const note = mine({ type: "note", text: "my note", x: c.frames[0].x + 30, y: c.frames[0].y + 30, w: 120, h: 80 });
  const cross = mine({ type: "rect", x: c.frames[0].x - 60, y: c.frames[0].y + 10, w: 120, h: 60 }); // crosses the frame's left edge
  const far = mine({ type: "rect", x: -5000, y: -5000 });
  const tie = mine({ type: "arrow", x: -5000, y: -5000, w: 10, h: 10, points: [[0, 0], [10, 10]], start: far.id, end: note.id });
  const moved = { ...move(card, 40, 0) }, behind = d0.elements.filter((e) => e !== card);
  const d = valid({ ...d0, elements: [moved, ...behind, note, cross, far, tie] }); // the card sent to the back, a note on top
  const f = filmOf(d, "k") as Film;
  assert.deepEqual(f.pages.map((p) => [p.x, p.y, p.w, p.h]), d.frames.map((fr) => [fr.x, fr.y, fr.w, fr.h]), "P1 frames are the pages");
  assert.equal(f.els[0].id, card.id, "P2 z-order is the document's");
  assert.equal(f.els.find((e) => e.id === card.id)?.x, card.x + 40, "P5 the learner's move is kept");
  assert.deepEqual(f.clips, f0.clips, "P3 narration unchanged");
  assert.equal(f.born.get(card.id), f0.born.get(card.id), "P6 a modified element appears on its step");
  for (const e of [note, cross, tie]) assert.equal(f.born.get(e.id), 0, `Q3 manual ${e.type} visible from the start`);
  assert.ok(!f.els.some((e) => e.id === far.id), "content away from the lesson is not in its scope");
  assert.ok(f.els.some((e) => e.id === tie.id), "a connection tied to content in scope comes along");
  const anim = d.elements.filter((e) => e.of?.[0] === "k" && (e.type === "anim" || e.move || e.flow || e.enter));
  for (const e of anim) assert.deepEqual(f.els.find((x) => x.id === e.id), e, "P4 animation data as drawn");
  assert.equal(unedited(d, "k"), undefined, "edited");
});

test("G5 export scope: other lessons never, crossing objects whole, document order, deterministic", () => {
  const a = compiled("a", KAFKA, 0), b = compiled("b", SAMPLES.whiteboard as Board, 1200), d0 = docOf([a, b]);
  const between = mine({ type: "rect", x: 100, y: a.frames[0].y + a.frames[0].h - 20, w: 100, h: b.frames[0].y - a.frames[0].y - a.frames[0].h + 60 }); // spans both lessons
  const d = valid({ ...d0, elements: [...d0.elements, between] });
  const sa = lessonScope(d, "a"), sb = lessonScope(d, "b");
  assert.ok(!sa.some((e) => e.of?.[0] === "b") && !sb.some((e) => e.of?.[0] === "a"), "never another lesson's elements");
  assert.ok(sa.includes(between) && sb.includes(between), "an object crossing a boundary belongs to both, whole");
  assert.deepEqual(sa.map((e) => d.elements.indexOf(e)), [...sa.map((e) => d.elements.indexOf(e))].sort((x, y) => x - y), "document order");
  assert.equal(json(filmOf(d, "a")?.els), json(filmOf(d, "a")?.els), "deterministic");
  const before = json(d);
  filmOf(d, "a"); lessonScope(d, "b"); unedited(d, "a"); scriptOf(d, "a");
  assert.equal(json(d), before, "export reads, never writes");
});

test("G5 Fit to video eligibility is decided from the document alone", () => {
  const c = compiled("k", KAFKA, 0), d = docOf([c]);
  assert.ok(unedited(d, "k"), "fresh: eligible");
  const copy = JSON.parse(JSON.stringify(d)) as CanvasDocument; // a reload: new objects, same content
  assert.ok(unedited(copy, "k"), "after a reload: still eligible");
  const recolored: CanvasDocument = { ...d, elements: d.elements.map((e, i) => (i === 3 ? { ...e, stroke: "#ff0000" } : e)) };
  assert.equal(unedited(recolored, "k"), undefined, "a restyle: not eligible");
  const reordered: CanvasDocument = { ...d, elements: [d.elements[1], d.elements[0], ...d.elements.slice(2)] };
  assert.equal(unedited(reordered, "k"), undefined, "a z-order change: not eligible");
  const regrouped: CanvasDocument = { ...d, elements: d.elements.map((e, i) => (i === 2 ? { ...e, group: "mine" } : e)) };
  assert.equal(unedited(regrouped, "k"), undefined, "a learner group: not eligible");
});
