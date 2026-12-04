/**
 * HTTP contract with Clerk's real verifier and a synthetic key pair; authorization and storage are doubles.
 * Genuine sessions, the real Project Service and PostgreSQL are covered elsewhere.
 */
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { AddressInfo } from 'node:net';
import { AccessOutcome } from './access-client';
import { MAX_BODY_BYTES, diagramRouter } from './diagram-routes';
import { createApp } from './service';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const origin = 'http://localhost:3000';
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin, jwtKey: pair.publicKey };
const now = Math.floor(Date.now() / 1000);
const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' }, { iss: 'https://example.clerk.accounts.dev', sub: 'user_abc123', sid: 'sess_1', azp: origin, iat: now - 5, nbf: now - 5, exp: now + 600, v: 2 }]
  .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
const authorization = `Bearer ${input}.${sign('RSA-SHA256', Buffer.from(input), pair.privateKey).toString('base64url')}`;

const projectId = randomUUID();
const updatedAt = new Date('2026-12-02T10:00:00.123Z');
const steps: string[] = [];
const resolve = jest.fn<Promise<AccessOutcome>, [unknown]>();
const store = { load: jest.fn(), save: jest.fn(), createVersion: jest.fn(), listVersions: jest.fn(), getVersion: jest.fn(), restore: jest.fn() };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;

