// V2.03C-U1: the canonical canvas document contract (U1.1-U1.5, U1.13, U1.14 and the A5 validation coverage).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as core from "../index";
import { BEFORE_AFTER, MOTION, SAMPLES } from "./samples";
import { cleanItems, cleanPic, KAFKA, type Board } from "./board";
import { DEFAULT, type El } from "./elements";
import { connection, placeNode } from "./catalog";
import { compileLesson, pictureOf, type Compiled, type LessonSource } from "./compile";
import {
  CANVAS_LIMITS, canonical, fingerprint, parseCanvasDocument, serializeCanvasDocument, upgradeCanvasDocument, utf8Bytes,
  type CanvasDocument, type CanvasElement, type CanvasReason,
} from "./document";

type Ok = Extract<Compiled, { ok: true }>;
const got = <T>(v: T | null | undefined): T => { assert.ok(v != null, "expected a value"); return v; };
const BOARDS: [string, Board][] = [...(Object.entries(SAMPLES) as [string, Board][]), ["motion", MOTION], ["before-after", BEFORE_AFTER], ["kafka", KAFKA]];
const source = (key: string, b: Board): LessonSource => { const { steps, ...board } = b; return { key, header: { board }, steps }; };
const compiled = (key: string, b: Board, y = 0) => { const c = compileLesson(source(key, b), { x: 0, y }); assert.ok(c.ok, key); return c as Ok; };
const docOf = (cs: Ok[]): CanvasDocument => ({ format: 1, elements: cs.flatMap((c) => c.elements), frames: cs.flatMap((c) => c.frames), lessons: cs.map((c) => c.lesson) });
const FIXTURES = BOARDS.map(([k, b], i) => compiled(k, b, i * 1000));
const parsed = (d: unknown) => { const p = parseCanvasDocument(d); assert.ok(p.ok, JSON.stringify(p)); return (p as { document: CanvasDocument }).document; };
const refused = (d: unknown) => parseCanvasDocument(d) as { ok: boolean; reason: CanvasReason; at: string };

