import { createHash } from 'node:crypto';
import { canonicalId } from './snapshot';

/**
 * V2.03 unit 05 (A1.2): the two Magic Canvas documents, validated on the server as a whole tree. Nothing is stripped or
 * rewritten: a document that passes is stored exactly as sent (A1.3), one that fails is refused with a reason code.
 *
 * - The shared board (scope 'project'): `{ format, diagrams, edits }`: the lessons as canvas-core's Session saves them,
 *   and the learner's edits on the drawing. Every member of the project sees it.
 * - A member's conversation (scope = their user ID, A1.4/P1): `{ format, messages }`: the chat. Only that member sees it.
 *
 * Exact keys are enforced where the engine's shape is fixed (envelopes, lessons, edits, drawn elements, messages).
 * Inside lesson items, whose keys depend on the item kind and the engine version, every key must be a plain identifier
 * and every value obeys the size, number and string rules below; canvas-core still re-cleans them on load.
 */
export const BOARD_SCHEMA_VERSION = 1;
/** P3: the document format, written by the V2 adapter. Another value is refused, never guessed. */
export const BOARD_FORMAT = 1;
export const PROJECT_SCOPE = 'project';
/** A1.2 (P2): about twice the engine's own caps (MAX_STEPS 12, add 4, cleanItems 40, say 900). */
export const BOARD_LIMITS = {
  bytes: 2 * 1024 * 1024, lessons: 40, steps: 24, add: 8, previous: 80, added: 5000, points: 2000, entries: 5000,
  id: 64, key: 40, say: 2000, string: 4000, text: 12_000, keys: 64, depth: 32, number: 1e7, messages: 60,
} as const;
const MAX_EXPECTED_REVISION = 2_147_483_646;

export type BoardReason =
  | 'INVALID_REQUEST' | 'UNSUPPORTED_FORMAT' | 'UNKNOWN_FIELD' | 'INVALID_FIELD' | 'MESSAGE_ATTACHMENT' | 'TOO_MANY_MESSAGES'
  | 'TOO_MANY_LESSONS' | 'TOO_MANY_STEPS' | 'TOO_MANY_ITEMS' | 'TOO_MANY_POINTS' | 'TOO_MANY_KEYS' | 'DUPLICATE_LESSON'
  | 'TOO_MANY_EDITS' | 'TOO_DEEP' | 'TOO_LONG' | 'NUMBER_OUT_OF_RANGE' | 'UNSAFE_URL' | 'CONTROL_CHARACTER';
/** A refused document: the route answers 422 with this reason code only, never the content. */
export class BoardRejected extends Error {
  constructor(readonly reason: BoardReason) { super(reason); }
}

export type SharedBoard = { format: number; diagrams: unknown[]; edits: Record<string, unknown> };
export type Conversation = { format: number; messages: unknown[] };
export type BoardDocument = SharedBoard | Conversation;
export interface BoardSaveRequest { operationId: string; expectedRevision: number; schemaVersion: number; document: BoardDocument }

type Json = Record<string, unknown>;
function must(ok: boolean, reason: BoardReason = 'INVALID_FIELD'): asserts ok { if (!ok) throw new BoardRejected(reason); }
const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

/** Required keys present, nothing outside `optional`. JSON `__proto__` is an own key, so it is unknown too. */
function keys(value: unknown, required: string[], optional: string[] = []): Json {
  must(isObject(value));
  for (const key of Object.keys(value)) must(required.includes(key) || optional.includes(key), 'UNKNOWN_FIELD');
  for (const key of required) must(has(value, key));
  return value;
}
const list = (value: unknown, max: number, reason: BoardReason): unknown[] => { must(Array.isArray(value)); must(value.length <= max, reason); return value; };
const str = (value: unknown, max: number): string => { must(typeof value === 'string'); must(value.length <= max, 'TOO_LONG'); return value; };
const num = (value: unknown) => must(typeof value === 'number' && Number.isFinite(value));
const bool = (value: unknown) => must(typeof value === 'boolean');
const opt = (value: unknown, check: (v: unknown) => void) => { if (value !== undefined) check(value); };

