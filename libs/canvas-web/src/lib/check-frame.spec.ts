// Spotlight stage colours (split from the board checks, which live in canvas-core).
import assert from "node:assert/strict";
import { stageColors } from "./frame";

test('stage colours are soft and keep the accent hue', () => {
  // the stage is soft (no loud colour) and stays near the accent's hue; a grey accent gives a grey stage
  for (const accent of ["#3b6fd8", "#d9480f", "#e5383b", "#16a34a", "#000000"]) for (const c of stageColors(accent)) {
    const [h, s, l] = c.match(/[\d.]+/g)!.map(Number);
    assert.ok(s <= 70 && l >= 82 && l <= 97, `${accent} -> ${c}: soft`);
    if (accent === "#000000") assert.equal(s, 0, "grey stays grey"); else void h;
  }
  const [h0] = stageColors("#d9480f")[4].match(/[\d.]+/g)!.map(Number);
  assert.ok(Math.abs(h0 - 17) < 2, "the main blob keeps the accent's hue");
});
