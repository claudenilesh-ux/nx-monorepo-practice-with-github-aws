// C2a.1: CanvasDocument format 2 (c2a-story-contract.proposal.md revision 3, §4-§8, acceptance §12 M1-M3, M5 and the
// carried tests). Library only: format 1 stays what the session, server and client read and write.
import assert from "node:assert/strict";
import { BEFORE_AFTER, MOTION, SAMPLES } from "./samples";
import { KAFKA, type Board } from "./board";
import { compileLesson, recompileLesson, recompileLesson2, sameScenes, sceneTheme, unedited, type Compiled, type LessonSource, type Recompiled } from "./compile";
import {
  canonical, fingerprint, parseCanvasDocument, parseCanvasDocument2, serializeCanvasDocument2, upgradeToFormat2,
  type CanvasDocument, type CanvasDocument2, type CanvasElement, type CanvasReason,
} from "./document";
import { clipAt, filmOf, lookAt, sceneAt, STORY_MAX_SECONDS, storyTooLong, type Film } from "./timeline";
import { scenesOf } from "./scenes";
import { advanceFloor, checkIdentity, EMPTY_FLOOR, raiseToFloor } from "./identity";
import { History } from "./history";

type Ok = Extract<Compiled, { ok: true }>;
type Done = Extract<Recompiled<CanvasDocument2>, { ok: true }>;
const BOARDS: [string, Board][] = [...(Object.entries(SAMPLES) as [string, Board][]), ["motion", MOTION], ["rag", BEFORE_AFTER], ["kafka", KAFKA]];
const source = (key: string, b: Board): LessonSource => { const { steps, ...board } = b; return { key, header: { board }, steps }; };
const one = (key: string, b: Board, y = 0) => { const c = compileLesson(source(key, b), { x: 0, y }); assert.ok(c.ok, key); return c as Ok; };
const doc1 = (cs: Ok[]): CanvasDocument => ({ format: 1, elements: cs.flatMap((c) => c.elements), frames: cs.flatMap((c) => c.frames), lessons: cs.map((c) => c.lesson) });
const up = (d: unknown) => { const p = upgradeToFormat2(d); assert.ok(p.ok, JSON.stringify(p)); return (p as { document: CanvasDocument2 }).document; };
const refused2 = (d: unknown) => parseCanvasDocument2(d) as { ok: false; reason: CanvasReason; at: string };
const done = (r: Recompiled<CanvasDocument2>) => { assert.ok(r.ok, JSON.stringify(r)); return r as Done; };
const no = (r: Recompiled<CanvasDocument2>, reason: string) => { assert.equal(r.ok, false); assert.equal((r as { reason: string }).reason, reason); };
// "film identical" (§12): pages, born, clips, shot times and rects, duration; the drawn elements apart from their owner
const flat = (f: Film | undefined) => f && JSON.stringify({ ...f, born: [...f.born], els: f.els.map((e) => canonical({ ...e, of: undefined })) });
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
// a lesson drawn as format 2 (fresh counter frame ids)
const story = (key: string, b: Board) => { const c = compileLesson(source(key, b), { x: 0, y: 0 }, {}); assert.ok(c.ok, key); const o = c as Ok; return parseCanvasDocument2({ format: 2, elements: o.elements, frames: o.frames, lessons: [o.lesson] }); };
const RAG = () => { const p = story("l3", BEFORE_AFTER); assert.ok(p.ok); return (p as { document: CanvasDocument2 }).document; }; // one scene
const SPOT_B = SAMPLES.spotlight as Board; // three scenes, one item each: a (stat), b (stat), c (box)
const SPOT = () => { const p = story("l3", SPOT_B); assert.ok(p.ok); return (p as { document: CanvasDocument2 }).document; };
const edit = (f: (b: { steps: { add: Record<string, unknown>[] }[] }) => void) => { const b = structuredClone(SPOT_B); f(b as never); return b; };
const src = (b: Board): Omit<LessonSource, "key"> => { const { key: _k, ...s } = source("x", b); return s; };
const FORTY = () => doc1(Array.from({ length: 40 }, (_, i) => one(`w${i}`, BOARDS[i % BOARDS.length][1], i * 2000)));

// ---- M5: upgrade 1 -> 2 ----
test("T-M5-1 upgrade is deterministic and idempotent on every sample, the RAG and 40-lesson fixtures; film identical", () => {
  for (const d of [...BOARDS.map(([k, b]) => doc1([one(k, b)])), FORTY()]) {
    const a = up(d), b = up(structuredClone(d));
    assert.equal(serializeCanvasDocument2(a), serializeCanvasDocument2(b), "same bytes twice");
    assert.equal(serializeCanvasDocument2(up(a)), serializeCanvasDocument2(a), "format 2 unchanged");
    assert.deepEqual(a.frames, d.frames, "frames verbatim");
    assert.deepEqual(a.lessons, d.lessons, "lessons (items, steps, next) verbatim");
    d.elements.forEach((e, i) => {
      const n = a.elements[i], furn = /^page\d+$/.test(e.of?.[1] ?? "");
      assert.equal(n.id, e.id); assert.equal(n.made, e.made);
      assert.deepEqual({ ...n, of: undefined }, { ...e, of: undefined });
      if (furn) assert.match(n.of?.[1] ?? "", /^scene:/); else assert.deepEqual(n.of, e.of);
    });
    for (const l of d.lessons) {
      assert.equal(flat(filmOf(a, l.key)), flat(filmOf(d, l.key)), `film ${l.key}`);
      assert.deepEqual(scenesOf(a, l.key).map((s) => [s.id, s.start, s.end]), scenesOf(d, l.key).map((s) => [s.id, s.start, s.end]));
    }
  }
});

test("T-M5-2 legacy frame ids kept; furniture goes to the n-th frame of its lesson in frames[] order (also reordered)", () => {
  const d = doc1([one("l3", SPOT_B)]), a = up(d);
  assert.deepEqual(a.frames.map((f) => f.id), ["l3:frame0", "l3:frame1", "l3:frame2"]);
  for (const p of [0, 1, 2]) assert.equal(a.elements.filter((e) => e.of?.[1] === `scene:l3:frame${p}`).length, d.elements.filter((e) => e.of?.[1] === `page${p}`).length);
  const r = structuredClone(d); r.frames.reverse(); // format 1 plays page n on the n-th frame in frames[] order
  const b = up(r);
  assert.equal(b.elements.filter((e) => e.of?.[1] === "scene:l3:frame2").length, d.elements.filter((e) => e.of?.[1] === "page0").length);
  assert.equal(flat(filmOf(b, "l3")), flat(filmOf(r, "l3")));
});

test("T-M5-3 a counter-form frame id at or above next raises next; the compiler never issues it", () => {
  const d = doc1([one("l3", SPOT_B)]), next = d.lessons[0].next;
  d.frames[2].id = `l3:${next + 6}`;
  assert.ok(parseCanvasDocument(d).ok, "valid format 1");
  const a = up(d);
  assert.equal(a.lessons[0].next, next + 7);
  assert.ok(a.elements.some((e) => e.of?.[1] === `scene:l3:${next + 6}`));
  const r = done(recompileLesson2(a, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true }));
  assert.ok(!r.issued.includes(`l3:${next + 6}`) && r.issued.every((id) => Number(id.split(":")[1]) > next + 6));
});

