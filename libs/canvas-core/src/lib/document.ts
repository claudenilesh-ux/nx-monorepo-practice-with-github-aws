// V2.03C-U1: the canonical canvas document. One project holds one document: every element on the canvas (the AI's
// lessons, the learner's own shapes, architecture nodes and their connections), the lesson frames, and each lesson's
// semantic items and reveal order. This module is its contract: types, validation, canonical serialization, the
// format ladder and the element fingerprint. Platform-free (no DOM, React, Node or package API): the browser and the
// Diagram Service run the same functions. Spec: docs/context/feature-specs/v2.03c-unified-canvas/u1-*.spec.md.
import { pathRuns, type El, type Font } from "./elements";
import { cleanItems, ownerOf, PAGE_SHAPES, type Item, type PageShape } from "./board";
import { cleanAnim } from "./anim";
import { PINS, VERBS } from "./compose";
import { COMPONENTS, graphErrors } from "./catalog";
import { CHARACTER_COLOURS, CHARACTER_LIMITS, CHARACTER_PARTS, type Character, type CharacterSlot } from "./character";
import type { Theme } from "./design";

export const CANVAS_FORMAT = 1;
// sizes are UTF-8 bytes; counts are per document unless named otherwise
export const CANVAS_LIMITS = {
  bytes: 4 * 1024 * 1024, elements: 10_000, frames: 600, lessons: 40, items: 40, steps: 24, stepItems: 8, show: 1000,
  points: 2000, nodes: 500, connections: 2000, rows: 100, cols: 20, depth: 32, keys: 64, array: 1000, number: 1e7,
  counter: 1e9, id: 64, key: 40, group: 128, color: 64, say: 4000, text: 12_000, string: 4000, d: 4000,
} as const;

// C2a.1: format 2 (c2a-story-contract.proposal.md revision 3) exists beside format 1. Format 1 stays what every
// consumer reads and writes (CANVAS_FORMAT, parseCanvasDocument, upgradeCanvasDocument, serializeCanvasDocument are
// unchanged and frozen); format 2 is reached only through the *2 functions below until C2a.3/C2a.4 switch persistence.
export const CANVAS_FORMAT_2 = 2;
// the keys `made` fingerprints, in its order
export const MADE_KEYS = ["type", "x", "y", "w", "h", "points", "text", "size", "font", "bold", "center", "cells", "d", "tx", "ty", "s", "stroke", "fill", "width", "dash", "rough", "round", "opacity", "start", "end", "flow", "anim", "move", "enter", "component", "label", "startPort", "endPort"] as const;
export type MadeKey = (typeof MADE_KEYS)[number];
// style keys a recompile or restyle keeps when the user edited them (format 2)
export const STYLE_KEYS = ["stroke", "fill", "width", "dash", "rough", "round", "opacity", "size", "font", "bold"] as const;
export const SURFACE_KEYS = ["paper", "glow", "wash"] as const;
export type SurfaceKey = (typeof SURFACE_KEYS)[number];

// `of`: [lesson key, owner] marks an element the AI compiled; a third member "pic" marks a part of the card's own
// picture (not its outline, tab or icon). Owner: an item id, `link:<from>><to>`, `footer`, and for page furniture
// `page<n>` (format 1) or `scene:<frameId>` (format 2). `edited` (format 2): the keys the user changed since the compiler
// made it; `made` stays the fingerprint of the compiler's output
export type CanvasElement = El & { label?: string; startPort?: "in" | "out"; endPort?: "in" | "out"; of?: [string, string] | [string, string, "pic"]; made?: string; edited?: MadeKey[] };
// format 2 adds: durationMs (requested scene length, a floor), theme (per-key scene override of Lesson.theme, a compile
// input the renderer never reads) and edited (surface keys the user set). The renderer reads only paper/glow/wash
export type Frame = { id: string; lesson: string; x: number; y: number; w: number; h: number; title: string; paper?: string; glow?: string; wash?: string; durationMs?: number; theme?: Theme; edited?: SurfaceKey[] };
export type LessonStep = { say: string; items: string[]; show: string[] };
export type Lesson = {
  key: string; header: unknown; theme?: Theme; shape?: PageShape; held?: boolean;
  items: Item[];      // semantic meaning as the item grammar cleans it, without picture paths
  pictures: string[]; // card ids whose picture lives in path elements marked "pic"
  intro: string[];    // element ids shown with the frames before the first step
  steps: LessonStep[];
  next: number;       // this lesson's identity counter: ids `<key>:<n>` below it were issued once and never again
};
// `characters` (both formats): the project's interactive characters. Absent when there are none, so a document without
// characters reads and serializes exactly as before; a reader from before characters refuses one that has them
export type CanvasDocument = { format: 1; elements: CanvasElement[]; frames: Frame[]; lessons: Lesson[]; characters?: Character[] };
export type CanvasDocument2 = { format: 2; elements: CanvasElement[]; frames: Frame[]; lessons: Lesson[]; characters?: Character[] };
export type AnyCanvasDocument = CanvasDocument | CanvasDocument2;
export type CanvasReason =
  | "INVALID_DOCUMENT" | "FORMAT_TOO_NEW" | "UNKNOWN_FIELD" | "UNSUPPORTED_KIND" | "INVALID_NUMBER" | "INVALID_TEXT"
  | "INVALID_PATH" | "LIMIT_EXCEEDED" | "DUPLICATE_ID" | "DANGLING_REFERENCE" | "INVALID_SEMANTICS" | "INVALID_CONNECTION";
