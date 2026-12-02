import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Kafka, logLevel } from 'kafkajs';
import { KafkaJS } from '@confluentinc/kafka-javascript';
import { PrismaClient } from './generated/client';
import { validateTestTarget } from './target';
import { ingest } from './consumer-store';
import { publishFailure } from './failure-publisher';
import { createFailureSender } from './failure-sender';

(process.env.RUN_DATABASE_TESTS==='1' ? test : test.skip)('publishes ingestion quarantine to a disposable local DLT',async()=>{
  const url=process.env.DATABASE_URL || ''; const env={...process.env};delete env.DATABASE_URL;validateTestTarget(url,env);if(new URL(url).username!=='archloom_notification_test')throw Error('INVALID_RUNTIME_ROLE');
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});
  const kafka=new Kafka({clientId:'notification-test-dlt',brokers:['127.0.0.1:9092'],logLevel:logLevel.NOTHING,retry:{retries:0}});const admin=kafka.admin();
  const topic=`archloom-test-dlt-${randomUUID()}`; const source=`synthetic-${randomUUID()}`;
  const confluent=new KafkaJS.Kafka({kafkaJS:{brokers:['127.0.0.1:9092'],connectionTimeout:3000,authenticationTimeout:1000,retry:{retries:0},logLevel:KafkaJS.logLevel.NOTHING}});
  const sender=createFailureSender(()=>confluent.producer({'message.timeout.ms':10000,partitioner:'murmur2_random',kafkaJS:{allowAutoTopicCreation:false,idempotent:true,acks:-1,maxInFlightRequests:5,timeout:10000,retry:{retries:5,initialRetryTime:100,maxRetryTime:500}}}),topic);
  let created=false;
  try {
    await admin.connect();const cluster=await admin.describeCluster();if(cluster.brokers.some(b=>!['localhost','127.0.0.1'].includes(b.host)))throw Error('INVALID_BROKER');
    await admin.createTopics({topics:[{topic,numPartitions:1,replicationFactor:1}],waitForLeaders:true});created=true;
    await ingest(db,{topic:source,partition:0,offset:'0',key:Buffer.from('synthetic'),value:Buffer.from('invalid')});
    const quarantine=await db.eventQuarantine.findUniqueOrThrow({where:{topic_partition_offset:{topic:source,partition:0,offset:'0'}},include:{failure:true}});if(!quarantine.failure)throw Error('MISSING_FAILURE');
    const id=quarantine.failure.id;
    await db.failureOutbox.update({where:{id},data:{nextAttemptAt:new Date(0)}});
    const offline=new Kafka({brokers:['127.0.0.1:1'],connectionTimeout:500,retry:{retries:0},logLevel:logLevel.NOTHING}).producer();
    expect(await publishFailure(db,async()=>{await offline.connect();},id)).toBe(true);
    const unavailable=await db.failureOutbox.findUniqueOrThrow({where:{id}});expect(unavailable.status).toBe('PENDING');
    const staleToken=randomUUID();
    await db.failureOutbox.update({where:{id},data:{status:'PROCESSING',claimToken:staleToken,leaseExpiresAt:new Date(0)}});
    const keys:string[]=[];
    expect(await publishFailure(db,async(key,value)=>{const stale=await db.failureOutbox.updateMany({where:{id,claimToken:staleToken},data:{status:'PUBLISHED'}});expect(stale.count).toBe(0);keys.push(key);await sender.send(key,value);throw Error('SIMULATED_CRASH_AFTER_ACK');},id)).toBe(true);
    const pending=await db.failureOutbox.findUniqueOrThrow({where:{id}});expect(pending.status).toBe('PENDING');
    await db.failureOutbox.update({where:{id},data:{nextAttemptAt:new Date(0)}});
    await publishFailure(db,async(key,value)=>{keys.push(key);await sender.send(key,value);},id);
    expect(keys).toEqual([id,id]);
    const failure=await db.failureOutbox.findUniqueOrThrow({where:{id}});expect(failure.status).toBe('PUBLISHED');
    const offsets=await admin.fetchTopicOffsets(topic);expect(offsets[0].high).toBe('2');
  } finally {await sender.close();if(created)await admin.deleteTopics({topics:[topic]});await admin.disconnect();await db.$disconnect();}
},30000);
