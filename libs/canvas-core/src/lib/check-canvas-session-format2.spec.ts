// C2a.4 (contract §9.6, §7.6 S1, A-17.2): CanvasSession works in the format of the document it is given and never
// converts it. Format 2: a new story compiles with scene ids and `scene:<frameId>` furniture, pictures recompile with the
// same scenes, user edits of compiled elements record `edited`, and every save is format-2 text. Format 1: unchanged.
import assert from "node:assert/strict";
import { CanvasSession } from "./canvas-session";
import { DEFAULT, type El } from "./elements";
import { parseCanvasDocument, parseCanvasDocument2, SCENE_OWNER, upgradeToFormat2, type CanvasDocument2, type CanvasElement } from "./document";

const enc = new TextEncoder();
const lines = (...objs: unknown[]) => objs.map((o) => JSON.stringify(o)).join("\n");
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const KAFKA = [
  { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office" } },
  { say: "The producer writes.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", idea: "a pen writing a letter" }] },
  { say: "The broker stores.", add: [{ id: "broker", type: "box", at: 1, title: "Broker", idea: "a mailbox full of letters" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
  { say: "That is the key idea.", add: [{ type: "footer", text: "Storage and reading are apart." }] },
];
const PIC = [{ s: "circle", x: 50, y: 40, r: 30, color: "#fc575b", fill: "#fc575b" }, { s: "rect", x: 20, y: 72, w: 60, h: 20, r: 4, color: "#172454", fill: "#172454" }];
const EMPTY2 = '{"format":2,"elements":[],"frames":[],"lessons":[]}';
const EMPTY1 = '{"format":1,"elements":[],"frames":[],"lessons":[]}';

function harness(text: string, pics: Record<string, unknown> = {}) {
  const replies: string[] = [], saved = new Map<string, string>([["t.canvas", text]]);
  const fakeFetch = (async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    if (url.endsWith("icons")) return new Response(JSON.stringify({ pics: Object.fromEntries((body.cards as { id: string }[]).filter((c) => pics[c.id]).map((c) => [c.id, pics[c.id]])) }));
    const r = replies.shift() ?? "";
    return new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode(r)); c.close(); } }));
  }) as unknown as typeof fetch;
  const store = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
  const s = new CanvasSession({ endpoint: "/api/lesson", store, storeKey: "t", fetch: fakeFetch, speak: () => Promise.resolve() });
  return { s, replies, saved };
}
const settle = async (s: CanvasSession) => { for (let i = 0; i < 60 && (s.busy || (s as unknown as { script?: unknown }).script); i++) await tick(20); await tick(450); };
async function withStory(text: string, pics: Record<string, unknown> = {}) {
  const h = harness(text, pics);
  await h.s.load();
  h.replies.push(lines(...KAFKA));
  await h.s.createStory({ brief: "What is Kafka?" });
  await settle(h.s);
  return h;
}
const mine = (over: Partial<El> & Pick<El, "type">): El => ({ ...DEFAULT, id: "manual-1", seed: 1, x: 0, y: -600, w: 60, h: 40, ...over });

test("C2a.4 format 2: a new story lands as format 2 (scene ids, scene furniture) and is saved as format 2", async () => {
  const { s, saved } = await withStory(EMPTY2);
  assert.equal(s.doc.format, 2);
  const parsed = parseCanvasDocument2(s.doc);
  assert.ok(parsed.ok, JSON.stringify(parsed));
  const key = s.doc.lessons[0].key, frames = s.doc.frames.filter((f) => f.lesson === key);
  assert.ok(frames.length >= 1 && frames.every((f) => new RegExp(`^${key}:\\d+$`).test(f.id)), "§7.1 counter frame ids");
  assert.ok(s.doc.elements.some((e) => e.of?.[1].startsWith(SCENE_OWNER)), "furniture owned by scene:<frameId>");
  assert.ok(!s.doc.elements.some((e) => /^page\d+$/.test(e.of?.[1] ?? "")), "no page<n> owner in format 2");
  const text = saved.get("t.canvas") ?? "";
  assert.ok(text.startsWith('{"format":2,'), "the saved text is format 2: never sent back as format 1");
  assert.ok(parseCanvasDocument2(JSON.parse(text)).ok);
});

