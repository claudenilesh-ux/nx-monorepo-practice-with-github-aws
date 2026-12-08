// V2.03C-U1: stable identities and the lesson compiler (U1.6-U1.11 and the U1-Q4 safeguards).
import assert from "node:assert/strict";
import { BEFORE_AFTER, MOTION, SAMPLES } from "./samples";
import { KAFKA, slotsUsed, startBoard, type Board } from "./board";
import { DEFAULT, fromShot, move, type El } from "./elements";
import { Session } from "./session";
import { film } from "./timeline";
import { compileLesson, recompileLesson, type Compiled, type Recompiled } from "./compile";
import { canonical, parseCanvasDocument, serializeCanvasDocument, type CanvasDocument, type CanvasElement } from "./document";

type Ok = Extract<Compiled, { ok: true }>;
const got = <T>(v: T | null | undefined): T => { assert.ok(v != null, "expected a value"); return v; };
type Done = Extract<Recompiled, { ok: true }>;
const BOARDS: [string, Board][] = [...(Object.entries(SAMPLES) as [string, Board][]), ["motion", MOTION], ["before_after", BEFORE_AFTER], ["kafka", KAFKA]];
const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps: steps as unknown[] }; };
const compiled = (key: string, b: Board, y = 0) => { const c = compileLesson({ key, ...split(b) }, { x: 0, y }); assert.ok(c.ok, key); return c as Ok; };
const docOf = (cs: Ok[]): CanvasDocument => ({ format: 1, elements: cs.flatMap((c) => c.elements), frames: cs.flatMap((c) => c.frames), lessons: cs.map((c) => c.lesson) });
const again = (d: CanvasDocument, key: string, b: Board, targets?: string[]) => { const r = recompileLesson(d, key, split(b), targets); assert.ok(r.ok, JSON.stringify(r)); return r as Done; };
const json = (e: unknown) => JSON.stringify(canonical(e)); // stored key order is canonical; compare content
const steps = (b: Board, f: (i: Record<string, unknown>) => Record<string, unknown> | null): Board => ({ ...b, steps: b.steps.map((s) => ({ ...s, add: s.add.map((i) => f({ ...i } as Record<string, unknown>)).filter(Boolean) })) as Board["steps"] });
const owned = (d: CanvasDocument, owner: string) => d.elements.filter((e) => e.of?.[1] === owner);
const textOf = (d: CanvasDocument, s: string) => d.elements.find((e) => e.type === "text" && e.text === s);
let n = 0;
const mine = (over: Partial<El> & Pick<El, "type">): CanvasElement => ({ ...DEFAULT, id: `e${(++n).toString(36)}q`, seed: 1, x: 0, y: -400, w: 40, h: 40, ...over });
const PIC = [{ s: "circle", x: 50, y: 40, r: 30, color: "#fc575b", fill: "#fc575b" }, { s: "rect", x: 20, y: 72, w: 60, h: 20, r: 4, color: "#172454", fill: "#172454" }, { s: "circle", x: 62, y: 30, r: 8, color: "#ffffff", fill: "#ffffff" }];

// fnv-1a over a string (golden digests of today's output, taken before U1 touched the builder)
const fnv = (s: string, h = 0x811c9dc5) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
const digest = (s: string) => `${s.length} ${fnv(s)} ${fnv(s, 0x12345678)}`;
test("U1.10 today's output is byte-identical: fromShot, film() and the canvas scene of every fixture", async () => {
  const fx = BOARDS.map(([key, b]) => ({ key, row: 0, ...split(b), previous: [] }));
  const shots = fx.map((f) => { const l = startBoard(f.header, [], [], undefined, 12, undefined, undefined, slotsUsed([f.header, ...f.steps]), undefined); f.steps.forEach((s) => l.add(s)); return l.shots.flatMap((s, p) => fromShot(s, `${f.key}p${p}-`)); });
  const films = fx.map((f) => film({ title: "x", header: f.header, steps: f.steps, previous: [] }));
  const text = JSON.stringify({ messages: [], diagrams: fx.map((f, row) => ({ ...f, key: `k${row}`, row })), edits: { over: {}, added: [], removed: [], order: [] } });
  const s = new Session({ endpoint: "http://x.invalid/lesson", store: { getItem: async (k: string) => (k.endsWith(".memory") ? null : text), setItem: async () => undefined } as never, storeKey: "g" });
  await s.load();
  assert.equal(digest(JSON.stringify(shots)), "197182 4bd39431 8e4b57e0", "fromShot");
  assert.equal(digest(JSON.stringify(films.map((f) => [f.els, f.pages]))), "189098 09bccf16 1b98880b", "film");
  assert.equal(digest(JSON.stringify(s.scene())), "192569 b3d93776 49048c29", "scene");
});

