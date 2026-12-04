import { Prisma, PrismaClient } from './generated/client';
import { Identity } from './probe';
import { CreateVersionRequest, RestoreRequest, SaveRequest, SCHEMA_VERSION, Snapshot, validateSnapshot } from './snapshot';

export const RECEIPT_LIMIT = 1000;
/** Feature 13.06 R3: checkpoints per project; no eviction. */
export const VERSION_LIMIT = 50;
/** Waiting for a connection, then the whole transaction as PostgreSQL enforces it, then the client's own later limit. */
export const TRANSACTION_BOUNDS = { maxWaitMs: 2000, serverMs: 3000, clientMs: 4000 } as const;
/**
 * Namespace of the per-project advisory lock key (A3). hashtextextended maps it with the project UUID to one bigint; a
 * collision only serializes two unrelated projects, every statement stays scoped by projectId.
 */
export const LOCK_NAMESPACE = 'archloom:diagram-project:v1:';

export interface LoadedDiagram { schemaVersion: number; revision: number; snapshot: Snapshot; updatedAt: Date | null }
export interface VersionMetadata { id: string; versionNumber: number; sourceRevision: number; name: string; createdBy: string; createdAt: Date }
export interface VersionDetail extends VersionMetadata { schemaVersion: number; snapshot: Snapshot }
/** DELETED: a permanent deletion marker exists; the route answers it like any other missing project. */
type Deleted = { outcome: 'DELETED' };
export type SaveOutcome =
  | { outcome: 'SAVED'; revision: number; updatedAt: Date }
  | { outcome: 'REVISION_CONFLICT'; currentRevision: number }
  | { outcome: 'IDEMPOTENCY_KEY_REUSED' }
  | Deleted;
export type RestoreOutcome = SaveOutcome | { outcome: 'VERSION_NOT_FOUND' };
export type CreateVersionOutcome =
  | { outcome: 'CREATED'; version: VersionMetadata }
  | { outcome: 'REVISION_CONFLICT'; currentRevision: number }
  | { outcome: 'IDEMPOTENCY_KEY_REUSED' | 'DIAGRAM_NOT_SAVED' | 'VERSION_LIMIT_REACHED' }
  | Deleted;
export interface DiagramStore {
  load(projectId: string): Promise<LoadedDiagram | Deleted>;
  save(projectId: string, actorId: string, request: SaveRequest, requestHash: string): Promise<SaveOutcome>;
  createVersion(projectId: string, actorId: string, request: CreateVersionRequest, requestHash: string): Promise<CreateVersionOutcome>;
  listVersions(projectId: string): Promise<VersionMetadata[] | Deleted>;
  getVersion(projectId: string, versionId: string): Promise<VersionDetail | Deleted | { outcome: 'VERSION_NOT_FOUND' }>;
  restore(projectId: string, actorId: string, versionId: string, request: RestoreRequest, requestHash: string): Promise<RestoreOutcome>;
}

export type Tx = Prisma.TransactionClient;
type Committed = { revision: number; updatedAt: Date };
const DELETED: Deleted = { outcome: 'DELETED' };
const metadataColumns = Prisma.sql`"id", "versionNumber", "sourceRevision", "name", "createdBy", "createdAt"`;

/**
 * The first statement, on the very connection that does the work, proves database and role, starts the server-side limit
 * and requires a clean transaction. The last check matters because the driver can return a connection to the pool after
 * a ROLLBACK that timed out: without it a later COMMIT could also commit the abandoned update.
 */
export const guardedTransaction = (prisma: PrismaClient, expected: Identity) => <T>(work: (tx: Tx) => Promise<T>): Promise<T> => prisma.$transaction(async (tx) => {
  const [live] = await tx.$queryRaw<{ db: string; role: string; clean: boolean }[]>`
    SELECT current_database() AS db, current_user AS role, pg_current_xact_id_if_assigned() IS NULL AS clean,
           set_config('transaction_timeout', ${String(TRANSACTION_BOUNDS.serverMs)}, true)`;
  if (!live || live.db !== expected.database || live.role !== expected.role || live.clean !== true) throw new Error('Unexpected database connection');
  return work(tx);
}, { maxWait: TRANSACTION_BOUNDS.maxWaitMs, timeout: TRANSACTION_BOUNDS.clientMs, isolationLevel: 'ReadCommitted' });

/**
 * The project's transaction-scoped advisory lock, then its permanent marker. Mutations and cleanup take it exclusively,
 * reads shared, so a read never sees half a cleanup and nothing writes after a marker commits. Always before row locks.
 */
export async function lockProject(tx: Tx, projectId: string, mode: 'exclusive' | 'shared'): Promise<boolean> {
  if (mode === 'exclusive') await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_NAMESPACE}::text || ${projectId}::uuid::text, 0))`;
  else await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${LOCK_NAMESPACE}::text || ${projectId}::uuid::text, 0))`;
  const [marker] = await tx.$queryRaw<{ found: number }[]>`SELECT 1 AS found FROM "DiagramDeletionTombstone" WHERE "projectId" = ${projectId}::uuid`;
  return !marker;
}