// U5 (rev 3) fixtures: the spotlight story with its first item renamed (three frames)
const named = (id: string): LessonSource => { const b = edit((x) => { x.steps[0].add[0].id = id; }); return source("l2", b); };
test("T-M5-4 U5: an out-of-range page-like item keeps its owner; an in-range one is refused as ambiguous, never as invalid", () => {
  // unambiguous: page9 with three frames, no page 9 exists, so its elements are the item's own
  const c9 = compileLesson(named("page9")) as Ok;
  assert.ok(c9.ok && c9.frames.length === 3);
  const d9 = doc1([c9]), a9 = up(d9), own = (d: { elements: CanvasElement[] }, o: string) => d.elements.filter((e) => e.of?.[1] === o).map((e) => e.id);
  assert.ok(own(d9, "page9").length > 0);
  assert.deepEqual(own(a9, "page9"), own(d9, "page9"), "item ownership and ids preserved");
  assert.ok(a9.lessons[0].items.some((i) => i.type === "stat" && i.id === "page9"));
  assert.equal(flat(filmOf(a9, "l2")), flat(filmOf(d9, "l2")), "playback identical");
  assert.equal(JSON.stringify(scenesOf(a9, "l2").map((x) => [x.start, x.end])), JSON.stringify(scenesOf(d9, "l2").map((x) => [x.start, x.end])));
  assert.equal(!!unedited(a9, "l2"), !!unedited(d9, "l2"));
  const r = done(recompileLesson2(a9, "l2", { header: named("page9").header, steps: named("page9").steps }, undefined, { scenes: sameScenes(a9, "l2") }));
  assert.equal(JSON.stringify(r.document), JSON.stringify(a9), "a stored legacy item edits and redraws in place");
  const bad = structuredClone(a9); bad.frames.push({ ...bad.frames[0], id: "l2:x", x: 9000 }, ...Array.from({ length: 7 }, (_, k) => ({ ...bad.frames[0], id: `l2:y${k}`, x: 10000 + k * 1000 })));
  assert.equal(refused2(bad).reason, "INVALID_SEMANTICS", "format 2: page<n> is an owner only while no frame n exists");
  // ambiguous: page1 with three frames shares its owner with page 1's furniture
  const c1 = compileLesson(named("page1")) as Ok, d1 = doc1([c1]);
  assert.ok(parseCanvasDocument(d1).ok, "valid format 1");
  assert.deepEqual(upgradeToFormat2(d1), { ok: false, reason: "UPGRADE_AMBIGUOUS", at: "lessons[0].items[0]" });
  assert.ok(parseCanvasDocument(d1).ok && filmOf(d1, "l2"), "the format-1 document stays readable and playable");
  const { steps: _s, ...board } = SPOT_B; // the single-page page0 collision of K10
  assert.equal((upgradeToFormat2(doc1([compileLesson({ key: "l2", header: { board }, steps: [{ say: "x", add: [{ id: "page0", type: "box", at: 0, title: "Clash" }] }] }) as Ok])) as { reason: string }).reason, "UPGRADE_AMBIGUOUS");
  // footer: an item named footer shares the footer owner exactly as in format 1; nothing is rewritten
  const cf = compileLesson(named("footer")) as Ok, df = doc1([cf]), af = up(df);
  assert.equal(JSON.stringify(own(af, "footer")), JSON.stringify(own(df, "footer")));
  assert.equal(flat(filmOf(af, "l2")), flat(filmOf(df, "l2")));
  // new content may not take these names
  for (const id of ["page0", "page7", "footer"]) assert.deepEqual(compileLesson(named(id), undefined, {}), { ok: false, reason: "RESERVED_ITEM_ID" });
});

test("T-M5-5 upgrade uses no geometry: moving content between frames changes no owner", () => {
  const d = doc1([one("l3", SPOT_B)]), m = structuredClone(d);
  for (const e of m.elements) if (e.of && !/^page/.test(e.of[1])) e.x += 980;
  assert.equal(JSON.stringify(up(m).elements.map((e) => e.of)), JSON.stringify(up(d).elements.map((e) => e.of))); // JSON: structuredClone arrays come from another realm under jest
});

test("format 1 refusals stay refusals; format 3 is FORMAT_TOO_NEW; the format-1 reader refuses format 2", () => {
  const d = doc1([one("l3", SPOT_B)]);
  const bad = structuredClone(d); bad.lessons[0].intro.push("nope");
  assert.equal((upgradeToFormat2(bad) as { reason: string }).reason, "DANGLING_REFERENCE");
  assert.equal((upgradeToFormat2({ ...d, format: 3 }) as { reason: string }).reason, "FORMAT_TOO_NEW");
  assert.equal((parseCanvasDocument(up(d)) as { reason: string }).reason, "FORMAT_TOO_NEW");
  assert.equal((upgradeToFormat2(null) as { reason: string }).reason, "INVALID_DOCUMENT");
  const f1 = structuredClone(d) as unknown as { frames: Record<string, unknown>[] }; f1.frames[0].durationMs = 5000;
  assert.equal((parseCanvasDocument(f1) as { reason: string }).reason, "UNKNOWN_FIELD", "format 1 is frozen");
});

// ---- validation V1-V9 ----
test("V2-V8 and T-M2-3, T-M3-6: format-2 refusals name their field", () => {
  const base = SPOT(), fr = base.frames[1], el = base.elements.findIndex((e) => e.of?.[1] === "c" && e.type === "rect");
  const cases: [string, (d: CanvasDocument2) => void, CanvasReason, string][] = [
    ["page owner", (d) => { d.elements[0].of = ["l3", "page0"]; }, "INVALID_SEMANTICS", "elements[0].of[1]"],
    ["foreign scene", (d) => { d.elements[0].of = ["l3", "scene:zz:1"]; }, "INVALID_SEMANTICS", "elements[0].of[1]"],
    ["step names a scene", (d) => { d.lessons[0].steps[0].items = [`scene:${fr.id}`]; }, "INVALID_SEMANTICS", "lessons[0].steps[0].items[0]"],
    ["frame id above next", (d) => { const id = `l3:${d.lessons[0].next}`; d.frames[1].id = id; for (const e of d.elements) if (e.of?.[1] === `scene:${fr.id}`) e.of = ["l3", `scene:${id}`]; }, "INVALID_DOCUMENT", "frames[1].id"],
    ["duration low", (d) => { d.frames[0].durationMs = 999; }, "INVALID_NUMBER", "frames[0].durationMs"],
    ["duration high", (d) => { d.frames[0].durationMs = 120_001; }, "INVALID_NUMBER", "frames[0].durationMs"],
    ["duration fraction", (d) => { d.frames[0].durationMs = 1500.5; }, "INVALID_NUMBER", "frames[0].durationMs"],
    ["empty theme", (d) => { d.frames[0].theme = {}; }, "INVALID_DOCUMENT", "frames[0].theme"],
    ["bad theme colour", (d) => { d.frames[0].theme = { accent: "red" } as never; }, "INVALID_DOCUMENT", "frames[0].theme"],
    ["edited unsorted", (d) => { d.elements[el].edited = ["y", "x"]; }, "INVALID_SEMANTICS", `elements[${el}].edited`],
    ["edited unknown", (d) => { (d.elements[el] as { edited?: string[] }).edited = ["seed"]; }, "INVALID_SEMANTICS", `elements[${el}].edited`],
    ["edited key absent", (d) => { d.elements[el].edited = ["label"]; }, "INVALID_SEMANTICS", `elements[${el}].edited`],
    ["edited without of", (d) => { delete d.elements[el].of; delete d.elements[el].made; d.elements[el].edited = ["x"]; }, "INVALID_SEMANTICS", `elements[${el}].edited`],
    ["frame edited absent", (d) => { delete d.frames[0].wash; delete d.frames[0].glow; d.frames[0].edited = ["wash"]; }, "INVALID_SEMANTICS", "frames[0].edited"],
    ["frame edited unknown", (d) => { d.frames[0].edited = ["title" as never]; }, "INVALID_SEMANTICS", "frames[0].edited"],
    ["obj withdrawn", (d) => { (d.elements[el] as { obj?: string }).obj = "c"; }, "UNKNOWN_FIELD", `elements[${el}]`],
  ];
  for (const [what, change, reason, at] of cases) {
    const d = structuredClone(base); change(d);
    const r = refused2(d);
    assert.equal(r.ok, false, what); assert.equal(r.reason, reason, `${what}: ${r.at}`); assert.ok(r.at.startsWith(at), `${what}: ${r.at}`);
  }
  const ok = structuredClone(base);
  ok.frames[0] = { ...ok.frames[0], durationMs: 5000, theme: { accent: "#2f8f5b" }, paper: "#ffffff", edited: ["paper"] };
  ok.elements[el] = { ...ok.elements[el], fill: "#fff4d6", edited: ["fill"] };
  const text = serializeCanvasDocument2(ok);
  assert.equal(serializeCanvasDocument2(JSON.parse(text)), text, "round trip byte-identical");
  assert.match(text, /"durationMs":5000,"theme":\{"accent":"#2f8f5b"\},"edited":\["paper"\]\}/, "frame key order");
});

