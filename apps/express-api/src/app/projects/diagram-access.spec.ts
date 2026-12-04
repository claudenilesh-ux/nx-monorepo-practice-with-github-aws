import express from 'express';
import { generateKeyPairSync } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, signDiagramToken, signExistenceToken } from '../../../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken } from '../../../../../libs/notification-events/src/service-token';
import { diagramAccessRouter, diagramPublicKeys, internalDiagramRouter } from './diagram-access';
import { ProjectError } from './projects.service';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const diagram = pair();
const notification = pair();
const request: AccessRequest = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' };
const resolveRole = jest.fn<Promise<string>, [string, string]>();
const projectExists = jest.fn<Promise<boolean>, [string]>();
let server: ReturnType<express.Express['listen']>;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use('/internal/v1/diagram-access', diagramAccessRouter({ keys: { diagram: diagram.publicKey }, resolveRole, projectExists }));
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/v1/diagram-access/resolve`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => { resolveRole.mockReset().mockResolvedValue('OWNER'); projectExists.mockReset().mockResolvedValue(true); });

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

describe('isolated-test keys and the database profile', () => {
  const url = 'postgresql://archloom_project_test:x@127.0.0.1:5432/archloom_test';
  const isolated = { RUN_DATABASE_TESTS: '1', ARCHLOOM_DATABASE_PROFILE: 'test', DATABASE_URL: url };
  const local = { ARCHLOOM_DATABASE_PROFILE: 'local', DATABASE_URL: 'postgresql://archloom_project_dev:x@127.0.0.1:5432/archloom' };
  const reserved = { 'isolated-test-1': diagram.publicKey };
  const ordinary = { 'diagram-local': diagram.publicKey };
  const env = (keys: object | undefined, profile: object) => ({ ...profile, DIAGRAM_SERVICE_PUBLIC_KEYS: keys ? JSON.stringify(keys) : '' }) as NodeJS.ProcessEnv;

  it('accepts reserved keys only in the isolated profile and ordinary keys only outside it', () => {
    expect(Object.keys(diagramPublicKeys(env(reserved, isolated)))).toEqual(['isolated-test-1']);
    for (const profile of [local, {}, { ARCHLOOM_DATABASE_PROFILE: 'cloud' }, { ...local, RUN_DATABASE_TESTS: '0' }]) expect(Object.keys(diagramPublicKeys(env(ordinary, profile)))).toEqual(['diagram-local']);
  });
  it.each<[string, object, object]>([
    ['reserved, local', reserved, local],
    ['reserved, local on another port', reserved, { ...local, PORT: '3911' }],
    ['reserved, unset', reserved, {}],
    ['reserved, cloud', reserved, { ARCHLOOM_DATABASE_PROFILE: 'cloud' }],
    ['reserved, profile without test mode', reserved, { ...isolated, RUN_DATABASE_TESTS: undefined }],
    ['reserved, test mode 0', reserved, { ...isolated, RUN_DATABASE_TESTS: '0' }],
    ['reserved, test mode true', reserved, { ...isolated, RUN_DATABASE_TESTS: 'true' }],
    ['reserved, test mode without profile', reserved, { ...isolated, ARCHLOOM_DATABASE_PROFILE: undefined }],
    ['reserved, test mode with local profile', reserved, { ...isolated, ARCHLOOM_DATABASE_PROFILE: 'local' }],
    ['reserved, local notifications', reserved, { ...isolated, ARCHLOOM_NOTIFICATION_MODE: 'local-development' }],
    ['reserved, development database', reserved, { ...isolated, DATABASE_URL: local.DATABASE_URL }],
    ['reserved, remote database', reserved, { ...isolated, DATABASE_URL: url.replace('127.0.0.1', 'db.example') }],
    ['reserved, no database', reserved, { ...isolated, DATABASE_URL: undefined }],
    ['reserved, direct URL', reserved, { ...isolated, DIRECT_URL: url }],
    ['ordinary, isolated', ordinary, isolated],
    ['ordinary, half a test profile', ordinary, { ...isolated, RUN_DATABASE_TESTS: undefined }],
    ['mixed, isolated', { ...ordinary, ...reserved }, isolated],
    ['mixed, local', { ...ordinary, ...reserved }, local],
  ])('stops startup: %s', (_name, keys, profile) => { expect(() => internalDiagramRouter(env(keys, profile))).toThrow(/database profile|selected profile/); });

  /** The real router on a fake database; returns the status and whether projects were read. */
  async function call(keys: object | undefined, profile: object, kid: string, db: { identity?: object[] | Error; found?: object | null; installed?: boolean }) {
    const findFirst = jest.fn(async () => db.found ?? null);
    const outside = jest.fn(async () => db.found ?? null);
    const tx = { $queryRaw: jest.fn(async (query?: TemplateStringsArray) => { if (db.identity instanceof Error) throw db.identity; return query?.join('').includes('pg_constraint') ? [{ installed: db.installed ?? true }] : db.identity; }), project: { findFirst } };
    const $transaction = jest.fn(async (work: (client: unknown) => Promise<unknown>) => work(tx));
    const app = express();
    app.use('/internal/v1/diagram-access', internalDiagramRouter(env(keys, profile), () => ({ $transaction, project: { findFirst: outside } }) as never));
    const listener = await new Promise<ReturnType<express.Express['listen']>>((ready) => { const s = app.listen(0, '127.0.0.1', () => ready(s)); });
    try {
      const response = await fetch(`http://127.0.0.1:${(listener.address() as AddressInfo).port}/internal/v1/diagram-access/resolve`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signDiagramToken(request, diagram.privateKey, kid)}` }, body: JSON.stringify(request),
      });
      await response.text();
      return { status: response.status, inside: findFirst.mock.calls.length, outside: outside.mock.calls.length, transactions: $transaction.mock.calls.length };
    } finally { listener.closeAllConnections(); listener.close(); }
  }
  const live = { database: 'archloom_test', role: 'archloom_project_test', login: 'archloom_project_test' };
  const found = { id: request.projectId, ownerId: request.userId, collaborators: [] };

  it('looks the role up inside the transaction that proved the identity', async () => {
    expect(await call(reserved, isolated, 'isolated-test-1', { identity: [live], found })).toEqual({ status: 200, inside: 1, outside: 0, transactions: 1 });
    expect(await call(reserved, isolated, 'isolated-test-1', { identity: [live], found: null })).toEqual({ status: 404, inside: 1, outside: 0, transactions: 1 });
  });
  it.each<[string, object[] | Error]>([
    ['development database', [{ ...live, database: 'archloom' }]],
    ['development role', [{ ...live, role: 'archloom_project_dev' }]],
    ['other login role', [{ ...live, login: 'archloom_local' }]],
    ['no row', []],
    ['two rows', [live, live]],
    ['failed query', new Error('connect ECONNREFUSED')],
  ])('answers unavailable without reading projects: %s', async (_name, identity) => {
    for (const project of [found, null]) expect(await call(reserved, isolated, 'isolated-test-1', { identity, found: project })).toEqual({ status: 503, inside: 0, outside: 0, transactions: 1 });
  });
  it('rejects isolated credentials in normal development before any database access', async () => {
    for (const keys of [ordinary, undefined]) expect(await call(keys, local, 'isolated-test-1', { identity: [live], found })).toEqual({ status: 401, inside: 0, outside: 0, transactions: 0 });
  });
  it('starts the isolated profile without keys, with authorization unavailable', async () => {
    expect(await call(undefined, isolated, 'isolated-test-1', { identity: [live], found })).toEqual({ status: 401, inside: 0, outside: 0, transactions: 0 });
  });
  it('keeps the normal lookup for ordinary keys', async () => {
    expect(await call(ordinary, local, 'diagram-local', { found })).toEqual({ status: 200, inside: 0, outside: 1, transactions: 0 });
  });
  // 13.07 R8: reserved local-development keys, only in the local profile on the exact development identity.
  const localKeys = { 'local-development-1': diagram.publicKey };
  const devLive = { database: 'archloom', role: 'archloom_project_dev', login: 'archloom_project_dev' };
  const capturing = { ...local, PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true', ARCHLOOM_LIFECYCLE_MODE: 'local-development' };
  it('13.07 refuses local persistence without deletion capture and its migration', async () => {
    const refused = { status: 503, inside: 0, outside: 0 };
    for (const profile of [local, { ...capturing, PROJECT_LIFECYCLE_OUTBOX_ENABLED: undefined }, { ...capturing, ARCHLOOM_LIFECYCLE_MODE: undefined }]) expect(await call(localKeys, profile, 'local-development-1', { identity: [devLive], found })).toEqual({ ...refused, transactions: 0 });
    expect(await call(localKeys, capturing, 'local-development-1', { identity: [devLive], found, installed: false })).toEqual({ ...refused, transactions: 1 });
  });
  it('accepts local-development keys only in the local profile and proves the development identity first', async () => {
    expect(Object.keys(diagramPublicKeys(env(localKeys, local)))).toEqual(['local-development-1']);
    expect(await call(localKeys, capturing, 'local-development-1', { identity: [devLive], found })).toEqual({ status: 200, inside: 1, outside: 0, transactions: 1 });
    for (const identity of [[live], [{ ...devLive, role: 'archloom_local' }], [{ ...devLive, login: 'archloom_local' }]]) expect(await call(localKeys, capturing, 'local-development-1', { identity, found })).toEqual({ status: 503, inside: 0, outside: 0, transactions: 1 });
  });
  it.each<[string, object, object]>([
    ['local keys, cloud', localKeys, { ...local, ARCHLOOM_DATABASE_PROFILE: 'cloud' }],
    ['local keys, unset profile', localKeys, { DATABASE_URL: local.DATABASE_URL }],
    ['local keys, isolated', localKeys, isolated],
    ['local keys, half a test profile', localKeys, { ...local, RUN_DATABASE_TESTS: '1' }],
    ['local keys, test database', localKeys, { ...local, DATABASE_URL: url }],
    ['local keys, other port', localKeys, { ...local, DATABASE_URL: local.DATABASE_URL.replace(':5432', ':55432') }],
    ['local keys, remote database', localKeys, { ...local, DATABASE_URL: local.DATABASE_URL.replace('127.0.0.1', 'db.prisma.io') }],
    ['local keys, no database', localKeys, { ...local, DATABASE_URL: undefined }],
    ['local keys mixed with ordinary', { ...localKeys, ...ordinary }, local],
    ['local keys mixed with reserved', { ...localKeys, ...reserved }, local],
  ])('13.07 stops startup: %s', (_name, keys, profile) => { expect(() => internalDiagramRouter(env(keys, profile))).toThrow(/database profile|local project target/); });
});

