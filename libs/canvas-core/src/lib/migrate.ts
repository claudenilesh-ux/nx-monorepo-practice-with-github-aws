// V2.03C-U4: one project's legacy rows (its Diagram, DiagramVersions and shared Board) as one canonical canvas
// document plus architecture-only versions. Pure and deterministic: no clock, no randomness, no I/O; the same rows give
// byte-identical text. The Diagram Service only reads, locks and writes. Spec: u4-legacy-migration.spec.md §3 and §6.
// Nothing is dropped or repaired to make a project pass: it converts whole, or stops with a reason and a path.
import { build, Session, type Scene } from "./session";
import { CanvasSession } from "./canvas-session";
import { migrateLesson, type LessonSource } from "./compile";
import { connection, graphErrors, NODE_H, NODE_LOOK, NODE_W } from "./catalog";
import { DEFAULT, move, type El, type Style } from "./elements";
import {
  canonical, CanvasDocumentError, parseCanvasDocument, serializeCanvasDocument, type CanvasDocument, type CanvasElement, type Frame, type Lesson,
} from "./document";
import { restoreArchitecture } from "./restore";
import { filmOf } from "./timeline";
import type { Store } from "./memory";

export const MIGRATION_TOOL = 1; // recorded in migratedFrom: a changed converter must not pass as the same result
export const ARCH_GAP_Y = 160; // §3.5: an overlapping architecture goes this far below the board (Session's GAP_Y)
// U4-Q2: what placement uses today (Whiteboard NODE_STYLE, design-canvas LOOK): crisp nodes, connections in the accent
export const MIGRATION_LOOK: { node: Style; edge: Style } = { node: { ...DEFAULT, rough: 0 }, edge: { ...DEFAULT, rough: 0, stroke: NODE_LOOK.accent } };

// ---- architecture: the stored V1 snapshot as elements (P2's fromSnapshot, moved here for U4-Q4) ----
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): Obj | undefined =>
  isObj(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k)) ? v : undefined;

/** Nodes, then edges, each in snapshot order; ids, components and top-left positions 1:1. Refused whole if V1 would refuse it. */
export function fromSnapshot(value: unknown, look: { node: Style; edge: Style }): { ok: true; els: El[] } | { ok: false; reason: "invalid-snapshot" } {
  const bad = { ok: false, reason: "invalid-snapshot" } as const, g = exact(value, ["nodes", "edges"]);
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) return bad;
  const nodes: El[] = [];
  for (const item of g.nodes) {
    const n = exact(item, ["id", "componentId", "position"]), p = exact(n?.position, ["x", "y"]);
    if (!n || !p || typeof n.id !== "string" || typeof n.componentId !== "string" || typeof p.x !== "number" || typeof p.y !== "number") return bad;
    nodes.push({ ...look.node, id: n.id, type: "node", component: n.componentId, x: p.x + 0, y: p.y + 0, w: NODE_W, h: NODE_H, seed: 1 });
  }
  const byId = new Map(nodes.map((n) => [n.id, n])), edges: El[] = [];
  for (const item of g.edges) {
    const e = exact(item, ["id", "source", "target", "sourceHandle", "targetHandle"]);
    if (!e || typeof e.id !== "string" || e.sourceHandle !== "out" || e.targetHandle !== "in") return bad;
    const s = byId.get(e.source as string), t = byId.get(e.target as string);
    if (!s || !t) return bad;
    edges.push(connection(s, t, e.id, look.edge));
  }
  const els = [...nodes, ...edges];
  return graphErrors(els).length ? bad : { ok: true, els };
}
const withPorts = (e: El): CanvasElement => (e.type === "arrow" ? { ...e, startPort: "out", endPort: "in" } : e);

