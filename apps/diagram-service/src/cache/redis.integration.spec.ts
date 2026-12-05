// Feature 13A.02 integration: real Redis 8.2.11, a disposable instance owned by run-redis-tests.sh on 127.0.0.1:16380.
// Guarded: runs only with RUN_CACHE_REDIS_TESTS=1. It never touches the cache on 6380 or the rate limiter on 6379.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { createDiagramCache, DiagramCache, readThrough } from './cache';
import { loadCacheConfig } from './config';
import { CacheResource, cacheKey, MAX_ENTRY_BYTES } from './entry';

const enabled = process.env.RUN_CACHE_REDIS_TESTS === '1';
const CONTAINER = 'archloom-13a02-cache-test';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clock = () => { const from = performance.now(); return () => Math.round(performance.now() - from); };
async function until(condition: () => boolean, ms = 10_000) {
  const elapsed = clock();
  while (!condition()) { if (elapsed() > ms) throw new Error('condition not reached'); await sleep(20); }
  return elapsed();
}
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const runId = (info: string) => /run_id:(\w+)/.exec(info)?.[1];
const text = (value: unknown) => { if (typeof value !== 'string') throw new Error('not text'); return value; };

(enabled ? describe : describe.skip)('diagram cache against the disposable Redis fixture', () => {
  jest.setTimeout(60_000);
  const namespace = `synthetic-${randomBytes(6).toString('hex')}`;
  const env = {
    DIAGRAM_CACHE_MODE: 'isolated-test',
    DIAGRAM_CACHE_REDIS_URL: 'redis://127.0.0.1:16380',
    DIAGRAM_CACHE_REDIS_PASSWORD: process.env.CACHE_TEST_REDIS_PASSWORD,
    DIAGRAM_CACHE_NAMESPACE: namespace,
  };
  const projectId = randomUUID();
  const diagram = (revision: number): CacheResource => ({ kind: 'diagram', projectId, revision });
  const version: CacheResource = { kind: 'version', projectId, versionId: randomUUID() };
  const keyOf = (resource: CacheResource) => cacheKey('test', namespace, resource);
  let admin: Awaited<ReturnType<typeof adminClient>>;
  const caches: DiagramCache[] = [];
  const logs: string[] = [];
  const measured: string[] = [];

  async function connected(overrides: Partial<typeof env> = {}, expected = 'ready') {
    const cache = createDiagramCache(loadCacheConfig({ ...env, ...overrides }, { test: true }), (line) => logs.push(line));
    caches.push(cache);
    cache.start();
    await until(() => cache.status().state === expected);
    return cache;
  }
  async function adminClient() {
    const client = createClient({ url: env.DIAGRAM_CACHE_REDIS_URL, password: env.DIAGRAM_CACHE_REDIS_PASSWORD, socket: { reconnectStrategy: 100 } });
    client.on('error', () => undefined);
    await client.connect();
    return client;
  }
  const settle = async () => { await until(() => admin.isReady); };
  const killOthers = async () => admin.sendCommand(['CLIENT', 'KILL', 'TYPE', 'normal', 'SKIPME', 'yes']);

  beforeAll(async () => {
    // Identity before any write: the instance on 16380 must be the one inside our labelled container.
    expect(docker('inspect', '-f', '{{index .Config.Labels "archloom.owner"}} {{.Config.Image}}', CONTAINER)).toBe('13a02-test redis:8.2.11');
    const inside = runId(docker('exec', CONTAINER, 'sh', '-c', 'REDISCLI_AUTH="$FIXTURE_PASSWORD" redis-cli INFO server'));
    admin = await adminClient();
    const outside = runId(String(await admin.info('server')));
    if (!inside || inside !== outside) throw new Error('Port 16380 is not the owned fixture; nothing was written');
    expect(await admin.dbSize()).toBe(0);
  });
  afterAll(async () => {
    await Promise.all(caches.map((cache) => cache.close()));
    admin?.destroy();
    process.stdout.write(`\n13A.02 real Redis measurements\n${measured.map((line) => `  ${line}`).join('\n')}\n`);
  });

  it('authenticates, verifies the settings and performs miss, store, hit and exact delete', async () => {
    const cache = await connected();
    await expect(cache.get(diagram(1), text)).resolves.toEqual({ outcome: 'miss' });
    await expect(cache.set(diagram(1), 'synthetic-one', text)).resolves.toEqual({ outcome: 'stored' });
    await expect(cache.set(diagram(2), 'synthetic-two', text)).resolves.toEqual({ outcome: 'stored' });
    await expect(cache.set(version, 'synthetic-ünïcode-😀', text)).resolves.toEqual({ outcome: 'stored' });
    await expect(cache.get(diagram(1), text)).resolves.toEqual({ outcome: 'hit', value: 'synthetic-one' });
    await expect(cache.get(version, text)).resolves.toEqual({ outcome: 'hit', value: 'synthetic-ünïcode-😀' });
    expect(JSON.parse(String(await admin.get(keyOf(diagram(1)))))).toEqual({ v: 1, kind: 'diagram', projectId, revision: 1, payload: 'synthetic-one' });
    await expect(cache.del(diagram(1))).resolves.toEqual({ outcome: 'deleted', removed: true });
    await expect(cache.del(diagram(1))).resolves.toEqual({ outcome: 'deleted', removed: false });
    await expect(cache.get(diagram(1), text)).resolves.toEqual({ outcome: 'miss' });
    await expect(cache.get(diagram(2), text)).resolves.toEqual({ outcome: 'hit', value: 'synthetic-two' });
    const keys = await admin.keys('*');
    expect(keys.map(String).every((key) => key.startsWith(`archloom:cache:v1:test:${namespace}:`))).toBe(true);
  });

  it('sets a bounded expiry that hits do not extend, and entries do expire', async () => {
    const cache = await connected();
    await cache.set(diagram(3), 'x', text);
    await cache.set(version, 'x', text);
    const first = Number(await admin.pTTL(keyOf(diagram(3))));
    expect(first).toBeGreaterThan(47_000);
    expect(first).toBeLessThanOrEqual(60_000);
    const immutable = Number(await admin.pTTL(keyOf(version)));
    expect(immutable).toBeGreaterThan(239_000);
    expect(immutable).toBeLessThanOrEqual(300_000);
    await sleep(200);
    await cache.get(diagram(3), text);
    expect(Number(await admin.pTTL(keyOf(diagram(3))))).toBeLessThan(first - 150);
    await cache.set(diagram(4), 'x', text, 100);
    await sleep(200);
    await expect(cache.get(diagram(4), text)).resolves.toEqual({ outcome: 'miss' });
    measured.push(`PTTL after SET: diagram ${first} ms, version ${immutable} ms`);
  });

  it('round-trips an entry of exactly 1 MiB and refuses altered or oversized stored data', async () => {
    const cache = await connected({ DIAGRAM_CACHE_NAMESPACE: namespace });
    const resource = diagram(5);
    const room = MAX_ENTRY_BYTES - Buffer.byteLength(JSON.stringify({ v: 1, kind: 'diagram', projectId, revision: 5, payload: '' }));
    const elapsed = clock();
    await expect(cache.set(resource, 'a'.repeat(room), text)).resolves.toEqual({ outcome: 'stored' });
    await expect(cache.get(resource, text)).resolves.toMatchObject({ outcome: 'hit' });
    measured.push(`1 MiB entry SET then GET: ${elapsed()} ms`);
    expect(Number(await admin.strLen(keyOf(resource)))).toBe(MAX_ENTRY_BYTES);
    await expect(cache.set(resource, 'a'.repeat(room + 1), text)).resolves.toEqual({ outcome: 'skipped', reason: 'oversized' });
    await admin.set(keyOf(resource), 'a'.repeat(MAX_ENTRY_BYTES + 1), { expiration: { type: 'PX', value: 5000 } });
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'bypass', reason: 'oversized' });
    await admin.set(keyOf(resource), '{"v":1', { expiration: { type: 'PX', value: 5000 } });
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'bypass', reason: 'invalid' });
    await admin.lPush(keyOf(diagram(6)), 'not-a-string');
    await expect(cache.get(diagram(6), text)).resolves.toEqual({ outcome: 'bypass', reason: 'error' });
    // Cache-aside repairs a bad entry from the authoritative loader.
    await expect(readThrough(cache, diagram(6), text, async () => 'authoritative')).resolves.toBe('authoritative');
    await expect(cache.get(diagram(6), text)).resolves.toEqual({ outcome: 'hit', value: 'authoritative' });
  });

  it('reconnects after its connection is killed and verifies again', async () => {
    const cache = await connected();
    await cache.set(diagram(7), 'x', text);
    await killOthers();
    await until(() => cache.metrics().reconnects >= 1);
    const elapsed = await until(() => cache.status().state === 'ready');
    await expect(cache.get(diagram(7), text)).resolves.toEqual({ outcome: 'hit', value: 'x' });
    measured.push(`CLIENT KILL: ready again ${elapsed} ms after the reconnect attempt`);
    await cache.close();
  });

  it('stays out of use when the instance is reconfigured, on first connect and on reconnect', async () => {
    const running = await connected();
    await admin.configSet('maxmemory-policy', 'noeviction');
    try {
      const fresh = await connected({}, 'failed');
      expect(fresh.status().failure).toBe('mismatch');
      await killOthers();
      await until(() => running.status().state === 'failed');
      await expect(running.set(diagram(8), 'x', text)).resolves.toEqual({ outcome: 'bypass', reason: 'unavailable' });
      expect(await admin.exists(keyOf(diagram(8)))).toBe(0);
    } finally {
      await admin.configSet('maxmemory-policy', 'allkeys-lfu');
    }
  });

  it('stops for good on a rejected password, without retrying', async () => {
    const received = async () => Number(/total_connections_received:(\d+)/.exec(String(await admin.info('stats')))[1]);
    const before = await received();
    const cache = await connected({ DIAGRAM_CACHE_REDIS_PASSWORD: randomBytes(32).toString('hex') }, 'failed');
    await sleep(1500);
    expect(await received() - before).toBe(1);
    expect(cache.status().failure).toBe('auth');
    await expect(cache.get(diagram(2), text)).resolves.toEqual({ outcome: 'bypass', reason: 'auth' });
  });

  it('bounds a burst and recovers from a frozen server', async () => {
    const cache = await connected();
    const burst = await Promise.all(Array.from({ length: 100 }, () => cache.get(diagram(2), text)));
    expect(burst.filter((result) => result.outcome === 'bypass' && result.reason === 'busy').length).toBe(84);
    expect(cache.status().pending).toBe(0);
    docker('pause', CONTAINER);
    let during: Awaited<ReturnType<typeof cache.get>>[] = [];
    try {
      const elapsed = clock();
      during = await Promise.all(Array.from({ length: 40 }, () => cache.get(diagram(2), text)));
      expect(cache.status().pending).toBe(16);
      await until(() => cache.status().pending === 0, 5000);
      measured.push(`docker pause: callers released at the deadline; all 16 slots freed ${elapsed()} ms after the burst`);
      expect(cache.status().state).not.toBe('ready');
    } finally {
      docker('unpause', CONTAINER);
    }
    expect(during.filter((result) => result.outcome === 'bypass' && result.reason === 'timeout').length).toBe(16);
    const recovered = await until(() => cache.status().state === 'ready' && cache.status().pending === 0, 15_000);
    await expect(cache.set(diagram(9), 'after-recovery', text)).resolves.toEqual({ outcome: 'stored' });
    measured.push(`after unpause: ready again in ${recovered} ms`);
    await cache.close();
  });

  it('survives a server restart with an empty cache, and closes cleanly', async () => {
    const cache = await connected();
    await cache.set(diagram(10), 'x', text);
    docker('restart', '-t', '2', CONTAINER);
    await until(() => cache.metrics().reconnects >= 1);
    await until(() => cache.status().state === 'ready', 20_000);
    await settle();
    // No persistence: the restarted cache is empty.
    await expect(cache.get(diagram(10), text)).resolves.toEqual({ outcome: 'miss' });
    const elapsed = clock();
    await cache.close();
    measured.push(`graceful close: ${elapsed()} ms`);
    expect(cache.status()).toMatchObject({ state: 'closed', pending: 0 });
    expect(logs.join('\n')).not.toMatch(new RegExp(`${env.DIAGRAM_CACHE_REDIS_PASSWORD}|archloom:cache|${projectId}|synthetic-`));
  });
});