export type Parsed = { ok: true; document: CanvasDocument } | { ok: false; reason: CanvasReason; at: string };
export type Parsed2 = { ok: true; document: CanvasDocument2 } | { ok: false; reason: CanvasReason; at: string };
// upgrade 1 -> 2: a valid format-1 document whose ownership cannot be told apart is refused as such (never as invalid);
// the format-1 document stays as it is, readable and playable by the format-1 path (contract rev 3, U5)
export type Upgraded2 = Parsed2 | { ok: false; reason: "UPGRADE_AMBIGUOUS"; at: string };
type Format = 1 | 2;

export class CanvasDocumentError extends Error {
  constructor(readonly reason: CanvasReason, readonly at: string) { super(`${reason} at ${at}`); }
}
type Obj = Record<string, unknown>;
const fail = (reason: CanvasReason, at: string): never => { throw new CanvasDocumentError(reason, at); };
const must = (ok: boolean, reason: CanvasReason, at: string) => { if (!ok) fail(reason, at); };
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o: Obj, k: string) => Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined; // undefined: absent (never in JSON)

// UTF-8 bytes of a well-formed string, counted without a platform API
export function utf8Bytes(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 0x80) n += 1; else if (c < 0x800) n += 2; else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; } else n += 3; }
  return n;
}
// eslint-disable-next-line no-control-regex -- tab and newline are text; every other C0/C1 control is refused
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
const PLAIN = /^[\x20-\x7e]*$/;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
function text(v: unknown, max: number, at: string): string {
  must(typeof v === "string", "INVALID_DOCUMENT", at);
  const s = v as string;
  if (PLAIN.test(s)) { must(s.length <= max, "LIMIT_EXCEEDED", at); return s; } // printable ASCII: one byte a character
  must(!LONE_SURROGATE.test(s) && !CONTROL.test(s), "INVALID_TEXT", at);
  must(utf8Bytes(s) <= max, "LIMIT_EXCEEDED", at);
  return s;
}
const ID = (v: unknown, at: string) => { const s = text(v, CANVAS_LIMITS.id, at); must(s.length > 0, "INVALID_DOCUMENT", at); return s; };
function num(v: unknown, at: string, lo: number = -CANVAS_LIMITS.number, hi: number = CANVAS_LIMITS.number): number {
  must(typeof v === "number", "INVALID_DOCUMENT", at);
  must(Number.isFinite(v) && (v as number) >= lo && (v as number) <= hi, "INVALID_NUMBER", at);
  return v as number;
}
const bool = (v: unknown, at: string) => { must(typeof v === "boolean", "INVALID_DOCUMENT", at); return v as boolean; };
function oneOf<T>(v: unknown, set: readonly T[], at: string): T { must(set.includes(v as T), "UNSUPPORTED_KIND", at); return v as T; }
function list(v: unknown, max: number, at: string, min = 0): unknown[] {
  must(Array.isArray(v), "INVALID_DOCUMENT", at);
  const a = v as unknown[];
  must(a.length <= max, "LIMIT_EXCEEDED", at); must(a.length >= min, "INVALID_DOCUMENT", at);
  return a;
}
function exact(o: unknown, required: readonly string[], optional: readonly string[] | Set<string>, at: string): Obj {
  must(isObj(o), "INVALID_DOCUMENT", at);
  const x = o as Obj, known = optional instanceof Set ? (k: string) => optional.has(k) : (k: string) => required.includes(k) || optional.includes(k);
  for (const k of Object.keys(x)) if (x[k] !== undefined) must(known(k), "UNKNOWN_FIELD", `${at}.${k}`);
  for (const k of required) must(own(x, k), "INVALID_DOCUMENT", `${at}.${k}`);
  return x;
}
// sorted keys at every level, so equal content gives equal text
export function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (isObj(v)) { const out: Obj = {}; for (const k of Object.keys(v).sort()) if (v[k] !== undefined) Object.defineProperty(out, k, { value: canonical(v[k]), enumerable: true, writable: true, configurable: true }); return out; }
  return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
