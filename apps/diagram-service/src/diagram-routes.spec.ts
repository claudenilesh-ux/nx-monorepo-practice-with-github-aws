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
const store = { load: jest.fn(), save: jest.fn() };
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
});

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