// ---- §3.5 overlap offset ----
type Box = { x: number; y: number; w: number; h: number };
const box = (e: Box): Box => ({ x: Math.min(e.x, e.x + e.w), y: Math.min(e.y, e.y + e.h), w: Math.abs(e.w), h: Math.abs(e.h) });
/** (0, 0), or (0, dy) moving the architecture's top to ARCH_GAP_Y below the board when its bounding box meets any board box. */
export function overlapOffset(board: Box[], arch: Box[]): [number, number] {
  if (!board.length || !arch.length) return [0, 0];
  const rs = board.map(box), as = arch.map(box), top = Math.min(...as.map((r) => r.y)), left = Math.min(...as.map((r) => r.x));
  const a = { x: left, y: top, w: Math.max(...as.map((r) => r.x + r.w)) - left, h: Math.max(...as.map((r) => r.y + r.h)) - top };
  if (!rs.some((r) => r.x < a.x + a.w && a.x < r.x + r.w && r.y < a.y + a.h && a.y < r.y + r.h)) return [0, 0];
  return [0, Math.max(...rs.map((r) => r.y + r.h)) + ARCH_GAP_Y - top + 0];
}

// ---- input, report, result ----
export type LegacyVersion = { id: string; versionNumber: number; name: string; createdBy: string; createdAt: string; snapshot: unknown };
export type LegacyProject = { diagram?: { revision: number; snapshot: unknown }; board?: { revision: number; document: unknown }; versions: LegacyVersion[] };
export type MigrationStatus = "MIGRATED" | "EMPTY" | "LESSON_NOT_EXACT" | "ID_COLLISION" | "UNSUPPORTED" | "NOT_DETERMINISTIC";
export type MigrationCounts = { lessons: number; frames: number; lessonElements: number; learnerElements: number; nodes: number; connections: number; versions: number };
/** §3.10, per lesson (by index, no content): what stays only in the untouched Board row */
export type NotCarried = { lesson: number; previous: number; scripts: number; layout: string[]; dropped: number };
export type MigrationReport = {
  status: MigrationStatus; reason?: string; at?: string; collision?: [string, string]; offset: [number, number];
  counts: MigrationCounts; notCarried: NotCarried[]; orphanEdits: { over: number; removed: number; order: number };
};
export type MigratedVersion = { legacyVersionId: string; versionNumber: number; document: CanvasDocument; text: string };
export type MigrationResult = { document: CanvasDocument; text: string; versions: MigratedVersion[] };
/** result: present exactly when report.status is MIGRATED */
export type Migration = { report: MigrationReport; result?: MigrationResult };

class Stop { constructor(readonly status: MigrationStatus, readonly reason: string, readonly at: string, readonly collision?: [string, string]) {} }
const stop = (status: MigrationStatus, reason: string, at: string, collision?: [string, string]): never => { throw new Stop(status, reason, at, collision); };
const json = (v: unknown) => JSON.stringify(canonical(v));
const strip = (e: object, ...keys: string[]) => { const r: Obj = { ...e }; for (const k of keys) delete r[k]; return r; };

type Edits = { over: Record<string, El>; added: El[]; removed: string[]; order: string[] };
const NO_EDITS: Edits = { over: {}, added: [], removed: [], order: [] };
type Board = { diagrams: Obj[]; edits: Edits };

function readBoard(p: LegacyProject): Board {
  if (!p.board) return { diagrams: [], edits: NO_EDITS };
  const d = p.board.document, at = "board.document";
  if (!isObj(d) || d.format !== 1 || !Array.isArray(d.diagrams) || !isObj(d.edits)) return stop("UNSUPPORTED", "INVALID_BOARD", at);
  const e = d.edits;
  if (!isObj(e.over) || !Array.isArray(e.added) || !Array.isArray(e.removed) || !Array.isArray(e.order)) return stop("UNSUPPORTED", "INVALID_BOARD", `${at}.edits`);
  for (const [id, el] of Object.entries(e.over)) if (!isObj(el) || el.id !== id) stop("UNSUPPORTED", "INVALID_EDIT", `${at}.edits.over`); // scene() would show it under another id
  if (e.added.some((el) => !isObj(el) || typeof el.id !== "string")) stop("UNSUPPORTED", "INVALID_EDIT", `${at}.edits.added`);
  const diagrams = d.diagrams.map((x, i) => (isObj(x) && typeof x.key === "string" ? x : stop("UNSUPPORTED", "INVALID_LESSON", `${at}.diagrams[${i}]`)));
  return { diagrams, edits: { over: e.over as Edits["over"], added: e.added as El[], removed: e.removed as string[], order: e.order as string[] } };
}

