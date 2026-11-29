import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { validateTestTarget } from './target';

(process.env.RUN_DATABASE_TESTS==='1'?test:test.skip)('replays identical offline provider requests across independent processes',async()=>{
  const url=process.env.DATABASE_URL || '';const overrides={...process.env};delete overrides.DATABASE_URL;validateTestTarget(url,overrides);if(new URL(url).username!=='archloom_notification_test')throw Error('INVALID_RUNTIME_ROLE');
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});const eventId=randomUUID(),projectId=randomUUID(),grantId=randomUUID(),occurredAt=new Date(),snapshotKey=randomBytes(32).toString('base64');
  const source=`
    const {PrismaClient}=require('./dist/apps/notification-service/src/generated/client');
    const {PrismaPg}=require('@prisma/adapter-pg');
    const {validateTestTarget}=require('./dist/apps/notification-service/src/target');
    const {deliverOne}=require('./dist/apps/notification-service/src/delivery-worker');
    const env={...process.env};delete env.DATABASE_URL;validateTestTarget(process.env.DATABASE_URL,env);
    if(new URL(process.env.DATABASE_URL).username!=='archloom_notification_test')process.exit(2);
    const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
    const identity={eventId:process.env.SYNTHETIC_EVENT,projectId:process.env.SYNTHETIC_PROJECT,grantId:process.env.SYNTHETIC_GRANT,recipientUserId:'synthetic-process'};
    const access=async()=>({...identity,status:'VALID',role:'VIEWER',projectName:'Synthetic',email:'synthetic@example.invalid'});
    const transport=async(_url,options)=>{process.send({body:options.body,key:options.headers['Idempotency-Key']});if(process.env.SYNTHETIC_PHASE==='lost')throw Error('synthetic lost response');return new Response(JSON.stringify({id:'synthetic-acceptance'}),{status:200});};
    const options={account:'synthetic-account',apiKey:'re_synthetic_only',sender:'Archloom <sender@example.invalid>',verifiedDomain:'example.invalid',origin:'https://app.example.invalid',transport};
    deliverOne(db,Buffer.from(process.env.SYNTHETIC_SNAPSHOT_KEY,'base64'),access,identity.eventId,'accept',120,undefined,undefined,options).then(()=>db.$disconnect()).then(()=>process.disconnect()).catch(()=>{process.exitCode=1;void db.$disconnect().finally(()=>process.disconnect());});
  `;
  async function run(phase:string):Promise<{body:string;key:string}>{
    const env:NodeJS.ProcessEnv={...process.env,RUN_DATABASE_TESTS:'1',DATABASE_URL:url,SYNTHETIC_EVENT:eventId,SYNTHETIC_PROJECT:projectId,SYNTHETIC_GRANT:grantId,SYNTHETIC_SNAPSHOT_KEY:snapshotKey,SYNTHETIC_PHASE:phase};for(const name of Object.keys(env))if(name==='DIRECT_URL'||name.startsWith('PG'))delete env[name];
    return new Promise((resolve,reject)=>{const child=spawn(process.execPath,['-e',source],{env,stdio:['ignore','ignore','ignore','ipc']});let message:{body:string;key:string}|undefined;const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('PROCESS_TIMEOUT'));},15000);child.on('message',value=>{message=value as {body:string;key:string};});child.once('error',()=>{clearTimeout(timer);reject(Error('PROCESS_START_FAILED'));});child.once('exit',code=>{clearTimeout(timer);if(code!==0 || !message)reject(Error('PROCESS_FAILED'));else resolve(message);});});
  }
  try {
    await db.notificationJob.create({data:{eventId,projectId,grantId,recipientUserId:'synthetic-process',fingerprint:'synthetic',eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:1,role:'VIEWER',occurredAt,expiresAt:new Date(occurredAt.getTime()+3600000),nextAttemptAt:new Date(0),status:'PENDING',mode:'resend'}});
    const first=await run('lost');const pending=await db.notificationJob.findUniqueOrThrow({where:{eventId}});expect(pending.status).toBe('RETRY_PENDING');expect(pending.possibleSend).toBe(true);expect(pending.snapshot).not.toBeNull();
    await db.notificationJob.update({where:{eventId},data:{nextAttemptAt:new Date(0)}});const second=await run('accept');
    expect(second).toEqual(first);const sent=await db.notificationJob.findUniqueOrThrow({where:{eventId}});expect(sent.status).toBe('SENT');expect(sent.acceptanceId).toBe('synthetic-acceptance');expect(sent.snapshot).toBeNull();
  } finally {await db.$disconnect();}
},45000);
