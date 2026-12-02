import { createTransport } from 'nodemailer';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { resolveNotificationAccess } from './access-client';
import { deliverOne } from './delivery-worker';
import { validateDatabaseIdentity } from './consumer-safety';
import { verifyHttpsOrigin } from './app-origin';
import { SmtpTransport, readSmtpConfiguration, verifySmtpLogin } from './smtp-adapter';

async function main():Promise<void> {
  const mode=process.env.NOTIFICATION_DELIVERY_MODE;
  const environment = process.env.ARCHLOOM_NOTIFICATION_MODE === 'local-development' ? 'local-development' : 'isolated-test';
  if (environment === 'local-development' ? process.env.RUN_DATABASE_TESTS !== undefined || (mode !== 'mock' && mode !== 'smtp') : process.env.RUN_DATABASE_TESTS !== '1' || mode !== 'mock') throw new Error('INVALID_DELIVERY_MODE');
  const smtp=mode==='smtp' ? {...readSmtpConfiguration(process.env),transport:createTransport as SmtpTransport} : undefined;
  if (smtp) {
    // Diagnostic only: an SMTP outage must not stop this worker, or the launcher would stop every service.
    await verifySmtpLogin(smtp,smtp.transport).then(()=>console.log('SMTP_LOGIN_OK'),()=>console.error('SMTP_LOGIN_FAILED'));
    let ready=false;
    for (let attempt=0;attempt<10 && !ready;attempt++) {
      try { await verifyHttpsOrigin(smtp.origin); ready=true; }
      catch { if (attempt<9) await new Promise(resolve=>setTimeout(resolve,1000)); }
    }
    if (!ready) throw new Error('APP_ORIGIN_UNAVAILABLE');
  }
  const url=loadRuntimeConfig(); if(new URL(url).username !== (environment === 'local-development' ? 'archloom_notification_dev' : 'archloom_notification_test')) throw new Error('INVALID_RUNTIME_ROLE');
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
  let stopping=false; let nextReport=0; const stop=()=>{ if(stopping) return; stopping=true; const deadline=setTimeout(()=>process.exit(1),40000); deadline.unref(); }; process.once('SIGTERM',stop); process.once('SIGINT',stop);
  try {
    const identity=await db.$queryRaw<Array<{current_database:string;current_user:string}>>`SELECT current_database(), current_user`;
    if(identity.length !== 1) throw new Error('INVALID_DATABASE_IDENTITY');
    validateDatabaseIdentity(environment,identity[0].current_database,identity[0].current_user);
    while(!stopping) {
      try {
        if(Date.now()>=nextReport) {
          const backlog=await db.notificationJob.count({where:{status:{in:['PENDING','RETRY_PENDING','PROCESSING']}}});
          const uncertain=await db.notificationJob.count({where:{possibleSend:true,status:{in:['RETRY_PENDING','PROCESSING']}}});
          const statuses=await db.notificationJob.groupBy({by:['status'],_count:{_all:true},_sum:{attemptCount:true}});
          console.log(JSON.stringify({code:'DELIVERY_BACKLOG',backlog,uncertain,statuses})); nextReport=Date.now()+60000;
        }
        await deliverOne(db,key,job=>resolveNotificationAccess({eventId:job.eventId,projectId:job.projectId,grantId:job.grantId,recipientUserId:job.recipientUserId},{url:accessUrl,key:signingKey,keyId}),
          eventId,'accept',120,crashAfterAcceptance ? () => process.exit(99) : undefined,crashAfterReservation ? () => process.exit(99) : undefined,smtp,environment); }
      catch { console.error('DELIVERY_POLL_FAILED'); }
      if(!stopping) await new Promise(resolve=>setTimeout(resolve,2000));
    }
  } finally { await db.$disconnect(); }
}
void main().catch(error=>{
  console.error('DELIVERY_START_FAILED');
  const safe=new Set(['INVALID_SMTP_CONFIGURATION','APP_ORIGIN_UNAVAILABLE','INVALID_APP_ORIGIN','INVALID_DELIVERY_CONFIGURATION']);
  if (error instanceof Error && safe.has(error.message)) console.error(error.message);
  process.exitCode=1;
});