// the legacy board as users see it: a headless Session loaded from the Board row, exactly as the browser loads it
async function sceneOf(diagrams: Obj[], edits: Edits): Promise<Scene> {
  const text = JSON.stringify({ diagrams, edits }), store: Store = { getItem: (k) => (k.endsWith(".memory") ? null : text), setItem: () => undefined };
  const s = new Session({ endpoint: "http://migration.invalid/lesson", store, storeKey: "migration" });
  await s.load();
  return s.scene();
}
const scenes = async (b: Board) => {
  const [final, ai, all] = await Promise.all([sceneOf(b.diagrams, b.edits), sceneOf(b.diagrams, NO_EDITS), sceneOf(b.diagrams.map((d) => ({ ...d, held: false })), NO_EDITS)]);
  // Session.load starts empty on any error it meets: a lesson missing from the scene means it was not loaded
  b.diagrams.forEach((d, i) => { if (!all.pages.some((pg) => pg.key === d.key) || (d.held !== true && !final.pages.some((pg) => pg.key === d.key))) stop("UNSUPPORTED", "UNREADABLE_LESSON", `board.document.diagrams[${i}]`); });
  return { final, ai, all };
};
const sourceOf = (d: Obj): LessonSource => ({
  key: d.key as string, header: d.header, steps: Array.isArray(d.steps) ? d.steps : [], previous: Array.isArray(d.previous) ? d.previous : [],
  ...(d.theme !== undefined && { theme: d.theme as LessonSource["theme"] }), ...(d.shape !== undefined && { shape: d.shape as LessonSource["shape"] }), ...(typeof d.held === "boolean" && { held: d.held }),
});
const pageOf = (key: string, id: string) => { const tmp = id.slice(key.length); return tmp.slice(0, tmp.indexOf("-")); }; // `<key>p<p>-<n>` -> p<p>
const ownedBy = (els: CanvasElement[], key: string) => els.filter((e) => e.of?.[0] === key);

