/**
 * Feature 13.06 R9: Diagram-owned PROJECT_DELETED consumer. Explicit opt-in: isolated test target, or (13.07 R9) the
 * ordinary local-development target with its fixed topic and group. Per partition in
 * order; the next offset is committed only after the record's database outcome is durable. Any failure commits nothing
 * for that record or later ones of its partition, so they are delivered again.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { Kafka, logLevel } from 'kafkajs';
import { classifyDeletion, nextOffset } from './deletion-record';
import { createDeletionStore } from './deletion-store';
import { PrismaClient } from './generated/client';
import { assertKnownProjectTables } from './project-tables';
import { cleanupIdentity, validateCleanupTarget } from './target';

const LOOPBACK_BROKER = /^(localhost|127\.0\.0\.1):[1-9][0-9]{0,4}$/;
/** Safety failures: never retried automatically; an operator decides (see the runbook in the README). */
export const FATAL = new Set(['MISSING_GROUP_OFFSETS', 'RETENTION_GAP', 'GROUP_OFFSET_OUT_OF_RANGE', 'INVALID_DELIVERED_OFFSET', 'GROUP_ALREADY_EXISTS', 'TOPIC_MISSING', 'INVALID_BROKER_METADATA', 'INVALID_DATABASE_IDENTITY', 'SOURCE_COORDINATE_CONFLICT', 'UNKNOWN_PROJECT_TABLE', 'MISSING_PROJECT_TABLE']);

export interface WorkerConfig { url: string; brokers: string[]; topic: string; groupId: string; initialize: boolean; test: boolean }
/** 13.07: the only names the ordinary local profile uses; never the isolated or notification ones. */
export const LOCAL_TOPIC = 'archloom-local-project-lifecycle';
export const LOCAL_GROUP = 'archloom-local-diagram-deletion';

export function loadWorkerConfig(env: NodeJS.ProcessEnv): WorkerConfig {
  const mode = env.DIAGRAM_DELETION_WORKER;
  const test = mode === 'isolated-test' && env.RUN_DATABASE_TESTS === '1';
  const local = mode === 'local-development' && env.RUN_DATABASE_TESTS === undefined;
  if (!test && !local) throw new Error('Deletion worker needs the isolated test or the local development profile');
  const url = env.DIAGRAM_CLEANUP_DATABASE_URL || '';
  if (env.DIAGRAM_DATABASE_URL !== undefined || env.DIAGRAM_MIGRATION_URL !== undefined) throw new Error('Only the cleanup database URL is allowed');
  validateCleanupTarget(url, env, test);
  const topic = env.DIAGRAM_DELETION_TOPIC || '';
  const groupId = env.DIAGRAM_DELETION_GROUP || '';
  const brokers = (env.KAFKA_BROKERS || '').split(',');
  // Isolated disposable names, or exactly the local profile's names; never the notification ones.
  const names = test ? /^archloom-test-[a-z0-9-]{1,180}$/.test(topic) && /^archloom-diagram-deletion-test-[a-z0-9-]{1,180}$/.test(groupId)
    : topic === LOCAL_TOPIC && groupId === LOCAL_GROUP && env.KAFKA_BROKERS === '127.0.0.1:9092';
  if (!names || !brokers.every(b => LOOPBACK_BROKER.test(b) && Number(b.split(':')[1]) <= 65535)) throw new Error('Invalid deletion Kafka target');
  const init = env.DIAGRAM_DELETION_INITIALIZE_GROUP;
  if (init !== undefined && init !== 'earliest') throw new Error('Invalid DIAGRAM_DELETION_INITIALIZE_GROUP');
  return { url, brokers, topic, groupId, initialize: init === 'earliest', test };
}

type Bound = { partition: number; low: string; high: string };
type Offset = { partition: number; offset: string };

/** Every partition has exactly one committed offset inside the retained range. Below the low watermark is a retention gap. */
export function checkOffsets(offsets: Offset[], bounds: Bound[]): void {
  if (!bounds.length || offsets.length !== bounds.length) throw new Error('MISSING_GROUP_OFFSETS');
  for (const b of bounds) {
    const match = offsets.filter(o => o.partition === b.partition);
    if (match.length !== 1 || !/^\d+$/.test(match[0].offset)) throw new Error('MISSING_GROUP_OFFSETS');
    const offset = BigInt(match[0].offset);
    if (offset < BigInt(b.low)) throw new Error('RETENTION_GAP');
    if (offset > BigInt(b.high)) throw new Error('GROUP_OFFSET_OUT_OF_RANGE');
  }
}

export function checkDelivered(committed: string | undefined, delivered: string): void {
  if (!committed || !/^\d+$/.test(committed) || !/^\d+$/.test(delivered) || BigInt(delivered) !== BigInt(committed)) throw new Error('INVALID_DELIVERED_OFFSET');
}

const reason = (error: unknown) => (error instanceof Error && /^[A-Z_]{3,64}$/.test(error.message) ? error.message : 'PROCESSING_FAILED');

