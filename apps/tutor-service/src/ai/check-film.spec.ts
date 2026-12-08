// Video timeline self-check: a lesson becomes a film with exact timing (reading pace, or the spoken clips' lengths),
// shapes appear with their step, the camera visits each step and ends on the whole lesson; the speech route checks input.
// Run: npm run check
import assert from "node:assert/strict";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { clipAt, film, lookAt, readSeconds } from "../../../../libs/canvas-core/src";
import { handleSpeech } from "./speech";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { BEFORE_AFTER } from "../../../../libs/canvas-core/src";

test('film checks', async () => {
  const { steps, ...board } = BEFORE_AFTER, src = { title: board.title, header: { board }, steps };
  const f = film(src);
  assert.equal(f.clips.length, steps.length, "one clip per sentence (each sample step is one sentence)");
  f.clips.forEach((c, i) => {
    assert.ok(Math.abs(c.end - c.start - readSeconds(c.text)) < 1e-9, "not spoken: reading pace");
    if (i) assert.ok(c.start >= f.clips[i - 1].end, "sentences never overlap");
  });
  assert.ok(f.duration > f.clips.at(-1)!.end, "the film ends on a held look at the whole lesson");
  // a beginner step: four sentences of the script keep all four as captions, read at about 140 words a minute
  const script = "Imagine you ask a chatbot about your company's private documents. But there is a problem. The AI was never trained on that data. This is where RAG comes in, and it changes everything.";
  const beginner = film({ title: "t", header: { board: { style: "whiteboard", title: "t" } }, steps: [{ say: script, add: [{ id: "a", type: "box", at: 0, title: "Chatbot" }] }] });
  assert.equal(beginner.clips.length, 4, "every sentence of a long step is kept");
  const wpm = (script.split(/\s+/).length / (beginner.clips.at(-1)!.end - beginner.clips[0].start)) * 60;
  assert.ok(wpm > 110 && wpm < 160, `slow beginner pace (${wpm.toFixed(0)} words a minute)`);
  assert.ok(f.els.length > 10 && f.els.every((e) => f.born.has(e.id)), "every shape has an appearance time");
  assert.ok([...f.born.values()].every((b) => b >= 0 && b < f.duration));
  // shapes of a step appear when its first sentence starts, never before
  const firstCard = f.els.find((e) => e.type === "text" && e.text === "Question")!;
  assert.ok(Math.abs(f.born.get(firstCard.id)! - f.clips[0].start) < 0.5, "the first card appears with the first sentence");
  const lastCard = f.els.find((e) => e.type === "text" && e.text?.startsWith("Fresh facts"))!;
  assert.ok(f.born.get(lastCard.id)! >= f.clips.at(-1)!.start - 1e-9, "the last list appears with the last sentence");
  // spoken: clip lengths follow the audio
  const spoken = film(src, (text) => text.length / 10);
  spoken.clips.forEach((c) => assert.ok(Math.abs(c.end - c.start - c.text.length / 10) < 1e-9));
  // camera: never zooms or crops, always a whole page; a lesson that opens a second page slides to it
  const { paper: _, wash: _w, ...page0 } = f.pages[0];
  for (let t = 0; t <= f.duration; t += 0.5) assert.deepEqual(lookAt(f, t), page0, `one page, held still (${t}s)`);
  const long = film({ title: "Big", header: { board: { style: "whiteboard", title: "Big", subtitle: "x" } }, steps: Array.from({ length: 11 }, (_, i) => ({ say: `Card ${i}.`, add: [{ id: `c${i}`, type: "box", at: i, title: `Card ${i}` }] })) });
  assert.equal(long.pages.length, 2, "nine slots (three rows), then a second page");
  const { paper: _p, wash: _lw, ...last } = long.pages[1];
  assert.deepEqual(lookAt(long, long.duration), last, "ends on the last page, whole");
  for (let t = 0; t < long.duration; t += 0.05) { const a = lookAt(long, t), b = lookAt(long, t + 0.05); assert.ok(Math.abs(a.x - b.x) < 200 && a.w === b.w && a.h === b.h, `a smooth slide, no zoom, at ${t.toFixed(2)}s`); }
  assert.equal(clipAt(f, f.clips[0].start + 0.1)?.text, f.clips[0].text, "captions follow the sentence being said");
  assert.equal(clipAt(f, 0.01), undefined, "no caption before the first sentence");
  // two exports of the same lesson are the same film (frame-exact, repeatable)
  assert.deepEqual(JSON.stringify([...film(src).born]), JSON.stringify([...f.born]));

  // a sentence repeated back to back (models do this) is said once
  const twice = film({ ...src, steps: [...steps, { say: steps.at(-1)!.say, add: [{ type: "footer", text: "Key." }] }] });
  assert.equal(twice.clips.length, steps.length);

  // motion design on scene pages: entrances end exactly at rest, the spring overshoots once, numbers roll up in format
  {
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { spring, countText, countable, fromShot } = await import("../../../../libs/canvas-core/src");
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { sceneAt, isScene } = await import("../../../../libs/canvas-core/src");
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { startBoard } = await import("../../../../libs/canvas-core/src");
    assert.equal(spring(0), 0); assert.equal(spring(1), 1);
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => spring(i / 100)));
    assert.ok(peak > 1.05 && peak < 1.25, `one soft overshoot (${peak.toFixed(3)})`);
    assert.equal(countText("384,400 km", 1), "384,400 km");
    assert.match(countText("384,400 km", 0.5), /^\d{3},\d{3} km$/, "keeps commas and the unit");
    assert.equal(countText("3.5 GB", 0), "0.0 GB", "keeps decimals");
    assert.equal(countText("$12", 0), "$0", "keeps what comes first");
    assert.ok(countable("384,400") && countable("2.5x") && !countable("1/4") && !countable("3 steps") && !countable("Moon"));
    const lit = startBoard({ board: { style: "spotlight", title: "Moon", subtitle: "our neighbour" } });
    lit.add({ say: "Far.", add: [{ id: "a", type: "stat", at: 0, value: "384,400 km", label: "from Earth" }] });
    const els = fromShot(lit.shots[0], "p0-"), by = (t: string) => els.find((e) => e.text === t)!;
    assert.equal(by("384,400").enter, "count", "a big number rolls up");
    assert.equal(by("our neighbour").enter, "blur", "the italic subtitle comes into focus");
    assert.equal(by("Moon").enter, "rise");
    assert.ok(els.some((e) => e.type === "rect" && e.enter === "pop"), "the card pops");
    assert.ok(fromShot(startBoard({ board: { style: "whiteboard", title: "W" } }).shots[0]).every((e) => !e.enter), "whiteboard keeps the calm fade");
    // scenes change in place (no slide): the old page fades as the new one settles; other pages still slide
    const moon = film({ title: "Moon", header: { board: { style: "spotlight", title: "Moon" } }, steps: [{ say: "Far.", add: [{ id: "a", type: "stat", at: 0, value: "384k" }] }, { say: "Big.", add: [{ id: "b", type: "stat", at: 0, value: "3474" }] }] });
    assert.ok(moon.pages.length === 2 && moon.pages.every(isScene));
    const at = moon.shots[1].at, mid = sceneAt(moon, at + 0.4);
    assert.deepEqual([mid.from, mid.to], [0, 1]); assert.ok(mid.k > 0.4 && mid.k < 0.6);
    assert.deepEqual(lookAt(moon, at + 0.4), moon.shots[1].rect, "no camera slide between scenes");
    assert.deepEqual(sceneAt(moon, at + 2), { to: 1, k: 1 });
    for (let x = 0; x < long.duration; x += 0.1) assert.equal(sceneAt(long, x).from, undefined, "whiteboard pages are not scenes");
    // moving type: a Spotlight title is an editorial headline, one element per word on one baseline, coming in word by word
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { headline, advance, BOLD_W, ITALIC_W } = await import("../../../../libs/canvas-core/src");
    const words = headline("the reel and my recording", 40, 66, 56, 820).map((i) => ({ ...i.parts[0], x: i.x }));
    assert.deepEqual(words.map((w) => w.serif ? "i" : "H"), ["i", "H", "i", "i", "H"], "small words italic, the rest heavy");
    assert.ok(words.every((w, i) => !i || w.x > words[i - 1].x), "left to right");
    assert.equal(new Set(words.map((w) => w.color)).size, 2, "one accent word");
    assert.equal(words.findIndex((w) => w.color !== words[0].color), 4, "the last key word is the accent");
    const tight = headline("Photosynthesis transforms sunlight into chemical energy", 40, 66, 56, 400).map((i) => i.x + advance(i.parts[0].text!, i.parts[0].serif ? ITALIC_W : BOLD_W) * i.parts[0].size!);
    assert.ok(Math.max(...tight) <= 441, "shrinks to fit");
    const head = fromShot(lit.shots[0], "p0-").filter((e) => e.font === "sans" && e.size! > 40);
    assert.ok(head.length >= 1 && head.every((e) => e.enter === "rise"), "headline words rise");
    const moonHead = moon.els.filter((e) => e.y < 100 && e.enter), times = moonHead.map((e) => moon.born.get(e.id)!);
    assert.ok(new Set(times).size === times.length && times.every((x, i) => !i || x > times[i - 1]), "header words come in one after another");
    // typing: letter by letter behind a caret, whole at the end; code lines on scene pages type out
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { typed, enterSeconds } = await import("../../../../libs/canvas-core/src");
    assert.equal(typed("npm run dev", 0.5), "npm r▍"); assert.equal(typed("npm run dev", 1), "npm run dev");
    assert.ok(enterSeconds({ enter: "type", text: "x".repeat(200) } as never) === 1.5 && enterSeconds({ enter: "type", text: "ls" } as never) === 0.3);
    const coded = startBoard({ board: { style: "spotlight", title: "Run it" } });
    coded.add({ say: "Run it.", add: [{ id: "c", type: "code", at: 0, lang: "sh", lines: ["npm install", "npm run dev"] }] });
    assert.ok(fromShot(coded.shots[0]).some((e) => e.enter === "type"), "code lines type out");
    const codeFilm = film({ title: "Run", header: { board: { style: "spotlight", title: "Run it" } }, steps: [{ say: "Run it.", add: [{ id: "c", type: "code", at: 0, lang: "sh", lines: ["npm install", "npm run dev"] }] }] });
    const lines2 = codeFilm.els.filter((e) => e.enter === "type").map((e) => [codeFilm.born.get(e.id)!, enterSeconds(e)]);
    assert.ok(lines2.length >= 2 && lines2.every(([b], i) => !i || b >= lines2[i - 1][0] + lines2[i - 1][1] - 1e-9), "typed lines go one after another");
  }

  // the speech route
  process.env.LLM_API_KEY = "test";
  let sent: Record<string, unknown> = {};
  const post = (body: unknown) => handleSpeech(new Request("http://x/api/speech", { method: "POST", body: JSON.stringify(body) }));
  globalThis.fetch = (async (_url: string, init: { body: string }) => { sent = JSON.parse(init.body); return new Response(new Uint8Array([82, 73, 70, 70]), { headers: { "content-type": "audio/wav" } }); }) as unknown as typeof fetch;
  assert.equal((await post({ text: "" })).status, 400);
  assert.equal((await post({ text: "x".repeat(201) })).status, 400, "the voice model takes at most 200 characters");
  const ok = await post({ text: "Hello there.", voice: "nobody" });
  assert.equal(ok.headers.get("content-type"), "audio/wav");
  assert.equal(sent.voice, "hannah", "unknown voices fall back to the default");
  assert.equal(sent.response_format, "wav");
  globalThis.fetch = (async () => Response.json({ error: { code: "model_terms_required" } }, { status: 400 })) as unknown as typeof fetch;
  const locked = await post({ text: "Hello." });
  assert.equal(locked.status, 403);
  assert.match((await locked.json()).error, /accept the voice model's terms/);
  console.log("film checks passed");

  // PDF stills: every xref offset points at its object, startxref at the table, one page per picture
  {
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { pdf } = await import("../../../../libs/canvas-core/src");
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const bytes = pdf([{ jpeg, px: 1800, py: 1360, w: 900, h: 680 }, { jpeg, px: 1800, py: 2200, w: 900, h: 1100 }]);
    const text = new TextDecoder("latin1").decode(bytes);
    assert.ok(text.startsWith("%PDF-1.4") && text.trimEnd().endsWith("%%EOF"));
    assert.match(text, /\/Count 2 /);
    assert.match(text, /\/MediaBox \[0 0 900 1100\]/);
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    assert.ok(text.startsWith("xref", xref), "startxref points at the table");
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    assert.equal(offsets.length, 8);
    offsets.forEach((o, i) => assert.ok(text.startsWith(`${i + 1} 0 obj`, o), `object ${i + 1} is where the table says`));
    console.log("pdf checks passed");
  }
});
