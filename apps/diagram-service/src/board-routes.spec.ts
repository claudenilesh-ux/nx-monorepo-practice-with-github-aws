/**
 * U05-D3/D4 (routes) and the route half of U05-D11: the board and personal-chat HTTP contract with Clerk's real verifier
 * and a synthetic key pair; authorization and storage are doubles. PostgreSQL behaviour (transactions, CHECKs, grants,
 * deletion) is U05-D5/D6, on the local test database.
 */
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { AddressInfo } from 'node:net';
import { AccessOutcome } from './access-client';
import { BOARD_LIMITS, PROJECT_SCOPE } from './board';
import { boardRouter } from './board-routes';
import { diagramRouter } from './diagram-routes';
import { createApp } from './service';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const other = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const origin = 'http://localhost:3000';
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin, jwtKey: pair.publicKey };
const now = Math.floor(Date.now() / 1000);
function token(sub: string, key = pair.privateKey, iss = 'https://example.clerk.accounts.dev') {
  const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' }, { iss, sub, sid: 'sess_1', azp: origin, iat: now - 5, nbf: now - 5, exp: now + 600, v: 2 }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return `Bearer ${input}.${sign('RSA-SHA256', Buffer.from(input), key).toString('base64url')}`;
}
const authorization = token('user_abc123');

const projectId = randomUUID();
const updatedAt = new Date('2026-12-07T10:00:00.123Z');
const steps: string[] = [];
const resolve = jest.fn<Promise<AccessOutcome>, [unknown]>();
const store = { load: jest.fn(), save: jest.fn() };
const diagrams = { load: jest.fn(), save: jest.fn(), createVersion: jest.fn(), listVersions: jest.fn(), getVersion: jest.fn(), restore: jest.fn() };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;

