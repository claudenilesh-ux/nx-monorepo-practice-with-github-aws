import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { ingest } from './consumer-store';
import { validateTestTarget } from './target';
import { persistThenCommit } from './consumer-processing';

const enabled = process.env.RUN_DATABASE_TESTS === '1';
(enabled ? describe : describe.skip)('durable ingestion', () => {
  let prisma: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL || '';
    const overrides = { ...process.env }; delete overrides.DATABASE_URL;
    validateTestTarget(url, overrides);
    if (new URL(url).username !== 'archloom_notification_test') throw new Error('Invalid runtime role');
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => { await prisma.$disconnect(); });
  it('quarantines a malformed source only once on replay', async () => {
    const topic = `synthetic-${randomUUID()}`;
    const source = {topic, partition:0, offset:'0', key:Buffer.from('key'), value:Buffer.from('invalid json')};
    expect(await ingest(prisma, source)).toBe('quarantined');
    expect(await ingest(prisma, source)).toBe('quarantined');
    const rows = await prisma.eventQuarantine.findMany({where:{topic},include:{failure:true}});
    expect(rows).toHaveLength(1);
    expect(rows[0].failure).toBeTruthy();
    expect(rows[0].payloadHash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('replays a durable job when committing its offset fails', async () => {
    const projectId = randomUUID(); const eventId = randomUUID(); const grantId = randomUUID();
    const event = {eventId, eventType:'PROJECT_ACCESS_GRANTED', schemaVersion:1, projectId, grantId, recipientUserId:'synthetic-replay', role:'VIEWER', occurredAt:new Date().toISOString()};
    const source = {topic:`synthetic-${randomUUID()}`, partition:0, offset:'9007199254740993', key:Buffer.from(projectId), value:Buffer.from(JSON.stringify(event))};
    await expect(persistThenCommit(source.offset, () => ingest(prisma, source), async () => {throw new Error('commit failed');})).rejects.toThrow('commit failed');
    expect(await ingest(prisma, source)).toBe('duplicate');
    expect(await prisma.notificationJob.count({where:{eventId}})).toBe(1);
  });
  it('deduplicates concurrent replays and records conflicts atomically', async () => {
    const projectId = randomUUID(); const eventId = randomUUID(); const grantId = randomUUID();
    const event = { eventId, eventType:'PROJECT_ACCESS_GRANTED', schemaVersion:1, projectId, grantId, recipientUserId:'synthetic-user', role:'EDITOR', occurredAt:new Date().toISOString() };
    const topic = `synthetic-${randomUUID()}`;
    const record = { topic, partition:0, offset:'0', key:Buffer.from(projectId), value:Buffer.from(JSON.stringify(event)) };
    const results = await Promise.all(Array.from({length: 8}, () => ingest(prisma, record)));
    expect(results.filter(x => x === 'created')).toHaveLength(1);
    expect(results.filter(x => x === 'duplicate')).toHaveLength(7);
    const conflicting = {...record, offset:'1', value:Buffer.from(JSON.stringify({...event, role:'VIEWER'}))};
    expect(await ingest(prisma, conflicting)).toBe('quarantined');
    expect(await ingest(prisma, conflicting)).toBe('quarantined');
    expect(await ingest(prisma, {...record, offset:'2', value:Buffer.from(JSON.stringify({...event, eventId:randomUUID()}))})).toBe('quarantined');
    expect(await ingest(prisma, {...record, offset:'3', value:Buffer.from(JSON.stringify({...event, grantId:randomUUID()}))})).toBe('quarantined');
    const job = await prisma.notificationJob.findUniqueOrThrow({where:{eventId}});
    expect(job).toMatchObject({eventId, grantId, projectId, role:'EDITOR', status:'PENDING', mode:'mock', environment:'isolated-test'});
    expect(job.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(job.expiresAt.getTime() - job.occurredAt.getTime()).toBe(3600000);
    expect(await prisma.notificationJob.count({where:{grantId}})).toBe(1);
    const quarantine = await prisma.eventQuarantine.findMany({where:{topic},include:{failure:true}});
    expect(quarantine).toHaveLength(3);
    expect(quarantine.every(item => item.failure)).toBe(true);
  });
});
