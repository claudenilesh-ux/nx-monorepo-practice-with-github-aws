// Whiteboard element model self-check. Run: npm run check
import assert from "node:assert/strict";
import { playBoard } from "./board";
import { SAMPLES } from "./samples";
import { DEFAULT, FONTS, drawEl, fitPoints, fontWeight, fromShot, hit, inkSize, pathRuns, pick, resize, shiftEnds, type El } from "./elements";

test('draw checks', async () => {
  const el = (o: Partial<El>): El => ({ ...DEFAULT, id: "x", type: "rect", x: 0, y: 0, w: 100, h: 50, seed: 1, ...o });

  // path parsing: absolute, relative and closed subpaths
  assert.deepEqual(pathRuns("M0 0 L10 0 l0 10 Z M5 5 h3"), [[[0, 0], [10, 0], [10, 10], [0, 0]], [[5, 5], [8, 5]]]);

  // lines: the box follows the points; a near miss hits, a far one does not
  const line = fitPoints(el({ type: "arrow", x: 10, y: 10, points: [[0, 0], [100, 40]] }));
  assert.deepEqual([line.x, line.y, line.w, line.h], [10, 10, 100, 40]);
  assert.ok(hit(line, [60, 30]) && !hit(line, [60, 5]));
  assert.equal(pick([el({ id: "a" }), el({ id: "b", x: 50 })], [70, 20])?.id, "b", "topmost wins");

  // resize: shapes stretch, pictures keep their shape
  assert.deepEqual(resize(el({}), 0, 0, 200, 100).points, undefined);
  const pic = resize(el({ type: "path", d: "M0 0 h10", tx: 50, ty: 25, s: 1 }), 0, 0, 200, 300);
  assert.equal(pic.s, 2); assert.equal(pic.h, 100);

  // every lesson style converts into editable elements: cards, arrows, every word
  for (const [id, board] of Object.entries(SAMPLES)) for (const shot of playBoard(board).shots) {
    const els = fromShot(shot), words = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].flatMap((i) => i.parts).filter((p) => p.text !== undefined).length;
    assert.equal(els.filter((e) => e.type === "text").length, words, `${id}: every word becomes text`);
    assert.ok(id === "codereel" || id === "creative" || els.some((e) => e.type === "rect"), `${id}: cards become rectangles`); // reel scenes can be words only
    assert.ok(els.every((e) => Number.isFinite(e.x + e.y + e.w + e.h)), `${id}: boxes are numbers`);
    for (const a of els.filter((e) => e.type === "arrow")) assert.ok(a.points!.length >= 2 && a.w + a.h > 10, `${id}: arrows keep their route`);
    assert.equal(new Set(els.map((e) => e.id)).size, els.length, `${id}: ids are unique`);
    for (const t of els.filter((e) => e.type === "text" && e.group)) assert.ok(els.some((c) => c.type === "rect" && c.group === t.group), `${id}: words are grouped with their card`);
  }
  { // Kafka: the broker's title and number cells move with it
    const els = fromShot(playBoard(SAMPLES.whiteboard).shots[0]), card = els.find((e) => e.type === "text" && e.text === "DNS lookup");
    assert.ok(card?.group && els.filter((e) => e.group === card.group).some((e) => e.type === "rect"), "card title moves with its card");
  }
  // tied arrows: converted arrows know their cards; moving an end keeps a square bend square
  {
    const els = fromShot(playBoard(SAMPLES.whiteboard).shots[0]), a = els.find((e) => e.type === "arrow")!;
    assert.ok(a.start && a.end && els.some((e) => e.id === a.start && e.type === "rect"), "arrow ends are tied to cards");
  }
  const elbow = shiftEnds(el({ type: "arrow", x: 0, y: 0, points: [[0, 0], [0, 50], [100, 50], [100, 80]] }), false, true, 30, 10);
  assert.deepEqual(elbow.points!.map(([px, py]) => [px + elbow.x, py + elbow.y]), [[0, 0], [0, 50], [130, 50], [130, 90]]);
  // pen ink: one filled shape plus two round caps; a wide stroke is hit across its width
  const fills: string[] = [];
  const fake = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => k in o ? o[k] : (...a: unknown[]) => { if (k === "fill") fills.push(String(o.fillStyle)); return { width: 1 }; }, set: (o, k: string, v) => { o[k] = v; return true; } });
  const stroke = el({ type: "draw", x: 0, y: 0, width: 4, stroke: "#e03131", points: Array.from({ length: 20 }, (_, i) => [i * 5, Math.sin(i / 3) * 20] as [number, number]) });
  drawEl(fake as never, stroke, { fonts: Object.fromEntries(FONTS.map(([f]) => [f, f])) as never, path: () => null });
  assert.deepEqual(fills, ["#e03131", "#e03131", "#e03131"], "ink is filled, with round caps");
  assert.ok(hit(stroke, [50, Math.sin(10 / 3) * 20 + inkSize(4) / 2 - 1], 0), "the thick ink is hit across its width");
  assert.equal(new Set(FONTS.map(([f]) => f)).size, 7, "seven fonts, no repeats");
  assert.equal(fontWeight("sans"), 700);
  console.log("draw checks passed");

  // text never runs past its box: fillText gets the box width as maxWidth (a wider real font squeezes, not overflows)
  {
    const calls: (number | undefined)[] = [];
    const surf = new Proxy({}, { get: (_, k) => k === "fillText" ? (_t: string, _x: number, _y: number, m?: number) => calls.push(m) : k === "measureText" ? () => ({ width: 0 }) : () => undefined, set: () => true }) as Parameters<typeof drawEl>[0];
    drawEl(surf, el({ type: "text", text: "Key idea: AI is everywhere it is deployed intelligence", w: 400, h: 30 }), { fonts: FONTS, path: (d) => d });
    assert.deepEqual(calls, [400], "footer-like text is capped to its box width");
  }
  console.log("text maxWidth: ok");
});
