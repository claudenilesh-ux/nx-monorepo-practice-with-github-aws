import { PrismaPg } from '@prisma/adapter-pg';
import { Kafka, logLevel } from 'kafkajs';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { publishFailure } from './failure-publisher';

async function main():Promise<void> {
  const topic=process.env.NOTIFICATION_DLT_TOPIC || '';
  const failureId=process.env.NOTIFICATION_TEST_FAILURE_ID || null;
  const crashAfterAck=process.env.NOTIFICATION_TEST_CRASH_AFTER_ACK === '1';
  if(crashAfterAck && !failureId) throw new Error('INVALID_TEST_FAILURE');
  if(failureId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(failureId)) throw new Error('INVALID_TEST_FAILURE');
  if(process.env.RUN_DATABASE_TESTS !== '1' || process.env.NOTIFICATION_FAILURE_PUBLISHER !== '1' || process.env.KAFKA_BROKERS !== '127.0.0.1:9092' || !/^archloom-notification-test-[a-z0-9-]+$/.test(topic)) throw new Error('INVALID_FAILURE_TARGET');
  const url=loadRuntimeConfig(); if(new URL(url).username !== 'archloom_notification_test') throw new Error('INVALID_RUNTIME_ROLE');
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url,connectionTimeoutMillis:2000,query_timeout:2000,statement_timeout:2000})});
  const kafka=new Kafka({clientId:'archloom-notification-failure',brokers:['127.0.0.1:9092'],connectionTimeout:3000,requestTimeout:10000,logLevel:logLevel.NOTHING,retry:{retries:0}});
  const admin=kafka.admin(); const producer=kafka.producer({allowAutoTopicCreation:false,retry:{retries:0}}); let stopping=false; let nextReport=0;
  const stop=()=>{ if(stopping) return; stopping=true; const deadline=setTimeout(()=>process.exit(1),15000); deadline.unref(); }; process.once('SIGTERM',stop); process.once('SIGINT',stop);
  try {
    await admin.connect(); const cluster=await admin.describeCluster();
    if(!cluster.brokers.length || cluster.brokers.some(b=>!['localhost','127.0.0.1'].includes(b.host)) || !(await admin.listTopics()).includes(topic)) throw new Error('INVALID_BROKER_METADATA');
    await producer.connect();
    while(!stopping) {
      try {
        if(Date.now()>=nextReport) {const backlog=await db.failureOutbox.count({where:{status:{in:['PENDING','PROCESSING']}}});console.log(JSON.stringify({code:'FAILURE_BACKLOG',backlog}));nextReport=Date.now()+60000;}
        await publishFailure(db,async(id,payload)=>{await producer.send({topic,acks:-1,timeout:10000,messages:[{key:id,value:payload}]});if(crashAfterAck)process.exit(99);},failureId); } catch {console.error('FAILURE_PUBLISH_POLL_FAILED');}
      if(!stopping) await new Promise(resolve=>setTimeout(resolve,2000));
    }
  } finally { await producer.disconnect(); await admin.disconnect(); await db.$disconnect(); }
}
void main().catch(()=>{console.error('FAILURE_PUBLISH_START_FAILED');process.exitCode=1;});
