// Spotlight stage colours (split from the board checks, which live in canvas-core).
import assert from "node:assert/strict";
import { DEFAULT, type El } from "@nx-learning/canvas-core";
import { paint, stageColors } from "./frame";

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

test("U5 F6: on a dark desk the default dark ink is drawn light; on a lesson page and on a light desk it is kept", () => {
  const painted = (els: El[], canvas: string) => { // the stroke colours set while painting, on a context that accepts every call
    const strokes: string[] = [];
    const ctx: unknown = new Proxy(function () { /* any canvas call */ }, { get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : ctx), apply: () => ctx, set: (_t, key, value) => { if (key === "strokeStyle") strokes.push(value); return true; } });
    paint(ctx as CanvasRenderingContext2D, [{ x: 0, y: 0, w: 400, h: 300 }], els, { x: 0, y: 0, z: 1 }, 2000, 2000, 1, { fonts: {} as never, path: () => ({}) }, () => 0, 10, { canvas, dot: "#222222", edge: "#333333" });
    return strokes;
  };
  const rect = (x: number, y: number): El => ({ ...DEFAULT, id: `r${x}`, type: "rect", seed: 1, x, y, w: 100, h: 50 });
  const desk = rect(-500, -500), page = rect(10, 10);
  assert.ok(painted([desk], "#0d0d0d").includes("#f5f5f5") && !painted([desk], "#0d0d0d").includes(DEFAULT.stroke), "dark desk: light ink");
  assert.ok(painted([page], "#0d0d0d").includes(DEFAULT.stroke), "on a lesson page: its own ink");
  assert.ok(painted([desk], "#ffffff").includes(DEFAULT.stroke) && !painted([desk], "#ffffff").includes("#f5f5f5"), "light desk: unchanged");
});
