import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { createRedisService } from './redis-client';
import { loadRedisConfig } from './redis-config';

// Needs the local Compose Redis. Run: RUN_REDIS_TESTS=1 npx nx test express-api --testPathPattern=redis-client.integration
const enabled = process.env.RUN_REDIS_TESTS === '1';
const suite = enabled ? describe : describe.skip;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

suite('Redis client against the local Compose Redis', () => {
  // Only REDIS_PASSWORD is taken from the ignored local file; nothing else is loaded or printed.
  const password = process.env.REDIS_PASSWORD || parse(readFileSync(resolve(__dirname, '../../../.env.local')))['REDIS_PASSWORD'];
  const config = loadRedisConfig({ REDIS_PASSWORD: password });
  if (!config) throw new Error('Redis test configuration is missing');
  const key = `archloom:test:12b02:${randomUUID()}`;
  const services: Array<{ close(): Promise<void> }> = [];

  async function connect(overrides: Partial<typeof config> = {}) {
    const service = createRedisService({ ...config, ...overrides }, () => undefined);
    services.push(service);
    service.start();
    for (let i = 0; i < 60 && ['connecting'].includes(service.status().state); i++) await sleep(50);
    return service;
  }

  it('authenticates, answers PING and round-trips a namespaced synthetic key that expires', async () => {
    const service = await connect();
    expect(service.status().ready).toBe(true);
    await expect(service.ping()).resolves.toBe('PONG');
    await service.set(key, 'synthetic', 1500);
    await expect(service.get(key)).resolves.toBe('synthetic');
    await expect(service.eval('return ARGV[1]', [], ['pong'])).resolves.toBe('pong');
    await sleep(1700);
    await expect(service.get(key)).resolves.toBeNull();
    await service.set(key, 'again', 60000);
    await expect(service.del(key)).resolves.toBe(1);
    await expect(service.del(key)).resolves.toBe(0);
  });

  it('rejects wrong credentials with a bounded, secret-free failure', async () => {
    const wrong = 'definitely-wrong-password';
    const service = await connect({ password: wrong });
    expect(service.status()).toMatchObject({ state: 'failed', lastFailure: 'auth', ready: false });
    const error = await service.ping().catch((e) => e);
    expect(error).toMatchObject({ reason: 'unavailable' });
    expect(`${error.message}${error.stack}`).not.toContain(wrong);
  });

  it('fails fast when nothing listens on the endpoint', async () => {
    const service = await connect({ port: 1 });
    const began = Date.now();
    await expect(service.ping()).rejects.toMatchObject({ reason: 'unavailable' });
    expect(Date.now() - began).toBeLessThan(100);
  });

  afterAll(async () => {
    // exact-key cleanup only; no FLUSH*
    await (await connect()).del(key);
    await Promise.all(services.map((s) => s.close()));
  });
});
