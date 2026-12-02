import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { Kafka, logLevel } from 'kafkajs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { validateTestTarget } from './target';

const integration = process.env.RUN_DATABASE_TESTS === '1' ? it : it.skip;

integration('recovers a session and an ambiguous commit in the same process without duplicate jobs', async () => {
  const url = process.env.DATABASE_URL || ''; const overrides = { ...process.env }; delete overrides.DATABASE_URL;
  validateTestTarget(url, overrides);
  if (new URL(url).username !== 'archloom_notification_test') throw new Error('Invalid test role');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  const identity = await prisma.$queryRaw<Array<{current_database:string; current_user:string}>>`SELECT current_database(), current_user`;
  expect(identity).toEqual([{current_database:'archloom_notifications_test', current_user:'archloom_notification_test'}]);
  const id = randomUUID(); const topic = `archloom-test-recovery-${id}`; const groupId = `archloom-notification-test-recovery-${id}`;
  const eventId = randomUUID(); const projectId = randomUUID();
  const kafka = new Kafka({ brokers:['127.0.0.1:9092'], logLevel:logLevel.NOTHING }); const admin = kafka.admin(); const producer = kafka.producer();
  const dir = mkdtempSync(join(tmpdir(), 'archloom-recovery-')); const preload = join(dir, 'inject.cjs'); const gate = join(dir, 'release');
  const kafkaPath = require.resolve('kafkajs');
  writeFileSync(preload, `const fs=require('fs');const {Kafka,KafkaJSConnectionError,KafkaJSRequestTimeoutError}=require(${JSON.stringify(kafkaPath)}); let first=true, sessions=0; const admin=Kafka.prototype.admin; Kafka.prototype.admin=function(...args){const a=admin.apply(this,args), f=a.connect.bind(a);a.connect=async(...x)=>{if(first){first=false;console.log('INJECT_START_FAILURE');throw new KafkaJSConnectionError('Connection timeout')}return f(...x)};return a}; const consumer=Kafka.prototype.consumer;Kafka.prototype.consumer=function(...args){const c=consumer.apply(this,args);if(++sessions===2){c.commitOffsets=async()=>{console.log('INJECT_COMMIT_FAILURE');while(!fs.existsSync(${JSON.stringify(gate)}))await new Promise(r=>setTimeout(r,50));throw new KafkaJSRequestTimeoutError('test commit outcome unknown')}}return c};`);
  let child: ChildProcess | undefined; let output = '';
  const wait = (ms:number) => new Promise(resolve => setTimeout(resolve, ms));
  try {
    await admin.connect(); await admin.createTopics({topics:[{topic, numPartitions:1, replicationFactor:1}]}); await producer.connect();
    child = spawn(process.execPath, ['--require', preload, 'dist/apps/notification-service/src/consumer.js'], { env:{...process.env,DATABASE_URL:url,RUN_DATABASE_TESTS:'1',KAFKA_BROKERS:'127.0.0.1:9092',KAFKA_TOPIC:topic,KAFKA_GROUP_ID:groupId}, stdio:['ignore','pipe','pipe'] });
    const pid = child.pid; child.stdout?.on('data', b => { output += b.toString(); }); child.stderr?.on('data', b => { output += b.toString(); });
    for (let i=0; i<150 && !output.includes('CONSUMER_READY') && child.exitCode === null; i++) await wait(200);
    expect(output).toContain('INJECT_START_FAILURE'); expect(output).toContain('CONSUMER_READY'); expect(child.exitCode).toBeNull();
    const event = { eventId, eventType:'PROJECT_ACCESS_GRANTED', schemaVersion:1, projectId, grantId:randomUUID(), recipientUserId:'synthetic-recovery', role:'VIEWER', occurredAt:new Date().toISOString() };
    await producer.send({topic,messages:[{key:projectId,value:JSON.stringify(event)}]});
    for (let i=0; i<100 && !output.includes('INJECT_COMMIT_FAILURE') && child.exitCode === null; i++) await wait(200);
    expect(output).toContain('INJECT_COMMIT_FAILURE');
    expect(await prisma.notificationJob.count({where:{eventId}})).toBe(1);
    expect((await admin.fetchOffsets({groupId,topics:[topic]}))[0].partitions[0].offset).toBe('0');
    writeFileSync(gate, 'release');
    let committed = '-1';
    for (let i=0; i<300 && child.exitCode === null; i++) {
      const offsets = await admin.fetchOffsets({groupId,topics:[topic]}); committed = offsets[0]?.partitions[0]?.offset || '-1';
      if (committed === '1' && (output.match(/CONSUMER_READY/g) || []).length >= 2) break;
      await wait(200);
    }
    expect(output).toContain('INJECT_COMMIT_FAILURE'); expect(output.match(/CONSUMER_READY/g)?.length).toBeGreaterThanOrEqual(2);
    expect(committed).toBe('1'); expect(child.pid).toBe(pid); expect(child.exitCode).toBeNull();
    expect(await prisma.notificationJob.count({where:{eventId}})).toBe(1);
  } finally {
    if (child && child.exitCode === null) {
      const running = child; running.kill('SIGTERM');
      await new Promise<void>(resolve => { const timer = setTimeout(() => { running.kill('SIGKILL'); resolve(); }, 12000); running.once('exit', () => { clearTimeout(timer); resolve(); }); });
    }
    await producer.disconnect(); await admin.deleteTopics({topics:[topic]}); await admin.disconnect(); await prisma.$disconnect(); rmSync(dir,{recursive:true,force:true});
  }
}, 90000);

integration('SIGTERM interrupts a process waiting to retry', async () => {
  const url = process.env.DATABASE_URL || ''; const overrides = { ...process.env }; delete overrides.DATABASE_URL;
  validateTestTarget(url, overrides);
  if (new URL(url).username !== 'archloom_notification_test') throw new Error('Invalid test role');
  const dir = mkdtempSync(join(tmpdir(), 'archloom-recovery-signal-')); const preload = join(dir, 'inject.cjs');
  writeFileSync(preload, `const {Kafka,KafkaJSConnectionError}=require(${JSON.stringify(require.resolve('kafkajs'))});const original=Kafka.prototype.admin;Kafka.prototype.admin=function(...args){const a=original.apply(this,args);a.connect=async()=>{throw new KafkaJSConnectionError('Connection timeout')};return a};`);
  const id = randomUUID(); let output = '';
  const child = spawn(process.execPath, ['--require', preload, 'dist/apps/notification-service/src/consumer.js'], {env:{...process.env,DATABASE_URL:url,RUN_DATABASE_TESTS:'1',KAFKA_BROKERS:'127.0.0.1:9092',KAFKA_TOPIC:`archloom-test-signal-${id}`,KAFKA_GROUP_ID:`archloom-notification-test-signal-${id}`},stdio:['ignore','pipe','pipe']});
  child.stderr?.on('data', b => { output += b.toString(); });
  try {
    for (let i=0; i<100 && !output.includes('CONSUMER_RECOVERY_RETRY') && child.exitCode === null; i++) await new Promise(resolve => setTimeout(resolve, 50));
    expect(output).toContain('CONSUMER_RECOVERY_RETRY');
    const exit = new Promise<{code:number|null; signal:NodeJS.Signals|null}>(resolve => child.once('exit', (code, signal) => resolve({code, signal})));
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    const result = await exit; clearTimeout(timer);
    expect(result).toEqual({code:0,signal:null});
  } finally { if (child.exitCode === null) child.kill('SIGKILL'); rmSync(dir,{recursive:true,force:true}); }
}, 15000);
