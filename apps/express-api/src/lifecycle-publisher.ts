/**
 * Feature 13.06 R8: Project-owned publisher of PROJECT_DELETED events from ProjectLifecycleOutbox. Same mechanics as the
 * accepted notification publisher (claim with SKIP LOCKED, token-bound 60 s lease, acks=all idempotent producer, mark
 * published only with the matching unexpired claim, backoff with jitter) without touching its table, topics or routing.
 * Isolated test profile, or (13.07) the local development profile with its own environment value and topic. At-least-once: a crash after the broker ack and before the mark republishes the same event.
 */
import { randomUUID } from 'node:crypto';
import { KafkaJS } from '@confluentinc/kafka-javascript';
import { Kafka, logLevel } from 'kafkajs';
import type { PrismaClient } from './generated/prisma/client';
import { LOCAL_LIFECYCLE_TOPIC, type LifecycleBinding, assertLifecycleIdentity, lifecycleBinding } from './app/config/lifecycle-profile';
import { PublisherShutdownError, createReliableSender } from './outbox-publisher';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { ProjectDeleted, serializeProjectDeleted, validateProjectDeleted } from '../../../libs/diagram-access/src';

type Claim = { eventId: string; projectId: string; payload: unknown; attemptCount: number };
type LifecycleDb = Pick<PrismaClient, '$queryRaw' | '$executeRaw'>;
export const LEASE_SECONDS = 60;
export const TOPIC_PATTERN = /^archloom-test-[a-z0-9-]{1,180}$/;

/** Bounded exponential backoff with jitter: 1 s .. 60 s. */
export const retryDelayMs = (attemptCount: number, random = Math.random) =>
  Math.max(1000, Math.min(60_000, Math.round(Math.min(60, 2 ** Math.min(attemptCount - 1, 6)) * 1000 * (0.5 + random() * 0.5))));

/** Claims and publishes at most one due event. Returns false when nothing was due. */
export async function publishLifecycleOne(db: LifecycleDb, send: (event: ProjectDeleted) => Promise<void>, environment = 'isolated-test'): Promise<boolean> {
  const token = randomUUID();
  const [claim] = await db.$queryRaw<Claim[]>`
    WITH candidate AS (
      SELECT "eventId" FROM "ProjectLifecycleOutbox"
      WHERE (("status" = 'PENDING' AND "nextAttemptAt" <= now()) OR ("status" = 'PROCESSING' AND "leaseExpiresAt" <= now()))
        AND "environment" = ${environment}
      ORDER BY "createdAt", "eventId" FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE "ProjectLifecycleOutbox" AS o SET "status" = 'PROCESSING', "claimToken" = ${token}::uuid,
      "leaseExpiresAt" = now() + make_interval(secs => ${LEASE_SECONDS}::double precision), "attemptCount" = o."attemptCount" + 1, "updatedAt" = now()
    FROM candidate WHERE o."eventId" = candidate."eventId"
    RETURNING o."eventId", o."projectId", o."payload", o."attemptCount"`;
  if (!claim) return false;
  // R8: only the matching claim whose lease is still unexpired at the moment of each update, on the database clock.
  const markPublished = () => db.$executeRaw`
    UPDATE "ProjectLifecycleOutbox" SET "status" = 'PUBLISHED', "publishedAt" = now(), "claimToken" = NULL, "leaseExpiresAt" = NULL, "lastErrorCode" = NULL, "updatedAt" = now()
    WHERE "eventId" = ${claim.eventId}::uuid AND "status" = 'PROCESSING' AND "claimToken" = ${token}::uuid AND "leaseExpiresAt" > now()`;
  const reschedule = (code: string) => db.$executeRaw`
    UPDATE "ProjectLifecycleOutbox" SET "status" = 'PENDING', "nextAttemptAt" = now() + make_interval(secs => ${retryDelayMs(claim.attemptCount) / 1000}::double precision),
      "claimToken" = NULL, "leaseExpiresAt" = NULL, "lastErrorCode" = ${code}, "updatedAt" = now()
    WHERE "eventId" = ${claim.eventId}::uuid AND "status" = 'PROCESSING' AND "claimToken" = ${token}::uuid AND "leaseExpiresAt" > now()`;
  try {
    const event = validateProjectDeleted(claim.payload, claim.projectId);
    if (event.eventId !== claim.eventId) throw new Error('INVALID_EVENT');
    await send(event);
    // A lost lease means another worker owns it now; this ack then only duplicates, which the consumer tolerates.
    await markPublished();
  } catch (error) {
    const code = error instanceof Error && ['INVALID_EVENT', 'Invalid lifecycle event'].includes(error.message) ? 'INVALID_EVENT' : 'PUBLISH_FAILED';
    try {
      await reschedule(code);
    } catch (updateError) {
      if (!(error instanceof PublisherShutdownError)) throw updateError;
    }
    if (error instanceof PublisherShutdownError) throw error;
  }
  return true;
}

/**
 * Controlled replay (runbook): resends retained PUBLISHED events created at or after `since`, byte-identical and without
 * changing their state. Used after a consumer retention gap; the consumer treats the same identity as a duplicate.
 */
