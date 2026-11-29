import { randomBytes, randomUUID, generateKeyPairSync } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { spawn, ChildProcess } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { validateTestTarget } from './target';

const enabled=process.env.RUN_DATABASE_TESTS==='1';
(enabled ? describe : describe.skip)('independent worker recovery',()=>{
  let db:PrismaClient,server:Server,url:string,key:string,keyId:string,port:number;
  const children=new Set<ChildProcess>();
  const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
  beforeAll(async()=>{
    url=process.env.DATABASE_URL || '';const overrides={...process.env};delete overrides.DATABASE_URL;validateTestTarget(url,overrides);
    if(new URL(url).username!=='archloom_notification_test') throw Error('INVALID_RUNTIME_ROLE');
    db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});
    const pair=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});key=pair.privateKey;keyId=randomBytes(32).toString('base64');
    server=createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({...JSON.parse(body),status:'VALID',role:'VIEWER',projectName:'Synthetic',email:'synthetic@example.invalid'}));});});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address();if(!address||typeof address==='string')throw Error('INVALID_TEST_SERVER');port=address.port;
  });
  afterAll(async()=>{for(const child of children)child.kill('SIGKILL');server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await db.$disconnect();});
  async function job(){const eventId=randomUUID(),projectId=randomUUID(),grantId=randomUUID(),occurredAt=new Date();await db.notificationJob.create({data:{eventId,projectId,grantId,recipientUserId:'synthetic-process',eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:1,role:'VIEWER',fingerprint:'synthetic',occurredAt,expiresAt:new Date(occurredAt.getTime()+3600000),nextAttemptAt:new Date(0),status:'PENDING'}});return eventId;}
  function start(eventId:string,flag?:string){
    const env:NodeJS.ProcessEnv={...process.env,RUN_DATABASE_TESTS:'1',DATABASE_URL:url,NOTIFICATION_DELIVERY_MODE:'mock',NOTIFICATION_TEST_EVENT_ID:eventId,NOTIFICATION_ACCESS_URL:`http://127.0.0.1:${port}/`,NOTIFICATION_SIGNING_KEY:key,NOTIFICATION_SIGNING_KEY_ID:'synthetic',NOTIFICATION_SNAPSHOT_KEY:keyId};
    if(flag)env[flag]='1';for(const name of Object.keys(env))if(name==='DIRECT_URL'||name.startsWith('PG'))delete env[name];
    const child=spawn(process.execPath,['dist/apps/notification-service/src/delivery-runtime.js'],{env,stdio:'ignore'});children.add(child);child.once('exit',()=>children.delete(child));return child;
  }
  async function exit(child:ChildProcess,signal?:NodeJS.Signals){return new Promise<number|null>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('PROCESS_TIMEOUT')),12000);child.once('exit',code=>{clearTimeout(timer);resolve(code);});if(signal)child.kill(signal);});}
  it.each(['NOTIFICATION_TEST_CRASH_AFTER_RESERVATION','NOTIFICATION_TEST_CRASH_AFTER_ACCEPT'])('recovers after %s across processes',async flag=>{
    const eventId=await job();const crashed=start(eventId,flag);expect(await exit(crashed)).toBe(99);
    const before=await db.notificationJob.findUniqueOrThrow({where:{eventId}});expect(before.status).toBe('PROCESSING');expect(before.attemptCount).toBe(1);expect(before.possibleSend).toBe(true);
    const previous=await db.mockAcceptance.findUnique({where:{providerKey:`project-shared/${eventId}`}});expect(Boolean(previous)).toBe(flag==='NOTIFICATION_TEST_CRASH_AFTER_ACCEPT');
    await db.notificationJob.update({where:{eventId},data:{leaseExpiresAt:new Date(0)}});const resumed=start(eventId);
    let result=before;for(let i=0;i<80;i++){await wait(250);result=await db.notificationJob.findUniqueOrThrow({where:{eventId}});if(result.status==='SENT'||resumed.exitCode!==null)break;}
    expect(result.status).toBe('SENT');expect(result.attemptCount).toBe(2);if(previous)expect(result.acceptanceId).toBe(previous.acceptanceId);
    expect(await db.mockAcceptance.count({where:{providerKey:`project-shared/${eventId}`}})).toBe(1);expect(await exit(resumed,'SIGTERM')).toBe(0);
  },30000);
});