// ---- §7.1 compile ----
test("§7.1 compile: elements, then frames from the counter; scene furniture; unedited holds after upgrade", () => {
  const d = SPOT(), parts = d.elements.length;
  assert.deepEqual(d.frames.map((f) => f.id), [0, 1, 2].map((i) => `l3:${parts + i}`));
  assert.equal(d.lessons[0].next, parts + 3);
  assert.ok(d.elements.every((e) => !/^page/.test(e.of?.[1] ?? "")));
  assert.ok(unedited(d, "l3"), "a fresh format-2 lesson is unedited");
  assert.ok(unedited(up(doc1([one("l3", SPOT_B)])), "l3"), "an upgraded unedited lesson stays unedited (K4)");
  const moved = structuredClone(d); moved.elements[5].x += 3;
  assert.equal(unedited(moved, "l3"), undefined);
  assert.deepEqual(compileLesson(source("l3", SPOT_B), undefined, { frames: [{ id: "x" }] }), { ok: false, reason: "SCENE_MAP_MISMATCH" });
});

// ---- M1 stable scene identity ----
test("T-M1-1 sameScenes after an item edit keeps every frame id; out-of-scope frames and elements byte-identical", () => {
  const d = SPOT(), ids = sameScenes(d, "l3"), b = edit((x) => { x.steps[2].add[0].sub = "About half our oxygen"; });
  const r = done(recompileLesson2(d, "l3", src(b), ["c"], { scenes: ids, scope: [ids[2]] }));
  assert.deepEqual(r.document.frames.map((f) => f.id), ids);
  for (const e of d.elements) if (e.of?.[1] !== "c") assert.deepEqual(r.document.elements.find((x) => x.id === e.id), e);
  for (const f of d.frames.slice(0, 2)) assert.deepEqual(r.document.frames.find((x) => x.id === f.id), f);
  assert.ok(r.document.elements.some((e) => e.text?.includes("oxygen") && e.of?.[1] === "c"));
  assert.equal(JSON.stringify(done(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: ids })).document), JSON.stringify(d), "no change: same document");
});

test("T-M1-2 an explicit replacement retires every scene id and issues fresh counter ids; nothing kept by position", () => {
  const d = SPOT(), r = done(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true }));
  const old = d.frames.map((f) => f.id);
  assert.ok(old.every((id) => r.retired.includes(id) && !r.document.frames.some((f) => f.id === id)));
  assert.ok(r.document.frames.every((f) => Number(f.id.split(":")[1]) >= d.lessons[0].next));
  assert.ok(r.document.elements.every((e) => !old.some((id) => e.of?.[1] === `scene:${id}`)));
});

test("T-M1-3, T-M1-7 a map that does not fit is refused and changes nothing", () => {
  const d = SPOT(), before = JSON.stringify(d), [a, b] = sameScenes(d, "l3"), other = up(doc1([one("o1", SPOT_B, 3000)]));
  no(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: [a, b] }), "SCENE_MAP_MISMATCH");
  no(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: [a, b, "l3:999"] }), "SCENE_MAP_INVALID");
  no(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: [a, b, b] }), "SCENE_MAP_INVALID");
  const both: CanvasDocument2 = { format: 2, frames: [...d.frames, ...other.frames], elements: [...d.elements, ...other.elements], lessons: [...d.lessons, ...other.lessons] };
  assert.ok(parseCanvasDocument2(both).ok);
  no(recompileLesson2(both, "l3", src(SPOT_B), undefined, { scenes: [a, b, other.frames[0].id] }), "SCENE_MAP_INVALID");
  const painted = { ...SPOT_B, steps: SPOT_B.steps.slice(0, 1) }; // a change that alters the page count under sameScenes
  no(recompileLesson2(d, "l3", src(painted), undefined, { scenes: sameScenes(d, "l3") }), "SCENE_MAP_MISMATCH");
  assert.equal(JSON.stringify(d), before);
});

test("T-M1-4 swapping two scenes whose untargeted owners stay put is refused", () => {
  const d = SPOT(), [a, b, c] = sameScenes(d, "l3");
  const r = recompileLesson2(d, "l3", src(SPOT_B), ["c"], { scenes: [b, a, c] });
  no(r, "SCENE_MEMBERSHIP_CHANGED");
});

test("T-M1-5 an owner in scenes 1 and 3: a semantic edit scoped to scene 1 widens; scope {1, 3} passes", () => {
  const d = SPOT(), [s1, s2, s3] = d.frames, i = d.elements.findIndex((e) => e.of?.[1] === "a" && e.type === "text");
  d.elements[i] = { ...d.elements[i], x: d.elements[i].x + s3.x - s1.x }; // the same object also shown in scene 3
  const b = edit((x) => { x.steps[0].add[0].label = "of the planet is ocean"; });
  const r = recompileLesson2(d, "l3", src(b), ["a"], { scenes: sameScenes(d, "l3"), scope: [s1.id] });
  no(r, "SCOPE_WIDENS"); assert.equal((r as { at: string }).at, "a");
  const ok = done(recompileLesson2(d, "l3", src(b), ["a"], { scenes: sameScenes(d, "l3"), scope: [s1.id, s3.id] }));
  assert.deepEqual(ok.document.frames[1], s2);
  for (const e of d.elements) if (e.of?.[1] === "b" || e.of?.[1] === `scene:${s2.id}`) assert.deepEqual(ok.document.elements.find((x) => x.id === e.id), e);
});

test("T-M1-6 a centre in two frames is ambiguous for a targeted owner unless named; playback unchanged", () => {
  const d1 = doc1([one("l3", SPOT_B)]), [f0, f1] = d1.frames, edge = f0.x + f0.w;
  d1.frames[1] = { ...f1, x: edge - 10, w: f1.w + f1.x - (edge - 10) };
  const i = d1.elements.findIndex((e) => e.of?.[1] === "a" && e.type === "text");
  d1.elements[i] = { ...d1.elements[i], x: edge - 5 - d1.elements[i].w / 2 };
  const d = up(d1);
  assert.equal(flat(filmOf(d, "l3")), flat(filmOf(d1, "l3")), "first-match playback unchanged");
  const r = recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: sameScenes(d, "l3") });
  no(r, "SCENE_MEMBERSHIP_AMBIGUOUS"); assert.equal((r as { at: string }).at, "a");
  done(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: sameScenes(d, "l3"), named: [d.elements[i].id] }));
});