async function session(config: WorkerConfig, signal: AbortSignal, initialize: boolean): Promise<void> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: config.url, connectionTimeoutMillis: 2000, query_timeout: 2000, statement_timeout: 2000 }) });
  const kafka = new Kafka({ clientId: 'archloom-diagram-deletion', brokers: config.brokers, logLevel: logLevel.NOTHING, retry: { retries: 3, initialRetryTime: 200, maxRetryTime: 1000 } });
  const admin = kafka.admin();
  const consumer = kafka.consumer({ groupId: config.groupId, allowAutoTopicCreation: false, retry: { retries: 2, initialRetryTime: 200, maxRetryTime: 1000, restartOnFailure: async () => false } });
  let wake: (error: unknown) => void = () => undefined;
  const finished = new Promise<unknown>(resolve => { wake = resolve; });
  const onAbort = () => wake(null);
  signal.addEventListener('abort', onAbort, { once: true });
  consumer.on(consumer.events.CRASH, event => wake(event.payload.error ?? new Error('CONSUMER_CRASH')));
  const { topic, groupId } = config;
  try {
    const expected = cleanupIdentity(config.test);
    const [identity] = await prisma.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`;
    if (identity?.db !== expected.database || identity.role !== expected.role) throw new Error('INVALID_DATABASE_IDENTITY');
    // U3.W5: a table this build would not delete stops the worker before any offset is read or committed.
    await assertKnownProjectTables(prisma);
    const store = createDeletionStore(prisma, expected);
    await admin.connect();
    const cluster = await admin.describeCluster();
    if (!cluster.brokers.length || cluster.brokers.some(b => !['localhost', '127.0.0.1'].includes(b.host))) throw new Error('INVALID_BROKER_METADATA');
    if (!(await admin.listTopics()).includes(topic)) throw new Error('TOPIC_MISSING');
    const committed = async () => (await admin.fetchOffsets({ groupId, topics: [topic] })).find(t => t.topic === topic)?.partitions ?? [];
    const bounds = await admin.fetchTopicOffsets(topic);
    const current = await committed();
    if (current.every(p => p.offset === '-1')) {
      // Explicit earliest only for a brand-new authorized group; an existing group with lost offsets fails closed.
      if (!initialize) throw new Error('MISSING_GROUP_OFFSETS');
      if ((await admin.listGroups()).groups.some(g => g.groupId === groupId)) throw new Error('GROUP_ALREADY_EXISTS');
      await admin.setOffsets({ groupId, topic, partitions: bounds.map(b => ({ partition: b.partition, offset: b.low })) });
      console.log(JSON.stringify({ code: 'DIAGRAM_DELETION_GROUP_INITIALIZED', partitions: bounds.length }));
    }
    checkOffsets(await committed(), bounds);
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: false });
    await consumer.run({ autoCommit: false, partitionsConsumedConcurrently: 1, eachMessage: async ({ partition, message }) => {
      // Exactly the next uncommitted record of this partition; anything else would skip or reorder a deletion.
      const latest = await committed();
      checkOffsets(latest, await admin.fetchTopicOffsets(topic));
      checkDelivered(latest.find(p => p.partition === partition)?.offset, message.offset);
      const source = { topic, partition, offset: message.offset, key: message.key, value: message.value };
      const result = await store.apply(source, classifyDeletion(message.value, message.key));
      console.log(JSON.stringify({ code: 'DIAGRAM_DELETION_APPLIED', partition, offset: message.offset, ...result }));
      await consumer.commitOffsets([{ topic, partition, offset: nextOffset(message.offset) }]);
    } });
    console.log('DIAGRAM_DELETION_WORKER_READY');
    const error = await finished;
    if (error) throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
    for (const close of [() => consumer.disconnect(), () => admin.disconnect(), () => prisma.$disconnect()]) await close().catch(() => undefined);
  }
}

async function main(): Promise<void> {
  const config = loadWorkerConfig(process.env);
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  process.once('SIGTERM', () => controller.abort());
  let failures = 0;
  let initialize = config.initialize;
  while (!controller.signal.aborted) {
    try { await session(config, controller.signal, initialize); return; }
    catch (error) {
      const code = reason(error);
      console.error(JSON.stringify({ code: 'DIAGRAM_DELETION_WORKER_FAILED', reason: code }));
      if (FATAL.has(code)) throw error;
      // Initialization happens at most once per process start.
      initialize = false;
      const cap = Math.min(30_000, 1000 * 2 ** Math.min(failures++, 5));
      await new Promise(resolve => setTimeout(resolve, Math.floor(cap / 2 + Math.random() * cap / 2)));
    }
  }
}

if (require.main === module) main().then(
  () => console.log(JSON.stringify({ code: 'DIAGRAM_DELETION_WORKER_STOPPED' })),
  (error) => { console.error(JSON.stringify({ code: 'DIAGRAM_DELETION_WORKER_EXIT', reason: reason(error) })); process.exitCode = 1; },
);
