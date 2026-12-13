// V2.03C-U3 (U3-Q4): restoring an architecture-only version (`LEGACY_ARCHITECTURE`) into a canvas document. Pure; the
// browser preview and the Diagram Service run the same function, so they cannot disagree.
//
// Scope ("architecture"): component instances (`node` elements without `of`) and the connections between two of them
// (`arrow` or `line` without `of`, both ends bound to nodes of the same document). Everything else is kept as it is,
// in its order: lessons, their elements, AI pictures, frames, the learner's drawings and notes.
//
// The current architecture is replaced by the version's (appended on top, in the version's order). An element outside
// the scope bound to a node that is gone (a mixed connection, e.g. an arrow from a lesson shape to a component) is
// removed with it and listed, unless it belongs to a lesson (`of`) or a lesson reveals it: then the restore is refused,
// never half-applied. The result must pass the U1 contract (limits, connection rules), else the restore is refused.
// C2a.3: the document may be format 1 or 2; the result keeps its format and is checked by that format's reader.
import { parseCanvasDocument, parseCanvasDocument2, type AnyCanvasDocument, type CanvasElement, type CanvasReason } from "./document";

export type RestoreRefusal = "INVALID_VERSION" | "ID_COLLISION" | "PROTECTED_REFERENCE" | CanvasReason;
export type Restored<D extends AnyCanvasDocument = AnyCanvasDocument> =
  | { ok: true; document: D; removed: string[]; added: string[] }
  | { ok: false; reason: RestoreRefusal; at: string };

const isNode = (e: CanvasElement) => e.type === "node" && !e.of;
const isLink = (e: CanvasElement) => (e.type === "arrow" || e.type === "line") && !e.of;

// the architecture of a document: its component instances and the connections between two of them
export function architectureOf(doc: AnyCanvasDocument): Set<string> {
  const nodes = new Set(doc.elements.filter(isNode).map((e) => e.id));
  const out = new Set(nodes);
  for (const e of doc.elements) if (isLink(e) && e.start && e.end && nodes.has(e.start) && nodes.has(e.end)) out.add(e.id);
  return out;
}

export function restoreArchitecture<D extends AnyCanvasDocument>(doc: D, version: AnyCanvasDocument): Restored<D> {
  const keep = architectureOf(version);
  const bad = version.elements.findIndex((e) => !keep.has(e.id));
  if (bad >= 0 || version.frames.length || version.lessons.length) return { ok: false, reason: "INVALID_VERSION", at: bad >= 0 ? `version.elements[${bad}]` : "version" };
  const old = architectureOf(doc), incoming = new Set(version.elements.map((e) => e.id));
  const rest = doc.elements.filter((e) => !old.has(e.id));
  const collision = rest.findIndex((e) => incoming.has(e.id));
  if (collision >= 0) return { ok: false, reason: "ID_COLLISION", at: `elements[${doc.elements.indexOf(rest[collision])}]` };
  // what disappears: old architecture not in the version, then whatever is bound to a node that is gone
  const gone = new Set([...old].filter((id) => !incoming.has(id)));
  const nodesAfter = new Set(version.elements.filter(isNode).map((e) => e.id));
  const revealed = new Set(doc.lessons.flatMap((l) => [...l.intro, ...l.steps.flatMap((s) => s.show)]));
  const kept: CanvasElement[] = [];
  for (const e of rest) {
    const lost = [e.start, e.end].some((id) => id !== undefined && old.has(id) && !nodesAfter.has(id));
    if (!lost) { kept.push(e); continue; }
    if (e.of || revealed.has(e.id)) return { ok: false, reason: "PROTECTED_REFERENCE", at: `elements[${doc.elements.indexOf(e)}]` };
    gone.add(e.id);
  }
  const next = { ...doc, elements: [...kept, ...version.elements] };
  const parsed = doc.format === 2 ? parseCanvasDocument2(next) : parseCanvasDocument(next);
  if (!parsed.ok) { const { reason, at } = parsed as { reason: CanvasReason; at: string }; return { ok: false, reason, at }; }
  const before = new Set(doc.elements.map((e) => e.id));
  return { ok: true, document: parsed.document as D, removed: doc.elements.filter((e) => gone.has(e.id)).map((e) => e.id), added: version.elements.filter((e) => !before.has(e.id)).map((e) => e.id) };
}
