import { generateKeyPairSync } from 'node:crypto';
import { IncomingMessage, ServerResponse, createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { RESOLVE_PATH, verifyDiagramToken } from '../../../libs/diagram-access/src';
import { resolveDiagramAccess } from './access-client';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const request = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' as const };
const allowed = { ...request, role: 'EDITOR', allowed: true };
const notFound = { error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } };

let handler: (req: IncomingMessage, res: ServerResponse) => void;
let calls = 0;
let server: Server;
let url: string;
const reply = (status: number, body: unknown) => (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const resolve = (override: Partial<{ url: string; timeoutMs: number }> = {}) => resolveDiagramAccess(request, { url, key: privateKey, keyId: 'active', ...override });

beforeAll(async () => {
  server = createServer((req, res) => { calls++; handler(req, res); });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${RESOLVE_PATH}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => { calls = 0; });

describe('authorization client against a fake Project Service', () => {
  it('sends exactly the bound request with a verifiable token', async () => {
    let seen = { token: '', body: '' };
    handler = (req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => { seen = { token: String(req.headers.authorization).slice(7), body }; reply(200, allowed)(req, res); });
    };
    expect(await resolve()).toEqual({ outcome: 'ALLOWED', role: 'EDITOR' });
    expect(JSON.parse(seen.body)).toEqual(request);
    expect(verifyDiagramToken(seen.token, { active: publicKey })).toEqual(request);
  });

  it('maps an exact denial and an exact not-found', async () => {
    handler = reply(403, { ...request, allowed: false });
    expect(await resolve()).toEqual({ outcome: 'FORBIDDEN' });
    handler = reply(404, notFound);
    expect(await resolve()).toEqual({ outcome: 'NOT_FOUND' });
  });

  it('never caches: every call reaches the Project Service', async () => {
    handler = reply(200, allowed);
    await resolve();
    handler = reply(404, notFound);
    expect(await resolve()).toEqual({ outcome: 'NOT_FOUND' });
    expect(calls).toBe(2);
  });

  it.each([
    ['rejected service credential 401', 401, 'Unauthorized'],
    ['non-loopback 403', 403, 'Forbidden'],
    ['unmatched route 404', 404, '<!DOCTYPE html>'],
    ['other 404 body', 404, { error: { code: 'NOPE' } }],
    ['bad request', 400, 'Bad Request'],
    ['server error', 500, allowed],
    ['unavailable', 503, 'Service Unavailable'],
    ['other 2xx', 201, allowed],
    ['non-JSON', 200, 'ok'],
    ['array', 200, [allowed]],
    ['extra field', 200, { ...allowed, projectName: 'x' }],
    ['missing field', 200, { ...request, allowed: true }],
    ['allowed not true', 200, { ...allowed, allowed: 'true' }],
    ['other user', 200, { ...allowed, userId: 'user_other' }],
    ['other project', 200, { ...allowed, projectId: '00000000-0000-4000-8000-000000000000' }],
    ['other action', 200, { ...allowed, action: 'READ' }],
    ['viewer allowed to write', 200, { ...allowed, role: 'VIEWER' }],
    ['unknown role', 200, { ...allowed, role: 'ADMIN' }],
    ['unbound denial', 403, { ...request, userId: 'user_other', allowed: false }],
    ['oversized', 200, JSON.stringify(allowed) + ' '.repeat(2000)],
  ])('fails closed on %s, once', async (_name, status, body) => {
    handler = reply(status, body);
    expect(await resolve()).toEqual({ outcome: 'UNAVAILABLE' });
    expect(calls).toBe(1);
  });

  it('refuses redirects, without following them', async () => {
    handler = (_req, res) => { res.writeHead(307, { location: url }); res.end(); };
    expect(await resolve()).toEqual({ outcome: 'UNAVAILABLE' });
    expect(calls).toBe(1);
  });

  it.each([
    ['no response headers', () => undefined],
    ['a body that never ends', (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(200); res.write('{'); }],
  ])('applies the 2 s default deadline to %s', async (_name, stall) => {
    handler = stall;
    const started = Date.now();
    expect(await resolve()).toEqual({ outcome: 'UNAVAILABLE' });
    expect(Date.now() - started).toBeGreaterThanOrEqual(1900);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(calls).toBe(1);
  });

  it('fails closed on outage, unsafe endpoint and unusable credentials without sending anything', async () => {
    handler = reply(200, allowed);
    expect(await resolve({ url: `http://127.0.0.1:1${RESOLVE_PATH}` })).toEqual({ outcome: 'UNAVAILABLE' });
    expect(await resolve({ url: url.replace('/diagram-access/', '/other/') })).toEqual({ outcome: 'UNAVAILABLE' });
    expect(await resolveDiagramAccess(request, { url, key: publicKey, keyId: 'active' })).toEqual({ outcome: 'UNAVAILABLE' });
    expect(calls).toBe(0);
  });
});
