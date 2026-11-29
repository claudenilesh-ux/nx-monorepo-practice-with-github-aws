import { randomUUID } from 'node:crypto';
import { Kafka, logLevel } from 'kafkajs';
import type { PrismaClient } from './generated/prisma/client';
import { validateDatabaseTarget } from './app/config/load-local';
import { ProjectAccessGranted, validateProjectAccessGranted } from '@nx-learning/notification-events';

export class PublisherShutdownError extends Error {}

type Claim = { eventId: string; payload: unknown; attemptCount: number };
type OutboxDb = Pick<PrismaClient, '$queryRaw' | 'projectOutbox'>;

export async function publishOne(db: OutboxDb, send: (event: ProjectAccessGranted) => Promise<void>): Promise<boolean> {
  const token = randomUUID();
  const rows = await db.$queryRaw<Claim[]>`
    WITH candidate AS (
      SELECT "eventId" FROM "ProjectOutbox"
      WHERE ("status" = 'PENDING' AND "nextAttemptAt" <= now())
         OR ("status" = 'PROCESSING' AND "leaseExpiresAt" <= now())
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
  if (process.env.ARCHLOOM_DATABASE_PROFILE !== 'test' || process.env.RUN_DATABASE_TESTS !== '1') throw new Error('Publisher requires isolated test profile');
  validateDatabaseTarget('test', process.env.DATABASE_URL, process.env.DIRECT_URL);
  const topic = process.env.PROJECT_OUTBOX_TOPIC || '';
  if (!/^archloom-test-[a-z0-9-]{1,180}$/.test(topic) || process.env.KAFKA_BROKERS !== '127.0.0.1:9092') throw new Error('Invalid isolated Kafka target');
  const { getPrisma, disconnectPrisma } = await import('./app/database/prisma');
  const kafka = new Kafka({ clientId: 'archloom-project-outbox', brokers: ['127.0.0.1:9092'], connectionTimeout: 3000, requestTimeout: 10000, retry: { retries: 0 }, logLevel: logLevel.NOTHING });
  let stopping = false;
  const stop = () => { stopping = true; };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    let nextReport = 0;
    while (!stopping) {
      try {
      if (Date.now() >= nextReport) {
        const backlog = await getPrisma().projectOutbox.aggregate({ where: { status: { in: ['PENDING', 'PROCESSING'] } }, _count: { _all: true }, _min: { createdAt: true } });
        console.log(JSON.stringify({ code: 'PROJECT_OUTBOX_BACKLOG', count: backlog._count._all, oldestAgeSeconds: backlog._min.createdAt ? Math.max(0, Math.floor((Date.now() - backlog._min.createdAt.getTime()) / 1000)) : 0 }));
        nextReport = Date.now() + 60_000;
      }
      await publishOne(getPrisma(), async event => {
        const producer = kafka.producer({ allowAutoTopicCreation: false, retry: { retries: 0 } });
        let sendError: unknown;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let timedOut = false;
        try {
          await Promise.race([
            (async () => {
              await producer.connect();
              if (timedOut) return;
              await producer.send({ topic, acks: -1, timeout: 10000, messages: [{ key: event.projectId, value: JSON.stringify(event) }] });
            })(),
            new Promise<never>((_, reject) => { timer = setTimeout(() => { timedOut = true; reject(new Error('PUBLISH_TIMEOUT')); }, 10000); }),
          ]);
        } catch (error) { sendError = error; }
        finally { if (timer) clearTimeout(timer); }
        timer = undefined;
        try {
          await Promise.race([
            producer.disconnect(),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new PublisherShutdownError()), 5000); }),
          ]);
        } catch { throw new PublisherShutdownError(); }
        finally { if (timer) clearTimeout(timer); }
        if (sendError) throw sendError;
      });
      } catch (error) {
        if (error instanceof PublisherShutdownError) throw error;
        console.error('PROJECT_OUTBOX_POLL_FAILED');
      }
      if (!stopping) await new Promise(resolve => setTimeout(resolve, 2000));
    }
  } finally { await disconnectPrisma(); }
}

if (require.main === module) main().catch(error => {
  console.error('PROJECT_OUTBOX_PUBLISHER_FAILED');
  if (error instanceof PublisherShutdownError) process.exit(1);
  process.exitCode = 1;
});