// ponytail: shape-level URL check, not a parser. Prose such as "JavaScript: closures" or "data: 3 points" passes; a
// string that is itself such a URL, or carries an inline data payload, is refused.
const UNSAFE_URL = /^\s*(?:javascript|vbscript|data):(?!\s)|data:[\w.+-]+\/[\w.+-]+[;,]/i;
// eslint-disable-next-line no-control-regex -- tab and newline are allowed, every other C0/C1 control is refused
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
/** Half an emoji (an unpaired UTF-16 surrogate): PostgreSQL jsonb cannot store it, so it is refused here, not retried as a 503. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const KEY = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;

/**
 * Every value below `value`: nesting depth, keys per object and their names, finite bounded numbers, string length
 * (`long`: the 12,000 a message text may have), control characters and URL values.
 */
function walk(value: unknown, depth: number, long = false): void {
  must(depth <= BOARD_LIMITS.depth, 'TOO_DEEP');
  if (typeof value === 'string') {
    must(value.length <= (long ? BOARD_LIMITS.text : BOARD_LIMITS.string), 'TOO_LONG');
    must(!CONTROL.test(value), 'CONTROL_CHARACTER');
    must(!LONE_SURROGATE.test(value), 'INVALID_FIELD');
    must(!UNSAFE_URL.test(value), 'UNSAFE_URL');
  } else if (typeof value === 'number') {
    must(Number.isFinite(value) && Math.abs(value) <= BOARD_LIMITS.number, 'NUMBER_OUT_OF_RANGE');
  } else if (Array.isArray(value)) {
    value.forEach((item) => walk(item, depth + 1));
  } else if (isObject(value)) {
    const entries = Object.entries(value);
    must(entries.length <= BOARD_LIMITS.keys, 'TOO_MANY_KEYS');
    for (const [key, item] of entries) { must(KEY.test(key), 'UNKNOWN_FIELD'); walk(item, depth + 1); }
  } else must(value === null || typeof value === 'boolean');
}

// ---- drawn elements (canvas-core elements.ts `El`): exact keys ----
const KINDS = ['rect', 'diamond', 'ellipse', 'arrow', 'line', 'draw', 'text', 'table', 'note', 'path', 'anim'];
const ELEMENT_REQUIRED = ['id', 'type', 'x', 'y', 'w', 'h', 'seed'];
const ELEMENT_OPTIONAL = [
  'stroke', 'fill', 'width', 'dash', 'rough', 'round', 'opacity', // Style
  'points', 'text', 'size', 'font', 'bold', 'center', 'cells', 'd', 'tx', 'ty', 's', 'group', 'start', 'end', 'flow', 'anim', 'move', 'enter',
];
function element(value: unknown, depth: number) {
  const el = keys(value, ELEMENT_REQUIRED, ELEMENT_OPTIONAL);
  walk(el, depth);
  str(el.id, BOARD_LIMITS.id);
  must(KINDS.includes(el.type as string));
  for (const k of ['x', 'y', 'w', 'h', 'seed']) num(el[k]);
  opt(el.points, (p) => { for (const pt of list(p, BOARD_LIMITS.points, 'TOO_MANY_POINTS')) { must(Array.isArray(pt) && pt.length === 2); num(pt[0]); num(pt[1]); } });
  opt(el.cells, (c) => { for (const row of list(c, 100, 'TOO_MANY_ITEMS')) list(row, 20, 'TOO_MANY_ITEMS').forEach((cell) => str(cell, BOARD_LIMITS.string)); });
}

// ---- lessons (canvas-core session.ts `Source`): exact keys, bounded steps and items ----
function step(value: unknown) {
  must(isObject(value));
  opt(value.say, (s) => str(s, BOARD_LIMITS.say));
  opt(value.add, (a) => list(a, BOARD_LIMITS.add, 'TOO_MANY_ITEMS').forEach((item) => must(isObject(item))));
}
function lesson(value: unknown, seen: Set<string>) {
  const l = keys(value, ['key', 'row', 'header', 'steps', 'previous'], ['y', 'theme', 'shape', 'held']);
  walk(l, 2);
  const key = str(l.key, BOARD_LIMITS.key);
  must(key.length > 0);
  must(!seen.has(key), 'DUPLICATE_LESSON');
  seen.add(key);
  must(Number.isInteger(l.row) && (l.row as number) >= 0);
  opt(l.y, num);
  must(isObject(l.header) || l.header === null);
  list(l.steps, BOARD_LIMITS.steps, 'TOO_MANY_STEPS').forEach(step);
  list(l.previous, BOARD_LIMITS.previous, 'TOO_MANY_ITEMS').forEach((item) => must(isObject(item)));
  opt(l.theme, (t) => keys(t, [], ['look', 'accent', 'ink', 'paper']));
  opt(l.shape, (s) => must(['square', 'portrait', 'landscape'].includes(s as string)));
  opt(l.held, bool);
}

