import { randomUUID } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { FailurePublisherShutdownError } from './failure-sender';

type ClaimedFailure = {id:string; reason:string; attemptCount:number; eventId:string|null; quarantineId:string|null; createdAt:Date};
export async function publishFailure(db:PrismaClient, send:(id:string,payload:string)=>Promise<void>, onlyFailureId:string | null = null, environment:'isolated-test'|'local-development' = 'isolated-test'):Promise<boolean> {
  const token=randomUUID();
  const rows=await db.$queryRaw<ClaimedFailure[]>`WITH candidate AS (SELECT "id" FROM "FailureOutbox" WHERE (("status"='PENDING' AND "nextAttemptAt"<=now()) OR ("status"='PROCESSING' AND "leaseExpiresAt"<=now())) AND "environment"=${environment} AND (${onlyFailureId}::uuid IS NULL OR "id"=${onlyFailureId}::uuid) ORDER BY "createdAt", "id" FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE "FailureOutbox" f SET "status"='PROCESSING', "claimToken"=${token}::uuid, "leaseExpiresAt"=now()+interval '60 seconds', "attemptCount"=f."attemptCount"+1 FROM candidate WHERE f."id"=candidate."id" RETURNING f.*`;
  const failure=rows[0]; if(!failure) return false;
  try {
    const source=failure.eventId ? await db.notificationJob.findUniqueOrThrow({where:{eventId:failure.eventId},select:{eventId:true,projectId:true,grantId:true,attemptCount:true,environment:true}}) : await db.eventQuarantine.findUniqueOrThrow({where:{id:failure.quarantineId ?? ''},select:{topic:true,partition:true,offset:true}});
    if ('environment' in source ? source.environment !== environment : (environment === 'local-development' ? source.topic !== 'archloom-local-project-access' : source.topic === 'archloom-local-project-access')) throw new Error('FAILURE_ENVIRONMENT_MISMATCH');
    const payload=JSON.stringify({version:1,failureId:failure.id,category:failure.eventId?'DELIVERY':'INGESTION',code:failure.reason,attemptCount:'attemptCount' in source ? source.attemptCount : 0,occurredAt:failure.createdAt.toISOString(),source});
    await send(failure.id,payload);
    await db.$executeRaw`UPDATE "FailureOutbox" SET "status"='PUBLISHED', "publishedAt"=now(), "claimToken"=NULL, "leaseExpiresAt"=NULL WHERE "id"=${failure.id}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()`;
  } catch (error) {
    const seconds=Math.min(60,2 ** Math.min(failure.attemptCount-1,6));
    const delay=Math.max(1000,Math.min(60000,Math.round(seconds*1000*(0.5+Math.random()*0.5))));
    try { await db.$executeRaw`UPDATE "FailureOutbox" SET "status"='PENDING', "nextAttemptAt"=now()+${delay} * interval '1 millisecond', "claimToken"=NULL, "leaseExpiresAt"=NULL WHERE "id"=${failure.id}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()`; }
    catch (updateError) { if (!(error instanceof FailurePublisherShutdownError)) throw updateError; }
    if (error instanceof FailurePublisherShutdownError) throw error;
  }
  return true;
}