// any JSON value (the AI's lesson header), bounded; copied with sorted keys
function json(v: unknown, at: string, depth = 0): unknown {
  must(depth <= CANVAS_LIMITS.depth, "LIMIT_EXCEEDED", at);
  if (typeof v === "string") return text(v, CANVAS_LIMITS.string, at);
  if (typeof v === "number") return num(v, at);
  if (v === null || typeof v === "boolean") return v;
  if (Array.isArray(v)) return list(v, CANVAS_LIMITS.array, at).map((x, i) => json(x, `${at}[${i}]`, depth + 1));
  must(isObj(v), "INVALID_DOCUMENT", at);
  const keys = Object.keys(v as Obj).filter((k) => (v as Obj)[k] !== undefined).sort();
  must(keys.length <= CANVAS_LIMITS.keys, "LIMIT_EXCEEDED", at);
  const out: Obj = {};
  for (const k of keys) { text(k, CANVAS_LIMITS.id, `${at}.${k}`); Object.defineProperty(out, k, { value: json((v as Obj)[k], `${at}.${k}`, depth + 1), enumerable: true, writable: true, configurable: true }); }
  return out;
}

// ---- elements ----
const KINDS = ["rect", "diamond", "ellipse", "arrow", "line", "draw", "text", "table", "note", "path", "anim", "node"] as const;
const FONT_NAMES: Font[] = ["hand", "sans", "code", "codebold", "serif", "rounded", "marker", "display", "italic"];
const ENTERS = ["rise", "pop", "blur", "count", "type"] as const;
const COMMON = ["id", "type", "x", "y", "w", "h", "seed", "stroke", "fill", "width", "dash", "rough", "round", "opacity"];
const COMMON_OPT = ["group", "enter", "of", "made", "size", "font", "bold"];
const WORDS = ["text", "center"];
const KIND_SPEC: Record<string, [string[], string[]]> = { // required, permitted beyond the common fields
  rect: [[], WORDS], ellipse: [[], WORDS], diamond: [[], WORDS], note: [[], WORDS], text: [["text"], ["center"]], table: [["cells"], WORDS],
  arrow: [["points"], ["start", "end", "flow", "startPort", "endPort"]], line: [["points"], ["start", "end"]], draw: [["points"], []],
  path: [["d", "tx", "ty", "s"], ["move"]], anim: [["anim"], []], node: [["component"], ["label"]],
};
// per kind: required keys and every key it may have (a Set, built once)
const kinds = (extra: string[]) => Object.fromEntries(Object.entries(KIND_SPEC).map(([k, [req, opt]]) => [k, [[...COMMON, ...req], new Set([...COMMON, ...req, ...COMMON_OPT, ...opt, ...extra])] as const]));
const KIND: Record<Format, ReturnType<typeof kinds>> = { 1: kinds([]), 2: kinds(["edited"]) };
// fixed key order of a stored element
const ORDER = [...COMMON, "points", "text", "size", "font", "bold", "center", "cells", "d", "tx", "ty", "s", "group", "start", "end", "flow", "anim", "move", "enter", "component", "label", "startPort", "endPort", "of", "made", "edited"];
// a key list (format 2 `edited`): non-empty, strictly ascending (sorted, unique), every key from `set`
function keyList(v: unknown, set: readonly string[], at: string): string[] {
  must(Array.isArray(v) && v.length >= 1 && v.length <= set.length, "INVALID_SEMANTICS", at);
  const a = v as unknown[];
  must(a.every((k, i) => typeof k === "string" && set.includes(k) && (!i || (a[i - 1] as string) < k)), "INVALID_SEMANTICS", at);
  return a as string[];
}
const COMPONENT_IDS = COMPONENTS.map((c) => c.id);
const PATH = /^\s*[Mm][MmLlHhVvQqCcSsTtAaZz0-9eE.,\s+-]*$/;

