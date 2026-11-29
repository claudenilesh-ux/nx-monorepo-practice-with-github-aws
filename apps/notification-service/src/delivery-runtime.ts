import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { resolveNotificationAccess } from './access-client';
import { deliverOne } from './delivery-worker';
import { isAllowedResendTestRecipient, readResendConfiguration } from './resend-config';

async function main():Promise<void> {
  const mode=process.env.NOTIFICATION_DELIVERY_MODE;
  if (process.env.RUN_DATABASE_TESTS !== '1' || (mode !== 'mock' && mode !== 'resend')) throw new Error('INVALID_DELIVERY_MODE');
  const resend=mode==='resend' ? {...readResendConfiguration(process.env),transport:(url:string,options:RequestInit)=>fetch(url,options)} : undefined;
  const url=loadRuntimeConfig(); if(new URL(url).username !== 'archloom_notification_test') throw new Error('INVALID_RUNTIME_ROLE');
  const accessUrl=process.env.NOTIFICATION_ACCESS_URL || ''; const endpoint=new URL(accessUrl);
  if(endpoint.protocol !== 'http:' || !['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname) || endpoint.username || endpoint.password) throw new Error('INVALID_ACCESS_TARGET');
  const signingKey=process.env.NOTIFICATION_SIGNING_KEY || ''; const keyId=process.env.NOTIFICATION_SIGNING_KEY_ID || '';
  const eventId=process.env.NOTIFICATION_TEST_EVENT_ID || null;
  if(eventId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId)) throw new Error('INVALID_TEST_EVENT');
  const crashAfterAcceptance=process.env.NOTIFICATION_TEST_CRASH_AFTER_ACCEPT === '1';
  const crashAfterReservation=process.env.NOTIFICATION_TEST_CRASH_AFTER_RESERVATION === '1';
  if((crashAfterAcceptance || crashAfterReservation) && !eventId) throw new Error('INVALID_TEST_EVENT');
  const key=Buffer.from(process.env.NOTIFICATION_SNAPSHOT_KEY || '', 'base64');
  if(key.length !== 32 || !signingKey || !keyId) throw new Error('INVALID_DELIVERY_CONFIGURATION');
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url,connectionTimeoutMillis:2000,query_timeout:2000,statement_timeout:2000})});
  let stopping=false; let nextReport=0; const stop=()=>{ if(stopping) return; stopping=true; const deadline=setTimeout(()=>process.exit(1),15000); deadline.unref(); }; process.once('SIGTERM',stop); process.once('SIGINT',stop);
  try {
    while(!stopping) {
      try {
        if(Date.now()>=nextReport) {
          const backlog=await db.notificationJob.count({where:{status:{in:['PENDING','RETRY_PENDING','PROCESSING']}}});
          const uncertain=await db.notificationJob.count({where:{possibleSend:true,status:{in:['RETRY_PENDING','PROCESSING']}}});
          const statuses=await db.notificationJob.groupBy({by:['status'],_count:{_all:true},_sum:{attemptCount:true}});
          console.log(JSON.stringify({code:'DELIVERY_BACKLOG',backlog,uncertain,statuses})); nextReport=Date.now()+60000;
        }
        await deliverOne(db,key,async job=>{
          const result=await resolveNotificationAccess({eventId:job.eventId,projectId:job.projectId,grantId:job.grantId,recipientUserId:job.recipientUserId},{url:accessUrl,key:signingKey,keyId});
          return resend && result.status==='VALID' && !isAllowedResendTestRecipient(result.email) ? {status:'AUTH_OR_CONFIG_FAILURE' as const} : result;
        },eventId,'accept',120,crashAfterAcceptance ? () => process.exit(99) : undefined,crashAfterReservation ? () => process.exit(99) : undefined,resend); }
      catch { console.error('DELIVERY_POLL_FAILED'); }
      if(!stopping) await new Promise(resolve=>setTimeout(resolve,2000));
    }
  } finally { await db.$disconnect(); }
}
void main().catch(()=>{console.error('DELIVERY_START_FAILED');process.exitCode=1;});