test("T-M1-8 insert, remove and reorder keep or retire ids; no retired id returns after undo, redo and restore", () => {
  const three = SPOT(), two = { ...SPOT_B, steps: SPOT_B.steps.slice(0, 2) };
  let floor = advanceFloor(EMPTY_FLOOR, three, 1);
  const h = new History<CanvasDocument2>(), ids3 = sameScenes(three, "l3") as string[];
  // remove: the kept scenes named, the dropped one retired with its furniture and its only owner
  const removed = done(recompileLesson2(three, "l3", src(two), undefined, { scenes: ids3.slice(0, 2) }));
  assert.ok(removed.retired.includes(ids3[2]) && !removed.document.frames.some((f) => f.id === ids3[2]) && !removed.document.elements.some((e) => e.of?.[1] === `scene:${ids3[2]}` || e.of?.[1] === "c"));
  h.push(three); floor = advanceFloor(floor, removed.document, 2);
  // insert: a new scene takes a fresh counter id above everything issued
  const inserted = done(recompileLesson2(removed.document, "l3", src(SPOT_B), undefined, { scenes: [...ids3.slice(0, 2), null] }));
  const fresh = inserted.document.frames[2].id;
  assert.ok(!ids3.includes(fresh) && Number(fresh.split(":")[1]) >= removed.document.lessons[0].next);
  // reorder (all owners targeted): ids unchanged, only order and geometry
  const order = inserted.document.frames.map((f) => f.id).reverse();
  const reordered = done(recompileLesson2(inserted.document, "l3", src(SPOT_B), undefined, { scenes: order }));
  assert.deepEqual(reordered.document.frames.map((f) => f.id), order);
  // undo to the three-scene snapshot: ids as snapshotted, counters raised to the floor; nothing retired comes back
  floor = advanceFloor(floor, reordered.document, 3);
  const back = raiseToFloor(h.undo(removed.document) as CanvasDocument2, floor);
  assert.deepEqual(sameScenes(back, "l3"), ids3);
  assert.ok(back.lessons[0].next >= reordered.document.lessons[0].next);
  assert.deepEqual(h.redo(back), removed.document);
  const again = done(recompileLesson2(back, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true }));
  const ever = new Set([three, removed.document, inserted.document, reordered.document].flatMap((x) => [...x.frames.map((f) => f.id), ...x.elements.map((e) => e.id)]));
  assert.ok(again.issued.every((id) => !ever.has(id)), "no id issued twice");
});

test("T-M1-9 scenesOf returns frame ids; shots match frames by id even at one place", () => {
  const d = SPOT(), s = scenesOf(d, "l3");
  assert.deepEqual(s.map((x) => x.id), d.frames.map((f) => f.id));
  assert.ok(s.every((x, i) => x.index === i && x.effective === x.end - x.start && x.requestedMs === undefined));
  const twin = structuredClone(d), dx = d.frames[1].x - d.frames[0].x;
  twin.frames[1] = { ...twin.frames[1], x: twin.frames[0].x };
  for (const e of twin.elements) if (e.of?.[1] === `scene:${d.frames[1].id}` || e.of?.[1] === "b") e.x -= dx;
  const f = filmOf(twin, "l3") as Film;
  assert.ok(f.shots.some((x) => x.frame === d.frames[1].id), "the second scene keeps its own shot");
});

// ---- M2 composite objects ----
test("T-M2-1, T-M2-2 one owner is one logical object; an owner operation touches only that owner", () => {
  for (const [k, b] of BOARDS) {
    const d = up(doc1([one(k, b)])), by = new Map<string, CanvasElement[]>();
    for (const e of d.elements) if (e.of) by.set(e.of[1], [...(by.get(e.of[1]) ?? []), e]);
    for (const els of by.values()) assert.equal(new Set(els.map((e) => e.id)).size, els.length);
  }
  const d = RAG(), b = structuredClone(BEFORE_AFTER); ((b.steps[1] as { add: { sub: string }[] }).add[0]).sub = "Top three passages";
  const r = done(recompileLesson2(d, "l3", src(b), ["docs"], { scenes: sameScenes(d, "l3") }));
  const changed = r.document.elements.filter((e) => !same(e, d.elements.find((x) => x.id === e.id)));
  assert.ok(changed.length > 0 && changed.every((e) => e.of?.[1] === "docs"));
});

// ---- M3 styles and overrides ----
const restyled = (b: Board, theme: LessonSource["theme"]) => ({ ...src(b), theme });
test("T-M3-1 an edited fill survives a story restyle; made stays the compiler's; not reported", () => {
  const d = RAG(), i = d.elements.findIndex((e) => e.of?.[1] === "docs" && e.type === "rect"), theme = { accent: "#2f8f5b", ink: "#111111" };
  d.elements[i] = { ...d.elements[i], fill: "#fff4d6", edited: ["fill"] };
  const r = done(recompileLesson2(d, "l3", restyled(BEFORE_AFTER, theme), undefined, { scenes: sameScenes(d, "l3") }));
  const e = r.document.elements.find((x) => x.id === d.elements[i].id) as CanvasElement;
  const fresh = (compileLesson({ ...source("l3", BEFORE_AFTER), theme }, undefined, {}) as Ok).elements[i];
  assert.equal(e.fill, "#fff4d6"); assert.deepEqual(e.edited, ["fill"]);
  assert.equal(e.made, fresh.made, "made is the new compiler fingerprint"); assert.notEqual(e.made, fingerprint(e));
  assert.ok(!r.replaced.includes(e.id));
});

test("T-M3-2 edited x and fill: fill kept, x recompiled, edited becomes [fill], reported", () => {
  const d = RAG(), i = d.elements.findIndex((e) => e.of?.[1] === "docs" && e.type === "rect"), x = d.elements[i].x;
  d.elements[i] = { ...d.elements[i], x: x + 40, fill: "#fff4d6", edited: ["fill", "x"] };
  const r = done(recompileLesson2(d, "l3", src(BEFORE_AFTER), undefined, { scenes: sameScenes(d, "l3") }));
  const e = r.document.elements.find((y) => y.id === d.elements[i].id) as CanvasElement;
  assert.equal(e.x, x); assert.equal(e.fill, "#fff4d6"); assert.deepEqual(e.edited, ["fill"]);
  assert.ok(r.replaced.includes(e.id));
});

test("T-M3-3 a legacy edit (made mismatch, no edited) keeps 6172140 behaviour: new values, reported", () => {
  const d1 = doc1([one("l3", BEFORE_AFTER)]), i = d1.elements.findIndex((e) => e.of?.[1] === "docs" && e.type === "rect");
  d1.elements[i] = { ...d1.elements[i], fill: "#fff4d6" };
  const r1 = recompileLesson(d1, "l3", src(BEFORE_AFTER)), r2 = done(recompileLesson2(up(d1), "l3", src(BEFORE_AFTER), undefined, { scenes: sameScenes(d1, "l3") }));
  assert.ok(r1.ok);
  const a = (r1 as { document: CanvasDocument }).document.elements[i], b = r2.document.elements.find((e) => e.id === a.id) as CanvasElement;
  assert.equal(b.fill, a.fill); assert.notEqual(b.fill, "#fff4d6");
  assert.ok(r2.replaced.includes(a.id) && (r1 as { replaced: string[] }).replaced.includes(a.id));
});

