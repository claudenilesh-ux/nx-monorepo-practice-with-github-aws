import { randomUUID } from 'node:crypto';
import { KafkaJS } from '@confluentinc/kafka-javascript';
import { Kafka, logLevel } from 'kafkajs';
import type { PrismaClient } from './generated/prisma/client';
import { validateDatabaseTarget, validateProjectDevelopmentTarget } from './app/config/load-local';
import { ProjectAccessGranted, validateProjectAccessGranted } from '@nx-learning/notification-events';

export class PublisherShutdownError extends Error {}

type Claim = { eventId: string; payload: unknown; attemptCount: number; deliveryMode?: string | null };
type OutboxDb = Pick<PrismaClient, '$queryRaw' | 'projectOutbox'>;

type SenderProducer = Pick<KafkaJS.Producer, 'connect' | 'disconnect' | 'send'>;

export function createReliableSender<E extends { projectId: string } = ProjectAccessGranted>(create: () => SenderProducer, topic: string, serialize: (event: E) => string = JSON.stringify) {
  let producer: SenderProducer | undefined;
  async function close() {
    if (!producer) return;
    const current = producer;
    producer = undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([current.disconnect(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new PublisherShutdownError()), 5000); })]);
    } catch { throw new PublisherShutdownError(); }
    finally { if (timer) clearTimeout(timer); }
  }
  return {
    async send(event: E) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let expired = false;
      try {
        await Promise.race([
          (async () => {
            if (!producer) {
              producer = create();
              try { await producer.connect(); }
              catch (error) { await close(); throw error; }
            }
            if (expired) return;
            try { await producer.send({ topic, messages: [{ key: event.projectId, value: serialize(event) }] }); }
            catch (error) {
              if (error && typeof error === 'object' && 'fatal' in error && error.fatal === true) await close();
              throw error;
            }
          })(),
          new Promise<never>((_, reject) => { timer = setTimeout(() => { expired = true; reject(new PublisherShutdownError()); }, 45_000); }),
        ]);
      } finally { if (timer) clearTimeout(timer); }
    },
    close,
  };
}

export async function publishOne(db: OutboxDb, send: (event: ProjectAccessGranted) => Promise<void>, environment: 'isolated-test' | 'local-development' = 'isolated-test', localMode: 'mock' | 'smtp' = 'mock', bound = false): Promise<boolean> {
  if (environment === 'local-development' && localMode !== 'mock' && !bound) throw new Error('Missing delivery binding');
  const token = randomUUID();
  const rows = bound && environment === 'local-development' ? await db.$queryRaw<Claim[]>`
    WITH candidate AS (
      SELECT "eventId" FROM "ProjectOutbox"
      WHERE (("status" = 'PENDING' AND "nextAttemptAt" <= now())
         OR ("status" = 'PROCESSING' AND "leaseExpiresAt" <= now())) AND "environment"=${environment}
         AND (${environment} <> 'local-development' OR "deliveryMode"=${localMode} OR (${localMode}='mock' AND "deliveryMode" IS NULL))
      ORDER BY "createdAt", "eventId" FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE "ProjectOutbox" AS o SET "status" = 'PROCESSING', "claimToken" = ${token}::uuid,
      "leaseExpiresAt" = now() + interval '60 seconds', "attemptCount" = o."attemptCount" + 1, "updatedAt" = now()
    FROM candidate WHERE o."eventId" = candidate."eventId"
    RETURNING o."eventId", o."payload", o."attemptCount", o."deliveryMode"` : await db.$queryRaw<Claim[]>`
    WITH candidate AS (
      SELECT "eventId" FROM "ProjectOutbox"
      WHERE (("status" = 'PENDING' AND "nextAttemptAt" <= now()) OR ("status" = 'PROCESSING' AND "leaseExpiresAt" <= now()))
        AND "environment"=${environment}
      ORDER BY "createdAt", "eventId" FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE "ProjectOutbox" AS o SET "status" = 'PROCESSING', "claimToken" = ${token}::uuid,
      "leaseExpiresAt" = now() + interval '60 seconds', "attemptCount" = o."attemptCount" + 1, "updatedAt" = now()
    FROM candidate WHERE o."eventId" = candidate."eventId"
    RETURNING o."eventId", o."payload", o."attemptCount"`;
  const claim = rows[0];
  if (!claim) return false;
  const where = { eventId: claim.eventId, status: 'PROCESSING' as const, claimToken: token, leaseExpiresAt: { gt: new Date() } };
  try {
    const payload = claim.payload as { projectId?: unknown };
    if (!payload || typeof payload.projectId !== 'string') throw new Error('INVALID_EVENT');
    const event = validateProjectAccessGranted(payload, payload.projectId);
    if (event.eventId !== claim.eventId) throw new Error('INVALID_EVENT');
    if (environment === 'local-development' && (event.schemaVersion === 2 ? event.deliveryMode !== claim.deliveryMode || event.deliveryMode !== localMode : localMode !== 'mock' || claim.deliveryMode != null)) throw new Error('INVALID_EVENT_MODE');
    await send(event);
    await db.projectOutbox.updateMany({ where, data: { status: 'PUBLISHED', publishedAt: new Date(), claimToken: null, leaseExpiresAt: null, lastErrorCode: null } });
  } catch (error) {
    const seconds = Math.min(60, 2 ** Math.min(claim.attemptCount - 1, 6));
    const delay = Math.max(1000, Math.min(60_000, Math.round(seconds * 1000 * (0.5 + Math.random() * 0.5))));
    try {
      await db.projectOutbox.updateMany({ where, data: { status: 'PENDING', nextAttemptAt: new Date(Date.now() + delay), claimToken: null, leaseExpiresAt: null, lastErrorCode: 'PUBLISH_FAILED' } });
    } catch (updateError) {
      if (!(error instanceof PublisherShutdownError)) throw updateError;
    }
    if (error instanceof PublisherShutdownError) throw error;
  }
  return true;
}