test("C2a.4 format 2: pictures recompile with the same scenes (ids kept)", async () => {
  const { s } = await withStory(EMPTY2, { producer: PIC, broker: PIC });
  const key = s.doc.lessons[0].key;
  assert.deepEqual([...s.doc.lessons[0].pictures].sort(), ["broker", "producer"], "both pictures landed");
  assert.ok(parseCanvasDocument2(s.doc).ok);
  assert.ok(s.doc.frames.filter((f) => f.lesson === key).every((f) => new RegExp(`^${key}:\\d+$`).test(f.id)));
});

test("C2a.4 S1: editing a compiled element records the changed MADE_KEYS (sorted union); a manual element never", async () => {
  const { s, saved } = await withStory(EMPTY2);
  const target = s.doc.elements.find((e) => e.of && e.type === "rect") ?? s.doc.elements.find((e) => e.of)!;
  const frameIds = s.doc.frames.map((f) => f.id);
  s.checkpoint();
  s.edit(s.scene().els.map((e) => (e.id === target.id ? { ...e, x: e.x + 7, fill: "#123456" } : e)));
  let now = s.doc.elements.find((e) => e.id === target.id)!;
  assert.deepEqual(now.edited, ["fill", "x"]);
  assert.equal(now.made, target.made, "S2: made stays the compiler's fingerprint");
  s.checkpoint();
  s.edit(s.scene().els.map((e) => (e.id === target.id ? { ...e, stroke: "#654321" } : e)));
  now = s.doc.elements.find((e) => e.id === target.id)!;
  assert.deepEqual(now.edited, ["fill", "stroke", "x"], "union with what was recorded before");
  s.checkpoint();
  s.edit([...s.scene().els, mine({ type: "rect" })]);
  assert.equal(s.doc.elements.find((e) => e.id === "manual-1")?.edited, undefined, "manual: no edited");
  assert.ok(parseCanvasDocument2(s.doc).ok, "the result stays a valid format-2 document");
  assert.deepEqual(s.doc.frames.map((f) => f.id), frameIds, "scene ids unchanged by edits");
  s.undo(); s.undo();
  assert.deepEqual(s.doc.elements.find((e) => e.id === target.id)?.edited, ["fill", "x"], "undo carries edited inside the snapshot");
  s.redo();
  assert.deepEqual(s.doc.elements.find((e) => e.id === target.id)?.edited, ["fill", "stroke", "x"], "redo too");
  await tick(450);
  assert.ok((saved.get("t.canvas") ?? "").includes('"edited":["fill","stroke","x"]'), "autosave keeps edited");
});

test("C2a.4 format 1 is unchanged: same story lands as format 1, edits never add edited, saves are format 1", async () => {
  const { s, saved } = await withStory(EMPTY1);
  assert.equal(s.doc.format, 1);
  assert.ok(parseCanvasDocument(s.doc).ok);
  const target = s.doc.elements.find((e) => e.of)!;
  s.edit(s.scene().els.map((e) => (e.id === target.id ? { ...e, x: e.x + 7 } : e)));
  assert.equal(s.doc.elements.find((e) => e.id === target.id)?.edited, undefined);
  await tick(450);
  assert.ok((saved.get("t.canvas") ?? "").startsWith('{"format":1,'), "format 1 stays format 1 (W = 1)");
});

test("C2a.4 the session never converts: clear and reload keep the format; recover takes either format", async () => {
  const { s, saved } = await withStory(EMPTY2);
  s.clearCanvas();
  assert.equal(s.doc.format, 2, "Clear canvas keeps format 2");
  await tick(450);
  assert.equal(saved.get("t.canvas"), EMPTY2);
  const again = harness(saved.get("t.canvas") ?? "");
  await again.s.load();
  assert.equal(again.s.doc.format, 2);
  const one = await withStory(EMPTY1), two = upgradeToFormat2(one.s.doc);
  assert.ok(two.ok);
  assert.ok(again.s.recover((two as { document: CanvasDocument2 }).document));
  assert.equal(again.s.doc.format, 2);
  assert.ok(again.s.recover(one.s.doc));
  assert.equal(again.s.doc.format, 1, "recover keeps the given format (a preview of a format-1 version)");
  const bad = harness('{"format":3,"elements":[],"frames":[],"lessons":[]}');
  await bad.s.load();
  assert.ok(bad.s.saveBlocked && /FORMAT_TOO_NEW/.test(bad.s.loadError.canvas ?? ""), "a newer format is never opened or written over");
});

