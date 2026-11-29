import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { openSnapshot, sealSnapshot } from './delivery-policy';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { validateTestTarget } from './target';
import { deliverOne } from './delivery-worker';

(process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip)('isolated delivery persistence',()=>{
  let db:PrismaClient;
  beforeAll(()=>{const url=process.env.DATABASE_URL || ''; const env={...process.env}; delete env.DATABASE_URL; validateTestTarget(url,env);if(new URL(url).username!=='archloom_notification_test') throw Error('INVALID_RUNTIME_ROLE'); db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});});
  afterAll(async()=>db.$disconnect());
  async function createJob() {
    const eventId=randomUUID(), projectId=randomUUID(), grantId=randomUUID(); const occurredAt=new Date();
    await db.notificationJob.create({data:{eventId,projectId,grantId,recipientUserId:'synthetic-delivery',eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:1,role:'VIEWER',fingerprint:'synthetic',occurredAt,expiresAt:new Date(occurredAt.getTime()+3600000),nextAttemptAt:new Date(0),status:'PENDING'}});
    return {eventId,projectId,grantId,recipientUserId:'synthetic-delivery'};
  }
  it('allows one concurrent worker to persist one mock acceptance',async()=>{
    const job=await createJob(), key=randomBytes(32); const access=async()=>({...job,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    await Promise.all([deliverOne(db,key,access,job.eventId),deliverOne(db,key,access,job.eventId)]);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('SENT');expect(stored.attemptCount).toBe(1);expect(stored.snapshot).toBeNull();
    expect(await db.mockAcceptance.count({where:{providerKey:`project-shared/${job.eventId}`}})).toBe(1);
  });
  it.each(['GRANT_REVOKED','GRANT_REPLACED','PROJECT_DELETED','RECIPIENT_INELIGIBLE'])('cancels %s without invoking the provider',async reason=>{
    const job=await createJob();await deliverOne(db,randomBytes(32),async()=>({...job,status:'INVALID' as const,reason}),job.eventId);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('CANCELLED');expect(stored.attemptCount).toBe(0);
  });
  it('recovers a reserved acceptance after a lost worker lease',async()=>{
    const job=await createJob(),key=randomBytes(32),acceptanceId=randomUUID();
    const payload=Buffer.from(JSON.stringify({version:1,...job,role:'EDITOR',projectName:'Synthetic',email:'synthetic@example.invalid'}));
    const fingerprint=createHash('sha256').update(payload).digest('hex'),providerKey=`project-shared/${job.eventId}`;
    await db.notificationJob.update({where:{eventId:job.eventId},data:{status:'PROCESSING',claimToken:randomUUID(),leaseExpiresAt:new Date(Date.now()-1000),possibleSend:true,attemptCount:1,providerKey,payloadFingerprint:fingerprint,snapshot:Uint8Array.from(sealSnapshot(payload,key))}});
    await db.mockAcceptance.create({data:{providerKey,fingerprint,acceptanceId}});
    await deliverOne(db,key,async()=>({...job,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic',email:'synthetic@example.invalid'}),job.eventId);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('SENT');expect(stored.acceptanceId).toBe(acceptanceId);expect(stored.snapshot).toBeNull();
  });
  it('stops with unknown outcome when access is revoked after reservation',async()=>{
    const job=await createJob();
    await db.notificationJob.update({where:{eventId:job.eventId},data:{possibleSend:true,attemptCount:1}});
    await deliverOne(db,randomBytes(32),async()=>({...job,status:'INVALID' as const,reason:'GRANT_REVOKED'}),job.eventId);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');
    expect(await db.failureOutbox.count({where:{eventId:job.eventId}})).toBe(1);
  });
  it('defers temporary access failure without consuming an attempt',async()=>{
    const job=await createJob();const start=Date.now();
    await deliverOne(db,randomBytes(32),async()=>({status:'TEMPORARY_FAILURE' as const}),job.eventId);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('RETRY_PENDING');expect(stored.attemptCount).toBe(0);expect(stored.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(start+59000);
  });

  it('replays the same mock acceptance after a lost response',async()=>{
    const job=await createJob(),key=randomBytes(32), access=async()=>({...job,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    await deliverOne(db,key,access,job.eventId,'lost-response');
    const first=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(first.status).toBe('RETRY_PENDING');expect(first.possibleSend).toBe(true);expect(first.snapshot).not.toBeNull();
    const encrypted=Buffer.from(first.snapshot || []);expect(encrypted.includes(Buffer.from('synthetic@example.invalid'))).toBe(false);
    expect(JSON.parse(openSnapshot(encrypted,key).toString())).toMatchObject({role:'EDITOR',projectName:'Synthetic',email:'synthetic@example.invalid'});
    const ledger=await db.mockAcceptance.findUniqueOrThrow({where:{providerKey:`project-shared/${job.eventId}`}});
    await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,access,job.eventId);
    const final=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(final.status).toBe('SENT');expect(final.acceptanceId).toBe(ledger.acceptanceId);expect(final.snapshot).toBeNull();
  });
  it('honors a longer mock rate limit without losing attempts',async()=>{
    const job=await createJob(),start=Date.now(),key=randomBytes(32);
    await deliverOne(db,key,async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'}),job.eventId,'rate-limit',420);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('RETRY_PENDING');expect(stored.attemptCount).toBe(1);expect(stored.possibleSend).toBe(false);expect(stored.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(start+419000);
  });

  it('cancels expired jobs without an access or provider call',async()=>{
    const job=await createJob();await db.notificationJob.update({where:{eventId:job.eventId},data:{expiresAt:new Date(0)}});let called=false;
    await deliverOne(db,randomBytes(32),async()=>{called=true;return {status:'TEMPORARY_FAILURE' as const};},job.eventId);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('CANCELLED');expect(stored.reason).toBe('EXPIRED');expect(called).toBe(false);
  });
  it('fences a worker whose lease expired while access was resolving',async()=>{
    const job=await createJob(),key=randomBytes(32);let resume:()=>void=()=>{throw Error('NOT_READY');};let started:()=>void=()=>{throw Error('NOT_READY');};
    const paused=new Promise<void>(resolve=>{resume=resolve;});const entered=new Promise<void>(resolve=>{started=resolve;});
    const access=async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    const first=deliverOne(db,key,async()=>{started();await paused;return access();},job.eventId);await entered;
    await db.notificationJob.update({where:{eventId:job.eventId},data:{leaseExpiresAt:new Date(0)}});await deliverOne(db,key,access,job.eventId);resume();await first;
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('SENT');expect(stored.attemptCount).toBe(1);
  });
  it('does not retry changed recipient data after an uncertain send',async()=>{
    const job=await createJob(),key=randomBytes(32);const valid=(email:string)=>async()=>({...job,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic',email});
    await deliverOne(db,key,valid('first@example.invalid'),job.eventId,'lost-response');await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,valid('changed@example.invalid'),job.eventId);const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(stored.snapshot).toBeNull();
  });

  it('uses 60 and 300 second delays and stops after three rejections',async()=>{
    const job=await createJob(),key=randomBytes(32),access=async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    for(let attempt=1;attempt<=3;attempt++){
      const started=Date.now();await deliverOne(db,key,access,job.eventId,'transient');
      const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.attemptCount).toBe(attempt);
      if(attempt<3){expect(stored.status).toBe('RETRY_PENDING');expect(stored.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(started+(attempt===1?59000:299000));await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0)}});}
      else {expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('ATTEMPTS_EXHAUSTED');}
    }
    expect(await deliverOne(db,key,access,job.eventId)).toBe(false);
  });

  it.each(['network','key-conflict'] as const)('keeps %s outcomes uncertain for the next retry',async behavior=>{
    const job=await createJob(),key=randomBytes(32),access=async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    await deliverOne(db,key,access,job.eventId,behavior);const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('RETRY_PENDING');expect(stored.possibleSend).toBe(true);expect(stored.snapshot).not.toBeNull();
  });

  it('preserves earlier uncertainty when a later attempt is permanently rejected',async()=>{
    const job=await createJob(),key=randomBytes(32),access=async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    await deliverOne(db,key,access,job.eventId,'network');await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,access,job.eventId,'permanent');const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(stored.snapshot).toBeNull();
  });
  it('marks an expired unresolved send unknown without a new attempt',async()=>{
    const job=await createJob(),key=randomBytes(32),access=async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    await deliverOne(db,key,access,job.eventId,'network');await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0),expiresAt:new Date(0)}});
    await deliverOne(db,key,access,job.eventId);const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(stored.attemptCount).toBe(1);
  });

  it('cancels a definitively rejected attempt when retry-after exceeds expiry',async()=>{
    const job=await createJob(),key=randomBytes(32);
    await deliverOne(db,key,async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'}),job.eventId,'rate-limit',4000);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('CANCELLED');expect(stored.reason).toBe('EXPIRED');
  });

  it('records a definitive permanent rejection without uncertainty',async()=>{
    const job=await createJob(),key=randomBytes(32);
    await deliverOne(db,key,async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'}),job.eventId,'permanent');
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('PROVIDER_REJECTED');expect(stored.possibleSend).toBe(false);
  });

  it('never changes a frozen payload after a definitive transient rejection',async()=>{
    const job=await createJob(),key=randomBytes(32);const access=(email:string)=>async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email});
    await deliverOne(db,key,access('first@example.invalid'),job.eventId,'transient');await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,access('changed@example.invalid'),job.eventId);const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('CANCELLED');expect(stored.reason).toBe('RECIPIENT_CHANGED');expect(stored.attemptCount).toBe(1);expect(stored.snapshot).toBeNull();
  });

  it('keeps a concurrent key conflict unknown when the attempt budget is exhausted',async()=>{
    const job=await createJob(),key=randomBytes(32);await db.notificationJob.update({where:{eventId:job.eventId},data:{attemptCount:2}});
    await deliverOne(db,key,async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'}),job.eventId,'key-conflict');
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(stored.possibleSend).toBe(true);
  });

  it('records corrupted snapshots as a failure without another attempt',async()=>{
    const job=await createJob(),key=randomBytes(32),access=async()=>({...job,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic',email:'synthetic@example.invalid'});
    await deliverOne(db,key,access,job.eventId,'transient');await db.notificationJob.update({where:{eventId:job.eventId},data:{nextAttemptAt:new Date(0),snapshot:Uint8Array.from(randomBytes(32))}});
    await deliverOne(db,key,access,job.eventId);const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:job.eventId}});
    expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('SNAPSHOT_INVALID');expect(stored.attemptCount).toBe(1);expect(stored.snapshot).toBeNull();
  });

});
