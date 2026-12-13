import { Prisma, PrismaClient } from './generated/client';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import {
  CANVAS_LIMITS, EMPTY_FLOOR, IDENTITY_LIMIT, advanceFloor, checkIdentity, parseCanvasDocument2, parseFloor, raiseToFloor, restoreArchitecture,
  upgradeCanvasDocument, upgradeToFormat2, type AnyCanvasDocument, type CanvasDocument2, type IdentityFloor,
} from '../../../libs/canvas-core/src';
import { CanvasFormat } from './canvas-document';
import { RECEIPT_LIMIT, Tx, VERSION_LIMIT, guardedTransaction, lockProject } from './diagram-store';
import { Identity } from './probe';

/**
 * V2.03C-U3: the project's canonical canvas document, its receipts and immutable versions. Same transaction guard,
 * project advisory lock, deletion marker and receipt rules as board-store.ts. Write authority is read under the
 * exclusive project lock (canvas_set_authority takes the same lock, so it cannot change underneath); the database
 * triggers enforce it again for every writer, this one included.
 *
 * C2a.3 (contract §9-§10): rows of format 1 and 2 are read; writes are at the process's write format W only
 * (DIAGRAM_CANVAS_WRITE_FORMAT). A format-1 row is upgraded in memory for a W = 2 reader and never rewritten by a read.
 * Every format refusal is CANVAS_READ_ONLY (MAINTENANCE) with a reason, checked after the receipt (a committed retry
 * keeps its answer) and before the revision (an old writer never enters a conflict loop). No format-1 document is ever
 * written over a format-2 row (FORMAT_DOWNGRADE), and the UPDATE requires the stored format read under the lock.
 */
type Deleted = { outcome: 'DELETED' };
type Committed = { revision: number; updatedAt: Date };
/** NEW: no authority row and no legacy visual rows; the first canvas write records CANVAS. No row with legacy rows: LEGACY. */
export type AuthorityState = 'NEW' | 'LEGACY' | 'FROZEN' | 'CANVAS' | 'MAINTENANCE';
export interface Authority { state: AuthorityState; writable: boolean }
export interface LoadedCanvas { schemaVersion: number; revision: number; document: AnyCanvasDocument; updatedAt: Date | null; authority: Authority }
export type CanvasKind = 'CANVAS' | 'LEGACY_ARCHITECTURE';
export interface CanvasVersionMetadata { id: string; versionNumber: number; sourceRevision: number; name: string; kind: CanvasKind; createdBy: string; createdAt: Date }
export interface CanvasVersionDetail extends CanvasVersionMetadata { schemaVersion: number; document: AnyCanvasDocument }
/** Why a write is refused by the write format (C2a §9.3 steps 10, 11, 13); absent for the stored authority's own refusal. */
/** UPGRADE_AMBIGUOUS: a format-1 row the upgrade refuses (U5) stays as it is at W = 2: shown read-only, never replaced. */
export type FormatRefusal = 'FORMAT_OUTDATED' | 'FORMAT_NOT_ENABLED' | 'FORMAT_DOWNGRADE' | 'UPGRADE_AMBIGUOUS';
type ReadOnly = { outcome: 'READ_ONLY'; state: AuthorityState; reason?: FormatRefusal };
/** 422: the identity floor or the restore rules refuse the result (reason code and path only). */
type Refused = { outcome: 'REFUSED'; reason: string; at: string };
export type CanvasSaveOutcome =
  | { outcome: 'SAVED'; revision: number; updatedAt: Date; removed?: string[] }
  | { outcome: 'REVISION_CONFLICT'; currentRevision: number }
  | { outcome: 'IDEMPOTENCY_KEY_REUSED' }
  | ReadOnly | Refused | Deleted;
export type CanvasRestoreOutcome = CanvasSaveOutcome | { outcome: 'VERSION_NOT_FOUND' };
export type CanvasCreateVersionOutcome =
  | { outcome: 'CREATED'; version: CanvasVersionMetadata }
  | { outcome: 'REVISION_CONFLICT'; currentRevision: number }
  | { outcome: 'IDEMPOTENCY_KEY_REUSED' | 'CANVAS_NOT_SAVED' | 'VERSION_LIMIT_REACHED' }
  | ReadOnly | Deleted;