async function convert(p: LegacyProject, report: MigrationReport): Promise<MigrationResult> {
  const b = readBoard(p), { final, ai, all } = await scenes(b), aiById = new Map(ai.els.map((e) => [e.id, e]));
  // §3.2 lessons, each checked element by element against the legacy drawing; §3.7 groups mapped one to one per page
  const compiled = new Map<string, CanvasElement>(), groups = new Map<string, string>(), back = new Map<string, string>(), held: CanvasElement[] = [];
  let lessons: Lesson[] = [], shownParts = 0;
  const frames: Frame[] = [];
  b.diagrams.forEach((d, i) => {
    const at = `board.document.diagrams[${i}]`, src = sourceOf(d), key = src.key, shown = d.held !== true;
    const pages = (shown ? ai : all).pages.filter((pg) => pg.key === key);
    const c = migrateLesson(src, { x: pages[0].x, y: pages[0].y });
    if (!c.ok) { const { reason } = c as { reason: string }; return stop(reason === "INVALID_KEY" ? "UNSUPPORTED" : "LESSON_NOT_EXACT", reason, at); }
    if (shown) {
      if (json(pages.map((pg) => strip(pg, "key"))) !== json(c.frames.map((f) => strip(f, "id", "lesson")))) stop("LESSON_NOT_EXACT", "FRAMES", at);
      c.elements.forEach((ce, j) => {
        const ae = aiById.get(ce.id);
        if (!ae || json(strip(ce, "of", "made", "group")) !== json(strip(ae, "group"))) stop("LESSON_NOT_EXACT", "ELEMENT", `${at}.elements[${j}]`);
        const lg = ae?.group === undefined ? "" : `${key}|${pageOf(key, ce.id)}|${ae.group}`, ng = ce.group ?? "";
        if ((groups.get(lg) ?? ng) !== ng || (back.get(ng) ?? lg) !== lg) stop("LESSON_NOT_EXACT", "GROUPS", `${at}.elements[${j}]`);
        groups.set(lg, ng); back.set(ng, lg);
      });
      shownParts += c.elements.length;
    } else held.push(...c.elements);
    for (const ce of c.elements) compiled.set(ce.id, ce);
    lessons.push(c.lesson); frames.push(...c.frames);
    report.notCarried.push({ lesson: i, previous: src.previous?.length ?? 0, scripts: src.steps.filter((s) => isObj(s) && Array.isArray(s.add)).length, layout: ["row", ...(d.y !== undefined ? ["y"] : [])], dropped: c.dropped });
  });
  if (shownParts !== ai.els.length) stop("LESSON_NOT_EXACT", "UNMATCHED", "board.document");

  // §3.3 learner edits, in the final drawing order (§3.6): changed AI shapes keep the original's owner and fingerprint
  const { over, added, removed, order } = b.edits, mine = new Set(added.map((e) => e.id));
  const board = final.els.map((e): CanvasElement => {
    const ce = compiled.get(e.id);
    if (!ce || mine.has(e.id)) return e as CanvasElement;
    if (!Object.prototype.hasOwnProperty.call(over, e.id)) return ce;
    const key = ce.of?.[0] ?? "", g = e.group === undefined ? undefined : groups.get(`${key}|${pageOf(key, e.id)}|${e.group}`) ?? e.group;
    return { ...e, ...(g !== undefined && { group: g }), of: ce.of, made: ce.made } as CanvasElement;
  });
  const aiIds = new Set(ai.els.map((e) => e.id)), finalIds = new Set(final.els.map((e) => e.id));
  report.orphanEdits = { over: Object.keys(over).filter((id) => !aiIds.has(id)).length, removed: removed.filter((id) => !aiIds.has(id)).length, order: order.filter((id) => !finalIds.has(id)).length };
  const present = new Set([...board, ...held].map((e) => e.id)), keep = (ids: string[]) => ids.filter((id) => present.has(id));
  const pics = (key: string) => new Set([...board, ...held].flatMap((e) => (e.of?.[0] === key && e.of[2] ? [e.of[1]] : [])));
  lessons = lessons.map((l) => ({ ...l, intro: keep(l.intro), steps: l.steps.map((s) => ({ ...s, show: keep(s.show) })), pictures: l.pictures.filter((o) => pics(l.key).has(o)) }));

  // §3.4, §3.5 architecture on top, moved below the board when it would overlap
  let arch: CanvasElement[] = [];
  if (p.diagram) { const r = fromSnapshot(p.diagram.snapshot, MIGRATION_LOOK); arch = r.ok ? r.els.map(withPorts) : stop("UNSUPPORTED", "INVALID_SNAPSHOT", "diagram.snapshot"); }
  const offset = overlapOffset([...frames, ...board, ...held], arch);
  report.offset = offset;
  arch = arch.map((e) => move(e, offset[0], offset[1]));

  // §3.8 one id space; §3.9 the contract decides, nothing is dropped to pass it
  const elements = [...board, ...held, ...arch], archIds = new Set(arch.map((e) => e.id)), seen = new Map<string, string>(), boardEnd = board.length + held.length;
  const kind = (e: CanvasElement, i: number) => (e.of ? "lesson" : i >= boardEnd ? "architecture" : "learner");
  const entries: [string, string, string][] = [
    ...lessons.map((l, i): [string, string, string] => [l.key, "lessonKey", `lessons[${i}].key`]),
    ...frames.map((f, i): [string, string, string] => [f.id, "frame", `frames[${i}].id`]),
    ...elements.map((e, i): [string, string, string] => [e.id, kind(e, i), `elements[${i}].id`]),
  ];
  for (const [id, k, at] of entries) { const was = seen.get(id); if (was) stop("ID_COLLISION", "DUPLICATE_ID", at, [was, k]); seen.set(id, k); }
  const document = contract({ format: 1, elements, frames, lessons }, "");
  const versions = p.versions.map((v, i): MigratedVersion => {
    const r = fromSnapshot(v.snapshot, MIGRATION_LOOK);
    if (!r.ok) return stop("UNSUPPORTED", "INVALID_SNAPSHOT", `versions[${i}].snapshot`);
    const doc = contract({ format: 1, elements: r.els.map(withPorts).map((e) => move(e, offset[0], offset[1])), frames: [], lessons: [] }, `versions[${i}].`);
    return { legacyVersionId: v.id, versionNumber: v.versionNumber, document: doc, text: serializeCanvasDocument(doc) };
  });
  report.counts = {
    lessons: document.lessons.length, frames: document.frames.length, lessonElements: document.elements.filter((e) => e.of).length,
    learnerElements: document.elements.filter((e) => !e.of && !archIds.has(e.id)).length, nodes: arch.filter((e) => e.type === "node").length,
    connections: arch.filter((e) => e.type === "arrow").length, versions: versions.length,
  };
  return { document, text: serializeCanvasDocument(document), versions };
}
function contract(value: unknown, path: string): CanvasDocument {
  const parsed = parseCanvasDocument(value);
  if (!parsed.ok) { const { reason, at } = parsed as { reason: string; at: string }; return stop("UNSUPPORTED", reason, `${path}${at}`); }
  try { serializeCanvasDocument(parsed.document); } catch (e) { if (e instanceof CanvasDocumentError) stop("UNSUPPORTED", e.reason, `${path}${e.at}`); throw e; }
  return parsed.document;
}