// the builder's path alphabet, finite numbers, bounded length and points
export function pathOk(d: unknown): boolean {
  if (typeof d !== "string" || !d || utf8Bytes(d) > CANVAS_LIMITS.d || !PATH.test(d)) return false;
  const pts = pathRuns(d).flat();
  return pts.length > 0 && pts.length <= CANVAS_LIMITS.points && pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
}
function points(v: unknown, min: number, at: string): [number, number][] {
  return list(v, CANVAS_LIMITS.points, at, min).map((p, i) => {
    const q = list(p, 2, `${at}[${i}]`, 2);
    return [num(q[0], `${at}[${i}][0]`), num(q[1], `${at}[${i}][1]`)];
  });
}
function move(v: unknown, at: string) {
  const o = exact(v, ["v", "at", "box"], ["o", "dx", "dy", "pin"], at), box = list(o.box, 4, `${at}.box`, 4).map((n, i) => num(n, `${at}.box[${i}]`));
  return {
    v: oneOf(o.v, VERBS, `${at}.v`), at: num(o.at, `${at}.at`, 0, 1), box,
    ...(own(o, "o") && { o: list(o.o, 2, `${at}.o`, 2).map((n, i) => num(n, `${at}.o[${i}]`)) }),
    ...(own(o, "dx") && { dx: num(o.dx, `${at}.dx`) }), ...(own(o, "dy") && { dy: num(o.dy, `${at}.dy`) }),
    ...(own(o, "pin") && { pin: oneOf(o.pin, PINS, `${at}.pin`) }),
  };
}
// one reader per field, made once (not per element): value, its path, the element's kind
type Reader = (x: unknown, at: string, type: string) => unknown;
const READ: Record<string, Reader> = {
  id: ID, type: (x) => x, x: (x, at) => num(x, at), y: (x, at) => num(x, at), w: (x, at) => num(x, at), h: (x, at) => num(x, at), seed: (x, at) => num(x, at),
  stroke: (x, at) => text(x, CANVAS_LIMITS.color, at), fill: (x, at) => text(x, CANVAS_LIMITS.color, at), width: (x, at) => num(x, at, 0),
  dash: (x, at) => oneOf(x, ["solid", "dashed", "dotted"], at), rough: (x, at) => oneOf(x, [0, 1, 2], at), round: bool, opacity: (x, at) => num(x, at, 0, 100),
  points: (x, at, type) => points(x, type === "draw" ? 1 : 2, at),
  text: (x, at) => text(x, CANVAS_LIMITS.text, at), size: (x, at) => num(x, at, 0), font: (x, at) => oneOf(x, FONT_NAMES, at),
  bold: (x, at) => (typeof x === "number" ? num(x, at, 100, 900) : bool(x, at)), center: bool,
  cells: (x, at) => list(x, CANVAS_LIMITS.rows, at, 1).map((r, i) => list(r, CANVAS_LIMITS.cols, `${at}[${i}]`, 1).map((c, j) => text(c, CANVAS_LIMITS.string, `${at}[${i}][${j}]`))),
  d: (x, at) => { must(pathOk(x), "INVALID_PATH", at); return x; }, tx: (x, at) => num(x, at), ty: (x, at) => num(x, at), s: (x, at) => num(x, at, 0),
  group: (x, at) => text(x, CANVAS_LIMITS.group, at), start: ID, end: ID, flow: bool,
  anim: (x, at) => { const a = cleanAnim(x); must(!!a && isObj(x) && same(a, x), isObj(x) && !cleanAnim({ kind: (x as Obj).kind }) ? "UNSUPPORTED_KIND" : "INVALID_SEMANTICS", at); return a; },
  move: (x, at) => move(x, at), enter: (x, at) => oneOf(x, ENTERS, at),
  component: (x, at) => oneOf(x, COMPONENT_IDS, at), label: (x, at) => text(x, CANVAS_LIMITS.string, at),
  startPort: (x, at) => oneOf(x, ["in", "out"], at), endPort: (x, at) => oneOf(x, ["in", "out"], at),
  of: (x, at) => { const a = list(x, 3, at, 2); if (a.length === 3) oneOf(a[2], ["pic"], `${at}[2]`); return [ID(a[0], `${at}[0]`), text(a[1], CANVAS_LIMITS.id, `${at}[1]`), ...a.slice(2)]; },
  made: (x, at) => { must(typeof x === "string" && /^[0-9a-f]{8}$/.test(x), "INVALID_DOCUMENT", at); return x; },
  edited: (x, at) => keyList(x, MADE_KEYS, at),
};
function element(v: unknown, at: string, f: Format): CanvasElement {
  must(isObj(v), "INVALID_DOCUMENT", at);
  const type = oneOf((v as Obj).type, KINDS, `${at}.type`), [req, all] = KIND[f][type];
  const o = exact(v, req, all, at), e: Obj = {};
  for (const k of ORDER) if (own(o, k)) e[k] = READ[k](o[k], `${at}.${k}`, type);
  if (e.edited) must(!!e.of && (e.edited as string[]).every((k) => e[k] !== undefined), "INVALID_SEMANTICS", `${at}.edited`); // only on what the compiler made, and only keys it has
  return e as CanvasElement;
}

