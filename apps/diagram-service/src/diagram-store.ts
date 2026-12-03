import { Prisma, PrismaClient } from './generated/client';
import { Identity } from './probe';
import { SaveRequest, SCHEMA_VERSION, Snapshot } from './snapshot';

export const RECEIPT_LIMIT = 1000;
/** Waiting for a connection, then the whole transaction as PostgreSQL enforces it, then the client's own later limit. */
export const TRANSACTION_BOUNDS = { maxWaitMs: 2000, serverMs: 3000, clientMs: 4000 } as const;

export interface LoadedDiagram { schemaVersion: number; revision: number; snapshot: Snapshot; updatedAt: Date | null }
export type SaveOutcome =
  | { outcome: 'SAVED'; revision: number; updatedAt: Date }
  | { outcome: 'REVISION_CONFLICT'; currentRevision: number }
  | { outcome: 'IDEMPOTENCY_KEY_REUSED' };
export interface DiagramStore {
  load(projectId: string): Promise<LoadedDiagram>;
  save(projectId: string, actorId: string, request: SaveRequest, requestHash: string): Promise<SaveOutcome>;
}

type Tx = Prisma.TransactionClient;
type Committed = { revision: number; updatedAt: Date };

/** Any thrown error means unavailable, and for a save also "outcome unknown": repeating the same operation settles it. */
export function createDiagramStore(prisma: PrismaClient, expected: Identity): DiagramStore {
  /**
   * The first statement, on the very connection that does the work, proves database and role, starts the server-side
   * limit and requires a clean transaction. The last check matters because the driver can return a connection to the pool
   * after a ROLLBACK that timed out: without it a later COMMIT could also commit the abandoned snapshot update.
   */
  const guarded = <T>(work: (tx: Tx) => Promise<T>): Promise<T> => prisma.$transaction(async (tx) => {
    const [live] = await tx.$queryRaw<{ db: string; role: string; clean: boolean }[]>`
      SELECT current_database() AS db, current_user AS role, pg_current_xact_id_if_assigned() IS NULL AS clean,
             set_config('transaction_timeout', ${String(TRANSACTION_BOUNDS.serverMs)}, true)`;
    if (!live || live.db !== expected.database || live.role !== expected.role || live.clean !== true) throw new Error('Unexpected database connection');
    return work(tx);
  }, { maxWait: TRANSACTION_BOUNDS.maxWaitMs, timeout: TRANSACTION_BOUNDS.clientMs, isolationLevel: 'ReadCommitted' });

  const lock = async (tx: Tx, projectId: string): Promise<number | undefined> =>
    (await tx.$queryRaw<{ revision: number }[]>`SELECT "revision" FROM "Diagram" WHERE "projectId" = ${projectId}::uuid FOR UPDATE`)[0]?.revision;

  async function addReceipt(tx: Tx, projectId: string, actorId: string, request: SaveRequest, requestHash: string, saved: Committed): Promise<SaveOutcome> {
    // Pruning first also frees an expired operation ID for a genuinely new save.
    await tx.$executeRaw`
      DELETE FROM "DiagramSaveOperation" WHERE "projectId" = ${projectId}::uuid
        AND ("revision" <= ${saved.revision - RECEIPT_LIMIT}::int OR "committedAt" <= clock_timestamp() - interval '24 hours')`;
    await tx.$executeRaw`
      INSERT INTO "DiagramSaveOperation" ("projectId", "operationId", "actorId", "requestHash", "revision", "committedAt")
      VALUES (${projectId}::uuid, ${request.operationId}::uuid, ${actorId}, ${requestHash}, ${saved.revision}::int, ${saved.updatedAt.toISOString()}::timestamptz)`;
    return { outcome: 'SAVED', revision: saved.revision, updatedAt: saved.updatedAt };
  }

  return {
    load: (projectId) => guarded(async (tx) => {
      const row = await tx.diagram.findUnique({ where: { projectId }, select: { schemaVersion: true, revision: true, snapshot: true, updatedAt: true } });
      return row
        ? { ...row, snapshot: row.snapshot as unknown as Snapshot }
        : { schemaVersion: SCHEMA_VERSION, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null };
    }),

    save: (projectId, actorId, request, requestHash) => guarded(async (tx): Promise<SaveOutcome> => {
      const snapshot = JSON.stringify(request.snapshot);
      // The row lock serializes savers of one diagram, so everything read after it is current.
      let current = await lock(tx, projectId);
      if (current === undefined) {
        if (request.expectedRevision !== 0) return { outcome: 'REVISION_CONFLICT', currentRevision: 0 };
        const [created] = await tx.$queryRaw<Committed[]>`
          INSERT INTO "Diagram" ("projectId", "snapshot", "schemaVersion", "revision", "createdAt", "updatedAt", "updatedBy")
          SELECT ${projectId}::uuid, ${snapshot}::jsonb, ${request.schemaVersion}::int, 1, t.now, t.now, ${actorId} FROM (SELECT clock_timestamp() AS now) t
          ON CONFLICT ("projectId") DO NOTHING RETURNING "revision", "updatedAt"`;
        if (created) return addReceipt(tx, projectId, actorId, request, requestHash, created);
        // A concurrent first save won the primary key; continue against its committed row.
        current = await lock(tx, projectId);
        if (current === undefined) throw new Error('Diagram disappeared');
      }

      // Before the revision check, so a retry whose first attempt already committed gets its original receipt.
      const [receipt] = await tx.$queryRaw<(Committed & { actorId: string; requestHash: string })[]>`
        SELECT "actorId", "requestHash", "revision", "committedAt" AS "updatedAt" FROM "DiagramSaveOperation"
        WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${request.operationId}::uuid AND "committedAt" > clock_timestamp() - interval '24 hours'`;
      if (receipt) {
        return receipt.actorId === actorId && receipt.requestHash === requestHash
          ? { outcome: 'SAVED', revision: receipt.revision, updatedAt: receipt.updatedAt }
          : { outcome: 'IDEMPOTENCY_KEY_REUSED' };
      }

      const [updated] = await tx.$queryRaw<Committed[]>`
        UPDATE "Diagram" SET "snapshot" = ${snapshot}::jsonb, "schemaVersion" = ${request.schemaVersion}::int,
          "revision" = "revision" + 1, "updatedAt" = clock_timestamp(), "updatedBy" = ${actorId}
        WHERE "projectId" = ${projectId}::uuid AND "revision" = ${request.expectedRevision}::int RETURNING "revision", "updatedAt"`;
      return updated ? addReceipt(tx, projectId, actorId, request, requestHash, updated) : { outcome: 'REVISION_CONFLICT', currentRevision: current };
    }),
  };
}
