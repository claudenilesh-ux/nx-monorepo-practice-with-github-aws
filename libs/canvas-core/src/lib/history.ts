// V2.03C-U2: one bounded undo history of whole canvas documents, for human and AI changes alike. Snapshots share
// unchanged element, frame and lesson objects with each other (structural sharing) and are never mutated. The budget
// (100 entries and 32 MiB, past and redo entries together) is counted exactly over what the history retains: every
// object and array is reference counted across retained entries, its size is added when the first entry retaining it
// arrives and taken off when the last one goes (evicted, or a redo branch discarded). Spec: u2-*.spec.md §2.4, §7 G4.
import { utf8Bytes, type AnyCanvasDocument, type CanvasDocument } from "./document";

export const HISTORY_LIMITS = { entries: 100, bytes: 32 * 1024 * 1024 } as const;
const SLOT = 8; // bytes counted per array slot

const sizes = new WeakMap<object, number>(); // UTF-8 bytes of an object's JSON, once per object
const sizeOf = (o: object) => { let n = sizes.get(o); if (n === undefined) sizes.set(o, (n = utf8Bytes(JSON.stringify(o)))); return n; };
// what a snapshot retains: its arrays (8 bytes a slot) and the objects in them
const partsOf = (d: AnyCanvasDocument): [object, number][] => {
  const out: [object, number][] = [];
  for (const list of [d.elements, d.frames, d.lessons, d.characters ?? []] as object[][]) { out.push([list, list.length * SLOT]); for (const o of list) out.push([o, -1]); }
  return out;
};

export class History<D extends AnyCanvasDocument = CanvasDocument> { // D: format 2 snapshots keep ids and `edited` as they are
  private past: D[] = [];
  private future: D[] = [];
  private held = new Map<object, number>(); // retained object -> number of retained snapshots holding it
  bytes = 0;

  constructor(readonly limits: { entries: number; bytes: number } = HISTORY_LIMITS) {}

  get entries() { return this.past.length + this.future.length; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  get last(): D | undefined { return this.past[this.past.length - 1]; }
  get next(): D | undefined { return this.future[this.future.length - 1]; }
  // every snapshot retained, oldest first (keys and ids in them are never issued again)
  get snapshots(): readonly D[] { return [...this.past, ...[...this.future].reverse()]; }

  private keep(d: D) {
    const seen = new Set<object>(); // an object twice in one snapshot is still one object
    for (const [o, n] of partsOf(d)) {
      if (seen.has(o)) continue;
      seen.add(o);
      const c = this.held.get(o) ?? 0;
      if (!c) this.bytes += n < 0 ? sizeOf(o) : n;
      this.held.set(o, c + 1);
    }
  }
  private release(d: D) {
    const seen = new Set<object>();
    for (const [o, n] of partsOf(d)) {
      if (seen.has(o)) continue;
      seen.add(o);
      const c = this.held.get(o) ?? 0;
      if (c <= 1) { this.held.delete(o); this.bytes -= n < 0 ? sizeOf(o) : n; } else this.held.set(o, c - 1);
    }
  }
  private trim() {
    while (this.entries > this.limits.entries || (this.bytes > this.limits.bytes && this.entries > 0)) {
      const gone = this.past.length ? this.past.shift() : this.future.shift(); // oldest first; with no past, the farthest redo
      if (gone) this.release(gone);
    }
  }

  // `before` is the document as it was before a change: undo returns to it. A new change discards the redo branch
  push(before: D) {
    for (const d of this.future) this.release(d);
    this.future = [];
    this.past.push(before); this.keep(before);
    this.trim();
  }
  // the newest entry is dropped unused (a change that turned out to change nothing)
  drop() { const d = this.past.pop(); if (d) this.release(d); }
  undo(current: D): D | undefined {
    const prev = this.past.pop();
    if (!prev) return undefined;
    this.release(prev);
    this.future.push(current); this.keep(current);
    this.trim();
    return prev;
  }
  redo(current: D): D | undefined {
    const next = this.future.pop();
    if (!next) return undefined;
    this.release(next);
    this.past.push(current); this.keep(current);
    this.trim();
    return next;
  }
  clear() { this.past = []; this.future = []; this.held.clear(); this.bytes = 0; }
}