// ---- frames and lessons ----
export const LESSON_KEY = /^[A-Za-z0-9_-]{1,40}$/; // no ":" (it separates a key from its counter in ids)
export const DURATION_MS = { min: 1000, max: 120_000 } as const; // a scene's requested duration (format 2)
function frame(v: unknown, at: string, fmt: Format): Frame {
  const o = exact(v, ["id", "lesson", "x", "y", "w", "h", "title"], fmt === 2 ? ["paper", "glow", "wash", "durationMs", "theme", "edited"] : ["paper", "glow", "wash"], at), f = (k: string) => `${at}.${k}`;
  const out: Frame = {
    id: ID(o.id, f("id")), lesson: ID(o.lesson, f("lesson")), x: num(o.x, f("x")), y: num(o.y, f("y")), w: num(o.w, f("w"), 1), h: num(o.h, f("h"), 1), title: text(o.title, CANVAS_LIMITS.string, f("title")),
    ...(own(o, "paper") && { paper: text(o.paper, CANVAS_LIMITS.color, f("paper")) }), ...(own(o, "glow") && { glow: text(o.glow, CANVAS_LIMITS.color, f("glow")) }), ...(own(o, "wash") && { wash: text(o.wash, CANVAS_LIMITS.color, f("wash")) }),
  };
  if (own(o, "durationMs")) { const d = num(o.durationMs, f("durationMs"), DURATION_MS.min, DURATION_MS.max); must(Number.isInteger(d), "INVALID_NUMBER", f("durationMs")); out.durationMs = d; }
  if (own(o, "theme")) { const t = theme(o.theme, f("theme")); must(Object.keys(t).length > 0, "INVALID_DOCUMENT", f("theme")); out.theme = t; } // absent = inherit; {} is not a second way to say it
  if (own(o, "edited")) { const k = keyList(o.edited, SURFACE_KEYS, f("edited")); must(k.every((x) => out[x as SurfaceKey] !== undefined), "INVALID_SEMANTICS", f("edited")); out.edited = k as SurfaceKey[]; }
  return out;
}
const HEX6 = /^#[0-9a-f]{6}$/i;
function theme(v: unknown, at: string): Theme {
  const o = exact(v, [], ["look", "accent", "ink", "paper"], at), hex = (k: string) => { const s = text(o[k], CANVAS_LIMITS.color, `${at}.${k}`); must(HEX6.test(s), "INVALID_DOCUMENT", `${at}.${k}`); return s; };
  return { ...(own(o, "look") && { look: oneOf(o.look, ["sketch", "build"] as const, `${at}.look`) }), ...(own(o, "accent") && { accent: hex("accent") }), ...(own(o, "ink") && { ink: hex("ink") }), ...(own(o, "paper") && { paper: hex("paper") }) };
}
const ids = (v: unknown, max: number, at: string) => list(v, max, at).map((x, i) => ID(x, `${at}[${i}]`));
function lesson(v: unknown, at: string): Lesson {
  const o = exact(v, ["key", "header", "items", "pictures", "intro", "steps", "next"], ["theme", "shape", "held"], at), f = (k: string) => `${at}.${k}`;
  const key = text(o.key, CANVAS_LIMITS.key, f("key"));
  must(LESSON_KEY.test(key), "INVALID_DOCUMENT", f("key"));
  const items = list(o.items, CANVAS_LIMITS.items, f("items"));
  items.forEach((it, i) => { json(it, `${f("items")}[${i}]`); must(!(isObj(it) && own(it, "pic")), "INVALID_SEMANTICS", `${f("items")}[${i}].pic`); });
  const clean = cleanItems(items);
  must(same(clean, items), "INVALID_SEMANTICS", f("items"));
  const next = num(o.next, f("next"), 0, CANVAS_LIMITS.counter);
  must(Number.isSafeInteger(next), "INVALID_NUMBER", f("next"));
  return {
    key, header: json(o.header, f("header")),
    ...(own(o, "theme") && { theme: theme(o.theme, f("theme")) }), ...(own(o, "shape") && { shape: oneOf(o.shape, PAGE_SHAPES, f("shape")) }), ...(own(o, "held") && { held: bool(o.held, f("held")) }),
    items: clean, pictures: ids(o.pictures, CANVAS_LIMITS.items, f("pictures")), intro: ids(o.intro, CANVAS_LIMITS.show, f("intro")),
    steps: list(o.steps, CANVAS_LIMITS.steps, f("steps")).map((s, i) => {
      const x = exact(s, ["say", "items", "show"], [], `${f("steps")}[${i}]`);
      return { say: text(x.say, CANVAS_LIMITS.say, `${f("steps")}[${i}].say`), items: list(x.items, CANVAS_LIMITS.stepItems, `${f("steps")}[${i}].items`).map((y, j) => text(y, CANVAS_LIMITS.id, `${f("steps")}[${i}].items[${j}]`)), show: ids(x.show, CANVAS_LIMITS.show, `${f("steps")}[${i}].show`) };
    }),
    next,
  };
}