/** Any thrown error means unavailable, and for a mutation also "outcome unknown": repeating the same operation settles it. */
export function createDiagramStore(prisma: PrismaClient, expected: Identity): DiagramStore {
  const guarded = guardedTransaction(prisma, expected);

  const lockRow = async (tx: Tx, projectId: string): Promise<number | undefined> =>
    (await tx.$queryRaw<{ revision: number }[]>`SELECT "revision" FROM "Diagram" WHERE "projectId" = ${projectId}::uuid FOR UPDATE`)[0]?.revision;

  async function addReceipt(tx: Tx, projectId: string, actorId: string, operationId: string, requestHash: string, saved: Committed): Promise<SaveOutcome> {
    // Pruning first also frees an expired operation ID for a genuinely new save.
    await tx.$executeRaw`
      DELETE FROM "DiagramSaveOperation" WHERE "projectId" = ${projectId}::uuid
        AND ("revision" <= ${saved.revision - RECEIPT_LIMIT}::int OR "committedAt" <= clock_timestamp() - interval '24 hours')`;
    await tx.$executeRaw`
      INSERT INTO "DiagramSaveOperation" ("projectId", "operationId", "actorId", "requestHash", "revision", "committedAt")
      VALUES (${projectId}::uuid, ${operationId}::uuid, ${actorId}, ${requestHash}, ${saved.revision}::int, ${saved.updatedAt.toISOString()}::timestamptz)`;
    return { outcome: 'SAVED', revision: saved.revision, updatedAt: saved.updatedAt };
  }

  /** Save and restore share this receipt namespace. Checked before the current revision, so a committed retry gets its original answer. */
  async function receipt(tx: Tx, projectId: string, actorId: string, operationId: string, requestHash: string): Promise<SaveOutcome | null> {
    const [found] = await tx.$queryRaw<(Committed & { actorId: string; requestHash: string })[]>`
      SELECT "actorId", "requestHash", "revision", "committedAt" AS "updatedAt" FROM "DiagramSaveOperation"
      WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${operationId}::uuid AND "committedAt" > clock_timestamp() - interval '24 hours'`;
    if (!found) return null;
    return found.actorId === actorId && found.requestHash === requestHash
      ? { outcome: 'SAVED', revision: found.revision, updatedAt: found.updatedAt }
      : { outcome: 'IDEMPOTENCY_KEY_REUSED' };
  }

  async function replace(tx: Tx, projectId: string, actorId: string, expectedRevision: number, snapshot: Snapshot, schemaVersion: number): Promise<Committed | undefined> {
    return (await tx.$queryRaw<Committed[]>`
      UPDATE "Diagram" SET "snapshot" = ${JSON.stringify(snapshot)}::jsonb, "schemaVersion" = ${schemaVersion}::int,
        "revision" = "revision" + 1, "updatedAt" = clock_timestamp(), "updatedBy" = ${actorId}
      WHERE "projectId" = ${projectId}::uuid AND "revision" = ${expectedRevision}::int RETURNING "revision", "updatedAt"`)[0];
  }

  return {
    load: (projectId) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      const row = await tx.diagram.findUnique({ where: { projectId }, select: { schemaVersion: true, revision: true, snapshot: true, updatedAt: true } });
      return row
        ? { ...row, snapshot: row.snapshot as unknown as Snapshot }
        : { schemaVersion: SCHEMA_VERSION, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null };
    }),

    save: (projectId, actorId, request, requestHash) => guarded(async (tx): Promise<SaveOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      // The advisory lock serializes every mutation of this project, so everything read after it is current.
      let current = await lockRow(tx, projectId);
      if (current === undefined) {
        if (request.expectedRevision !== 0) return { outcome: 'REVISION_CONFLICT', currentRevision: 0 };
        const [created] = await tx.$queryRaw<Committed[]>`
          INSERT INTO "Diagram" ("projectId", "snapshot", "schemaVersion", "revision", "createdAt", "updatedAt", "updatedBy")
          SELECT ${projectId}::uuid, ${JSON.stringify(request.snapshot)}::jsonb, ${request.schemaVersion}::int, 1, t.now, t.now, ${actorId} FROM (SELECT clock_timestamp() AS now) t
          ON CONFLICT ("projectId") DO NOTHING RETURNING "revision", "updatedAt"`;
        if (created) return addReceipt(tx, projectId, actorId, request.operationId, requestHash, created);
        current = await lockRow(tx, projectId);
        if (current === undefined) throw new Error('Diagram disappeared');
      }
      const replayed = await receipt(tx, projectId, actorId, request.operationId, requestHash);
      if (replayed) return replayed;
      const updated = await replace(tx, projectId, actorId, request.expectedRevision, request.snapshot, request.schemaVersion);
      return updated ? addReceipt(tx, projectId, actorId, request.operationId, requestHash, updated) : { outcome: 'REVISION_CONFLICT', currentRevision: current };
    }),

    createVersion: (projectId, actorId, request, requestHash) => guarded(async (tx): Promise<CreateVersionOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      // Retry lookup precedes the cap and revision checks; creation IDs live as long as their checkpoint.
      const [existing] = await tx.$queryRaw<(VersionMetadata & { requestHash: string })[]>`
        SELECT ${metadataColumns}, "requestHash" FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${request.operationId}::uuid`;
      if (existing) {
        const { requestHash: stored, ...version } = existing;
        return stored === requestHash ? { outcome: 'CREATED', version } : { outcome: 'IDEMPOTENCY_KEY_REUSED' };
      }
      const current = await lockRow(tx, projectId);
      if (current === undefined) return { outcome: 'DIAGRAM_NOT_SAVED' };
      if (current !== request.expectedRevision) return { outcome: 'REVISION_CONFLICT', currentRevision: current };
      const [{ count, next }] = await tx.$queryRaw<{ count: number; next: number }[]>`
        SELECT count(*)::int AS count, (coalesce(max("versionNumber"), 0) + 1)::int AS next FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid`;
      if (count >= VERSION_LIMIT) return { outcome: 'VERSION_LIMIT_REACHED' };
      // R2: the locked source is validated first; corrupt or unsupported content fails closed and never takes a slot.
      const [source] = await tx.$queryRaw<{ schemaVersion: number; snapshot: unknown }[]>`
        SELECT "schemaVersion", "snapshot" FROM "Diagram" WHERE "projectId" = ${projectId}::uuid AND "revision" = ${request.expectedRevision}::int`;
      if (!source) throw new Error('Diagram changed under lock');
      if (source.schemaVersion !== SCHEMA_VERSION) throw new Error('Unsupported stored schema');
      validateSnapshot(source.snapshot);
      // The snapshot is copied inside the database from the locked, server-confirmed row: never from the client.
      const [version] = await tx.$queryRaw<VersionMetadata[]>`
        INSERT INTO "DiagramVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "snapshot", "schemaVersion", "createdBy", "createdAt", "operationId", "requestHash")
        SELECT gen_random_uuid(), d."projectId", ${next}::int, d."revision", ${request.name}, d."snapshot", d."schemaVersion", ${actorId}, clock_timestamp(), ${request.operationId}::uuid, ${requestHash}
        FROM "Diagram" d WHERE d."projectId" = ${projectId}::uuid AND d."revision" = ${request.expectedRevision}::int
        RETURNING ${metadataColumns}`;
      if (!version) throw new Error('Diagram changed under lock');
      return { outcome: 'CREATED', version };
    }),

    listVersions: (projectId) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      return tx.$queryRaw<VersionMetadata[]>`
        SELECT ${metadataColumns} FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid ORDER BY "versionNumber" DESC LIMIT ${VERSION_LIMIT}::int`;
    }),

    getVersion: (projectId, versionId) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      const [row] = await tx.$queryRaw<(VersionMetadata & { schemaVersion: number; snapshot: unknown })[]>`
        SELECT ${metadataColumns}, "schemaVersion", "snapshot" FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid AND "id" = ${versionId}::uuid`;
      if (!row) return { outcome: 'VERSION_NOT_FOUND' as const };
      // Corrupt or unsupported stored content fails closed (thrown: unavailable).
      if (row.schemaVersion !== SCHEMA_VERSION) throw new Error('Unsupported stored schema');
      return { ...row, snapshot: validateSnapshot(row.snapshot) };
    }),

    restore: (projectId, actorId, versionId, request, requestHash) => guarded(async (tx): Promise<RestoreOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      // Without a stored diagram there are no versions and no receipts.
      const current = await lockRow(tx, projectId);
      if (current === undefined) return { outcome: 'VERSION_NOT_FOUND' };
      const replayed = await receipt(tx, projectId, actorId, request.operationId, requestHash);
      if (replayed) return replayed;
      const [version] = await tx.$queryRaw<{ schemaVersion: number; snapshot: unknown }[]>`
        SELECT "schemaVersion", "snapshot" FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid AND "id" = ${versionId}::uuid`;
      if (!version) return { outcome: 'VERSION_NOT_FOUND' };
      if (version.schemaVersion !== SCHEMA_VERSION) throw new Error('Unsupported stored schema');
      const snapshot = validateSnapshot(version.snapshot);
      const updated = await replace(tx, projectId, actorId, request.expectedRevision, snapshot, version.schemaVersion);
      return updated ? addReceipt(tx, projectId, actorId, request.operationId, requestHash, updated) : { outcome: 'REVISION_CONFLICT', currentRevision: current };
    }),
  };
}
