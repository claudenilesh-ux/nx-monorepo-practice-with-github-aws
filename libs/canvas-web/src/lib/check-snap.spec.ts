import assert from "node:assert/strict";
import { snap } from "./snap";

test("a dragged box snaps to a nearby box's edge or middle, and says where the guide goes", () => {
  const title = { x1: 0, y1: 0, x2: 400, y2: 60 }, word = { x1: 500, y1: 100, x2: 600, y2: 140 };
  const r = snap(word, [title], 0, -97, 6); // top within 3 of the title's top: snaps to 0
  assert.equal(r.dy, -100);
  assert.deepEqual(r.guides.find((g) => g.y !== undefined), { y: 0, from: 0, to: 600 });
  const left = snap(word, [title], -497, 50, 6); // left edge near 0
  assert.equal(left.dx, -500);
  const far = snap(word, [title], 0, 0, 6); // nothing within reach: no snap, no guide
  assert.deepEqual(far, { dx: 0, dy: 0, guides: [] });
  const mid = snap(word, [title], 0, -88, 6); // middles: 30 vs 120-88=32
  assert.equal(mid.dy, -90);
});