// the owners an element of this lesson may name: its items, links, the footer and one `page<n>` per frame
export function ownersOf(l: Lesson, pages: number): Set<string> {
  const out = new Set<string>(l.items.map(ownerOf));
  out.add("footer");
  for (let p = 0; p < pages; p++) out.add(`page${p}`);
  return out;
}
// format 2: the same, with each scene's furniture owned by `scene:<frameId>` (frames of this lesson only)
export function sceneOwnersOf(l: Lesson, frameIds: readonly string[]): Set<string> {
  const out = new Set<string>(l.items.map(ownerOf).filter((o) => !/^page\d+$/.test(o) || Number(o.slice(4)) >= frameIds.length)); // V2: `page<n>` only as a legacy item owner, n >= the lesson's frame count (U5)
  out.add("footer");
  for (const id of frameIds) out.add(`scene:${id}`);
  return out;
}
export const SCENE_OWNER = "scene:";
const COUNTER_ID = /^([A-Za-z0-9_-]{1,40}):(\d+)$/;

// cross-document rules: identities, references, semantics, counters and connections
function relate(doc: AnyCanvasDocument) {
  const two = doc.format === 2;
  const seen = new Set<string>(), byId = new Map<string, CanvasElement>();
  doc.elements.forEach((e, i) => { must(!seen.has(e.id), "DUPLICATE_ID", `elements[${i}].id`); seen.add(e.id); byId.set(e.id, e); });
  doc.frames.forEach((fr, i) => { must(!seen.has(fr.id), "DUPLICATE_ID", `frames[${i}].id`); seen.add(fr.id); });
  const lessons = new Map<string, Lesson>(), pages = new Map<string, string[]>();
  doc.lessons.forEach((l, i) => { must(!lessons.has(l.key), "DUPLICATE_ID", `lessons[${i}].key`); lessons.set(l.key, l); });
  doc.frames.forEach((fr, i) => { must(lessons.has(fr.lesson), "DANGLING_REFERENCE", `frames[${i}].lesson`); pages.set(fr.lesson, [...(pages.get(fr.lesson) ?? []), fr.id]); });
  const owners = new Map([...lessons].map(([k, l]) => [k, two ? sceneOwnersOf(l, pages.get(k) ?? []) : ownersOf(l, pages.get(k)?.length ?? 0)]));
  const furniture = (o: string) => (two ? o.startsWith(SCENE_OWNER) : /^page\d+$/.test(o));
  doc.elements.forEach((e, i) => {
    const at = `elements[${i}]`;
    for (const end of ["start", "end"] as const) { const to = e[end]; if (to !== undefined) must(to !== e.id && byId.has(to), "DANGLING_REFERENCE", `${at}.${end}`); }
    for (const [port, end, want] of [["startPort", "start", "out"], ["endPort", "end", "in"]] as const) if (e[port] !== undefined) must(e[port] === want && byId.get(e[end] ?? "")?.type === "node", "INVALID_CONNECTION", `${at}.${port}`); // a connection leaves a node's out port and enters the next one's in port
    if (!e.of) return;
    const l = lessons.get(e.of[0]);
    if (!l) return fail("DANGLING_REFERENCE", `${at}.of[0]`);
    must(!!owners.get(e.of[0])?.has(e.of[1]), "INVALID_SEMANTICS", `${at}.of[1]`);
    if (e.of[2]) must(e.type === "path" && l.pictures.includes(e.of[1]), "INVALID_SEMANTICS", `${at}.of[2]`);
  });
  for (const l of doc.lessons) {
    const at = `lessons[${doc.lessons.indexOf(l)}]`, shown = new Set<string>(); // links name items of their lesson: cleanItems already checks that
    const boxes = new Set(l.items.flatMap((it) => (it.type === "box" || it.type === "scene" ? [it.id] : [])));
    l.pictures.forEach((p, i) => { must(boxes.has(p) && l.pictures.indexOf(p) === i, "INVALID_SEMANTICS", `${at}.pictures[${i}]`); });
    const reveal = (id: string, where: string) => { must(byId.get(id)?.of?.[0] === l.key, "DANGLING_REFERENCE", where); must(!shown.has(id), "DUPLICATE_ID", where); shown.add(id); };
    l.intro.forEach((id, i) => reveal(id, `${at}.intro[${i}]`));
    l.steps.forEach((s, k) => {
      s.show.forEach((id, i) => reveal(id, `${at}.steps[${k}].show[${i}]`));
      s.items.forEach((o, i) => must(!!owners.get(l.key)?.has(o) && !furniture(o), "INVALID_SEMANTICS", `${at}.steps[${k}].items[${i}]`));
    });
  }
  // a compiler id `<key>:<n>` is below its lesson's counter (ids of removed lessons are opaque); format 2: frames too
  const below = (id: string, at: string) => { const m = COUNTER_ID.exec(id), l = m && lessons.get(m[1]); if (m && l) must(Number(m[2]) < l.next, "INVALID_DOCUMENT", at); };
  doc.elements.forEach((e, i) => below(e.id, `elements[${i}].id`));
  if (two) doc.frames.forEach((fr, i) => below(fr.id, `frames[${i}].id`));
  // architecture: arrows between two nodes follow the V1 connect rules (P1)
  const nodes = doc.elements.filter((e) => e.type === "node"), links = doc.elements.filter((e) => e.type === "arrow" && byId.get(e.start ?? "")?.type === "node" && byId.get(e.end ?? "")?.type === "node");
  must(nodes.length <= CANVAS_LIMITS.nodes && links.length <= CANVAS_LIMITS.connections, "LIMIT_EXCEEDED", "elements");
  const bad = graphErrors([...nodes, ...links]).find((g) => g.code === "self-loop" || g.code === "duplicate-connection");
  if (bad) fail("INVALID_CONNECTION", `elements[${doc.elements.findIndex((e) => e.id === bad.id)}]`);
}

