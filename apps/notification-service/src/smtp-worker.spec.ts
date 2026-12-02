import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { deliverOne } from './delivery-worker';

function fixture(change:object={}) {
  const job={eventId:randomUUID(),grantId:randomUUID(),projectId:randomUUID(),recipientUserId:'synthetic',expiresAt:new Date(Date.now()+3600000),attemptCount:0,possibleSend:false,snapshot:null,payloadFingerprint:null,mode:'smtp',environment:'local-development',claimedAt:new Date(),firstAttemptAt:null,...change};
  const transitions:{status?:string;reason?:string;retry?:boolean}={};let reservations=0;
  const db={
    $queryRaw:async (sql:TemplateStringsArray,...args:unknown[])=>{
      const query=sql.join('?');
      if(query.includes('WITH candidate'))return [job];
      if(query.includes('"attemptCount"="attemptCount"+1')){reservations++;return [{attemptCount:job.attemptCount+1,firstAttemptAt:new Date()}];}
      if(query.includes('SELECT "eventId"'))return [{eventId:job.eventId}];
      if(query.includes('SELECT now()'))return [{now:new Date()}];
      if(query.includes('UPDATE "NotificationJob" SET "status"=')){transitions.status=args[0] as string;transitions.reason=args[1] as string;return [{eventId:job.eventId}];}
      throw Error('Unexpected query');
    },
    $executeRaw:async(sql:TemplateStringsArray)=>{if(sql.join('?').includes('"possibleSend"=false'))transitions.retry=true;return 1;},
    $transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn(db),
    failureOutbox:{createMany:async()=>({count:1})},
  };
  const access=async()=>({...job,status:'VALID' as const,role:'EDITOR' as const,projectName:'Synthetic',email:'person@example.invalid'});
  const sendMail=jest.fn<Promise<object>,[object]>(async()=>({accepted:['person@example.invalid'],response:'250 OK id'}));
  const smtp={host:'smtp.example.invalid',port:465,secure:true,user:'synthetic',password:'synthetic',from:'sender@example.invalid',origin:'https://app.example.invalid',transport:()=>({verify:async()=>true,sendMail,close:()=>undefined})};
  const deliver=()=>deliverOne(db as unknown as PrismaClient,randomBytes(32),access,null,'accept',120,undefined,undefined,smtp,'local-development');
  return {transitions,sendMail,deliver,smtp,db:db as unknown as PrismaClient,access,get reservations(){return reservations;}};
}
it('reserves the attempt and sends one message',async()=>{
  const f=fixture();await f.deliver();
  expect(f.reservations).toBe(1);expect(f.sendMail).toHaveBeenCalledTimes(1);expect(f.transitions).toEqual({status:'SENT',reason:'PROVIDER_ACCEPTED'});
});
it('never repeats an attempt whose outcome is unknown after a crash',async()=>{
  const f=fixture({possibleSend:true,attemptCount:1});await f.deliver();
  expect(f.sendMail).not.toHaveBeenCalled();expect(f.reservations).toBe(0);expect(f.transitions).toEqual({status:'FAILED',reason:'DELIVERY_UNKNOWN'});
});
it('stops permanently when the connection drops while sending',async()=>{
  const f=fixture();f.sendMail.mockRejectedValue(Object.assign(new Error('lost'),{code:'ECONNECTION',command:'CONN'}));await f.deliver();
  expect(f.transitions).toEqual({status:'FAILED',reason:'DELIVERY_UNKNOWN'});
});
it('retries an explicit temporary refusal within the attempt limit',async()=>{
  const refused=Object.assign(new Error('busy'),{responseCode:451,command:'DATA'});
  const f=fixture();f.sendMail.mockRejectedValue(refused);await f.deliver();expect(f.transitions).toEqual({retry:true});
  const last=fixture({attemptCount:2});last.sendMail.mockRejectedValue(refused);await last.deliver();expect(last.transitions).toEqual({status:'FAILED',reason:'ATTEMPTS_EXHAUSTED'});
});
it.each(['mock','resend'])('never sends a historical %s job',async mode=>{
  const f=fixture({mode});await f.deliver();expect(f.sendMail).not.toHaveBeenCalled();expect(f.transitions.reason).toBe('MODE_MISMATCH');
});
it('refuses SMTP outside local development',async()=>{
  const f=fixture();await expect(deliverOne(f.db,randomBytes(32),f.access,null,'accept',120,undefined,undefined,f.smtp,'isolated-test')).rejects.toThrow('INVALID_DELIVERY_MODE');
});