beforeAll(async () => {
  const app = createApp(async () => undefined);
  app.use(diagramRouter({ clerk, resolve, store: diagrams }));
  app.use(boardRouter({ clerk, resolve, store }));
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => {
  steps.length = 0;
  jest.spyOn(console, 'error').mockReset().mockImplementation(() => undefined);
  resolve.mockReset().mockImplementation(async () => { steps.push('authorize'); return { outcome: 'ALLOWED', role: 'OWNER' }; });
  store.load.mockReset().mockResolvedValue({ schemaVersion: 1, revision: 0, document: null, updatedAt: null });
  store.save.mockReset().mockImplementation(async () => { steps.push('save'); return { outcome: 'SAVED', revision: 1, updatedAt }; });
  diagrams.load.mockReset().mockResolvedValue({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
});

const board = () => ({ format: 1, diagrams: [{ key: 'k1', row: 0, header: { board: { title: 'Kafka' } }, steps: [{ say: 'Hi', add: [] }], previous: [] }], edits: { over: {}, added: [], removed: [], order: [] } });
const chat = () => ({ format: 1, messages: [{ role: 'user', text: 'What is Kafka?' }] });
const valid = (document: unknown = board()) => ({ operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, document });
const BOARD = `/api/projects/${projectId}/board`;
const CHAT = `${BOARD}/chat`;
async function call(method: string, body?: unknown, { path = BOARD, headers = {} as Record<string, string> } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { authorization, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, json: text.startsWith('{') ? JSON.parse(text) : undefined, text, cache: response.headers.get('cache-control') };
}

describe('GET board', () => {
  it('returns the approved empty shape with READ, never cached', async () => {
    const result = await call('GET');
    expect([result.status, result.json, result.cache]).toEqual([200, { schemaVersion: 1, revision: 0, document: null, updatedAt: null }, 'no-store']);
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'READ' });
    expect(store.load).toHaveBeenCalledWith(projectId, PROJECT_SCOPE);
  });
  it('returns a stored board exactly', async () => {
    store.load.mockResolvedValue({ schemaVersion: 1, revision: 3, document: board(), updatedAt });
    expect((await call('GET')).json).toEqual({ schemaVersion: 1, revision: 3, document: board(), updatedAt: updatedAt.toISOString() });
  });
  it('lets a Viewer read', async () => {
    resolve.mockResolvedValue({ outcome: 'ALLOWED', role: 'VIEWER' });
    expect((await call('GET')).status).toBe(200);
  });
  it('maps a deleted project to a generic 404 and hides storage failures', async () => {
    store.load.mockResolvedValueOnce({ outcome: 'DELETED' }).mockRejectedValueOnce(new Error('postgresql://u:secret@h/db SELECT'));
    expect([(await call('GET')).status, (await call('GET')).status]).toEqual([404, 503]);
    expect(JSON.stringify((console.error as jest.Mock).mock.calls)).not.toMatch(/secret|SELECT/);
  });
});

describe('PUT board', () => {
  it('validates, authorizes WRITE, then saves: first save is revision 1', async () => {
    const body = valid();
    const result = await call('PUT', body);
    expect([result.status, result.json]).toEqual([200, { operationId: body.operationId, revision: 1, updatedAt: updatedAt.toISOString() }]);
    expect(steps).toEqual(['authorize', 'save']);
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'WRITE' });
    expect(store.save).toHaveBeenCalledWith(projectId, PROJECT_SCOPE, 'user_abc123', body, expect.stringMatching(/^[0-9a-f]{64}$/));
  });
  it('sends an identical replay with the identical fingerprint (the store answers the original commit)', async () => {
    const body = valid();
    await call('PUT', body);
    await call('PUT', body);
    expect(store.save.mock.calls[0][4]).toBe(store.save.mock.calls[1][4]);
  });
  it.each<[unknown, number, Record<string, unknown>]>([
    [{ outcome: 'REVISION_CONFLICT', currentRevision: 4 }, 409, { code: 'REVISION_CONFLICT', currentRevision: 4 }],
    [{ outcome: 'IDEMPOTENCY_KEY_REUSED' }, 409, { code: 'IDEMPOTENCY_KEY_REUSED' }],
    [{ outcome: 'DELETED' }, 404, { code: 'PROJECT_NOT_FOUND' }],
  ])('maps store outcome %j', async (outcome, status, error) => {
    store.save.mockResolvedValue(outcome);
    const result = await call('PUT', valid());
    expect([result.status, result.json.error]).toEqual([status, { ...error, message: expect.any(String) }]);
  });
  it.each<[AccessOutcome, number, string]>([
    [{ outcome: 'FORBIDDEN' }, 403, 'FORBIDDEN'], [{ outcome: 'NOT_FOUND' }, 404, 'PROJECT_NOT_FOUND'], [{ outcome: 'UNAVAILABLE' }, 503, 'ACCESS_UNAVAILABLE'],
  ])('Viewer and outsider never reach storage: %j', async (outcome, status, code) => {
    resolve.mockResolvedValue(outcome);
    const result = await call('PUT', valid());
    expect([result.status, result.json.error.code]).toEqual([status, code]);
    expect(store.save).not.toHaveBeenCalled();
  });
  it('refuses a board with 422 and a reason code only, before authorization', async () => {
    const secret = 'javascript:alert("secret-content")';
    const result = await call('PUT', valid({ ...board(), diagrams: [{ ...board().diagrams[0], steps: [{ say: secret }] }] }));
    expect([result.status, result.json]).toEqual([422, { error: { code: 'VALIDATION_ERROR', message: expect.any(String), reason: 'UNSAFE_URL' } }]);
    expect(result.text).not.toContain('secret-content');
    expect(steps).toEqual([]);
    for (const [bad, reason] of [
      [valid({ ...board(), messages: [] }), 'UNKNOWN_FIELD'], [valid(chat()), 'UNKNOWN_FIELD'], [valid({ ...board(), format: 2 }), 'UNSUPPORTED_FORMAT'],
      [{ ...valid(), schemaVersion: 2 }, 'INVALID_REQUEST'], ['{"operationId":', 'INVALID_REQUEST'],
    ] as const) {
      const refused = await call('PUT', bad);
      expect([refused.status, refused.json.error.reason]).toEqual([422, reason]);
    }
  });
  it('answers 413 above 2 MiB and accepts exactly the limit', async () => {
    const tooLarge = await call('PUT', JSON.stringify(valid()).padEnd(BOARD_LIMITS.bytes + 1));
    expect([tooLarge.status, tooLarge.json.error.code]).toEqual([413, 'PAYLOAD_TOO_LARGE']);
    expect((await call('PUT', JSON.stringify(valid()).padEnd(BOARD_LIMITS.bytes))).status).toBe(200);
    expect(steps).toEqual(['authorize', 'save']);
  });
  it('answers 503 for a storage failure without details', async () => {
    store.save.mockRejectedValue(Object.assign(new Error('secret'), { code: 'P2028' }));
    const result = await call('PUT', valid());
    expect([result.status, result.json.error.code]).toEqual([503, 'DIAGRAM_UNAVAILABLE']);
    expect(console.error).toHaveBeenCalledWith('board persistence unavailable (P2028)');
  });
});