const SLOTS = Object.keys(CHARACTER_PARTS) as CharacterSlot[];
function character(v: unknown, at: string): Character {
  const o = exact(v, ["id", "name", "bg", "look"], [], at), l = exact(o.look, [...SLOTS, ...CHARACTER_COLOURS, "sign"], [], `${at}.look`), look: Obj = {};
  const hex = (x: unknown, where: string) => { const s = text(x, CANVAS_LIMITS.color, where); must(HEX6.test(s), "INVALID_DOCUMENT", where); return s; };
  for (const k of SLOTS) look[k] = oneOf(l[k], Object.keys(CHARACTER_PARTS[k]), `${at}.look.${k}`);
  for (const k of CHARACTER_COLOURS) look[k] = hex(l[k], `${at}.look.${k}`);
  // counted as typed characters, as the input's maxLength does; `text` bounds the bytes
  const words = (x: unknown, max: number, where: string) => { const s = text(x, max * 4, where); must(s.trim().length > 0, "INVALID_TEXT", where); must(s.length <= max, "LIMIT_EXCEEDED", where); return s; };
  look.sign = words(l.sign, CHARACTER_LIMITS.sign, `${at}.look.sign`);
  return { id: ID(o.id, `${at}.id`), name: words(o.name, CHARACTER_LIMITS.name, `${at}.name`), bg: o.bg === "none" ? "none" : hex(o.bg, `${at}.bg`), look: look as Character["look"] };
}
function charactersOf(v: unknown): Character[] {
  const all = list(v, CHARACTER_LIMITS.count, "characters").map((x, i) => character(x, `characters[${i}]`)), seen = new Set<string>();
  all.forEach((c, i) => { must(!seen.has(c.id), "DUPLICATE_ID", `characters[${i}].id`); seen.add(c.id); });
  return all;
}

function readDocument(value: unknown): CanvasDocument;
function readDocument(value: unknown, f: 2): CanvasDocument2;
function readDocument(value: unknown, f: Format = 1): AnyCanvasDocument {
  if (isObj(value) && typeof value.format === "number" && Number.isInteger(value.format) && value.format > f) fail("FORMAT_TOO_NEW", "format");
  const o = exact(value, ["format", "elements", "frames", "lessons"], ["characters"], "document");
  must(o.format === f, "INVALID_DOCUMENT", "format");
  const characters = own(o, "characters") ? charactersOf(o.characters) : [];
  const doc = {
    format: f,
    elements: list(o.elements, CANVAS_LIMITS.elements, "elements").map((e, i) => element(e, `elements[${i}]`, f)),
    frames: list(o.frames, CANVAS_LIMITS.frames, "frames").map((x, i) => frame(x, `frames[${i}]`, f)),
    lessons: list(o.lessons, CANVAS_LIMITS.lessons, "lessons").map((x, i) => lesson(x, `lessons[${i}]`)),
    ...(characters.length > 0 && { characters }),
  } as AnyCanvasDocument;
  relate(doc);
  return doc;
}
// a fresh document holding only known keys in a fixed order, or the first rule it breaks
export function parseCanvasDocument(value: unknown): Parsed {
  try {
    return { ok: true, document: readDocument(value) };
  } catch (err) {
    if (err instanceof CanvasDocumentError) return { ok: false, reason: err.reason, at: err.at };
    throw err;
  }
}

// one pure function per format that is replaced: UPGRADES[n] turns format n into n + 1. Format 1 is the first
const UPGRADES: Record<number, (doc: Obj) => Obj> = {};
export function upgradeCanvasDocument(value: unknown): Parsed {
  let v = value;
  while (isObj(v) && typeof v.format === "number" && Number.isInteger(v.format) && v.format < CANVAS_FORMAT && UPGRADES[v.format]) v = UPGRADES[v.format](v);
  return parseCanvasDocument(v);
}

// the stored text: the parsed document as JSON. Never drops content: an invalid or oversized document throws
export function serializeCanvasDocument(doc: CanvasDocument): string {
  const out = JSON.stringify(readDocument(doc));
  if (utf8Bytes(out) > CANVAS_LIMITS.bytes) throw new CanvasDocumentError("LIMIT_EXCEEDED", "document");
  return out;
}