export interface Operation { operationId: string; expectedRevision: number }
export interface CanvasStore {
  load(projectId: string): Promise<LoadedCanvas | Deleted>;
  /** document and text: checkCanvasDocument's result (text is the canonical serialization that gets stored, at document.format) */
  save(projectId: string, actorId: string, request: Operation, document: AnyCanvasDocument, text: string, requestHash: string): Promise<CanvasSaveOutcome>;
  createVersion(projectId: string, actorId: string, request: Operation & { name: string }, requestHash: string): Promise<CanvasCreateVersionOutcome>;
  listVersions(projectId: string): Promise<CanvasVersionMetadata[] | Deleted>;
  getVersion(projectId: string, versionId: string): Promise<CanvasVersionDetail | Deleted | { outcome: 'VERSION_NOT_FOUND' }>;
  restore(projectId: string, actorId: string, versionId: string, request: Operation, requestHash: string): Promise<CanvasRestoreOutcome>;
}

const DELETED: Deleted = { outcome: 'DELETED' };
const empty = (format: CanvasFormat): AnyCanvasDocument => ({ format, elements: [], frames: [], lessons: [] });
const MAINTENANCE: Authority = { state: 'MAINTENANCE', writable: false };
const formatRefused = (reason: FormatRefusal): ReadOnly => ({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason });
const metadataColumns = Prisma.sql`"id", "versionNumber", "sourceRevision", "name", "kind", "createdBy", "createdAt"`;

/**
 * Stored content is parsed with the same contract as requests, at its own stored format (the DB CHECK keeps
 * document.format = schemaVersion); anything it refuses fails closed (thrown: unavailable).
 */
function stored(value: unknown, schemaVersion: number): AnyCanvasDocument {
  const parsed = schemaVersion === 1 ? upgradeCanvasDocument(value) : schemaVersion === 2 ? parseCanvasDocument2(value) : undefined;
  if (!parsed) throw new Error('Unsupported stored schema');
  if (!parsed.ok) throw new Error('Invalid stored canvas');
  return parsed.document;
}
/** A stored document as format 2 (upgraded in memory, U1-U8), or the refusal (UPGRADE_AMBIGUOUS): nothing is written. */
function asFormat2(doc: AnyCanvasDocument): { document: CanvasDocument2 } | Refused {
  const up = upgradeToFormat2(doc);
  if (up.ok) return { document: up.document };
  const { reason, at } = up as { reason: string; at: string };
  return { outcome: 'REFUSED', reason, at };
}
function storedFloor(value: unknown): IdentityFloor {
  const floor = parseFloor(value);
  if (!floor) throw new Error('Invalid stored identity');
  return floor;
}

