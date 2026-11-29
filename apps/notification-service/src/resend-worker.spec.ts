import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { deliverOne } from './delivery-worker';

function fixture(mode='resend') {
  const job={eventId:randomUUID(),grantId:randomUUID(),projectId:randomUUID(),recipientUserId:'synthetic',expiresAt:new Date(Date.now()+3600000),attemptCount:0,possibleSend:false,snapshot:null,payloadFingerprint:null,mode,environment:'isolated-test',claimedAt:new Date(),firstAttemptAt:null};
  const transitions:{status?:string;reason?:string}={};let reservations=0;
  const db={
    $queryRaw:async (sql:TemplateStringsArray,...args:unknown[])=>{
      const query=sql.join('?');
      if(query.includes('WITH candidate'))return [job];
      if(query.includes('"attemptCount"="attemptCount"+1')){reservations++;return [{attemptCount:1,firstAttemptAt:new Date()}];}
      if(query.includes('SELECT "eventId"'))return [{eventId:job.eventId,dbNow:new Date()}];
      if(query.includes('UPDATE "NotificationJob" SET "status"=')){transitions.status=args[0] as string;transitions.reason=args[1] as string;return [{eventId:job.eventId}];}
      throw Error('Unexpected query');
    },
    $executeRaw:async()=>1,
    $transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn(db),
    failureOutbox:{createMany:async()=>({count:1})},
  };
  const access=async()=>({...job,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic',email:'person@example.invalid'});
  return {job,db:db as unknown as PrismaClient,transitions,access,get reservations(){return reservations;}};
}
const options={account:'synthetic-account',apiKey:'re_synthetic_only',sender:'Archloom <sender@example.invalid>',verifiedDomain:'example.invalid',origin:'https://app.example.invalid',transport:jest.fn(async()=>new Response(JSON.stringify({id:'synthetic-id'}),{status:200}))};
beforeEach(()=>options.transport.mockClear());
it('reserves and sends one frozen real-mode payload only with injected transport',async()=>{
  const f=fixture();await deliverOne(f.db,randomBytes(32),f.access,null,'accept',120,undefined,undefined,options);
  expect(f.reservations).toBe(1);expect(options.transport).toHaveBeenCalledTimes(1);expect(f.transitions).toEqual({status:'SENT',reason:'PROVIDER_ACCEPTED'});
});
it('never invokes real transport for a mock-bound job',async()=>{
  const f=fixture('mock');await deliverOne(f.db,randomBytes(32),f.access,null,'accept',120,undefined,undefined,options);
  expect(options.transport).not.toHaveBeenCalled();expect(f.reservations).toBe(0);
});
it('fails closed on mismatched sender configuration before transport',async()=>{
  const f=fixture();await deliverOne(f.db,randomBytes(32),f.access,null,'accept',120,undefined,undefined,{...options,verifiedDomain:'other.invalid'});
  expect(options.transport).not.toHaveBeenCalled();expect(f.reservations).toBe(0);expect(f.transitions.status).toBe('FAILED');
});
it('rejects malformed sender identities before reserving an attempt',async()=>{
  const f=fixture();await deliverOne(f.db,randomBytes(32),f.access,null,'accept',120,undefined,undefined,{...options,sender:'Archloom <sender@example.invalid'});
  expect(options.transport).not.toHaveBeenCalled();expect(f.reservations).toBe(0);expect(f.transitions.reason).toBe('PROVIDER_CONFIG');
});
