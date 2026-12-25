// Fails if the whiteboard validator lets bad AI output through. Run: npm run check
import assert from "node:assert/strict";
import { STYLES, cleanItem, cleanItems, startBoard, playBoard, KAFKA, liner, styleOf } from "./board";

test('board checks', async () => {
  const kafka = playBoard(KAFKA);
  assert.equal(kafka.steps, KAFKA.steps.length, "hand-written Kafka board must pass untouched");
  assert.equal(kafka.shots.length, 1);
  assert.equal(kafka.items.filter((i) => i.type === "link").length, 3);
  assert.equal(kafka.shots[0].lines.length, 9, "steps with two sentences become two captions");

  const page = startBoard({ board: { title: "x".repeat(99), subtitle: "s" } });
  assert.equal(page.shots[0].title.length, 40, "title clipped");
  page.add({ say: "a", add: [
    { id: "A", type: "box", at: 0, title: "One" },
    { id: "a", type: "box", at: 1, title: "Dup id" },               // duplicate id (case-folded)
    { id: "b", type: "box", at: 0, title: "Taken slot" },           // moves to the first free slot
    { id: "c", type: "box", at: 9, title: "..." },                  // filler text
  ] });
  assert.deepEqual(page.items.map((i) => "id" in i && i.id), ["a", "b"]);
  assert.equal((page.items[1] as { at: number }).at, 1);
  page.add({ say: "b", add: [{ type: "link", from: "a", to: "zzz" }, { type: "link", from: "a", to: "b" }, { type: "link", from: "a", to: "b" }] });
  assert.equal(page.items.filter((i) => i.type === "link").length, 1, "unknown id and duplicate links dropped");
  page.add({ say: "c", add: [{ id: "d", type: "icon", name: "unicorn", caption: "Ship" }, { id: "e", type: "icon", name: "database", caption: "DB" }] });
  assert.equal(page.items.find((i) => "id" in i && i.id === "d")?.type, "box", "unknown picture becomes a box");
  page.add({ say: "d", add: [{ id: "f", type: "note", lines: ["hi"] }, { id: "g", type: "note", lines: ["hi"] }, { id: "h", type: "note", lines: ["hi"] }] });
  assert.equal(page.shots.length, 2, "full page continues on a new page");
  // the layout brain: 7 to 9 parts are one page of three rows when the whole lesson is known; fewer keep two rows
  const eight = startBoard({ board: { style: "whiteboard", title: "t" } }, [], [], undefined, 12, undefined, undefined, 8);
  for (let i = 0; i < 8; i++) eight.add({ say: "x.", add: [{ id: `b${i}`, type: "box", at: i, title: `Part ${i}` }] });
  assert.equal(eight.shots.length, 1, "8 parts on one page");
  assert.ok(eight.shots[0].h! > 800, "a taller page for three rows");
  assert.equal(page.add({ say: "" }), false, "step without sentence rejected");

  // styles: forced style wins, spokes draw links, numbered lists keep counting, pages are capped
  const map = startBoard({ board: { style: "versus", title: "t" } }, [], [], "mindmap");
  assert.equal(map.style, "mindmap");
  map.add({ say: "Centre.", add: [{ id: "c", type: "box", at: 0, title: "Centre" }, { id: "k1", type: "box", at: 1, title: "Kid", icon: "code" }] });
  assert.ok(map.items.some((i) => i.type === "link" && i.from === "c" && i.to === "k1"), "mind map adds spokes");
  const pipe = startBoard({ board: { style: "pipeline", title: "t" } });
  pipe.add({ say: "Flow.", add: [{ id: "p1", type: "box", at: 0, title: "A" }, { id: "p2", type: "box", at: 1, title: "B" }, { id: "p5", type: "box", at: 4, title: "C" }, { id: "ok", type: "list", at: 8, points: ["x"], mark: "check" }] });
  assert.deepEqual(pipe.items.filter((i) => i.type === "link").map((i) => i.type === "link" && `${i.from}>${i.to}`), ["p1>p2"], "lanes chain inside a lane only");
  const spot = startBoard({ board: { style: "spotlight", title: "t" } });
  for (let i = 0; i < 8; i++) spot.add({ say: `Scene ${i} is here.`, add: [{ id: `s${i}`, type: "stat", value: String(i) }] });
  assert.equal(spot.shots.length, 5, "one scene per page, at most 5 pages");
  const road = startBoard({ board: { style: "pipeline", title: "t" } });
  road.add({ say: "Plan.", add: [{ id: "l1", type: "list", at: 3, points: ["a", "b"], mark: "num" }, { id: "l2", type: "list", at: 4, points: ["c"], mark: "num" }, { id: "x", type: "list", points: ["ok"], mark: "bogus" }] });
  assert.equal(road.items.find((i) => "id" in i && i.id === "x")?.type === "list" && (road.items.find((i) => "id" in i && i.id === "x") as { mark: string }).mark, "dot", "unknown mark falls back");
  assert.ok(Object.values(STYLES).every((s) => s.slots.every((r) => r.y - r.h / 2 >= ("bare" in s ? 30 : 150) && r.y + r.h / 2 <= ("foot" in s ? s.foot : 592) - 30)), "slots stay between header and footer");

  // follow-up edit: keep some ids, links between kept items survive
  const edit = startBoard({ board: { title: "v2" }, keep: ["producer", "broker"] }, kafka.items);
  assert.deepEqual(edit.items.map((i) => ("id" in i ? i.id : i.type === "link" ? `${i.from}>${i.to}` : "")), ["producer", "broker", "producer>broker"]);
  assert.equal(cleanItems("nope").length, 0);
  assert.equal(edit.add({ type: "footer", text: "Key idea" }), true, "bare footer becomes a step");
  assert.equal(edit.shots[0].lines.at(-1)?.text, "Key idea");
  // seen live: keep nested inside board, and the only step squeezed onto the header line
  const squeezed = startBoard({ board: { title: "v3", keep: ["producer", "broker"] }, say: "Add the arrow.", add: [{ type: "link", from: "broker", to: "producer", label: "ack" }] }, kafka.items);
  assert.equal(squeezed.steps, 1, "header-line step is played");
  assert.ok(squeezed.items.some((i) => "id" in i && i.id === "broker"), "nested keep is honoured");
  // run-together objects, split across stream chunks, with braces and quotes inside strings
  const lineUp = liner(), chunks = ['{"a":{"b":1}}{"say":"x } {', ' \\"q\\" {"}', '{"c":2}\n'];
  assert.deepEqual(chunks.map(lineUp).join("").split("\n").filter(Boolean).map((l) => JSON.parse(l)), [{ a: { b: 1 } }, { say: 'x } { "q" {' }, { c: 2 }]);
  const parsed = (text: string) => liner()(text).split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
  // seen live: one closing brace forgotten after a nested stage lost the last scene of a story
  const [last] = parsed('{"say":"Done.","add":[{"id":"load","type":"scene","stage":{"place":"airport","who":[{"as":"Leo"}],"props":["car"]}],"again":"drop"}\n');
  assert.equal(last.add[0].stage.place, "airport", "a scene with a forgotten brace is kept");
  assert.deepEqual(parsed('{"a":[1,2}{"b":"]}"}'), [{ a: [1, 2] }, { b: "]}" }], "a forgotten square bracket is added");
  assert.deepEqual(liner()('[{"a":1},{"b":[2]}]').split("\n"), ['[{"a":1}', ',{"b":[2]}', "]"], "objects in one list still get a line each");
  console.log("board checks passed");

  // camera direction: each drawing step points at what it drew; the closing footer points back at the whole page
  const cam = startBoard({ board: { style: "concepts", title: "t" } });
  cam.add({ say: "One.", add: [{ id: "a", type: "box", at: 4, title: "A" }] });
  const slot4 = STYLES.concepts.slots[4];
  assert.deepEqual(cam.focus, { x: slot4.x - slot4.w / 2, y: slot4.y - slot4.h / 2, w: slot4.w, h: slot4.h }, "camera on the card just drawn");
  cam.add({ say: "Just words." });
  assert.ok(cam.focus, "a words-only step keeps the camera where it is");
  cam.add({ say: "End.", add: [{ type: "footer", text: "key idea" }] });
  assert.equal(cam.focus, undefined, "the footer shows the whole page");
  console.log("camera checks passed");
  const poster = startBoard({ board: { style: "concepts", title: "9 AI Engineering Concepts", accent: "9 concepts" } }).shots[0].icons.flatMap((i) => i.parts);
  assert.ok(poster.some((p) => p.text === "Concepts" && p.color === "#4c8b57"), "a paraphrased accent still colours its last word");

  // a footer longer than the prompt asks for keeps every word (it shrinks to fit, it is not cut)
  {
    const long = "Key idea: artificial intelligence only creates real value for people when it is carefully deployed intelligence";
    assert.deepEqual(cleanItem({ type: "footer", text: long }, { slots: 1, ids: new Set(), here: new Set(), links: new Set(), footer: false }), { type: "footer", text: long }, "footer keeps its last word");
  }
  console.log("footer length: ok");

  // Spotlight pages are a stage lit in the accent: every page carries glow, a theme's accent recolours it, other styles have none
  {
    const lit = startBoard({ board: { style: "spotlight", title: "Moon" } });
    lit.add({ say: "Far.", add: [{ id: "a", type: "stat", at: 0, value: "384k km" }] });
    lit.add({ say: "Big.", add: [{ id: "b", type: "stat", at: 0, value: "3474 km" }] });
    assert.ok(lit.shots.length === 2 && lit.shots.every((s) => s.glow === "#3b6fd8"), "every spotlight scene is lit");
    assert.equal(startBoard({ board: { style: "spotlight", title: "M" } }, [], [], undefined, 12, { accent: "#d9480f" }).shots[0].glow, "#d9480f", "theme accent lights it");
    assert.equal(startBoard({ board: { style: "whiteboard", title: "W" } }).shots[0].glow, undefined, "other styles stay plain");
    // the spotlight stage colours live in canvas-web: libs/canvas-web/src/lib/check-frame.spec.ts
    const sub = startBoard({ board: { style: "spotlight", title: "Moon", subtitle: "Our nearest neighbour" } }).shots[0].icons.flatMap((i) => i.parts).find((p) => p.text === "Our nearest neighbour");
    assert.ok(sub?.serif, "Spotlight subtitle is in serif italic");
    assert.ok(!startBoard({ board: { style: "pipeline", title: "W", subtitle: "s" } }).shots[0].icons.some((i) => i.parts.some((p) => p.serif)), "other styles keep sans");
    // the Whiteboard's studio look: serif-italic subtitle, bold card titles, a different tone on neighbouring cards
    const wb = startBoard({ board: { style: "whiteboard", title: "System design", subtitle: "Parts that talk" } });
    assert.ok(wb.shots[0].icons.some((i) => i.parts.some((p) => p.serif && p.text === "Parts that talk")), "Whiteboard subtitle is serif italic");
    const two = playBoard({ style: "whiteboard", title: "T", subtitle: "s", steps: [{ say: "a", add: [{ id: "a", type: "box", at: 0, title: "Client" }, { id: "b", type: "box", at: 1, title: "Server" }] }] });
    const parts = [...two.shots[0].icons, ...two.shots[0].lines.flatMap((l) => l.draw ?? [])].flatMap((i) => i.parts), cards = parts.filter((p) => p.deco && p.fill && p.fill === p.color && p.d.includes("Q") && !p.text); // each card wears its tone as a tab
    assert.ok(new Set(cards.map((p) => p.color)).size >= 2, "neighbouring cards get different tones");
    assert.ok(parts.some((p) => p.face === "sans" && p.text === "Client"), "card titles are bold");
    console.log("spotlight glow: ok");
  }

  // code windows and drawings: indentation kept, unsafe or out-of-box paths dropped, both draw without collisions
  {
    const { cleanItem: clean, tokens, patternPath, PATTERNS } = await import("./board");
    const { reviewPage } = await import("./review");
    const ctx = () => ({ slots: 6, ids: new Set<string>(), here: new Set<string>(), links: new Set<string>(), footer: false });
    const c = clean({ id: "c", type: "code", at: 0, title: "Home.jsx", lang: "JSX", lines: ["class Home {", "\trender() {", "    return 1;", "  }", "}", "", ""] }, ctx());
    assert.deepEqual(c && "lines" in c && c.lines, ["class Home {", "  render() {", "    return 1;", "  }", "}"], "indent kept, tabs to spaces, trailing blanks gone");
    assert.equal(c && "lang" in c && c.lang, "jsx");
    assert.deepEqual(tokens('import x from "y"; // hi', false).map(([, k]) => k), ["#e5c07b", "#d7dae0", "#e5c07b", "#d7dae0", "#98c379", "#d7dae0", "#6b7385"], "keyword, string, comment colours");
    assert.equal(tokens("a = 1 # no", false).at(-1)![1], "#d7dae0", "# is not a comment in JS");
    const a = clean({ id: "a", type: "art", at: 0, caption: "A leaf", pattern: "dots", paths: [{ d: "M50 10 Q90 50 50 90 Q10 50 50 10 Z", color: "green", fill: "green" }, { d: "M0 0 L500 500" }, { d: "M10 10 <script>" }, { d: "M50 10 V90", color: "nope" }] }, ctx());
    assert.equal(a && "paths" in a && a.paths.length, 2, "paths outside the box or with other characters are dropped");
    assert.equal(a && "paths" in a && a.paths[1].color, "ink", "unknown colour falls back to ink");
    assert.equal(clean({ id: "b", type: "art", at: 0, paths: [{ d: "javascript:1" }] }, ctx()), null, "no valid path: no item");
    for (const k of PATTERNS) assert.ok(patternPath(k, 300, 200).length > 20, `pattern ${k}`);
    for (const style of ["spotlight", "whiteboard"]) {
      const b = startBoard({ board: { style, title: "Code" } });
      assert.ok(b.add({ say: "Here.", add: [{ id: "c", type: "code", at: 0, title: "Home.jsx", lines: ['import React, { Component } from "react";', "", "class Home extends Component {", "  render() {", "    return <h1>Hello</h1>;", "  }", "}"] }] }), `code draws in ${style}`);
      assert.ok(b.add({ say: "Leaf.", add: [{ id: "l", type: "art", at: 1, caption: "A leaf", pattern: "waves", paths: [{ d: "M50 10 Q90 50 50 90 Q10 50 50 10 Z", color: "green", fill: "green" }] }] }), `art draws in ${style}`);
      const bad = b.shots.flatMap((s, i) => reviewPage(s, `${style} p${i}`)).filter((f) => f.kind !== "arrow-crosses-text");
      assert.deepEqual(bad, [], `no collisions in ${style}`);
    }
    const long = startBoard({ board: { style: "whiteboard", title: "Long" } });
    long.add({ say: "All of it.", add: [{ id: "c", type: "code", at: 0, lines: Array.from({ length: 16 }, (_, i) => `line(${i});`) }] });
    const shown = long.shots[0].lines[0].draw!.flatMap((i) => i.parts.filter((p) => p.text).map((p) => ({ t: p.text!, y: i.y })));
    assert.ok(shown.some((p) => /^⋯ \d+ more lines$/.test(p.t)), "a long file in a small window says how much is left");
    assert.ok(shown.every((p) => p.y < 290 + 131), "and nothing spills below the window");
    assert.deepEqual(reviewPage(long.shots[0], "long").filter((f) => f.kind !== "arrow-crosses-text"), []);
    const corner = startBoard({ board: { style: "spotlight", title: "Rocket" } });
    corner.add({ say: "A rocket.", add: [{ id: "r", type: "art", at: 0, paths: [{ d: "M20 80 L20 20 L30 10 L40 20 L40 80 Z" }] }] });
    const pic = corner.shots[0].lines[0].draw!.find((i) => i.parts.some((p) => p.d.startsWith("M20 80")))!;
    assert.ok(Math.abs(pic.x + 30 * pic.s - 450) < 1 && 70 * pic.s > 250, "a small drawing in a corner is centred and scaled up");
    console.log("code and art: ok");
  }

  // Code Reel: every widget draws in its own scene (page, tall and wide video) without collisions; the headline's green
  // phrase becomes the page's caption keys; bad widgets fall back to a headline-only scene
  {
    const { reviewPage } = await import("./review");
    const { REEL_SCENES } = await import("./samples");
    for (const layout of [undefined, "portrait", "landscape"] as const) {
      const reel = startBoard({ board: { style: "codereel", title: "Repo tour" } }, [], [], undefined, 16, undefined, layout);
      REEL_SCENES.forEach((s, i) => assert.ok(reel.add({ say: `Scene ${i}.`, add: [{ id: `s${i}`, type: "scene", at: 0, ...s }] }), `scene ${i} draws (${layout ?? "page"})`));
      assert.equal(reel.shots.length, REEL_SCENES.length, "one scene per page");
      const bad = reel.shots.flatMap((s, i) => reviewPage(s, `reel ${layout ?? "page"} ${i} ${(REEL_SCENES[i].widget as { kind: string }).kind}`));
      assert.deepEqual(bad, [], `no collisions (${layout ?? "page"})`);
      const W0 = (reel.shots[0].w ?? 900), H0 = reel.shots[0].h ?? 680;
      for (const [i, s] of reel.shots.entries()) for (const icon of s.lines.flatMap((l) => l.draw ?? [])) for (const p of icon.parts) if (p.text) {
        const x = icon.x + 0, y = icon.y, w = p.text.length * (p.size ?? 0) * icon.s * 0.6;
        assert.ok(y > 0 && y < H0 && x > -1 && x + (p.left ? w : w / 2) < W0 + 1, `scene ${i} text "${p.text}" stays on the page (${layout ?? "page"})`);
      }
    }
    const one = startBoard({ board: { style: "codereel", title: "T" } });
    one.add({ say: "Hi.", add: [{ id: "a", type: "scene", at: 0, ...REEL_SCENES[0] }] });
    assert.deepEqual(one.shots[0].keys, ["ai", "projects"], "green words become caption keys");
    const plain = startBoard({ board: { style: "codereel", title: "T" } });
    assert.ok(plain.add({ say: "Hi.", add: [{ id: "a", type: "scene", at: 0, head: "Complete source code.", green: "nope", widget: { kind: "laser" } }] }), "unknown widget: headline only");
    assert.deepEqual(plain.shots[0].keys, ["code"], "a green phrase not in the headline falls back to its last word");
    console.log("code reel: ok");
    // Creative draws the same widgets: it used to keep only a number, so a code or a list scene played as a headline alone
    for (const bg of ["peach", "navy"]) for (const layout of [undefined, "portrait", "landscape"] as const) for (const [i, s] of REEL_SCENES.entries()) {
      const draw = (scene: object) => { const b = startBoard({ board: { style: "creative", title: "T" } }, [], [], undefined, 16, undefined, layout); b.add({ say: "Hi.", add: [{ id: "a", type: "scene", at: 0, ...scene, bg }] }); return b.shots[0]; };
      const kind = (s.widget as { kind: string }).kind, name = `creative ${kind} ${bg} ${layout ?? "page"}`, shot = draw(s), bare = draw({ ...s, widget: undefined });
      const icons = shot.lines.flatMap((l) => l.draw ?? []), W0 = shot.w ?? 900, H0 = shot.h ?? 680;
      assert.ok(icons.length > bare.lines.flatMap((l) => l.draw ?? []).length, `${name} is drawn`);
      assert.deepEqual(reviewPage(shot, name), [], `${name}: no collisions`);
      for (const icon of icons) for (const p of icon.parts) if (p.text) {
        const w = p.text.length * (p.size ?? 0) * icon.s * 0.6;
        assert.ok(icon.y > 0 && icon.y < H0 && icon.x > -1 && (p.mono !== true || icon.x + (p.left ? w : w / 2) < W0 + 1), `${name} ${i}: "${p.text}" stays on the page`);
      }
    }
    console.log("creative widgets: ok");
  }
  // merged styles: lessons saved or written under an old name still draw, in the style that took its place
  assert.deepEqual(["cheatsheet", "deepdive", "roadmap", "whiteboard", "nope"].map((s) => styleOf(s)), ["whiteboard", "versus", "pipeline", "whiteboard", undefined], "old style names map to the merged ones");
  assert.equal(startBoard({ board: { style: "roadmap", title: "t" } }).style, "pipeline", "a saved roadmap is a pipeline now");
  // a page shape asked for in the question: format wording only
  {
    const { shapeAsked } = await import("./board");
    const want: [string, string | undefined][] = [["Explain a CI/CD pipeline, please draw in portrait dimensions", "portrait"], ["draw it as reel", "portrait"], ["draw vertically", "portrait"],
      ["how DNS works in landscape", "landscape"], ["pipeline 16:9", "landscape"], ["in square format please", "square"],
      ["what is a square root", undefined], ["a landscape painter's life", undefined], ["portrait of a lady", undefined], ["explain photosynthesis", undefined]];
    for (const [q, shape] of want) assert.equal(shapeAsked(q), shape, q);
  }
  console.log("merged styles: ok");

  // the brain's own pictures: a card keeps a valid drawing (hex colours, scaled to the card) and drops a bad one, keeping its icon or motion
  {
    const ctx = () => ({ slots: 9, used: new Set<number>(), ids: new Set<string>(), here: new Set<string>(), links: new Set<string>(), footer: false });
    const good = [{ d: "M10 80 Q50 98 90 80 Q50 70 10 80 Z", fill: "#cfd6ee" }, { d: "M24 40 L24 68 Q24 86 40 86 L60 86 Q76 86 76 68 L76 40 Z", fill: "#e5566d" }, { d: "M76 50 Q95 50 95 63", fill: "none", color: "#fff" }];
    const box = (pic: unknown, extra = {}) => cleanItem({ id: "a", type: "box", at: 0, title: "Dough", idea: "a ball of dough", pic, ...extra }, ctx());
    const ok = box(good);
    assert.ok(ok?.type === "box" && ok.pic?.length === 3 && ok.idea === "a ball of dough", "a valid drawing is kept with its idea");
    assert.equal(ok?.type === "box" && ok.pic?.[2].fill, undefined, "a line has no fill");
    assert.ok(ok?.type === "box" && ok.pic?.every((p) => /^#[0-9a-f]{3,6}$/i.test(p.color)), "colours are hex");
    for (const [name, bad] of [["one shape", [good[0]]], ["off the box", [{ d: "M0 0 L900 900", fill: "#fff" }, good[1]]], ["tiny", [{ d: "M40 40 L45 45 Z", fill: "#fff" }, { d: "M41 41 L44 44 Z", fill: "#000" }]], ["script", [{ d: "<script>", fill: "#fff" }, { d: "alert(1)", fill: "#000" }]], ["not a list", "M0 0"]] as const) {
      const b = box(bad, { icon: "chart" });
      assert.ok(b?.type === "box" && !b.pic && b.icon === "chart", `${name}: drawing dropped, icon kept`);
    }
    // it draws: a card with a pic puts its shapes on the page, no stock picture
    const b = startBoard({ board: { style: "concepts", title: "t" } });
    b.add({ say: "Dough.", add: [{ id: "a", type: "box", at: 0, title: "Dough", sub: "rest it", pic: good }] });
    const drawn = b.shots[0].lines.flatMap((l) => l.draw ?? []).filter((i) => i.parts.some((p) => p.d === good[1].d));
    assert.equal(drawn.length, 1, "the card's own drawing is on the page");
    assert.ok(drawn[0].s > 0 && drawn[0].x > 0 && drawn[0].y > 0, "scaled and placed inside the page");
  }
});