const blank = (): MigrationReport => ({
  status: "MIGRATED", offset: [0, 0], notCarried: [], orphanEdits: { over: 0, removed: 0, order: 0 },
  counts: { lessons: 0, frames: 0, lessonElements: 0, learnerElements: 0, nodes: 0, connections: 0, versions: 0 },
});
const stopped = (report: MigrationReport, e: unknown): Migration => {
  if (!(e instanceof Stop)) throw e;
  return { report: { ...report, status: e.status, reason: e.reason, at: e.at, ...(e.collision && { collision: e.collision }) } };
};

/** §3 conversion, then §6 V1-V4 on the result and V5 (a second conversion gives the same text), before anyone writes it. */
export async function migrateProject(p: LegacyProject): Promise<Migration> {
  if (!p.diagram && !p.board) return { report: { ...blank(), status: "EMPTY" } };
  const report = blank();
  try {
    const result = await convert(p, report);
    const again = await convert(p, blank());
    if (again.text !== result.text || again.versions.some((v, i) => v.text !== result.versions[i].text)) stop("NOT_DETERMINISTIC", "V5", "document");
    const v = await verifyMigration(p, result, report);
    if (!v.ok) { const { reason, at } = v as { reason: string; at: string }; stop("UNSUPPORTED", reason, at); }
    return { report, result };
  } catch (e) { return stopped(report, e); }
}

// ---- §6 verification, re-derived from the legacy rows (not from the converter's intermediate state) ----
export type Verified = { ok: true } | { ok: false; reason: string; at: string };
function archMatches(els: CanvasElement[], snapshot: unknown, [dx, dy]: [number, number], at: string): Verified {
  const g = snapshot as { nodes: { id: string; componentId: string; position: { x: number; y: number } }[]; edges: { id: string; source: string; target: string }[] };
  const byId = new Map(els.map((e) => [e.id, e]));
  for (const [i, n] of g.nodes.entries()) { const e = byId.get(n.id); if (e?.type !== "node" || e.of || e.component !== n.componentId || e.x !== n.position.x + dx || e.y !== n.position.y + dy) return { ok: false, reason: "V1_NODE", at: `${at}.nodes[${i}]` }; }
  for (const [i, c] of g.edges.entries()) { const e = byId.get(c.id); if (e?.type !== "arrow" || e.of || e.start !== c.source || e.end !== c.target || e.startPort !== "out" || e.endPort !== "in") return { ok: false, reason: "V1_CONNECTION", at: `${at}.edges[${i}]` }; }
  return { ok: true };
}

