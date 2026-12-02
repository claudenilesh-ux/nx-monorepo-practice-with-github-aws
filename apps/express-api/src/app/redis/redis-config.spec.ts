import { loadRedisConfig } from './redis-config';

const base = { REDIS_PASSWORD: 'secret-value-123' };
const invalid = (env: NodeJS.ProcessEnv) => {
  let message = '';
  try { loadRedisConfig(env); } catch (error) { message = (error as Error).message; }
  expect(message).toMatch(/^Invalid Redis configuration/);
  expect(message).not.toContain('secret-value-123');
};

describe('Redis configuration', () => {
  it('applies local defaults', () => {
    expect(loadRedisConfig(base)).toEqual({ host: '127.0.0.1', port: 6379, password: 'secret-value-123', commandTimeoutMs: 500 });
  });
  it('accepts loopback endpoints and a bounded timeout', () => {
    expect(loadRedisConfig({ ...base, REDIS_URL: 'redis://[::1]:6380', REDIS_COMMAND_TIMEOUT_MS: '250' })).toMatchObject({ host: '::1', port: 6380, commandTimeoutMs: 250 });
    expect(loadRedisConfig({ ...base, REDIS_URL: 'redis://localhost/' })).toMatchObject({ host: 'localhost', port: 6379 });
  });
  it('is off without a password or in the cloud profile', () => {
    expect(loadRedisConfig({})).toBeUndefined();
    expect(loadRedisConfig({ ...base, ARCHLOOM_DATABASE_PROFILE: 'cloud', REDIS_URL: 'redis://redis.example:6379' })).toBeUndefined();
  });
  it('rejects non-loopback, embedded credentials, TLS and extra URL parts without echoing secrets', () => {
    for (const url of ['redis://redis.example:6379', 'redis://10.0.0.5', 'redis://:embedded@127.0.0.1', 'redis://user@127.0.0.1', 'rediss://127.0.0.1', 'redis://127.0.0.1/2', 'redis://127.0.0.1?x=1', 'not a url', 'redis://127.0.0.1:99999']) invalid({ ...base, REDIS_URL: url });
  });
  it('rejects an endpoint without a password', () => invalid({ REDIS_URL: 'redis://127.0.0.1:6379' }));
  it('rejects unbounded or malformed timeouts', () => {
    for (const value of ['0', '49', '5001', '-1', '1e3', 'abc', '', '500ms']) invalid({ ...base, REDIS_COMMAND_TIMEOUT_MS: value });
  });
});