test("U1.11 compiled lessons: reveal is exact, in drawing order, and equal to export's film() (12/12)", () => {
  const round = (_k: string, v: unknown) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 || 0 : v); // float noise from the page offset
  for (const [key, b] of BOARDS) {
    const c = compiled(key, b), f = film({ title: "x", ...split(b), previous: [] }), ids = c.elements.map((e) => e.id);
    assert.deepEqual([...c.lesson.intro, ...c.lesson.steps.flatMap((s) => s.show)], ids, `${key}: every element revealed once, in order`);
    assert.equal(f.els.length, c.elements.length, key);
    const at = new Map(f.els.map((e, i) => [e.id, i])), mineAt = new Map(ids.map((id, i) => [id, i]));
    f.els.forEach((e, i) => {
      const p = Number(got(/^p(\d+)-/.exec(e.id))[1]), ours = c.elements[i];
      // same drawing, compared without ids: ties by position in the list, groups by presence, positions on the page
      const strip = (x: El, dx: number, ix: Map<string, number>) => JSON.stringify(canonical({ ...move(x, dx, 0), id: "", group: !!x.group, start: x.start === undefined ? undefined : ix.get(x.start), end: x.end === undefined ? undefined : ix.get(x.end), of: undefined, made: undefined }), round);
      assert.equal(strip(ours, -c.frames[p].x, mineAt), strip(e, -f.pages[p].x, at), `${key} element ${i}`);
    });
  }
});

test("U1-Q4 fail closed: a lesson whose reveal is not exact does not compile, and changes nothing", () => {
  const code = SAMPLES.codereel as Board, footerFirst: Board = { ...code, steps: [got(code.steps.at(-1)), ...code.steps.slice(0, -1)] };
  assert.deepEqual(compileLesson({ key: "x", ...split(footerFirst) }), { ok: false, reason: "REPLAY_NOT_EXACT" });
  const d = docOf([compiled("x", code)]), before = serializeCanvasDocument(d);
  assert.deepEqual(recompileLesson(d, "x", split(footerFirst)), { ok: false, reason: "REPLAY_NOT_EXACT" });
  assert.equal(serializeCanvasDocument(d), before);
  assert.equal(compiled("x", code).dropped, 1, "a step the builder refuses is reported, as today");
  assert.deepEqual(compileLesson({ key: "a:b", ...split(code) }), { ok: false, reason: "INVALID_KEY" });
});

// the first card with an icon or a motion recipe gets a real picture, as paint() does (pic set, icon and anim removed)
const cardOf = (b: Board) => b.steps.flatMap((s) => s.add).find((i) => i.type === "box" && (i.icon || i.anim)) as { id: string; title: string } | undefined;
const painted = (b: Board, id: string) => steps(b, (i) => (i.id === id ? ({ ...i, icon: undefined, anim: undefined, pic: PIC }) : i));
test("U1.6 a real picture on one card: no id outside the card changes; the card's outline and title keep theirs", () => {
  let cards = 0;
  for (const [key, b] of BOARDS) {
    const card = cardOf(b);
    if (!card) continue;
    cards++;
    const d = docOf([compiled(key, b)]), r = again(d, key, painted(b, card.id), [card.id]), after = new Map(r.document.elements.map((e) => [e.id, e]));
    for (const e of d.elements.filter((x) => x.of?.[1] !== card.id)) assert.equal(json(after.get(e.id)), json(e), `${key}: ${e.id} outside the card`);
    const outline = owned(d, card.id).find((e) => e.type === "rect"), title = owned(d, card.id).find((e) => e.type === "text" && card.title.startsWith((e.text ?? "").replace(/…$/, "")));
    if (outline) assert.ok(after.has(outline.id), `${key}: card outline keeps its id`);
    if (title) assert.equal(after.get(title.id)?.text, title.text, `${key}: card title keeps its id`);
    const gone = owned(d, card.id).filter((e) => e.type === "path" || e.type === "anim").map((e) => e.id);
    assert.ok(gone.every((id) => r.retired.includes(id) && !after.has(id)), `${key}: icon or motion retired`);
    const pic = r.document.elements.filter((e) => e.of?.[2] === "pic");
    assert.equal(pic.length, PIC.length, key);
    assert.ok(pic.every((e) => r.issued.includes(e.id) && !d.elements.some((x) => x.id === e.id)), `${key}: picture parts are new`);
    assert.equal(r.document.lessons[0].next, d.lessons[0].next + r.issued.length);
    assert.deepEqual(r.document.lessons[0].pictures, [card.id]);
  }
  assert.equal(cards, 8, "the 8 fixtures with an icon or motion card (U0: 7/8 shifted ids outside the card)");
});