test("T-M3-4, T-M3-5 scene themes inherit per key; surface precedence user > scene theme > story theme > preset", () => {
  assert.deepEqual(sceneTheme({ theme: { accent: "#111111", ink: "#222222" } }, { theme: { accent: "#2f8f5b" } }), { accent: "#2f8f5b", ink: "#222222" });
  assert.equal(sceneTheme({}, {}), undefined);
  const d = SPOT(), [, b, c] = d.frames, preset = d.frames[0].paper, story = { paper: "#f5f5ff", ink: "#111111" };
  d.frames[1] = { ...b, theme: { paper: "#fafaf0", accent: "#2f8f5b" } };
  d.frames[2] = { ...c, paper: "#ffffff", edited: ["paper"] };
  const r = done(recompileLesson2(d, "l3", restyled(SPOT_B, story), undefined, { scenes: sameScenes(d, "l3") }));
  const [x, y, z] = r.document.frames;
  assert.equal(x.paper, "#f5f5ff", "story theme over preset"); assert.notEqual(preset, "#f5f5ff");
  assert.equal(y.paper, "#fafaf0", "scene theme over story theme"); assert.deepEqual(y.theme, { paper: "#fafaf0", accent: "#2f8f5b" });
  assert.equal(z.paper, "#ffffff", "the user's surface over everything"); assert.deepEqual(z.edited, ["paper"]);
  assert.deepEqual((filmOf(r.document, "l3") as Film).pages.map((p) => p.paper), ["#f5f5ff", "#fafaf0", "#ffffff"], "the renderer reads Frame.paper only");
  // the scene's drawing is the story drawn with its effective theme: the story's new ink reaches it
  const want = (compileLesson({ ...source("l3", SPOT_B), theme: { ...story, paper: "#fafaf0", accent: "#2f8f5b" } }) as Ok).elements.filter((e) => e.of?.[1] === "page1");
  assert.deepEqual(r.document.elements.filter((e) => e.of?.[1] === `scene:${y.id}`).map((e) => [e.stroke, e.fill]), want.map((e) => [e.stroke, e.fill]));
});

// ---- §7.5 duration ----
test("duration: absent is identical; a floor holds before the next shot; nothing is compressed; unvisited is 0", () => {
  const d = SPOT(), base = filmOf(d, "l3") as Film, s = scenesOf(d, "l3", base);
  const two = structuredClone(d), want = Math.ceil((s[1].end - s[1].start + 2.35) * 1000);
  two.frames[1].durationMs = want;
  const f = filmOf(two, "l3") as Film, hold = want / 1000 - (s[1].end - s[1].start), t = scenesOf(two, "l3", f);
  assert.ok(Math.abs(t[1].effective - want / 1000) < 1e-9 && t[1].requestedMs === want);
  assert.ok(Math.abs(t[2].start - (s[2].start + hold)) < 1e-9);
  assert.ok(Math.abs(f.duration - (base.duration + hold)) < 1e-9);
  base.clips.forEach((c, i) => { assert.ok(Math.abs((f.clips[i].end - f.clips[i].start) - (c.end - c.start)) < 1e-9, "narration never cut"); });
  for (const [id, at] of base.born) assert.ok(Math.abs((f.born.get(id) as number) - (at >= s[2].start ? at + hold : at)) < 1e-9);
  const short = structuredClone(d); short.frames[1].durationMs = 1000;
  assert.equal(flat(filmOf(short, "l3")), flat(base), "a request below the derived time changes nothing");
  const last = structuredClone(d); last.frames[2].durationMs = 120_000;
  assert.ok(Math.abs((filmOf(last, "l3") as Film).duration - (s[2].start + 120)) < 1e-9, "the last scene holds to the end");
  const lone = structuredClone(d); lone.frames.push({ ...d.frames[0], id: `l3:${d.lessons[0].next}`, x: 9000, durationMs: 60_000 }); lone.lessons[0].next++;
  assert.ok(parseCanvasDocument2(lone).ok);
  assert.equal(scenesOf(lone, "l3")[3].effective, 0);
  assert.equal((filmOf(lone, "l3") as Film).duration, base.duration, "a scene the camera never visits adds no time");
});

test("the 600 s story cap is a gate, not a document rule: a long story stays valid and playable", () => {
  const d = SPOT();
  for (const f of d.frames) f.durationMs = 120_000;
  assert.equal(STORY_MAX_SECONDS, 600);
  assert.equal(storyTooLong(d, "l3"), false, "3 x 120 s");
  assert.equal(storyTooLong(d, "l3", () => 300), true, "long narration is never cut, so the story is over the cap");
  assert.ok(parseCanvasDocument2(d).ok && (filmOf(d, "l3", () => 300) as Film).duration > 600, "still a valid, playable document");
});

// ---- M5 identity ----
test("T-M5-6 a frame id returning as an element, or changing lesson, conflicts; restore passes; absent reuse is not checked (N1)", () => {
  const d = SPOT(), fr = d.frames[0];
  const asEl = structuredClone(d); asEl.elements[0] = { ...asEl.elements[0], id: fr.id };
  assert.deepEqual(checkIdentity(EMPTY_FLOOR, d, asEl), { ok: false, reason: "IDENTITY_CONFLICT", at: "elements[0].type" });
  const moved = structuredClone(d); moved.frames[0] = { ...fr, lesson: "o1" };
  assert.deepEqual(checkIdentity(EMPTY_FLOOR, d, moved), { ok: false, reason: "IDENTITY_CONFLICT", at: "frames[0].lesson" });
  const asFrame = structuredClone(d); asFrame.frames[0] = { ...fr, id: d.elements[0].id };
  assert.deepEqual(checkIdentity(EMPTY_FLOOR, d, asFrame), { ok: false, reason: "IDENTITY_CONFLICT", at: "frames[0].id" });
  const removed = done(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true })).document;
  assert.deepEqual(checkIdentity(EMPTY_FLOOR, removed, d), { ok: true }, "a removed scene restored by undo or version restore passes");
  const d1 = doc1([one("l3", SPOT_B)]), c1 = structuredClone(d1); c1.elements[0] = { ...c1.elements[0], id: d1.frames[0].id };
  assert.deepEqual(checkIdentity(EMPTY_FLOOR, d1, c1), { ok: true }, "format 1 is checked exactly as before");
});

test("T-M5-7 a format-1 version restored into a format-2 project: upgrade, raise to the floor, no id reissued", () => {
  const v1 = doc1([one("l3", SPOT_B)]), now = done(recompileLesson2(up(v1), "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true })).document;
  const floor = advanceFloor(advanceFloor(EMPTY_FLOOR, v1, 1), now, 2), back = raiseToFloor(up(v1), floor);
  assert.ok(back.lessons[0].next >= now.lessons[0].next);
  const next = done(recompileLesson2(back, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true }));
  const seen = new Set([...now.elements, ...now.frames, ...v1.elements, ...v1.frames].map((x) => x.id));
  assert.ok(next.issued.every((id) => !seen.has(id)));
});

test("undo and redo of format-2 snapshots keep ids and edited metadata", () => {
  const d = SPOT(), i = d.elements.findIndex((e) => e.of?.[1] === "c" && e.type === "rect");
  const edited = structuredClone(d); edited.elements[i] = { ...edited.elements[i], fill: "#fff4d6", edited: ["fill"] }; edited.frames[0] = { ...edited.frames[0], durationMs: 4000 };
  const h = new History<CanvasDocument2>();
  h.push(edited);
  const after = done(recompileLesson2(edited, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true })).document;
  const back = h.undo(after) as CanvasDocument2;
  assert.equal(serializeCanvasDocument2(back), serializeCanvasDocument2(edited));
  assert.equal(serializeCanvasDocument2(h.redo(back) as CanvasDocument2), serializeCanvasDocument2(after));
});

// ---- budget ----
test("budget: the 40-lesson fixture upgrades, recompiles and plays within the envelope", () => {
  const t0 = performance.now(), d = up(FORTY()), t1 = performance.now();
  assert.ok(serializeCanvasDocument2(d).length <= 4 * 1024 * 1024);
  const key = d.lessons[11].key, b = BOARDS[11 % BOARDS.length][1];
  const t2 = performance.now(), r = recompileLesson2(d, key, src(b), undefined, { scenes: sameScenes(d, key) }), t3 = performance.now();
  assert.ok(r.ok, JSON.stringify(r));
  for (const l of d.lessons) filmOf(d, l.key);
  const t4 = performance.now(), heap = process.memoryUsage().heapUsed / 2 ** 20;
  console.log(`C2a.1 budget: upgrade ${(t1 - t0).toFixed(0)} ms, recompile ${(t3 - t2).toFixed(0)} ms, 40 films ${(t4 - t3).toFixed(0)} ms, heap ${heap.toFixed(0)} MB`);
  assert.ok(heap <= 256, `heap ${heap} MB`);
});

