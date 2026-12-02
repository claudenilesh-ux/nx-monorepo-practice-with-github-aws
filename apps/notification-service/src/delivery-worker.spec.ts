import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { deliverOne } from './delivery-worker';

function fixture() {
  const job={eventId:randomUUID(),grantId:randomUUID(),projectId:randomUUID(),recipientUserId:'synthetic',expiresAt:new Date(Date.now()+3600000),attemptCount:0,possibleSend:false,snapshot:null,payloadFingerprint:null,mode:'mock',environment:'isolated-test',claimedAt:new Date()};
  const changes:{status?:string;reason?:string}={}; let accepts=0;
  const db={
    $queryRaw:async (sql:TemplateStringsArray,...args:unknown[])=>{
      const query=sql.join('?');
      if(query.includes('WITH candidate')) return [job];
      if(query.includes('"attemptCount"="attemptCount"+1')) return [{attemptCount:1}];
      if(query.includes('FOR UPDATE')) return [{eventId:job.eventId}];
      if(query.includes('UPDATE "NotificationJob" SET "status"=')) {changes.status=args[0] as string;changes.reason=args[1] as string;return [{eventId:job.eventId}];}
      throw Error('Unexpected query');
    },
    $executeRaw:async()=>1,
    $transaction:async (fn:(tx:unknown)=>Promise<unknown>)=>fn(db),
    failureOutbox:{createMany:async()=>({count:1})},
    mockAcceptance:{createMany:async()=>{accepts++;},findUniqueOrThrow:async()=>({fingerprint: lastFingerprint(), acceptanceId:randomUUID()})},
  };
  let fingerprint='';
  const original=db.$queryRaw;
  db.$queryRaw=async (sql:TemplateStringsArray,...args:unknown[])=>{if(sql.join('?').includes('"attemptCount"="attemptCount"+1')) fingerprint=args[1] as string; return original(sql,...args);};
  function lastFingerprint(){return fingerprint;}
  return {job,db:db as unknown as PrismaClient,changes,get accepts(){return accepts;}};
}

test('invalid access cancels without contacting mock provider',async()=>{
  const f=fixture();
  await deliverOne(f.db,randomBytes(32),async()=>({...f.job,status:'INVALID',reason:'GRANT_REVOKED'}));
  expect(f.changes).toEqual({status:'CANCELLED',reason:'GRANT_REVOKED'});expect(f.accepts).toBe(0);
});

test('valid access is recorded as mock acceptance',async()=>{
  const f=fixture();
  await deliverOne(f.db,randomBytes(32),async()=>({...f.job,status:'VALID',role:'EDITOR',projectName:'Synthetic',email:'person@example.invalid'}));
  expect(f.changes).toEqual({status:'SENT',reason:'MOCK_ACCEPTED'});expect(f.accepts).toBe(1);
});

test('mode mismatch stops before access and mock invocation',async()=>{
  const f=fixture();f.job.mode='real';let accessCalls=0;
  await deliverOne(f.db,randomBytes(32),async()=>{accessCalls++;return {status:'TEMPORARY_FAILURE'};});
  expect(f.changes).toEqual({status:'FAILED',reason:'MODE_MISMATCH'});expect(accessCalls).toBe(0);expect(f.accepts).toBe(0);
});

test('access authentication failure stops before mock invocation',async()=>{
  const f=fixture();await deliverOne(f.db,randomBytes(32),async()=>({status:'AUTH_OR_CONFIG_FAILURE'}));
  expect(f.changes).toEqual({status:'FAILED',reason:'ACCESS_AUTH_CONFIG'});expect(f.accepts).toBe(0);
});

test('local-development jobs use mock delivery with a local environment binding', async()=>{
  const f=fixture();f.job.environment='local-development';
  await deliverOne(f.db,randomBytes(32),async()=>({...f.job,status:'VALID',role:'EDITOR',projectName:'Synthetic',email:'person@example.invalid'}),null,'accept',120,undefined,undefined,undefined,'local-development');
  expect(f.changes).toEqual({status:'SENT',reason:'MOCK_ACCEPTED'});expect(f.accepts).toBe(1);
});
