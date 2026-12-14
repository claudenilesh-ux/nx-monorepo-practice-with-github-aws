// V2.03C-U2: the web exporter takes a lesson as drawn on the canvas (CanvasSession's film), and lays it out again
// only for an explicitly asked, offered Fit to video. A still (PNG) is made from the drawn film; no AI call, no write.
import assert from "node:assert/strict";
import { compileLesson, filmOf, KAFKA, type CanvasDocument, type DrawnLesson, type ExportAsk, type Font } from "@nx-learning/canvas-core";
import { webExporter } from "./exporter";

// the browser APIs a still needs, as no-ops: a 2D context that accepts any call, canvases that make empty blobs
const ctx: object = new Proxy({}, { get: (_t, k) => (k === "measureText" ? () => ({ width: 10 }) : () => ctx), set: () => true }); // gradients and patterns are the context again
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
