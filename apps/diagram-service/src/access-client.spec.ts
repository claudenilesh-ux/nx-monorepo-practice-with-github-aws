import { generateKeyPairSync } from 'node:crypto';
import { IncomingMessage, ServerResponse, createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { RESOLVE_PATH, verifyDiagramToken } from '../../../libs/diagram-access/src';
import { readJson, resolveDiagramAccess } from './access-client';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const request = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' as const };
const allowed = { ...request, role: 'EDITOR', allowed: true };
const notFound = { error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } };

let handler: (req: IncomingMessage, res: ServerResponse) => void;
let calls = 0;
let closed = 0;
let server: Server;
let url: string;
const reply = (status: number, body: unknown) => (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const resolve = (override: Partial<{ url: string; timeoutMs: number }> = {}) => resolveDiagramAccess(request, { url, key: privateKey, keyId: 'active', ...override });

beforeAll(async () => {
  server = createServer((req, res) => { calls++; res.on('close', () => closed++); handler(req, res); });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${RESOLVE_PATH}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => { calls = 0; closed = 0; });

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

  it.each<[string, unknown]>([
    ['empty object', {}],
    ['null error', { error: null }],
    ['string error', { error: 'PROJECT_NOT_FOUND' }],
    ['array error', { error: ['PROJECT_NOT_FOUND', 'Project not found'] }],
    ['missing message', { error: { code: 'PROJECT_NOT_FOUND' } }],
    ['missing code', { error: { message: 'Project not found' } }],
    ['non-string message', { error: { code: 'PROJECT_NOT_FOUND', message: 1 } }],
    ['empty message', { error: { code: 'PROJECT_NOT_FOUND', message: '' } }],
    ['other code', { error: { code: 'ROUTE_NOT_FOUND', message: 'Project not found' } }],
    ['extra error field', { error: { ...notFound.error, projectName: 'x' } }],
    ['extra top-level field', { ...notFound, allowed: true }],
    ['array body', [notFound]],
    ['non-JSON', 'Not Found'],
    ['truncated JSON', '{"error":{"code":"PROJECT_NOT_FOUND"'],
    ['empty body', ''],
  ])('treats a 404 with %s as unavailable, not as a missing project', async (_name, body) => {
    handler = reply(404, body);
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

  // The key getter stands in for slow synchronous work (validation, signing) before the request is sent.
  const slowSigning = (ms: number, timeoutMs: number) => ({
    url, keyId: 'active', timeoutMs,
    get key() { const until = performance.now() + ms; while (performance.now() < until); return privateKey; },
  });

  it('counts signing time against the one deadline', async () => {
    handler = () => undefined;
    const started = performance.now();
    expect(await resolveDiagramAccess(request, slowSigning(400, 600))).toEqual({ outcome: 'UNAVAILABLE' });
    expect(performance.now() - started).toBeGreaterThanOrEqual(580);
    expect(performance.now() - started).toBeLessThan(900); // 400 + 600 if the clock only started at fetch
    expect(calls).toBe(1);
  });

  it('sends nothing when the deadline passed before the request', async () => {
    handler = reply(200, allowed);
    expect(await resolveDiagramAccess(request, slowSigning(150, 100))).toEqual({ outcome: 'UNAVAILABLE' });
    expect(calls).toBe(0);
  });

  it('fails closed on outage, unsafe endpoint and unusable credentials without sending anything', async () => {
    handler = reply(200, allowed);
    expect(await resolve({ url: `http://127.0.0.1:1${RESOLVE_PATH}` })).toEqual({ outcome: 'UNAVAILABLE' });
    expect(await resolve({ url: url.replace('/diagram-access/', '/other/') })).toEqual({ outcome: 'UNAVAILABLE' });
    expect(await resolveDiagramAccess(request, { url, key: publicKey, keyId: 'active' })).toEqual({ outcome: 'UNAVAILABLE' });
    expect(calls).toBe(0);
  });

  it.each<[string, (req: IncomingMessage, res: ServerResponse) => void, string]>([
    ['an allowed answer', reply(200, allowed), 'ALLOWED'],
    ['an unexpected status', reply(500, 'x'), 'UNAVAILABLE'],
    ['a malformed body', reply(200, '{'), 'UNAVAILABLE'],
    ['an expired deadline', () => undefined, 'UNAVAILABLE'],
  ])('clears its deadline timer after %s', async (_name, respond, outcome) => {
    handler = respond;
    const set = jest.spyOn(global, 'setTimeout');
    const clear = jest.spyOn(global, 'clearTimeout');
    try {
      expect((await resolve({ timeoutMs: 777 })).outcome).toBe(outcome);
      const ours = set.mock.calls.findIndex(([, ms]) => ms === 777);
      expect(ours).toBeGreaterThanOrEqual(0);
      expect(clear).toHaveBeenCalledWith(set.mock.results[ours].value);
    } finally { set.mockRestore(); clear.mockRestore(); }
  });

  // 13.07a: the unchanged client stayed pending on a body that never ends once the garbage collector ran, and never closed the request.
  describe('stalled bodies on the real transport, with forced garbage collection', () => {
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    let collector: NodeJS.Timeout;
    // Responses this test's own handler has seen and not yet seen closed (the shared counters also catch earlier tests' late closes).
    let live = new Set<ServerResponse>();
    let seen = 0;
    const track = (stall: (req: IncomingMessage, res: ServerResponse) => void) => (req: IncomingMessage, res: ServerResponse) => {
      seen++; live.add(res); res.on('close', () => live.delete(res)); stall(req, res);
    };
    beforeEach(() => { live = new Set(); seen = 0; collector = setInterval(gc, 250); });
    afterEach(() => clearInterval(collector));
    const until = async (done: () => boolean, ms: number) => { for (const end = Date.now() + ms; !done() && Date.now() < end;) await new Promise((r) => setTimeout(r, 25)); };

    it.each([
      ['an incomplete body', (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(200); res.write('{'); }],
      ['a body dripping below the size limit', (_req: IncomingMessage, res: ServerResponse) => {
        res.writeHead(200); res.write('{');
        const timer = setInterval(() => res.write(' '), 100);
        res.on('close', () => clearInterval(timer));
      }],
    ])('returns UNAVAILABLE at the deadline and closes the request for %s', async (_name, stall) => {
      handler = track(stall);
      const started = Date.now();
      expect(await resolve()).toEqual({ outcome: 'UNAVAILABLE' });
      expect(Date.now() - started).toBeGreaterThanOrEqual(1900);
      expect(Date.now() - started).toBeLessThan(3000);
      await until(() => live.size === 0, 2000);
      expect([seen, live.size]).toEqual([1, 0]);
    }, 10000);

    it('releases twenty concurrent stalled calls together, closes every request, and still serves a healthy call', async () => {
      handler = track((_req, res) => { res.writeHead(200); res.write('{'); });
      const started = Date.now();
      const outcomes = await Promise.all(Array.from({ length: 20 }, () => resolve()));
      expect(outcomes).toEqual(Array.from({ length: 20 }, () => ({ outcome: 'UNAVAILABLE' })));
      expect(Date.now() - started).toBeLessThan(3500);
      await until(() => live.size === 0, 5000);
      expect(live.size).toBe(0);
      handler = reply(200, allowed);
      // Checks that the connection pool still works, not timing (that is asserted above): a loaded machine can exceed 2 s.
      expect(await resolve({ timeoutMs: 10000 })).toEqual({ outcome: 'ALLOWED', role: 'EDITOR' });
    }, 20000);

    it('never turns a complete reply that arrives after the deadline into an answer', async () => {
      handler = track((_req, res) => { setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(allowed)); }, 600); });
      expect(await resolve({ timeoutMs: 300 })).toEqual({ outcome: 'UNAVAILABLE' });
      // Jest fails this test on any unhandled rejection raised while the late reply arrives.
      await new Promise((r) => setTimeout(r, 800));
      expect(seen).toBe(1);
    });

    it.each<[string, number, (req: IncomingMessage, res: ServerResponse) => void]>([
      ['no response headers (cancelled before headers)', 1900, () => undefined],
      ['an unexpected status whose body never ends', 0, (_req, res) => { res.writeHead(503); res.write('x'); }],
      ['a connection reset in the middle of the body', 0, (_req, res) => { res.writeHead(200); res.write('{'); setTimeout(() => res.destroy(), 50); }],
    ])('fails closed and leaves no open request for %s', async (_name, atLeastMs, stall) => {
      handler = track(stall);
      const started = Date.now();
      expect(await resolve()).toEqual({ outcome: 'UNAVAILABLE' });
      expect(Date.now() - started).toBeGreaterThanOrEqual(atLeastMs);
      expect(Date.now() - started).toBeLessThan(atLeastMs + 1100);
      await until(() => live.size === 0, 2000);
      expect([seen, live.size]).toEqual([1, 0]);
    }, 10000);

    it('stops reading a body that grows past the limit without ending', async () => {
      handler = track((_req, res) => { res.writeHead(200); res.write(' '.repeat(600)); res.write(' '.repeat(600)); });
      const started = Date.now();
      expect(await resolve()).toEqual({ outcome: 'UNAVAILABLE' });
      expect(Date.now() - started).toBeLessThan(1000);
      await until(() => live.size === 0, 2000);
      expect([seen, live.size]).toEqual([1, 0]);
    });
  });
});

