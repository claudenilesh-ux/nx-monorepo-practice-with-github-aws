import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { validateTestTarget } from './target';
import { deliverOne } from './delivery-worker';

(process.env.RUN_DATABASE_TESTS==='1'?describe:describe.skip)('isolated offline Resend worker',()=>{
  let db:PrismaClient;
  beforeAll(()=>{const url=process.env.DATABASE_URL || '';const env={...process.env};delete env.DATABASE_URL;validateTestTarget(url,env);if(new URL(url).username!=='archloom_notification_test')throw Error('INVALID_RUNTIME_ROLE');db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});});
  afterAll(async()=>db.$disconnect());
  async function job(mode:'mock'|'resend'='resend'){
    const eventId=randomUUID(),projectId=randomUUID(),grantId=randomUUID(),occurredAt=new Date();
    await db.notificationJob.create({data:{eventId,grantId,projectId,recipientUserId:'synthetic-offline',fingerprint:'synthetic',eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:1,role:'VIEWER',occurredAt,expiresAt:new Date(occurredAt.getTime()+3600000),nextAttemptAt:new Date(0),status:'PENDING',mode}});
    return {eventId,grantId,projectId,recipientUserId:'synthetic-offline'};
  }
  const access=(identity:Awaited<ReturnType<typeof job>>)=>async()=>({...identity,status:'VALID' as const,role:'VIEWER' as const,projectName:'Synthetic <project>',email:'recipient@example.invalid'});
  const config=(transport:(url:string,options:RequestInit)=>Promise<Response>)=>({account:'synthetic-account',apiKey:'re_synthetic_only',sender:'Archloom <sender@example.invalid>',verifiedDomain:'example.invalid',origin:'https://app.example.invalid',transport});
  it('rejects changing mock job mode or environment',async()=>{
    const identity=await job('mock');
    await expect(db.notificationJob.update({where:{eventId:identity.eventId},data:{mode:'resend'}})).rejects.toThrow();
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.mode).toBe('mock');
  });
  it('records offline provider acceptance only for an explicit resend job',async()=>{
    const identity=await job(),transport=jest.fn(async()=>new Response(JSON.stringify({id:'synthetic-acceptance'}),{status:200}));
    await deliverOne(db,randomBytes(32),access(identity),identity.eventId,'accept',120,undefined,undefined,config(transport));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('SENT');expect(stored.acceptanceId).toBe('synthetic-acceptance');expect(stored.snapshot).toBeNull();expect(transport).toHaveBeenCalledTimes(1);
  });
  it('reuses identical encrypted payload and key after a lost response',async()=>{
    const identity=await job(),key=randomBytes(32);const requests:{body:BodyInit|null|undefined;headers:HeadersInit|undefined}[]=[];
    const transport=async(_url:string,options:RequestInit)=>{requests.push({body:options.body,headers:options.headers});if(requests.length===1)throw Error('synthetic lost response');return new Response(JSON.stringify({id:'same-acceptance'}),{status:200});};
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(transport));
    const pending=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(pending.status).toBe('RETRY_PENDING');expect(pending.possibleSend).toBe(true);expect(Buffer.from(pending.snapshot || []).includes(Buffer.from('recipient@example.invalid'))).toBe(false);
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(transport));
    const sent=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(sent.status).toBe('SENT');expect(sent.snapshot).toBeNull();expect(requests).toHaveLength(2);expect(requests[1].body).toBe(requests[0].body);expect((requests[1].headers as Record<string,string>)['Idempotency-Key']).toBe((requests[0].headers as Record<string,string>)['Idempotency-Key']);
  });
  it('does not send if the account binding changes after an uncertain attempt',async()=>{
    const identity=await job(),key=randomBytes(32),failed=jest.fn(async()=>{throw Error('synthetic timeout');});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(failed));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});
    const transport=jest.fn(async()=>new Response(JSON.stringify({id:'unexpected'}),{status:200}));
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,{...config(transport),account:'different-account'});
    const result=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(result.status).toBe('FAILED');expect(result.reason).toBe('DELIVERY_UNKNOWN');expect(transport).not.toHaveBeenCalled();expect(await db.failureOutbox.count({where:{eventId:identity.eventId}})).toBe(1);
  });
  it('treats a malformed successful response as an unknown outcome',async()=>{
    const identity=await job();await deliverOne(db,randomBytes(32),access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>new Response('{}',{status:200})));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');
  });
  it('never lets the mock worker claim an isolated resend job',async()=>{
    const identity=await job();let checks=0;
    expect(await deliverOne(db,randomBytes(32),async()=>{checks++;return {status:'TEMPORARY_FAILURE' as const};},identity.eventId)).toBe(false);
    expect(checks).toBe(0);expect((await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}})).status).toBe('PENDING');
  });
  it('honors Retry-After without losing the reserved budget',async()=>{
    const identity=await job(),start=Date.now();
    await deliverOne(db,randomBytes(32),access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>new Response('{}',{status:429,headers:{'Retry-After':'420'}})));
    const pending=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(pending.status).toBe('RETRY_PENDING');expect(pending.attemptCount).toBe(1);expect(pending.possibleSend).toBe(false);expect(pending.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(start+419000);
  });
  it('never retries outside the provider idempotency window',async()=>{
    const identity=await job(),key=randomBytes(32),offline=jest.fn(async()=>{throw Error('synthetic outage');});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(offline));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0),firstAttemptAt:new Date(Date.now()-25*3600000)}});
    const second=jest.fn(async()=>new Response('{"id":"unexpected"}',{status:200}));
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(second));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(second).not.toHaveBeenCalled();
  });
  it('does not let a stale real-mode claim overwrite the replacement worker',async()=>{
    const identity=await job(),key=randomBytes(32);let unblock:()=>void=()=>{throw Error('NOT_READY');},entered:()=>void=()=>{throw Error('NOT_READY');};
    const waiting=new Promise<void>(resolve=>{unblock=resolve;});const started=new Promise<void>(resolve=>{entered=resolve;});
    const first=deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>{entered();await waiting;return new Response('{"id":"same-acceptance"}',{status:200});}));
    await started;await db.notificationJob.update({where:{eventId:identity.eventId},data:{leaseExpiresAt:new Date(0)}});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>new Response('{"id":"same-acceptance"}',{status:200})));
    unblock();await first;const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('SENT');expect(stored.acceptanceId).toBe('same-acceptance');expect(stored.attemptCount).toBe(2);
  });
  it('preserves earlier uncertainty on a later payload conflict',async()=>{
    const identity=await job(),key=randomBytes(32);await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>{throw Error('synthetic timeout');}));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>new Response('{"name":"invalid_idempotent_request"}',{status:409})));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');
  });

  it('does not retry when recipient eligibility is revoked after an uncertain call',async()=>{
    const identity=await job(),key=randomBytes(32);await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>{throw Error('synthetic timeout');}));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});const transport=jest.fn(async()=>new Response('{"id":"unexpected"}',{status:200}));
    await deliverOne(db,key,async()=>({...identity,status:'INVALID' as const,reason:'GRANT_REVOKED'}),identity.eventId,'accept',120,undefined,undefined,config(transport));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(transport).not.toHaveBeenCalled();
  });
  it('does not send changed recipient data after an uncertain call',async()=>{
    const identity=await job(),key=randomBytes(32);await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>{throw Error('synthetic timeout');}));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});const transport=jest.fn(async()=>new Response('{"id":"unexpected"}',{status:200}));
    await deliverOne(db,key,async()=>({...identity,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic <project>',email:'recipient@example.invalid'}),identity.eventId,'accept',120,undefined,undefined,config(transport));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(transport).not.toHaveBeenCalled();
  });
  it('stops after three uncertain provider attempts',async()=>{
    const identity=await job(),key=randomBytes(32),transport=jest.fn(async()=>new Response('{}',{status:503}));
    for(let attempt=1;attempt<=3;attempt++){
      await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(transport));
      const row=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(row.attemptCount).toBe(attempt);
      if(attempt<3){expect(row.status).toBe('RETRY_PENDING');await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});}else{expect(row.status).toBe('FAILED');expect(row.reason).toBe('DELIVERY_UNKNOWN');}
    }
    expect(await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(transport))).toBe(false);expect(transport).toHaveBeenCalledTimes(3);
  });

  it('enforces an explicitly smaller request cap across retries',async()=>{
    const identity=await job(),key=randomBytes(32),transport=jest.fn(async()=>new Response('{}',{status:503}));
    const options={...config(transport),maxAttempts:1};
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,options);
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('FAILED');expect(stored.reason).toBe('DELIVERY_UNKNOWN');expect(stored.attemptCount).toBe(1);
    expect(await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,options)).toBe(false);expect(transport).toHaveBeenCalledTimes(1);
  });

  it('never starts a real-mode attempt after the original expiry',async()=>{
    const identity=await job(),key=randomBytes(32),transport=jest.fn(async()=>new Response('{"id":"unexpected"}',{status:200}));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{expiresAt:new Date(0)}});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(transport));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('CANCELLED');expect(stored.reason).toBe('EXPIRED');expect(transport).not.toHaveBeenCalled();
  });
  it('never schedules Retry-After beyond expiry',async()=>{
    const identity=await job();await deliverOne(db,randomBytes(32),access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>new Response('{}',{status:429,headers:{'Retry-After':'4000'}})));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('CANCELLED');expect(stored.reason).toBe('EXPIRED');
  });
  it('keeps earlier uncertainty after a subsequent rate limit',async()=>{
    const identity=await job(),key=randomBytes(32);await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>{throw Error('synthetic outage');}));
    await db.notificationJob.update({where:{eventId:identity.eventId},data:{nextAttemptAt:new Date(0)}});
    await deliverOne(db,key,access(identity),identity.eventId,'accept',120,undefined,undefined,config(async()=>new Response('{}',{status:429})));
    const stored=await db.notificationJob.findUniqueOrThrow({where:{eventId:identity.eventId}});expect(stored.status).toBe('RETRY_PENDING');expect(stored.possibleSend).toBe(true);
  });

});
