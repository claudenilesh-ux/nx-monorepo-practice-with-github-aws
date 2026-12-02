import { loadExpressLocal } from '../config/load-local';
import { loadRedisConfig } from './redis-config';
import { createRedisService, type RedisService } from './redis-client';

let service: RedisService | undefined;

/**
 * Starts the single process-wide Redis client. Never throws and never waits: Redis is not required for
 * project operations; only the share-grant lookup limiter depends on it and fails closed (503) without it.
 */
export function startRedis(): RedisService | undefined {
  if (service) return service;
  try {
    loadExpressLocal();
    const config = loadRedisConfig(process.env);
    if (!config) { console.log('Redis disabled (not configured or non-local profile)'); return undefined; }
    service = createRedisService(config);
    service.start();
  } catch (error) {
    console.error(error instanceof Error && error.message.startsWith('Invalid Redis configuration') ? error.message : 'Redis could not be started');
  }
  return service;
}

export function getRedis(): RedisService | undefined {
  return service;
}

export async function closeRedis(): Promise<void> {
  const current = service;
  service = undefined;
  await current?.close();
}
