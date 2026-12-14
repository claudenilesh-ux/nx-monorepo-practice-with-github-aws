// V2.03C-U3 (U3-Q3): durable identity under full-document saves. The Diagram Service keeps, beside the document, the
// highest identity counter each lesson key ever reached (`IdentityFloor`). Pure functions, shared with the client.
//
// What this enforces, and no more:
// - Lesson counters never go back across saves, reloads, devices, undo and version restores (`next` >= floor), so a
//   lesson never issues `<key>:<n>` below a number it already reached anywhere.
// - A retired lesson key may come back (undo, restore of the same lesson) only with its counter at or above the floor.
// - An element id kept from the stored document keeps its kind (no editor operation changes an element's type).
// What it cannot prove: that an id issued before, absent now and submitted again names the same object as before. A
// full-document save cannot tell a legitimate undo or restore from reuse; avoiding reuse stays the engine's rule (U1 §2,
// U2 G4: ids issued from counters only, counters raised on every restore).
import { CANVAS_LIMITS, type AnyCanvasDocument } from "./document";

export type FloorEntry = [key: string, next: number, seen: number]; // seen: the revision that last held the lesson
export type IdentityFloor = { v: 1; lessons: FloorEntry[] };
export type IdentityRefusal = { ok: false; reason: "IDENTITY_REGRESSION" | "IDENTITY_CONFLICT"; at: string };

export const EMPTY_FLOOR: IdentityFloor = { v: 1, lessons: [] };
// keys kept: every lesson of the document and of every retained version (40 lessons x (50 + 50 versions) + 40) fits
export const IDENTITY_LIMIT = 5000;
const KEY = /^[A-Za-z0-9_-]{1,40}$/;
const count = (n: unknown, max: number) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max;

// the stored floor, checked (bounded, safe integers, unique keys); anything else is refused (fail closed)
export function parseFloor(value: unknown): IdentityFloor | undefined {
  const o = value as { v?: unknown; lessons?: unknown };
  if (!o || typeof o !== "object" || o.v !== 1 || !Array.isArray(o.lessons) || o.lessons.length > IDENTITY_LIMIT || Object.keys(o).length !== 2) return undefined;
  const seen = new Set<string>();
  for (const e of o.lessons) {
    if (!Array.isArray(e) || e.length !== 3 || typeof e[0] !== "string" || !KEY.test(e[0]) || seen.has(e[0]) || !count(e[1], CANVAS_LIMITS.counter) || !count(e[2], 2147483647)) return undefined;
    seen.add(e[0]);
  }
  return { v: 1, lessons: (o.lessons as FloorEntry[]).map(([k, n, s]) => [k, n, s]) };
}

export const floorOf = (floor: IdentityFloor) => new Map(floor.lessons.map(([k, n]) => [k, n]));

// may `next` replace `current` (the stored document, if any) under `floor`?
// format 2 (C2a §8 G3-G4): an id of the stored revision also keeps whether it is a frame or an element, and a frame its
// lesson. Format-1 documents are checked exactly as before
export function checkIdentity(floor: IdentityFloor, current: AnyCanvasDocument | undefined, next: AnyCanvasDocument): { ok: true } | IdentityRefusal {
  const low = floorOf(floor);
  for (const [i, l] of next.lessons.entries()) if (l.next < (low.get(l.key) ?? 0)) return { ok: false, reason: "IDENTITY_REGRESSION", at: `lessons[${i}].next` };
  if (current) {
    const two = next.format === 2, frame = "\u0000frame"; // a frame's "kind" (never an element type)
    const kind = new Map<string, string>(current.elements.map((e) => [e.id, e.type]));
    if (two) for (const f of current.frames) kind.set(f.id, frame);
    for (const [i, e] of next.elements.entries()) { const k = kind.get(e.id); if (k !== undefined && k !== e.type) return { ok: false, reason: "IDENTITY_CONFLICT", at: `elements[${i}].type` }; }
    if (two) {
      const lesson = new Map(current.frames.map((f) => [f.id, f.lesson]));
      for (const [i, f] of next.frames.entries()) {
        const k = kind.get(f.id), l = lesson.get(f.id);
        if (k !== undefined && k !== frame) return { ok: false, reason: "IDENTITY_CONFLICT", at: `frames[${i}].id` };
        if (l !== undefined && l !== f.lesson) return { ok: false, reason: "IDENTITY_CONFLICT", at: `frames[${i}].lesson` };
      }
    }
  }
  return { ok: true };
}

// a restored document with every lesson's counter raised to the floor (its own ids stay valid: they are below it)
export function raiseToFloor<D extends AnyCanvasDocument>(doc: D, floor: IdentityFloor): D {
  const low = floorOf(floor);
  if (!doc.lessons.some((l) => l.next < (low.get(l.key) ?? 0))) return doc;
  return { ...doc, lessons: doc.lessons.map((l) => { const n = low.get(l.key) ?? 0; return l.next < n ? { ...l, next: n } : l; }) };
}

// the floor after `doc` is stored at `revision`. Bounded: past IDENTITY_LIMIT, the keys least recently held are
// dropped, never one in the document or in `retained` (lesson keys of the project's versions, which can be restored)
export function advanceFloor(floor: IdentityFloor, doc: AnyCanvasDocument, revision: number, retained: ReadonlySet<string> = new Set()): IdentityFloor {
  const map = new Map(floor.lessons.map((e) => [e[0], e] as const));
  for (const l of doc.lessons) { const e = map.get(l.key); map.set(l.key, [l.key, Math.max(e?.[1] ?? 0, l.next), revision]); }
  let lessons = [...map.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); // stable order: same input, same text
  if (lessons.length > IDENTITY_LIMIT) {
    const live = new Set([...doc.lessons.map((l) => l.key), ...retained]);
    const spare = lessons.filter((e) => !live.has(e[0])).sort((a, b) => a[2] - b[2] || (a[0] < b[0] ? -1 : 1));
    const drop = new Set(spare.slice(0, lessons.length - IDENTITY_LIMIT).map((e) => e[0]));
    lessons = lessons.filter((e) => !drop.has(e[0]));
  }
  return { v: 1, lessons };
}
