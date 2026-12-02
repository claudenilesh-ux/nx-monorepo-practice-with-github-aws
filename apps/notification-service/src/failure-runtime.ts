import { PrismaPg } from '@prisma/adapter-pg';
import { Kafka, logLevel } from 'kafkajs';
import { KafkaJS } from '@confluentinc/kafka-javascript';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { publishFailure } from './failure-publisher';
import { createFailureSender, FailurePublisherShutdownError } from './failure-sender';
import { validateDatabaseIdentity } from './consumer-safety';

async function main():Promise<void> {
  const topic=process.env.NOTIFICATION_DLT_TOPIC || '';
  const environment = process.env.ARCHLOOM_NOTIFICATION_MODE === 'local-development' ? 'local-development' : 'isolated-test';
  const failureId=process.env.NOTIFICATION_TEST_FAILURE_ID || null;
  const crashAfterAck=process.env.NOTIFICATION_TEST_CRASH_AFTER_ACK === '1';
  if(crashAfterAck && !failureId) throw new Error('INVALID_TEST_FAILURE');
  if(failureId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(failureId)) throw new Error('INVALID_TEST_FAILURE');
  const validMode = environment === 'local-development' ? process.env.RUN_DATABASE_TESTS === undefined && topic === 'archloom-local-notification-dlt' : process.env.RUN_DATABASE_TESTS === '1' && /^archloom-test-[a-z0-9-]{1,180}$/.test(topic);
  if(!validMode || process.env.NOTIFICATION_FAILURE_PUBLISHER !== '1' || process.env.KAFKA_BROKERS !== '127.0.0.1:9092') throw new Error('INVALID_FAILURE_TARGET');
  const url=loadRuntimeConfig(); if(new URL(url).username !== (environment === 'local-development' ? 'archloom_notification_dev' : 'archloom_notification_test')) throw new Error('INVALID_RUNTIME_ROLE');
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url,connectionTimeoutMillis:2000,query_timeout:2000,statement_timeout:2000})});
  const kafka=new Kafka({clientId:'archloom-notification-failure',brokers:['127.0.0.1:9092'],connectionTimeout:3000,requestTimeout:10000,logLevel:logLevel.NOTHING,retry:{retries:0}});
  const admin=kafka.admin();
  const confluent=new KafkaJS.Kafka({kafkaJS:{clientId:'archloom-notification-failure',brokers:['127.0.0.1:9092'],connectionTimeout:3000,authenticationTimeout:1000,logLevel:KafkaJS.logLevel.NOTHING,retry:{retries:0}}});
  const sender=createFailureSender(()=>confluent.producer({'message.timeout.ms':10000,partitioner:'murmur2_random',kafkaJS:{allowAutoTopicCreation:false,idempotent:true,acks:-1,maxInFlightRequests:5,timeout:10000,retry:{retries:5,initialRetryTime:100,maxRetryTime:500}}}),topic);
  let stopping=false; let nextReport=0;
  const stop=()=>{ if(stopping) return; stopping=true; const deadline=setTimeout(()=>process.exit(1),55000); deadline.unref(); }; process.once('SIGTERM',stop); process.once('SIGINT',stop);
  try {
    const identity=await db.$queryRaw<Array<{current_database:string;current_user:string}>>`SELECT current_database(), current_user`;
    if(identity.length !== 1) throw new Error('INVALID_DATABASE_IDENTITY');
    validateDatabaseIdentity(environment,identity[0].current_database,identity[0].current_user);
    await admin.connect(); const cluster=await admin.describeCluster();
    if(!cluster.brokers.length || cluster.brokers.some(b=>!['localhost','127.0.0.1'].includes(b.host)) || !(await admin.listTopics()).includes(topic)) throw new Error('INVALID_BROKER_METADATA');
    while(!stopping) {
      try {
        if(Date.now()>=nextReport) {const backlog=await db.failureOutbox.count({where:{status:{in:['PENDING','PROCESSING']}}});console.log(JSON.stringify({code:'FAILURE_BACKLOG',backlog}));nextReport=Date.now()+60000;}
        await publishFailure(db,async(id,payload)=>{await sender.send(id,payload);if(crashAfterAck)process.exit(99);},failureId,environment); } catch (error) {if(error instanceof FailurePublisherShutdownError) throw error;console.error('FAILURE_PUBLISH_POLL_FAILED');}
      if(!stopping) await new Promise(resolve=>setTimeout(resolve,2000));
    }
  } finally { try { await sender.close(); } finally { try { await admin.disconnect(); } finally { await db.$disconnect(); } } }
}
void main().catch(error=>{console.error('FAILURE_PUBLISH_START_FAILED');if(error instanceof FailurePublisherShutdownError)process.exit(1);process.exitCode=1;});
