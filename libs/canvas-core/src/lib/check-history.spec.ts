// V2.03C-U2: the bounded history (U2.M1, G4): entry and byte budget over past and redo entries, exact accounting after
// eviction and a discarded redo branch, snapshots never changed, and the measured cost on the 40-lesson document.
import assert from "node:assert/strict";
import { SAMPLES } from "./samples";
import type { Board } from "./board";
import { DEFAULT } from "./elements";
import { compileLesson, type Compiled } from "./compile";
import { canonical, utf8Bytes, type CanvasDocument, type CanvasElement } from "./document";
import { History, HISTORY_LIMITS } from "./history";

type Ok = Extract<Compiled, { ok: true }>;
const el = (id: string, over: Partial<CanvasElement> = {}): CanvasElement => ({ ...DEFAULT, id, type: "rect", seed: 1, x: 0, y: 0, w: 10, h: 10, ...over });
const doc = (elements: CanvasElement[]): CanvasDocument => ({ format: 1, elements, frames: [], lessons: [] });
const bytes = (o: object) => utf8Bytes(JSON.stringify(o));
// what the history should count: every distinct object and array over the snapshots it holds
const expected = (snaps: readonly CanvasDocument[]) => {
  const seen = new Set<object>();
  let n = 0;
  for (const d of snaps) for (const list of [d.elements, d.frames, d.lessons] as object[][]) {
    if (!seen.has(list)) { seen.add(list); n += list.length * 8; }
    for (const o of list) if (!seen.has(o)) { seen.add(o); n += bytes(o); }
  }
  return n;
};

test("G4 one entry per change, undo and redo, structural sharing counted once", () => {
  const h = new History(), a = el("a"), b = el("b");
  const d0 = doc([a]), d1 = doc([a, b]), d2 = doc([a, el("b", { x: 5 })]);
  h.push(d0); h.push(d1);
  assert.equal(h.entries, 2);
  assert.equal(h.bytes, expected([d0, d1]), "a shared element is counted once");
  assert.equal(h.undo(d2), d1); assert.equal(h.undo(d1), d0);
  assert.equal(h.redo(d0), d1);
  assert.equal(h.bytes, expected(h.snapshots), "redo entries are counted");
  h.push(d2); // a new change discards the redo branch
  assert.equal(h.canRedo, false);
  assert.equal(h.bytes, expected(h.snapshots), "a discarded redo branch is taken off");
  h.clear();
  assert.equal(h.bytes, 0); assert.equal(h.entries, 0);
});

test("U2.M1 budget: 100 entries or 32 MiB, oldest first, exact after eviction", () => {
  const h = new History(), shared = el("shared", { text: "x".repeat(1000) });
  for (let i = 0; i < 130; i++) h.push(doc([shared, el(`e${i}`)]));
  assert.equal(h.entries, HISTORY_LIMITS.entries, "at most 100 entries");
  assert.equal(h.bytes, expected(h.snapshots), "accounting stays exact after evicting 30 entries");
  assert.ok(h.snapshots[0].elements[1].id === "e30", "the oldest went first");
  // bytes: a small budget evicts by size, never below what is retained
  const small = new History({ entries: 100, bytes: 50_000 }), big = (i: number) => doc([el(`big${i}`, { text: "y".repeat(9000) })]);
  for (let i = 0; i < 20; i++) small.push(big(i));
  assert.ok(small.bytes <= 50_000 && small.entries < 20 && small.entries >= 4, `${small.entries} entries, ${small.bytes} bytes`);
  assert.equal(small.bytes, expected(small.snapshots));
  // redo entries count toward the budget, and an eviction while redo entries exist stays exact
  const r = new History({ entries: 5, bytes: HISTORY_LIMITS.bytes });
  const ds = Array.from({ length: 8 }, (_, i) => doc([el(`r${i}`)]));
  ds.slice(0, 5).forEach((d) => r.push(d));
  r.undo(ds[5]); r.undo(ds[4]);
  assert.equal(r.entries, 5, "past + redo ≤ 5");
  assert.equal(r.bytes, expected(r.snapshots));
});

test("G4 snapshots are never changed by the history", () => {
  const h = new History({ entries: 3, bytes: HISTORY_LIMITS.bytes }), ds = Array.from({ length: 6 }, (_, i) => doc([el("a"), el(`n${i}`)]));
  const before = ds.map((d) => JSON.stringify(canonical(d)));
  ds.forEach((d) => h.push(d)); h.undo(doc([])); h.redo(ds[5]); h.drop(); h.clear();
  assert.deepEqual(ds.map((d) => JSON.stringify(canonical(d))), before);
});

test("U2.M1 measured cost on the 40-lesson document: 100 single-element edits fit the budget", () => {
  const b = SAMPLES.concepts as Board, { steps, ...board } = b;
  const lessons = Array.from({ length: 40 }, (_, i) => compileLesson({ key: `k${i}`, header: { board }, steps: steps as unknown[] }, { x: 0, y: i * 1200 }) as Ok);
  const d0: CanvasDocument = { format: 1, elements: lessons.flatMap((c) => c.elements), frames: lessons.flatMap((c) => c.frames), lessons: lessons.map((c) => c.lesson) };
  const h = new History();
  let d = d0;
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) { h.push(d); const at = i % d.elements.length; d = { ...d, elements: d.elements.map((e, j) => (j === at ? { ...e, x: e.x + 1 } : e)) }; }
  const ms = performance.now() - t0, docBytes = utf8Bytes(JSON.stringify(d0));
  console.log(`U2.M1 40 lessons, ${d0.elements.length} elements, document ${(docBytes / 1024).toFixed(0)} KiB: 100 edits retain ${(h.bytes / 1024 / 1024).toFixed(2)} MiB estimated over ${h.entries} entries, ${ms.toFixed(0)} ms to record`);
  assert.equal(h.entries, 100);
  assert.ok(h.bytes < HISTORY_LIMITS.bytes, "within 32 MiB");
  assert.equal(h.bytes, expected(h.snapshots));
});
