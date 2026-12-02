export interface RedisConfig {
  host: string;
  port: number;
  password: string;
  commandTimeoutMs: number;
}

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const DEFAULT_URL = 'redis://127.0.0.1:6379';
const DEFAULT_TIMEOUT_MS = 500;

/**
 * Returns undefined when Redis is intentionally off: no REDIS_PASSWORD in local mode, or the cloud profile
 * (Redis is never enabled against cloud targets). Throws a secret-free error for invalid settings.
 */
export function loadRedisConfig(env: NodeJS.ProcessEnv): RedisConfig | undefined {
  if ((env.ARCHLOOM_DATABASE_PROFILE || 'local') !== 'local') return undefined;
  const password = env.REDIS_PASSWORD;
  if (!password) {
    if (env.REDIS_URL) throw new Error('Invalid Redis configuration: REDIS_PASSWORD is required with REDIS_URL');
    return undefined;
  }
  let url: URL;
  try { url = new URL(env.REDIS_URL || DEFAULT_URL); } catch { throw new Error('Invalid Redis configuration: REDIS_URL'); }
  // Credentials are supplied only through REDIS_PASSWORD; an embedded one could conflict with it.
  if (url.protocol !== 'redis:' || url.username || url.password || (url.pathname !== '' && url.pathname !== '/') || url.search || url.hash || !LOOPBACK.includes(url.hostname)) {
    throw new Error('Invalid Redis configuration: REDIS_URL must be a credential-free loopback redis:// endpoint');
  }
  const port = url.port ? Number(url.port) : 6379;
  const rawTimeout = env.REDIS_COMMAND_TIMEOUT_MS ?? String(DEFAULT_TIMEOUT_MS);
  const commandTimeoutMs = /^\d{1,5}$/.test(rawTimeout) ? Number(rawTimeout) : NaN;
  if (!(commandTimeoutMs >= 50 && commandTimeoutMs <= 5000)) throw new Error('Invalid Redis configuration: REDIS_COMMAND_TIMEOUT_MS must be 50-5000');
  return { host: url.hostname === '[::1]' ? '::1' : url.hostname, port, password, commandTimeoutMs };
}
