/**
 * V2.03C-U1: the Diagram Service's check of the canonical canvas document (one per project). The rules are canvas-core's
 * own (`upgradeCanvasDocument`): the browser and this service run the same function, so they cannot disagree. This file
 * only maps the result to HTTP: 413 when the body is over the limit, 503 for a format newer than this service knows
 * (as the board does today), 422 with the reason code and path for anything else. The U3 routes call it.
 */
import { createHash } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import {
  CANVAS_LIMITS, parseCanvasDocument2, upgradeCanvasDocument, type AnyCanvasDocument, type CanvasReason,
} from '../../../libs/canvas-core/src';

export type CanvasCheck =
  | { ok: true; document: AnyCanvasDocument; text: string; bytes: number }
  | { ok: false; status: 413 | 422 | 503; reason: CanvasReason | 'BODY_TOO_LARGE'; at?: string };

/** The formats this service reads, and may write when DIAGRAM_CANVAS_WRITE_FORMAT selects them (C2a §9.1). */
export type CanvasFormat = 1 | 2;
const integerFormat = (value: unknown) => {
  const f = value && typeof value === 'object' && !Array.isArray(value) ? (value as { format?: unknown }).format : undefined;
  return typeof f === 'number' && Number.isInteger(f) ? f : undefined;
};

/**
 * body: the parsed JSON, read at the envelope's `schemaVersion` (C2a §9.3 steps 4-6); rawBytes: the request body's size
 * as received, when known. `text` is what gets stored. Format 1 goes through exactly today's reader, so its text (and the
 * request hash over it) is byte-identical to the code before C2a.3 (F18).
 */
export function checkCanvasDocument(body: unknown, rawBytes?: number, schemaVersion: CanvasFormat = 1): CanvasCheck {
  if (rawBytes !== undefined && rawBytes > CANVAS_LIMITS.bytes) return { ok: false, status: 413, reason: 'BODY_TOO_LARGE' };
  const format = integerFormat(body);
  if (format !== undefined && format > 2) return { ok: false, status: 503, reason: 'FORMAT_TOO_NEW', at: 'format' };
  if (format !== undefined && format >= 1 && format !== schemaVersion) return { ok: false, status: 422, reason: 'INVALID_DOCUMENT', at: 'format' };
  const parsed = schemaVersion === 1 ? upgradeCanvasDocument(body) : parseCanvasDocument2(body);
  if (parsed.ok === false) {
    const { reason, at } = parsed as { reason: CanvasReason; at: string };
    return { ok: false, status: reason === 'FORMAT_TOO_NEW' ? 503 : 422, reason, at };
  }
  const text = JSON.stringify(parsed.document), bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > CANVAS_LIMITS.bytes) return { ok: false, status: 413, reason: 'BODY_TOO_LARGE' };
  return { ok: true, document: parsed.document, text, bytes };
}

/**
 * U3: the PUT envelope, cheap and exact (keys, canonical UUID, revision, schema version). The document inside it is
 * checked only after authorization (`checkCanvasDocument`), so an unauthorized caller never costs a full parse. The
 * 4 MiB limit applies twice: to the whole request body at the JSON parser, and to the stored canonical text.
 */
export interface CanvasEnvelope { operationId: string; expectedRevision: number; schemaVersion: CanvasFormat; document: unknown }
/** Format 1: what every writer before C2a.3 stores (and the legacy migration still does). */
export const CANVAS_SCHEMA_VERSION = 1;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_REVISION = 2147483647;

export function validateCanvasEnvelope(body: unknown): CanvasEnvelope | undefined {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const o = body as Record<string, unknown>;
  const keys = Object.keys(o).sort();
  if (keys.join() !== 'document,expectedRevision,operationId,schemaVersion') return undefined;
  const r = o.expectedRevision;
  if (typeof o.operationId !== 'string' || !UUID.test(o.operationId) || (o.schemaVersion !== 1 && o.schemaVersion !== 2)) return undefined;
  if (typeof r !== 'number' || !Number.isInteger(r) || r < 0 || r >= MAX_REVISION) return undefined;
  return { operationId: o.operationId, expectedRevision: r + 0, schemaVersion: o.schemaVersion, document: o.document };
}

const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/**
 * Over the canonical text, so key order or whitespace never turns a retry into IDEMPOTENCY_KEY_REUSED. The envelope's
 * schemaVersion is hashed (C2a §9.3): format 1 gives exactly the hash of the code before C2a.3, so a committed format-1
 * retry still finds its receipt after activation, and the same operation ID with another format is a different request.
 */
export const canvasFingerprint = (actorId: string, projectId: string, request: { operationId: string; expectedRevision: number; schemaVersion?: CanvasFormat }, text: string) =>
  sha256(['SAVE_CANVAS', actorId, projectId, request.operationId, request.expectedRevision, request.schemaVersion ?? CANVAS_SCHEMA_VERSION, text]);
export const canvasVersionFingerprint = (actorId: string, projectId: string, request: { operationId: string; expectedRevision: number; name: string }) =>
  sha256(['CREATE_CANVAS_VERSION', actorId, projectId, request.operationId, request.expectedRevision, request.name]);
/** Restore shares the save receipts, so the kind and version keep its fingerprint apart from any save's. */
export const canvasRestoreFingerprint = (actorId: string, projectId: string, versionId: string, request: { operationId: string; expectedRevision: number }) =>
  sha256(['RESTORE_CANVAS_VERSION', actorId, projectId, request.operationId, request.expectedRevision, versionId]);

/** The SQLSTATE of a failed raw query through the pg driver adapter (Prisma P2010), if any. */
export function sqlState(error: unknown): string | undefined {
  const code = (error as { meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } } } | undefined)?.meta?.driverAdapterError?.cause?.originalCode;
  return typeof code === 'string' ? code : undefined;
}

/**
 * The write-authority triggers' refusals (migration 20261208120000_canvas_persistence) as answers: UC001 legacy visual
 * writes closed, UC002 canvas writes closed, UC004 legacy project not migrated, UC003 project deleted. Anything else: none.
 */
export function authorityRefusal(error: unknown): 'LEGACY_READ_ONLY' | 'CANVAS_READ_ONLY' | 'PROJECT_NOT_FOUND' | undefined {
  const state = sqlState(error);
  if (state === 'UC001') return 'LEGACY_READ_ONLY';
  if (state === 'UC002' || state === 'UC004') return 'CANVAS_READ_ONLY';
  if (state === 'UC003') return 'PROJECT_NOT_FOUND';
  return undefined;
}
