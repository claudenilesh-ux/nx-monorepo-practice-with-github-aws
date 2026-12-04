import * as crypto from 'node:crypto';
jest.mock('node:crypto', () => { const actual = jest.requireActual('node:crypto'); return { ...actual, randomUUID: jest.fn(actual.randomUUID) }; });
import { getPrisma, disconnectPrisma } from '../database/prisma';
import { createProject, deleteProject } from './projects.service';
import { publishLifecycleOne } from '../../lifecycle-publisher';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { ProjectDeleted, serializeProjectDeleted, validateProjectDeleted } from '../../../../../libs/diagram-access/src';

// Feature 13.06 D12/D13 on the isolated Project database (archloom_test / archloom_project_test) only.
const integration = process.env.RUN_DATABASE_TESTS === '1' && process.env.ARCHLOOM_DATABASE_PROFILE === 'test' ? describe : describe.skip;
integration('project lifecycle outbox', () => {
  const owner = `user_lifecycle${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const editor = `user_editor${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const db = () => getPrisma();
  const event = (projectId: string) => db().projectLifecycleOutbox.findUnique({ where: { projectId } });
  /** Publishes until this project's event has been handled, at most a bounded number of claims. */
  const publishUntil = async (projectId: string, send: (e: ProjectDeleted) => Promise<void>) => {
    for (let i = 0; i < 50; i++) {
      await publishLifecycleOne(db(), send);
      const row = await event(projectId);
      if (row?.status !== 'PROCESSING' && (row?.status === 'PUBLISHED' || row?.lastErrorCode)) return row;
    }
    throw new Error('event not handled');
  };

  beforeAll(async () => {
    const [identity] = await db().$queryRaw<{ current_database: string; current_user: string }[]>`SELECT current_database(), current_user`;
    expect(identity).toEqual({ current_database: 'archloom_test', current_user: 'archloom_project_test' });
  });
  afterEach(() => { delete process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED; });
  afterAll(async () => { await db().project.deleteMany({ where: { ownerId: owner } }); await disconnectPrisma(); });

  it('D12: owner deletion and its event commit together; collaborators cascade; payload is the exact contract', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const project = await createProject(owner, { name: 'Lifecycle atomic' });
    await db().projectCollaborator.create({ data: { projectId: project.id, userId: editor, role: 'EDITOR' } });
    await deleteProject(owner, project.id);
    expect(await db().project.count({ where: { id: project.id } })).toBe(0);
    expect(await db().projectCollaborator.count({ where: { projectId: project.id } })).toBe(0);
    const row = await event(project.id);
    expect(row).toMatchObject({ projectId: project.id, eventType: 'PROJECT_DELETED', environment: 'isolated-test', status: 'PENDING', attemptCount: 0 });
    const payload = validateProjectDeleted(row?.payload, project.id);
    expect(payload).toEqual({ eventId: row?.eventId, eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId: project.id, occurredAt: row?.occurredAt.toISOString() });
    expect(JSON.stringify(row?.payload)).not.toMatch(/user_|Lifecycle atomic|@/);
  });

  it('D12: only the owner deletes; a refused deletion writes no event', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const project = await createProject(owner, { name: 'Lifecycle owner only' });
    await db().projectCollaborator.create({ data: { projectId: project.id, userId: editor, role: 'EDITOR' } });
    await expect(deleteProject(editor, project.id)).rejects.toMatchObject({ code: 'P2025' });
    expect(await db().project.count({ where: { id: project.id } })).toBe(1);
    expect(await event(project.id)).toBeNull();
  });

  it('D12: a failed event insert rolls the deletion back', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const first = await createProject(owner, { name: 'Lifecycle first' });
    await deleteProject(owner, first.id);
    const existing = (await event(first.id))?.eventId;
    const project = await createProject(owner, { name: 'Lifecycle rollback' });
    // Injected fault: the new event reuses an existing event ID, so the outbox insert violates its primary key.
    (jest.requireMock('node:crypto').randomUUID as jest.Mock).mockReturnValueOnce(existing);
    await expect(deleteProject(owner, project.id)).rejects.toThrow('LIFECYCLE_OUTBOX_INSERT_FAILED');
    expect(await db().project.count({ where: { id: project.id } })).toBe(1);
    expect(await event(project.id)).toBeNull();
  });

  it('D12: the ordinary path is unchanged when capture is off', async () => {
    const project = await createProject(owner, { name: 'Lifecycle ordinary' });
    await deleteProject(owner, project.id);
    expect(await db().project.count({ where: { id: project.id } })).toBe(0);
    expect(await event(project.id)).toBeNull();
  });

  it('D12: the outbox identity is immutable and retained', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const project = await createProject(owner, { name: 'Lifecycle immutable' });
    await deleteProject(owner, project.id);
    await expect(db().$executeRaw`UPDATE "ProjectLifecycleOutbox" SET "payload" = '{}' WHERE "projectId" = ${project.id}::uuid`).rejects.toThrow();
    await expect(db().$executeRaw`UPDATE "ProjectLifecycleOutbox" SET "projectId" = ${crypto.randomUUID()}::uuid WHERE "projectId" = ${project.id}::uuid`).rejects.toThrow();
    await expect(db().$executeRaw`DELETE FROM "ProjectLifecycleOutbox" WHERE "projectId" = ${project.id}::uuid`).rejects.toThrow();
  });

  it('D13: failure keeps the event with backoff; success marks it published with the stable identity', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const project = await createProject(owner, { name: 'Lifecycle publish' });
    await deleteProject(owner, project.id);
    const failed = await publishUntil(project.id, async (e) => { if (e.projectId === project.id) throw new Error('broker down'); });
    expect(failed).toMatchObject({ status: 'PENDING', attemptCount: 1, lastErrorCode: 'PUBLISH_FAILED', claimToken: null, publishedAt: null });
    expect(failed?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    await db().$executeRaw`UPDATE "ProjectLifecycleOutbox" SET "nextAttemptAt" = now() WHERE "projectId" = ${project.id}::uuid`;
    const sent: string[] = [];
    const published = await publishUntil(project.id, async (e) => { if (e.projectId === project.id) sent.push(serializeProjectDeleted(e)); });
    expect(published).toMatchObject({ status: 'PUBLISHED', attemptCount: 2, lastErrorCode: null, claimToken: null });
    expect(sent).toEqual([serializeProjectDeleted(validateProjectDeleted(published?.payload, project.id))]);
  });

  it('D13: a lease that runs out during publication is not marked published by the stale worker', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const project = await createProject(owner, { name: 'Lifecycle lease during send' });
    await deleteProject(owner, project.id);
    let sends = 0;
    // The lease ends after the claim was taken but before the ack arrives: later than any timestamp captured at claim time.
    for (let i = 0; i < 50 && !sends; i++) await publishLifecycleOne(db(), async (e) => {
      if (e.projectId !== project.id) return;
      sends++;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await db().$executeRaw`UPDATE "ProjectLifecycleOutbox" SET "leaseExpiresAt" = now() - interval '200 milliseconds' WHERE "projectId" = ${project.id}::uuid`;
    });
    expect(sends).toBe(1);
    expect(await event(project.id)).toMatchObject({ status: 'PROCESSING', publishedAt: null });
  });
  it('D13: an expired lease is recovered, and an ack whose lease expired republishes the same event', async () => {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    const project = await createProject(owner, { name: 'Lifecycle lease' });
    await deleteProject(owner, project.id);
    const sent: string[] = [];
    // The broker acknowledges, but only after this worker's lease has run out (crash or stall before the mark).
    for (let i = 0; i < 50 && !sent.length; i++) await publishLifecycleOne(db(), async (e) => {
      if (e.projectId !== project.id) return;
      sent.push(serializeProjectDeleted(e));
      await db().$executeRaw`UPDATE "ProjectLifecycleOutbox" SET "leaseExpiresAt" = now() - interval '1 second' WHERE "projectId" = ${project.id}::uuid`;
    });
    const stale = await event(project.id);
    expect(stale).toMatchObject({ status: 'PROCESSING' });
    const done = await publishUntil(project.id, async (e) => { if (e.projectId === project.id) sent.push(serializeProjectDeleted(e)); });
    expect(done).toMatchObject({ status: 'PUBLISHED', attemptCount: 2 });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(sent[0]);
  });
});
