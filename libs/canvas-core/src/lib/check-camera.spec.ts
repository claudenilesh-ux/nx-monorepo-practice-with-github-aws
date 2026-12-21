// Camera maths self-check (moved from canvas-web frame.ts so the native board shares it).
import assert from "node:assert/strict";
import { fit, onPage, seen, viewOf } from "./camera";

test("fit centres the rect and clamps zoom", () => {
  assert.deepEqual(fit({ x: 0, y: 0, w: 100, h: 50 }, 1000, 1000), { x: 50, y: 25, z: 1.6 });
  assert.equal(fit({ x: 0, y: 0, w: 100000, h: 10 }, 100, 100).z, 0.15);
});

test("viewOf and seen cull what is off camera", () => {
  const v = viewOf({ x: 0, y: 0, z: 1 }, 200, 100, 0);
  assert.deepEqual(v, { x1: -100, x2: 100, y1: -50, y2: 50 });
  assert.equal(seen(v, 90, 40, 20, 20), true);
  assert.equal(seen(v, 101, 0, 5, 5), false);
  assert.equal(seen(v, 120, 0, -30, 5), true); // a negative width still counts its span
});

test("onPage: what sits wholly on a page keeps its colours in the dark theme, whatever its id", () => {
  const pages = [{ x: 0, y: 0, w: 1280, h: 720 }, { x: 0, y: 900, w: 1280, h: 720 }];
  assert.equal(onPage({ x: 40, y: 20, w: 400, h: 60 }, pages), true); // a story title
  assert.equal(onPage({ x: 40, y: 1500, w: 400, h: 60 }, pages), true); // on the second page
  assert.equal(onPage({ x: 440, y: 80, w: -400, h: -60 }, pages), true); // drawn right to left
  assert.equal(onPage({ x: 40, y: 780, w: 100, h: 50 }, pages), false); // between the pages
  assert.equal(onPage({ x: 1200, y: 20, w: 200, h: 60 }, pages), false); // half off the page
  assert.equal(onPage({ x: 0, y: 0, w: 1, h: 1 }, []), false);
});
