// V2.03C-U2: CanvasSession on the canonical document, with fake streamed AI answers (no AI call): landing, AI edits,
// late answers, pictures, editing rules, one history, identities, AI context, clear, persistence (G1), Play and export.
import assert from "node:assert/strict";
import { CanvasSession } from "./canvas-session";
import { Session, type DrawnLesson } from "./session";
import { DEFAULT, move, type El } from "./elements";
import { canonical, parseCanvasDocument, type CanvasDocument, type CanvasElement } from "./document";
import { filmOf, type FilmSource } from "./timeline";

const enc = new TextEncoder();
const lines = (...objs: unknown[]) => objs.map((o) => JSON.stringify(o)).join("\n");
const json = (v: unknown) => JSON.stringify(canonical(v));
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
type Gate = { open: () => void; wait: Promise<void> };
const gate = (): Gate => { let open: () => void = () => undefined; const wait = new Promise<void>((r) => (open = r)); return { open: () => open(), wait }; };
type Reply = string | { first: string; rest: string; gate: Gate; deaf?: boolean }; // deaf: a stream that ignores cancellation

const KAFKA = [
  { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office" } },
  { say: "The producer writes.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", idea: "a pen writing a letter" }] },
  { say: "The broker stores.", add: [{ id: "broker", type: "box", at: 1, title: "Broker", idea: "a mailbox full of letters" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
  { say: "That is the key idea.", add: [{ type: "footer", text: "Storage and reading are apart." }] },
];
const EDIT = [
  { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office" }, keep: ["producer", "broker"] },
  { say: "The producer writes.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", idea: "a pen writing a letter" }] },
  { say: "The broker stores.", add: [{ id: "broker", type: "box", at: 1, title: "Broker", idea: "a mailbox full of letters" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
  { say: "A consumer reads.", add: [{ id: "consumer", type: "box", at: 2, title: "Consumer" }, { type: "link", from: "broker", to: "consumer", label: "poll" }] },
  { say: "That is the key idea.", add: [{ type: "footer", text: "Storage and reading are apart." }] },
];

function harness(opts: { pics?: Record<string, unknown>; picGate?: Gate; store?: Map<string, string>; failRead?: boolean; exporter?: (src: FilmSource | DrawnLesson) => void } = {}) {
  const replies: Reply[] = [], sent: { url: string; body: Record<string, unknown> }[] = [];
  const fakeFetch = (async (url: string, init: { body: string; signal?: AbortSignal }) => {
    const body = JSON.parse(init.body);
    sent.push({ url, body });
    if (url.endsWith("icons")) {
      await opts.picGate?.wait;
      const pics = opts.pics ?? {};
      return new Response(JSON.stringify({ pics: Object.fromEntries((body.cards as { id: string }[]).filter((c) => pics[c.id]).map((c) => [c.id, pics[c.id]])) }));
    }
    const r = replies.shift() ?? "";
    return new Response(new ReadableStream({
      async start(c) {
        if (typeof r === "string" || !r.deaf) init.signal?.addEventListener("abort", () => { try { c.error(new Error("aborted")); } catch { /* closed */ } });
        if (typeof r === "string") { c.enqueue(enc.encode(r)); c.close(); return; }
        c.enqueue(enc.encode(r.first + "\n"));
        await r.gate.wait;
        if (init.signal?.aborted && !r.deaf) return;
        try { c.enqueue(enc.encode(r.rest)); c.close(); } catch { /* cancelled by the reader */ }
      },
    }));
  }) as unknown as typeof fetch;
  const saved = opts.store ?? new Map<string, string>();
  const store = { getItem: (k: string) => { if (opts.failRead && k.endsWith(".canvas")) throw new Error("disk"); return saved.get(k) ?? null; }, setItem: (k: string, v: string) => void saved.set(k, v) };
  const exported: (FilmSource | DrawnLesson)[] = [];
  const s = new CanvasSession({ endpoint: "/api/lesson", store, storeKey: "t", fetch: fakeFetch, speak: () => Promise.resolve(),
    exporter: async (src) => { exported.push(src); opts.exporter?.(src); return { text: "Your PNG is ready." }; } });
  return { s, replies, sent, saved, exported };
}
const valid = (d: CanvasDocument) => { const p = parseCanvasDocument(d); assert.ok(p.ok, JSON.stringify(p)); };
const legacy = (s: CanvasSession) => { const x = s as unknown as { diagrams: unknown[]; edits: { over: object; added: unknown[]; removed: unknown[]; order: unknown[] } }; return { diagrams: x.diagrams.length, edits: json(x.edits) }; };
const NO_LEGACY = { diagrams: 0, edits: json({ over: {}, added: [], removed: [], order: [] }) };
const mine = (over: Partial<El> & Pick<El, "type">): El => ({ ...DEFAULT, id: `m${Math.random().toString(36).slice(2, 9)}`, seed: 1, x: 0, y: -600, w: 60, h: 40, ...over });
const owned = (s: CanvasSession, owner: string) => s.doc.elements.filter((e) => e.of?.[1] === owner);
const settle = async (s: CanvasSession) => { for (let i = 0; i < 50 && (s.busy || (s as unknown as { script?: unknown }).script); i++) await tick(20); };
async function lesson(h = harness()) { h.replies.push(lines(...KAFKA)); await h.s.ask("What is Kafka?"); await settle(h.s); h.s.draw(); return h; }

test("U2.2 a streamed lesson lands once; the preview and a stopped or broken stream never reach the document", async () => {
  const h = harness(), { s, saved } = h;
  const g = gate();
  h.replies.push({ first: lines(KAFKA[0], KAFKA[1]), rest: lines(...KAFKA.slice(2)), gate: g });
  const asking = s.ask("What is Kafka?");
  await tick(30);
  assert.equal(s.doc.elements.length, 0, "streaming: nothing in the document yet");
  g.open(); await asking;
  const l = s.doc.lessons[0];
  valid(s.doc);
  assert.equal(s.doc.lessons.length, 1);
  assert.ok(s.doc.elements.every((e) => new RegExp(`^${l.key}:\\d+$`).test(e.id)), "ids <key>:<n>");
  assert.equal(s.history.entries, 1, "one history entry");
  assert.ok(l.held && s.scene().pages.length === 0, "prepared out of sight, as today");
  assert.equal(s.messages.at(-1)?.lesson, l.key);
  s.draw();
  assert.equal(s.scene().pages.length, 1, "drawn when asked");
  assert.deepEqual(legacy(s), NO_LEGACY, "Q5: legacy diagrams/edits never maintained");
  await tick(450);
  assert.ok(saved.has("t.canvas") && saved.has("t.chat") && !saved.has("t"), "own keys; the legacy format is never written");

  const before = s.doc, entries = s.history.entries;
  const g2 = gate();
  h.replies.push({ first: lines({ board: { title: "Trees" } }, { say: "A root.", add: [{ id: "root", type: "box", at: 0, title: "Root" }] }), rest: lines({ say: "Leaves.", add: [] }), gate: g2 });
  const stopped = s.ask("What is a tree?");
  await tick(30); s.stop(); g2.open(); await stopped;
  assert.equal(s.doc, before, "Stop: the document is untouched");
  assert.equal(s.history.entries, entries);
  h.replies.push(lines({ board: { title: "Trees" } }, { say: "A root.", add: [{ id: "root", type: "box", at: 0, title: "Root" }] }, { error: "The tutor is busy." }));
  await s.ask("What is a tree?");
  assert.equal(s.doc, before, "a broken stream lands nothing");
});

test("U2.3 an AI edit recompiles only the owners that changed; learner content and untargeted owners stay byte-identical", async () => {
  const h = await lesson(), { s } = h;
  const note = mine({ type: "note", text: "my words" });
  const prod = owned(s, "producer")[0], moved = move(prod, 30, 0);
  s.checkpoint(); s.edit([...s.scene().els.map((e) => (e === prod ? moved : e)), note]);
  const keep = (o: string) => json(owned(s, o)), broker = keep("broker"), link = keep("link:producer>broker"), noteJson = json(s.doc.elements.find((e) => e.id === note.id));
  const key = s.doc.lessons[0].key;
  h.replies.push(lines(...EDIT));
  await s.ask("Add a consumer");
  valid(s.doc);
  assert.equal(s.doc.lessons.length, 1); assert.equal(s.doc.lessons[0].key, key, "the lesson keeps its key");
  assert.ok(owned(s, "consumer").length > 0, "the new card landed");
  assert.equal(keep("broker"), broker, "untargeted card unchanged");
  assert.equal(keep("link:producer>broker"), link, "untargeted link unchanged");
  assert.equal(json(s.doc.elements.find((e) => e.id === note.id)), noteJson, "learner element unchanged");
  assert.equal(s.doc.elements.find((e) => e.id === moved.id)?.x, moved.x, "the learner's move on an untargeted card stays");
  assert.deepEqual(legacy(s), NO_LEGACY);
  // a paired element the learner changed is replaced when its owner is targeted, and that is said
  const b = owned(s, "broker").find((e) => e.type === "rect" && e.group) as CanvasElement; // the card's body: paired by content, then restyled
  s.checkpoint(); s.edit(s.scene().els.map((e) => (e.id === b.id ? { ...e, stroke: "#ff0000" } : e)));
  // a kept item is drawn as it was (the builder's `keep`): a renamed card is sent again, not kept
  h.replies.push(lines({ ...EDIT[0], keep: ["producer"] }, ...EDIT.slice(1).map((x) => ({ ...x, add: x.add?.map((i) => ((i as { id?: string }).id === "broker" ? { ...i, title: "Kafka broker" } : i)) }))));
  await s.ask("Rename the broker");
  assert.ok(s.doc.elements.some((e) => e.of?.[1] === "broker" && e.text === "Kafka broker"), "renamed");
  assert.ok(s.messages.some((m) => m.role === "note" && /replaced your changes/.test(m.text)), "the learner is told");
});

test("U2.4 / G2 a late answer never overwrites newer state: edit, undo, ABA, removal, load", async () => {
  for (const meddle of ["edit", "undo", "aba", "clear", "load"] as const) {
    const h = await lesson(), { s } = h;
    s.checkpoint(); s.edit([...s.scene().els, mine({ type: "rect" })]); // something to undo
    const g = gate();
    h.replies.push({ first: lines(EDIT[0], EDIT[1]), rest: lines(...EDIT.slice(2)), gate: g });
    const asking = s.ask("Add a consumer");
    await tick(30);
    const els = s.scene().els.filter((e) => !e.id.includes("p0-")), card = s.doc.elements.find((e) => e.of?.[1] === "producer") as CanvasElement;
    if (meddle === "edit") s.edit(s.doc.elements.map((e) => (e === card ? move(e, 5, 0) : e)));
    if (meddle === "undo") s.undo();
    if (meddle === "aba") { s.edit(s.doc.elements.map((e) => (e === card ? move(e, 5, 0) : e))); s.edit(s.doc.elements.map((e) => (e.id === card.id ? { ...card } : e))); }
    if (meddle === "clear") s.clear(); // stops the answer, removes the lessons
    if (meddle === "load") await s.load();
    void els;
    const now = s.doc;
    g.open(); await asking;
    assert.equal(s.doc, now, `${meddle}: nothing landed`);
    if (meddle !== "clear") assert.ok(s.messages.some((m) => m.role === "note" && /changed while I was answering/.test(m.text)), `${meddle}: the chat says so`);
    assert.ok(owned(s, "consumer").length === 0);
  }
});

test("U2.4 / G2 removing the lesson an answer is changing: stopped, removed at once, undoable, the late answer never lands", async () => {
  for (const deaf of [false, true]) { // a stream that stops when asked, and one that ignores cancellation
    for (const undo of [false, true]) {
      const h = await lesson(), { s } = h, g = gate();
      const key = s.doc.lessons[0].key, note = mine({ type: "note", text: "mine" });
      s.checkpoint(); s.edit([...s.scene().els, note]);
      const withLesson = s.doc;
      h.replies.push({ first: lines(EDIT[0], EDIT[1]), rest: lines(...EDIT.slice(2)), gate: g, deaf });
      const asking = s.ask("Add a consumer");
      await tick(30);
      assert.ok(s.busy, "answering");
      const abort = (s as unknown as { abort: AbortController }).abort;
      s.removeLessons([key]);
      assert.ok(abort.signal.aborted, "the request is cancelled");
      assert.equal(s.doc.lessons.length, 0, "removed at once, without waiting for the answer");
      assert.ok(s.doc.elements.some((e) => e.id === note.id), "manual drawings stay");
      assert.ok(s.messages.some((m) => m.role === "note" && /lesson was removed/.test(m.text)), "the chat says why");
      if (undo) { assert.ok(s.undo()); assert.equal(s.doc, withLesson, "undo brings the lesson back exactly"); }
      const now = s.doc;
      g.open(); await asking; await settle(s);
      assert.equal(s.doc, now, `deaf ${deaf}, undo ${undo}: the late answer changed nothing`);
      assert.equal(owned(s, "consumer").length, 0, "never applied");
      assert.equal(s.doc.lessons.length, undo ? 1 : 0, "a removed lesson is never recreated");
      valid(s.doc);
      if (undo) { assert.ok(s.redo()); assert.equal(s.doc.lessons.length, 0); assert.ok(s.undo()); assert.equal(s.doc, withLesson, "redo and undo again, still no answer"); }
    }
  }
  // an unrelated lesson and its picture run: removing one lesson keeps the other, and a late picture never lands
  const PIC = [{ s: "circle", x: 50, y: 40, r: 30, color: "#fc575b", fill: "#fc575b" }, { s: "rect", x: 20, y: 72, w: 60, h: 20, r: 4, color: "#172454", fill: "#172454" }], pg = gate(), h = harness({ pics: { consumer: PIC }, picGate: pg });
  await lesson(h); const { s } = h, first = s.doc.lessons[0].key;
  h.replies.push(lines({ board: { style: "whiteboard", title: "Queues" } }, { say: "A consumer reads.", add: [{ id: "consumer", type: "box", at: 0, title: "Consumer", idea: "a reader" }] }));
  await s.ask("What is a queue?"); s.draw(); await tick(30);
  const second = s.doc.lessons.find((l) => l.key !== first)?.key as string;
  assert.ok(second && (s as unknown as { script?: unknown }).script, "the picture run is waiting");
  const firstEls = json(s.doc.elements.filter((e) => e.of?.[0] === first));
  s.removeLessons([second]);
  assert.ok(s.undo(), "undo the removal");
  pg.open(); await settle(s); await tick(50);
  assert.equal(s.doc.lessons.find((l) => l.key === second)?.pictures.length, 0, "the late picture is refused");
  assert.equal(json(s.doc.elements.filter((e) => e.of?.[0] === first)), firstEls, "the unrelated lesson is unchanged");
});

test("U2.5 / G2 / G3 pictures land card by card, skip a card changed meanwhile, are undoable; the script is dropped after", async () => {
  const PIC = [{ s: "circle", x: 50, y: 40, r: 30, color: "#fc575b", fill: "#fc575b" }, { s: "rect", x: 20, y: 72, w: 60, h: 20, r: 4, color: "#172454", fill: "#172454" }]; // as check-identity's
  const picGate = gate(), h = harness({ pics: { producer: PIC, broker: PIC }, picGate }), { s } = h;
  h.replies.push(lines(...KAFKA));
  await s.ask("What is Kafka?"); s.draw();
  await tick(20);
  const entries = s.history.entries, broker = s.doc.elements.find((e) => e.of?.[1] === "broker") as CanvasElement;
  s.checkpoint(); s.edit(s.doc.elements.map((e) => (e === broker ? move(e, 0, 12) : e))); // the learner drags the broker while its picture is drawn
  picGate.open(); await settle(s);
  const l = s.doc.lessons[0];
  assert.deepEqual(l.pictures, ["producer"], "only the unchanged card got its picture");
  assert.ok(s.doc.elements.some((e) => e.of?.[1] === "producer" && e.of[2] === "pic"));
  assert.equal(s.doc.elements.find((e) => e.id === broker.id)?.y, broker.y + 12, "the drag stays");
  assert.ok(s.messages.some((m) => /keeps your version/.test(m.text)), "the skip is said");
  assert.equal(s.history.entries, entries + 2, "the drag and the picture batch: one entry each");
  assert.equal((s as unknown as { script?: unknown }).script, undefined, "G3: the script is gone after the run");
  valid(s.doc);
  s.undo();
  assert.deepEqual(s.doc.lessons[0].pictures, [], "a picture is an ordinary undo");
  // G2 + G3: undo during a picture run stops it; Stop drops the script too
  const g2 = gate(), h2 = harness({ pics: { producer: PIC, broker: PIC }, picGate: g2 });
  h2.replies.push(lines(...KAFKA)); await h2.s.ask("What is Kafka?"); h2.s.draw(); await tick(20);
  h2.s.checkpoint(); h2.s.edit([...h2.s.scene().els, mine({ type: "rect" })]); h2.s.undo();
  g2.open(); await settle(h2.s);
  assert.deepEqual(h2.s.doc.lessons[0].pictures, [], "a picture after undo is refused");
  assert.equal((h2.s as unknown as { script?: unknown }).script, undefined);
});

test("U2.6 editing rules through edit(): delete, groups, duplicate, z-order, connections", async () => {
  const { s } = await lesson(), key = s.doc.lessons[0].key;
  const link = owned(s, "link:producer>broker").find((e) => e.type === "arrow") as CanvasElement, card = owned(s, "producer");
  // delete a card: its ids leave the reveal, an arrow tied to it lets go
  s.checkpoint(); s.edit(s.scene().els.filter((e) => !card.includes(e as CanvasElement)));
  const l = s.doc.lessons[0], all = [...l.intro, ...l.steps.flatMap((x) => x.show)];
  assert.ok(card.every((e) => !all.includes(e.id)), "removed ids leave intro/show");
  const after = s.doc.elements.find((e) => e.id === link.id);
  if (link.start && card.some((e) => e.id === link.start)) assert.equal(after?.start, undefined, "the arrow let go");
  valid(s.doc);
  // grouping never changes `of`; a tool cannot change `of` or `made`
  const t = owned(s, "broker")[0];
  s.edit(s.scene().els.map((e) => (e.id === t.id ? { ...e, group: "mine", of: undefined, made: undefined } as El : e)));
  const t2 = s.doc.elements.find((e) => e.id === t.id) as CanvasElement;
  assert.equal(t2.group, "mine"); assert.deepEqual(t2.of, t.of); assert.equal(t2.made, t.made);
  // a duplicate is the learner's own
  const copy = { ...move(t2, 20, 20), id: "copy1", group: "minec" };
  s.edit([...s.scene().els, copy]);
  const c = s.doc.elements.find((e) => e.id === "copy1") as CanvasElement;
  assert.ok(!c.of && !c.made, "of and made dropped on a copy");
  // z-order is the given order
  const rev = [...s.scene().els].reverse();
  s.edit(rev);
  assert.deepEqual(s.doc.elements.map((e) => e.id), rev.map((e) => e.id));
  // a node takes its connections
  const a = { ...mine({ type: "node" }), component: "aws-ec2" } as El, b = { ...mine({ type: "node", x: 300 }), component: "postgresql" } as El;
  const conn = { ...mine({ type: "arrow", points: [[0, 0], [10, 0]] }), start: a.id, end: b.id } as El;
  s.edit([...s.scene().els, a, b, conn]);
  s.edit(s.scene().els.filter((e) => e.id !== a.id));
  assert.ok(!s.doc.elements.some((e) => e.id === conn.id), "the connection went with its node");
  valid(s.doc);
  assert.equal(s.doc.lessons[0].key, key);
});

test("U2.7 / G4 one history across human and AI changes; a drag is one entry; counters and keys never go back", async () => {
  const h = await lesson(), { s } = h, landed = s.doc;
  s.checkpoint(); // a drag: many edits, one entry
  const card = owned(s, "producer")[0];
  for (let i = 1; i <= 5; i++) s.edit(s.doc.elements.map((e) => (e.id === card.id ? move(card, i * 3, 0) : e)));
  assert.equal(s.history.entries, 2, "landing + drag");
  const dragged = s.doc;
  h.replies.push(lines(...EDIT)); await s.ask("Add a consumer"); await settle(s);
  const edited = s.doc, issued = new Set(s.doc.elements.map((e) => e.id));
  s.removeLessons([s.doc.lessons[0].key]);
  assert.equal(s.doc.lessons.length, 0);
  s.undo(); assert.equal(json(s.doc), json(edited), "undo remove lesson");
  s.undo(); assert.equal(json(s.doc.elements), json(dragged.elements), "undo AI edit");
  s.undo(); assert.equal(json(s.doc.elements), json(landed.elements), "undo drag");
  assert.ok(s.doc.lessons[0].next >= edited.lessons[0].next, "G4: the counter does not go back on undo");
  s.redo(); s.redo(); assert.equal(json(s.doc.elements), json(edited.elements), "redo");
  // a regeneration after undo never reissues an id
  s.undo();
  h.replies.push(lines(...EDIT.map((x) => ({ ...x, add: (x as { add?: { id?: string }[] }).add?.map((i) => (i.id === "consumer" ? { ...i, title: "Reader" } : i)) }))));
  await s.ask("Add a reader"); await settle(s);
  const fresh = s.doc.elements.map((e) => e.id).filter((id) => !dragged.elements.some((e) => e.id === id));
  assert.ok(fresh.length && fresh.every((id) => !issued.has(id)), `no id issued twice: ${fresh.join(",")}`);
  // a lesson key is never used twice, even when the clock gives the same one
  const k = s.doc.lessons[0].key, now = Date.now;
  s.removeLessons([k]);
  Date.now = () => parseInt(k, 36);
  try { h.replies.push(lines(...KAFKA)); await s.ask("Kafka again"); } finally { Date.now = now; }
  assert.ok(s.doc.lessons.length === 1 && s.doc.lessons[0].key !== k, "a removed key is not reused");
  // discard(): a refused connection leaves no entry
  const n = s.history.entries;
  s.checkpoint(); s.edit([...s.scene().els, mine({ type: "arrow", points: [[0, 0], [9, 9]] })]); s.edit(s.scene().els.slice(0, -1)); s.discard();
  assert.equal(s.history.entries, n);
});

test("U2.12 AI context: items whose elements are all gone are left out; the request format is unchanged", async () => {
  const h = await lesson(), { s } = h;
  s.edit(s.scene().els.filter((e) => (e as CanvasElement).of?.[1] !== "broker" && (e as CanvasElement).of?.[1] !== "link:producer>broker"));
  s.edit([...s.scene().els, mine({ type: "note", text: "private note" })]);
  h.replies.push(lines(...EDIT)); await s.ask("Add a consumer");
  const body = h.sent.filter((x) => x.url === "/api/lesson").at(-1)?.body as Record<string, unknown>;
  assert.deepEqual((body.board as { id?: string; type: string }[]).map((i) => i.id ?? i.type), ["producer"], "deleted items are not sent");
  assert.ok(!JSON.stringify(body).includes("private note"), "no learner text");
  // the same keys a legacy Session sends
  const legacySent: Record<string, unknown>[] = [];
  const old = new Session({ endpoint: "/api/lesson", fetch: (async (u: string, i: { body: string }) => { if (u === "/api/lesson") legacySent.push(JSON.parse(i.body)); return new Response(u === "/api/lesson" ? lines(...KAFKA) : "{}"); }) as unknown as typeof fetch, speak: () => Promise.resolve() });
  await old.ask("What is Kafka?"); old.draw(); await old.ask("Add a consumer");
  assert.deepEqual(Object.keys(body).sort(), Object.keys(legacySent[1]).sort());
});

test("U2.13 clear keeps learner drawings and architecture; Clear canvas is undoable", async () => {
  const { s } = await lesson(), note = mine({ type: "note", text: "mine" }), node = { ...mine({ type: "node" }), component: "aws-ec2" } as El;
  s.edit([...s.scene().els, note, node]);
  s.clear();
  assert.equal(s.messages.length, 0); assert.equal(s.doc.lessons.length, 0); assert.equal(s.doc.frames.length, 0);
  assert.deepEqual(s.doc.elements.map((e) => e.id).sort(), [note.id, node.id].sort(), "MR5: the learner's work stays");
  s.clearCanvas();
  assert.equal(s.doc.elements.length, 0);
  s.undo();
  assert.equal(s.doc.elements.length, 2, "Clear canvas is undone");
});

test("U2.14 / G1 persistence: round trip; absent, invalid, too new or unreadable saves are never written over", async () => {
  const h = await lesson(), { s, saved } = h;
  s.edit([...s.scene().els, mine({ type: "note", text: "kept" })]);
  await tick(450);
  const again = harness({ store: saved });
  await again.s.load();
  assert.equal(json(again.s.doc), json(s.doc), "document round trip");
  assert.equal(again.s.messages.length, s.messages.length, "chat round trip");
  for (const [name, text] of [["broken JSON", "{oops"], ["invalid document", JSON.stringify({ format: 1, elements: [{ id: "x" }], frames: [], lessons: [] })], ["unknown format", JSON.stringify({ format: 9, elements: [], frames: [], lessons: [] })], ["read failure", "READ"]] as const) {
    const store = new Map([["t.canvas", text], ["t.chat", JSON.stringify({ messages: [{ role: "user", text: "hi" }] })]]);
    const x = harness({ store, failRead: name === "read failure" });
    await x.s.load();
    assert.ok(x.s.loadError.canvas && x.s.saveBlocked, `${name}: error state`);
    if (name === "unknown format") assert.match(x.s.loadError.canvas ?? "", /FORMAT_TOO_NEW/);
    x.s.edit([mine({ type: "rect" })]); x.replies.push(lines(...KAFKA)); await x.s.ask("What is Kafka?");
    await tick(450);
    assert.equal(store.get("t.canvas"), text, `${name}: the saved canvas is untouched by autosave`);
    assert.ok(JSON.parse(store.get("t.chat") as string).messages.length > 1, `${name}: the chat is saved on its own`);
    assert.ok(x.s.recover(), "explicit recovery");
    assert.notEqual(store.get("t.canvas"), text, "written again after recovery");
  }
  const absent = harness(); await absent.s.load();
  assert.ok(!absent.s.loadError.canvas && !absent.s.saveBlocked, "absent: an empty canvas");
  // MR14: a document that fails validation is not saved, and that is said
  const v = await lesson(), a = { ...mine({ type: "node" }), component: "aws-ec2" } as El, b = { ...mine({ type: "node", x: 300 }), component: "postgresql" } as El;
  const c1 = { ...mine({ type: "arrow", points: [[0, 0], [10, 0]] }), start: a.id, end: b.id, startPort: "out", endPort: "in" } as El, c2 = { ...c1, id: "dup" };
  await tick(450);
  const kept = v.saved.get("t.canvas");
  v.s.edit([...v.s.scene().els, a, b, c1, c2]); await tick(450);
  assert.equal(v.saved.get("t.canvas"), kept, "an invalid document is refused, the last save kept");
  assert.ok(v.s.messages.some((m) => /was not saved/.test(m.text)));
});

test("U2.P / Q3 / G5 Play in place: same ids, manual objects visible throughout, Play equals export, export writes nothing", async () => {
  const h = await lesson(), { s } = h, key = s.doc.lessons[0].key, frame = s.doc.frames[0];
  const note = mine({ type: "note", text: "my note", x: frame.x + 20, y: frame.y + 20 });
  s.edit([...s.scene().els, note]);
  const doc = s.doc, ids = doc.elements.map((e) => e.id), seen: { hiddenLesson: number; note: boolean }[] = [];
  const off = s.subscribe(() => { if (s.playing) seen.push({ hiddenLesson: [...s.playing.born.values()].filter((t) => t === Infinity).length, note: !s.playing.born.has(note.id) && s.scene().els.some((e) => e.id === note.id) }); });
  await s.replay([key]);
  off();
  assert.ok(seen.length > 2 && seen.every((x) => x.note), "the manual note is never hidden during Play");
  assert.ok(seen[0].hiddenLesson > 0 && seen.at(-1)?.hiddenLesson === 0, "the lesson's own shapes appear step by step");
  assert.equal(s.playing, undefined); assert.equal(s.doc, doc, "Play changes nothing"); assert.deepEqual(s.doc.elements.map((e) => e.id), ids, "no temporary keys");
  // export as drawn: the same film, learner content included; no AI call; the document untouched
  const calls = h.sent.length;
  await s.ask("export it as PNG");
  const src = h.exported.at(-1) as DrawnLesson;
  assert.equal(h.sent.length, calls, "no AI call");
  assert.equal(json(src.film().els), json(filmOf(doc, key)?.els), "Play and export: one pipeline");
  assert.ok(src.film().els.some((e) => e.id === note.id), "export includes the learner's note");
  assert.equal(src.fit, undefined, "a lesson with manual content in scope is not offered Fit to video");
  assert.equal(s.doc, doc, "export writes nothing");
  s.edit(s.scene().els.filter((e) => e.id !== note.id));
  assert.ok(s.fitSource(key), "unedited and nothing manual: Fit to video offered");
  const card = owned(s, "producer")[0];
  s.checkpoint(); s.edit(s.doc.elements.map((e) => (e === card ? move(e, 4, 0) : e)));
  assert.equal(s.fitSource(key), undefined, "edited: not offered");
  s.undo(); assert.ok(s.fitSource(key), "undo: offered again");
  const reload = harness({ store: h.saved }); await tick(450); await reload.s.load();
  assert.ok(reload.s.fitSource(reload.s.doc.lessons[0].key), "after a reload: decided from the document alone");
});
