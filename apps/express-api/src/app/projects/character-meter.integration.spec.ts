import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { createRedisService } from '../redis/redis-client';
import { loadRedisConfig } from '../redis/redis-config';
import { CHARACTER_MONTH, characterMeter } from './character-meter';

// Needs the local Compose Redis. Run: RUN_REDIS_TESTS=1 npx nx test express-api --testPathPatterns=character-meter.integration
const suite = process.env.RUN_REDIS_TESTS === '1' ? describe : describe.skip;

suite('the monthly count of AI characters against the local Compose Redis', () => {
  const config = loadRedisConfig({ REDIS_PASSWORD: process.env.REDIS_PASSWORD || parse(readFileSync(resolve(__dirname, '../../../.env.local')))['REDIS_PASSWORD'] });
  if (!config) throw new Error('Redis test configuration is missing');
  const redis = createRedisService(config, () => undefined);
  const user = `user_test${randomUUID().slice(0, 8)}`;
  let at = new Date('2031-12-31T23:59:59Z');
  const meter = characterMeter(() => redis, () => at);
  beforeAll(async () => {
    redis.start();
    for (let i = 0; i < 60 && !redis.status().ready; i++) await new Promise((r) => setTimeout(r, 50));
    expect(redis.status().ready).toBe(true);
  });
  afterAll(async () => {
    for (const kind of ['new', 'change']) for (const month of ['2031-12', '2032-01']) await redis.del(`archloom:characters:${kind}:${month}:${user}`);
    for (const key of ['heavy:2032-02-01', 'light:2032-02-01', 'heavy:2032-02-02']) await redis.del(`archloom:characters:day:${key}:${user}`);
    await redis.close();
  });

  it('gives exactly 30 of 50 asked at once, one back after a refund, and a fresh month', async () => {
    const all = await Promise.all(Array.from({ length: 50 }, () => meter.reserve(user, 'new')));
    expect(all.filter((r) => r.allowed)).toHaveLength(CHARACTER_MONTH.new);
    expect(await meter.reserve(user, 'new')).toEqual({ allowed: false, left: 0, month: '2031-12', resets: '2032-01-01' });
    expect(await meter.reserve(user, 'change')).toMatchObject({ allowed: true, left: CHARACTER_MONTH.change - 1 });
    await meter.refund(user, 'new', '2031-12');
    expect(await meter.reserve(user, 'new')).toMatchObject({ allowed: true, left: 0 });
    at = new Date('2032-01-01T00:00:00Z');
    expect(await meter.reserve(user, 'new')).toMatchObject({ allowed: true, left: CHARACTER_MONTH.new - 1, resets: '2032-02-01' });
  });

  it('gives exactly the day\'s AI requests when asked at once, per person, and a fresh day', async () => {
    at = new Date('2032-02-01T23:00:00Z');
    const all = await Promise.all(Array.from({ length: 20 }, () => meter.day(user, 'heavy', 5)));
    expect(all.filter((r) => r.allowed)).toHaveLength(5);
    expect(await meter.day(user, 'heavy', 5)).toEqual({ allowed: false, resets: 3600 });
    expect(await meter.day(user, 'light', 50)).toMatchObject({ allowed: true });
    at = new Date('2032-02-02T00:00:00Z');
    expect(await meter.day(user, 'heavy', 5)).toMatchObject({ allowed: true, resets: 24 * 3600 });
  });

  it('a refund never goes below nothing used', async () => {
    await meter.refund(user, 'change', '2032-01');
    expect(await meter.reserve(user, 'change')).toMatchObject({ left: CHARACTER_MONTH.change - 1 });
  });
});