function ids(value: unknown) {
  for (const id of list(value, BOARD_LIMITS.entries, 'TOO_MANY_EDITS')) { str(id, BOARD_LIMITS.id); walk(id, 3); }
}

export function validateSharedBoard(value: unknown): SharedBoard {
  const board = keys(value, ['format', 'diagrams', 'edits']);
  must(board.format === BOARD_FORMAT, 'UNSUPPORTED_FORMAT');
  const seen = new Set<string>();
  list(board.diagrams, BOARD_LIMITS.lessons, 'TOO_MANY_LESSONS').forEach((l) => lesson(l, seen));
  const edits = keys(board.edits, ['over', 'added', 'removed', 'order']);
  // `over` is keyed by element ID (any characters up to 64), so its keys are checked as IDs, not as field names
  must(isObject(edits.over));
  const over = Object.entries(edits.over);
  must(over.length <= BOARD_LIMITS.entries, 'TOO_MANY_EDITS');
  for (const [id, el] of over) { str(id, BOARD_LIMITS.id); walk(id, 3); element(el, 3); }
  list(edits.added, BOARD_LIMITS.added, 'TOO_MANY_EDITS').forEach((el) => element(el, 3));
  ids(edits.removed);
  ids(edits.order);
  return board as SharedBoard;
}

// ---- the conversation (canvas-core session.ts `Msg`, as Session.save writes it) ----
const MESSAGE: Record<string, (value: unknown) => void> = {
  role: (v) => must(v === 'user' || v === 'tutor' || v === 'note'),
  text: (v) => str(v, BOARD_LIMITS.text),
  title: (v) => str(v, BOARD_LIMITS.string),
  pic: bool, error: bool, ready: bool,
  asks: (v) => list(v, 20, 'TOO_MANY_ITEMS').forEach((a) => str(a, BOARD_LIMITS.string)),
  doc: (v) => str(v, BOARD_LIMITS.string),
  lesson: (v) => str(v, BOARD_LIMITS.key),
  parts: (v) => list(v, 200, 'TOO_MANY_ITEMS').forEach((p) => must(isObject(p))),
};
export function validateConversation(value: unknown): Conversation {
  const doc = keys(value, ['format', 'messages']);
  must(doc.format === BOARD_FORMAT, 'UNSUPPORTED_FORMAT');
  for (const m of list(doc.messages, BOARD_LIMITS.messages, 'TOO_MANY_MESSAGES')) {
    must(isObject(m));
    must(!has(m, 'image') && !has(m, 'file'), 'MESSAGE_ATTACHMENT');
    const message = keys(m, ['role', 'text'], Object.keys(MESSAGE));
    for (const [key, item] of Object.entries(message)) MESSAGE[key](item);
    walk({ ...message, text: '' }, 2);
    walk(message.text, 3, true);
  }
  return doc as Conversation;
}

export function validateBoardRequest(body: unknown, document: (value: unknown) => BoardDocument): BoardSaveRequest {
  let request: Json;
  let operationId: string;
  try {
    request = keys(body, ['operationId', 'expectedRevision', 'schemaVersion', 'document']);
    operationId = canonicalId(request.operationId);
  } catch { throw new BoardRejected('INVALID_REQUEST'); }
  // Canonical lowercase only, as for diagram saves: one UUID has one spelling in every comparison and in the fingerprint.
  must(operationId === request.operationId, 'INVALID_REQUEST');
  const revision = request.expectedRevision;
  must(typeof revision === 'number' && Number.isInteger(revision) && revision >= 0 && revision <= MAX_EXPECTED_REVISION, 'INVALID_REQUEST');
  must(request.schemaVersion === BOARD_SCHEMA_VERSION, 'INVALID_REQUEST');
  return { operationId, expectedRevision: revision + 0, schemaVersion: BOARD_SCHEMA_VERSION, document: document(request.document) };
}

/** Binds an operation to its actor, project, scope and exact payload (A1.5). */
export function boardFingerprint(actorId: string, projectId: string, scope: string, request: BoardSaveRequest): string {
  const { operationId, expectedRevision, schemaVersion, document } = request;
  return createHash('sha256').update(JSON.stringify(['SAVE_BOARD', actorId, projectId, scope, operationId, expectedRevision, schemaVersion, document])).digest('hex');
}
