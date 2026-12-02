import { Kafka, logLevel } from 'kafkajs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { validateConsumerConfig, validateDatabaseIdentity, validateDeliveredOffset, validateFreshLiveTopic, validateOffsets } from './consumer-safety';
import { ingest } from './consumer-store';
import { persistThenCommit } from './consumer-processing';
import { runRecoveryLoop } from './consumer-recovery';

async function runSession(signal: AbortSignal): Promise<void> {
  const { brokers, topic, groupId } = validateConsumerConfig(process.env);
  const environment = process.env.ARCHLOOM_NOTIFICATION_MODE === 'local-development' ? 'local-development' : 'isolated-test';
  const url = loadRuntimeConfig();
  if (new URL(url).username !== (environment === 'local-development' ? 'archloom_notification_dev' : 'archloom_notification_test')) throw new Error('INVALID_RUNTIME_ROLE');
  const prisma = new PrismaClient({adapter:new PrismaPg({connectionString:url, connectionTimeoutMillis:2000, query_timeout:2000, statement_timeout:2000})});
  const kafka = new Kafka({clientId:'archloom-notification-consumer', brokers, logLevel:logLevel.NOTHING, retry:{retries:3, initialRetryTime:200, maxRetryTime:1000}});
  const admin = kafka.admin();
  const consumer = kafka.consumer({groupId, allowAutoTopicCreation:false, retry:{retries:3, initialRetryTime:200, maxRetryTime:1000, restartOnFailure:async () => false}});
  let wake: (error: unknown) => void = () => undefined;
  const finished = new Promise<unknown>(resolve => { wake = resolve; });
  const onAbort = () => wake(null);
  signal.addEventListener('abort', onAbort, { once: true });
  consumer.on(consumer.events.CRASH, event => wake(event.payload.error ?? new Error('CONSUMER_CRASH_WITHOUT_ERROR')));
  let failure: unknown; let failed = false;
  try {
    await (async () => {
      if (signal.aborted) return;
      const identity = await prisma.$queryRaw<Array<{current_database: string; current_user: string}>>`SELECT current_database(), current_user`;
      if (identity.length !== 1) throw new Error('INVALID_DATABASE_IDENTITY');
      validateDatabaseIdentity(environment, identity[0].current_database, identity[0].current_user);
      await admin.connect();
      const cluster = await admin.describeCluster();
      if (!cluster.brokers.length || cluster.brokers.some(b => !['localhost', '127.0.0.1'].includes(b.host) || b.port < 1 || b.port > 65535)) throw new Error('INVALID_BROKER_METADATA');
      if (!(await admin.listTopics()).includes(topic)) throw new Error('TOPIC_MISSING');
      const bounds = await admin.fetchTopicOffsets(topic);
      const group = await prisma.consumerGroupRegistry.findUnique({where:{groupId}});
      if (!group) {
        if (environment === 'local-development' && topic === 'archloom-local-project-access-live') validateFreshLiveTopic(bounds);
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
        validateDeliveredOffset(expected, message.offset);
        await persistThenCommit(message.offset,
          () => ingest(prisma,{topic,partition,offset:message.offset,key:message.key,value:message.value},Date.now(),environment),
          offset => consumer.commitOffsets([{topic,partition,offset}]));
      }});
      console.log('CONSUMER_READY');
      if (signal.aborted) return;
      const error = await finished;
      if (error) throw error;
    })();
  } catch (error) { failure = error; failed = true; }
  {
    signal.removeEventListener('abort', onAbort);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        (async () => {
          let failed = false;
          for (const disconnect of [() => consumer.disconnect(), () => admin.disconnect(), () => prisma.$disconnect()]) {
            try { await disconnect(); } catch { failed = true; }
          }
          if (failed) throw new Error('CONSUMER_CLEANUP_FAILED');
        })(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('CONSUMER_CLEANUP_TIMEOUT')), 10000); }),
      ]);
    } catch { throw new Error('CONSUMER_CLEANUP_FAILED'); }
    finally { if (timer) clearTimeout(timer); }
  }
  if (failed) throw failure;
}

async function main(): Promise<void> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  try { await runRecoveryLoop(() => runSession(controller.signal), controller.signal); }
  finally { process.removeListener('SIGTERM', stop); process.removeListener('SIGINT', stop); }
}
void main().catch(() => { console.error('CONSUMER_FAILURE'); process.exitCode = 1; });
