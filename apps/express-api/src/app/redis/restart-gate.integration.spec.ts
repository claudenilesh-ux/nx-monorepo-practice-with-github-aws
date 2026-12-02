import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { createRedisService } from './redis-client';
import { loadRedisConfig } from './redis-config';
import { createSlidingWindowLimiter } from './sliding-window-limiter';

// Restart-safety gate (12B.05) against the local Compose Redis, each test in its own random scope (own gate key, own limiter keys).
// A real Redis restart is exercised separately on a disposable instance (tracker 3H); here the restart is represented by the exact
// signals the script reads: a missing gate or a gate holding another run_id.
// Run: RUN_REDIS_TESTS=1 npx jest -c apps/express-api/jest.config.cts restart-gate.integration
const suite = process.env.RUN_REDIS_TESTS === '1' ? describe : describe.skip;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

suite('restart-safety quarantine gate against the local Compose Redis', () => {
  const password = process.env.REDIS_PASSWORD || parse(readFileSync(resolve(__dirname, '../../../.env.local')))['REDIS_PASSWORD'];
  const config = loadRedisConfig({ REDIS_PASSWORD: password });
  if (!config) throw new Error('Redis test configuration is missing');
  const redis = createRedisService(config, () => undefined);
  const used: string[] = [];
  const make = (windowMs = 60000, limit = 10) => {
    const limiter = createSlidingWindowLimiter(redis, { scope: `t12b05-${randomUUID().slice(0, 8)}`, limit, windowMs });
    used.push(limiter.gateKey);
    return limiter;
  };
  const id = () => `o-${randomUUID()}`;
  const gate = async (key: string) => (await redis.eval(`return {redis.call('HGET', KEYS[1], 'run_id') or '', redis.call('HGET', KEYS[1], 'until') or '', redis.call('PTTL', KEYS[1])}`, [key], [])) as [string, string, number];
  const live = async () => (await redis.eval(`return string.match(redis.call('INFO', 'server'), 'run_id:(%x+)')`, [], [])) as string;
  const sealed = async (limiter: ReturnType<typeof make>, until = 0) => { await redis.eval(`redis.call('HSET', KEYS[1], 'run_id', ARGV[1], 'until', ARGV[2]) return 1`, [limiter.gateKey], [await live(), String(until)]); };

  beforeAll(async () => { redis.start(); for (let i = 0; i < 60 && !redis.status().ready; i++) await sleep(50); expect(redis.status().ready).toBe(true); });
  afterAll(async () => { for (const key of used) await redis.del(key); await redis.close(); }); // exact test-owned keys only

  it('quarantines a missing gate for a full window, adds no member, creates a persistent gate', async () => {
    const limiter = make(); const owner = id(); used.push(limiter.key(owner));
    const first = await limiter.check(owner);
    expect(first).toMatchObject({ allowed: false, quarantined: true });
    expect(first.retryAfterSeconds).toBeGreaterThanOrEqual(59); expect(first.retryAfterSeconds).toBeLessThanOrEqual(60);
    const [runId, until, pttl] = await gate(limiter.gateKey);
    expect(runId).toBe(await live()); expect(Number(until)).toBeGreaterThan(Date.now() - 5000); expect(pttl).toBe(-1); // no TTL
    await expect(redis.eval(`return redis.call('EXISTS', KEYS[1])`, [limiter.key(owner)], [])).resolves.toBe(0);
  });

  it('does not extend the quarantine on denied requests or write the gate again', async () => {
    const limiter = make(); const owner = id();
    await limiter.check(owner);
    const before = await gate(limiter.gateKey);
    await sleep(300);
    for (let i = 0; i < 20; i++) await expect(limiter.check(owner)).resolves.toMatchObject({ quarantined: true });
    expect(await gate(limiter.gateKey)).toEqual(before);
    const later = await limiter.check(owner);
    expect(later.retryAfterSeconds).toBeLessThanOrEqual(60); // shrinks with time, never grows
  });

  it('gives every concurrent caller the same quarantine and a single detection', async () => {
    const limiter = make();
    const results = await Promise.all(Array.from({ length: 30 }, () => limiter.check(id())));
    expect(results.every((r) => r.quarantined === true && r.allowed === false)).toBe(true);
    const [, until] = await gate(limiter.gateKey);
    expect((await Promise.all(Array.from({ length: 5 }, () => gate(limiter.gateKey)))).every((g) => g[1] === until)).toBe(true);
  });

  it('recovers automatically after the window and keeps the gate untouched', async () => {
    const limiter = make(1500, 3); const owner = id(); used.push(limiter.key(owner));
    await expect(limiter.check(owner)).resolves.toMatchObject({ quarantined: true });
    const during = await gate(limiter.gateKey);
    await sleep(1600);
    for (let i = 2; i >= 0; i--) await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: true, remaining: i });
    await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: false });
    expect(await gate(limiter.gateKey)).toEqual(during);
    expect((await gate(limiter.gateKey))[2]).toBe(-1);
  });

  it('treats another run_id (Redis restarted) as a new quarantine and records the live run_id', async () => {
    const limiter = make(); const owner = id();
    await redis.eval(`redis.call('HSET', KEYS[1], 'run_id', 'deadbeef', 'until', 0) return 1`, [limiter.gateKey], []);
    await expect(limiter.check(owner)).resolves.toMatchObject({ quarantined: true });
    const [runId, until] = await gate(limiter.gateKey);
    expect(runId).toBe(await live()); expect(Number(until)).toBeGreaterThan(Date.now());
  });

  it('missing gate metadata mid-operation re-quarantines even though the quota key survived', async () => {
    const limiter = make(60000, 10); const owner = id(); used.push(limiter.key(owner));
    await sealed(limiter);
    for (let i = 0; i < 4; i++) await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: true });
    await redis.del(limiter.gateKey);
    await expect(limiter.check(owner)).resolves.toMatchObject({ quarantined: true });
    await expect(redis.eval(`return redis.call('ZCARD', KEYS[1])`, [limiter.key(owner)], [])).resolves.toBe(4); // untouched
  });

  it('is NOT restart detection: losing one limiter key while Redis keeps running is not noticed (documented limit)', async () => {
    const limiter = make(); const owner = id(); used.push(limiter.key(owner));
    await sealed(limiter);
    for (let i = 0; i < 10; i++) await limiter.check(owner);
    await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: false });
    await redis.del(limiter.key(owner));
    await expect(limiter.check(owner)).resolves.toMatchObject({ allowed: true, remaining: 9 });
  });

  it('fails closed on a corrupt gate or a gate of the wrong type', async () => {
    const limiter = make(); const owner = id();
    await redis.eval(`redis.call('HSET', KEYS[1], 'run_id', ARGV[1], 'until', 'abc') return 1`, [limiter.gateKey], [await live()]);
    await expect(limiter.check(owner)).rejects.toMatchObject({ reason: 'error' });
    await redis.del(limiter.gateKey);
    await redis.set(limiter.gateKey, 'x', 30000);
    await expect(limiter.check(owner)).rejects.toMatchObject({ reason: 'error' });
  });

  it('caps an impossible far-future until (clock stepped back) to one window', async () => {
    const limiter = make(); const owner = id();
    await sealed(limiter, Date.now() + 3_600_000);
    const r = await limiter.check(owner);
    expect(r).toMatchObject({ quarantined: true }); expect(r.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(Number((await gate(limiter.gateKey))[1])).toBeLessThanOrEqual(Date.now() + 61000);
  });
});