async function main(): Promise<void> {
  const local = process.env.ARCHLOOM_NOTIFICATION_MODE === 'local-development';
  const localMode = process.env.NOTIFICATION_DELIVERY_MODE || 'mock';
  if (local && localMode !== 'mock' && localMode !== 'smtp') throw new Error('Invalid local delivery mode');
  if (local) validateProjectDevelopmentTarget(process.env);
  else {
    if (process.env.ARCHLOOM_DATABASE_PROFILE !== 'test' || process.env.RUN_DATABASE_TESTS !== '1') throw new Error('Publisher requires isolated test profile');
    validateDatabaseTarget('test', process.env.DATABASE_URL, process.env.DIRECT_URL);
  }
  const topic = process.env.PROJECT_OUTBOX_TOPIC || '';
  if (!(local ? topic === (localMode === 'mock' ? 'archloom-local-project-access' : 'archloom-local-project-access-live') : /^archloom-test-[a-z0-9-]{1,180}$/.test(topic)) || process.env.KAFKA_BROKERS !== '127.0.0.1:9092') throw new Error('Invalid isolated Kafka target');
  const { getPrisma, disconnectPrisma } = await import('./app/database/prisma');
  const admin = new Kafka({brokers:['127.0.0.1:9092'],connectionTimeout:3000,logLevel:logLevel.NOTHING,retry:{retries:0}}).admin();
  const kafka = new KafkaJS.Kafka({ kafkaJS: { clientId: 'archloom-project-outbox', brokers: ['127.0.0.1:9092'], connectionTimeout: 3000, authenticationTimeout: 1000, retry: { retries: 0 }, logLevel: KafkaJS.logLevel.NOTHING } });
  const sender = createReliableSender(() => kafka.producer({ 'message.timeout.ms': 10000, partitioner: 'murmur2_random', kafkaJS: { allowAutoTopicCreation: false, idempotent: true, acks: -1, maxInFlightRequests: 5, timeout: 10000, retry: { retries: 5, initialRetryTime: 100, maxRetryTime: 500 } } }), topic);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    if (local) {
      const identity = await getPrisma().$queryRaw<Array<{current_database:string;current_user:string}>>`SELECT current_database(), current_user`;
      if (identity.length !== 1 || identity[0].current_database !== 'archloom' || identity[0].current_user !== 'archloom_project_dev') throw new Error('Invalid project database identity');
    }
    await admin.connect();
    const cluster = await admin.describeCluster();
    if (!cluster.brokers.length || cluster.brokers.some(b => !['localhost','127.0.0.1'].includes(b.host)) || !(await admin.listTopics()).includes(topic)) throw new Error('Invalid broker metadata');
    let nextReport = 0;
    while (!stopping) {
      try {
      if (Date.now() >= nextReport) {
        const backlog = await getPrisma().projectOutbox.aggregate({ where: { status: { in: ['PENDING', 'PROCESSING'] } }, _count: { _all: true }, _min: { createdAt: true } });
        console.log(JSON.stringify({ code: 'PROJECT_OUTBOX_BACKLOG', count: backlog._count._all, oldestAgeSeconds: backlog._min.createdAt ? Math.max(0, Math.floor((Date.now() - backlog._min.createdAt.getTime()) / 1000)) : 0 }));
        nextReport = Date.now() + 60_000;
      }
      await publishOne(getPrisma(), sender.send, local ? 'local-development' : 'isolated-test', localMode as 'mock' | 'smtp', process.env.ARCHLOOM_LOCAL_DELIVERY_BINDING === '1');
      } catch (error) {
        if (error instanceof PublisherShutdownError) throw error;
        console.error('PROJECT_OUTBOX_POLL_FAILED');
      }
      if (!stopping) await new Promise(resolve => setTimeout(resolve, 2000));
    }
  } finally { try { await sender.close(); } finally { try { await admin.disconnect(); } finally { await disconnectPrisma(); } } }
}

if (require.main === module) main().catch(error => {
  console.error('PROJECT_OUTBOX_PUBLISHER_FAILED');
  if (error instanceof PublisherShutdownError) process.exit(1);
  process.exitCode = 1;
});
