import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { resolveNotificationAccess } from './access-client';
import { openSnapshot, retryAt, sealSnapshot } from './delivery-policy';
import { MockProvider } from './mock-provider';
import { renderProjectAccessEmail } from './email-template';
import { SmtpConfiguration, SmtpTransport, sendSmtp, validateSmtpConfiguration } from './smtp-adapter';

type Claim = {eventId:string; grantId:string; projectId:string; recipientUserId:string; expiresAt:Date; attemptCount:number; possibleSend:boolean; snapshot:Uint8Array|null; payloadFingerprint:string|null; mode:string; environment:string; claimedAt:Date; firstAttemptAt:Date|null};
type Access = Awaited<ReturnType<typeof resolveNotificationAccess>>;

export async function deliverOne(db: PrismaClient, key: Buffer, access: (job: Claim) => Promise<Access>, onlyEventId: string | null = null, behavior: 'accept' | 'lost-response' | 'transient' | 'rate-limit' | 'permanent' | 'key-conflict' | 'network' = 'accept', retryAfterSeconds = 120, afterAcceptance?: () => void, afterReservation?: () => void, smtp?: SmtpConfiguration & {transport:SmtpTransport}, environment: 'isolated-test' | 'local-development' = 'isolated-test'): Promise<boolean> {
  if (smtp && environment !== 'local-development') throw new Error('INVALID_DELIVERY_MODE');
  const token = randomUUID();
  const expectedMode = smtp ? 'smtp' : 'mock';
  const maxAttempts = 3;
  const rows = await db.$queryRaw<Claim[]>`
    WITH candidate AS (SELECT "eventId" FROM "NotificationJob" WHERE
      (("status" IN ('PENDING','RETRY_PENDING') AND "nextAttemptAt" <= now()) OR
      ("status" = 'PROCESSING' AND "leaseExpiresAt" <= now())) AND "mode"=${expectedMode} AND "environment"=${environment} AND (${onlyEventId}::uuid IS NULL OR "eventId"=${onlyEventId}::uuid)
      ORDER BY "createdAt", "eventId" FOR UPDATE SKIP LOCKED LIMIT 1)
    UPDATE "NotificationJob" j SET "status"='PROCESSING', "claimToken"=${token}::uuid,
      "leaseExpiresAt"=now()+interval '60 seconds', "updatedAt"=now()
    FROM candidate WHERE j."eventId"=candidate."eventId" RETURNING j.*, now() AS "claimedAt"`;
  const job=rows[0]; if (!job) return false;
  const finish = async (status:'FAILED'|'CANCELLED'|'SENT', reason:string, acceptanceId?:string) => {
    await db.$transaction(async tx => {
      const updated = await tx.$queryRaw<{eventId:string}[]>`UPDATE "NotificationJob" SET "status"=${status}, "reason"=${reason}, "acceptanceId"=${acceptanceId ?? null}, "possibleSend"=CASE WHEN ${status} IN ('SENT','CANCELLED') OR ${reason} IN ('PROVIDER_REJECTED','ATTEMPTS_EXHAUSTED','INVALID_CONFIGURATION','INVALID_PAYLOAD','AUTH_OR_CONFIG','IDEMPOTENCY_CONFLICT','PERMANENT') THEN false ELSE "possibleSend" END, "claimToken"=NULL, "leaseExpiresAt"=NULL, "snapshot"=NULL, "updatedAt"=now() WHERE "eventId"=${job.eventId}::uuid AND "status"='PROCESSING' AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now() RETURNING "eventId"`;
      if (updated.length && status === 'FAILED') await tx.failureOutbox.createMany({data:[{id:randomUUID(),eventId:job.eventId,reason,environment}],skipDuplicates:true});
    });
  };
  const retryAccess = async () => {
    await db.$executeRaw`UPDATE "NotificationJob" SET "status"='RETRY_PENDING', "nextAttemptAt"=now()+interval '60 seconds', "claimToken"=NULL, "leaseExpiresAt"=NULL, "updatedAt"=now() WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()`;
  };
  if (job.mode !== expectedMode || job.environment !== environment) { await finish('FAILED','MODE_MISMATCH'); return true; }
  // Without a provider idempotency key, an attempt of unknown outcome must never be repeated.
  if (smtp && job.possibleSend) { await finish('FAILED','DELIVERY_UNKNOWN'); return true; }
  if (job.expiresAt.getTime() <= job.claimedAt.getTime()) { await finish(job.possibleSend?'FAILED':'CANCELLED',job.possibleSend?'DELIVERY_UNKNOWN':'EXPIRED'); return true; }
  const result=await access(job);
  if (result.status === 'TEMPORARY_FAILURE') { await retryAccess(); return true; }
  if (result.status === 'AUTH_OR_CONFIG_FAILURE') { await finish('FAILED',job.possibleSend?'DELIVERY_UNKNOWN':'ACCESS_AUTH_CONFIG'); return true; }
  if (result.status === 'INVALID') { await finish(job.possibleSend?'FAILED':'CANCELLED',job.possibleSend?'DELIVERY_UNKNOWN':result.reason); return true; }
  if (result.status !== 'VALID') { await finish('FAILED','ACCESS_AUTH_CONFIG'); return true; }
  let smtpBody='';
  let payload:Buffer;
  if (smtp) {
    try {
      if (!validateSmtpConfiguration(smtp) || typeof smtp.transport !== 'function') throw new Error('INVALID_PROVIDER_CONFIGURATION');
      const rendered=renderProjectAccessEmail({projectId:job.projectId,projectName:result.projectName,role:result.role,origin:smtp.origin});
      smtpBody=JSON.stringify({from:smtp.from,to:[result.email],subject:rendered.subject,html:rendered.html,text:rendered.text});
      payload=Buffer.from(JSON.stringify({version:3,account:[smtp.host,smtp.user],body:smtpBody}));
    } catch { await finish('FAILED','PROVIDER_CONFIG'); return true; }
  } else payload=Buffer.from(JSON.stringify({version:1,eventId:job.eventId,projectId:job.projectId,grantId:job.grantId,recipientUserId:job.recipientUserId,role:result.role,projectName:result.projectName,email:result.email}));
  const fingerprint=createHash('sha256').update(payload).digest('hex');
  if (job.snapshot || job.payloadFingerprint || job.possibleSend) {
    let frozen: Buffer;
    try {
      if (!job.snapshot || !job.payloadFingerprint) throw new Error('INVALID_SNAPSHOT');
      frozen = openSnapshot(Buffer.from(job.snapshot),key);
      if (createHash('sha256').update(frozen).digest('hex') !== job.payloadFingerprint) throw new Error('INVALID_SNAPSHOT');
    } catch { await finish('FAILED',job.possibleSend ? 'DELIVERY_UNKNOWN' : 'SNAPSHOT_INVALID'); return true; }
    if (!frozen.equals(payload)) { await finish(job.possibleSend ? 'FAILED' : 'CANCELLED',job.possibleSend ? 'DELIVERY_UNKNOWN' : 'RECIPIENT_CHANGED'); return true; }
  }
  if (job.attemptCount >= maxAttempts) { await finish('FAILED',job.possibleSend?'DELIVERY_UNKNOWN':'ATTEMPTS_EXHAUSTED'); return true; }
  const providerKey=`project-shared/${job.eventId}`;
  const snapshot=job.snapshot ? Buffer.from(job.snapshot) : sealSnapshot(payload,key);
  const reserved=await db.$queryRaw<{attemptCount:number;firstAttemptAt:Date}[]>`UPDATE "NotificationJob" SET "attemptCount"="attemptCount"+1, "firstAttemptAt"=COALESCE("firstAttemptAt",now()), "possibleSend"=true, "providerKey"=${providerKey}, "payloadFingerprint"=${fingerprint}, "snapshot"=${snapshot}, "updatedAt"=now() WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now() AND "expiresAt">now() AND "attemptCount"<${maxAttempts} AND ("firstAttemptAt" IS NULL OR "firstAttemptAt"+interval '24 hours'>now()) RETURNING "attemptCount", "firstAttemptAt"`;
  if (!reserved.length) return true;
  afterReservation?.();
  if (smtp) {
    // The lease must outlive the whole SMTP exchange, so no other worker can claim the job meanwhile.
    const owned=await db.$queryRaw<{eventId:string}[]>`SELECT "eventId" FROM "NotificationJob" WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()+interval '35 seconds' AND "expiresAt">now()`;
    if (!owned.length) return true;
    const outcome=await sendSmtp({...smtp,messageId:`<project-shared.${job.eventId}@archloom.local>`,body:smtpBody});
    if (outcome.kind==='ACCEPTED') { afterAcceptance?.(); await finish('SENT','PROVIDER_ACCEPTED',outcome.id); return true; }
    if (outcome.kind==='UNKNOWN') { await finish('FAILED','DELIVERY_UNKNOWN'); return true; }
    if (outcome.kind==='REJECTED') { await finish('FAILED',outcome.code); return true; }
    const now=await db.$queryRaw<{now:Date}[]>`SELECT now() AS now`;
    const due=retryAt(reserved[0].attemptCount,now[0].now,job.expiresAt);
    if (due) await db.$executeRaw`UPDATE "NotificationJob" SET "status"='RETRY_PENDING', "nextAttemptAt"=${due}, "possibleSend"=false, "claimToken"=NULL, "leaseExpiresAt"=NULL, "updatedAt"=now() WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()`;
    else if (reserved[0].attemptCount>=maxAttempts) await finish('FAILED','ATTEMPTS_EXHAUSTED');
    else await finish('CANCELLED','EXPIRED');
    return true;
  }
  if (behavior === 'permanent') { await finish('FAILED', job.possibleSend ? 'DELIVERY_UNKNOWN' : 'PROVIDER_REJECTED'); return true; }
  if (behavior === 'transient' || behavior === 'rate-limit' || behavior === 'key-conflict') {
    const now = await db.$queryRaw<{now:Date}[]>`SELECT now() AS now`;
    const due = retryAt(reserved[0].attemptCount,now[0].now,job.expiresAt,behavior === 'rate-limit' ? retryAfterSeconds : 0);
    if (!due) {
      if (job.possibleSend || behavior === 'key-conflict') await finish('FAILED','DELIVERY_UNKNOWN');
      else if (reserved[0].attemptCount >= 3) await finish('FAILED','ATTEMPTS_EXHAUSTED');
      else await finish('CANCELLED','EXPIRED');
    }
    else await db.$executeRaw`UPDATE "NotificationJob" SET "status"='RETRY_PENDING', "nextAttemptAt"=${due}, "possibleSend"=${job.possibleSend || behavior === 'key-conflict'}, "claimToken"=NULL, "leaseExpiresAt"=NULL, "updatedAt"=now() WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()`;
    return true;
  }
  try {
    if (behavior === 'network') { const error=Object.assign(new Error('MOCK_NETWORK'),{code:'ECONNRESET'}); throw error; }
    // The mock ledger insertion and ownership check share a transaction: no external send occurs.
    const accepted=await db.$transaction(async tx => {
      const owned=await tx.$queryRaw<{eventId:string}[]>`SELECT "eventId" FROM "NotificationJob" WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now() AND "expiresAt">now() FOR UPDATE`;
      if (!owned.length) return null;
      return new MockProvider(tx.mockAcceptance).send(providerKey,fingerprint);
    }, {timeout:10000});
    if (!accepted) return true;
    afterAcceptance?.();
    if (behavior === 'lost-response') throw new Error('MOCK_LOST_RESPONSE');
    await finish('SENT','MOCK_ACCEPTED',accepted);
  } catch (error) {
    if (error instanceof Error && error.message === 'PAYLOAD_CONFLICT') { await finish('FAILED',job.possibleSend ? 'DELIVERY_UNKNOWN' : 'PAYLOAD_CONFLICT'); return true; }
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (!(error instanceof Error && error.message === 'MOCK_LOST_RESPONSE') && !['P1001','P1002','P1008','P1017','P2024','P2034','ECONNRESET','ETIMEDOUT'].includes(code)) { await finish('FAILED','DELIVERY_UNKNOWN'); return true; }
    const now=await db.$queryRaw<{now:Date}[]>`SELECT now() AS now`;
    const due=retryAt(reserved[0].attemptCount,now[0].now,job.expiresAt);
    if (!due) await finish('FAILED','DELIVERY_UNKNOWN');
    else await db.$executeRaw`UPDATE "NotificationJob" SET "status"='RETRY_PENDING', "nextAttemptAt"=${due}, "claimToken"=NULL, "leaseExpiresAt"=NULL, "updatedAt"=now() WHERE "eventId"=${job.eventId}::uuid AND "claimToken"=${token}::uuid AND "leaseExpiresAt">now()`;
  }
  return true;
}