/** Any thrown error means unavailable, and for a mutation also "outcome unknown": repeating the same operation settles it. */
export function createCanvasStore(prisma: PrismaClient, expected: Identity, writeFormat: CanvasFormat = 1): CanvasStore {
  const guarded = guardedTransaction(prisma, expected);

  async function authority(tx: Tx, projectId: string): Promise<Authority> {
    const [row] = await tx.$queryRaw<{ state: Exclude<AuthorityState, 'NEW'> | null; legacy: boolean }[]>`
      SELECT (SELECT "state" FROM "CanvasWriteAuthority" WHERE "projectId" = ${projectId}::uuid) AS "state",
        (EXISTS (SELECT 1 FROM "Diagram" WHERE "projectId" = ${projectId}::uuid)
          OR EXISTS (SELECT 1 FROM "Board" WHERE "projectId" = ${projectId}::uuid AND "scope" = 'project')) AS "legacy"`;
    if (row.state) return { state: row.state, writable: row.state === 'CANVAS' };
    return row.legacy ? { state: 'LEGACY', writable: false } : { state: 'NEW', writable: true };
  }

  const lockRow = async (tx: Tx, projectId: string) => (await tx.$queryRaw<{ revision: number; schemaVersion: number; document: unknown; identity: unknown }[]>`
    SELECT "revision", "schemaVersion", "document", "identity" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid FOR UPDATE`)[0];

  /** Lesson keys of the project's versions (restorable), kept in the floor past its bound. Read only when it is full. */
  async function retained(tx: Tx, projectId: string, floor: IdentityFloor, doc: AnyCanvasDocument): Promise<Set<string>> {
    if (floor.lessons.length + doc.lessons.length <= IDENTITY_LIMIT) return new Set();
    const rows = await tx.$queryRaw<{ key: string }[]>`
      SELECT DISTINCT l->>'key' AS "key" FROM "CanvasVersion" v, jsonb_array_elements(v."document"->'lessons') l WHERE v."projectId" = ${projectId}::uuid`;
    return new Set(rows.map((r) => r.key));
  }

  async function addReceipt(tx: Tx, projectId: string, actorId: string, operationId: string, requestHash: string, saved: Committed, removed?: string[]): Promise<CanvasSaveOutcome> {
    await tx.$executeRaw`
      DELETE FROM "CanvasSaveOperation" WHERE "projectId" = ${projectId}::uuid
        AND ("revision" <= ${saved.revision - RECEIPT_LIMIT}::int OR "committedAt" <= clock_timestamp() - interval '24 hours')`;
    const result = removed ? JSON.stringify({ removed }) : null;
    await tx.$executeRaw`
      INSERT INTO "CanvasSaveOperation" ("projectId", "operationId", "actorId", "requestHash", "revision", "committedAt", "result")
      VALUES (${projectId}::uuid, ${operationId}::uuid, ${actorId}, ${requestHash}, ${saved.revision}::int, ${saved.updatedAt.toISOString()}::timestamptz, ${result}::jsonb)`;
    return { outcome: 'SAVED', revision: saved.revision, updatedAt: saved.updatedAt, ...(removed ? { removed } : {}) };
  }

  /** Save and restore share this namespace. Checked before authority and revision, so a committed retry gets its original answer. */
  async function receipt(tx: Tx, projectId: string, actorId: string, operationId: string, requestHash: string): Promise<CanvasSaveOutcome | null> {
    const [found] = await tx.$queryRaw<(Committed & { actorId: string; requestHash: string; result: { removed?: string[] } | null })[]>`
      SELECT "actorId", "requestHash", "revision", "committedAt" AS "updatedAt", "result" FROM "CanvasSaveOperation"
      WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${operationId}::uuid AND "committedAt" > clock_timestamp() - interval '24 hours'`;
    if (!found) return null;
    if (found.actorId !== actorId || found.requestHash !== requestHash) return { outcome: 'IDEMPOTENCY_KEY_REUSED' };
    return { outcome: 'SAVED', revision: found.revision, updatedAt: found.updatedAt, ...(found.result?.removed ? { removed: found.result.removed } : {}) };
  }

  /** Compare (revision and the stored format read under the lock) and increment in one statement; the floor moves with the document. */
  async function replace(tx: Tx, projectId: string, actorId: string, expected: { revision: number; schemaVersion: number }, format: CanvasFormat, text: string, floor: IdentityFloor): Promise<Committed | undefined> {
    return (await tx.$queryRaw<Committed[]>`
      UPDATE "CanvasDocument" SET "document" = ${text}::jsonb, "schemaVersion" = ${format}::int, "identity" = ${JSON.stringify(floor)}::jsonb,
        "revision" = "revision" + 1, "updatedAt" = clock_timestamp(), "updatedBy" = ${actorId}
      WHERE "projectId" = ${projectId}::uuid AND "revision" = ${expected.revision}::int AND "schemaVersion" = ${expected.schemaVersion}::int
      RETURNING "revision", "updatedAt"`)[0];
  }

  return {
    load: (projectId) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      const current = await authority(tx, projectId);
      const [row] = await tx.$queryRaw<{ schemaVersion: number; revision: number; document: unknown; updatedAt: Date }[]>`
        SELECT "schemaVersion", "revision", "document", "updatedAt" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`;
      if (!row) return { schemaVersion: writeFormat, revision: 0, document: empty(writeFormat), updatedAt: null, authority: current };
      const document = stored(row.document, row.schemaVersion), base = { revision: row.revision, updatedAt: row.updatedAt };
      // §9.2: a row newer than W (after a rollback) is shown as it is, read-only; the stored authority is not changed
      if (row.schemaVersion > writeFormat) return { ...base, schemaVersion: row.schemaVersion, document, authority: MAINTENANCE };
      if (row.schemaVersion === writeFormat) return { ...base, schemaVersion: row.schemaVersion, document, authority: current };
      // R < W: upgraded in memory. U5: a legacy document whose upgrade is ambiguous stays as it is, readable, read-only
      const up = asFormat2(document);
      return 'document' in up ? { ...base, schemaVersion: 2, document: up.document, authority: current }
        : { ...base, schemaVersion: row.schemaVersion, document, authority: MAINTENANCE };
    }),

    save: (projectId, actorId, request, document, text, requestHash) => guarded(async (tx): Promise<CanvasSaveOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      const replayed = await receipt(tx, projectId, actorId, request.operationId, requestHash);
      if (replayed) return replayed;
      const { state, writable } = await authority(tx, projectId);
      if (!writable) return { outcome: 'READ_ONLY', state };
      const format = document.format;
      if (format < writeFormat) return formatRefused('FORMAT_OUTDATED');
      if (format > writeFormat) return formatRefused('FORMAT_NOT_ENABLED');
      const row = await lockRow(tx, projectId);
      if (!row) {
        if (request.expectedRevision !== 0) return { outcome: 'REVISION_CONFLICT', currentRevision: 0 };
        // The trigger records CANVAS for a new project in this transaction (canvas_authority_init).
        const [created] = await tx.$queryRaw<Committed[]>`
          INSERT INTO "CanvasDocument" ("projectId", "document", "schemaVersion", "revision", "identity", "createdAt", "updatedAt", "updatedBy")
          SELECT ${projectId}::uuid, ${text}::jsonb, ${format}::int, 1, ${JSON.stringify(advanceFloor(EMPTY_FLOOR, document, 1))}::jsonb, t.now, t.now, ${actorId}
          FROM (SELECT clock_timestamp() AS now) t RETURNING "revision", "updatedAt"`;
        return addReceipt(tx, projectId, actorId, request.operationId, requestHash, created);
      }
      if (row.revision !== request.expectedRevision) return { outcome: 'REVISION_CONFLICT', currentRevision: row.revision };
      if (format < row.schemaVersion) return formatRefused('FORMAT_DOWNGRADE'); // reachable only with W = 1
      const current = stored(row.document, row.schemaVersion);
      // what GET reports read-only is enforced: an ambiguous legacy row is never replaced at W = 2 (U5, recovery: W = 1)
      if (row.schemaVersion < format && !('document' in asFormat2(current))) return formatRefused('UPGRADE_AMBIGUOUS');
      const floor = storedFloor(row.identity);
      const identity = checkIdentity(floor, current, document);
      if ('reason' in identity) return { outcome: 'REFUSED', reason: identity.reason, at: identity.at };
      const next = advanceFloor(floor, document, row.revision + 1, await retained(tx, projectId, floor, document));
      const updated = await replace(tx, projectId, actorId, row, format, text, next);
      if (!updated) throw new Error('Canvas changed under lock');
      return addReceipt(tx, projectId, actorId, request.operationId, requestHash, updated);
    }),

    createVersion: (projectId, actorId, request, requestHash) => guarded(async (tx): Promise<CanvasCreateVersionOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      const [existing] = await tx.$queryRaw<(CanvasVersionMetadata & { requestHash: string })[]>`
        SELECT ${metadataColumns}, "requestHash" FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${request.operationId}::uuid`;
      if (existing) {
        const { requestHash: hash, ...version } = existing;
        return hash === requestHash ? { outcome: 'CREATED', version } : { outcome: 'IDEMPOTENCY_KEY_REUSED' };
      }
      const { state, writable } = await authority(tx, projectId);
      if (!writable) return { outcome: 'READ_ONLY', state };
      const row = await lockRow(tx, projectId);
      if (!row) return { outcome: 'CANVAS_NOT_SAVED' };
      if (row.revision !== request.expectedRevision) return { outcome: 'REVISION_CONFLICT', currentRevision: row.revision };
      // 50 CANVAS versions; LEGACY_ARCHITECTURE rows (U4) are not counted but share the numbering.
      const [{ count, next }] = await tx.$queryRaw<{ count: number; next: number }[]>`
        SELECT (count(*) FILTER (WHERE "kind" = 'CANVAS'))::int AS count, (coalesce(max("versionNumber"), 0) + 1)::int AS next
        FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid`;
      if (count >= VERSION_LIMIT) return { outcome: 'VERSION_LIMIT_REACHED' };
      stored(row.document, row.schemaVersion); // corrupt or unsupported content never takes a slot
      // Copied inside the database from the locked row: never from the client.
      const [version] = await tx.$queryRaw<CanvasVersionMetadata[]>`
        INSERT INTO "CanvasVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "document", "schemaVersion", "kind", "createdBy", "createdAt", "operationId", "requestHash")
        SELECT gen_random_uuid(), c."projectId", ${next}::int, c."revision", ${request.name}, c."document", c."schemaVersion", 'CANVAS', ${actorId}, clock_timestamp(), ${request.operationId}::uuid, ${requestHash}
        FROM "CanvasDocument" c WHERE c."projectId" = ${projectId}::uuid AND c."revision" = ${request.expectedRevision}::int
        RETURNING ${metadataColumns}`;
      if (!version) throw new Error('Canvas changed under lock');
      return { outcome: 'CREATED', version };
    }),

    listVersions: (projectId) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      return tx.$queryRaw<CanvasVersionMetadata[]>`
        SELECT ${metadataColumns} FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid ORDER BY "versionNumber" DESC LIMIT ${2 * VERSION_LIMIT}::int`;
    }),

    getVersion: (projectId, versionId) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      const [row] = await tx.$queryRaw<(CanvasVersionMetadata & { schemaVersion: number; document: unknown })[]>`
        SELECT ${metadataColumns}, "schemaVersion", "document" FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid AND "id" = ${versionId}::uuid`;
      if (!row) return { outcome: 'VERSION_NOT_FOUND' as const };
      return { ...row, document: stored(row.document, row.schemaVersion) };
    }),

    restore: (projectId, actorId, versionId, request, requestHash) => guarded(async (tx): Promise<CanvasRestoreOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      const row = await lockRow(tx, projectId);
      if (!row) return { outcome: 'VERSION_NOT_FOUND' }; // no document: no versions, no receipts
      const replayed = await receipt(tx, projectId, actorId, request.operationId, requestHash);
      if (replayed) return replayed;
      const { state, writable } = await authority(tx, projectId);
      if (!writable) return { outcome: 'READ_ONLY', state };
      const [version] = await tx.$queryRaw<{ kind: CanvasKind; schemaVersion: number; document: unknown }[]>`
        SELECT "kind", "schemaVersion", "document" FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid AND "id" = ${versionId}::uuid`;
      if (!version) return { outcome: 'VERSION_NOT_FOUND' };
      // §9.4 write-format gate: never write a format W does not enable, never write format W over a newer row
      if (version.schemaVersion > writeFormat) return formatRefused('FORMAT_NOT_ENABLED');
      if (row.schemaVersion > writeFormat) return formatRefused('FORMAT_DOWNGRADE');
      if (row.revision !== request.expectedRevision) return { outcome: 'REVISION_CONFLICT', currentRevision: row.revision };
      const floor = storedFloor(row.identity);
      const current = stored(row.document, row.schemaVersion);
      let document = stored(version.document, version.schemaVersion);
      let base = current;
      if (writeFormat === 2) { // both read as format 2 (upgraded in memory); an ambiguous upgrade is refused, nothing written
        const v = asFormat2(document), c = asFormat2(current);
        if (!('document' in c)) return formatRefused('UPGRADE_AMBIGUOUS'); // the row stays as it is (as for saves)
        if (!('document' in v)) return { ...v, at: `version.${v.at}` };
        document = v.document; base = c.document;
      }
      let removed: string[] | undefined;
      if (version.kind === 'LEGACY_ARCHITECTURE') {
        const restored = restoreArchitecture(base, document);
        if ('reason' in restored) return { outcome: 'REFUSED', reason: restored.reason, at: restored.at };
        ({ document, removed } = restored);
      }
      // U3-Q3: counters never go back, so a restored lesson cannot issue an id it already issued after this version.
      document = raiseToFloor(document, floor);
      if (writeFormat === 2) { // format 2 (C2a §9.4): the result passes the format-2 reader (V4) and the identity rules G3-G4
        const parsed = parseCanvasDocument2(document);
        if (!parsed.ok) return { outcome: 'REFUSED', reason: (parsed as { reason: string }).reason, at: (parsed as { at: string }).at };
        const identity = checkIdentity(floor, current, parsed.document);
        if ('reason' in identity) return { outcome: 'REFUSED', reason: identity.reason, at: identity.at };
        document = parsed.document;
      }
      const text = JSON.stringify(document);
      if (Buffer.byteLength(text, 'utf8') > CANVAS_LIMITS.bytes) return { outcome: 'REFUSED', reason: 'LIMIT_EXCEEDED', at: 'document' };
      const next = advanceFloor(floor, document, row.revision + 1, await retained(tx, projectId, floor, document));
      const updated = await replace(tx, projectId, actorId, row, writeFormat, text, next);
      if (!updated) throw new Error('Canvas changed under lock');
      return addReceipt(tx, projectId, actorId, request.operationId, requestHash, updated, removed);
    }),
  };
}
