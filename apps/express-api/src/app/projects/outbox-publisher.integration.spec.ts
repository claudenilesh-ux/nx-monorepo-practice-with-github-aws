import { randomUUID } from 'node:crypto';
import { Kafka, logLevel, Producer } from 'kafkajs';
import { getPrisma, disconnectPrisma } from '../database/prisma';
import { publishOne } from '../../outbox-publisher';
import { ProjectAccessGranted } from '@nx-learning/notification-events';

const integration = process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip;
integration('isolated outbox publisher with Kafka', () => {
  jest.setTimeout(30000);
  const db = getPrisma();
  const topic = `archloom-test-${randomUUID()}`;
  const kafka = new Kafka({ clientId: 'outbox-integration', brokers: ['127.0.0.1:9092'], retry: { retries: 0 }, requestTimeout: 5000, connectionTimeout: 2000, logLevel: logLevel.NOTHING });
  const admin = kafka.admin();
  let producer: Producer;
  const ids: string[] = [];
  const add = async () => {
    const now = new Date();
    const event: ProjectAccessGranted = { eventId: randomUUID(), eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1, projectId: randomUUID(), grantId: randomUUID(), recipientUserId: 'synthetic-test', role: 'VIEWER', occurredAt: now.toISOString() };
    ids.push(event.eventId);
    await db.projectOutbox.create({ data: { eventId: event.eventId, grantId: event.grantId, payload: event, occurredAt: now } });
    return event;
  };
  const send = async (event: ProjectAccessGranted) => { await producer.send({ topic, acks: -1, timeout: 5000, messages: [{ key: event.projectId, value: JSON.stringify(event) }] }); };
  beforeAll(async () => { await admin.connect(); await admin.createTopics({ topics: [{ topic, numPartitions: 1, replicationFactor: 1 }], waitForLeaders: true }); producer = kafka.producer({ allowAutoTopicCreation: false, retry: { retries: 0 } }); await producer.connect(); });
  afterAll(async () => { if (ids.length) await db.projectOutbox.deleteMany({ where: { eventId: { in: ids } } }); await producer?.disconnect(); await admin.deleteTopics({ topics: [topic] }); await admin.disconnect(); await disconnectPrisma(); });
  it('retries a failed publication and publishes after recovery', async () => {
    const event = await add();
    const unavailable = new Kafka({ clientId: 'outbox-unavailable-test', brokers: ['127.0.0.1:19092'], retry: { retries: 0 }, connectionTimeout: 1000, logLevel: logLevel.NOTHING }).producer({ allowAutoTopicCreation: false, retry: { retries: 0 } });
    try { await publishOne(db, async () => { await unavailable.connect(); }); }
    finally { await unavailable.disconnect().catch(() => undefined); }
    expect((await db.projectOutbox.findUniqueOrThrow({ where: { eventId: event.eventId } })).status).toBe('PENDING');
    await db.projectOutbox.update({ where: { eventId: event.eventId }, data: { nextAttemptAt: new Date(0) } });
    await publishOne(db, send);
    expect((await db.projectOutbox.findUniqueOrThrow({ where: { eventId: event.eventId } })).status).toBe('PUBLISHED');
  });
  it('recovers an expired claim and rejects the old token', async () => {
    const event = await add(); const oldToken = randomUUID();
    await db.projectOutbox.update({ where: { eventId: event.eventId }, data: { status: 'PROCESSING', claimToken: oldToken, leaseExpiresAt: new Date(0) } });
    await publishOne(db, async () => {
      const stale = await db.projectOutbox.updateMany({ where: { eventId: event.eventId, status: 'PROCESSING', claimToken: oldToken }, data: { status: 'PUBLISHED' } });
      expect(stale.count).toBe(0);
      await send(event);
    });
    expect((await db.projectOutbox.findUniqueOrThrow({ where: { eventId: event.eventId } })).status).toBe('PUBLISHED');
  });
  it('does not let a stale publisher overwrite a newer claim', async () => {
    const event = await add(); const newer = randomUUID();
    await publishOne(db, async () => {
      await db.projectOutbox.update({ where: { eventId: event.eventId }, data: { claimToken: newer, leaseExpiresAt: new Date(Date.now() + 60000) } });
    });
    const row = await db.projectOutbox.findUniqueOrThrow({ where: { eventId: event.eventId } });
    expect(row.status).toBe('PROCESSING');
    expect(row.claimToken).toBe(newer);
    await db.projectOutbox.update({ where: { eventId: event.eventId }, data: { status: 'PUBLISHED', claimToken: null, leaseExpiresAt: null } });
  });
  it('publishes the same event twice after an acknowledgement followed by an update failure', async () => {
    const event = await add(); const before = Number((await admin.fetchTopicOffsets(topic))[0].high);
    await publishOne(db, async e => { await send(e); throw new Error('simulated crash after ack'); });
    await db.projectOutbox.update({ where: { eventId: event.eventId }, data: { nextAttemptAt: new Date(0) } });
    await publishOne(db, send);
    const after = Number((await admin.fetchTopicOffsets(topic))[0].high);
    expect(after - before).toBe(2);
    expect((await db.projectOutbox.findUniqueOrThrow({ where: { eventId: event.eventId } })).status).toBe('PUBLISHED');
  });
  it('claims distinct work concurrently', async () => {
    const first = await add(), second = await add(); const sent: string[] = [];
    await Promise.all([publishOne(db, async e => { sent.push(e.eventId); await send(e); }), publishOne(db, async e => { sent.push(e.eventId); await send(e); })]);
    expect(sent.sort()).toEqual([first.eventId, second.eventId].sort());
  });
});
