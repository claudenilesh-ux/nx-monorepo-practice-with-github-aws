import { generateKeyPairSync, createPrivateKey } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { RESOLVE_PATH, verifyExistenceToken } from '../../../libs/diagram-access/src';
import type { PrismaClient } from './generated/client';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { withDeadline } from '../../../libs/service-auth/src';
import { projectExistence, reconcileMissingProject } from './reconciliation';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const projectId = '345f7565-345f-41aa-8d02-452243fd1c00';
let reply: (req: IncomingMessage, res: ServerResponse) => void;
let seen: { path?: string; bound?: unknown };
// 13.07b: requests received, and responses not yet seen closed by the server.
let requests = 0;
let live = new Set<ServerResponse>();
const server = createServer((req, res) => {
  requests++; live.add(res); res.on('close', () => live.delete(res));
  seen = { path: req.url, bound: verifyExistenceToken(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '', { k: publicKey }) };
  req.resume(); req.on('end', () => reply(req, res));
});
let url: string;
beforeAll(async () => { await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready)); url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${RESOLVE_PATH}`; });
afterAll(() => { server.closeAllConnections(); server.close(); });
const json = (status: number, body: unknown) => (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const ask = (timeoutMs = 500) => projectExistence(projectId, { url, key: createPrivateKey(privateKey), keyId: 'k', timeoutMs });

it('asks the existence path with a token bound to the project', async () => {
  reply = json(200, { projectId, exists: true });
  expect(await ask()).toBe('EXISTS');
  expect(seen).toEqual({ path: '/internal/v1/diagram-access/exists', bound: { projectId } });
  reply = json(200, { projectId, exists: false });
  expect(await ask()).toBe('MISSING');
});
it.each<[string, (req: IncomingMessage, res: ServerResponse) => void]>([
  ['another project', json(200, { projectId: '345f7565-345f-41aa-8d02-452243fd1c01', exists: false })],
  ['an extra field', json(200, { projectId, exists: false, note: 1 })],
  ['a non-boolean', json(200, { projectId, exists: 'false' })],
  ['a 404', json(404, { error: { code: 'PROJECT_NOT_FOUND', message: 'x' } })],
  ['a 503', json(503, {})],
  ['no JSON', (_req, res) => { res.writeHead(200); res.end('nope'); }],
  ['no answer in time', () => undefined],
])('is UNCERTAIN for %s', async (_name, handler) => {
  reply = handler;
  expect(await ask(200)).toBe('UNCERTAIN');
});
it('is UNCERTAIN when the service cannot be reached or the endpoint is not loopback', async () => {
  expect(await projectExistence(projectId, { url: 'http://127.0.0.1:1/internal/v1/diagram-access/resolve', key: createPrivateKey(privateKey), keyId: 'k' })).toBe('UNCERTAIN');
  expect(await projectExistence(projectId, { url: 'http://example.com/internal/v1/diagram-access/resolve', key: createPrivateKey(privateKey), keyId: 'k' })).toBe('UNCERTAIN');
});

// 13.07b: the unchanged client stayed pending on a body that never ends once the garbage collector ran, and never closed
// the request (07b report). One deadline from entry; nothing that arrives or validates after it counts.
describe('existence deadline on the real transport, with forced garbage collection', () => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc') as () => void;
  let collector: NodeJS.Timeout;
  beforeEach(() => { requests = 0; live = new Set(); collector = setInterval(gc, 250); });
  afterEach(() => clearInterval(collector));
  const until = async (done: () => boolean, ms: number) => { for (const end = Date.now() + ms; !done() && Date.now() < end;) await new Promise((r) => setTimeout(r, 25)); };
  const full = () => projectExistence(projectId, { url, key: createPrivateKey(privateKey), keyId: 'k' });
  const stalled = (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(200); res.write('{'); };

  it.each<[string, (req: IncomingMessage, res: ServerResponse) => void]>([
    ['an incomplete body', stalled],
    ['a body dripping below the size limit', (_req, res) => {
      res.writeHead(200); res.write('{');
      const timer = setInterval(() => res.write(' '), 100);
      res.on('close', () => clearInterval(timer));
    }],
    ['no response headers', () => undefined],
  ])('is UNCERTAIN at the 2 s default deadline and closes the request for %s', async (_name, handler) => {
    reply = handler;
    const started = Date.now();
    expect(await full()).toBe('UNCERTAIN');
    expect(Date.now() - started).toBeGreaterThanOrEqual(1900);
    expect(Date.now() - started).toBeLessThan(4500); // upper bound tolerates a loaded runner; pending forever is the defect
    await until(() => live.size === 0, 2000);
    expect([requests, live.size]).toEqual([1, 0]);
  }, 10000);

  it.each<[string, (req: IncomingMessage, res: ServerResponse) => void]>([
    ['a non-200 status whose body never ends', (_req, res) => { res.writeHead(404); res.write('{'); }],
    ['a body that grows past the limit without ending', (_req, res) => { res.writeHead(200); res.write(' '.repeat(600)); res.write(' '.repeat(600)); }],
    ['a connection reset in the middle of the body', (_req, res) => { res.writeHead(200); res.write('{'); setTimeout(() => res.destroy(), 50); }],
  ])('is UNCERTAIN well before the deadline and leaves no open request for %s', async (_name, handler) => {
    reply = handler;
    const started = Date.now();
    expect(await full()).toBe('UNCERTAIN');
    expect(Date.now() - started).toBeLessThan(1000);
    await until(() => live.size === 0, 2000);
    expect([requests, live.size]).toEqual([1, 0]);
  });

  it.each([false, true])('never accepts a complete exists:%s that arrives after the deadline', async (exists) => {
    reply = (_req, res) => { setTimeout(() => json(200, { projectId, exists })(_req, res), 600); };
    expect(await ask(300)).toBe('UNCERTAIN');
    // Jest fails this test on any unhandled rejection raised while the late reply arrives.
    await new Promise((r) => setTimeout(r, 800));
    expect(requests).toBe(1);
  });

  it('releases twenty concurrent stalled calls, closes every request, then still answers EXISTS and MISSING', async () => {
    reply = stalled;
    const started = Date.now();
    expect(await Promise.all(Array.from({ length: 20 }, full))).toEqual(Array.from({ length: 20 }, () => 'UNCERTAIN'));
    expect(Date.now() - started).toBeLessThan(5000); // loaded runners: see the bound above
    await until(() => live.size === 0, 5000);
    expect([requests, live.size]).toEqual([20, 0]);
    // Checks the connection pool, not timing (asserted above): a loaded machine can exceed 2 s.
    reply = json(200, { projectId, exists: true });
    expect(await ask(10000)).toBe('EXISTS');
    reply = json(200, { projectId, exists: false });
    expect(await ask(10000)).toBe('MISSING');
  }, 20000);

  it('answers healthy calls running alongside stalled ones, and closes the stalled ones', async () => {
    let n = 0;
    reply = (req, res) => (n++ % 2 ? stalled(req, res) : json(200, { projectId, exists: true })(req, res));
    // A longer deadline than the default, so a loaded machine still answers the healthy half in time.
    const outcomes = await Promise.all(Array.from({ length: 10 }, () => ask(4000)));
    expect(outcomes.filter((o) => o === 'EXISTS')).toHaveLength(5);
    expect(outcomes.filter((o) => o === 'UNCERTAIN')).toHaveLength(5);
    await until(() => live.size === 0, 2000);
    expect([requests, live.size]).toEqual([10, 0]);
  }, 15000);
});

describe('existence deadline accounting', () => {
  beforeEach(() => { requests = 0; });
  // The key getter stands in for slow synchronous work (validation, signing) before the request is sent.
  const slowSigning = (ms: number, timeoutMs: number) => ({
    url, keyId: 'k', timeoutMs,
    get key() { const until = performance.now() + ms; while (performance.now() < until); return createPrivateKey(privateKey); },
  });

  it('counts signing time against the one deadline', async () => {
    reply = () => undefined;
    const started = performance.now();
    expect(await projectExistence(projectId, slowSigning(400, 600))).toBe('UNCERTAIN');
    expect(performance.now() - started).toBeGreaterThanOrEqual(580);
    expect(performance.now() - started).toBeLessThan(900); // 400 + 600 if the clock only started at fetch
    expect(requests).toBe(1);
  });

  it('sends nothing when the deadline passed before the request', async () => {
    reply = json(200, { projectId, exists: false });
    const sent = jest.spyOn(globalThis, 'fetch');
    try {
      expect(await projectExistence(projectId, slowSigning(150, 100))).toBe('UNCERTAIN');
      expect(sent).not.toHaveBeenCalled(); // not only aborted before connecting: never started
      expect(requests).toBe(0);
    } finally { sent.mockRestore(); }
  });

  // R2: an answer validated after the deadline never counts, even when the event loop was blocked so the timer could not
  // fire first. Parsing the (complete, valid, negative) answer is made to overrun the deadline.
  it('never accepts an answer whose parsing finished after the deadline', async () => {
    reply = json(200, { projectId, exists: false });
    const parse = JSON.parse;
    let slowed = false;
    const spy = jest.spyOn(JSON, 'parse').mockImplementation((text: string, ...rest: never[]) => {
      if (!slowed && text.includes('"exists"')) { slowed = true; const until = performance.now() + 400; while (performance.now() < until); }
      return parse(text, ...rest);
    });
    try {
      expect(await ask(300)).toBe('UNCERTAIN');
      expect(slowed).toBe(true);
    } finally { spy.mockRestore(); }
  });

  it('turns a synchronous throw from the deadline work into the fallback', async () => {
    await expect(withDeadline(200, 'FALLBACK', (): Promise<string> => { throw new Error('sync'); })).resolves.toBe('FALLBACK');
  });

  it('asks once per call: no cache, no retry', async () => {
    reply = json(503, {});
    expect(await ask()).toBe('UNCERTAIN');
    reply = json(200, { projectId, exists: false });
    expect([await ask(), await ask()]).toEqual(['MISSING', 'MISSING']);
    expect(requests).toBe(3);
  });

  it.each<[string, (req: IncomingMessage, res: ServerResponse) => void, string]>([
    ['an existence answer', json(200, { projectId, exists: true }), 'EXISTS'],
    ['an unexpected status', json(503, {}), 'UNCERTAIN'],
    ['a malformed body', (_req, res) => { res.writeHead(200); res.end('{'); }, 'UNCERTAIN'],
    ['an expired deadline', () => undefined, 'UNCERTAIN'],
  ])('clears its deadline timer after %s', async (_name, handler, outcome) => {
    reply = handler;
    const set = jest.spyOn(global, 'setTimeout');
    const clear = jest.spyOn(global, 'clearTimeout');
    try {
      expect(await ask(777)).toBe(outcome);
      const ours = set.mock.calls.findIndex(([, ms]) => ms === 777);
      expect(ours).toBeGreaterThanOrEqual(0);
      expect(clear).toHaveBeenCalledWith(set.mock.results[ours].value);
    } finally { set.mockRestore(); clear.mockRestore(); }
  });
});

// R8: an existence answer that is not an exact, in-time MISSING refuses cleanup before any database access.
describe('cleanup refuses without a valid MISSING proof', () => {
  // Any property access on the client fails the test: refusal must not reach the database.
  const untouchable = new Proxy({}, { get: (_t, key) => { throw new Error(`database touched: ${String(key)}`); } }) as unknown as PrismaClient;
  const expected = { database: 'archloom_diagrams_test', role: 'archloom_diagrams_cleanup_test' };
  const check = (timeoutMs: number) => (id: string) => projectExistence(id, { url, key: createPrivateKey(privateKey), keyId: 'k', timeoutMs });

  it.each<[string, (req: IncomingMessage, res: ServerResponse) => void, number, string]>([
    ['a timed-out request', () => undefined, 200, 'UNCERTAIN'],
    ['an incomplete body', (_req, res) => { res.writeHead(200); res.write('{"projectId":'); }, 300, 'UNCERTAIN'],
    ['a malformed body', (_req, res) => { res.writeHead(200); res.end('{"exists":false'); }, 500, 'UNCERTAIN'],
    ['another project identity', json(200, { projectId: '345f7565-345f-41aa-8d02-452243fd1c01', exists: false }), 500, 'UNCERTAIN'],
    ['a late valid negative answer', (req, res) => { setTimeout(() => json(200, { projectId, exists: false })(req, res), 500); }, 250, 'UNCERTAIN'],
    ['a valid EXISTS', json(200, { projectId, exists: true }), 500, 'EXISTS'],
  ])('refuses for %s', async (_name, handler, timeoutMs, existence) => {
    reply = handler;
    expect(await reconcileMissingProject(untouchable, expected, projectId, check(timeoutMs))).toEqual({ outcome: 'REFUSED', existence });
  });
});