let n = 0;
const uuid = () => `abcdef00-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
const mine = (over: Partial<El> & Pick<El, "type">): CanvasElement => ({ ...DEFAULT, id: `e${(++n).toString(36)}x`, seed: 1, x: 10, y: -300, w: 50, h: 40, font: "hand", size: 22, ...over });
// the dev lesson's shape: an AI lesson, learner shapes (one tied to an AI card, one in a group with it) and an architecture
function devShape(): CanvasDocument {
  const doc = docOf([compiled("kafka", KAFKA)]), card = got(doc.elements.find((e) => e.of?.[1] === "producer" && e.type === "rect"));
  const a = placeNode("aws-ec2", [100, -600], uuid(), DEFAULT), b = placeNode("postgresql", [400, -600], uuid(), DEFAULT);
  doc.elements.push(
    mine({ type: "rect" }), mine({ type: "text", text: "my note\twith a tab\nand two lines" }), mine({ type: "draw", points: [[0, 0], [5, 7], [9, 2]] }),
    mine({ type: "arrow", points: [[0, 0], [40, 40]], start: card.id }), mine({ type: "note", text: "remember" }), mine({ type: "table", cells: [["a", "b"], ["c", "d"]] }),
    a, b, { ...connection(a, b, uuid(), DEFAULT), startPort: "out", endPort: "in" },
  );
  card.group = "mine-1"; got(doc.elements.at(-9)).group = "mine-1"; // a learner group holding an AI card and their own rect
  return doc;
}
const KAF = () => structuredClone(devShape());
const byOwner = (d: CanvasDocument, owner: string, type?: string) => d.elements.findIndex((e) => e.of?.[1] === owner && (!type || e.type === type));

test("U1.1 the contract is exported from canvas-core, which imports only its own files", () => {
  for (const name of ["CANVAS_FORMAT", "CANVAS_LIMITS", "parseCanvasDocument", "serializeCanvasDocument", "upgradeCanvasDocument", "fingerprint", "compileLesson", "recompileLesson", "pictureOf"]) assert.ok(name in core, name);
  const dir = join(process.cwd(), "src/lib"), files = [...readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts")).map((f) => join(dir, f)), join(process.cwd(), "src/index.ts")];
  for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+["']([^"']+)["']/gm)) assert.match(m[1], /^\.\.?\//, `${f}: ${m[1]}`);
});

test("U1.2 every compiled fixture, the dev lesson's shape and a 40-lesson document parse", () => {
  for (const c of FIXTURES) parsed(docOf([c]));
  parsed(docOf(FIXTURES));
  parsed(devShape());
  const forty = Array.from({ length: 40 }, (_, i) => compiled(`w${i}`, BOARDS[i % BOARDS.length][1], i * 1000));
  const d = parsed(docOf(forty));
  assert.equal(d.lessons.length, 40);
  assert.ok(utf8Bytes(serializeCanvasDocument(d)) <= CANVAS_LIMITS.bytes);
});

// [what, change, reason, path]: each rule refuses its case with its reason and where
const CASES: [string, (d: CanvasDocument & Record<string, unknown>) => unknown, CanvasReason, RegExp][] = [
  ["not an object", () => [], "INVALID_DOCUMENT", /^document$/],
  ["unknown top-level key", (d) => { d.extra = 1; }, "UNKNOWN_FIELD", /^document\.extra$/],
  ["missing frames", (d) => { delete (d as Record<string, unknown>).frames; }, "INVALID_DOCUMENT", /^document\.frames$/],
  ["format from the future", (d) => { (d as Record<string, unknown>).format = 2; }, "FORMAT_TOO_NEW", /^format$/],
  ["format 0", (d) => { (d as Record<string, unknown>).format = 0; }, "INVALID_DOCUMENT", /^format$/],
  ["element unknown key", (d) => { (d.elements[0] as Record<string, unknown>).zzz = 1; }, "UNKNOWN_FIELD", /^elements\[0\]\.zzz$/],
  ["__proto__ key on an element", (d) => { Object.defineProperty(d.elements[0], "__proto__", { value: { polluted: true }, enumerable: true }); }, "UNKNOWN_FIELD", /__proto__/],
  ["field another kind has (points on a rect)", (d) => { d.elements[byOwner(d, "producer", "rect")].points = [[0, 0], [1, 1]]; }, "UNKNOWN_FIELD", /\.points$/],
  ["text without its text", (d) => { delete d.elements[byOwner(d, "producer", "text")].text; }, "INVALID_DOCUMENT", /\.text$/],
  ["missing a common field", (d) => { delete (d.elements[0] as Partial<El>).opacity; }, "INVALID_DOCUMENT", /^elements\[0\]\.opacity$/],
  ["unknown kind", (d) => { (d.elements[0] as Record<string, unknown>).type = "star"; }, "UNSUPPORTED_KIND", /^elements\[0\]\.type$/],
  ["unknown font", (d) => { (d.elements[0] as Record<string, unknown>).font = "comic"; }, "UNSUPPORTED_KIND", /\.font$/],
  ["unknown dash", (d) => { (d.elements[0] as Record<string, unknown>).dash = "wavy"; }, "UNSUPPORTED_KIND", /\.dash$/],
  ["unknown entrance", (d) => { (d.elements[0] as Record<string, unknown>).enter = "spin"; }, "UNSUPPORTED_KIND", /\.enter$/],
  ["string coordinate", (d) => { (d.elements[0] as Record<string, unknown>).x = "10"; }, "INVALID_DOCUMENT", /\.x$/],
  ["coordinate out of range", (d) => { d.elements[0].x = 1e8; }, "INVALID_NUMBER", /\.x$/],
  ["NaN-like infinity", (d) => { d.elements[0].y = Infinity; }, "INVALID_NUMBER", /\.y$/],
  ["opacity over 100", (d) => { d.elements[0].opacity = 101; }, "INVALID_NUMBER", /\.opacity$/],
  ["negative width", (d) => { d.elements[0].width = -1; }, "INVALID_NUMBER", /\.width$/],
  ["bold weight over 900", (d) => { d.elements[0].bold = 950; }, "INVALID_NUMBER", /\.bold$/],
  ["arrow with one point", (d) => { const a = got(d.elements.find((e) => e.type === "arrow")); a.points = [[0, 0]]; }, "INVALID_DOCUMENT", /\.points$/],
  ["point that is not a pair", (d) => { const a = got(d.elements.find((e) => e.type === "draw")); (a.points as unknown[])[1] = [1, 2, 3]; }, "LIMIT_EXCEEDED", /\.points\[1\]$/],
  ["path with a foreign character", (d) => { d.elements[d.elements.findIndex((e) => e.type === "path")].d = "M0 0 L10 10 <script>"; }, "INVALID_PATH", /\.d$/],
  ["path not starting with a move", (d) => { d.elements[d.elements.findIndex((e) => e.type === "path")].d = "L10 10"; }, "INVALID_PATH", /\.d$/],
  ["path missing a number", (d) => { d.elements[d.elements.findIndex((e) => e.type === "path")].d = "M10"; }, "INVALID_PATH", /\.d$/],
  ["half an emoji", (d) => { d.elements[byOwner(d, "producer", "text")].text = "bad \ud83d"; }, "INVALID_TEXT", /\.text$/],
  ["control character", (d) => { d.elements[byOwner(d, "producer", "text")].text = "bell\u0007"; }, "INVALID_TEXT", /\.text$/],
  ["empty id", (d) => { got(d.elements.at(-4)).id = ""; }, "INVALID_DOCUMENT", /\.id$/],
  ["duplicate element id", (d) => { d.elements[1].id = d.elements[0].id; }, "DUPLICATE_ID", /^elements\[1\]\.id$/],
  ["frame id equal to an element id", (d) => { d.frames[0].id = d.elements[0].id; }, "DUPLICATE_ID", /^frames\[0\]\.id$/],
  ["duplicate lesson key", (d) => { d.lessons.push(structuredClone(d.lessons[0])); }, "DUPLICATE_ID", /^lessons\[1\]\.key$/],
  ["arrow tied to nothing", (d) => { got(d.elements.find((e) => e.type === "arrow" && e.start)).start = "nope"; }, "DANGLING_REFERENCE", /\.start$/],
  ["arrow tied to itself", (d) => { const a = got(d.elements.find((e) => e.type === "arrow" && e.start)); a.start = a.id; }, "DANGLING_REFERENCE", /\.start$/],
  ["frame of no lesson", (d) => { d.frames[0].lesson = "ghost"; }, "DANGLING_REFERENCE", /^frames\[0\]\.lesson$/],
  ["element of no lesson", (d) => { d.elements[0].of = ["ghost", "producer"]; }, "DANGLING_REFERENCE", /\.of\[0\]$/],
  ["owner that is not in the lesson", (d) => { d.elements[0].of = ["kafka", "nobody"]; }, "INVALID_SEMANTICS", /\.of\[1\]$/],
  ["page owner past the last frame", (d) => { d.elements[0].of = ["kafka", "page9"]; }, "INVALID_SEMANTICS", /\.of\[1\]$/],
  ["picture mark on a rect", (d) => { d.elements[byOwner(d, "producer", "rect")].of = ["kafka", "producer", "pic"]; }, "INVALID_SEMANTICS", /\.of\[2\]$/],
  ["unknown third member of of", (d) => { (d.elements[0].of as unknown[]).push("x"); }, "UNSUPPORTED_KIND", /\.of\[2\]$/],
  ["fingerprint not 8 hex", (d) => { d.elements[0].made = "XYZ"; }, "INVALID_DOCUMENT", /\.made$/],
  ["intro naming no element", (d) => { d.lessons[0].intro.push("nope"); }, "DANGLING_REFERENCE", /intro\[\d+\]$/],
  ["reveal of a learner shape", (d) => { d.lessons[0].steps[0].show.push(got(d.elements.at(-4)).id); }, "DANGLING_REFERENCE", /show\[\d+\]$/],
  ["an element revealed twice", (d) => { d.lessons[0].steps[1].show.push(d.lessons[0].intro[0]); }, "DUPLICATE_ID", /steps\[1\]\.show\[\d+\]$/],
  ["step adding a page", (d) => { d.lessons[0].steps[0].items.push("page0"); }, "INVALID_SEMANTICS", /steps\[0\]\.items/],
  ["item the grammar would change", (d) => { (d.lessons[0].items[0] as Record<string, unknown>).caption = "x".repeat(80); }, "INVALID_SEMANTICS", /\.items$/],
  ["item carrying picture paths", (d) => { (d.lessons[0].items[1] as Record<string, unknown>).pic = [{ d: "M0 0 L9 9", color: "#000000" }]; }, "INVALID_SEMANTICS", /\.pic$/],
  ["picture of an item that is not a card", (d) => { d.lessons[0].pictures.push("post"); }, "INVALID_SEMANTICS", /pictures\[0\]$/],
  ["counter at or below an issued id", (d) => { d.lessons[0].next = 3; }, "INVALID_DOCUMENT", /^elements\[3\]\.id$/],
  ["negative counter", (d) => { d.lessons[0].next = -1; }, "INVALID_NUMBER", /\.next$/],
  ["fractional counter", (d) => { d.lessons[0].next = 60.5; }, "INVALID_NUMBER", /\.next$/],
  ["counter past its bound", (d) => { d.lessons[0].next = CANVAS_LIMITS.counter + 1; }, "INVALID_NUMBER", /\.next$/],
  ["lesson key with the id separator", (d) => { d.lessons[0].key = "a:b"; }, "INVALID_DOCUMENT", /\.key$/],
  ["theme colour that is not hex", (d) => { d.lessons[0].theme = { accent: "red" }; }, "INVALID_DOCUMENT", /theme\.accent$/],
  ["unknown page shape", (d) => { (d.lessons[0] as Record<string, unknown>).shape = "round"; }, "UNSUPPORTED_KIND", /\.shape$/],
  ["unknown component", (d) => { got(d.elements.find((e) => e.type === "node")).component = "mainframe"; }, "UNSUPPORTED_KIND", /\.component$/],
  ["second connection between the same nodes", (d) => { const c = got(d.elements.at(-1)); d.elements.push({ ...c, id: uuid() }); }, "INVALID_CONNECTION", /^elements\[\d+\]$/],
  ["connection entering by the out port", (d) => { got(d.elements.at(-1)).endPort = "out"; }, "INVALID_CONNECTION", /\.endPort$/],
  ["port on an arrow to a card", (d) => { got(d.elements.find((e) => e.type === "arrow" && e.start && !e.startPort)).startPort = "out"; }, "INVALID_CONNECTION", /\.startPort$/],
  ["table without rows", (d) => { got(d.elements.find((e) => e.type === "table")).cells = []; }, "INVALID_DOCUMENT", /\.cells$/],
  ["unknown motion verb", (d) => { d.elements[d.elements.findIndex((e) => e.type === "path")].move = { v: "explode", at: 0, box: [0, 0, 1, 1] } as never; }, "UNSUPPORTED_KIND", /\.move\.v$/],
  ["motion with an extra key", (d) => { d.elements[d.elements.findIndex((e) => e.type === "path")].move = { v: "spin", at: 0, box: [0, 0, 1, 1], speed: 2 } as never; }, "UNKNOWN_FIELD", /\.move\.speed$/],
];
test(`U1.3 each rule refuses its case with its reason and path (${CASES.length} cases)`, () => {
  assert.ok(CASES.length >= 30);
  for (const [what, change, reason, at] of CASES) {
    const d = KAF() as CanvasDocument & Record<string, unknown>, out = change(d) ?? d, r = refused(out);
    assert.equal(r.ok, false, what);
    assert.equal(r.reason, reason, `${what}: ${JSON.stringify(r)}`);
    assert.match(r.at, at, `${what}: ${r.at}`);
  }
});

test("U1.3 motion recipes (anim) are checked by the animation grammar", () => {
  const withAnim = docOf([compiled("motion", MOTION)]), i = withAnim.elements.findIndex((e) => e.type === "anim");
  assert.ok(i >= 0);
  const unknown = structuredClone(withAnim); (unknown.elements[i].anim as Record<string, unknown>).kind = "teleport";
  assert.deepEqual([refused(unknown).reason, refused(unknown).at], ["UNSUPPORTED_KIND", `elements[${i}].anim`]);
  const changed = structuredClone(withAnim); (changed.elements[i].anim as Record<string, unknown>).extra = "x"; // the grammar would drop it
  assert.equal(refused(changed).reason, "INVALID_SEMANTICS");
});

test("A5 limits: at the limit passes, one past fails", () => {
  const base = () => KAF();
  const at = (change: (d: CanvasDocument) => void) => { const d = base(); change(d); return parseCanvasDocument(d); };
  const reason = (change: (d: CanvasDocument) => void) => (at(change) as { reason?: string }).reason;
  const text = (s: string) => (d: CanvasDocument) => { got(d.elements.find((e) => e.type === "text" && !e.of)).text = s; };
  assert.ok(at(text("é".repeat(6000))).ok); // 12,000 UTF-8 bytes
  assert.equal(reason(text("é".repeat(6000) + "a")), "LIMIT_EXCEEDED");
  assert.ok(at(text("😀".repeat(3000))).ok);
  assert.equal(reason(text("😀".repeat(3001))), "LIMIT_EXCEEDED");
  const id = (s: string) => (d: CanvasDocument) => { got(d.elements.find((e) => e.type === "rect" && !e.of)).id = s; };
  assert.ok(at(id("a".repeat(64))).ok);
  assert.equal(reason(id("a".repeat(65))), "LIMIT_EXCEEDED");
  assert.equal(reason(id("é".repeat(33))), "LIMIT_EXCEEDED"); // 66 bytes, 33 characters
  const pts = (k: number) => (d: CanvasDocument) => { got(d.elements.find((e) => e.type === "draw")).points = Array.from({ length: k }, (_, i) => [i, i]); };
  assert.ok(at(pts(2000)).ok);
  assert.equal(reason(pts(2001)), "LIMIT_EXCEEDED");
  const path = (len: number) => (d: CanvasDocument) => { const p = "M0 0" + " L1 1".repeat(Math.floor((len - 4) / 5)); d.elements[d.elements.findIndex((e) => e.type === "path")].d = p.padEnd(len, " "); };
  assert.ok(at(path(4000)).ok);
  assert.equal(reason(path(4001)), "INVALID_PATH");
  const cells = (rows: number) => (d: CanvasDocument) => { got(d.elements.find((e) => e.type === "table")).cells = Array.from({ length: rows }, () => ["x"]); };
  assert.ok(at(cells(100)).ok);
  assert.equal(reason(cells(101)), "LIMIT_EXCEEDED");
  const deep = (k: number) => (d: CanvasDocument) => { let v: unknown = "leaf"; for (let i = 0; i < k; i++) v = [v]; d.lessons[0].header = v; };
  assert.ok(at(deep(32)).ok);
  assert.equal(reason(deep(33)), "LIMIT_EXCEEDED");
  const keys = (k: number) => (d: CanvasDocument) => { d.lessons[0].header = Object.fromEntries(Array.from({ length: k }, (_, i) => [`k${i}`, i])); };
  assert.ok(at(keys(64)).ok);
  assert.equal(reason(keys(65)), "LIMIT_EXCEEDED");
  const steps = (k: number) => (d: CanvasDocument) => { d.lessons[0].steps = Array.from({ length: k }, (_, i) => d.lessons[0].steps[i] ?? { say: "more", items: [], show: [] }); };
  assert.ok(at(steps(24)).ok);
  assert.equal(reason(steps(25)), "LIMIT_EXCEEDED");
  // 10,000 elements pass, 10,001 fail; 40 lessons pass, 41 fail
  const many = (k: number) => (d: CanvasDocument) => { const t = got(d.elements.find((e) => e.type === "rect" && !e.of)); while (d.elements.length < k) d.elements.push({ ...t, id: `m${d.elements.length}` }); };
  assert.ok(at(many(10_000)).ok);
  assert.equal(reason(many(10_001)), "LIMIT_EXCEEDED");
  const lessons = (k: number) => (d: CanvasDocument) => { for (let i = d.lessons.length; i < k; i++) d.lessons.push({ key: `x${i}`, header: {}, items: [], pictures: [], intro: [], steps: [], next: 0 }); };
  assert.ok(at(lessons(40)).ok);
  assert.equal(reason(lessons(41)), "LIMIT_EXCEEDED");
});

test("A5 well-formed text: tab and newline are text, a whole emoji is fine, half of one is not", () => {
  const d = KAF(), t = got(d.elements.find((e) => e.type === "text" && !e.of));
  t.text = "tab\there\nnew line 😀";
  assert.ok(parseCanvasDocument(d).ok);
  t.text = "\udc00 trailing half";
  assert.equal(refused(d).reason, "INVALID_TEXT");
  assert.equal(utf8Bytes("aé😀"), 1 + 2 + 4);
});

test("A5 serialization refuses what it cannot store instead of dropping it", () => {
  const d = KAF();
  (d.elements[0] as Record<string, unknown>).zzz = 1;
  assert.throws(() => serializeCanvasDocument(d), /UNKNOWN_FIELD at elements\[0\]\.zzz/);
  const big = KAF(), t = got(big.elements.find((e) => e.type === "text" && !e.of));
  for (let i = 0; i < 360; i++) big.elements.push({ ...t, id: `big${i}`, text: "x".repeat(12_000) }); // 4.3 MB of valid text
  assert.ok(parseCanvasDocument(big).ok);
  assert.throws(() => serializeCanvasDocument(big), /LIMIT_EXCEEDED at document/);
  const header = KAF();
  header.lessons[0].header = JSON.parse('{"__proto__":{"polluted":true},"board":{}}'); // data, kept as data
  const back = JSON.parse(serializeCanvasDocument(header));
  assert.deepEqual(Object.keys(back.lessons[0].header), ["__proto__", "board"]);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

// seeded random documents: learner shapes of every kind, nodes and connections, ties, groups, plus fixture lessons
function randomDoc(seed: number): CanvasDocument {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)], num = () => Math.round((r() - 0.5) * 2e5) / 100 || 0; // never -0 (JSON has none)
  const doc = docOf(FIXTURES.filter(() => r() < 0.15)), els: CanvasElement[] = []; // parse copies, so the shared fixtures stay as they are
  const style = () => ({ stroke: pick(["#1e1e1e", "#e03131", "transparent"]), fill: pick(["transparent", "#ffc9c9"]), width: pick([1, 2, 4]), dash: pick(["solid", "dashed", "dotted"] as const), rough: pick([0, 1, 2] as const), round: r() < 0.5, opacity: Math.round(r() * 100) });
  const base = (type: El["type"]): CanvasElement => ({ ...style(), id: `e${seed.toString(36)}n${els.length}`, type, x: num(), y: num(), w: Math.abs(num()), h: Math.abs(num()), seed: Math.ceil(r() * 1000), ...(r() < 0.5 && { font: pick(["hand", "sans", "code"] as const), size: 10 + Math.round(r() * 40) }), ...(r() < 0.2 && { bold: pick([true, 400, 700]) }), ...(r() < 0.2 && { group: `g${Math.floor(r() * 4)}` }) });
  for (let i = 0, k = 1 + Math.floor(r() * 25); i < k; i++) {
    const type = pick(["rect", "ellipse", "diamond", "note", "text", "table", "arrow", "line", "draw", "path", "node"] as const), e = base(type);
    if (type === "text" || (type !== "table" && type !== "node" && ["rect", "note"].includes(type) && r() < 0.5)) e.text = pick(["hello", "dos\nlíneas", "emoji 😀", "a\ttab"]);
    if (type === "table") e.cells = [["a", "b"], ["c", pick(["d", "é"])]];
    if (type === "arrow" || type === "line" || type === "draw") e.points = Array.from({ length: 2 + Math.floor(r() * 5) }, () => [num(), num()] as [number, number]);
    if (type === "path") Object.assign(e, { d: `M${num()} ${num()} L${num()} ${num()} Q1 2 3 4 Z`, tx: num(), ty: num(), s: 0.5 + r() }, r() < 0.3 && { move: { v: pick(["spin", "pulse"] as const), at: Math.round(r() * 100) / 100, box: [0, 0, 10, 10] } });
    if (type === "node") Object.assign(e, { component: pick(["aws-ec2", "postgresql", "aws-s3"]), id: uuid() }, r() < 0.5 && { label: "my service" });
    if (type === "text" && r() < 0.3) e.enter = pick(["rise", "type"] as const);
    els.push(e);
  }
  const targets = [...doc.elements, ...els].filter((e) => e.type !== "arrow" && e.type !== "line");
  for (const e of els) if ((e.type === "arrow" || e.type === "line") && targets.length && r() < 0.6) { e.start = pick(targets).id; if (e.start === e.id) delete e.start; }
  const nodes = els.filter((e) => e.type === "node");
  if (nodes.length >= 2) els.push({ ...base("arrow"), id: uuid(), points: [[0, 0], [1, 1]], start: nodes[0].id, end: nodes[1].id, startPort: "out", endPort: "in" });
  doc.elements.push(...els);
  return doc;
}
test("U1.4 round trip: parse(serialize(d)) equals d for 500 seeded documents; serialization is stable", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const d = parsed(randomDoc(seed)), text = serializeCanvasDocument(d), back = parsed(JSON.parse(text));
    assert.deepEqual(back, d, `seed ${seed}`);
    assert.equal(serializeCanvasDocument(back), text, `seed ${seed}`);
    const shuffled = JSON.parse(JSON.stringify(canonical(JSON.parse(text)))); // same content, other key order
    assert.equal(serializeCanvasDocument(shuffled), text, `seed ${seed}: key order`);
  }
});

test("U1.5 format ladder: format 1 as it is, a newer format refused, anything else invalid", () => {
  const d = KAF();
  assert.deepEqual(upgradeCanvasDocument(d), parseCanvasDocument(d));
  for (const [format, reason] of [[2, "FORMAT_TOO_NEW"], [99, "FORMAT_TOO_NEW"], [1.5, "INVALID_DOCUMENT"], ["1", "INVALID_DOCUMENT"], [0, "INVALID_DOCUMENT"]] as const)
    assert.equal((upgradeCanvasDocument({ ...d, format }) as { reason: string }).reason, reason, String(format));
});

test("U1.13 fingerprint: stable across key order and noise under 0.001, changed by any editable field, blind to the rest", () => {
  const full: Record<string, unknown> = {
    type: "path", x: 10.2, y: 20, w: 30, h: 40, points: [[1, 2]], text: "t", size: 22, font: "hand", bold: true, center: true, cells: [["a"]], d: "M0 0 L1 1",
    tx: 1, ty: 2, s: 1, stroke: "#000000", fill: "transparent", width: 2, dash: "solid", rough: 1, round: true, opacity: 100, start: "a", end: "b", flow: true,
    anim: { kind: "wave", label: "w" }, move: { v: "spin", at: 0, box: [0, 0, 1, 1] }, enter: "rise", component: "aws-ec2", label: "l", startPort: "out", endPort: "in",
    id: "i", seed: 1, group: "g", of: ["k", "o"], made: "00000000",
  };
  const fp = (o: Record<string, unknown>) => fingerprint(o as unknown as CanvasElement), base = fp(full);
  assert.match(base, /^[0-9a-f]{8}$/);
  assert.equal(fp(Object.fromEntries(Object.entries(full).reverse())), base, "key order");
  assert.equal(fp({ ...full, x: 10.2001 }), base, "noise below 0.001");
  assert.notEqual(fp({ ...full, x: 10.202 }), base, "a change above 0.001");
  assert.equal(fp({ ...full, x: 0.0004 }), fp({ ...full, x: 0 }), "rounds down at the boundary");
  assert.notEqual(fp({ ...full, x: 0.0006 }), fp({ ...full, x: 0 }), "rounds up past the boundary");
  assert.equal(fp({ ...full, x: -0.0004 }), fp({ ...full, x: 0 }), "-0 is 0");
  for (const k of ["id", "seed", "group", "of", "made"]) assert.equal(fp({ ...full, [k]: "changed" }), base, `ignores ${k}`);
  for (const k of Object.keys(full).filter((x) => !["id", "seed", "group", "of", "made"].includes(x))) {
    const v = full[k], other = typeof v === "number" ? v + 1 : typeof v === "boolean" ? !v : typeof v === "string" ? `${v}x` : JSON.parse(JSON.stringify(v).replace(/(\d)/, "9$1").replace(/"(\w)/, '"z$1'));
    assert.notEqual(fp({ ...full, [k]: other }), base, `changes with ${k}`);
  }
});

// a picture as the icon studio sends one, with a moving part (cleanPic turns it into path parts)
const PIC = [{ s: "circle", x: 50, y: 40, r: 30, color: "#fc575b", fill: "#fc575b" }, { s: "rect", x: 20, y: 72, w: 60, h: 20, r: 4, color: "#172454", fill: "#172454" }, { s: "circle", x: 62, y: 30, r: 8, color: "#ffffff", fill: "#ffffff", move: { v: "pulse" } }, { s: "line", pts: [[10, 95], [90, 95]], color: "#172454", fill: "none" }];
const pictured = (): Board => ({ ...KAFKA, steps: KAFKA.steps.map((s) => ({ ...s, add: s.add.map((i) => (i.type === "box" && i.id === "producer" ? { ...i, pic: PIC } : i)) })) as Board["steps"] });

test("U1.14 semantic items: idempotent, no picture paths; pictureOf gives back the picture, decoration never", () => {
  for (const c of FIXTURES) assert.deepEqual(canonical(cleanItems(c.lesson.items)), canonical(c.lesson.items), c.lesson.key);
  const c = compiled("pic", pictured()), d = parsed(docOf([c])), want = got(cleanPic(PIC));
  assert.ok(want.some((p) => p.move) && want.some((p) => !p.fill), "the picture has a moving part and a line");
  assert.deepEqual(d.lessons[0].pictures, ["producer"]);
  assert.ok(d.lessons[0].items.every((i) => !("pic" in i)), "items keep no picture paths");
  const marked = d.elements.filter((e) => e.of?.[2] === "pic");
  assert.equal(marked.length, want.length, "only the picture's own parts are marked (no outline, tab or icon)");
  assert.ok(marked.every((e) => e.type === "path" && e.of?.[1] === "producer"));
  assert.deepEqual(pictureOf(d, "pic", "producer"), want);
  const moved = parsed(d); for (const e of moved.elements) if (e.of?.[2]) { e.tx = (e.tx ?? 0) + 40; e.ty = (e.ty ?? 0) - 12; e.x += 40; e.y -= 12; }
  assert.deepEqual(pictureOf(moved, "pic", "producer"), want, "the whole picture moved: still the same picture");
  const one = parsed(d); const nudged = got(one.elements.find((e) => e.of?.[2])); nudged.tx = (nudged.tx ?? 0) + 5;
  assert.equal(pictureOf(one, "pic", "producer"), undefined, "one part moved: not expressible, kept as drawn");
  assert.equal(pictureOf(d, "pic", "broker"), undefined, "a card without a picture");
});