describe('13.06 existence endpoint', () => {
  const projectId = request.projectId;
  const exists = (body: unknown, bearer: string | null) => fetch(base.replace('/resolve', '/exists'), { method: 'POST', headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
  it('answers existence for a token bound to that project only', async () => {
    const yes = await exists({ projectId }, signExistenceToken({ projectId }, diagram.privateKey, 'diagram'));
    expect(yes.status).toBe(200);
    expect(await yes.json()).toEqual({ projectId, exists: true });
    projectExists.mockResolvedValue(false);
    expect(await (await exists({ projectId }, signExistenceToken({ projectId }, diagram.privateKey, 'diagram'))).json()).toEqual({ projectId, exists: false });
  });
  it('never accepts a resolve token, a foreign key or another project, and fails closed', async () => {
    expect((await exists({ projectId }, token())).status).toBe(401);
    expect((await exists({ projectId }, signExistenceToken({ projectId }, notification.privateKey, 'diagram'))).status).toBe(401);
    expect((await exists({ projectId: '345f7565-345f-41aa-8d02-452243fd1c01' }, signExistenceToken({ projectId }, diagram.privateKey, 'diagram'))).status).toBe(401);
    expect((await exists({ projectId, extra: 1 }, signExistenceToken({ projectId }, diagram.privateKey, 'diagram'))).status).toBe(400);
    expect((await post(request, signExistenceToken({ projectId }, diagram.privateKey, 'diagram'))).status).toBe(401); // and not the other way round
    expect(projectExists).not.toHaveBeenCalled();
    projectExists.mockRejectedValue(new Error('db down'));
    expect((await exists({ projectId }, signExistenceToken({ projectId }, diagram.privateKey, 'diagram'))).status).toBe(503);
  });
});
