// V2.03C-U2: the web exporter takes a lesson as drawn on the canvas (CanvasSession's film), and lays it out again
// only for an explicitly asked, offered Fit to video. A still (PNG) is made from the drawn film; no AI call, no write.
import assert from "node:assert/strict";
import { compileLesson, drawnFilm, filmOf, KAFKA, type CanvasDocument, type CanvasDocument2, type DrawnLesson, type ExportAsk, type Font } from "@nx-learning/canvas-core";
import { webExporter } from "./exporter";

// the browser APIs a still needs, as no-ops: a 2D context that accepts any call, canvases that make empty blobs
const calls: string[] = []; // what was called on it, in order
const ctx: object = new Proxy({}, { get: (_t, k) => (calls.push(String(k)), k === "measureText" ? () => ({ width: 10 }) : () => ctx), set: () => true }); // gradients and patterns are the context again
const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, toBlob: (done: (b: Blob) => void) => done(new Blob(["x"])) });
Object.assign(globalThis, { document: { fonts: { ready: Promise.resolve() }, createElement: canvas }, Path2D: class {} });

test("export as drawn: a still is made from the lesson's drawn film; no network, the document is not written", async () => {
  const { steps, ...board } = KAFKA, c = compileLesson({ key: "k", header: { board }, steps: steps as unknown[] });
  assert.ok(c.ok);
  const doc: CanvasDocument = { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] }, before = JSON.stringify(doc);
  let drawn = 0;
  const lesson: DrawnLesson = { title: "Kafka", film: (speech) => { drawn++; const f = filmOf(doc, "k", speech); assert.ok(f); return f; } };
  const fonts = Object.fromEntries(["hand", "sans", "code", "codebold", "serif", "italic", "rounded", "marker", "display"].map((f) => [f, "serif"])) as Record<Font, string>;
  const send = (async () => { throw new Error("no network in an export"); }) as unknown as typeof fetch;
  const ask: ExportAsk = { kind: "png", width: 1080, height: 1080, fps: 30, quality: "high", captions: false, watermark: false, ratio: [1, 1], res: 1080 };
  const out = await webExporter(fonts, "/api/speech", send)(lesson, ask, () => undefined, new AbortController().signal);
  assert.equal(drawn, 1, "the still is drawn from the lesson's film as drawn");
  assert.match(out.text, /PNG is ready/);
  assert.equal(JSON.stringify(doc), before, "the document is not written");
});

test("a canvas download (V3.03 D1) draws its shapes: the picture is not the empty page they start from", async () => {
  const rect = { id: "a", type: "rect", x: 0, y: 0, w: 100, h: 60, seed: 1, stroke: "#1e1e1e", fill: "transparent", width: 2, dash: "solid", rough: 1, round: true, opacity: 100 };
  const wave = { ...rect, id: "b", type: "anim", x: 200, w: 228, h: 164, anim: { kind: "wave", label: "Sound" } };
  const doc = { format: 2, elements: [rect, wave], frames: [], lessons: [] } as unknown as CanvasDocument2;
  const fonts = Object.fromEntries(["hand", "sans", "code"].map((f) => [f, "serif"])) as Record<Font, string>;
  const count = async (ids: string[] | undefined, kind: "png" | "pdf") => {
    const ask: ExportAsk = { kind, width: 1080, height: 1080, fps: 30, quality: "high", captions: false, watermark: false, ratio: [1, 1], res: 1080 };
    calls.length = 0;
    await webExporter(fonts, "")({ title: "Board", film: () => { const f = drawnFilm(doc, "Board", ids); assert.ok(f); return f; } }, ask, () => undefined, new AbortController().signal);
    return calls.filter((c) => c === "stroke" || c === "fill" || c === "fillText").length; // the empty page itself is only fillRect
  };
  for (const kind of ["png", "pdf"] as const) for (const ids of [undefined, ["a"], ["b"]]) assert.ok((await count(ids, kind)) > 0, `${kind} of ${ids ?? "the whole canvas"} is empty`);
});
