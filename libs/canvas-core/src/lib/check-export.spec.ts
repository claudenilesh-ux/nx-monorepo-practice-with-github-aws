// Export requests in the chat: what the learner asked for, and that the AI is never asked.
import assert from "node:assert/strict";
import { parseExport, refineExport, type ExportAsk } from "./exportAsk";
import { Session } from "./session";

test('export checks', async () => {
  const p = (t: string) => parseExport(t);
  assert.deepEqual(p("Please export it as MP4 for reels 16:9 aspect ratio. in 720p"), { kind: "mp4", width: 1280, height: 720, fps: 30, quality: "high", captions: true, watermark: true, ratio: [16, 9], res: 720 }, "an explicit ratio beats 'reels'");
  assert.deepEqual([p("export as mp4 4K 60fps")?.width, p("export as mp4 4K 60fps")?.height, p("export as mp4 4K 60fps")?.fps], [3840, 2160, 60]);
  assert.deepEqual([p("export a reel")?.width, p("export a reel")?.height], [1080, 1920]);
  assert.deepEqual([p("render video 9:16 4k")?.width, p("render video 9:16 4k")?.height], [2160, 3840]);
  assert.deepEqual([p("export video 1000x1001")?.width, p("export video 1000x1001")?.height], [1000, 1002], "exact sizes, even");
  assert.equal(p("save as PDF")?.kind, "pdf");
  assert.equal(p("download png")?.kind, "png");
  assert.equal(p("export as jpeg")?.kind, "jpg");
  assert.equal(p("download a picture")?.kind, "png");
  assert.equal(p("export mp4 without watermark and no captions")?.watermark, false);
  assert.equal(p("export mp4 without watermark and no captions")?.captions, false);
  assert.equal(p("export mp4 with voice-over by daniel")?.voice, "daniel");
  assert.equal(p("export mp4 with no voice")?.voice, undefined);
  for (const lesson of ["How does a CDN work?", "How do I export a PDF from Word?", "Explain video codecs", "Draw a picture of the water cycle", "What is MP4?"])
    assert.equal(p(lesson), undefined, `a lesson, not an export: ${lesson}`);

  // tweaks to the last export: only what was said changes
  const first = p("export as mp4 9:16 720p without subtitles")!, r = (t: string, last: ExportAsk = first) => refineExport(t, last);
  assert.equal(first.captions, false);
  assert.deepEqual([r("add subtitles")?.captions, r("add subtitles")?.width, r("add subtitles")?.height], [true, 720, 1280], "subtitles back on, same size");
  assert.deepEqual([r("make it 4K 60fps")?.width, r("make it 4K 60fps")?.height, r("make it 4K 60fps")?.fps, r("make it 4K 60fps")?.captions], [2160, 3840, 60, false], "4K keeps the shape");
  assert.deepEqual([r("change it to 16:9")?.width, r("change it to 16:9")?.height], [1280, 720]);
  assert.equal(r("remove the watermark")?.watermark, false);
  assert.equal(r("make it a pdf")?.kind, "pdf");
  assert.ok(r("regenerate it"), "again with the same settings");
  for (const lesson of ["Make it simpler", "Add a box for caching", "Show the trade-offs with a picture", "How do subtitles work?", "What about 4K TVs?"])
    assert.equal(r(lesson), undefined, `a lesson change, not an export: ${lesson}`);

  // the session: an export never calls the AI (the full export runs in the browser)
  let fetched = 0;
  const s = new Session({ endpoint: "/x", fetch: (async () => { fetched++; throw new Error("no AI"); }) as typeof fetch,
    exporter: async () => ({ text: "Saved it." }) });
  await s.ask("export as mp4");
  assert.equal(fetched, 0, "an export never calls the AI");
  assert.match(s.messages.at(-1)!.text, /no lesson to export/, "nothing to export yet");
  const t = new Session({ endpoint: "/x", fetch: (async () => { fetched++; throw new Error("no AI"); }) as typeof fetch });
  await t.ask("export as mp4");
  assert.equal(fetched, 0, "without an exporter (Archloom V2 until UI-17) no AI call is made");
  assert.equal(t.messages.at(-1)?.text, "Export is not available yet.");
  assert.equal(t.busy, false);
  console.log("export checks passed");
});