const LIST: Board = { style: "whiteboard", title: "Plan", subtitle: "Three things", steps: [
  { say: "First the list.", add: [{ id: "todo", type: "list", at: 0, title: "Things", points: ["alpha", "bravo", "charlie"], mark: "dot" }] },
  { say: "Then a card.", add: [{ id: "card", type: "box", at: 1, title: "Card", sub: "Holds", icon: "server" }] },
] };
const points = (ps: string[]) => steps(LIST, (i) => (i.id === "todo" ? { ...i, points: ps } : i));
test("U1.7 parts inserted, removed and reordered inside one item: survivors keep ids, removed ids are never reissued", () => {
  const d = docOf([compiled("l", LIST)]), id = (doc: CanvasDocument, s: string) => textOf(doc, s)?.id;
  const [a, b, c] = ["alpha", "bravo", "charlie"].map((s) => got(id(d, s)));
  assert.ok(a && b && c);
  const ins = again(d, "l", points(["alpha", "delta", "bravo", "charlie"]), ["todo"]).document;
  assert.deepEqual([id(ins, "alpha"), id(ins, "bravo"), id(ins, "charlie")], [a, b, c], "insertion");
  assert.ok(!d.elements.some((e) => e.id === id(ins, "delta")), "the new point has a new id");
  const rem = again(d, "l", points(["alpha", "charlie"]), ["todo"]);
  assert.deepEqual([id(rem.document, "alpha"), id(rem.document, "charlie"), id(rem.document, "bravo")], [a, c, undefined], "removal");
  assert.ok(rem.retired.includes(b));
  const back = again(rem.document, "l", LIST, ["todo"]).document;
  assert.notEqual(id(back, "bravo"), b, "a removed id is never issued again");
  assert.ok(back.lessons[0].next > rem.document.lessons[0].next);
  const re = again(d, "l", points(["charlie", "alpha", "bravo"]), ["todo"]).document;
  assert.deepEqual([id(re, "alpha"), id(re, "bravo"), id(re, "charlie")], [a, b, c], "reordered: ids follow their objects");
});

test("U1-Q4 identical twins and ambiguous matches never inherit an id", () => {
  const twins = docOf([compiled("t", points(["same", "same", "other"]))]), t1 = twins.elements.filter((e) => e.text === "same").map((e) => e.id);
  const same = again(twins, "t", points(["same", "same", "other"]), ["todo"]);
  assert.ok(t1.every((x) => same.retired.includes(x)), "twins are retired, not paired by position");
  assert.equal(textOf(same.document, "other")?.id, textOf(twins, "other")?.id, "a unique part still pairs");
  const fewer = again(twins, "t", points(["same", "other"]), ["todo"]);
  assert.ok(!fewer.document.elements.some((e) => t1.includes(e.id)), "2 old vs 1 new: ambiguous, a new id");
  const retitled = again(docOf([compiled("l", LIST)]), "l", steps(LIST, (i) => (i.id === "todo" ? { ...i, title: "Renamed" } : i)), ["todo"]);
  assert.ok(!retitled.document.elements.some((e) => e.text === "Renamed" && !retitled.issued.includes(e.id)), "a new title is not paired by place");
  const other = steps(LIST, (i) => i); (other.steps[1].add as unknown[]).push({ id: "twin", type: "box", at: 2, title: "Card", sub: "Holds", icon: "server" });
  const d = docOf([compiled("l", LIST)]), r = again(d, "l", other);
  assert.ok(owned(r.document, "twin").every((e) => r.issued.includes(e.id)), "same content in another owner never inherits an id");
});

