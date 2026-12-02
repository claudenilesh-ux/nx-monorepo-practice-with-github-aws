import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { createRedisService } from './redis-client';
import { loadRedisConfig } from './redis-config';
import { createSlidingWindowLimiter } from './sliding-window-limiter';

// Memory protection of the limiter script (12B.06 G1). Needs a DISPOSABLE Redis with a small maxmemory and noeviction, never the Compose Redis:
//   docker run -d --name archloom-oom-test --env-file <file with REDIS_PASSWORD=...> -p 127.0.0.1:6381:6379 redis:8.2.11 sh -c \
//     'exec redis-server --requirepass "$REDIS_PASSWORD" --appendonly yes --appendfsync everysec --maxmemory 16mb --maxmemory-policy noeviction'
//   RUN_REDIS_OOM_TESTS=1 REDIS_OOM_TEST_PORT=6381 REDIS_OOM_TEST_PASSWORD=... npx jest -c apps/express-api/jest.config.cts memory-limit.integration
// The suite refuses to run unless the target has maxmemory <= 64 MiB, noeviction and is not port 6379.
const enabled = process.env.RUN_REDIS_OOM_TESTS === '1';
// A skipped describe still runs its body, which needs the disposable Redis settings; so the suite is only built when enabled.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- same call shape as describe
const suite = enabled ? describe : (_name: string, _body: () => void) => it.skip('limiter memory protection (needs a disposable Redis: RUN_REDIS_OOM_TESTS=1)', () => undefined);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

