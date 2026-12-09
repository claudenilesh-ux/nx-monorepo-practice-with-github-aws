/**
 * Feature 13.06 A5: historical orphan reconciliation. Existence comes from the Project Service (no cross-service database
 * access) and fails closed: only an exact, request-bound answer counts. Existing records are only ever dry-run here;
 * cleanup of existing data needs separate developer authorization and is not offered by any entry point.
 */
import { createHash, randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { EXISTS_PATH, isProjectId, signExistenceToken } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { discard, readJson, withDeadline } from '../../../libs/service-auth/src';
import { AccessConfig, assertAccessUrl } from './access-config';
import { LOCK_NAMESPACE, guardedTransaction } from './diagram-store';
import { PrismaClient } from './generated/client';
import { Identity } from './probe';

export type Existence = 'EXISTS' | 'MISSING' | 'UNCERTAIN';
export type ExistenceCheck = (projectId: string) => Promise<Existence>;

/**
 * Never throws; anything but an exact { projectId, exists: boolean } for this project, validated within the deadline, is
 * UNCERTAIN. 13.07b: one deadline from entry (default 2,000 ms) covers validation, signing, transport, body and response
 * validation, with the 13.07a owned timer and body/transport cancellation (`withDeadline`), so a stalled body cannot keep
 * the caller or the request open and a late answer, negative or positive, is never accepted.
 */
export async function projectExistence(projectId: string, options: AccessConfig['project'] & { timeoutMs?: number }): Promise<Existence> {
  return withDeadline<Existence>(options.timeoutMs ?? 2000, 'UNCERTAIN', async ({ transport, body, assertInTime }) => {
    const url = new URL(EXISTS_PATH, assertAccessUrl(options.url));
    const token = signExistenceToken({ projectId }, options.key, options.keyId);
    assertInTime();
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: transport,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ projectId }),
    });
    if (response.status !== 200) { discard(response.body); return 'UNCERTAIN'; }
    const data = await readJson(response, body);
    assertInTime();
    if (Object.keys(data).length !== 2 || data.projectId !== projectId || typeof data.exists !== 'boolean') return 'UNCERTAIN';
    return data.exists ? 'EXISTS' : 'MISSING';
  });
}

export interface DryRun { checked: number; exists: number; missing: string[]; uncertain: string[] }

/** Read-only: every stored diagram or board (unit 05) without a deletion marker, classified one at a time. Nothing is changed. */
export async function reconciliationDryRun(prisma: PrismaClient, expected: Identity, check: ExistenceCheck): Promise<DryRun> {
  const rows = await guardedTransaction(prisma, expected)((tx) => tx.$queryRaw<{ projectId: string }[]>`
    SELECT d."projectId"::text AS "projectId" FROM (SELECT "projectId" FROM "Diagram" UNION SELECT "projectId" FROM "Board") d
    WHERE NOT EXISTS (SELECT 1 FROM "DiagramDeletionTombstone" t WHERE t."projectId" = d."projectId") ORDER BY d."projectId"`);
  const result: DryRun = { checked: rows.length, exists: 0, missing: [], uncertain: [] };
  for (const { projectId } of rows) {
    const existence = await check(projectId);
    if (existence === 'EXISTS') result.exists++;
    else (existence === 'MISSING' ? result.missing : result.uncertain).push(projectId);
  }
  return result;
}

export type ReconcileOutcome = { outcome: 'DELETED'; diagrams: number; versions: number; receipts: number } | { outcome: 'DUPLICATE' } | { outcome: 'REFUSED'; existence: Existence };

/**
 * The cleanup a separately authorized reconciliation would run, for one project: a fresh MISSING proof, then the same
 * lock, permanent marker (provenance RECONCILIATION) and atomic removal as a Kafka deletion. Cleanup role only.
 * ponytail: no CLI calls this; tests use it on new synthetic fixtures. A batch runner waits for developer approval.
 */
export async function reconcileMissingProject(prisma: PrismaClient, expected: Identity, projectId: string, check: ExistenceCheck): Promise<ReconcileOutcome> {
  if (!isProjectId(projectId)) throw new Error('Invalid project ID');
  const existence = await check(projectId);
  if (existence !== 'MISSING') return { outcome: 'REFUSED', existence };
  return guardedTransaction(prisma, expected)(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_NAMESPACE}::text || ${projectId}::uuid::text, 0))`;
    const [marker] = await tx.$queryRaw<{ projectId: string }[]>`SELECT "projectId"::text AS "projectId" FROM "DiagramDeletionTombstone" WHERE "projectId" = ${projectId}::uuid`;
    if (marker) return { outcome: 'DUPLICATE' } as const;
    const fingerprint = createHash('sha256').update(`RECONCILIATION:${projectId}`).digest('hex');
    await tx.$executeRaw`
      INSERT INTO "DiagramDeletionTombstone" ("projectId", "eventId", "fingerprint", "deletedAt", "processedAt", "provenance", "sourceTopic", "sourcePartition", "sourceOffset")
      VALUES (${projectId}::uuid, ${randomUUID()}::uuid, ${fingerprint}, clock_timestamp(), clock_timestamp(), 'RECONCILIATION', NULL, NULL, NULL)`;
    const versions = await tx.$executeRaw`DELETE FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid`;
    const receipts = await tx.$executeRaw`DELETE FROM "DiagramSaveOperation" WHERE "projectId" = ${projectId}::uuid`;
    const diagrams = await tx.$executeRaw`DELETE FROM "Diagram" WHERE "projectId" = ${projectId}::uuid`;
    // V2.03 unit 05: the board goes in the same transaction, under the same marker.
    await tx.$executeRaw`DELETE FROM "BoardSaveOperation" WHERE "projectId" = ${projectId}::uuid`;
    await tx.$executeRaw`DELETE FROM "Board" WHERE "projectId" = ${projectId}::uuid`;
    return { outcome: 'DELETED', diagrams, versions, receipts } as const;
  });
}