// ---- STRICT review 1 corrections ----
test("R1-1 a named unplaced element passes under a scope that holds its owner's scenes", () => {
  const d1 = doc1([one("l3", SPOT_B)]), [f0, f1] = d1.frames, edge = f0.x + f0.w;
  d1.frames[1] = { ...f1, x: edge - 10, w: f1.w + f1.x - (edge - 10) };
  const i = d1.elements.findIndex((e) => e.of?.[1] === "a" && e.type === "text");
  d1.elements[i] = { ...d1.elements[i], x: edge - 5 - d1.elements[i].w / 2 };
  const d = up(d1), ids = sameScenes(d, "l3") as string[];
  no(recompileLesson2(d, "l3", src(SPOT_B), ["a"], { scenes: ids, scope: ids }), "SCENE_MEMBERSHIP_AMBIGUOUS");
  done(recompileLesson2(d, "l3", src(SPOT_B), ["a"], { scenes: ids, scope: ids, named: [d.elements[i].id] }));
  no(recompileLesson2(d, "l3", src(SPOT_B), ["a"], { scenes: ids, scope: ["l3:nope"] }), "SCENE_MAP_INVALID");
});

test("R1-2 a reorder moves each kept scene's furniture with its frame", () => {
  const d = SPOT(), [a, b, c] = sameScenes(d, "l3") as string[];
  const r = done(recompileLesson2(d, "l3", src(SPOT_B), ["a", "b", "c"], { scenes: [c, b, a] }));
  for (const e of r.document.elements) {
    const id = e.of?.[1]?.startsWith("scene:") ? e.of[1].slice(6) : undefined, f = r.document.frames.find((x) => x.id === id);
    if (f) assert.ok(e.x + e.w / 2 >= f.x && e.x + e.w / 2 <= f.x + f.w, `${e.id} drawn inside ${id}`);
  }
});

test("R1-4 a new item named footer is refused on recompile even when the story has a footer", () => {
  const W = SAMPLES.whiteboard as Board, p = story("w", W); assert.ok(p.ok);
  const d = (p as { document: CanvasDocument2 }).document;
  assert.ok(d.elements.some((e) => e.of?.[1] === "footer"), "the story has a footer");
  const clash = structuredClone(W); (clash.steps[0] as { add: Record<string, unknown>[] }).add.push({ id: "footer", type: "box", at: 7, title: "Clash" });
  assert.ok(one("t", clash).lesson.items.some((i) => i.type === "box" && i.id === "footer"), "the builder keeps the clashing item");
  no(recompileLesson2(d, "w", src(clash), undefined, { scenes: sameScenes(d, "w") }), "RESERVED_ITEM_ID");
});

test("R1-8 a redraw of a stored story is not new content: its legacy page-like item compiles in place", () => {
  const c = compileLesson(named("page9")) as Ok;
  assert.ok(compileLesson(named("page9"), undefined, { frames: c.frames.map((f) => ({ id: f.id })) }).ok);
});

// ---- review 2 (N1-N4) ----
const FOURTH = { say: "Whales sing.", add: [{ id: "d", type: "box", at: 0, title: "Song", sub: "Whales sing for hours", icon: "cloud" }] };
const grown = (id: string) => { const b = edit((x) => { x.steps[0].add[0].id = id; x.steps.push(structuredClone(FOURTH) as never); }); return b; };
test("N1 a legacy page-like item is never turned into furniture when the story grows past it: refused at the item", () => {
  const d1 = doc1([compileLesson(named("page3")) as Ok]), a = up(d1), ids = sameScenes(a, "l2"), own = (d: CanvasDocument2) => d.elements.filter((e) => e.of?.[1] === "page3").map((e) => e.id);
  assert.equal(one("t", grown("page3")).frames.length, 4, "the edit adds a fourth page");
  const before = JSON.stringify(a);
  for (const targets of [undefined, ["d"], ["page3", "d"]]) assert.deepEqual(recompileLesson2(a, "l2", src(grown("page3")), targets, { scenes: [...ids, null] }), { ok: false, reason: "RESERVED_ITEM_ID", at: "page3" });
  assert.deepEqual(compileLesson({ ...src(grown("page3")), key: "l2" }, undefined, { frames: [...ids, "l2:new"].map((id) => ({ id: id as string })) }), { ok: false, reason: "RESERVED_ITEM_ID" });
  assert.equal(JSON.stringify(a), before, "the stored story is untouched");
  // below n the item keeps its owner and ids while the story grows
  const a9 = up(doc1([compileLesson(named("page9")) as Ok])), kept = own(a9).length ? own(a9) : a9.elements.filter((e) => e.of?.[1] === "page9").map((e) => e.id);
  const r = done(recompileLesson2(a9, "l2", src(grown("page9")), ["d"], { scenes: [...sameScenes(a9, "l2"), null] }));
  assert.deepEqual(r.document.elements.filter((e) => e.of?.[1] === "page9").map((e) => e.id), kept);
  assert.ok(!r.document.elements.some((e) => kept.includes(e.id) && e.of?.[1] !== "page9"), "never furniture");
});

test("N2 retired elements that carried user edits are reported (scene removal and explicit replacement)", () => {
  const d = structuredClone(SPOT()), ids = sameScenes(d, "l3") as string[];
  const c = d.elements.findIndex((e) => e.of?.[1] === "c"), t = d.elements.findIndex((e) => e.of?.[1] === `scene:${ids[0]}` && e.type === "text");
  d.elements[c] = { ...d.elements[c], stroke: "#123456", edited: ["stroke"] };
  d.elements[t] = { ...d.elements[t], stroke: "#654321", edited: ["stroke"] };
  const removed = done(recompileLesson2(d, "l3", src({ ...SPOT_B, steps: SPOT_B.steps.slice(0, 2) }), undefined, { scenes: ids.slice(0, 2) }));
  assert.ok(removed.retired.includes(d.elements[c].id) && removed.replaced.includes(d.elements[c].id));
  const replaced = done(recompileLesson2(d, "l3", src(SPOT_B), undefined, { scenes: [null, null, null], replace: true }));
  assert.ok(replaced.retired.includes(d.elements[t].id) && replaced.replaced.includes(d.elements[t].id), "retired furniture override reported");
  assert.equal(replaced.document.elements.find((e) => e.id === d.elements[c].id)?.stroke, "#123456", "a surviving style edit is kept, not reported (S3)");
});

test("N3 a user's own move (or an element left between frames) does not block a targeted edit of another owner", () => {
  const d = structuredClone(SPOT()), [f0, f1, f2] = d.frames, i = d.elements.findIndex((e) => e.of?.[1] === "a" && e.type === "text");
  d.elements[i] = { ...d.elements[i], x: f2.x + f2.w / 2 - d.elements[i].w / 2 };
  done(recompileLesson2(d, "l3", src(SPOT_B), ["c"], { scenes: sameScenes(d, "l3") }));
  d.elements[i] = { ...d.elements[i], x: (f0.x + f0.w + f1.x) / 2 - d.elements[i].w / 2 };
  done(recompileLesson2(d, "l3", src(SPOT_B), ["c"], { scenes: sameScenes(d, "l3") }));
  no(recompileLesson2(SPOT(), "l3", src(SPOT_B), ["c"], { scenes: [f1.id, f0.id, f2.id] }), "SCENE_MEMBERSHIP_CHANGED"); // the map still may not move it
});