describe('personal chat (A1.4, P1 a)', () => {
  it('is scoped to the verified caller: reads and writes their own row only', async () => {
    await call('GET', undefined, { path: CHAT });
    expect(store.load).toHaveBeenCalledWith(projectId, 'user_abc123');
    const body = valid(chat());
    expect((await call('PUT', body, { path: CHAT })).status).toBe(200);
    expect(store.save).toHaveBeenCalledWith(projectId, 'user_abc123', 'user_abc123', body, expect.any(String));
    await call('GET', undefined, { path: CHAT, headers: { authorization: token('user_other9') } });
    expect(store.load).toHaveBeenLastCalledWith(projectId, 'user_other9');
  });
  it('needs project membership (READ): a Viewer keeps their own chat, an outsider gets 404', async () => {
    resolve.mockResolvedValue({ outcome: 'ALLOWED', role: 'VIEWER' });
    expect((await call('PUT', valid(chat()), { path: CHAT })).status).toBe(200);
    expect(resolve).toHaveBeenLastCalledWith({ userId: 'user_abc123', projectId, action: 'READ' });
    resolve.mockResolvedValue({ outcome: 'NOT_FOUND' });
    store.save.mockClear(); store.load.mockClear();
    expect((await call('PUT', valid(chat()), { path: CHAT })).status).toBe(404);
    expect((await call('GET', undefined, { path: CHAT })).status).toBe(404);
    expect(store.save).not.toHaveBeenCalled();
    expect(store.load).not.toHaveBeenCalled();
  });
  it('refuses the shared board, attachments and other formats on the chat route', async () => {
    for (const [bad, reason] of [
      [valid(board()), 'UNKNOWN_FIELD'], [valid({ format: 1, messages: [{ role: 'user', text: 'x', image: 'data' }] }), 'MESSAGE_ATTACHMENT'],
      [valid({ format: 3, messages: [] }), 'UNSUPPORTED_FORMAT'],
    ] as const) {
      const refused = await call('PUT', bad, { path: CHAT });
      expect([refused.status, refused.json.error.reason]).toEqual([422, reason]);
    }
    expect(steps).toEqual([]);
  });
  it('fingerprints a chat save apart from a board save with the same ID and content', async () => {
    const id = randomUUID();
    await call('PUT', { ...valid(chat()), operationId: id }, { path: CHAT });
    await call('PUT', { ...valid(), operationId: id });
    expect(store.save.mock.calls[0][4]).not.toBe(store.save.mock.calls[1][4]);
  });
});

describe('routing', () => {
  it('requires a session before reading the body, and refuses a token from another Clerk instance', async () => {
    for (const path of [BOARD, CHAT]) for (const method of ['GET', 'PUT']) {
      const result = await call(method, method === 'PUT' ? 'x'.repeat(BOARD_LIMITS.bytes + 1) : undefined, { path, headers: { authorization: '' } });
      expect([result.status, result.json.error.code]).toEqual([401, 'UNAUTHORIZED']);
      const foreign = await call(method, method === 'PUT' ? valid() : undefined, { path, headers: { authorization: token('user_abc123', other.privateKey, 'https://other.clerk.accounts.dev') } });
      expect(foreign.status).toBe(401);
    }
    expect(steps).toEqual([]);
  });
  it('rejects invalid project IDs without a default error page', async () => {
    for (const id of ['nope', '%zz']) for (const suffix of ['', '/chat']) {
      const result = await call('PUT', valid(), { path: `/api/projects/${id}/board${suffix}` });
      expect(result.status).toBeGreaterThanOrEqual(400);
      expect(result.text).not.toMatch(/ at |node_modules/);
    }
  });
  it('leaves the diagram routes as they were', async () => {
    const result = await call('GET', undefined, { path: `/api/projects/${projectId}/diagram` });
    expect(result.json).toEqual({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    expect(store.load).not.toHaveBeenCalled();
  });
});
