import { PrismaClient } from './generated/client';
import { ClassifiedDeletion, SourceRecord, coordinateId } from './deletion-record';
import { LOCK_NAMESPACE, Tx, guardedTransaction } from './diagram-store';
import { Identity } from './probe';

export type DeletionResult =
  | { outcome: 'DELETED'; diagrams: number; versions: number; receipts: number }
  | { outcome: 'DUPLICATE' }
  | { outcome: 'QUARANTINED'; reason: string };

async function quarantine(tx: Tx, source: SourceRecord, reason: string, payloadHash: string): Promise<DeletionResult> {
  const id = coordinateId(source);
  await tx.$executeRaw`
    INSERT INTO "DiagramDeletionQuarantine" ("id", "topic", "partition", "offset", "reason", "payloadHash", "createdAt")
    VALUES (${id}::uuid, ${source.topic}, ${source.partition}::int, ${source.offset}, ${reason}, ${payloadHash}, clock_timestamp())
    ON CONFLICT DO NOTHING`;
  const [stored] = await tx.$queryRaw<{ id: string; reason: string; payloadHash: string }[]>`
    SELECT "id"::text AS id, "reason", "payloadHash" FROM "DiagramDeletionQuarantine"
    WHERE "topic" = ${source.topic} AND "partition" = ${source.partition}::int AND "offset" = ${source.offset}`;
  // The same coordinate with different bytes means the log was rewritten: stop rather than guess.
  if (!stored || stored.id !== id || stored.reason !== reason || stored.payloadHash !== payloadHash) throw new Error('SOURCE_COORDINATE_CONFLICT');
  console.error(JSON.stringify({ code: 'DIAGRAM_DELETION_QUARANTINED', reason, partition: source.partition, offset: source.offset }));
  return { outcome: 'QUARANTINED', reason };
}

/**
 * One transaction for one record, under the project's exclusive advisory lock: permanent marker and event identity, then
 * checkpoints, receipts and the current diagram (children first, the RESTRICT foreign keys stay). A thrown error commits
 * nothing, so the caller must not acknowledge the offset.
 */
export function createDeletionStore(prisma: PrismaClient, expected: Identity) {
  const guarded = guardedTransaction(prisma, expected);
  return {
    apply: (source: SourceRecord, record: ClassifiedDeletion, provenance: 'KAFKA' = 'KAFKA'): Promise<DeletionResult> => guarded(async (tx) => {
      if (record.kind === 'invalid') return quarantine(tx, source, record.reason, record.payloadHash);
      const { event, fingerprint } = record;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_NAMESPACE}::text || ${event.projectId}::uuid::text, 0))`;
      const markers = await tx.$queryRaw<{ projectId: string; eventId: string; fingerprint: string }[]>`
        SELECT "projectId"::text AS "projectId", "eventId"::text AS "eventId", "fingerprint" FROM "DiagramDeletionTombstone"
        WHERE "projectId" = ${event.projectId}::uuid OR "eventId" = ${event.eventId}::uuid`;
      if (markers.length) {
        const same = markers.length === 1 && markers[0].projectId === event.projectId && markers[0].eventId === event.eventId && markers[0].fingerprint === fingerprint;
        // A prior deletion identity is never overridden; a mismatch cannot clean up anything.
        return same ? { outcome: 'DUPLICATE' } : quarantine(tx, source, 'IDENTITY_CONFLICT', record.payloadHash);
      }
      await tx.$executeRaw`
        INSERT INTO "DiagramDeletionTombstone" ("projectId", "eventId", "fingerprint", "deletedAt", "processedAt", "provenance", "sourceTopic", "sourcePartition", "sourceOffset")
        VALUES (${event.projectId}::uuid, ${event.eventId}::uuid, ${fingerprint}, ${event.occurredAt}::timestamptz, clock_timestamp(), ${provenance}, ${source.topic}, ${source.partition}::int, ${source.offset})`;
      const versions = await tx.$executeRaw`DELETE FROM "DiagramVersion" WHERE "projectId" = ${event.projectId}::uuid`;
      const receipts = await tx.$executeRaw`DELETE FROM "DiagramSaveOperation" WHERE "projectId" = ${event.projectId}::uuid`;
      const diagrams = await tx.$executeRaw`DELETE FROM "Diagram" WHERE "projectId" = ${event.projectId}::uuid`;
      // V2.03 unit 05: the board goes in the same transaction, under the same marker.
      await tx.$executeRaw`DELETE FROM "BoardSaveOperation" WHERE "projectId" = ${event.projectId}::uuid`;
      await tx.$executeRaw`DELETE FROM "Board" WHERE "projectId" = ${event.projectId}::uuid`;
      return { outcome: 'DELETED', diagrams, versions, receipts };
    }),
  };
}
