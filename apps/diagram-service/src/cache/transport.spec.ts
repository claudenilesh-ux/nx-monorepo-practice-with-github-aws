// Feature 13A.02 controlled transport tests: the real node-redis client over real sockets against a scripted RESP
// server on an ephemeral loopback port. No Redis, no shared target, synthetic values only.
import { AddressInfo, createServer, Server, Socket } from 'node:net';
import { createDiagramCache } from './cache';
import { createCacheTransport } from './client';
import { CacheConfig } from './config';
import { CacheResource } from './entry';

const password = 'ab'.repeat(32);
const GOOD = { 'maxmemory-policy': 'allkeys-lfu', appendonly: 'no', save: '', maxmemory: '67108864' };
const bulk = (value: string) => `$${Buffer.byteLength(value)}\r\n${value}\r\n`;

interface Fake {
  port: number;
  connections: number;
  commands: { connection: number; name: string; key: string }[];
  /** Replies withheld while `hold` is set, in arrival order. */
  held: (() => void)[];
  hold: boolean;
  auth: string | null;
  settings: Record<string, string> | string | null;
  store: Map<string, string>;
  sockets: Socket[];
  count(name: string): number;
  release(): void;
  drop(): void;
  stop(): Promise<void>;
}

async function fakeRedis(): Promise<Fake> {
  const fake = { connections: 0, commands: [], held: [], hold: false, auth: '+OK\r\n', settings: { ...GOOD }, store: new Map(), sockets: [] } as unknown as Fake;
  const server: Server = createServer((socket) => {
    const connection = ++fake.connections;
    fake.sockets.push(socket);
    let buffer = Buffer.alloc(0);
    // A real server replies in order: once one reply is withheld for good, nothing after it is answered.
    let mute = false;
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const head = /^\*(\d+)\r\n/.exec(buffer.subarray(0, 32).toString('latin1'));
        if (!head) return;
        let at = head[0].length;
        const args: string[] = [];
        for (let i = 0; i < Number(head[1]); i++) {
          const length = /^\$(\d+)\r\n/.exec(buffer.subarray(at, at + 32).toString('latin1'));
          if (!length || buffer.length < at + length[0].length + Number(length[1]) + 2) return;
          at += length[0].length;
          args.push(buffer.subarray(at, at + Number(length[1])).toString('utf8'));
          at += Number(length[1]) + 2;
        }
        buffer = buffer.subarray(at);
        const [name, key] = args;
        fake.commands.push({ connection, name: name.toUpperCase(), key });
        const send = (reply: string) => { if (!socket.destroyed && !mute) socket.write(reply); };
        if (name === 'AUTH') { if (fake.auth === null) mute = true; else send(fake.auth); continue; }
        if (name === 'CONFIG') {
          if (typeof fake.settings === 'string') send(fake.settings);
          else if (!fake.settings) mute = true;
          else { const flat = Object.entries(fake.settings).flat(); send(`*${flat.length}\r\n${flat.map(bulk).join('')}`); }
          continue;
        }
        const reply = () => {
          if (name === 'PING') return send('+PONG\r\n');
          if (name === 'GET') return send(fake.store.has(key) ? bulk(fake.store.get(key)) : '$-1\r\n');
          if (name === 'SET') { fake.store.set(key, args[2]); return send('+OK\r\n'); }
          if (name === 'DEL') return send(`:${fake.store.delete(key) ? 1 : 0}\r\n`);
          return send('-ERR unknown\r\n');
        };
        if (fake.hold) fake.held.push(reply); else reply();
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.port = (server.address() as AddressInfo).port;
  fake.count = (name) => fake.commands.filter((command) => command.name === name).length;
  fake.release = () => { fake.hold = false; fake.held.splice(0).forEach((reply) => reply()); };
  fake.drop = () => fake.sockets.splice(0).forEach((socket) => socket.destroy());
  fake.stop = () => new Promise<void>((resolve) => { fake.drop(); server.close(() => resolve()); });
  return fake;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clock = () => { const from = performance.now(); return () => Math.round(performance.now() - from); };
async function until(condition: () => boolean, ms = 8000) {
  const elapsed = clock();
  while (!condition()) { if (elapsed() > ms) throw new Error('condition not reached'); await sleep(10); }
  return elapsed();
}
const measured: string[] = [];

describe('cache transport against a controlled RESP server', () => {
  jest.setTimeout(30_000);
  let fake: Fake;
  let open: { close(): Promise<void> }[] = [];
  const logs: string[] = [];
  const config = (extra: Partial<CacheConfig> = {}): CacheConfig => ({ host: '127.0.0.1', port: fake.port, password, environment: 'test', namespace: 'synthetic', commandTimeoutMs: 100, ...extra });
  function transport(extra: Partial<CacheConfig> = {}) {
    const created = createCacheTransport(config(extra), (line) => logs.push(line));
    open.push(created);
    return created;
  }
  async function ready(extra: Partial<CacheConfig> = {}) {
    const created = transport(extra);
    created.start();
    await until(() => created.status().state === 'ready');
    return created;
  }

  beforeEach(async () => { fake = await fakeRedis(); logs.length = 0; });
  afterEach(async () => {
    await Promise.all(open.map((item) => item.close()));
    open = [];
    await fake.stop();
  });
  afterAll(() => { process.stdout.write(`\n13A.02 transport measurements\n${measured.map((line) => `  ${line}`).join('\n')}\n`); });

  it('connects once however often it is started and admits nothing before the settings are verified', async () => {
    fake.settings = null;
    const cache = transport();
    cache.start();
    cache.start();
    await until(() => fake.count('CONFIG') === 1);
    cache.start();
    await expect(cache.get('k')).resolves.toEqual({ ok: false, reason: 'unavailable', uncertain: false });
    expect(cache.status().state).toBe('connecting');
    expect(fake.connections).toBe(1);
    expect(fake.commands.map((command) => command.name)).toEqual(['AUTH', 'CONFIG']);
  });

  it('starts without blocking when nothing listens, bypasses at once and closes promptly', async () => {
    const dead = await fakeRedis();
    const port = dead.port;
    await dead.stop();
    const cache = transport({ port });
    const startup = clock();
    cache.start();
    expect(startup()).toBeLessThan(50);
    await sleep(300);
    const offline = clock();
    await expect(cache.get('k')).resolves.toEqual({ ok: false, reason: 'unavailable', uncertain: false });
    const answered = offline();
    expect(answered).toBeLessThan(20);
    expect(cache.status().state).toBe('reconnecting');
    expect(cache.status().reconnects).toBeGreaterThan(0);
    const closing = clock();
    await cache.close();
    expect(closing()).toBeLessThan(200);
    expect(cache.status().state).toBe('closed');
    measured.push(`offline: bypass in ${answered} ms; close while reconnecting ${closing()} ms`);
    // A repeated failure is logged once per 30 s.
    expect(logs.filter((line) => line.includes('connection problem')).length).toBeLessThanOrEqual(2);
  });

  it('times out a sent command, keeps its slot until the late reply and never resends it', async () => {
    const cache = await ready();
    fake.store.set('a', 'value-a');
    fake.store.set('b', 'value-b');
    fake.hold = true;
    const elapsed = clock();
    await expect(cache.get('a')).resolves.toEqual({ ok: false, reason: 'timeout', uncertain: true });
    const took = elapsed();
    expect(took).toBeGreaterThanOrEqual(95);
    expect(took).toBeLessThan(250);
    await expect(cache.set('w', 'payload', 1000)).resolves.toEqual({ ok: false, reason: 'timeout', uncertain: true });
    await expect(cache.del('b')).resolves.toEqual({ ok: false, reason: 'timeout', uncertain: true });
    expect(cache.status()).toMatchObject({ pending: 3, pendingBytes: 7 });
    expect(fake.store.has('w')).toBe(false);
    fake.release();
    await until(() => cache.status().pending === 0);
    // The write and the delete the caller gave up on did run: a timeout proves nothing.
    expect(fake.store.get('w')).toBe('payload');
    expect(fake.store.has('b')).toBe(false);
    expect([fake.count('GET'), fake.count('SET'), fake.count('DEL')]).toEqual([1, 1, 1]);
    // The late replies went to their own commands, not to this one.
    await expect(cache.get('w')).resolves.toEqual({ ok: true, value: 'payload' });
    expect(cache.status()).toMatchObject({ state: 'ready', pending: 0, pendingBytes: 0 });
    measured.push(`sent command, 100 ms deadline: caller released after ${took} ms`);
  });

  it('drops a command still waiting to be written when its deadline passes', async () => {
    const cache = await ready();
    fake.sockets[0].pause();
    const value = 'x'.repeat(1_048_576);
    const results = await Promise.all(Array.from({ length: 16 }, (_, i) => cache.set(`k${i}`, value, 1000)));
    expect(results.every((result) => result.ok === false && result.reason === 'timeout')).toBe(true);
    // The driver's removal timers can fire a few milliseconds after the callers' deadlines.
    await sleep(100);
    const retained = cache.status().pending;
    expect(retained).toBeGreaterThan(0);
    expect(retained).toBeLessThan(16);
    expect(cache.status().pendingBytes).toBe(retained * value.length);
    fake.sockets[0].resume();
    await until(() => cache.status().pending === 0);
    await sleep(100);
    expect(fake.count('SET')).toBe(retained);
    measured.push(`backpressure, 16 x 1 MiB SET: ${retained} written and retained, ${16 - retained} removed unwritten and never sent`);
  });

  it('admits 16 of a burst of 100 and keeps them counted after their callers timed out', async () => {
    const cache = await ready();
    fake.hold = true;
    const first = Array.from({ length: 100 }, (_, i) => cache.set(`k${i}`, 'v'.repeat(1000), 1000));
    expect(cache.status()).toMatchObject({ pending: 16, pendingBytes: 16_000 });
    const outcomes = (await Promise.all(first)).map((result) => result.ok === false && result.reason);
    expect(outcomes.filter((reason) => reason === 'busy').length).toBe(84);
    expect(outcomes.filter((reason) => reason === 'timeout').length).toBe(16);
    const second = await Promise.all(Array.from({ length: 100 }, () => cache.get('k')));
    expect(second.every((result) => result.ok === false && result.reason === 'busy')).toBe(true);
    expect([fake.count('SET'), fake.count('GET'), cache.status().pending]).toEqual([16, 0, 16]);
    fake.release();
    await until(() => cache.status().pending === 0);
    await expect(cache.get('k0')).resolves.toMatchObject({ ok: true });
    measured.push('burst 100: 16 sent, 84 busy; after timeouts a second burst of 100 was all busy; 16 retained, 16,000 payload bytes');
  });

  it('keeps a healthy idle connection through the 2 s inactivity timeout', async () => {
    const cache = await ready();
    await sleep(4500);
    expect(fake.connections).toBe(1);
    expect(fake.count('PING')).toBeGreaterThanOrEqual(3);
    expect(cache.status()).toMatchObject({ state: 'ready', reconnects: 0, pending: 0 });
  });

  it('destroys a stalled, saturated connection, frees every slot, replays nothing and recovers', async () => {
    const cache = await ready();
    fake.hold = true;
    const elapsed = clock();
    await Promise.all(Array.from({ length: 40 }, (_, i) => cache.set(`k${i}`, 'v', 1000)));
    expect(cache.status().pending).toBe(16);
    await until(() => cache.status().pending === 0, 4000);
    const freed = elapsed();
    expect(freed).toBeGreaterThanOrEqual(1900);
    expect(freed).toBeLessThan(3200);
    fake.hold = false;
    fake.held.length = 0;
    await until(() => cache.status().state === 'ready');
    const recovered = elapsed();
    expect(fake.connections).toBe(2);
    await expect(cache.get('k0')).resolves.toEqual({ ok: true, value: null });
    expect(fake.commands.filter((command) => command.connection === 2).map((command) => command.name)).toEqual(['AUTH', 'CONFIG', 'GET']);
    measured.push(`stall with 16 pending: slots freed after ${freed} ms, ready again after ${recovered} ms`);
  });

  it('recovers a stalled connection under steady traffic, bounded by the admission cap', async () => {
    const cache = await ready();
    fake.hold = true;
    const elapsed = clock();
    const traffic = setInterval(() => { void cache.get('k'); }, 300);
    try {
      await until(() => fake.connections === 2, 12_000);
    } finally {
      clearInterval(traffic);
    }
    const reconnected = elapsed();
    // Each write refreshes the inactivity timer; writing stops at the cap, 2 s later the socket is dropped.
    expect(fake.commands.filter((command) => command.connection === 1 && ['GET', 'PING'].includes(command.name)).length).toBeLessThanOrEqual(16);
    expect(reconnected).toBeLessThan(16 * 300 + 2000 + 1500);
    fake.hold = false;
    await until(() => cache.status().state === 'ready' && cache.status().pending === 0);
    measured.push(`stall under 1 command/300 ms: new connection after ${reconnected} ms`);
  });

  it('abandons a connection whose authentication or settings reply never comes', async () => {
    for (const stall of ['auth', 'settings'] as const) {
      fake.auth = stall === 'auth' ? null : '+OK\r\n';
      fake.settings = stall === 'settings' ? null : { ...GOOD };
      const before = fake.connections;
      const cache = transport();
      const elapsed = clock();
      cache.start();
      await until(() => fake.connections >= before + 2);
      const retried = elapsed();
      expect(cache.status().state).not.toBe('ready');
      fake.auth = '+OK\r\n';
      fake.settings = { ...GOOD };
      await until(() => cache.status().state === 'ready');
      measured.push(`${stall} reply withheld: retried after ${retried} ms, ready once answered`);
      await cache.close();
    }
  });

  it('rejects pending commands when the socket drops, reconnects, verifies again and does not replay', async () => {
    const cache = await ready();
    fake.hold = true;
    const pending = cache.set('w', 'v', 1000);
    await until(() => fake.count('SET') === 1);
    fake.hold = false;
    fake.held.length = 0;
    fake.drop();
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable', uncertain: true });
    await expect(cache.get('w')).resolves.toMatchObject({ ok: false, reason: 'unavailable' });
    await until(() => cache.status().state === 'ready');
    expect(fake.commands.filter((command) => command.connection === 2).map((command) => command.name)).toEqual(['AUTH', 'CONFIG']);
    expect(cache.status()).toMatchObject({ pending: 0, pendingBytes: 0, reconnects: 1 });
  });

  it.each([
    ['rejected password', () => { fake.auth = '-WRONGPASS invalid username-password pair secret-marker\r\n'; }, 'auth'],
    ['password sent to an instance without one', () => { fake.auth = '-ERR AUTH <password> called without any password configured secret-marker\r\n'; }, 'auth'],
    ['noeviction policy', () => { fake.settings = { ...GOOD, 'maxmemory-policy': 'noeviction' }; }, 'mismatch'],
    ['append-only persistence', () => { fake.settings = { ...GOOD, appendonly: 'yes' }; }, 'mismatch'],
    ['snapshot persistence', () => { fake.settings = { ...GOOD, save: '3600 1' }; }, 'mismatch'],
    ['no memory limit', () => { fake.settings = { ...GOOD, maxmemory: '0' }; }, 'mismatch'],
    ['refused settings command', () => { fake.settings = '-NOPERM secret-marker\r\n'; }, 'mismatch'],
  ])('stops for good on a %s', async (_name, arrange, failure) => {
    arrange();
    const cache = transport();
    cache.start();
    await until(() => cache.status().state === 'failed');
    await sleep(700);
    expect(fake.connections).toBe(1);
    expect(cache.status()).toMatchObject({ state: 'failed', failure, pending: 0, reconnects: 0 });
    await expect(cache.get('k')).resolves.toEqual({ ok: false, reason: failure === 'auth' ? 'auth' : 'unavailable', uncertain: false });
    expect(fake.count('GET') + fake.count('SET')).toBe(0);
    cache.start();
    await cache.close();
    expect(logs.join('\n')).toContain(`disabled until restart: ${failure}`);
    expect(logs.join('\n')).not.toMatch(new RegExp(`secret-marker|${password}`));
  });

  it('validates the target again after a reconnect', async () => {
    const cache = await ready();
    fake.settings = { ...GOOD, 'maxmemory-policy': 'noeviction' };
    fake.drop();
    await until(() => cache.status().state === 'failed');
    await sleep(500);
    expect(fake.connections).toBe(2);
    await expect(cache.set('k', 'v', 1000)).resolves.toMatchObject({ ok: false });
    expect(fake.count('SET')).toBe(0);
  });

  it('closes gracefully, once, and stops admitting immediately', async () => {
    const cache = await ready();
    fake.hold = true;
    const inFlight = cache.get('k');
    await until(() => fake.count('GET') === 1);
    cache.stop();
    await expect(cache.get('other')).resolves.toEqual({ ok: false, reason: 'unavailable', uncertain: false });
    const closing = cache.close();
    expect(cache.close()).toBe(closing);
    setTimeout(() => fake.release(), 30);
    const elapsed = clock();
    await closing;
    expect(elapsed()).toBeLessThan(1000);
    await expect(inFlight).resolves.toEqual({ ok: true, value: null });
    expect(cache.status()).toMatchObject({ state: 'closed', pending: 0 });
    cache.start();
    await sleep(100);
    expect(fake.connections).toBe(1);
    measured.push(`close with a reply 30 ms away: ${elapsed()} ms (graceful)`);
  });

  it('force-destroys a connection that cannot drain within 1.5 s', async () => {
    const cache = await ready({ commandTimeoutMs: 500 });
    fake.hold = true;
    const inFlight = cache.set('k', 'v', 1000);
    await until(() => fake.count('SET') === 1);
    const elapsed = clock();
    // Steady writes would keep the inactivity timer from firing first.
    await cache.close();
    const took = elapsed();
    expect(took).toBeLessThan(2000);
    await expect(inFlight).resolves.toMatchObject({ ok: false });
    expect(cache.status()).toMatchObject({ state: 'closed', pending: 0, pendingBytes: 0 });
    measured.push(`close with a withheld reply: ${took} ms`);
  });

  it('closes during a connection attempt and before any start', async () => {
    fake.auth = null;
    const connecting = transport();
    connecting.start();
    await until(() => fake.count('AUTH') === 1);
    const elapsed = clock();
    await connecting.close();
    expect(elapsed()).toBeLessThan(2000);
    expect(connecting.status().state).toBe('closed');
    const unstarted = transport();
    await unstarted.close();
    unstarted.start();
    await sleep(100);
    expect(fake.connections).toBe(1);
  });

  it('reports typed outcomes and counters through the cache interface without logging keys or payloads', async () => {
    const resource: CacheResource = { kind: 'diagram', projectId: '11111111-1111-4111-8111-111111111111', revision: 3 };
    const text = (value: unknown) => { if (typeof value !== 'string') throw new Error('payload-marker'); return value; };
    const lines: string[] = [];
    const cache = createDiagramCache(config(), (line) => lines.push(line));
    open.push(cache);
    cache.start();
    await until(() => cache.status().state === 'ready');
    const key = `archloom:cache:v1:test:synthetic:diagram:${resource.projectId}:3`;
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'miss' });
    await expect(cache.set(resource, 'payload-marker', text)).resolves.toEqual({ outcome: 'stored' });
    expect([...fake.store.keys()]).toEqual([key]);
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'hit', value: 'payload-marker' });
    fake.store.set(key, '{"payload":"payload-marker"');
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'bypass', reason: 'invalid' });
    fake.store.set(key, 'x'.repeat(1_048_577));
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'bypass', reason: 'oversized' });
    await expect(cache.set(resource, 'x'.repeat(1_048_576), text)).resolves.toEqual({ outcome: 'skipped', reason: 'oversized' });
    await expect(cache.set(resource, 5 as unknown as string, text)).resolves.toEqual({ outcome: 'skipped', reason: 'invalid' });
    await expect(cache.set(resource, 'x', text, 0)).resolves.toEqual({ outcome: 'skipped', reason: 'invalid' });
    await expect(cache.get({ ...resource, revision: 0 }, text)).resolves.toEqual({ outcome: 'bypass', reason: 'invalid' });
    await expect(cache.del({ ...resource, projectId: '*' })).resolves.toEqual({ outcome: 'not-executed', reason: 'invalid' });
    await expect(cache.del(resource)).resolves.toEqual({ outcome: 'deleted', removed: true });
    await expect(cache.del(resource)).resolves.toEqual({ outcome: 'deleted', removed: false });
    fake.hold = true;
    await expect(cache.set(resource, 'x', text)).resolves.toEqual({ outcome: 'bypass', reason: 'timeout' });
    await expect(cache.del(resource)).resolves.toEqual({ outcome: 'uncertain', reason: 'timeout' });
    fake.release();
    fake.drop();
    await until(() => cache.status().state === 'ready' && fake.connections === 2);
    expect(cache.metrics()).toEqual({ hits: 1, misses: 1, bypasses: 3, timeouts: 2, busy: 0, invalid: 5, oversized: 2, writeFailures: 1, reconnects: 1 });
    expect(Object.keys(cache)).toEqual(['start', 'stop', 'close', 'status', 'metrics', 'get', 'set', 'del']);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toMatch(new RegExp(`payload-marker|archloom:cache|${resource.projectId}|${password}|127\\.0\\.0\\.1`));
  });
});
