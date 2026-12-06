import type { RuntimeConfig } from '../config';

/** Feature 13A.02 R2/R3: the only client this unit may enable is the disposable cache of the isolated test profile. */
export const TEST_CACHE_PORT = 16380;
const ENABLED_MODE = 'isolated-test';
const URL_PATTERN = new RegExp(`^redis://127\\.0\\.0\\.1:${TEST_CACHE_PORT}/?$`);

export type CacheEnvironment = 'test';
export interface CacheConfig {
  host: string;
  port: number;
  password: string;
  environment: CacheEnvironment;
  namespace: string;
  commandTimeoutMs: number;
}

export const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** Every message names only the variable: no value, URL or credential can reach a log. */
export class CacheConfigError extends Error {
  constructor(variable: string) { super(`Invalid diagram cache configuration: ${variable}`); this.name = 'CacheConfigError'; }
}

/**
 * Reads only the supplied environment (no files, no generic REDIS_* fallback). Returns undefined when the cache is off.
 * The mode string alone proves nothing: enabling also needs the runtime's verified isolated-test context, whose database
 * guard already allows only the loopback test database and never loads .env.local.
 */
export function loadCacheConfig(env: NodeJS.ProcessEnv, runtime: Pick<RuntimeConfig, 'test'>): CacheConfig | undefined {
  const mode = env.DIAGRAM_CACHE_MODE;
  if (mode === undefined || mode === '' || mode === 'off') return undefined;
  const production = env.NODE_ENV === 'production' || (env.ARCHLOOM_DATABASE_PROFILE || 'local') !== 'local';
  if (mode !== ENABLED_MODE || !runtime.test || production) throw new CacheConfigError('DIAGRAM_CACHE_MODE (only isolated-test, in test mode)');
  if (!URL_PATTERN.test(env.DIAGRAM_CACHE_REDIS_URL ?? '')) throw new CacheConfigError('DIAGRAM_CACHE_REDIS_URL');
  const password = env.DIAGRAM_CACHE_REDIS_PASSWORD ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(password)) throw new CacheConfigError('DIAGRAM_CACHE_REDIS_PASSWORD');
  const namespace = env.DIAGRAM_CACHE_NAMESPACE ?? '';
  if (!NAMESPACE_PATTERN.test(namespace)) throw new CacheConfigError('DIAGRAM_CACHE_NAMESPACE');
  const raw = env.DIAGRAM_CACHE_COMMAND_TIMEOUT_MS || '100';
  const commandTimeoutMs = /^\d{2,3}$/.test(raw) ? Number(raw) : NaN;
  if (!(commandTimeoutMs >= 25 && commandTimeoutMs <= 500)) throw new CacheConfigError('DIAGRAM_CACHE_COMMAND_TIMEOUT_MS');
  return { host: '127.0.0.1', port: TEST_CACHE_PORT, password, environment: 'test', namespace, commandTimeoutMs };
}
