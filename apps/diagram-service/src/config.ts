import { config } from 'dotenv';
import { resolve } from 'node:path';
import { assertNoOverrides, validateRuntimeTarget } from './target';

export interface RuntimeConfig { url: string; host: string; port: number; timeoutMs: number; test: boolean }

function integer(value: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error(`Invalid ${name}`);
  return parsed;
}

/**
 * Reads only DIAGRAM_* variables. A generic DATABASE_URL or PORT (as set for the Project service) is never consulted.
 * Process variables win over the app-local .env.local; test mode (RUN_DATABASE_TESTS=1) never loads that file.
 */
export function loadRuntimeConfig(env: NodeJS.ProcessEnv = process.env, directory = resolve(process.cwd(), 'apps/diagram-service')): RuntimeConfig {
  if (env.RUN_DATABASE_TESTS !== undefined && !['0', '1'].includes(env.RUN_DATABASE_TESTS)) throw new Error('Invalid RUN_DATABASE_TESTS');
  const test = env.RUN_DATABASE_TESTS === '1';
  if (!test) config({ path: resolve(directory, '.env.local'), processEnv: env, quiet: true });
  const url = env.DIAGRAM_DATABASE_URL;
  if (!url) throw new Error('Missing Diagram Service database configuration');
  if (env.DIAGRAM_MIGRATION_URL !== undefined) throw new Error('Migration configuration is forbidden at runtime');
  assertNoOverrides(env);
  validateRuntimeTarget(url, test, env);
  const host = env.DIAGRAM_HOST || '127.0.0.1';
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('Invalid DIAGRAM_HOST');
  return { url, host, port: integer(env.DIAGRAM_PORT, 3003, 1, 65535, 'DIAGRAM_PORT'), timeoutMs: integer(env.DIAGRAM_DB_TIMEOUT_MS, 2000, 100, 10000, 'DIAGRAM_DB_TIMEOUT_MS'), test };
}
