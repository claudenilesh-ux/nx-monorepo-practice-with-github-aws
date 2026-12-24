// V3.03 D1: drawn content as a one-page film for the PNG and PDF exporters.
import assert from "node:assert/strict";
import { APPEAR, DRAWN_AT, DRAWN_MARGIN, drawnFilm } from "./timeline";
import type { CanvasDocument2, CanvasElement } from "./document";

const el = (id: string, x: number, y: number, w: number, h: number): CanvasElement =>
  ({ id, type: "rect", x, y, w, h, seed: 1, stroke: "#1e1e1e", fill: "transparent", width: 2, dash: "solid", rough: 1, round: true, opacity: 100 }) as CanvasElement;
const doc = (elements: CanvasElement[]): CanvasDocument2 => ({ format: 2, elements, frames: [], lessons: [] });

test("drawnFilm", () => {
  const d = doc([el("a", 100, 100, 50, 40), el("b", 300, 20, -60, 30), el("c", 1000, 1000, 10, 10)]);
  const all = drawnFilm(d, "Board");
  assert.ok(all);
  assert.deepEqual(all.pages, [{ x: 100 - DRAWN_MARGIN, y: 20 - DRAWN_MARGIN, w: 910 + 2 * DRAWN_MARGIN, h: 990 + 2 * DRAWN_MARGIN }], "every element, negative sizes included");
  assert.equal(all.els.length, 3);
  assert.equal(all.duration, DRAWN_AT);
  assert.ok(DRAWN_AT > APPEAR, "drawn after every shape has appeared, not while it is still invisible");
  assert.ok([...all.born.values()].every((t) => t === 0), "everything shown at once");

  const sel = drawnFilm(d, "Board", ["a", "b"]);
  assert.deepEqual(sel?.els.map((e) => e.id), ["a", "b"], "only the selection");
  assert.deepEqual(sel?.pages[0], { x: 100 - DRAWN_MARGIN, y: 20 - DRAWN_MARGIN, w: 200 + 2 * DRAWN_MARGIN, h: 120 + 2 * DRAWN_MARGIN }, "cropped to the selection");

  assert.equal(drawnFilm(doc([]), "Empty"), undefined, "nothing to export");
  assert.equal(drawnFilm(d, "Board", ["gone"]), undefined, "a selection that no longer exists");
  assert.equal(drawnFilm(d, "Board", []), undefined, "an empty selection");
});
