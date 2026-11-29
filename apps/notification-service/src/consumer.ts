import { Kafka, logLevel } from 'kafkajs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { validateConsumerConfig, validateOffsets } from './consumer-safety';
import { ingest } from './consumer-store';
import { persistThenCommit } from './consumer-processing';

async function main(): Promise<void> {
  const { brokers, topic, groupId } = validateConsumerConfig(process.env);
  const url = loadRuntimeConfig();
  if (new URL(url).username !== 'archloom_notification_test') throw new Error('INVALID_RUNTIME_ROLE');
  const prisma = new PrismaClient({adapter:new PrismaPg({connectionString:url, connectionTimeoutMillis:2000, query_timeout:2000, statement_timeout:2000})});
  const kafka = new Kafka({clientId:'archloom-notification-consumer', brokers, logLevel:logLevel.NOTHING, retry:{retries:3, initialRetryTime:200, maxRetryTime:1000}});
  const admin = kafka.admin();
  const consumer = kafka.consumer({groupId, allowAutoTopicCreation:false, retry:{retries:3, initialRetryTime:200, maxRetryTime:1000, restartOnFailure:async () => false}});
  let stopping = false;
  const stop = async (failed = false) => {
    if (stopping) return;
    stopping = true;
    if (failed) process.exitCode = 1;
    const timeout = setTimeout(() => process.exit(1), 10000);
    try { await consumer.disconnect(); await admin.disconnect(); await prisma.$disconnect(); }
    catch { process.exitCode = 1; }
    finally { clearTimeout(timeout); }
  };
  process.once('SIGTERM', () => { void stop(); });
  process.once('SIGINT', () => { void stop(); });
  consumer.on(consumer.events.CRASH, () => { console.error('CONSUMER_FAILURE'); void stop(true); });
  try {
    await admin.connect();
    const cluster = await admin.describeCluster();
    if (!cluster.brokers.length || cluster.brokers.some(b => !['localhost', '127.0.0.1'].includes(b.host) || b.port < 1 || b.port > 65535)) throw new Error('INVALID_BROKER_METADATA');
    if (!(await admin.listTopics()).includes(topic)) throw new Error('TOPIC_MISSING');
    const bounds = await admin.fetchTopicOffsets(topic);
    const group = await prisma.consumerGroupRegistry.findUnique({where:{groupId}});
    if (!group) {
      const groups = await admin.listGroups();
      const current = await admin.fetchOffsets({groupId,topics:[topic]});
      if (groups.groups.some(g => g.groupId === groupId) || current.some(t => t.partitions.some(p => p.offset !== '-1'))) throw new Error('UNREGISTERED_GROUP');
      await prisma.consumerGroupRegistry.create({data:{groupId,topic}});
      await admin.setOffsets({groupId,topic,partitions:bounds.map(b => ({partition:b.partition,offset:b.low}))});
    } else if (group.topic !== topic) throw new Error('GROUP_TOPIC_CONFLICT');
    const getOffsets = async () => (await admin.fetchOffsets({groupId,topics:[topic]})).find(t => t.topic === topic)?.partitions || [];
    validateOffsets(await getOffsets(), bounds);
    await consumer.connect();
    await consumer.subscribe({topic,fromBeginning:true});
    await consumer.run({autoCommit:false, eachMessage:async ({partition,message}) => {
      const currentBounds = await admin.fetchTopicOffsets(topic);
      const offsets = await getOffsets();
      validateOffsets(offsets,currentBounds);
      const expected = offsets.find(p => p.partition === partition)?.offset;
      if (expected !== message.offset) throw new Error('NONCONTIGUOUS_OFFSET');
      await persistThenCommit(message.offset,
        () => ingest(prisma,{topic,partition,offset:message.offset,key:message.key,value:message.value}),
        offset => consumer.commitOffsets([{topic,partition,offset}]));
    }});
    console.log('CONSUMER_READY');
  } catch {
    console.error('CONSUMER_START_OR_PROCESS_FAILURE');
    await stop(true);
  }
}
void main().catch(() => { console.error('CONSUMER_START_FAILURE'); process.exitCode = 1; });