beforeAll(async () => {
  const app = createApp(async () => undefined);
  app.use(diagramRouter({ clerk, resolve, store }));
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => {
  steps.length = 0;
  jest.spyOn(console, 'error').mockReset().mockImplementation(() => undefined);
  resolve.mockReset().mockImplementation(async () => { steps.push('authorize'); return { outcome: 'ALLOWED', role: 'OWNER' }; });
  store.load.mockReset().mockResolvedValue({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
  store.save.mockReset().mockImplementation(async () => { steps.push('save'); return { outcome: 'SAVED', revision: 1, updatedAt }; });
  store.createVersion.mockReset().mockImplementation(async () => { steps.push('create'); return { outcome: 'CREATED', version: { ...meta, requestHash: 'x' } }; });
  store.listVersions.mockReset().mockResolvedValue([meta]);
  store.getVersion.mockReset().mockResolvedValue({ ...meta, schemaVersion: 1, snapshot: { nodes: [], edges: [] } });
  store.restore.mockReset().mockImplementation(async () => { steps.push('restore'); return { outcome: 'SAVED', revision: 4, updatedAt }; });
});
const versionId = randomUUID();
const meta = { id: versionId, versionNumber: 2, sourceRevision: 3, name: 'Before refactor', createdBy: 'user_abc123', createdAt: updatedAt };
const metaJson = { ...meta, createdAt: updatedAt.toISOString() };

const valid = () => ({ operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, snapshot: { nodes: [], edges: [] } });
async function call(method: string, body?: unknown, { path = `/api/projects/${projectId}/diagram`, headers = {} as Record<string, string> } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { authorization, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' || body instanceof Buffer ? (body as string) : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, json: text.startsWith('{') ? JSON.parse(text) : undefined, text, cache: response.headers.get('cache-control') };
}

describe('GET diagram', () => {
  it('returns exactly the approved empty shape, never cached', async () => {
    const result = await call('GET');
    expect(result).toMatchObject({ status: 200, cache: 'no-store' });
    expect(result.json).toEqual({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'READ' });
    expect(store.save).not.toHaveBeenCalled();
  });
  it('hides storage failures', async () => {
    store.load.mockRejectedValue(new Error('postgresql://u:secret@127.0.0.1/db SELECT'));
    const result = await call('GET');
    expect(result.status).toBe(503);
    expect(result.json).toEqual({ error: { code: 'DIAGRAM_UNAVAILABLE', message: 'Diagram storage is unavailable' } });
    expect(JSON.stringify((console.error as jest.Mock).mock.calls)).not.toMatch(/secret|SELECT/);
  });
});

describe('PUT diagram', () => {
  it('authorizes WRITE after validation and directly before saving', async () => {
    const body = valid();
    const result = await call('PUT', body);
    expect([result.status, result.json, result.cache]).toEqual([200, { operationId: body.operationId, revision: 1, updatedAt: updatedAt.toISOString() }, 'no-store']);
    expect(steps).toEqual(['authorize', 'save']);
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'WRITE' });
    expect(store.save).toHaveBeenCalledWith(projectId, 'user_abc123', body, expect.stringMatching(/^[0-9a-f]{64}$/));
  });
  it('authorizes every retry again and never reaches storage when denied', async () => {
    const body = valid();
    await call('PUT', body);
    resolve.mockResolvedValue({ outcome: 'NOT_FOUND' });
    expect((await call('PUT', body)).status).toBe(404);
    expect(store.save).toHaveBeenCalledTimes(1);
  });
  it.each<[AccessOutcome, number, string]>([
    [{ outcome: 'FORBIDDEN' }, 403, 'FORBIDDEN'], [{ outcome: 'NOT_FOUND' }, 404, 'PROJECT_NOT_FOUND'],
    [{ outcome: 'UNAVAILABLE' }, 503, 'ACCESS_UNAVAILABLE'], [{ outcome: 'ALLOWED', role: 'VIEWER' }, 503, 'ACCESS_UNAVAILABLE'],
  ])('maps %j', async (outcome, status, code) => {
    resolve.mockResolvedValue(outcome);
    const result = await call('PUT', valid());
    expect([result.status, result.json.error.code]).toEqual([status, code]);
    expect(store.save).not.toHaveBeenCalled();
  });
  it('reports conflicts with the observed revision', async () => {
    store.save.mockResolvedValueOnce({ outcome: 'REVISION_CONFLICT', currentRevision: 4 }).mockResolvedValueOnce({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    const conflict = await call('PUT', valid());
    expect([conflict.status, conflict.json]).toEqual([409, { error: { code: 'REVISION_CONFLICT', message: expect.any(String), currentRevision: 4 } }]);
    const reused = await call('PUT', valid());
    expect([reused.status, reused.json]).toEqual([409, { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: expect.any(String) } }]);
  });
  it('answers 503 for a storage failure', async () => {
    store.save.mockRejectedValue(Object.assign(new Error('secret'), { code: 'P2028' }));
    const result = await call('PUT', valid());
    expect([result.status, result.json.error.code]).toEqual([503, 'DIAGRAM_UNAVAILABLE']);
    expect(console.error).toHaveBeenCalledWith('diagram persistence unavailable (P2028)');
  });

  it.each<[string, unknown, number, string, Record<string, string>]>([
    ['malformed JSON', '{"operationId":', 400, 'VALIDATION_ERROR', {}],
    ['no body', undefined, 400, 'VALIDATION_ERROR', {}],
    ['other content type', JSON.stringify(valid()), 400, 'VALIDATION_ERROR', { 'content-type': 'text/plain' }],
    ['compressed body', JSON.stringify(valid()), 400, 'VALIDATION_ERROR', { 'content-encoding': 'gzip' }],
    ['invalid request', { ...valid(), schemaVersion: 2 }, 400, 'VALIDATION_ERROR', {}],
    ['one byte too many', JSON.stringify(valid()).padEnd(MAX_BODY_BYTES + 1), 413, 'PAYLOAD_TOO_LARGE', {}],
  ])('rejects %s before authorization and storage', async (_name, body, status, code, headers) => {
    const result = await call('PUT', body, { headers });
    expect([result.status, result.json.error.code, result.cache]).toEqual([status, code, 'no-store']);
    expect(steps).toEqual([]);
  });
  it('accepts a body of exactly the limit', async () => {
    expect((await call('PUT', JSON.stringify(valid()).padEnd(MAX_BODY_BYTES))).status).toBe(200);
  });
});

describe('routing', () => {
  it('requires a session before reading the body', async () => {
    for (const method of ['GET', 'PUT']) {
      const result = await call(method, method === 'PUT' ? 'x'.repeat(MAX_BODY_BYTES + 1) : undefined, { headers: { authorization: '' } });
      expect([result.status, result.json.error.code]).toEqual([401, 'UNAUTHORIZED']);
    }
  });
  it('rejects invalid project IDs without a default error page', async () => {
    for (const id of ['nope', '%zz']) for (const method of ['GET', 'PUT']) {
      const result = await call(method, method === 'PUT' ? valid() : undefined, { path: `/api/projects/${id}/diagram` });
      expect([result.status, result.json?.error.code]).toEqual([400, 'VALIDATION_ERROR']);
      expect(result.text).not.toMatch(/ at |node_modules/);
    }
    expect(steps).toEqual([]);
  });
  it('uses one spelling of the project ID for storage', async () => {
    await call('PUT', valid(), { path: `/api/projects/${projectId.toUpperCase()}/diagram` });
    expect(store.save.mock.calls[0][0]).toBe(projectId);
  });
  it('has no other mutation and keeps health public', async () => {
    for (const method of ['PATCH', 'POST', 'DELETE']) expect((await call(method, valid())).status).toBe(404);
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect(store.save).not.toHaveBeenCalled();
  });
});

describe('versions (13.06)', () => {
  const versions = `/api/projects/${projectId}/diagram/versions`;
  const create = () => ({ operationId: randomUUID(), expectedRevision: 3, name: '  Before refactor ' });
  it('creates with WRITE after validation, trimmed name, 201 metadata only', async () => {
    const body = create();
    const result = await call('POST', body, { path: versions });
    expect([result.status, result.json, result.cache]).toEqual([201, metaJson, 'no-store']);
    expect(steps).toEqual(['authorize', 'create']);
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'WRITE' });
    expect(store.createVersion).toHaveBeenCalledWith(projectId, 'user_abc123', { ...body, name: 'Before refactor' }, expect.stringMatching(/^[0-9a-f]{64}$/));
  });
  it.each([
    ['revision zero', { expectedRevision: 0 }], ['empty name', { name: '   ' }], ['long name', { name: 'x'.repeat(101) }],
    ['control character', { name: 'a\u0007b' }], ['number name', { name: 5 }], ['unknown field', { extra: 1 }], ['uppercase operation', { operationId: randomUUID().toUpperCase() }],
  ])('rejects %s before authorization', async (_name, patch) => {
    const result = await call('POST', { ...create(), ...patch }, { path: versions });
    expect([result.status, result.json.error.code]).toEqual([400, 'VALIDATION_ERROR']);
    expect(steps).toEqual([]);
  });
  it.each<[unknown, number, string]>([
    [{ outcome: 'VERSION_LIMIT_REACHED' }, 409, 'VERSION_LIMIT_REACHED'], [{ outcome: 'DIAGRAM_NOT_SAVED' }, 409, 'DIAGRAM_NOT_SAVED'],
    [{ outcome: 'IDEMPOTENCY_KEY_REUSED' }, 409, 'IDEMPOTENCY_KEY_REUSED'], [{ outcome: 'DELETED' }, 404, 'PROJECT_NOT_FOUND'],
  ])('maps creation outcome %j', async (outcome, status, code) => {
    store.createVersion.mockResolvedValue(outcome);
    const result = await call('POST', create(), { path: versions });
    expect([result.status, result.json]).toEqual([status, { error: { code, message: expect.any(String) } }]);
  });
  it('denies a Viewer creation without touching storage', async () => {
    resolve.mockResolvedValue({ outcome: 'FORBIDDEN' });
    expect((await call('POST', create(), { path: versions })).json.error.code).toBe('FORBIDDEN');
    expect(store.createVersion).not.toHaveBeenCalled();
  });
  it('lists metadata with READ', async () => {
    const result = await call('GET', undefined, { path: versions });
    expect([result.status, result.json]).toEqual([200, { versions: [metaJson] }]);
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'READ' });
  });
  it('returns one version with its snapshot, scoped by project and canonical version ID', async () => {
    const result = await call('GET', undefined, { path: `${versions}/${versionId.toUpperCase()}` });
    expect([result.status, result.json]).toEqual([200, { ...metaJson, schemaVersion: 1, snapshot: { nodes: [], edges: [] } }]);
    expect(store.getVersion).toHaveBeenCalledWith(projectId, versionId);
  });
  it('answers VERSION_NOT_FOUND and a generic 404 for deleted projects', async () => {
    store.getVersion.mockResolvedValueOnce({ outcome: 'VERSION_NOT_FOUND' }).mockResolvedValueOnce({ outcome: 'DELETED' });
    expect((await call('GET', undefined, { path: `${versions}/${versionId}` })).json.error.code).toBe('VERSION_NOT_FOUND');
    expect((await call('GET', undefined, { path: `${versions}/${versionId}` })).json.error.code).toBe('PROJECT_NOT_FOUND');
    store.listVersions.mockResolvedValueOnce({ outcome: 'DELETED' });
    expect((await call('GET', undefined, { path: versions })).json.error.code).toBe('PROJECT_NOT_FOUND');
  });
  it('rejects a malformed version ID before authorization', async () => {
    for (const [method, suffix] of [['GET', ''], ['POST', '/restore']]) {
      const result = await call(method, method === 'POST' ? { operationId: randomUUID(), expectedRevision: 1 } : undefined, { path: `${versions}/nope${suffix}` });
      expect([result.status, result.json.error.code]).toEqual([400, 'VALIDATION_ERROR']);
    }
    expect(steps).toEqual([]);
  });
  it('restores with WRITE and answers the receipt', async () => {
    const body = { operationId: randomUUID(), expectedRevision: 3 };
    const result = await call('POST', body, { path: `${versions}/${versionId}/restore` });
    expect([result.status, result.json]).toEqual([200, { operationId: body.operationId, revision: 4, updatedAt: updatedAt.toISOString() }]);
    expect(steps).toEqual(['authorize', 'restore']);
    expect(store.restore).toHaveBeenCalledWith(projectId, 'user_abc123', versionId, body, expect.stringMatching(/^[0-9a-f]{64}$/));
  });
  it.each<[unknown, number, string]>([
    [{ outcome: 'REVISION_CONFLICT', currentRevision: 7 }, 409, 'REVISION_CONFLICT'], [{ outcome: 'VERSION_NOT_FOUND' }, 404, 'VERSION_NOT_FOUND'],
    [{ outcome: 'IDEMPOTENCY_KEY_REUSED' }, 409, 'IDEMPOTENCY_KEY_REUSED'], [{ outcome: 'DELETED' }, 404, 'PROJECT_NOT_FOUND'],
  ])('maps restore outcome %j', async (outcome, status, code) => {
    store.restore.mockResolvedValue(outcome);
    const result = await call('POST', { operationId: randomUUID(), expectedRevision: 3 }, { path: `${versions}/${versionId}/restore` });
    expect([result.status, result.json.error.code]).toEqual([status, code]);
  });
  it('maps a deleted project on save and load to a generic 404', async () => {
    store.save.mockResolvedValue({ outcome: 'DELETED' });
    store.load.mockResolvedValue({ outcome: 'DELETED' });
    expect((await call('PUT', valid())).json.error.code).toBe('PROJECT_NOT_FOUND');
    expect((await call('GET')).json.error.code).toBe('PROJECT_NOT_FOUND');
  });
});