// ---- format 2 (C2a.1): read, upgrade from format 1, serialize. Not used for persistence until C2a.3/C2a.4 ----
export function parseCanvasDocument2(value: unknown): Parsed2 {
  try {
    return { ok: true, document: readDocument(value, 2) };
  } catch (err) {
    if (err instanceof CanvasDocumentError) return { ok: false, reason: err.reason, at: err.at };
    throw err;
  }
}
// format 1 -> 2 on a document format 1 accepted (U1-U8): furniture `page<n>` becomes `scene:<id of the lesson's n-th frame
// in frames[] order>` (the page filmOf plays it on); frame ids are kept verbatim; a frame id in counter form `<key>:<n>`
// at or above its lesson's counter raises the counter to n + 1. No geometry is read; everything else is copied as is.
// U5 (rev 3): an item named `page<n>` with n >= its lesson's frame count owns its elements alone (format 1 has no such
// page): they keep the owner. With n < the frame count its elements and page n's furniture share one owner and cannot be
// told apart: the upgrade is refused (UPGRADE_AMBIGUOUS at the item)
function toFormat2(d: CanvasDocument): Obj | { at: string } {
  const ids = new Map<string, string[]>();
  for (const f of d.frames) ids.set(f.lesson, [...(ids.get(f.lesson) ?? []), f.id]);
  for (const [i, l] of d.lessons.entries()) {
    const k = ids.get(l.key)?.length ?? 0, j = l.items.findIndex((it) => it.type !== "link" && it.type !== "footer" && /^page\d+$/.test(it.id) && Number(it.id.slice(4)) < k);
    if (j >= 0) return { at: `lessons[${i}].items[${j}]` };
  }
  const elements = d.elements.map((e) => {
    const m = e.of && /^page(\d+)$/.exec(e.of[1]), frame = m && e.of && (ids.get(e.of[0]) ?? [])[Number(m[1])];
    if (!m || !e.of || frame === undefined) return e; // no such page: a legacy item's own owner (U5)
    const of = [...e.of] as NonNullable<CanvasElement["of"]>;
    of[1] = `${SCENE_OWNER}${frame}`;
    return { ...e, of };
  });
  const top = new Map<string, number>();
  for (const f of d.frames) { const m = COUNTER_ID.exec(f.id); if (m) top.set(m[1], Math.max(top.get(m[1]) ?? -1, Number(m[2]))); }
  const lessons = d.lessons.map((l) => { const t = top.get(l.key); return t !== undefined && t >= l.next ? { ...l, next: t + 1 } : l; });
  return { ...d, format: 2, elements, lessons };
}
// any stored or received document as format 2: format 1 is read by the frozen format-1 reader, then upgraded; format 2 is
// read as is; anything newer is FORMAT_TOO_NEW; anything the readers refuse stays refused (fail closed)
export function upgradeToFormat2(value: unknown): Upgraded2 {
  if (!isObj(value) || value.format !== 1) return parseCanvasDocument2(value);
  const one = parseCanvasDocument(value);
  if (!one.ok) { const r = one as Extract<Parsed, { ok: false }>; return { ok: false, reason: r.reason, at: r.at }; }
  const two = toFormat2(one.document);
  return "at" in two ? { ok: false, reason: "UPGRADE_AMBIGUOUS", at: two.at as string } : parseCanvasDocument2(two);
}
export function serializeCanvasDocument2(doc: CanvasDocument2): string {
  const out = JSON.stringify(readDocument(doc, 2));
  if (utf8Bytes(out) > CANVAS_LIMITS.bytes) throw new CanvasDocumentError("LIMIT_EXCEEDED", "document");
  return out;
}
// C2a.4 (dual-format client): a document read in its own format, never converted. Format 2 by the format-2 reader;
// anything else by the format-1 path (format 1, or refused: newer formats are FORMAT_TOO_NEW)
export const parseAnyCanvasDocument = (value: unknown): Parsed | Parsed2 =>
  isObj(value) && value.format === CANVAS_FORMAT_2 ? parseCanvasDocument2(value) : upgradeCanvasDocument(value);
export const serializeAnyCanvasDocument = (doc: AnyCanvasDocument): string =>
  doc.format === CANVAS_FORMAT_2 ? serializeCanvasDocument2(doc) : serializeCanvasDocument(doc);

// ---- fingerprint (`made`): did the learner change what the compiler made? Change detection, not security ----
const rounded = (v: unknown): unknown => (typeof v === "number" ? Math.round(v * 1000) / 1000 || 0 : Array.isArray(v) ? v.map(rounded) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rounded(x)])) : v);
export function fingerprint(e: CanvasElement | El): string {
  const pick: Obj = {};
  for (const k of MADE_KEYS) if ((e as Obj)[k] !== undefined) pick[k] = (e as Obj)[k];
  const s = JSON.stringify(canonical(rounded(pick)));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