// STRICT review C2a.4 B1: a format-2 edit that changes nothing keeps every object (no undo entry, no history bytes,
// G2/G3 stamps by identity hold); only the element the user changed is a new object
test("C2a.4 B1 format 2: no-op edits share every object and add no history; a real edit copies only its element", async () => {
  const { s } = await withStory(EMPTY2);
  const before = s.doc, entries = s.history.entries, bytes = s.history.bytes;
  for (let i = 0; i < 2; i++) { s.checkpoint(); s.edit(s.scene().els); }
  assert.equal(s.doc, before, "no-op: the document itself is kept");
  assert.equal(s.history.entries, entries, "no spurious undo entries");
  assert.equal(s.history.bytes, bytes, "no history bytes");
  const target = s.doc.elements.find((e) => e.of && e.type !== "arrow")!;
  s.checkpoint();
  s.edit(s.scene().els.map((e) => (e.id === target.id ? { ...e, x: e.x + 3 } : e)));
  const changed = s.doc.elements.filter((e, i) => e !== before.elements[i]).map((e) => e.id);
  assert.deepEqual(changed, [target.id], "only the edited element is a new object");
  const again = s.doc;
  s.checkpoint(); s.edit(s.scene().els);
  assert.equal(s.doc, again, "an element that already records `edited` is shared too");
});

// STRICT review C2a.4 B2: `edited` never names a key the element no longer has, after an edit or a lesson removal
test("C2a.4 B2 format 2: deleting what a re-attached compiled arrow points at keeps the document valid and saving", async () => {
  const { s, saved } = await withStory(EMPTY2);
  const els = s.scene().els as CanvasElement[], arrow = els.find((e) => e.of && e.type === "arrow" && e.end)!;
  const target = els.find((e) => e.of && e.type !== "arrow" && e.type !== "node" && e.id !== arrow.start && e.id !== arrow.end)!;
  s.checkpoint();
  s.edit(els.map((e) => (e.id === arrow.id ? { ...e, end: target.id } : e)));
  assert.ok(s.doc.elements.find((e) => e.id === arrow.id)?.edited?.includes("end"));
  s.checkpoint();
  s.edit(s.scene().els.filter((e) => e.id !== target.id));
  const now = s.doc.elements.find((e) => e.id === arrow.id)!;
  assert.equal(now.end, undefined, "the arrow let go");
  assert.ok(!now.edited?.includes("end"), "`edited` no longer names the removed key");
  assert.ok(parseCanvasDocument2(s.doc).ok, JSON.stringify(parseCanvasDocument2(s.doc)));
  await tick(450);
  assert.ok(!s.saveBlocked);
  assert.ok(parseCanvasDocument2(JSON.parse(saved.get("t.canvas") ?? "")).ok, "the edit was saved");
});

test("C2a.4 B2 format 2: removing a lesson an edited arrow pointed into keeps the document valid", async () => {
  const h = await withStory(EMPTY2);
  h.replies.push(lines(...KAFKA));
  await h.s.createStory({ brief: "Kafka again" });
  await settle(h.s);
  const [a, b] = h.s.doc.lessons.map((l) => l.key);
  const arrow = h.s.doc.elements.find((e) => e.of?.[0] === a && e.type === "arrow" && e.end)!;
  const into = h.s.doc.elements.find((e) => e.of?.[0] === b && e.type !== "arrow")!;
  const doc = { ...h.s.doc, elements: h.s.doc.elements.map((e) => (e.id === arrow.id ? { ...e, end: into.id, edited: [...new Set([...(e.edited ?? []), "end" as const])].sort() } : e)) };
  assert.ok(parseCanvasDocument2(doc).ok, "fixture: a valid format-2 document");
  const again = harness(JSON.stringify(doc));
  await again.s.load();
  again.s.removeLessons([b]);
  const now = again.s.doc.elements.find((e) => e.id === arrow.id)!;
  assert.equal(now.end, undefined);
  assert.ok(!now.edited?.includes("end"));
  assert.ok(parseCanvasDocument2(again.s.doc).ok, JSON.stringify(parseCanvasDocument2(again.s.doc)));
  await tick(450);
  assert.ok(!again.s.saveBlocked);
});
