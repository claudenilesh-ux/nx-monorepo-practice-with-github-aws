import express from 'express';
import { generateKeyPairSync } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, signDiagramToken } from '../../../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken } from '../../../../../libs/notification-events/src/service-token';
import { diagramAccessRouter, diagramPublicKeys } from './diagram-access';
import { ProjectError } from './projects.service';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const diagram = pair();
const notification = pair();
const request: AccessRequest = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' };
const resolveRole = jest.fn<Promise<string>, [string, string]>();
let server: ReturnType<express.Express['listen']>;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use('/internal/v1/diagram-access', diagramAccessRouter({ keys: { diagram: diagram.publicKey }, resolveRole }));
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/v1/diagram-access/resolve`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => resolveRole.mockReset().mockResolvedValue('OWNER'));

const token = (bound: AccessRequest = request) => signDiagramToken(bound, diagram.privateKey, 'diagram');
const post = (body: unknown, bearer: string | null = token(), type = 'application/json') =>
  fetch(base, { method: 'POST', headers: { 'content-type': type, ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('internal diagram access endpoint', () => {
  it('returns the minimal request-bound result', async () => {
    const response = await post(request);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ ...request, role: 'OWNER', allowed: true });
    expect(resolveRole).toHaveBeenCalledWith(request.userId, request.projectId);
  });

  it.each<[string, string, string]>([
    ['OWNER', 'READ', '200'], ['OWNER', 'WRITE', '200'], ['EDITOR', 'READ', '200'], ['EDITOR', 'WRITE', '200'],
    ['VIEWER', 'READ', '200'], ['VIEWER', 'WRITE', '403'], ['ADMIN', 'READ', '403'], ['ADMIN', 'WRITE', '403'],
  ])('%s %s -> %s', async (role, action, status) => {
    resolveRole.mockResolvedValue(role);
    const bound = { ...request, action: action as AccessRequest['action'] };
    const response = await post(bound, token(bound));
    expect(String(response.status)).toBe(status);
    expect(await response.json()).toEqual(status === '200' ? { ...bound, role, allowed: true } : { ...bound, allowed: false });
  });

  it('rejects other credentials before any permission lookup', async () => {
    const clerkLike = signServiceToken(notification.privateKey, 'diagram');
    for (const bearer of [null, 'garbage', signServiceToken(diagram.privateKey, 'diagram'), clerkLike, signDiagramToken(request, notification.privateKey, 'diagram'), signDiagramToken(request, diagram.privateKey, 'unknown'), signDiagramToken(request, diagram.privateKey, 'diagram', Math.floor(Date.now() / 1000) - 120)]) {
      expect((await post(request, bearer)).status).toBe(401);
    }
    expect((await post('{not json', null)).status).toBe(401); // identity before parsing
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it.each([
    ['user', { userId: 'user_other' }],
    ['project', { projectId: '00000000-0000-4000-8000-000000000000' }],
    ['action', { action: 'READ' }],
  ])('rejects a token bound to a different %s', async (_name, change) => {
    expect((await post({ ...request, ...change })).status).toBe(401);
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it('rejects malformed and oversized requests', async () => {
    for (const body of [{}, { ...request, role: 'OWNER' }, { ...request, userId: '' }, { ...request, userId: `user_${'a'.repeat(65)}` }, { ...request, projectId: 'x' }, { ...request, action: 'ADMIN' }, [request], '{not json'])
      expect((await post(body)).status).toBe(400);
    expect((await post(JSON.stringify(request), token(), 'text/plain')).status).toBe(400);
    expect((await post(JSON.stringify(request) + ' '.repeat(2000))).status).toBe(413);
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it('answers inaccessible projects generically and hides dependency errors', async () => {
    resolveRole.mockRejectedValue(new ProjectError(404, 'PROJECT_NOT_FOUND', 'Project not found'));
    const missing = await post(request);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } });
    resolveRole.mockRejectedValue(new Error('connect ECONNREFUSED postgresql://secret'));
    const broken = await post(request);
    expect(broken.status).toBe(503);
    expect(await broken.text()).not.toContain('secret');
  });
});

describe('diagram verification key configuration', () => {
  const env = (diagramKeys: unknown, notificationKeys: unknown = { n: notification.publicKey }) =>
    ({ DIAGRAM_SERVICE_PUBLIC_KEYS: diagramKeys === undefined ? '' : JSON.stringify(diagramKeys), NOTIFICATION_SERVICE_PUBLIC_KEYS: JSON.stringify(notificationKeys) }) as NodeJS.ProcessEnv;
  it('reads only its own variable and is empty when unset', () => {
    expect(diagramPublicKeys(env(undefined))).toEqual({});
    expect(Object.keys(diagramPublicKeys(env({ d: diagram.publicKey })))).toEqual(['d']);
  });
  it('rejects a reused Notification key, private keys and weak keys', () => {
    expect(() => diagramPublicKeys(env({ d: notification.publicKey }))).toThrow('must differ');
    expect(() => diagramPublicKeys(env({ d: diagram.privateKey }))).toThrow('Invalid service public key');
    expect(() => diagramPublicKeys(env({ d: generateKeyPairSync('rsa', { modulusLength: 1024, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }).publicKey }))).toThrow();
    expect(() => diagramPublicKeys(env([diagram.publicKey]))).toThrow('Invalid service key configuration');
  });
});
