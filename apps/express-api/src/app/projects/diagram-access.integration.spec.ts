import express from 'express';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, signDiagramToken, signExistenceToken } from '../../../../../libs/diagram-access/src';
import { disconnectPrisma, getPrisma } from '../database/prisma';
import { internalDiagramRouter, isolatedExists, isolatedRole } from './diagram-access';
import { changeProjectAccess, revokeProjectAccess } from './projects.service';

const integration = process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip;
integration('diagram access resolution with isolated database (synthetic users)', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const user = () => `user_${randomUUID().replace(/-/g, '')}`;
  const [owner, editor, viewer, outsider] = [user(), user(), user(), user()];
  let server: ReturnType<express.Express['listen']>;
  let base: string;
  beforeAll(async () => {
    const app = express();
    app.use('/internal/v1/diagram-access', internalDiagramRouter({ ...process.env, DIAGRAM_SERVICE_PUBLIC_KEYS: JSON.stringify({ 'isolated-test-spec': publicKey }) }));
    server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/v1/diagram-access/resolve`;
  });
  afterAll(async () => {
    server.closeAllConnections(); server.close();
    await getPrisma().project.deleteMany({ where: { ownerId: owner } });
    await disconnectPrisma();
  });

  async function resolve(userId: string, projectId: string, action: AccessRequest['action']) {
    const request = { userId, projectId, action };
    const response = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signDiagramToken(request, privateKey, 'isolated-test-spec')}` }, body: JSON.stringify(request) });
    const body = (await response.json()) as { role?: string };
    return response.status === 200 ? `200 ${body.role}` : String(response.status);
  }
  const both = async (userId: string, projectId: string) => [await resolve(userId, projectId, 'READ'), await resolve(userId, projectId, 'WRITE')];

  it('applies the role matrix and observes downgrade, revocation and deletion on the next call', async () => {
    const project = await getPrisma().project.create({ data: { ownerId: owner, name: 'Diagram access', slug: `test-${randomUUID()}` } });
    const grant = (userId: string, role: 'EDITOR' | 'VIEWER') => getPrisma().projectCollaborator.create({ data: { projectId: project.id, userId, role } });
    const editorGrant = await grant(editor, 'EDITOR');
    await grant(viewer, 'VIEWER');

    expect(await both(owner, project.id)).toEqual(['200 OWNER', '200 OWNER']);
    expect(await both(editor, project.id)).toEqual(['200 EDITOR', '200 EDITOR']);
    expect(await both(viewer, project.id)).toEqual(['200 VIEWER', '403']);
    expect(await both(outsider, project.id)).toEqual(['404', '404']);
    expect(await both(owner, randomUUID())).toEqual(['404', '404']);

    await changeProjectAccess(owner, project.id, editorGrant.id, { role: 'VIEWER' });
    expect(await both(editor, project.id)).toEqual(['200 VIEWER', '403']);
    await revokeProjectAccess(owner, project.id, editorGrant.id);
    expect(await both(editor, project.id)).toEqual(['404', '404']);

    await getPrisma().project.delete({ where: { id: project.id } });
    expect(await both(owner, project.id)).toEqual(['404', '404']);
  });
  it('reads no project when the live identity is not the expected one', async () => {
    const project = await getPrisma().project.create({ data: { ownerId: owner, name: 'Diagram identity', slug: `test-${randomUUID()}` } });
    const expected = { database: 'archloom_test', role: 'archloom_project_test' };
    expect(await isolatedRole(getPrisma(), owner, project.id, expected)).toBe('OWNER');
    for (const wrong of [{ ...expected, database: 'archloom' }, { ...expected, role: 'archloom_project_dev' }]) {
      await expect(isolatedRole(getPrisma(), owner, project.id, wrong)).rejects.toThrow('Unexpected project database identity');
    }
  });
  it('13.06: proves existence independently of any user, and stops on a wrong live identity', async () => {
    const project = await getPrisma().project.create({ data: { ownerId: owner, name: 'Diagram existence', slug: `test-${randomUUID()}` } });
    const exists = async (projectId: string) => {
      const response = await fetch(base.replace('/resolve', '/exists'), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signExistenceToken({ projectId }, privateKey, 'isolated-test-spec')}` }, body: JSON.stringify({ projectId }) });
      return [response.status, await response.json()];
    };
    expect(await exists(project.id)).toEqual([200, { projectId: project.id, exists: true }]);
    const missing = randomUUID();
    expect(await exists(missing)).toEqual([200, { projectId: missing, exists: false }]);
    await getPrisma().project.delete({ where: { id: project.id } });
    expect(await exists(project.id)).toEqual([200, { projectId: project.id, exists: false }]);
    await expect(isolatedExists(getPrisma(), missing, { database: 'archloom', role: 'archloom_project_test' })).rejects.toThrow('Unexpected project database identity');
  });
});
