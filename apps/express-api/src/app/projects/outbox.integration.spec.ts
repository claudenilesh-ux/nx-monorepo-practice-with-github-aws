import * as crypto from 'node:crypto';
jest.mock('node:crypto', () => { const actual = jest.requireActual('node:crypto'); return { ...actual, randomUUID: jest.fn(actual.randomUUID) }; });
// Redis is exercised in the limiter's own real-Redis suite; here a per-owner counter stands in so the DB path stays hermetic.
const lookupCounts = new Map<string, number>();
jest.mock('../redis/redis-runtime', () => ({
  getRedis: () => ({ eval: async (_script: string, [key]: string[]) => { const n = (lookupCounts.get(key) ?? 0) + 1; lookupCounts.set(key, n); return n <= 10 ? [1, 10 - n, 0] : [0, 0, 60000]; } }),
}));
import { getPrisma, disconnectPrisma } from '../database/prisma';
import { changeProjectAccess, createProject, grantProjectAccess, revokeProjectAccess } from './projects.service';

const integration = process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip;
integration('isolated transactional outbox', () => {
  const owner = `outbox-${crypto.randomUUID()}`;
  const recipient = `recipient-${crypto.randomUUID()}`;
  let projectId = '';
  const eventIds: string[] = [];
  const body = { email: 'synthetic@example.invalid', role: 'VIEWER' };
  beforeAll(async () => { projectId = (await createProject(owner, { name: 'Outbox integration' })).id; });
  afterAll(async () => {
    delete process.env.PROJECT_OUTBOX_ENABLED;
    if (eventIds.length) await getPrisma().projectOutbox.deleteMany({ where: { eventId: { in: eventIds } } });
    await getPrisma().project.deleteMany({ where: { ownerId: owner } });
    await disconnectPrisma();
  });
  it('captures new grants atomically, excludes duplicate and role changes, and uses fresh grant identities', async () => {
    process.env.PROJECT_OUTBOX_ENABLED = 'true';
    const db = getPrisma();
    const results = await Promise.allSettled([grantProjectAccess(owner, projectId, body, async () => recipient), grantProjectAccess(owner, projectId, body, async () => recipient)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    const member = await db.projectCollaborator.findFirstOrThrow({ where: { projectId, userId: recipient } });
    const first = await db.projectOutbox.findUniqueOrThrow({ where: { grantId: member.id } });
    eventIds.push(first.eventId);
    expect(first.payload).toMatchObject({ grantId: member.id, projectId, recipientUserId: recipient });
    await changeProjectAccess(owner, projectId, member.id, { role: 'EDITOR' });
    expect((await db.projectCollaborator.findUniqueOrThrow({ where: { id: member.id } })).id).toBe(member.id);
    expect(await db.projectOutbox.count({ where: { grantId: member.id } })).toBe(1);
    await expect(grantProjectAccess('unrelated-owner', projectId, body, async () => 'unauthorized-recipient')).rejects.toMatchObject({ status: 404 });
    expect(await db.projectOutbox.count({ where: { grantId: member.id } })).toBe(1);
    await revokeProjectAccess(owner, projectId, member.id);
    const regrant = await grantProjectAccess(owner, projectId, body, async () => recipient);
    expect(regrant.id).not.toBe(member.id);
    const second = await db.projectOutbox.findUniqueOrThrow({ where: { grantId: regrant.id } });
    eventIds.push(second.eventId);
    expect(second.eventId).not.toBe(first.eventId);
  });
  it('rolls back the membership when the event insert fails', async () => {
    const db = getPrisma();
    const duplicate = eventIds[0];
    const uuid = jest.requireMock('node:crypto').randomUUID as jest.Mock;
    // The limiter's request member draws the first UUID (it runs before the event insert); the second is the duplicate event id.
    uuid.mockReturnValueOnce('limiter-member').mockReturnValueOnce(duplicate);
    await expect(grantProjectAccess(owner, projectId, body, async () => 'rollback-recipient')).rejects.toThrow('OUTBOX_INSERT_FAILED');
    expect(await db.projectCollaborator.findFirst({ where: { projectId, userId: 'rollback-recipient' } })).toBeNull();
  });
  it('creates no event for invalid, unavailable or rate-limited requests', async () => {
    process.env.PROJECT_OUTBOX_ENABLED = 'true';
    const db = getPrisma();
    const isolatedOwner = `limited-${crypto.randomUUID()}`;
    const limited = await createProject(isolatedOwner, { name: 'Limit check' });
    const before = await db.projectOutbox.count();
    try {
      await expect(grantProjectAccess(isolatedOwner, limited.id, { email: '', role: 'VIEWER' }, async () => 'unused')).rejects.toMatchObject({ status: 400 });
      for (let i = 0; i < 10; i++) await expect(grantProjectAccess(isolatedOwner, limited.id, body, async () => null)).rejects.toMatchObject({ status: 422 });
      await expect(grantProjectAccess(isolatedOwner, limited.id, body, async () => null)).rejects.toMatchObject({ status: 429 });
      expect(await db.projectOutbox.count()).toBe(before);
    } finally { await db.project.deleteMany({ where: { id: limited.id } }); }
  });
  it('does not capture when disabled', async () => {
    delete process.env.PROJECT_OUTBOX_ENABLED;
    const member = await grantProjectAccess(owner, projectId, body, async () => 'disabled-recipient');
    expect(await getPrisma().projectOutbox.findUnique({ where: { grantId: member.id } })).toBeNull();
  });
});
