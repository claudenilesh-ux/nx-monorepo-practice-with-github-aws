// The icon studio: primitives become valid drawings, the studio prompt's own examples pass, a thin drawing is asked for again,
// and the lesson stream puts each step's pictures in place without changing the order of its lines.
import assert from "node:assert/strict";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { channels, cleanPic, primitive } from "../../../../libs/canvas-core/src";
import { STUDIO, STUDIO_TIME, drawIcons, wakeStudio } from "./studio";
import { acted, meant } from "./meant";
import { dye, faults, readyFor, readyIn, withEmoji } from "./emoji";

// every shape kind gives a path the board accepts

// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { compose } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { LOOP, VERBS, pose, type Move } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { fromShot, drawEl } from "../../../../libs/canvas-core/src";

test('studio checks', async () => {
  assert.match(primitive({ s: "circle", x: 50, y: 50, r: 20 }), /^M30 50 A20 20 0 1 0 70 50 A20 20 0 1 0 30 50 Z$/);
  assert.equal(primitive({ s: "circle", x: 50, y: 50, r: 0 }), "", "no radius, no shape");
  assert.match(primitive({ s: "rect", x: 10, y: 10, w: 30, h: 20, r: 4 }), /^M14 10 H36 Q40 10 40 14/);
  assert.equal(primitive({ s: "rect", x: 10, y: 10, w: 20, h: 20, rot: 90 }), "M30 10 L30 30 L10 30 L10 10 Z", "a turned rect is a polygon");
  assert.equal(primitive({ s: "poly", pts: [[0, 0], [10, 0]] }), "", "a polygon needs three points");
  assert.match(primitive({ s: "line", pts: [[10, 10], [50, 0], [90, 10]], curve: true }), /^M10 10 Q50 0 70 5 L90 10$/);

  // the composer: parts say where they sit, code places them
  {
    const out = compose([{ id: "b", s: "circle", w: 80, fill: "#e0a458", at: "center" }, { s: "circle", w: 10, fill: "#b8322a", at: "scatter:b", n: 6 }, { s: "tri", w: 8, h: 12, at: "ring:b out", n: 4 }, { s: "circle", w: 9, at: "in:missing" }, { s: "circle", x: 20, y: 20, r: 5 }]);
    assert.equal(out.length, 1 + 6 + 4 + 1, "base, six scattered, four around, and the already-placed one; a part of an unknown parent is skipped");
    const dots = out.slice(1, 7) as { x: number; y: number }[];
    assert.ok(dots.every((d) => Math.hypot(d.x - 50, d.y - 50) < 40 - 5), "scattered parts sit inside their parent");
    assert.equal(new Set(dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`)).size, 6, "and apart from each other");
    assert.ok(compose([{ id: "w", s: "wedge", w: 80, span: 56, at: "center" }, { s: "circle", w: 8, at: "scatter:w", n: 3 }]).length === 4, "a wedge is one polygon, and takes toppings");
    // a real answer (gemini-4-hydrogen, 2026-12-23): petals listed before the flower's centre, so they lie behind it; they were dropped
    const petal = { id: "petal", s: "ellipse", w: 16, h: 10, fill: "#ff8fa3", n: 6, at: "ring:center out" }, core = { id: "center", s: "circle", w: 20, fill: "#f4b942", at: "bottom-left" };
    const flower = compose([petal, core]) as { x: number; y: number; fill: string }[];
    assert.deepEqual(flower.map((p) => p.fill), [...Array(6).fill("#ff8fa3"), "#f4b942"], "a part may sit on one listed after it, and is still drawn behind it");
    assert.ok(flower.slice(0, 6).every((p) => { const d = Math.hypot(p.x - flower[6].x, p.y - flower[6].y); return d > 8 && d < 25; }), "the petals stand round their own centre, not the canvas's");
    const flow = (compose([{ id: "drop", s: "circle", w: 4, move: "flow from:a to:z" }, { id: "a", s: "rect", w: 10, at: "left" }, { id: "z", s: "rect", w: 10, at: "right" }])[0].move ?? {}) as { dx?: number };
    assert.ok(flow.dx! > 30, "a flow finds parts listed after it");
    assert.equal(compose([{ id: "a", s: "circle", w: 9, at: "in:b" }, { id: "b", s: "circle", w: 9, at: "in:a" }, core]).length, 1, "two parts waiting for each other are skipped, the rest is drawn");
    assert.deepEqual(compose("nope"), [], "junk gives nothing");
    assert.ok(cleanPic([{ id: "a", s: "circle", w: 70, fill: "#e8c58a", at: "center" }, { s: "circle", w: 12, fill: "#c0392b", at: "scatter:a", n: 5 }])?.length === 6, "a composition becomes a picture");
  }

  // the things a card names, as ready pictures: the illustrator is told of them, and asked again when it builds one from blocks
  {
    assert.deepEqual(readyFor("a suitcase under a red scanner beam"), ["🧳 luggage"]);
    assert.deepEqual(readyFor("a bee flying to the hive with an umbrella"), ["🐝 honeybee", "☂ umbrella"], "a verb (to fly) names nothing");
    assert.deepEqual(readyFor("suitcases rolling onto the plane"), ["✈ airplane"]);
    assert.deepEqual(readyFor("a vintage manual coffee grinder with dark beans"), [], "a coffee grinder is no cup of coffee");
    assert.deepEqual(readyIn("a vintage manual coffee grinder with dark beans pouring out"), ["🫘 beans"], "but its beans can be shown");
    assert.deepEqual(readyIn("a suitcase on a belt with a key"), readyFor("a suitcase on a belt with a key"));
    assert.deepEqual(readyFor("a turnstile letting people through"), []);
    const block = [{ id: "bag", s: "rect", w: 60, fill: "#334455", at: "center" }], ready = readyFor("a suitcase on a belt");
    assert.match(faults(block, ready).join(" "), /ready picture \(🧳 luggage\)/);
    assert.deepEqual(faults([{ s: "emoji", of: "🧳", w: 60, at: "center" }], ready), []);
    assert.deepEqual(faults([{ ...block[0], move: "fill" }], ready), [], "a level has to be drawn");
  }

  // green coffee beans are green: the library has them in brown only
  {
    const beans = [{ s: "emoji", of: "🫘", w: 50, at: "center" }], fills = (words: string) => withEmoji(compose(dye(beans, words))).map((p) => channels(String(p.fill)));
    assert.ok(fills("a rack of green coffee beans").every(([r, g, b]) => g >= r && g >= b) && new Set(fills("green beans").map(String)).size > 1, "dyed, still shaded");
    assert.deepEqual(fills("dark beans on a green rack"), fills("beans"), "another thing's colour changes nothing");
  }

  // seen live: a story about a suitcase drew parcels. What the words never name becomes what they do name
  {
    const step = (say: string, item: object) => JSON.stringify({ say, add: [{ id: "a", type: "scene", head: "Scanned", ...item }] }), of = (line: string) => JSON.parse(line).add[0], TITLE = "How your suitcase flies";
    assert.equal(of(meant(step("Lasers read the tag on every bag.", { idea: "a laser beam scanning a moving box" }), TITLE)).idea, "a laser beam scanning a suitcase");
    assert.deepEqual(of(meant(step("A worker tags the bag.", { stage: { place: "airport", who: [{ as: "Leo", holds: "parcel" }], props: ["parcel", "desk"] } }), TITLE)).stage, { place: "airport", who: [{ as: "Leo", holds: "suitcase" }], props: ["suitcase", "desk"] });
    assert.deepEqual(of(meant(step("Leo waits.", { stage: { who: [{ as: "Leo", holds: "parcel" }], props: ["parcel"] } }), "Why we sleep")).stage, { who: [{ as: "Leo" }], props: [] });
    assert.equal(of(meant(step("Heat turns them brown.", {}), "Coffee")).idea, "Scanned", "a scene of words only is drawn from its headline");
    // V3.07: what no library picture shows clearly is acted out beside a drawing of the thing
    const told = () => ({ cast: [{ as: "Pip", is: "robot" }], place: "home" }), props = (say: string, idea: string) => (of(acted(step(say, { idea }), told())).stage as { props?: string[] } | undefined)?.props;
    assert.deepEqual(props("It builds a digital map.", "a glowing blue floor plan appearing on a screen"), ["floorplan"]);
    assert.deepEqual(props("It uses a spinning laser on top.", "a light beam scanning a dark room"), ["laser"]);
    assert.deepEqual(props("If it hits a shoe or nears stairs, it turns away.", "a little robot turning away from a stray shoe"), ["shoe"], "one thing, the one the picture is about");
    assert.equal(of(acted(step("A bee lands.", { idea: "a sunflower" }), told())).idea, "a sunflower", "a clear picture of its own is kept");
    for (const same of [step("The courier brings it.", { idea: "a box on a bike" }), "{broken box", '{"type":"footer","text":"box"}']) assert.equal(meant(same, "How your suitcase flies"), same);
  }

  // motion: parts name a verb, the composer ties it to every shape the part became, the board keeps it, the renderer poses it
  {
    const hourglass = [{ id: "glass", s: "rect", w: 50, h: 80, r: 10, fill: "#cfe3f5", at: "center" }, { id: "top", s: "tri", w: 36, h: 26, rot: 180, fill: "#e8a23a", at: "in:glass top", move: "drain" },
      { id: "bot", s: "tri", w: 36, h: 26, fill: "#e8a23a", at: "in:glass bottom", move: "fill" }, { s: "circle", w: 3, fill: "#c98a2b", n: 3, move: "flow from:top to:bot" },
      { id: "fan", s: "circle", w: 20, fill: "#555555", at: "top-left" }, { s: "leaf", w: 12, fill: "#999999", at: "ring:fan", n: 4, move: "spin" }, { s: "circle", w: 8, fill: "#ff0000", at: "bottom-right", move: "blink 0.5" }];
    const pic = cleanPic(hourglass)!, moving = pic.filter((p) => p.move);
    assert.deepEqual(moving.map((p) => p.move!.v), ["drain", "fill", "flow", "flow", "flow", "spin", "spin", "spin", "spin", "blink"], "every shape of a moving part moves; flow makes n grains");
    const grains = moving.filter((p) => p.move!.v === "flow").map((p) => p.move!);
    assert.ok(grains.every((g) => g.dy! > 20 && Math.abs(g.dx!) < 1), "grains fall from the top chamber to the bottom one");
    assert.equal(new Set(grains.map((g) => g.at.toFixed(2))).size, 3, "and follow each other");
    assert.ok(moving.filter((p) => p.move!.v === "spin").every((p) => p.move!.o?.[0] === 26 && p.move!.o?.[1] === 26), "blades on a ring turn round the hub, not each on the spot");
    assert.equal(moving.at(-1)!.move!.at, 0.5, "a number after the verb starts it later");
    assert.deepEqual(cleanPic(JSON.parse(JSON.stringify(pic))), pic, "a saved picture cleans to itself, moves and all");
    assert.equal(cleanPic([{ s: "circle", x: 50, y: 50, r: 30, fill: "#111111", move: "explode" }, { s: "circle", x: 50, y: 50, r: 10, fill: "#222222", move: "flow from:nowhere to:else" }])!.filter((p) => p.move).length, 0, "an unknown verb, or a flow with nowhere to go, does not move");
    assert.equal(cleanPic(Array.from({ length: 16 }, (_, i) => ({ s: "circle", x: 10 + (i % 8) * 10, y: 30 + Math.floor(i / 8) * 30, r: 4, fill: "#333333", move: "pop" })))!.filter((p) => p.move).length, 12, "at most 12 moving shapes");
    // every verb: same moment -> same pose (video export), loops every LOOP s, moves, a still (sec 0) is visible, stays near its canvas
    for (const v of VERBS) {
      const m: Move = { v, at: 0, box: [40, 40, 20, 20], ...(v === "flow" && { dx: 0, dy: 30 }) }, corners = (sec: number) => { const q = pose(m, sec); return [[40, 40], [60, 60]].map(([x, y]) => { const c = Math.cos(q.rot), s = Math.sin(q.rot), lx = (x - q.ox) * q.sx, ly = (y - q.oy) * q.sy; return [q.ox + q.tx + lx * c - ly * s, q.oy + q.ty + lx * s + ly * c]; }); };
      assert.deepEqual(pose(m, 1.3), pose(m, 1.3), `${v}: a frame depends only on its moment`);
      const round = (t: number) => JSON.stringify(pose(m, t), (_, x) => (typeof x === "number" ? Math.round(x * 1e4) / 1e4 : x));
      assert.equal(round(0.7), round(0.7 + LOOP), `${v}: loops`);
      assert.ok([0.5, 1, 1.5, 2].some((t) => JSON.stringify(pose(m, t)) !== JSON.stringify(pose(m, 0))), `${v}: moves`);
      assert.ok(pose(m, 0).alpha > 0.5 && pose(m, 0).sx > 0.3 && pose(m, 0).sy > 0.3 && (pose(m, 0).cut?.[3] ?? 99) > 5, `${v}: a still picture shows it`);
      for (let t = 0; t < LOOP; t += 0.1) assert.ok(corners(t).flat().every((c) => c > -10 && c < 110), `${v}: stays in its picture at ${t.toFixed(1)}s`);
    }
    // how the live studio model really wrote motions (gpt-oss, 2026-12-07): placement syntax in targets, a part flowing to itself, own verbs
    const real = compose([{ id: "belt1", s: "rect", w: 80, h: 10, at: "top" }, { id: "p1", s: "rect", w: 10, h: 8, at: "in:belt1", n: 2, move: "flow from:p1 to:p1" },
      { id: "belt2", s: "rect", w: 80, h: 10, at: "center" }, { s: "rect", w: 10, h: 8, at: "in:belt2", move: "flow from:in:belt2 to:in:belt2" },
      { s: "circle", w: 4, at: "center", move: "drip from:in:top to:in:bottom" }, { s: "rect", w: 20, h: 4, at: "bottom", move: "rotate" },
      { id: "hg", s: "rect", w: 40, h: 80, at: "center" }, { s: "circle", w: 3, at: "in:hg", n: 2, move: "flow from:in:hg top to:in:hg bottom" }, { s: "rect", w: 8, h: 5, at: "in:belt1", move: "scroll 0.5" }]).map((o) => o.move as { v: string; dx?: number; dy?: number } | undefined);
    assert.ok(real[1]?.v === "flow" && real[1].dx! > 40 && real[2]?.dx === real[1].dx, "a parcel flowing to itself slides along its belt (both copies)");
    assert.ok(real[4]?.v === "flow" && real[4].dx! > 40, "from:in:belt2 means the belt");
    assert.ok(real[5]?.v === "flow" && real[5].dy! > 40, "drip is a flow; top and bottom are the canvas's");
    assert.equal(real[6]?.v, "spin", "rotate is a spin");
    assert.ok(real[8]?.v === "flow" && real[8].dy! > 40 && Math.abs(real[8].dx!) < 1 && real[9]?.dy === real[8].dy, "from:in:hg top to:in:hg bottom falls down the glass (both grains)");
    assert.ok(real[10]?.v === "flow" && real[10].dx! > 40, "scroll is a flow across its belt");
    const lvl = (v: "fill" | "drain", t: number) => pose({ v, at: 0, box: [40, 40, 20, 20] }, t).cut!;
    assert.ok(lvl("fill", 0.6)[1] < lvl("fill", 0)[1] && lvl("fill", 0)[1] + lvl("fill", 0)[3] === lvl("fill", 0.6)[1] + lvl("fill", 0.6)[3], "fill: the level rises, the foot stays");
    assert.ok(lvl("drain", 0.6)[1] > lvl("drain", 0)[1], "drain: the level sinks");
    // the board hands the move to the canvas element, and the renderer turns a spinning part
    const els = fromShot({ chapter: 0, title: "", angle: "", tilt: 0, close: 0, lines: [], look: "build", icons: [{ parts: pic, x: 0, y: 0, s: 2, depth: 1 }] });
    assert.equal(els.filter((e) => e.move).length, moving.length, "each moving part is a moving element");
    let turned = 0;
    const surf = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { if (k === "rotate") turned++; void a; return { width: 10 }; }), set: (o, k: string, v) => { o[k] = v; return true; } });
    surf.globalAlpha = 1;
    for (const e of els) drawEl(surf as never, e, { fonts: new Proxy({}, { get: () => "sans" }) as never, path: (d) => d }, 1, 1.1);
    assert.equal(turned, 4, "the four blades turn");
  }

  // the examples in the studio prompt are good drawings (they are what the model copies the style of)
  const examples = [...STUDIO.matchAll(/Example[^\n{]*?idea "[^"]+": (\{.*\})/g)].map((m) => JSON.parse(m[1]).parts);
  assert.equal(examples.length, 4);
  for (const ex of examples) { const pic = cleanPic(withEmoji(compose(ex))), ready = ex.some((x: { s: string }) => x.s === "emoji"); assert.ok(pic?.some((p) => p.move), "an example moves"); if (!ready) assert.equal(pic!.filter((p) => p.move).length, ex.reduce((k: number, x: { move?: string; n?: number }) => k + (x.move ? (x.move.startsWith("flow") ? x.n ?? 1 : 1) : 0), 0), "every move in an example survives"); assert.ok(pic && pic.length >= 6 && new Set(pic.map((p) => p.fill ?? p.color)).size >= 4, "an example is rich"); assert.ok(pic.length >= ex.length, "no example part is dropped"); }
  assert.equal(cleanPic([{ s: "circle", x: 50, y: 50, r: 40, fill: "red" }, { s: "circle", x: 50, y: 50, r: 20, fill: "#fff" }])?.[0].fill, "#4f6df5", "a colour that is not hex falls back");

  // a mocked model: round 1 returns "dough" thin and "sauce" rich; round 2 (asked only about dough) returns it rich
  const rich = (c: string) => Array.from({ length: 8 }, (_, i) => ({ s: "circle", x: 20 + i * 8, y: 30 + (i % 3) * 20, r: 10, fill: [c, "#ffffff", "#333333"][i % 3], ...(i === 0 && { move: "pulse" }) }));
  const thin = [{ s: "circle", x: 50, y: 50, r: 30, fill: "#e5c29f" }, { s: "circle", x: 50, y: 50, r: 15, fill: "#d9a066" }];
  const calls: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const user = JSON.parse(init.body).messages[1].content as string;
    calls.push(user);
    const ids = [...user.matchAll(/"id":"(\w+)"/g)].map((m) => m[1]);
    const out = ids.map((id) => JSON.stringify({ id, pic: calls.length === 1 && id === "dough" ? thin : rich(id === "dough" ? "#e5c29f" : "#c0392b") })).join("\n");
    return new Response(JSON.stringify({ choices: [{ message: { content: out } }] }));
  }) as typeof fetch;
  const ai = { key: "k", base: "http://x", model: "m", provider: "x", tokens: "max_tokens" } as const;
  const abort = new AbortController();
  const got = await drawIcons(ai, "Pizza", [{ id: "dough", title: "Dough", idea: "a ball of dough" }, { id: "sauce", title: "Sauce", idea: "a ladle of sauce" /* no ready picture */ }], abort.signal);
  assert.equal(calls.length, 2, "one retry");
  assert.ok(calls[1].includes('"id":"dough"') && !calls[1].includes('"id":"sauce"'), "only the thin card is redrawn");
  assert.equal(got.get("dough")?.length, 8, "the richer drawing replaces the thin one");
  assert.equal(got.get("sauce")?.length, 8);
  assert.equal((await drawIcons({ ...ai, key: undefined }, "x", [{ id: "a", title: "A", idea: "i" }], abort.signal)).size, 0, "no key, no drawing, no crash");
  // the prompt asks for {"id","plan","parts"}: an answer in that shape must be read (it once was read as "pic" only, so every card failed)
  globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ id: "oven", plan: "p", parts: rich("#c0392b") }) } }] }))) as typeof fetch;
  assert.equal((await drawIcons(ai, "Pizza", [{ id: "oven", title: "Oven", idea: "an oven" }], abort.signal)).get("oven")?.length, 8, "an answer with `parts` is drawn");

  // Gemini: the stronger model draws; when it refuses, the lesson's own model draws that group, and the next group asks the stronger one again
  {
    const asked: string[] = [], quiet = console.error, saved = process.env.LLM_STUDIO_MODEL; let busy = true;
    delete process.env.LLM_STUDIO_MODEL; console.error = () => undefined; wakeStudio();
    globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
      const { model } = JSON.parse(init.body); asked.push(model);
      return busy && model !== "lite" ? Response.json([{ error: { message: "high demand" } }], { status: 503 }) : Response.json({ choices: [{ message: { content: JSON.stringify({ id: "oven", parts: rich("#c0392b") }) } }] });
    }) as typeof fetch;
    const gemini = { ...ai, provider: "gemini", model: "lite" }, oven = [{ id: "oven", title: "Oven", idea: "an oven" }];
    try {
      assert.equal((await drawIcons(gemini, "Pizza", oven, abort.signal)).get("oven")?.length, 8, "a busy model still gives a picture");
      await drawIcons(gemini, "Pizza", oven, abort.signal);
      assert.deepEqual(asked, ["gemini-4-hydrogen", "lite", "gemini-4-hydrogen", "lite"], "each group asks the stronger model once");
      asked.length = 0; await drawIcons(gemini, "Pizza", [...oven, { id: "late", title: "Late", idea: "x" }], abort.signal);
      assert.deepEqual(asked, ["gemini-4-hydrogen", "lite", "lite"], "a redraw in a refused group does not ask it again");
      busy = false; asked.length = 0;
      await drawIcons(gemini, "Pizza", oven, abort.signal);
      assert.deepEqual(asked, ["gemini-4-hydrogen"], "not busy: the stronger model draws alone");
      busy = true; asked.length = 0; const stop = new AbortController(); stop.abort();
      await drawIcons(gemini, "Pizza", oven, stop.signal);
      assert.deepEqual(asked, [], "a learner who left costs no call, and does not send the model to rest");
    } finally { console.error = quiet; wakeStudio(); if (saved !== undefined) process.env.LLM_STUDIO_MODEL = saved; }
  }

  // too slow (the route sends nothing after 60 s): the backup draws in the time that is left, and a good first picture is never lost to a slow redraw
  {
    const { ROUTES } = await import("../routes");
    assert.ok(STUDIO_TIME.all + 3000 <= ROUTES.icons[3], "the studio is done before the route gives up");
    const asked: string[] = [], quiet = console.error, saved = process.env.LLM_STUDIO_MODEL; let answers = 0, body = false;
    delete process.env.LLM_STUDIO_MODEL; console.error = () => undefined;
    const say = (ids: string[]) => Response.json({ choices: [{ message: { content: ids.map((id) => JSON.stringify({ id, parts: id === "bad" ? thin : rich("#c0392b") })).join("\n") } }] });
    globalThis.fetch = ((_u: unknown, init: { body: string; signal: AbortSignal }) => {
      const { model } = JSON.parse(init.body); asked.push(model);
      if (model === "lite") return Promise.resolve(say(["good", "bad"]));
      if (answers-- > 0) return new Promise((ok) => setTimeout(() => ok(say(["good", "bad"])), 150));
      if (body) return Promise.resolve(new Response(new ReadableStream({ start: (c) => init.signal.addEventListener("abort", () => c.error(init.signal.reason)) })));
      return new Promise((_ok, no) => init.signal.addEventListener("abort", () => no(init.signal.reason)));
    }) as typeof fetch;
    const gemini = { ...ai, provider: "gemini", model: "lite" }, two = ["good", "bad"].map((id) => ({ id, title: id, idea: "x" })), time = { all: 600, backup: 200 };
    const draw = async () => { wakeStudio(); asked.length = 0; const t = Date.now(), pics = await drawIcons(gemini, "Honey", two, abort.signal, time); assert.ok(Date.now() - t < 2000, "in time"); return pics; };
    try {
      assert.equal((await draw()).get("good")?.length, 8, "never answers: the backup draws");
      assert.deepEqual(asked.slice(0, 2), ["gemini-4-hydrogen", "lite"]);
      asked.length = 0; await drawIcons(gemini, "Honey", two, abort.signal, time);
      assert.ok(!asked.includes("gemini-4-hydrogen"), "after a slow answer the next group does not wait for it again");
      body = true; assert.equal((await draw()).get("good")?.length, 8, "stops halfway through its answer: the backup draws");
      body = false; answers = 1; assert.equal((await draw()).get("good")?.length, 8, "a slow redraw does not lose the first pictures");
      asked.length = 0; answers = 1; await drawIcons(gemini, "Honey", two, abort.signal, time);
      assert.equal(asked[0], "gemini-4-hydrogen", "and does not send the model to rest: it had only the time that was left");
    } finally { console.error = quiet; wakeStudio(); if (saved !== undefined) process.env.LLM_STUDIO_MODEL = saved; }
  }

  // the session: the lesson is drawn at once with the card's idea, then the studio's picture is put on the card in the background
  {
    // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
    const { Session } = await import("../../../../libs/canvas-core/src");
    const urls: string[] = [], bodies: { cards: { id: string }[] }[] = [];
    const text = [{ board: { style: "concepts", title: "Pizza", labels: ["a", "b", "c"] } }, ...["dough", "sauce", "cheese", "bake"].map((id, i) => ({ say: `Step ${id}.`, add: [{ id, type: "box", at: i, title: id, sub: "x", idea: `idea of ${id}`, anim: { kind: "flow", nodes: ["a", "b", "c"] } }] }))].map((o) => JSON.stringify(o)).join("\n");
    const fake = (async (url: string, init: { body: string }) => {
      urls.push(url);
      if (url.endsWith("/icons")) {
        const body = JSON.parse(init.body); bodies.push(body);
        return Response.json({ pics: Object.fromEntries(body.cards.filter((c: { id: string }) => c.id !== "bake").map((c: { id: string }) => [c.id, rich("#c0392b")])) }); // the studio fails on "bake"
      }
      return new Response(text);
    }) as unknown as typeof fetch;
    const store = { getItem: () => null, setItem: () => undefined };
    const s = new Session({ endpoint: "/api/lesson", store, fetch: fake });
    await s.createStory({ brief: "How to make pizza in 9 concepts" });
    assert.ok(!JSON.stringify(s.scene().els).toLowerCase().includes("#c0392b"), "before the studio answers, the board has no picture yet (and is drawn once, as the canvas does)");
    while (urls.filter((u) => u.endsWith("/icons")).length < 2) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(urls[0], "/api/lesson");
    assert.ok(urls.slice(1).every((u) => u === "/api/icons"), "pictures come from the sibling /icons endpoint");
    assert.deepEqual(bodies.map((b) => b.cards.map((c) => c.id)), [["dough", "sauce", "cheese"], ["bake"]], "three cards per batch");
    const steps = s.latestLesson!.steps as { add: { id: string; pic?: unknown[]; anim?: unknown }[] }[];
    const by = Object.fromEntries(steps.flatMap((st) => st.add ?? []).map((i) => [i.id, i]));
    assert.ok(by.dough.pic?.length === 8 && !by.dough.anim, "a drawn card has its picture, and no motion");
    assert.ok(!by.bake.pic && by.bake.anim, "a failed card keeps its motion");
    assert.ok(JSON.stringify(s.scene().els).toLowerCase().includes("#c0392b"), "and the board on the canvas shows it");
    assert.equal(bodies.length, 2, "a failed card is asked for once, not again and again");
    // the same lesson asked again (a restyle): pictures drawn before are remembered by idea, so only the card that failed is asked for
    await s.createStory({ brief: "How to make pizza in 9 concepts, different style" });
    while (bodies.length < 3) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(bodies.slice(2).map((b) => b.cards.map((c) => c.id)), [["bake"]], "remembered ideas are not drawn again");
    const again = s.latestLesson!.steps as { add: { id: string; pic?: unknown[] }[] }[];
    assert.ok(again.flatMap((st) => st.add).find((i) => i.id === "dough")?.pic?.length === 8, "and the new lesson has them at once");
  }
  globalThis.fetch = real;
  console.log("studio checks passed");
});
