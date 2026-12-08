// V2.03C-U4: legacy to canvas conversion (U4.1-U4.3, V1-V5) on synthetic legacy rows: a real lesson, a painted card,
// a held lesson, learner edits (over/added/removed/order), orphan edits, a learner arrow tied to an AI card, a diagram
// with connections (overlapping the board and not), versions, an empty project, a lesson that cannot rebuild exactly,
// and injected faults. Spec: u4-legacy-migration.spec.md §3, §6, §9.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { KAFKA, type Board } from "./board";
import { SAMPLES, MOTION } from "./samples";
import { DEFAULT, type El } from "./elements";
import { fingerprint, type CanvasElement } from "./document";
import { migrateLesson } from "./compile";
import { restoreArchitecture } from "./restore";
import { ARCH_GAP_Y, migrateProject, overlapOffset, verifyMigration, type LegacyProject, type Migration, type MigrationResult } from "./migrate";
import { serializeCanvasDocument } from "./document";

const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps }; };
const PIC = [{ s: "circle", x: 50, y: 40, r: 30, color: "#fc575b", fill: "#fc575b" }, { s: "rect", x: 20, y: 72, w: 60, h: 20, r: 4, color: "#172454", fill: "#172454" }, { s: "circle", x: 62, y: 30, r: 8, color: "#ffffff", fill: "#ffffff", move: { v: "pulse" } }];
const painted = (): Board => ({ ...KAFKA, steps: KAFKA.steps.map((s) => ({ ...s, add: s.add.map((i) => (i.type === "box" && i.id === "producer" ? { ...i, pic: PIC } : i)) })) as Board["steps"] });
const lesson = (key: string, b: Board, row: number, extra: Record<string, unknown> = {}) => ({ key, row, ...split(b), previous: [], ...extra });
const NO_EDITS = { over: {}, added: [], removed: [], order: [] };
const board = (diagrams: unknown[], edits: unknown = NO_EDITS, revision = 3) => ({ revision, document: { format: 1, diagrams, edits } });
let n = 0;
const uuid = () => `0000aaaa-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
const node = (x: number, y: number, componentId = "aws-ec2") => ({ id: uuid(), componentId, position: { x, y } });
const edge = (a: { id: string }, b: { id: string }) => ({ id: uuid(), source: a.id, target: b.id, sourceHandle: "out", targetHandle: "in" });
function graph(x: number, y: number) { const a = node(x, y), b = node(x + 300, y, "postgresql"), c = node(x + 600, y, "aws-s3"); return { nodes: [a, b, c], edges: [edge(a, b), edge(b, c)] }; }
const version = (snapshot: unknown, versionNumber: number) => ({ id: uuid(), versionNumber, name: `v${versionNumber}`, createdBy: "user_synthetic1", createdAt: "2026-12-01T00:00:00.000Z", snapshot });
const must = <T>(v: T | undefined): T => { assert.ok(v !== undefined, "expected a value"); return v as T; };
const ok = (m: Migration) => { assert.equal(m.report.status, "MIGRATED", JSON.stringify(m.report)); return { ...m.report, ...must(m.result) }; };
const ids = (key: string, b: Board) => { const c = migrateLesson({ key, ...split(b), previous: [] }); assert.ok(c.ok); return c.elements; };

test("U4.2/V1-V5 a real lesson, a painted card and a held lesson keep their legacy ids, owners, pictures and frames", async () => {
  const p: LegacyProject = { board: board([lesson("kafka", KAFKA, 0), lesson("paint", painted(), 1), lesson("held", MOTION, 2, { held: true })]), versions: [] };
  const r = ok(await migrateProject(p)), d = r.document;
  assert.deepEqual(d.lessons.map((l) => [l.key, l.held]), [["kafka", undefined], ["paint", undefined], ["held", true]]);
  for (const l of d.lessons) {
    const mine = d.elements.filter((e) => e.of?.[0] === l.key);
    assert.ok(mine.length > 0 && mine.every((e) => new RegExp(`^${l.key}p\\d+-\\d+$`).test(e.id)), `${l.key}: legacy ids`);
    assert.equal(l.next, mine.length, `${l.key}: counter past every part`);
    assert.ok(mine.every((e) => e.made === fingerprint(e)), `${l.key}: unedited`);
    assert.ok(mine.filter((e) => e.group).every((e) => (e.group ?? "").startsWith(`${l.key}:`)), `${l.key}: groups document-unique (U4-Q1)`);
    assert.deepEqual([...l.intro, ...l.steps.flatMap((s) => s.show)], mine.map((e) => e.id), `${l.key}: every part revealed once, in order`);
  }
  assert.deepEqual(d.lessons[1].pictures, ["producer"]);
  assert.ok(d.elements.some((e) => e.of?.[0] === "paint" && e.of[2] === "pic" && e.type === "path"), "painted card parts kept");
  assert.deepEqual(d.frames.map((f) => f.id), [...d.frames.filter((f) => f.lesson === "kafka"), ...d.frames.filter((f) => f.lesson === "paint"), ...d.frames.filter((f) => f.lesson === "held")].map((f) => f.id));
  assert.equal(r.notCarried.length, 3);
  assert.ok(r.notCarried.every((x) => x.scripts > 0 && x.layout.includes("row")), "steps[].add and row listed as not carried");
  // V5: byte-identical twice, also from the key order JSONB gives back
  const sorted = JSON.parse(JSON.stringify(p, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)));
  assert.equal(ok(await migrateProject(sorted)).text, ok(await migrateProject(sorted)).text);
  assert.equal(ok(await migrateProject(p)).text, r.text);
});

test("U4.2/V1 learner edits: over keeps owner and fingerprint, removed leaves the reveal, added and a tied arrow kept, order kept, orphans reported", async () => {
  const ai = ids("kafka", KAFKA), card = must(ai.find((e) => e.of?.[1] === "producer" && e.type === "rect")), word = must(ai.find((e) => e.type === "text" && e.of?.[1] === "consumer"));
  const mine: El = { ...DEFAULT, id: "e1mine", type: "rect", seed: 1, x: -400, y: 40, w: 80, h: 60 };
  const tied: El = { ...DEFAULT, id: "e2tied", type: "arrow", seed: 2, x: -320, y: 70, w: 300, h: 10, points: [[0, 0], [300, 10]], start: "e1mine", end: card.id };
  const strip = (e: CanvasElement) => { const r: Record<string, unknown> = { ...e }; delete r.of; delete r.made; delete r.group; return r as unknown as El; };
  const moved = { ...strip(card), x: card.x + 50, group: card.group === undefined ? undefined : `ckafka${card.id.slice(5)}` }; // legacy group name: c<legacy holder id>
  const order = ["e2tied", ...ai.map((e) => e.id).filter((id) => id !== word.id), "e1mine", "ghost"];
  const edits = { over: { [card.id]: moved, "kafkap9-99": { ...strip(card), id: "kafkap9-99" } }, added: [mine, tied], removed: [word.id, "nope"], order };
  const r = ok(await migrateProject({ board: board([lesson("kafka", KAFKA, 0)], edits), versions: [] })), d = r.document;
  const got = must(d.elements.find((e) => e.id === card.id));
  assert.equal(got.x, card.x + 50);
  assert.deepEqual(got.of, card.of);
  assert.equal(got.made, card.made);
  assert.notEqual(fingerprint(got), got.made, "reads as touched");
  assert.equal(got.group, card.group, "legacy group mapped to the compiler's name");
  assert.ok(!d.elements.some((e) => e.id === word.id), "removed stays removed");
  assert.ok(![...d.lessons[0].intro, ...d.lessons[0].steps.flatMap((s) => s.show)].includes(word.id), "and leaves the reveal");
  assert.deepEqual(d.elements.find((e) => e.id === "e2tied"), { ...tied });
  assert.equal(d.elements.find((e) => e.id === "e1mine")?.of, undefined);
  assert.deepEqual(d.elements.map((e) => e.id), order.filter((id) => id !== "ghost"), "drawing order as shown");
  assert.deepEqual(r.orphanEdits, { over: 1, removed: 1, order: 1 });
  assert.equal(r.counts.learnerElements, 2);
});

test("U4.2/§3.4-§3.5 architecture: ids and positions 1:1 with ports; offset only when it overlaps the board, same for every version", async () => {
  const far = graph(100, 20_000), near = graph(100, 100);
  const a = ok(await migrateProject({ diagram: { revision: 4, snapshot: far }, board: board([lesson("kafka", KAFKA, 0)]), versions: [version(far, 1)] }));
  assert.deepEqual(a.offset, [0, 0]);
  const nodes = a.document.elements.filter((e) => e.type === "node");
  assert.deepEqual(nodes.map((e) => [e.id, e.component, e.x, e.y, e.rough]), far.nodes.map((x) => [x.id, x.componentId, x.position.x, x.position.y, 0]));
  const links = a.document.elements.filter((e) => e.type === "arrow" && !e.of && e.startPort);
  assert.deepEqual(links.map((e) => [e.id, e.start, e.end, e.startPort, e.endPort]), far.edges.map((x) => [x.id, x.source, x.target, "out", "in"]));
  assert.deepEqual(a.document.elements.slice(-5).map((e) => e.id), [...far.nodes, ...far.edges].map((x) => x.id), "architecture on top");

  const b = ok(await migrateProject({ diagram: { revision: 4, snapshot: near }, board: board([lesson("kafka", KAFKA, 0)]), versions: [version(near, 1), version(graph(0, 0), 2)] }));
  const bottom = Math.max(...b.document.frames.map((f) => f.y + f.h), ...b.document.elements.filter((e) => e.of).map((e) => Math.max(e.y, e.y + e.h)));
  assert.deepEqual(b.offset, [0, bottom + ARCH_GAP_Y - 100]);
  const moved = b.document.elements.filter((e) => e.type === "node");
  assert.deepEqual(moved.map((e) => [e.x, e.y]), near.nodes.map((x) => [x.position.x, x.position.y + b.offset[1]]), "one vector for every node");
  assert.deepEqual(b.versions[0].document.elements.map((e) => [e.id, e.x, e.y]), b.document.elements.filter((e) => !e.of).map((e) => [e.id, e.x, e.y]), "versions take the same offset");
  const c = ok(await migrateProject({ diagram: { revision: 1, snapshot: near }, versions: [] }));
  assert.deepEqual(c.offset, [0, 0], "no board, nothing to avoid");
  assert.deepEqual(overlapOffset([{ x: 0, y: 0, w: 10, h: 10 }], [{ x: 10, y: 0, w: 5, h: 5 }]), [0, 0], "touching is not overlapping");
  assert.deepEqual(overlapOffset([{ x: 0, y: 0, w: -10, h: -10 }], [{ x: -5, y: -5, w: 2, h: 2 }]), [0, 0 + ARCH_GAP_Y + 5], "negative sizes normalised");
});

test("U4.2/V4 versions: architecture only, same number, restorable onto the migrated document without touching a lesson", async () => {
  const now = graph(100, 20_000), old = { nodes: now.nodes.slice(0, 2), edges: now.edges.slice(0, 1) };
  const ai = ids("kafka", KAFKA), card = must(ai.find((e) => e.of?.[1] === "producer" && e.type === "rect"));
  const arrow: El = { ...DEFAULT, id: "e3mixed", type: "arrow", seed: 3, x: 0, y: 0, w: 10, h: 10, points: [[0, 0], [10, 10]], start: card.id, end: now.nodes[2].id };
  const r = ok(await migrateProject({ diagram: { revision: 9, snapshot: now }, board: board([lesson("kafka", KAFKA, 0)], { ...NO_EDITS, added: [arrow] }), versions: [version(old, 1), version(now, 2)] }));
  assert.deepEqual(r.versions.map((v) => [v.versionNumber, v.document.frames.length, v.document.lessons.length, v.document.elements.length]), [[1, 0, 0, 3], [2, 0, 0, 5]]);
  const back = restoreArchitecture(r.document, r.versions[0].document);
  assert.ok(back.ok);
  assert.deepEqual(back.removed.sort(), [now.nodes[2].id, now.edges[1].id, "e3mixed"].sort(), "a learner arrow tied to a removed node goes with it, and is listed");
  assert.equal(back.document.elements.filter((e) => e.of).length, ai.length, "every lesson element kept");
});

test("U4.2 empty projects: no rows is EMPTY; a board with nothing on it migrates to an empty document", async () => {
  assert.equal((await migrateProject({ versions: [] })).report.status, "EMPTY");
  const r = ok(await migrateProject({ board: board([]), versions: [] }));
  assert.equal(r.text, '{"format":1,"elements":[],"frames":[],"lessons":[]}');
});

test("U4.2/Q4 a lesson that cannot rebuild exactly stops the project (LESSON_NOT_EXACT), no fallback", async () => {
  const code = SAMPLES.codereel as Board, footerFirst: Board = { ...code, steps: [must(code.steps.at(-1)), ...code.steps.slice(0, -1)] };
  const m = await migrateProject({ board: board([lesson("kafka", KAFKA, 0), lesson("x", footerFirst, 1)]), versions: [] });
  assert.deepEqual([m.report.status, m.report.reason, m.report.at, m.result], ["LESSON_NOT_EXACT", "REPLAY_NOT_EXACT", "board.document.diagrams[1]", undefined]);
});

test("U4.3 injected faults stop the project with their reason and path; nothing is produced", async () => {
  const g = graph(100, 20_000), base = { diagram: { revision: 1, snapshot: g }, versions: [] as ReturnType<typeof version>[] };
  const added = (els: unknown[]) => ({ ...base, board: board([lesson("kafka", KAFKA, 0)], { ...NO_EDITS, added: els }) });
  const el = (over: Record<string, unknown>) => ({ ...DEFAULT, id: "e9x", type: "rect", seed: 1, x: -500, y: 0, w: 10, h: 10, ...over });
  const cases: [string, LegacyProject, Partial<Migration["report"]>][] = [
    ["duplicate id", added([el({ id: g.nodes[0].id })]), { status: "ID_COLLISION", reason: "DUPLICATE_ID", collision: ["learner", "architecture"] }],
    ["dangling reference", added([el({ type: "arrow", points: [[0, 0], [5, 5]], end: "gone" })]), { status: "UNSUPPORTED", reason: "DANGLING_REFERENCE" }],
    ["unknown kind", added([el({ type: "blob" })]), { status: "UNSUPPORTED", reason: "UNSUPPORTED_KIND" }],
    ["over limit", added(Array.from({ length: 10_000 }, (_, i) => el({ id: `e${i}x` }))), { status: "UNSUPPORTED", reason: "LIMIT_EXCEEDED" }],
    ["invalid snapshot", { ...base, diagram: { revision: 1, snapshot: { nodes: [{ ...g.nodes[0], componentId: "mainframe" }], edges: [] } } }, { status: "UNSUPPORTED", reason: "INVALID_SNAPSHOT", at: "diagram.snapshot" }],
    ["invalid version", { ...base, versions: [version({ nodes: [], edges: [{}] }, 1)] }, { status: "UNSUPPORTED", reason: "INVALID_SNAPSHOT", at: "versions[0].snapshot" }],
    ["unreadable board", { ...base, board: { revision: 1, document: { format: 1, diagrams: {}, edits: NO_EDITS } } }, { status: "UNSUPPORTED", reason: "INVALID_BOARD" }],
    ["invalid lesson key", { ...base, board: board([lesson("a:b", KAFKA, 0)]) }, { status: "UNSUPPORTED", reason: "INVALID_KEY" }],
  ];
  for (const [name, p, want] of cases) {
    const m = await migrateProject(p);
    assert.equal(m.result, undefined, name);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(m.report[k as keyof Migration["report"]], v, `${name}: ${k} (${JSON.stringify(m.report)})`);
  }
});

test("U4.1 the conversion is pure: no clock, randomness, network, timers or platform API in its module", () => {
  const src = readFileSync(join(process.cwd(), "src/lib/migrate.ts"), "utf8");
  for (const bad of [/\bDate\b/, /Math\.random/, /\bfetch\(/, /setTimeout|setInterval/, /from "node:/, /process\./, /crypto/]) assert.ok(!bad.test(src), String(bad));
});

test("V1-V4 catch a wrong result: a moved, missing or regrouped element, a moved node, a wrong version", async () => {
  const g = graph(100, 20_000), p: LegacyProject = { diagram: { revision: 2, snapshot: g }, board: board([lesson("kafka", KAFKA, 0)]), versions: [version(g, 1)] };
  const m = await migrateProject(p), r = must(m.result), doc = r.document;
  const at = (i: number, f: (e: CanvasElement) => CanvasElement) => { const elements = doc.elements.map((e, j) => (j === i ? f(e) : e)); const d = { ...doc, elements }; return { ...r, document: d, text: serializeCanvasDocument(d) }; };
  const node = doc.elements.findIndex((e) => e.type === "node"), grouped = doc.elements.findIndex((e) => e.of && e.group);
  const wrong: [string, MigrationResult][] = [
    ["V1_FIELDS", at(0, (e) => ({ ...e, x: e.x + 1 }))],
    ["V1_MISSING", { ...r, document: { ...doc, elements: doc.elements.slice(1) } }],
    ["V1_GROUP", at(grouped, (e) => ({ ...e, group: "kafka:elsewhere" }))],
    ["V1_NODE", at(node, (e) => ({ ...e, y: e.y + 1 }))],
    ["V4_METADATA", { ...r, versions: [{ ...r.versions[0], versionNumber: 7 }] }],
  ];
  assert.deepEqual(await verifyMigration(p, r, m.report), { ok: true });
  for (const [reason, bad] of wrong) assert.equal(((await verifyMigration(p, bad, m.report)) as { reason: string }).reason, reason);
});
