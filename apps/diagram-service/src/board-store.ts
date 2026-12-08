import { PrismaClient } from './generated/client';
import { BOARD_SCHEMA_VERSION, BoardDocument, BoardSaveRequest } from './board';
import { RECEIPT_LIMIT, Tx, guardedTransaction, lockProject } from './diagram-store';
import { Identity } from './probe';

/**
 * V2.03 unit 05 (A1.4, A1.5): the project's Magic Canvas documents, beside its diagram. One row per project and scope:
 * scope 'project' is the shared board, a user ID scope is that member's own conversation. Same transaction guard,
 * per-project advisory lock, deletion marker and receipt rules as diagram-store.ts; only the tables differ.
 */
type Deleted = { outcome: 'DELETED' };
type Committed = { revision: number; updatedAt: Date };
export interface LoadedDocument { schemaVersion: number; revision: number; document: BoardDocument | null; updatedAt: Date | null }
export type BoardSaveOutcome =
  | { outcome: 'SAVED'; revision: number; updatedAt: Date }
  | { outcome: 'REVISION_CONFLICT'; currentRevision: number }
  | { outcome: 'IDEMPOTENCY_KEY_REUSED' }
  | Deleted;
export interface BoardStore {
  load(projectId: string, scope: string): Promise<LoadedDocument | Deleted>;
  save(projectId: string, scope: string, actorId: string, request: BoardSaveRequest, requestHash: string): Promise<BoardSaveOutcome>;
}

const DELETED: Deleted = { outcome: 'DELETED' };

/** Any thrown error means unavailable, and for a save also "outcome unknown": repeating the same operation settles it. */
export function createBoardStore(prisma: PrismaClient, expected: Identity): BoardStore {
  const guarded = guardedTransaction(prisma, expected);

  const lockRow = async (tx: Tx, projectId: string, scope: string): Promise<number | undefined> =>
    (await tx.$queryRaw<{ revision: number }[]>`
      SELECT "revision" FROM "Board" WHERE "projectId" = ${projectId}::uuid AND "scope" = ${scope} FOR UPDATE`)[0]?.revision;

  async function addReceipt(tx: Tx, projectId: string, scope: string, actorId: string, operationId: string, requestHash: string, saved: Committed): Promise<BoardSaveOutcome> {
    await tx.$executeRaw`
      DELETE FROM "BoardSaveOperation" WHERE "projectId" = ${projectId}::uuid AND "scope" = ${scope}
        AND ("revision" <= ${saved.revision - RECEIPT_LIMIT}::int OR "committedAt" <= clock_timestamp() - interval '24 hours')`;
    await tx.$executeRaw`
      INSERT INTO "BoardSaveOperation" ("projectId", "scope", "operationId", "actorId", "requestHash", "revision", "committedAt")
      VALUES (${projectId}::uuid, ${scope}, ${operationId}::uuid, ${actorId}, ${requestHash}, ${saved.revision}::int, ${saved.updatedAt.toISOString()}::timestamptz)`;
    return { outcome: 'SAVED', revision: saved.revision, updatedAt: saved.updatedAt };
  }

  /** A1.5: the same ID with the same actor and payload (the fingerprint covers scope) replays; anything else is reuse. */
  async function receipt(tx: Tx, projectId: string, actorId: string, operationId: string, requestHash: string): Promise<BoardSaveOutcome | null> {
    const [found] = await tx.$queryRaw<(Committed & { actorId: string; requestHash: string })[]>`
      SELECT "actorId", "requestHash", "revision", "committedAt" AS "updatedAt" FROM "BoardSaveOperation"
      WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${operationId}::uuid AND "committedAt" > clock_timestamp() - interval '24 hours'`;
    if (!found) return null;
    return found.actorId === actorId && found.requestHash === requestHash
      ? { outcome: 'SAVED', revision: found.revision, updatedAt: found.updatedAt }
      : { outcome: 'IDEMPOTENCY_KEY_REUSED' };
  }

  return {
    load: (projectId, scope) => guarded(async (tx) => {
      if (!(await lockProject(tx, projectId, 'shared'))) return DELETED;
      const [row] = await tx.$queryRaw<{ schemaVersion: number; revision: number; document: BoardDocument; updatedAt: Date }[]>`
        SELECT "schemaVersion", "revision", "document", "updatedAt" FROM "Board" WHERE "projectId" = ${projectId}::uuid AND "scope" = ${scope}`;
      if (!row) return { schemaVersion: BOARD_SCHEMA_VERSION, revision: 0, document: null, updatedAt: null };
      // Unsupported stored content fails closed (thrown: unavailable).
      if (row.schemaVersion !== BOARD_SCHEMA_VERSION) throw new Error('Unsupported stored schema');
      return row;
    }),

    save: (projectId, scope, actorId, request, requestHash) => guarded(async (tx): Promise<BoardSaveOutcome> => {
      if (!(await lockProject(tx, projectId, 'exclusive'))) return DELETED;
      // A retried commit replays before any revision check, so an unknown outcome never turns into a conflict.
      const replayed = await receipt(tx, projectId, actorId, request.operationId, requestHash);
      if (replayed) return replayed;
      const document = JSON.stringify(request.document);
      const current = await lockRow(tx, projectId, scope);
      if (current === undefined) {
        if (request.expectedRevision !== 0) return { outcome: 'REVISION_CONFLICT', currentRevision: 0 };
        // The exclusive project lock serializes every save of this project, so no other first save can be in between.
        const [created] = await tx.$queryRaw<Committed[]>`
          INSERT INTO "Board" ("projectId", "scope", "document", "schemaVersion", "revision", "createdAt", "updatedAt", "updatedBy")
          SELECT ${projectId}::uuid, ${scope}, ${document}::jsonb, ${request.schemaVersion}::int, 1, t.now, t.now, ${actorId}
          FROM (SELECT clock_timestamp() AS now) t RETURNING "revision", "updatedAt"`;
        return addReceipt(tx, projectId, scope, actorId, request.operationId, requestHash, created);
      }
      // A1.5: compare and increment in one statement.
      const [updated] = await tx.$queryRaw<Committed[]>`
        UPDATE "Board" SET "document" = ${document}::jsonb, "schemaVersion" = ${request.schemaVersion}::int,
          "revision" = "revision" + 1, "updatedAt" = clock_timestamp(), "updatedBy" = ${actorId}
        WHERE "projectId" = ${projectId}::uuid AND "scope" = ${scope} AND "revision" = ${request.expectedRevision}::int
        RETURNING "revision", "updatedAt"`;
      return updated ? addReceipt(tx, projectId, scope, actorId, request.operationId, requestHash, updated) : { outcome: 'REVISION_CONFLICT', currentRevision: current };
    }),
  };
}