test("U1.8 untargeted owners are byte-identical; AI groups come from owners; a learner group keeps its other members", () => {
  const d = docOf(BOARDS.map(([k, b], i) => compiled(k, b, i * 1000)));
  for (const l of d.lessons) {
    const groups = d.elements.filter((e) => e.of?.[0] === l.key && e.group);
    assert.ok(groups.every((e) => e.group?.startsWith(`${l.key}:`)), `${l.key}: AI groups are named by lesson and owner`);
  }
  const lessonOf = new Map<string, Set<string>>();
  for (const e of d.elements) if (e.group) lessonOf.set(e.group, (lessonOf.get(e.group) ?? new Set()).add(e.of?.[0] ?? ""));
  assert.ok([...lessonOf.values()].every((s) => s.size === 1), "no group spans two lessons");

  const kd = docOf([compiled("kafka", KAFKA)]), card = got(owned(kd, "producer").find((e) => e.type === "rect")), icon = got(owned(kd, "post").find((e) => e.type === "path"));
  const rect = mine({ type: "rect", group: "mine-1" });
  card.group = "mine-1"; icon.group = "mine-2";
  kd.elements.push(rect, mine({ type: "ellipse", group: "mine-2" }));
  const r = again(kd, "kafka", steps(KAFKA, (i) => (i.id === "post" ? { ...i, name: "cloud" } : i)), ["post"]);
  for (const e of kd.elements.filter((x) => x.of?.[1] !== "post")) assert.equal(json(r.document.elements.find((x) => x.id === e.id)), json(e), `${e.id} untouched`);
  assert.equal(r.document.elements.find((e) => e.id === card.id)?.group, "mine-1", "learner group on an untargeted card");
  assert.ok(r.retired.includes(icon.id), "the changed icon's parts are retired");
  assert.equal(r.document.elements.filter((e) => e.group === "mine-2").length, 1, "the group lost that member and kept the other");
});

test("U1.9 arrows, learner changes and reveal references after a recompile", () => {
  const b = LIST, d = docOf([compiled("l", b)]), card = owned(d, "card"), outline = got(card.find((e) => e.type === "rect")), part = got(card.find((e) => e.type === "path"));
  const tied = mine({ type: "arrow", points: [[0, 0], [9, 9]], start: outline.id }), loose = mine({ type: "arrow", points: [[0, 0], [9, 9]], start: part.id });
  d.elements.push(tied, loose);
  const t = got(textOf(d, "Card")); t.x += 25; // the learner moved the card's title
  const other = got(textOf(d, "alpha")); other.y += 7; // and a list point, which nothing targets
  const r = again(d, "l", steps(b, (i) => (i.id === "card" ? { ...i, icon: "database" } : i)), ["card"]), get = (id: string) => r.document.elements.find((e) => e.id === id);
  assert.equal(get(tied.id)?.start, outline.id, "an arrow tied to a surviving element stays tied");
  assert.equal(get(loose.id)?.start, undefined, "tied to a retired element: let go");
  assert.deepEqual(r.detached, [loose.id]);
  assert.deepEqual(r.replaced, [t.id], "the learner's change to a recompiled element is replaced and listed");
  assert.equal(get(t.id)?.x, t.x - 25);
  assert.equal(json(get(other.id)), json(other), "learner changes on untargeted owners stay");
  const l = r.document.lessons[0], shown = [...l.intro, ...l.steps.flatMap((s) => s.show)];
  assert.ok(r.retired.every((id) => !shown.includes(id)), "retired ids leave the reveal");
  assert.ok(r.issued.every((id) => l.steps[1].show.includes(id)), "new ids join the step that adds their card");
  assert.deepEqual(l.steps.map((s) => s.items), d.lessons[0].steps.map((s) => s.items), "each step still adds the same owners");
  assert.ok(parseCanvasDocument(r.document).ok);
});

test("U1-Q4 a deleted AI element comes back with a new id when its owner is recompiled; counters never go back", () => {
  const d = docOf([compiled("l", LIST)]), b = got(textOf(d, "bravo"));
  d.elements = d.elements.filter((e) => e.id !== b.id);
  for (const s of [d.lessons[0].intro, ...d.lessons[0].steps.map((x) => x.show)]) { const i = s.indexOf(b.id); if (i >= 0) s.splice(i, 1); }
  const r = again(d, "l", LIST, ["todo"]);
  assert.notEqual(textOf(r.document, "bravo")?.id, b.id);
  assert.ok(r.document.lessons[0].next >= d.lessons[0].next);
  const untargeted = again(d, "l", LIST, ["card"]);
  assert.equal(textOf(untargeted.document, "bravo"), undefined, "not targeted: the learner's deletion stays");
});