test("N4 a redraw with kept counter-form frame ids returns a counter above them", () => {
  const d = SPOT(), c = compileLesson(source("l3", SPOT_B), { x: 0, y: 0 }, { frames: d.frames.map((f) => ({ id: f.id })) }) as Ok;
  assert.ok(c.ok && d.frames.every((f) => Number(f.id.split(":")[1]) < c.lesson.next));
  assert.ok(parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] }).ok);
});

test("F1 (review 3) restyled-only owners still make their map claim: swapping their pages is refused", () => {
  const swapped = edit((x) => { x.steps.splice(0, 2, x.steps[1], x.steps[0]); });
  no(recompileLesson2(SPOT(), "l3", src(swapped), [], { scenes: sameScenes(SPOT(), "l3") }), "SCENE_MEMBERSHIP_CHANGED");
  const d = structuredClone(SPOT());
  d.elements = d.elements.map((e) => (e.of?.[1] === "a" || e.of?.[1] === "b" ? { ...e, stroke: "#123456", edited: ["stroke"] } : e));
  no(recompileLesson2(d, "l3", src(swapped), [], { scenes: sameScenes(d, "l3") }), "SCENE_MEMBERSHIP_CHANGED");
});

test("F2 (review 3) a redraw's element ids skip kept counter-form frame ids", () => {
  const four = edit((x) => { x.steps.push(structuredClone(FOURTH) as never); }), d = SPOT();
  const ins = done(recompileLesson2(d, "l3", src(four), undefined, { scenes: [...sameScenes(d, "l3"), null] })).document;
  const c = compileLesson(source("l3", four), { x: ins.frames[0].x, y: ins.frames[0].y }, { frames: ins.frames.map((f) => ({ id: f.id })) }) as Ok;
  assert.ok(c.ok && c.elements.length > Math.min(...ins.frames.map((f) => Number(f.id.split(":")[1]))), "the drawing reaches the frame ids");
  const frameIds = new Set(c.frames.map((f) => f.id));
  assert.ok(!c.elements.some((e) => frameIds.has(e.id)));
  assert.ok(parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] }).ok);
});

// ---- rev 3 §7.2: explicit operations ----
test("§7.2 rev 3: an all-null map needs explicit replace, which targets everything, keeps scope protection and reports reset scenes", () => {
  const d = SPOT(), all = [null, null, null], b = edit((x) => { x.steps[2].add[0].sub = "About half"; });
  no(recompileLesson2(d, "l3", src(b), ["c"], { scenes: all }), "REPLACE_REQUIRED");
  no(recompileLesson2(d, "l3", src(b), undefined, { scenes: all }), "REPLACE_REQUIRED");
  assert.equal((recompileLesson2(d, "l3", src(b), ["c"], { scenes: all, replace: true }) as { reason: string }).reason, "SCENE_MAP_INVALID");
  assert.equal((recompileLesson2(d, "l3", src(b), undefined, { scenes: [d.frames[0].id, null, null], replace: true }) as { reason: string }).reason, "SCENE_MAP_INVALID");
  no(recompileLesson2(d, "l3", src(b), undefined, { scenes: all, replace: true, scope: [d.frames[2].id] }), "SCOPE_WIDENS");
  // insertion with the changed owner targeted: kept scenes keep their ids and content, the new page takes a fresh id
  const step = { say: "Seas are salty.", add: [{ id: "d", type: "stat", at: 0, value: "3.5%", label: "salt", tone: "blue" }] };
  const last = edit((x) => { (x.steps as unknown[]).push(step); }), first = edit((x) => { (x.steps as unknown[]).unshift(step); });
  const ins = done(recompileLesson2(d, "l3", src(last), ["d"], { scenes: [...sameScenes(d, "l3"), null] }));
  assert.deepEqual(ins.document.frames.slice(0, 3).map((f) => f.id), sameScenes(d, "l3"));
  // insertion in front moves the kept scenes: their content must be targeted too, else it would stay behind (refused)
  no(recompileLesson2(d, "l3", src(first), ["d"], { scenes: [null, ...sameScenes(d, "l3")] }), "SCENE_MEMBERSHIP_CHANGED");
  const front = done(recompileLesson2(d, "l3", src(first), ["a", "b", "c", "d"], { scenes: [null, ...sameScenes(d, "l3")] }));
  assert.deepEqual(front.document.frames.slice(1).map((f) => f.id), sameScenes(d, "l3"));
  // a map that does not say where untargeted content went is refused, never guessed
  no(recompileLesson2(d, "l3", src(first), ["d"], { scenes: [...sameScenes(d, "l3"), null] }), "SCENE_MEMBERSHIP_CHANGED");
  const custom = structuredClone(d); custom.frames[1].durationMs = 5000;
  const i = custom.elements.findIndex((e) => e.of?.[1] === "c" && e.type === "rect");
  custom.elements[i] = { ...custom.elements[i], fill: "#fff4d6", edited: ["fill"] };
  const r = done(recompileLesson2(custom, "l3", src(b), undefined, { scenes: all, replace: true }));
  assert.equal(JSON.stringify(r.reset), JSON.stringify([d.frames[1].id]), "scene-level customisation of a retired scene is reported, not carried");
  assert.equal(r.document.elements.find((e) => e.id === custom.elements[i].id)?.fill, "#fff4d6", "element style overrides follow their owner");
  // two rects told apart only by the edited fill, both edited: they cannot be paired, so the loss is reported, never silent
  const both = structuredClone(custom), j = both.elements.findIndex((e, k) => k !== i && e.of?.[1] === "c" && e.type === "rect");
  both.elements[j] = { ...both.elements[j], fill: "#ffeedd", edited: ["fill"] };
  const lost = done(recompileLesson2(both, "l3", src(b), undefined, { scenes: all, replace: true }));
  assert.ok([i, j].every((k) => lost.replaced.includes(both.elements[k].id) && lost.retired.includes(both.elements[k].id)));
});

// ---- final acceptance ----
test("T-M3-5 a scene item's background beats the scene theme's paper; the user's surface beats both", () => {
  const C = SAMPLES.creative as Board, p = story("cr", C); assert.ok(p.ok);
  const d = (p as { document: CanvasDocument2 }).document, ids = sameScenes(d, "cr") as string[];
  const items = C.steps.map((s) => (s as { add: { bg?: string }[] }).add[0].bg);
  const dark = items.indexOf("navy"), light = items.findIndex((x) => x === "lilac" || x === "peach");
  assert.ok(dark >= 0 && light >= 0);
  const navy = d.frames[dark].paper;
  for (const k of [dark, light]) d.frames[k] = { ...d.frames[k], theme: { paper: "#fafaf0" } };
  const r = done(recompileLesson2(d, "cr", src(C), undefined, { scenes: ids }));
  assert.equal(r.document.frames[dark].paper, navy, "the scene item's background wins over Frame.theme.paper");
  assert.equal(r.document.frames[light].paper, "#fafaf0", "with no item background, the scene theme's paper applies");
  const u = structuredClone(r.document); u.frames[dark] = { ...u.frames[dark], paper: "#ffffff", edited: ["paper"] };
  assert.equal(done(recompileLesson2(u, "cr", src(C), undefined, { scenes: ids })).document.frames[dark].paper, "#ffffff", "the user's surface wins");
});