export async function verifyMigration(p: LegacyProject, r: MigrationResult, report: MigrationReport): Promise<Verified> {
  const fail = (reason: string, at: string): Verified => ({ ok: false, reason, at }), doc = r.document;
  const b = readBoard(p), { final } = await scenes(b), byId = new Map(doc.elements.map((e) => [e.id, e]));
  // V1 completeness: every element of the legacy final scene once, same id, same fields (of/made/group aside)
  if (byId.size !== doc.elements.length) return fail("V1_DUPLICATE", "elements");
  const parts = new Map<string, string>(), back = new Map<string, string>();
  for (const [i, le] of final.els.entries()) {
    const de = byId.get(le.id), at = `board.scene[${i}]`;
    if (!de) return fail("V1_MISSING", at);
    if (json(strip(de, "of", "made", "group")) !== json(strip(le, "group"))) return fail("V1_FIELDS", at);
    if (!de.of) { if (de.group !== le.group) return fail("V1_GROUP", at); continue; }
    const lg = le.group === undefined ? "" : `${de.of[0]}|${pageOf(de.of[0], le.id)}|${le.group}`, ng = de.group ?? "";
    if ((parts.get(lg) ?? ng) !== ng || (back.get(ng) ?? lg) !== lg) return fail("V1_GROUP", at);
    parts.set(lg, ng); back.set(ng, lg);
  }
  const heldKeys = new Set(b.diagrams.filter((d) => d.held === true).map((d) => d.key as string));
  const heldCount = doc.elements.filter((e) => heldKeys.has(e.of?.[0] ?? "")).length;
  const snap = p.diagram ? (p.diagram.snapshot as { nodes: unknown[]; edges: unknown[] }) : { nodes: [], edges: [] };
  if (doc.elements.length !== final.els.length + heldCount + snap.nodes.length + snap.edges.length) return fail("V1_COUNT", "elements");
  if (json(doc.lessons.map((l) => l.key)) !== json(b.diagrams.map((d) => d.key))) return fail("V1_LESSONS", "lessons");
  if (p.diagram) { const a = archMatches(doc.elements, p.diagram.snapshot, report.offset, "diagram.snapshot"); if (!a.ok) return a; }
  // V2 references (the contract), reveal order = the legacy builder's narration, every lesson in the report
  const parsed = parseCanvasDocument(doc);
  if (!parsed.ok) return fail(`V2_${(parsed as { reason: string }).reason}`, (parsed as { at: string }).at);
  const words = (s: string) => s.replace(/\s+/g, " ").trim();
  for (const [i, d] of b.diagrams.entries()) {
    const said = build({ ...sourceOf(d), row: 0, previous: sourceOf(d).previous ?? [] }).lesson.shots.flatMap((s) => s.lines).map((l) => l.text).join(" ");
    if (words(said) !== words(doc.lessons[i].steps.map((s) => s.say).join(" "))) return fail("V2_REVEAL_ORDER", `lessons[${i}]`);
  }
  if (report.notCarried.length !== b.diagrams.length) return fail("V2_REPORT", "notCarried");
  // V3 contract round trip, headless load, Play
  if (json(parseCanvasDocument(JSON.parse(r.text))) !== json(parsed) || serializeCanvasDocument(doc) !== r.text) return fail("V3_ROUND_TRIP", "document");
  const store: Store = { getItem: (k) => (k.endsWith(".canvas") ? r.text : null), setItem: () => undefined };
  const s = new CanvasSession({ endpoint: "http://migration.invalid/lesson", store, storeKey: "migration" });
  await s.load();
  if (s.loadError.canvas || s.scene().els.length !== doc.elements.length - heldCount) return fail("V3_LOAD", "document");
  for (const [i, l] of doc.lessons.entries()) if (!l.held && !filmOf(doc, l.key)) return fail("V3_PLAY", `lessons[${i}]`);
  // V4 history: each version's architecture, and its architecture-only restore keeps every lesson element
  if (r.versions.length !== p.versions.length) return fail("V4_COUNT", "versions");
  for (const [i, v] of r.versions.entries()) {
    const at = `versions[${i}]`, legacy = p.versions[i];
    if (v.legacyVersionId !== legacy.id || v.versionNumber !== legacy.versionNumber) return fail("V4_METADATA", at);
    const a = archMatches(v.document.elements, legacy.snapshot, report.offset, `${at}.snapshot`);
    if (!a.ok) return a;
    if (v.document.elements.length !== (legacy.snapshot as { nodes: unknown[] }).nodes.length + (legacy.snapshot as { edges: unknown[] }).edges.length) return fail("V4_COUNT", at);
    const restored = restoreArchitecture(doc, v.document);
    if (!restored.ok) return fail(`V4_${(restored as { reason: string }).reason}`, at);
    const kept = new Set(restored.document.elements.map((e) => e.id));
    if (doc.lessons.some((l) => ownedBy(doc.elements, l.key).some((e) => !kept.has(e.id)))) return fail("V4_LESSON_LOST", at);
  }
  return { ok: true };
}
