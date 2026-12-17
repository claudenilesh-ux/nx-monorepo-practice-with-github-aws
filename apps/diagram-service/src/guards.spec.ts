/**
 * Isolated test application for the guards. Clerk's real verifier runs, networkless, against a key pair generated here:
 * these tokens are synthetic, so this is not evidence about genuine Clerk sessions.
 */
import express from 'express';
import { generateKeyPairSync, sign } from 'node:crypto';
import { AddressInfo } from 'node:net';
import { AccessOutcome } from './access-client';
import { projectAccess, userGuard } from './guards';
import { createApp } from './service';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const instance = pair();
const stranger = pair();
const origin = 'http://localhost:3000';
const projectId = '345f7565-345f-41aa-8d02-452243fd1c00';
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin, jwtKey: instance.publicKey };

// Clerk marks session tokens with this header category; other categories (JWT templates, M2M) are not sessions.
function session(claims: object = {}, key = instance.privateKey, category: string | undefined = 'cl_B7d4PD111AAA') {
  const now = Math.floor(Date.now() / 1000);
  const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: category }, { iss: 'https://example.clerk.accounts.dev', sub: 'user_abc123', sid: 'sess_1', azp: origin, iat: now - 5, nbf: now - 5, exp: now + 60, v: 2, ...claims }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), key).toString('base64url')}`;
}

const resolve = jest.fn<Promise<AccessOutcome>, [unknown]>();
let server: ReturnType<express.Express['listen']>;
let base: string;

beforeAll(async () => {
  const app = createApp(async () => undefined);
  const router = express.Router();
  router.use(userGuard(clerk));
  const done: express.RequestHandler = (_req, res) => { res.json({ userId: res.locals.userId, role: res.locals.accessRole }); };
  router.get('/:projectId', projectAccess('READ', resolve), done);
  router.put('/:projectId', projectAccess('WRITE', resolve), done);
  router.get('/', projectAccess('READ', resolve), done); // wiring mistake: no project parameter
  router.delete('/:projectId', projectAccess('DELETE' as never, resolve), done); // wiring mistake: unsupported action
  app.use('/test-only', router);
  app.get('/unguarded/:projectId', projectAccess('READ', resolve), done); // wiring mistake: no userGuard
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => resolve.mockReset().mockResolvedValue({ outcome: 'ALLOWED', role: 'OWNER' }));

const call = (path: string, token?: string, init: RequestInit = {}) =>
  fetch(`${base}${path}`, { ...init, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers as Record<string, string>) } });
const code = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code;

describe('authenticated user guard', () => {
  it('admits a verified session and takes identity only from it', async () => {
    const response = await call(`/test-only/${projectId}?userId=user_evil&action=WRITE`, session(), { headers: { 'x-user-id': 'user_evil' } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ userId: 'user_abc123', role: 'OWNER' });
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'READ' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  const past = Math.floor(Date.now() / 1000) - 600;
  it.each<[string, Record<string, string>]>([
    ['missing token', {}],
    ['cookie only', { cookie: `__session=${session()}` }],
    ['other scheme', { authorization: `Basic ${session()}` }],
    ['garbage', { authorization: 'Bearer garbage' }],
    ['expired', { authorization: `Bearer ${session({ iat: past, nbf: past, exp: past + 60 })}` }],
    ['not yet valid', { authorization: `Bearer ${session({ nbf: Math.floor(Date.now() / 1000) + 600 })}` }],
    ['signed by another instance', { authorization: `Bearer ${session({}, stranger.privateKey)}` }],
    ['wrong authorized party', { authorization: `Bearer ${session({ azp: 'http://evil.example' })}` }],
    ['missing authorized party from a browser', { origin, authorization: `Bearer ${session({ azp: undefined })}` }],
    ['wrong authorized party from a browser', { origin, authorization: `Bearer ${session({ azp: 'http://evil.example' })}` }],
    ['unsigned', { authorization: `Bearer ${session().replace(/\.[^.]+$/, '.AAAA')}` }],
    ['JWT template token', { authorization: `Bearer ${session({}, instance.privateKey, 'cl_B7d4PD222AAA')}` }],
    ['API key', { authorization: 'Bearer ak_1234567890' }],
    ['machine token', { authorization: 'Bearer mt_1234567890' }],
    ['OAuth token', { authorization: 'Bearer oat_1234567890' }],
    ['non-user subject', { authorization: `Bearer ${session({ sub: 'someone' })}` }],
  ])('answers 401 for %s without consulting authorization', async (_name, headers) => {
    const response = await call(`/test-only/${projectId}`, undefined, { headers });
    expect(response.status).toBe(401);
    expect(await code(response)).toBe('UNAUTHORIZED');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('admits a native session (no Origin, no azp) and a browser session from the configured origin', async () => {
    expect((await call(`/test-only/${projectId}`, session({ azp: undefined }))).status).toBe(200);
    expect((await call(`/test-only/${projectId}`, session(), { headers: { origin } })).status).toBe(200);
  });

  it('allows only the exact configured CORS origin', async () => {
    const ok = await call(`/test-only/${projectId}`, undefined, { method: 'OPTIONS', headers: { origin } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(origin);
    expect(ok.headers.get('access-control-allow-credentials')).toBeNull();
    const no = await call(`/test-only/${projectId}`, undefined, { method: 'OPTIONS', headers: { origin: 'http://localhost:4200' } });
    expect(no.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('leaves health open', async () => { expect((await call('/health')).status).toBe(200); });
});

describe('project authorization guard', () => {
  it('assigns READ and WRITE by route and resolves on every request', async () => {
    await call(`/test-only/${projectId}`, session());
    await call(`/test-only/${projectId}`, session(), { method: 'PUT', body: JSON.stringify({ action: 'READ', role: 'OWNER' }), headers: { 'content-type': 'application/json' } });
    expect(resolve.mock.calls.map(([request]) => (request as { action: string }).action)).toEqual(['READ', 'WRITE']);
  });

  it.each<[AccessOutcome['outcome'], number, string]>([['FORBIDDEN', 403, 'FORBIDDEN'], ['NOT_FOUND', 404, 'PROJECT_NOT_FOUND'], ['UNAVAILABLE', 503, 'ACCESS_UNAVAILABLE']])('maps %s to %i', async (outcome, status, expected) => {
    resolve.mockResolvedValue({ outcome } as AccessOutcome);
    const response = await call(`/test-only/${projectId}`, session());
    expect(response.status).toBe(status);
    expect(await code(response)).toBe(expected);
  });

  it.each<[string, string, unknown]>([
    ['VIEWER allowed to write', 'PUT', { outcome: 'ALLOWED', role: 'VIEWER' }],
    ['unknown role reading', 'GET', { outcome: 'ALLOWED', role: 'ADMIN' }],
    ['unknown role writing', 'PUT', { outcome: 'ALLOWED', role: 'ADMIN' }],
    ['missing role', 'GET', { outcome: 'ALLOWED' }],
    ['owner with an unsupported route action', 'DELETE', { outcome: 'ALLOWED', role: 'OWNER' }],
    ['unknown outcome', 'GET', { outcome: 'YES', role: 'OWNER' }],
    ['no result', 'GET', undefined],
  ])('answers 503 for an inconsistent resolver result: %s', async (_name, method, result) => {
    resolve.mockResolvedValue(result as AccessOutcome);
    const response = await call(`/test-only/${projectId}`, session(), { method });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'ACCESS_UNAVAILABLE', message: 'Authorization is unavailable' } });
  });

  it.each([['OWNER', 'GET'], ['OWNER', 'PUT'], ['EDITOR', 'GET'], ['EDITOR', 'PUT'], ['VIEWER', 'GET']])('still admits %s on %s', async (role, method) => {
    resolve.mockResolvedValue({ outcome: 'ALLOWED', role } as AccessOutcome);
    expect((await call(`/test-only/${projectId}`, session(), { method })).status).toBe(200);
  });

  it('hides unexpected resolver failures', async () => {
    resolve.mockRejectedValue(new Error('secret detail'));
    const response = await call(`/test-only/${projectId}`, session());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('secret');
  });

  it('rejects malformed project input and fails closed on wiring mistakes', async () => {
    const bad = await call('/test-only/not-a-uuid', session());
    expect([bad.status, await code(bad)]).toEqual([400, 'VALIDATION_ERROR']);
    expect((await call('/test-only/', session())).status).toBe(400);
    expect((await call(`/unguarded/${projectId}`, session())).status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });
});