test("S5 historical format-1 edits are preserved conservatively through upgrade and recompile", () => {
  const d1 = doc1([one("l3", SPOT_B)]), at = (o: string, t?: string) => d1.elements.findIndex((e) => e.of?.[1] === o && (!t || e.type === t));
  const a = at("a", "text"), bb = at("b", "text"), c = at("c", "rect");
  d1.elements[a] = { ...d1.elements[a], x: d1.elements[a].x + 4 };      // the owner the edit targets
  d1.elements[bb] = { ...d1.elements[bb], x: d1.elements[bb].x + 6 };   // untargeted: moved
  d1.elements[c] = { ...d1.elements[c], fill: "#fff4d6" };              // untargeted: restyled
  d1.elements.push({ ...d1.elements[c], id: "mine1", of: undefined, made: undefined, x: 5 }); // manual
  for (const k of ["of", "made"] as const) delete (d1.elements.at(-1) as Record<string, unknown>)[k];
  assert.ok(parseCanvasDocument(d1).ok);
  const d2 = up(d1);
  assert.ok(d2.elements.every((e) => e.edited === undefined), "the upgrade invents no per-key record");
  d1.elements.forEach((e, i) => assert.equal(JSON.stringify(canonical({ ...d2.elements[i], of: undefined })), JSON.stringify(canonical({ ...e, of: undefined }))));
  const b = edit((x) => { x.steps[0].add[0].label = "of the planet is ocean"; });
  const r1 = recompileLesson(d1, "l3", src(b), ["a"]) as { ok: true; document: CanvasDocument; replaced: string[] };
  const r2 = done(recompileLesson2(d2, "l3", src(b), ["a"], { scenes: sameScenes(d2, "l3") }));
  assert.ok(r1.ok);
  for (const i of [bb, c, d1.elements.length - 1]) assert.deepEqual(r2.document.elements.find((e) => e.id === d2.elements[i].id), d2.elements[i], "untargeted edits and manual content untouched");
  assert.deepEqual([...r2.replaced].sort(), [...r1.replaced].sort(), "targeted legacy edits reported exactly as in format 1");
  assert.ok(r2.replaced.includes(d1.elements[a].id));
  const strip = (d: { elements: CanvasElement[] }) => JSON.stringify(d.elements.map((e) => canonical({ ...e, of: undefined })));
  assert.equal(strip(r2.document), strip(r1.document), "same values as the format-1 path");
});

test("preview/export source frames: format 1 and its upgrade give the same camera, scene, caption and visible set at every frame", () => {
  const docs = [...BOARDS.map(([k, b]) => doc1([one(k, b)])), doc1([compileLesson(named("page9")) as Ok])];
  for (const d1 of docs) {
    const d2 = up(d1), key = d1.lessons[0].key, f1 = filmOf(d1, key) as Film, f2 = filmOf(d2, key) as Film;
    assert.equal(f1.duration, f2.duration);
    for (let t = 0; t <= f1.duration; t += 1 / 30) {
      const seen = (f: Film) => [...f.born].filter(([, b]) => b <= t).map(([id]) => id).join();
      assert.deepEqual([lookAt(f2, t), sceneAt(f2, t), clipAt(f2, t)?.text, seen(f2)], [lookAt(f1, t), sceneAt(f1, t), clipAt(f1, t)?.text, seen(f1)], `${key} at ${t}`);
    }
  }
});

// ---- C3.0 (03-c3-structured-ai-editing.spec.md rev 3 §5): NB3, F5, F3 ----
const CREATIVE = () => { const p = story("cr", SAMPLES.creative as Board); assert.ok(p.ok); return (p as { document: CanvasDocument2 }).document; };
const without = (b: Board, i: number): Board => ({ ...b, steps: b.steps.filter((_, k) => k !== i) });

test("C3.0 NB3 a re-pointed compiled arrow whose new end an edit retires lets go of it and of its edited mark", () => {
  const p = story("k", KAFKA); assert.ok(p.ok);
  const d = structuredClone((p as { document: CanvasDocument2 }).document);
  const a = d.elements.findIndex((e) => e.of?.[1] === "link:producer>broker" && e.type === "arrow"), post = d.elements.find((e) => e.of?.[1] === "post");
  assert.ok(a >= 0 && post);
  d.elements[a] = { ...d.elements[a], end: post.id, edited: ["end"] }; // the user tied the arrow to the post office
  assert.ok(parseCanvasDocument2(d).ok, "the re-pointed arrow is a valid document");
  const gone = { ...KAFKA, steps: KAFKA.steps.map((s, i) => (i === 0 ? { ...s, add: [] } : s)) } as Board; // an edit removes the post office
  const r = done(recompileLesson2(d, "k", src(gone), ["post"], { scenes: sameScenes(d, "k") }));
  const arrow = r.document.elements.find((e) => e.id === d.elements[a].id);
  assert.ok(arrow && arrow.end === undefined && arrow.endPort === undefined && arrow.edited === undefined, JSON.stringify(arrow));
  assert.ok(r.detached.includes(d.elements[a].id) && r.retired.includes(post.id));
  assert.equal(arrow.start, d.elements[a].start, "the end still tied stays tied");
});

test("C3.0 F5 removing a customised scene reports reset under any plan; an uncustomised removal reports []", () => {
  const d = CREATIVE(), ids = sameScenes(d, "cr") as string[], C = SAMPLES.creative as Board;
  const custom = structuredClone(d); custom.frames[2] = { ...custom.frames[2], durationMs: 6000 };
  const r = done(recompileLesson2(custom, "cr", src(without(C, 2)), undefined, { scenes: ids.filter((_, k) => k !== 2) }));
  assert.ok(r.retired.includes(ids[2]));
  assert.equal(JSON.stringify(r.reset), JSON.stringify([ids[2]]), "probe V7: the retired scene's duration is reported");
  const themed = structuredClone(d); themed.frames[2] = { ...themed.frames[2], theme: { accent: "#0f766e" } };
  assert.equal(JSON.stringify(done(recompileLesson2(themed, "cr", src(without(C, 2)), undefined, { scenes: ids.filter((_, k) => k !== 2) })).reset), JSON.stringify([ids[2]]));
  const surfaced = structuredClone(d); surfaced.frames[2] = { ...surfaced.frames[2], paper: "#fff7ed", edited: ["paper"] };
  assert.equal(JSON.stringify(done(recompileLesson2(surfaced, "cr", src(without(C, 2)), undefined, { scenes: ids.filter((_, k) => k !== 2) })).reset), JSON.stringify([ids[2]]));
  assert.equal(JSON.stringify(done(recompileLesson2(d, "cr", src(without(C, 3)), undefined, { scenes: ids.filter((_, k) => k !== 3) })).reset), JSON.stringify([]), "uncustomised removal");
  assert.equal(JSON.stringify(done(recompileLesson2(d, "cr", src(C), undefined, { scenes: ids })).reset), JSON.stringify([]), "nothing retired");
});

test("C3.0 F3 not reached: no sample draws a content owner in two frames, so the drawn/planned claim is always one scene", () => {
  // F3 (C2a contract §16) needs an owner the compiler plans in several scenes with some of its elements moved. The
  // compiler places every content owner of every sample in exactly one frame, so the refusal cannot arise from compiled
  // output; SCENE_MEMBERSHIP_CHANGED stays unrelaxed (C3 §4.4 S9). If this fails, F3 has become reachable: add the
  // reproducing case before any relaxation
  for (const [k, b] of BOARDS) {
    const c = compileLesson(source(k, b), { x: 0, y: 0 }, {}) as Ok;
    assert.ok(c.ok, k);
    const at = new Map<string, Set<string>>();
    for (const e of c.elements) {
      const o = e.of?.[1];
      if (!o || o.startsWith("scene:")) continue;
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2, hit = c.frames.filter((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
      at.set(o, (at.get(o) ?? new Set()).add(hit.length === 1 ? hit[0].id : "?"));
    }
    for (const [o, s] of at) assert.equal(s.size, 1, `${k}: ${o} drawn in ${[...s].join(", ")}`);
  }
});
