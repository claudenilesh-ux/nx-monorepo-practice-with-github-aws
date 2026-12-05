import { createRuntimeCache } from './cache';
import { loadCacheConfig } from './config';

const password = 'a1'.repeat(32);
const valid = { DIAGRAM_CACHE_MODE: 'isolated-test', DIAGRAM_CACHE_REDIS_URL: 'redis://127.0.0.1:16380', DIAGRAM_CACHE_REDIS_PASSWORD: password, DIAGRAM_CACHE_NAMESPACE: 'synthetic-1' };
const test = { test: true };

describe('diagram cache configuration', () => {
  it('is off by default, even with every other value and a credential present', () => {
    for (const env of [{}, { ...valid, DIAGRAM_CACHE_MODE: undefined }, { ...valid, DIAGRAM_CACHE_MODE: 'off' }, { ...valid, DIAGRAM_CACHE_MODE: '' }, { REDIS_URL: 'redis://127.0.0.1:6379', REDIS_PASSWORD: password }]) {
      expect(loadCacheConfig(env, test)).toBeUndefined();
      expect(loadCacheConfig(env, { test: false })).toBeUndefined();
    }
  });
  it('enables only the isolated-test mode inside the isolated-test runtime', () => {
    expect(loadCacheConfig(valid, test)).toEqual({ host: '127.0.0.1', port: 16380, password, environment: 'test', namespace: 'synthetic-1', commandTimeoutMs: 100 });
    expect(() => loadCacheConfig(valid, { test: false })).toThrow('DIAGRAM_CACHE_MODE');
    for (const extra of [{ DIAGRAM_CACHE_MODE: 'local-development' }, { DIAGRAM_CACHE_MODE: 'production' }, { DIAGRAM_CACHE_MODE: 'on' }, { NODE_ENV: 'production' }, { ARCHLOOM_DATABASE_PROFILE: 'cloud' }]) {
      expect(() => loadCacheConfig({ ...valid, ...extra }, test)).toThrow('DIAGRAM_CACHE_MODE');
    }
  });
  it('accepts only the credential-free numeric loopback endpoint on the test port', () => {
    expect(loadCacheConfig({ ...valid, DIAGRAM_CACHE_REDIS_URL: 'redis://127.0.0.1:16380/' }, test)).toBeDefined();
    for (const url of [undefined, '', 'redis://127.0.0.1:6379', 'redis://127.0.0.1:6380', 'redis://127.0.0.1', 'redis://localhost:16380', 'redis://[::1]:16380', 'redis://10.0.0.5:16380', 'redis://cache.example.com:16380', 'rediss://127.0.0.1:16380', 'http://127.0.0.1:16380', `redis://:${password}@127.0.0.1:16380`, 'redis://user@127.0.0.1:16380', 'redis://127.0.0.1:16380/0', 'redis://127.0.0.1:16380?db=1', 'redis://127.0.0.1:16380#x', 'redis://127.0.0.1:163800']) {
      expect(() => loadCacheConfig({ ...valid, DIAGRAM_CACHE_REDIS_URL: url }, test)).toThrow('DIAGRAM_CACHE_REDIS_URL');
    }
    // A generic URL is never a fallback.
    expect(() => loadCacheConfig({ ...valid, DIAGRAM_CACHE_REDIS_URL: undefined, REDIS_URL: 'redis://127.0.0.1:16380' }, test)).toThrow('DIAGRAM_CACHE_REDIS_URL');
  });
  it('requires a 64-hex credential, a bounded namespace and a 25-500 ms command deadline', () => {
    for (const value of [undefined, '', 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), `${'a'.repeat(63)} `]) {
      expect(() => loadCacheConfig({ ...valid, DIAGRAM_CACHE_REDIS_PASSWORD: value }, test)).toThrow('DIAGRAM_CACHE_REDIS_PASSWORD');
    }
    for (const value of [undefined, '', 'Upper', 'a:b', 'a b', '-a', 'a*', 'a'.repeat(49)]) {
      expect(() => loadCacheConfig({ ...valid, DIAGRAM_CACHE_NAMESPACE: value }, test)).toThrow('DIAGRAM_CACHE_NAMESPACE');
    }
    for (const value of ['24', '501', '0', '-1', '100.5', 'abc', '1e2']) {
      expect(() => loadCacheConfig({ ...valid, DIAGRAM_CACHE_COMMAND_TIMEOUT_MS: value }, test)).toThrow('DIAGRAM_CACHE_COMMAND_TIMEOUT_MS');
    }
    for (const [value, ms] of [['25', 25], ['500', 500], ['', 100]] as const) expect(loadCacheConfig({ ...valid, DIAGRAM_CACHE_COMMAND_TIMEOUT_MS: value }, test)?.commandTimeoutMs).toBe(ms);
  });
  it('leaves the cache disabled on a refused configuration and logs no value', async () => {
    const log = jest.fn();
    const secret = 'zz-secret-marker';
    for (const env of [{ ...valid, DIAGRAM_CACHE_REDIS_PASSWORD: secret }, { ...valid, DIAGRAM_CACHE_REDIS_URL: `redis://:${secret}@evil:1` }, { ...valid, DIAGRAM_CACHE_NAMESPACE: secret.toUpperCase() }]) {
      const cache = createRuntimeCache(env, test, log);
      cache.start();
      expect(cache.status().state).toBe('disabled');
      await cache.close();
    }
    createRuntimeCache(valid, { test: false }, log);
    expect(log).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(new RegExp(`${secret}|${password}|evil`, 'i'));
  });
});
