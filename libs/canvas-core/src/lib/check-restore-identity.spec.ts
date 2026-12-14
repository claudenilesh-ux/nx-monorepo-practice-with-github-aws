// V2.03C-U3: architecture-only restore (U3-Q4, U3.8) and durable identity under full-document saves (U3-Q3, U3.9).
import assert from "node:assert/strict";
import { KAFKA } from "./board";
import { DEFAULT, type El } from "./elements";
import { connection, placeNode } from "./catalog";
import { compileLesson, type Compiled } from "./compile";
import { CANVAS_LIMITS, parseCanvasDocument, parseCanvasDocument2, upgradeToFormat2, type CanvasDocument, type CanvasDocument2, type CanvasElement } from "./document";
import { architectureOf, restoreArchitecture } from "./restore";
import { advanceFloor, checkIdentity, EMPTY_FLOOR, IDENTITY_LIMIT, parseFloor, raiseToFloor, type IdentityFloor } from "./identity";

type Ok = Extract<Compiled, { ok: true }>;
let n = 0;
const uuid = () => `abcdef00-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
const mine = (over: Partial<El> & Pick<El, "type">): CanvasElement => ({ ...DEFAULT, id: `e${(++n).toString(36)}x`, seed: 1, x: 10, y: -300, w: 50, h: 40, ...over });
const lessonDoc = (key = "kafka"): CanvasDocument => { const { steps, ...board } = KAFKA, c = compileLesson({ key, header: { board }, steps }, { x: 0, y: 0 }) as Ok; assert.ok(c.ok); return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] }; };
const node = (c: string, x: number, id = uuid()) => placeNode(c, [x, -800], id, DEFAULT) as CanvasElement;
const link = (a: CanvasElement, b: CanvasElement, id = uuid()) => ({ ...connection(a, b, id, DEFAULT), startPort: "out", endPort: "in" }) as CanvasElement;
const valid = (d: CanvasDocument) => { const p = parseCanvasDocument(d); assert.ok(p.ok, JSON.stringify(p)); return d; };
const archOnly = (...els: CanvasElement[]): CanvasDocument => ({ format: 1, elements: els, frames: [], lessons: [] });

// a document with a lesson, AI pictures' owner lesson, learner drawings, an architecture and a mixed connection
function mixed() {
  const doc = lessonDoc(), card = doc.elements.find((e) => e.of?.[1] === "producer" && e.type === "rect") as CanvasElement;
  const a = node("aws-ec2", 100), b = node("postgresql", 400), c = node("aws-s3", 700);
  const note = mine({ type: "note", text: "mine" }), sketch = mine({ type: "draw", points: [[0, 0], [5, 7]] });
  const mixedArrow = mine({ type: "arrow", points: [[0, 0], [40, 40]], start: card.id, end: c.id }); // lesson shape -> component
  doc.elements.push(note, a, b, c, link(a, b), link(b, c), sketch, mixedArrow);
  return { doc: valid(doc), a, b, c, card, note, sketch, mixedArrow };
}

test("U3.8 architectureOf: nodes without `of` and node-to-node connections only", () => {
  const { doc, a, b, c, mixedArrow, note } = mixed();
  const arch = architectureOf(doc);
  for (const e of [a, b, c]) assert.ok(arch.has(e.id));
  assert.equal(arch.size, 5, "3 nodes, 2 connections");
  assert.ok(!arch.has(mixedArrow.id) && !arch.has(note.id));
  assert.ok(doc.elements.filter((e) => e.of).every((e) => !arch.has(e.id)), "lesson elements are never architecture");
});

test("U3.8 restoreArchitecture keeps lessons, AI content and drawings; replaces the architecture; lists what goes", () => {
  const { doc, a, b, c, mixedArrow, note, sketch } = mixed();
  const a2 = { ...a, x: a.x + 50 }, d = node("aws-lambda", 1000), ad = link(a2, d);
  const r = restoreArchitecture(doc, archOnly(a2, d, ad));
  assert.ok(r.ok, JSON.stringify(r));
  const out = r.document, ids = new Set(out.elements.map((e) => e.id));
  assert.deepEqual(out.lessons, doc.lessons, "lessons unchanged");
  assert.deepEqual(out.frames, doc.frames, "frames unchanged");
  assert.deepEqual(out.elements.filter((e) => e.of), doc.elements.filter((e) => e.of), "every lesson element unchanged, in order");
  assert.ok(ids.has(note.id) && ids.has(sketch.id), "drawings kept");
  assert.equal(out.elements.find((e) => e.id === a.id)?.x, a2.x, "a node kept by id takes the version's geometry");
  assert.ok(!ids.has(b.id) && !ids.has(c.id), "nodes not in the version are gone");
  assert.ok(!ids.has(mixedArrow.id), "a mixed connection to a removed node goes with it");
  assert.deepEqual(new Set(r.removed), new Set([b.id, c.id, ...doc.elements.filter((e) => e.start === a.id || e.start === b.id).map((e) => e.id), mixedArrow.id]));
  assert.deepEqual(r.added, [d.id, ad.id]);
  assert.deepEqual(out.elements.slice(-3).map((e) => e.id), [a.id, d.id, ad.id], "architecture on top, in the version's order");
  valid(out);
  // a mixed connection whose node survives is kept
  const kept = restoreArchitecture(doc, archOnly(a, b, c));
  assert.ok(kept.ok && kept.document.elements.some((e) => e.id === mixedArrow.id) && kept.removed.length === 2, "only the two connections go");
});

test("C2a.3 restoreArchitecture on a format-2 document: same result as format 1 upgraded, format 2 kept, checked by the format-2 reader", () => {
  const { doc, a } = mixed(), d = node("aws-lambda", 1000);
  const up = (x: CanvasDocument): CanvasDocument2 => { const u = upgradeToFormat2(x); assert.ok(u.ok, JSON.stringify(u)); return u.document; };
  const version = archOnly({ ...a, x: a.x + 50 }, d, link(a, d));
  const one = restoreArchitecture(doc, version), two = restoreArchitecture(up(doc), up(version));
  assert.ok(one.ok && two.ok, JSON.stringify(two));
  assert.equal(two.document.format, 2);
  assert.ok(parseCanvasDocument2(two.document).ok);
  assert.deepEqual(two.document, up(one.document), "restore then upgrade = upgrade then restore");
  assert.deepEqual([two.removed, two.added], [one.removed, one.added]);
  // a format-1 version restored into a format-2 document is read by the format-2 reader (its elements are format-2 valid)
  const mixedFormats = restoreArchitecture(up(doc), version);
  assert.ok(mixedFormats.ok && mixedFormats.document.format === 2);
  // refusals keep their reasons on format 2 (atomic: nothing returned)
  const note = up(doc).elements.find((e) => e.type === "note") as CanvasElement;
  assert.equal((restoreArchitecture(up(doc), archOnly({ ...node("aws-ec2", 0), id: note.id })) as { reason: string }).reason, "ID_COLLISION");
});

test("U3.8 restoreArchitecture refuses atomically: lesson references, id collisions, non-architecture versions, limits", () => {
  const { doc, c, card } = mixed();
  const before = JSON.stringify(doc);
  // a lesson element (a compiled link the learner re-tied) bound to a component that would disappear
  const owned = doc.elements.find((e) => e.of && e.type === "arrow") as CanvasElement;
  const tied = valid({ ...doc, elements: doc.elements.map((e) => (e === owned ? { ...e, end: c.id } : e)) });
  const p = restoreArchitecture(tied, archOnly());
  assert.equal(p.ok, false); assert.equal((p as { reason: string }).reason, "PROTECTED_REFERENCE");
  // the version reuses the id of a learner element
  const note = doc.elements.find((e) => e.type === "note") as CanvasElement;
  const clash = restoreArchitecture(doc, archOnly({ ...node("aws-ec2", 0), id: note.id }));
  assert.equal((clash as { reason: string }).reason, "ID_COLLISION");
  // a version that is not architecture only
  for (const v of [archOnly(mine({ type: "rect" })), { ...archOnly(), lessons: doc.lessons }, archOnly({ ...card })]) assert.equal((restoreArchitecture(doc, v) as { reason: string }).reason, "INVALID_VERSION");
  // over the component limit
  const many = Array.from({ length: CANVAS_LIMITS.nodes + 1 }, (_, i) => node("aws-ec2", i * 10));
  assert.equal((restoreArchitecture(doc, archOnly(...many)) as { reason: string }).reason, "LIMIT_EXCEEDED");
  // a duplicate connection in the version
  const x = node("aws-ec2", 0), y = node("postgresql", 300);
  assert.equal((restoreArchitecture(doc, archOnly(x, y, link(x, y), link(x, y))) as { reason: string }).reason, "INVALID_CONNECTION");
  assert.equal(JSON.stringify(doc), before, "the input is never changed");
});

test("U3.9 identity: counters only rise; retired keys return only at or above their floor; kinds are kept", () => {
  const doc = lessonDoc("k1"), next0 = doc.lessons[0].next;
  let floor = advanceFloor(EMPTY_FLOOR, doc, 1);
  assert.deepEqual(floor.lessons, [["k1", next0, 1]]);
  // an AI edit raises the counter: the floor follows
  const edited = { ...doc, lessons: [{ ...doc.lessons[0], next: next0 + 7 }] };
  assert.ok(checkIdentity(floor, doc, edited).ok);
  floor = advanceFloor(floor, edited, 2);
  // a stale device (or an old snapshot) sends the lower counter: refused
  const stale = checkIdentity(floor, edited, doc);
  assert.deepEqual(stale, { ok: false, reason: "IDENTITY_REGRESSION", at: "lessons[0].next" });
  // the lesson is removed (retired), then comes back by undo or restore: allowed only at or above the floor
  const empty: CanvasDocument = { format: 1, elements: [], frames: [], lessons: [] };
  floor = advanceFloor(floor, empty, 3);
  assert.deepEqual(floor.lessons, [["k1", next0 + 7, 2]], "a retired key keeps its floor");
  assert.equal(checkIdentity(floor, empty, doc).ok, false, "old snapshot of the retired lesson: refused as sent");
  const restored = raiseToFloor(doc, floor);
  assert.equal(restored.lessons[0].next, next0 + 7, "restore raises the counter");
  valid(restored);
  assert.ok(checkIdentity(floor, empty, restored).ok, "and is then accepted");
  assert.equal(raiseToFloor(restored, floor), restored, "nothing to raise: the same object");
  // safe recovery: a client refused with IDENTITY_REGRESSION raises its counters to the floor (U2's raise) and saves
  assert.ok(checkIdentity(floor, edited, raiseToFloor(doc, floor)).ok);
  // an id kept from the stored document cannot change kind
  const note = mine({ type: "note", text: "x" }), withNote = { ...edited, elements: [...edited.elements, note] };
  const retyped = { ...withNote, elements: withNote.elements.map((e) => (e.id === note.id ? { ...e, type: "rect" as const } : e)) };
  assert.deepEqual(checkIdentity(floor, withNote, retyped), { ok: false, reason: "IDENTITY_CONFLICT", at: `elements[${withNote.elements.length - 1}].type` });
  // cross-device: two devices both reach next0 + 7; the second save is a revision conflict, not an identity error
  assert.ok(checkIdentity(floor, edited, edited).ok);
});

test("U3.9 identity floor: stored form checked, bounded, deterministic", () => {
  assert.deepEqual(parseFloor({ v: 1, lessons: [["a", 3, 1]] }), { v: 1, lessons: [["a", 3, 1]] });
  for (const bad of [null, {}, { v: 2, lessons: [] }, { v: 1, lessons: [["a:1", 1, 1]] }, { v: 1, lessons: [["a", -1, 1]] }, { v: 1, lessons: [["a", 1.5, 1]] },
    { v: 1, lessons: [["a", CANVAS_LIMITS.counter + 1, 1]] }, { v: 1, lessons: [["a", 1, 1], ["a", 2, 2]] }, { v: 1, lessons: [], extra: 1 }, { v: 1, lessons: [["a", 1]] }])
    assert.equal(parseFloor(bad), undefined, JSON.stringify(bad));
  assert.equal(parseFloor({ v: 1, lessons: Array.from({ length: IDENTITY_LIMIT + 1 }, (_, i) => [`k${i}`, 1, 1]) }), undefined, "over the bound");
  // past the bound, the least recently held keys go first; never a key of the document or of a retained version
  const full: IdentityFloor = { v: 1, lessons: Array.from({ length: IDENTITY_LIMIT }, (_, i) => [`k${i}`, 5, i + 1] as [string, number, number]) };
  const doc = lessonDoc("fresh");
  const after = advanceFloor(full, doc, IDENTITY_LIMIT + 1, new Set(["k0"]));
  const keys = new Set(after.lessons.map((e) => e[0]));
  assert.equal(after.lessons.length, IDENTITY_LIMIT);
  assert.ok(keys.has("fresh") && keys.has("k0") && !keys.has("k1"), "k1 (oldest, not retained) dropped");
  assert.deepEqual(advanceFloor(full, doc, 9, new Set(["k0"])), advanceFloor({ v: 1, lessons: [...full.lessons].reverse() }, doc, 9, new Set(["k0"])), "same input, same floor");
});
