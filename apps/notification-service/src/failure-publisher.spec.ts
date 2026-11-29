import { randomUUID } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { publishFailure } from './failure-publisher';

test('publishes a safe failure ID before marking it published',async()=>{
  const id=randomUUID(), eventId=randomUUID(); const calls:string[]=[]; let payload='';
  const db={
    $queryRaw:async()=>[{id,eventId,quarantineId:null,reason:'DELIVERY_UNKNOWN',attemptCount:1,createdAt:new Date('2026-01-01T00:00:00Z')}],
    $executeRaw:async(sql:TemplateStringsArray)=>{calls.push(sql.join('?').includes("'PUBLISHED'")?'published':'retry');return 1;},
    notificationJob:{findUniqueOrThrow:async()=>({eventId,projectId:randomUUID(),grantId:randomUUID(),attemptCount:1})},
  } as unknown as PrismaClient;
  await publishFailure(db,async(key,value)=>{calls.push('send');expect(key).toBe(id);payload=value;});
  expect(calls).toEqual(['send','published']); expect(JSON.parse(payload).failureId).toBe(id); expect(payload).not.toContain('email');
});

test('broker failure returns the claimed record to pending',async()=>{
  const id=randomUUID(); let retried=false;
  const db={
    $queryRaw:async()=>[{id,eventId:null,quarantineId:randomUUID(),reason:'INVALID_EVENT',attemptCount:1,createdAt:new Date()}],
    $executeRaw:async(sql:TemplateStringsArray)=>{retried=sql.join('?').includes("'PENDING'");return 1;},
    eventQuarantine:{findUniqueOrThrow:async()=>({topic:'synthetic',partition:0,offset:'0'})},
  } as unknown as PrismaClient;
  await publishFailure(db,async()=>{throw Error('broker offline');}); expect(retried).toBe(true);
});
