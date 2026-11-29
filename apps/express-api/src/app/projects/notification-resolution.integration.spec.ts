import { randomUUID } from 'node:crypto';
import { disconnectPrisma, getPrisma } from '../database/prisma';
import { resolveAccess } from './notification-resolution';

const integration = process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip;
integration('notification grant revalidation with isolated database', () => {
  const owner = `test-${randomUUID()}`;
  const userId = `user_${randomUUID()}`;
  afterAll(async () => { await getPrisma().project.deleteMany({ where: { ownerId: owner } }); await disconnectPrisma(); });
  it('returns current role and rejects removed, replaced and deleted grants', async () => {
    const prisma = getPrisma();
    const project = await prisma.project.create({ data: { ownerId: owner, name: 'Before', slug: `test-${randomUUID()}` } });
    const grant = await prisma.projectCollaborator.create({ data: { projectId: project.id, userId, role: 'VIEWER' } });
    const identity = { eventId: randomUUID(), projectId: project.id, grantId: grant.id, recipientUserId: userId };
    const dependencies = {
      project: (id: string) => prisma.project.findUnique({ where: { id }, select: { name: true } }),
      member: (projectId: string, userId: string) => prisma.projectCollaborator.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { id: true, role: true } }),
      lookup: async () => 'test@example.invalid',
    };
    await prisma.project.update({ where: { id: project.id }, data: { name: 'After' } });
    await prisma.projectCollaborator.update({ where: { id: grant.id }, data: { role: 'EDITOR' } });
    expect(await resolveAccess(identity, dependencies)).toMatchObject({ status: 'VALID', role: 'EDITOR', projectName: 'After' });
    await prisma.projectCollaborator.delete({ where: { id: grant.id } });
    expect(await resolveAccess(identity, dependencies)).toMatchObject({ status: 'INVALID', reason: 'GRANT_REVOKED' });
    await prisma.projectCollaborator.create({ data: { projectId: project.id, userId } });
    expect(await resolveAccess(identity, dependencies)).toMatchObject({ status: 'INVALID', reason: 'GRANT_REPLACED' });
    await prisma.project.delete({ where: { id: project.id } });
    expect(await resolveAccess(identity, dependencies)).toMatchObject({ status: 'INVALID', reason: 'PROJECT_DELETED' });
  });
});
