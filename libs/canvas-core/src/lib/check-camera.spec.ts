// Camera maths self-check (moved from canvas-web frame.ts so the native board shares it).
import assert from "node:assert/strict";
import { fit, seen, viewOf } from "./camera";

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