suite('limiter script against a disposable Redis over its maxmemory', () => {
  const port = Number(process.env.REDIS_OOM_TEST_PORT);
  const password = process.env.REDIS_OOM_TEST_PASSWORD || '';
  const raw = createClient({ url: `redis://127.0.0.1:${port}`, password, socket: { reconnectStrategy: false } });
  raw.on('error', () => undefined);
  const config = loadRedisConfig({ REDIS_PASSWORD: password, REDIS_URL: `redis://127.0.0.1:${port}` });
  if (!config || !port || port === 6379) throw new Error('REDIS_OOM_TEST_PORT and REDIS_OOM_TEST_PASSWORD must point at a disposable Redis (not 6379)');
  const redis = createRedisService(config, () => undefined);
  const scope = `t12b06-${randomUUID().slice(0, 8)}`;
  const limiter = createSlidingWindowLimiter(redis, { scope, limit: 10, windowMs: 60000 });
  const fillers: string[] = [];
  const usedMemory = async () => Number(/used_memory:(\d+)/.exec(await raw.info('memory'))?.[1]);
  const maxMemory = async () => Number((await raw.configGet('maxmemory')).maxmemory);
  const live = async () => /run_id:(\w+)/.exec(await raw.info('server'))?.[1] as string;
  const openGate = async (l = limiter) => { await raw.hSet(l.gateKey, { run_id: await live(), until: '0' }); };
  const snapshot = async (key: string) => ({
    members: await raw.zRangeWithScores(key, 0, -1), expireAt: await raw.sendCommand(['PEXPIRETIME', key]), gate: await raw.hGetAll(limiter.gateKey),
  });
  const fill = async () => {
    const value = 'x'.repeat(100_000);
    for (let i = 0; i < 10_000; i++) {
      const key = `archloom:t12b06filler:${scope}:${i}`;
      try { await raw.set(key, value); fillers.push(key); } catch { break; } // plain SET is refused near the limit (its own 100 kB argument counts)
    }
    // Redis counts the pending command itself, so SET stops slightly below maxmemory. Step over the limit deterministically with a script whose
    // first write-flagged command is a no-op DEL (the very bypass the shebang closes), so the test really runs while over the limit.
    for (let i = 0; i < 20 && (await usedMemory()) <= (await maxMemory()) + 262_144; i++) {
      const key = `archloom:t12b06filler:${scope}:over${i}`;
      await raw.eval(`redis.call('DEL', KEYS[2]) redis.call('SET', KEYS[1], ARGV[1]) return 1`, { keys: [key, `${key}:none`], arguments: [value] });
      fillers.push(key);
    }
    if ((await usedMemory()) <= (await maxMemory())) throw new Error('Redis never exceeded its maxmemory');
  };
  const rejection = async (id: string) => limiter.check(id).then(() => null, (e) => e);

  beforeAll(async () => {
    await raw.connect();
    const mm = await raw.configGet('maxmemory'); const policy = await raw.configGet('maxmemory-policy');
    if (!(Number(mm.maxmemory) > 0 && Number(mm.maxmemory) <= 64 * 1024 * 1024) || policy['maxmemory-policy'] !== 'noeviction') throw new Error('Refusing: target is not a small noeviction Redis');
    redis.start(); for (let i = 0; i < 60 && !redis.status().ready; i++) await sleep(50);
    expect(redis.status().ready).toBe(true);
  });
  afterAll(async () => {
    for (const key of fillers) await raw.del(key);
    const keys: string[] = []; for await (const k of raw.scanIterator({ MATCH: `archloom:*${scope}*`, COUNT: 1000 })) keys.push(...[].concat(k as never));
    for (const key of [...keys, limiter.gateKey]) await raw.del(key);
    await redis.close(); await raw.quit();
  });

  it('rejects every decision with a Redis error (503 path) while over maxmemory, changes no quota or gate state, then recovers', async () => {
    const owner = `o-${randomUUID()}`; const atLimit = `full-${randomUUID()}`;
    await openGate();
    for (let i = 0; i < 4; i++) await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: true });
    for (let i = 0; i < 10; i++) await limiter.check(atLimit);
    const before = await snapshot(limiter.key(owner)); const fullBefore = await snapshot(limiter.key(atLimit));
    expect(before.members).toHaveLength(4);

    await fill();
    expect(await usedMemory()).toBeGreaterThan(await maxMemory());

    const newOwners = Array.from({ length: 8 }, () => `new-${randomUUID()}`);
    const outcomes = await Promise.all([owner, atLimit, ...newOwners].map(rejection));
    for (const e of outcomes) expect(e).toMatchObject({ name: 'RedisCommandError', reason: 'error' }); // never resolved: nothing admitted, nothing denied by guess
    await expect(raw.exists(newOwners.map((id) => limiter.key(id)))).resolves.toBe(0); // no key was created for a new owner
    expect(await snapshot(limiter.key(owner))).toEqual(before); // members, scores, absolute expiry and gate untouched
    expect(await snapshot(limiter.key(atLimit))).toEqual(fullBefore);

    for (const key of fillers.splice(0)) await raw.del(key); // memory available again
    expect(await usedMemory()).toBeLessThan(await maxMemory());

    // existing quota is preserved: 4 used + 6 more allowed, then denied; a new owner gets a fresh 10
    for (let i = 5; i <= 10; i++) await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: true, remaining: 10 - i });
    await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: false });
    await expect(limiter.check(atLimit)).resolves.toMatchObject({ allowed: false });
    const fresh = `new-${randomUUID()}`;
    for (let i = 0; i < 10; i++) await expect(limiter.check(fresh)).resolves.toMatchObject({ allowed: true });
    await expect(limiter.check(fresh)).resolves.toMatchObject({ allowed: false });
  }, 60_000);

  it('keeps the restart quarantine and recovers after memory is available again', async () => {
    const short = createSlidingWindowLimiter(redis, { scope: `${scope}-q`, limit: 3, windowMs: 5000 });
    const owner = `o-${randomUUID()}`; // gate missing -> quarantine (code 2), also while memory is fine
    await expect(short.check(owner)).resolves.toMatchObject({ allowed: false, quarantined: true });
    const gateBefore = await raw.hGetAll(short.gateKey);
    await fill();
    for (let i = 0; i < 3; i++) await expect(short.check(owner).then(() => null, (e) => e)).resolves.toMatchObject({ reason: 'error' });
    expect(await raw.hGetAll(short.gateKey)).toEqual(gateBefore); // quarantine neither extended nor reset by rejected calls
    for (const key of fillers.splice(0)) await raw.del(key);
    const still = await short.check(owner); // memory is back: the ORIGINAL quarantine is still running (not restarted, not lost)
    expect(still).toMatchObject({ allowed: false, quarantined: true });
    await sleep(still.retryAfterSeconds * 1000 + 300);
    await expect(short.check(owner)).resolves.toMatchObject({ allowed: true, remaining: 2 });
    for (const key of [short.key(owner), short.gateKey]) await raw.del(key);
  }, 60_000);
});