describe('readJson', () => {
  it('stops reading when its signal aborts, even if the stream never yields', async () => {
    const stalled = new Response(new ReadableStream({ pull: () => new Promise<void>(() => undefined) }));
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    await expect(readJson(stalled, controller.signal)).rejects.toThrow();
  });

  // Cancelling the reader ends the pending read as if the body were complete, so the abort itself must reject.
  it('rejects an aborted body even when the bytes received so far parse', async () => {
    const unterminated = new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"exists":false}')), pull: () => new Promise<void>(() => undefined) }));
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 20);
    await expect(readJson(unterminated, controller.signal)).rejects.toThrow('Response aborted');
  });

  // A source whose cancellation never settles, or rejects, must neither hold the caller nor raise an unhandled rejection.
  it.each<[string, () => Promise<void>]>([
    ['never settles', () => new Promise<void>(() => undefined)],
    ['rejects', () => Promise.reject(new Error('cancel failed'))],
  ])('does not wait on a cancellation that %s', async (_name, cancel) => {
    const cancelled = jest.fn(cancel);
    const oversized = new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(1025)), cancel: cancelled }));
    await expect(readJson(oversized)).rejects.toThrow('Response too large');
    const stalled = new Response(new ReadableStream({ pull: () => new Promise<void>(() => undefined), cancel: cancelled }));
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 20);
    await expect(readJson(stalled, controller.signal)).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 50));
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it.each<[string, () => Response, boolean]>([
    ['a complete body', () => new Response('{"v":1}'), false],
    ['an oversized body', () => new Response(' '.repeat(1025)), false],
    ['a cancellation that never settles', () => new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(1025)), cancel: () => new Promise<void>(() => undefined) })), false],
    ['a stalled body that is aborted', () => new Response(new ReadableStream({ pull: () => new Promise<void>(() => undefined) })), true],
    ['a malformed body', () => new Response('{'), false],
    ['a cancellation that rejects', () => new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(1025)), cancel: () => Promise.reject(new Error('cancel failed')) })), false],
    ['a stream that fails mid-body', () => new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(1)), pull: (c) => c.error(new Error('reset')) })), false],
  ])('releases the reader lock after %s', async (_name, make, abort) => {
    const response = make();
    const controller = new AbortController();
    if (abort) setTimeout(() => controller.abort(), 20);
    await readJson(response, controller.signal).catch(() => undefined);
    expect(response.body?.locked).toBe(false);
  });

  it('counts UTF-8 bytes, not characters', async () => {
    await expect(readJson(new Response(JSON.stringify({ v: 'é'.repeat(600) })))).rejects.toThrow('Response too large');
    expect(await readJson(new Response('{"v":1}'))).toEqual({ v: 1 });
  });
});
