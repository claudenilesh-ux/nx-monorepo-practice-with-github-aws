import { randomUUID } from 'node:crypto';
import { disconnectPrisma, getPrisma } from '../database/prisma';
import { createProject, deleteProject, listProjects, renameProject, grantProjectAccess, getAccessibleProject, changeProjectAccess, revokeProjectAccess } from './projects.service';

jest.mock('../redis/redis-runtime', () => ({ getRedis: () => ({ eval: async () => [1, 9, 0] }) }));

const integration = process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip;
integration('project service with PostgreSQL', () => {
  const owner = `test-${randomUUID()}`, other = `test-${randomUUID()}`;
  afterAll(async () => {
    await getPrisma().project.deleteMany({ where: { ownerId: { in: [owner, other] } } });
    await disconnectPrisma();
  });
  it('enforces ownership, uniqueness and stable rename', async () => {
    const project = await createProject(owner, { name: 'Alpha' });
    const same = await renameProject(owner, project.id, { name: ' Alpha ' });
    expect(same.updatedAt).toEqual(project.updatedAt);
    await expect(renameProject(other, project.id, { name: 'Stolen' })).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
    await expect(deleteProject(other, project.id)).rejects.toMatchObject({ code: 'P2025' });
    const renamed = await renameProject(owner, project.id, { name: 'Beta' });
    expect(renamed.id).toBe(project.id);
    await expect(createProject(owner, { name: 'Beta' })).rejects.toMatchObject({ code: 'P2002' });
    const otherProject = await createProject(other, { name: 'Beta' });
    expect((await listProjects(owner)).map(p => p.id)).toEqual([project.id]);
    expect((await listProjects(other)).map(p => p.id)).toEqual([otherProject.id]);
    const concurrent = await Promise.allSettled([createProject(owner, { name: 'Race' }), createProject(owner, { name: 'Race' })]);
    expect(concurrent.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(concurrent.filter(result => result.status === 'rejected')).toHaveLength(1);
    const race = (await listProjects(owner)).find(p => p.slug === 'race');
    expect(race).toBeDefined();
    await expect(renameProject(owner, project.id, { name: 'Race' })).rejects.toMatchObject({ code: 'P2002' });
    await getPrisma().projectCollaborator.create({ data: { projectId: project.id, userId: other } });
    await expect(renameProject(other, project.id, { name: 'Stolen' })).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
    expect((await listProjects(owner)).find(p => p.id === project.id)?.name).toBe('Beta');
    await deleteProject(owner, project.id);
    expect((await listProjects(owner)).some(p => p.id === project.id)).toBe(false);
  });
  it('enforces concurrent grants, role changes, revocation and cascade', async () => {
    const project = await createProject(owner, { name: 'Access test' });
    const body = { email: 'synthetic@example.invalid', role: 'VIEWER' };
    const lookup = async () => other;
    const grants = await Promise.allSettled([grantProjectAccess(owner, project.id, body, lookup), grantProjectAccess(owner, project.id, body, lookup)]);
    expect(grants.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(grants.filter(result => result.status === 'rejected')).toHaveLength(1);
    const membership = await getPrisma().projectCollaborator.findFirstOrThrow({ where: { projectId: project.id, userId: other } });
    expect((await getAccessibleProject(other, project.id)).accessRole).toBe('VIEWER');
    await changeProjectAccess(owner, project.id, membership.id, { role: 'EDITOR' });
    expect((await getPrisma().projectCollaborator.findUniqueOrThrow({ where: { id: membership.id } })).id).toBe(membership.id);
    expect((await getAccessibleProject(other, project.id)).accessRole).toBe('EDITOR');
    await revokeProjectAccess(owner, project.id, membership.id);
    expect(await getPrisma().projectCollaborator.findUnique({ where: { id: membership.id } })).toBeNull();
    await expect(getAccessibleProject(other, project.id)).rejects.toMatchObject({ status: 404 });
    const regrant = await grantProjectAccess(owner, project.id, body, lookup);
    expect(regrant.id).not.toBe(membership.id);
    await deleteProject(owner, project.id);
    expect(await getPrisma().projectCollaborator.count({ where: { projectId: project.id } })).toBe(0);
  });
  it('enforces membership uniqueness and isolates collaborator IDs across projects', async () => {
    const first = await createProject(owner, { name: 'Isolation first' });
    const second = await createProject(owner, { name: 'Isolation second' });
    const member = await getPrisma().projectCollaborator.create({ data: { projectId: first.id, userId: other, role: 'VIEWER' } });
    await expect(getPrisma().projectCollaborator.create({ data: { projectId: first.id, userId: other } })).rejects.toMatchObject({ code: 'P2002' });
    expect((await getAccessibleProject(owner, first.id)).accessRole).toBe('OWNER');
    await expect(getAccessibleProject(other, second.id)).rejects.toMatchObject({ status: 404 });
    await expect(changeProjectAccess(owner, second.id, member.id, { role: 'EDITOR' })).rejects.toMatchObject({ status: 404 });
    await expect(revokeProjectAccess(owner, second.id, member.id)).rejects.toMatchObject({ status: 404 });
    expect((await getAccessibleProject(other, first.id)).accessRole).toBe('VIEWER');
  });
});