export async function replayLifecycleEvents(db: Pick<PrismaClient, '$queryRaw'>, send: (event: ProjectDeleted) => Promise<void>, since: Date, environment = 'isolated-test'): Promise<number> {
  const rows = await db.$queryRaw<{ eventId: string; projectId: string; payload: unknown }[]>`
    SELECT "eventId"::text AS "eventId", "projectId"::text AS "projectId", "payload" FROM "ProjectLifecycleOutbox"
    WHERE "status" = 'PUBLISHED' AND "environment" = ${environment} AND "createdAt" >= ${since} ORDER BY "createdAt", "eventId"`;
  for (const row of rows) {
    const event = validateProjectDeleted(row.payload, row.projectId);
    if (event.eventId !== row.eventId) throw new Error('INVALID_EVENT');
    await send(event);
  }
  return rows.length;
}

/** Safe operator metrics: counts, oldest age and reason codes; never payloads. */
export async function backlog(db: Pick<PrismaClient, '$queryRaw'>) {
  const [row] = await db.$queryRaw<{ count: number; oldest: number | null; failing: number }[]>`
    SELECT count(*)::int AS count, floor(extract(epoch FROM now() - min("createdAt")))::int AS oldest,
           count(*) FILTER (WHERE "lastErrorCode" IS NOT NULL)::int AS failing
    FROM "ProjectLifecycleOutbox" WHERE "status" IN ('PENDING', 'PROCESSING')`;
  return { code: 'PROJECT_LIFECYCLE_BACKLOG', count: row?.count ?? 0, oldestAgeSeconds: row?.oldest ?? 0, failing: row?.failing ?? 0 };
}

/** The binding and topic of this publisher: an isolated disposable topic, or exactly the local profile's topic. */
export function validatePublisherEnvironment(env: NodeJS.ProcessEnv): { topic: string; binding: LifecycleBinding } {
  if (env.PROJECT_LIFECYCLE_OUTBOX_ENABLED !== 'true') throw new Error('Lifecycle publisher requires lifecycle capture');
  const binding = lifecycleBinding(env);
  const topic = env.PROJECT_LIFECYCLE_TOPIC || '';
  const valid = binding.environment === 'isolated-test' ? TOPIC_PATTERN.test(topic) : topic === LOCAL_LIFECYCLE_TOPIC;
  if (!valid || env.KAFKA_BROKERS !== '127.0.0.1:9092') throw new Error('Invalid lifecycle Kafka target');
  return { topic, binding };
}

async function main(): Promise<void> {
  const { topic, binding } = validatePublisherEnvironment(process.env);
  const { getPrisma, disconnectPrisma } = await import('./app/database/prisma');
  const admin = new Kafka({ brokers: ['127.0.0.1:9092'], connectionTimeout: 3000, logLevel: logLevel.NOTHING, retry: { retries: 0 } }).admin();
  const kafka = new KafkaJS.Kafka({ kafkaJS: { clientId: 'archloom-project-lifecycle', brokers: ['127.0.0.1:9092'], connectionTimeout: 3000, authenticationTimeout: 1000, retry: { retries: 0 }, logLevel: KafkaJS.logLevel.NOTHING } });
  const sender = createReliableSender<ProjectDeleted>(() => kafka.producer({ 'message.timeout.ms': 10000, partitioner: 'murmur2_random', kafkaJS: { allowAutoTopicCreation: false, idempotent: true, acks: -1, maxInFlightRequests: 5, timeout: 10000, retry: { retries: 5, initialRetryTime: 100, maxRetryTime: 500 } } }), topic, serializeProjectDeleted);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await assertLifecycleIdentity(getPrisma(), binding);
    await admin.connect();
    const cluster = await admin.describeCluster();
    // Never auto-created: the topic must already exist on a loopback broker.
    if (!cluster.brokers.length || cluster.brokers.some(b => !['localhost', '127.0.0.1'].includes(b.host)) || !(await admin.listTopics()).includes(topic)) throw new Error('Invalid broker metadata');
    const replaySince = process.env.PROJECT_LIFECYCLE_REPLAY_SINCE;
    if (replaySince !== undefined) {
      const since = new Date(replaySince);
      if (!Number.isFinite(since.getTime()) || since.toISOString() !== replaySince) throw new Error('Invalid PROJECT_LIFECYCLE_REPLAY_SINCE');
      console.log(JSON.stringify({ code: 'PROJECT_LIFECYCLE_REPLAYED', count: await replayLifecycleEvents(getPrisma(), sender.send, since, binding.environment) }));
      return;
    }
    console.log('PROJECT_LIFECYCLE_PUBLISHER_READY');
    let nextReport = 0;
    while (!stopping) {
      let worked = false;
      try {
        if (Date.now() >= nextReport) { console.log(JSON.stringify(await backlog(getPrisma()))); nextReport = Date.now() + 60_000; }
        worked = await publishLifecycleOne(getPrisma(), sender.send, binding.environment);
        if (worked) console.log('PROJECT_LIFECYCLE_ATTEMPT');
      } catch (error) {
        if (error instanceof PublisherShutdownError) throw error;
        console.error('PROJECT_LIFECYCLE_POLL_FAILED');
      }
      // Bounded polling: back-to-back while events are due, otherwise every 2 s.
      if (!stopping && !worked) await new Promise(resolve => setTimeout(resolve, 2000));
    }
  } finally { try { await sender.close(); } finally { try { await admin.disconnect(); } finally { await disconnectPrisma(); } } }
}

if (require.main === module) main().catch(error => {
  console.error('PROJECT_LIFECYCLE_PUBLISHER_FAILED');
  if (error instanceof PublisherShutdownError) process.exit(1);
  process.exitCode = 1;
});
