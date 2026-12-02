import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { createRedisService, type RedisService } from '../redis/redis-client';
import { loadRedisConfig } from '../redis/redis-config';
import { createSlidingWindowLimiter } from '../redis/sliding-window-limiter';
import { grantProjectAccess } from './projects.service';

// Real Redis through the real service path (PostgreSQL stubbed: no business data). Run: RUN_REDIS_TESTS=1 npx jest -c apps/express-api/jest.config.cts lookup-limit.integration
let current: RedisService | undefined;
jest.mock('../redis/redis-runtime', () => ({ getRedis: () => current }));
const findFirst = jest.fn();
const update = jest.fn();
jest.mock('../database/prisma', () => ({ getPrisma: () => ({ project: { findFirst, update } }) }));

const suite = process.env.RUN_REDIS_TESTS === '1' ? describe : describe.skip;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const body = { email: 'synthetic@example.invalid', role: 'VIEWER' };

suite('recipient lookup limit via grantProjectAccess + local Compose Redis', () => {
  const password = process.env.REDIS_PASSWORD || parse(readFileSync(resolve(__dirname, '../../../.env.local')))['REDIS_PASSWORD'];
  const config = loadRedisConfig({ REDIS_PASSWORD: password });
  if (!config) throw new Error('Redis test configuration is missing');
  const redis = createRedisService(config, () => undefined);
  const owners: string[] = [];
  const owner = () => { const id = `t12b04-${randomUUID()}`; owners.push(id); findFirst.mockImplementation(async ({ where }) => ({ ownerId: where.OR[0].ownerId, collaborators: [] })); return id; };

  const probe = `t12b05-probe-${randomUUID()}`;
  beforeAll(async () => {
    current = redis; redis.start(); for (let i = 0; i < 60 && !redis.status().ready; i++) await sleep(50); expect(redis.status().ready).toBe(true);
    // The real scope's restart gate quarantines the first minute after a Redis restart (12B.05). Wait it out with a probe owner (no bypass of the gate).
    const limiter = createSlidingWindowLimiter(redis, { scope: 'recipient-lookup-v1', limit: 10, windowMs: 60_000 });
    for (let i = 0; i < 70; i++) { if (!(await limiter.check(probe)).quarantined) break; await sleep(1000); }
  }, 90_000);
  afterAll(async () => { for (const id of [...owners, probe]) await redis.del(`archloom:ratelimit:recipient-lookup-v1:${id}`); await redis.close(); });

  it('allows 10 lookups across projects, then 429 with Retry-After and no Clerk lookup or write; other owners unaffected', async () => {
    const id = owner();
    const lookup = jest.fn().mockResolvedValue(null);
    for (let i = 0; i < 10; i++) await expect(grantProjectAccess(id, `project-${i % 3}`, body, lookup)).rejects.toMatchObject({ status: 422 });
    const limited = await grantProjectAccess(id, 'project-x', body, lookup).catch((e) => e);
    expect(limited).toMatchObject({ status: 429, code: 'LOOKUP_RATE_LIMITED' });
    expect(limited.retryAfter).toBeGreaterThanOrEqual(59);
    expect(limited.retryAfter).toBeLessThanOrEqual(60);
    expect(lookup).toHaveBeenCalledTimes(10);
    await expect(grantProjectAccess(owner(), 'project-x', body, lookup)).rejects.toMatchObject({ status: 422 });
    expect(update).not.toHaveBeenCalled();
  });

  it('admits exactly 10 of 25 concurrent grants', async () => {
    const id = owner();
    const lookup = jest.fn().mockResolvedValue(null);
    const results = await Promise.allSettled(Array.from({ length: 25 }, () => grantProjectAccess(id, 'project', body, lookup)));
    const statuses = results.map((r) => (r as PromiseRejectedResult).reason.status);
    expect(statuses.filter((s) => s === 422)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(15);
    expect(lookup).toHaveBeenCalledTimes(10);
  });

  it('fails closed with 503 when Redis is unreachable (client on a dead port)', async () => {
    const dead = createRedisService({ ...config, port: 1 }, () => undefined);
    dead.start();
    const saved = current; current = dead;
    try {
      const lookup = jest.fn();
      await expect(grantProjectAccess(owner(), 'project', body, lookup)).rejects.toMatchObject({ status: 503, code: 'RATE_LIMIT_UNAVAILABLE' });
      expect(lookup).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    } finally { current = saved; await dead.close(); }
  });
});
