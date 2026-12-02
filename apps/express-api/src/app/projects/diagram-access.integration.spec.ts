import express from 'express';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, signDiagramToken } from '../../../../../libs/diagram-access/src';
import { disconnectPrisma, getPrisma } from '../database/prisma';
import { diagramAccessRouter } from './diagram-access';
import { changeProjectAccess, getAccessibleProject, revokeProjectAccess } from './projects.service';

const integration = process.env.RUN_DATABASE_TESTS === '1' ? describe : describe.skip;
integration('diagram access resolution with isolated database (synthetic users)', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const user = () => `user_${randomUUID().replace(/-/g, '')}`;
  const [owner, editor, viewer, outsider] = [user(), user(), user(), user()];
  let server: ReturnType<express.Express['listen']>;
  let base: string;
  beforeAll(async () => {
    const app = express();
    app.use('/internal/v1/diagram-access', diagramAccessRouter({ keys: { diagram: publicKey }, resolveRole: async (userId, id) => (await getAccessibleProject(userId, id)).accessRole }));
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
    const response = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signDiagramToken(request, privateKey, 'diagram')}` }, body: JSON.stringify(request) });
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
});
