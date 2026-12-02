import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { createRedisService } from './redis-client';
import { loadRedisConfig } from './redis-config';
import { createSlidingWindowLimiter } from './sliding-window-limiter';

// Needs the local Compose Redis. Run: RUN_REDIS_TESTS=1 npx nx test express-api --testPathPatterns=sliding-window-limiter.integration
const suite = process.env.RUN_REDIS_TESTS === '1' ? describe : describe.skip;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

suite('sliding window limiter against the local Compose Redis', () => {
  const password = process.env.REDIS_PASSWORD || parse(readFileSync(resolve(__dirname, '../../../.env.local')))['REDIS_PASSWORD'];
  const config = loadRedisConfig({ REDIS_PASSWORD: password });
  if (!config) throw new Error('Redis test configuration is missing');
  const redis = createRedisService(config, () => undefined);
  const scope = `t12b03-${randomUUID().slice(0, 8)}`;
  const limiter = createSlidingWindowLimiter(redis, { scope, limit: 10, windowMs: 60000 });
  const used: string[] = [];
  const owner = () => { const id = `owner-${randomUUID()}`; used.push(limiter.key(id)); return id; };

  beforeAll(async () => {
    redis.start();
    for (let i = 0; i < 60 && !redis.status().ready; i++) await sleep(50);
    expect(redis.status().ready).toBe(true);
    // Open this test-owned scope's restart gate (it is quarantined on first use by design); restart safety itself: restart-gate.integration.spec.ts
    await redis.eval(`local r = string.match(redis.call('INFO', 'server'), 'run_id:(%x+)') redis.call('HSET', KEYS[1], 'run_id', r, 'until', 0) return 1`, [limiter.gateKey], []);
    used.push(limiter.gateKey);
  });

  it('D2 allows 10 with decreasing remaining, rejects the 11th with Retry-After 1..60', async () => {
    const id = owner();
    for (let i = 0; i < 10; i++) await expect(limiter.check(id)).resolves.toMatchObject({ allowed: true, remaining: 9 - i });
    const rejected = await limiter.check(id);
    expect(rejected.allowed).toBe(false);
    expect(rejected.retryAfterSeconds).toBeGreaterThanOrEqual(59);
    expect(rejected.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('D3 allows exactly 10 of 50 concurrent calls', async () => {
    const id = owner();
    const results = await Promise.all(Array.from({ length: 50 }, () => limiter.check(id)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
  });

  it('D4 keeps owners independent', async () => {
    const a = owner(); const b = owner();
    for (let i = 0; i < 10; i++) await limiter.check(a);
    await expect(limiter.check(a)).resolves.toMatchObject({ allowed: false });
    await expect(limiter.check(b)).resolves.toMatchObject({ allowed: true, remaining: 9 });
  });

  it('D5/D6 rolls the window, ignores rejected calls and bounds key size and TTL', async () => {
    const short = createSlidingWindowLimiter(redis, { scope, limit: 2, windowMs: 1000 });
    const id = owner(); const key = short.key(id); used.push(key);
    await short.check(id); await sleep(400); await short.check(id);
    const blocked = await short.check(id);
    expect(blocked).toMatchObject({ allowed: false });
    expect(blocked.retryAfterSeconds).toBe(1);
    // rejected call added nothing and the TTL is at most one window
    await expect(redis.eval(`return {redis.call('ZCARD', KEYS[1]), redis.call('PTTL', KEYS[1])}`, [key], [])).resolves.toEqual([2, expect.any(Number)]);
    const [, ttl] = (await redis.eval(`return {redis.call('ZCARD', KEYS[1]), redis.call('PTTL', KEYS[1])}`, [key], [])) as number[];
    expect(ttl).toBeGreaterThan(0); expect(ttl).toBeLessThanOrEqual(1000);
    await sleep(700); // oldest (t=0) has aged out, newest (t=400) has not
    await expect(short.check(id)).resolves.toMatchObject({ allowed: true, remaining: 0 });
    await expect(short.check(id)).resolves.toMatchObject({ allowed: false });
    await sleep(1100); // everything aged out: key expires by itself
    await expect(redis.get(key)).resolves.toBeNull();
    await expect(redis.eval(`return redis.call('EXISTS', KEYS[1])`, [key], [])).resolves.toBe(0);
    await expect(short.check(id)).resolves.toMatchObject({ allowed: true, remaining: 1 });
  });

  it('D7 never allows when Redis is unavailable', async () => {
    const down = createRedisService({ ...config, port: 1 }, () => undefined);
    down.start();
    await sleep(100);
    const guarded = createSlidingWindowLimiter(down, { scope, limit: 10, windowMs: 60000 });
    await expect(guarded.check('owner-down')).rejects.toMatchObject({ reason: 'unavailable' });
    await down.close();
  });

  afterAll(async () => {
    for (const key of used) await redis.del(key); // exact synthetic keys only; no FLUSH*
    await redis.close();
  });
});
