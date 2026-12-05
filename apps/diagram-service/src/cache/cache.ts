import type { RuntimeConfig } from '../config';
import { CacheState, CacheTransport, CommandFailure, createCacheTransport } from './client';
import { CacheConfig, CacheConfigError, loadCacheConfig } from './config';
import { CacheResource, cacheKey, decodeEntry, encodeEntry, EntryFailure, expiryMs, MAX_TTL_MS, Validator } from './entry';

export type BypassReason = CommandFailure | EntryFailure | 'disabled';
export type ReadResult<T> = { outcome: 'hit'; value: T } | { outcome: 'miss' } | { outcome: 'bypass'; reason: BypassReason };
export type WriteResult = { outcome: 'stored' } | { outcome: 'skipped'; reason: EntryFailure | 'disabled' } | { outcome: 'bypass'; reason: CommandFailure };
/** `uncertain` means the DEL may or may not have run; only `deleted` confirms it. */
export type DeleteResult = { outcome: 'deleted'; removed: boolean } | { outcome: 'not-executed'; reason: CommandFailure | 'invalid' | 'disabled' } | { outcome: 'uncertain'; reason: CommandFailure };

const KNOWN_DOWN: readonly BypassReason[] = ['disabled', 'unavailable', 'busy', 'auth', 'timeout'];

/**
 * Feature 13A.02 R7, R12: the only cache surface the application sees: typed GET, expiring SET and exact-key DEL.
 * No method throws. Without a configuration there is no Redis client at all.
 */
export function createDiagramCache(config?: CacheConfig, log: (message: string) => void = console.log) {
  const transport: CacheTransport | undefined = config && createCacheTransport(config, log);
  const counters = { hits: 0, misses: 0, bypasses: 0, timeouts: 0, busy: 0, invalid: 0, oversized: 0, writeFailures: 0 };
  const count = (reason: BypassReason) => {
    if (reason === 'timeout') counters.timeouts++;
    else if (reason === 'busy' || reason === 'invalid' || reason === 'oversized') counters[reason]++;
  };
  const keyOf = (resource: CacheResource) => config && cacheKey(config.environment, config.namespace, resource);
  const bypass = (reason: BypassReason) => { counters.bypasses++; count(reason); return { outcome: 'bypass', reason } as const; };
  const skipped = (reason: EntryFailure | 'disabled') => { count(reason); return { outcome: 'skipped', reason } as const; };

  return {
    start: (): void => transport?.start(),
    stop: (): void => transport?.stop(),
    close: async (): Promise<void> => transport?.close(),
    status: (): { state: CacheState; pending: number; pendingBytes: number; failure?: 'auth' | 'mismatch' } => {
      if (!transport) return { state: 'disabled', pending: 0, pendingBytes: 0 };
      const { state, pending, pendingBytes, failure } = transport.status();
      return { state, pending, pendingBytes, failure };
    },
    /** Process-local counters with a fixed set of names; no keys or identities. */
    metrics: () => ({ ...counters, reconnects: transport?.status().reconnects ?? 0 }),
    async get<T>(resource: CacheResource, validate: Validator<T>): Promise<ReadResult<T>> {
      if (!transport) return bypass('disabled');
      const key = keyOf(resource);
      if (!key) return bypass('invalid');
      const reply = await transport.get(key);
      if (reply.ok === false) return bypass(reply.reason);
      if (reply.value === null) { counters.misses++; return { outcome: 'miss' }; }
      const entry = decodeEntry(resource, reply.value, validate);
      if (entry.ok === false) return bypass(entry.reason);
      counters.hits++;
      return { outcome: 'hit', value: entry.value };
    },
    /** Always expires. Hits never extend the lifetime. */
    async set<T>(resource: CacheResource, payload: T, validate: Validator<T>, ttlMs: number = MAX_TTL_MS[resource.kind]): Promise<WriteResult> {
      if (!transport) return skipped('disabled');
      const key = keyOf(resource);
      const ttl = expiryMs(resource.kind, ttlMs);
      if (!key || ttl === undefined) return skipped('invalid');
      const entry = encodeEntry(resource, payload, validate);
      if (entry.ok === false) return skipped(entry.reason);
      const reply = await transport.set(key, entry.text, ttl);
      if (reply.ok === false) {
        counters.writeFailures++;
        count(reply.reason);
        return { outcome: 'bypass', reason: reply.reason };
      }
      return { outcome: 'stored' };
    },
    async del(resource: CacheResource): Promise<DeleteResult> {
      if (!transport) return { outcome: 'not-executed', reason: 'disabled' };
      const key = keyOf(resource);
      if (!key) { count('invalid'); return { outcome: 'not-executed', reason: 'invalid' }; }
      const reply = await transport.del(key);
      if (reply.ok === false) {
        count(reply.reason);
        return { outcome: reply.uncertain ? 'uncertain' : 'not-executed', reason: reply.reason };
      }
      return { outcome: 'deleted', removed: reply.value === 1 };
    },
  };
}

export type DiagramCache = ReturnType<typeof createDiagramCache>;

/**
 * R11: cache-aside. The loader is authoritative: it runs once on anything but a valid hit and its errors propagate.
 * Population is skipped when the cache just proved slow or unavailable, and its failure never changes the result.
 */
export async function readThrough<T>(cache: Pick<DiagramCache, 'get' | 'set'>, resource: CacheResource, validate: Validator<T>, load: () => Promise<T>): Promise<T> {
  const read = await cache.get(resource, validate);
  if (read.outcome === 'hit') return read.value;
  const value = await load();
  if (read.outcome === 'miss' || !KNOWN_DOWN.includes(read.reason)) await cache.set(resource, value, validate);
  return value;
}

/** R13: the cache is optional. A refused configuration leaves it off, with a diagnostic that names only the variable. */
export function createRuntimeCache(env: NodeJS.ProcessEnv, runtime: Pick<RuntimeConfig, 'test'>, log: (message: string) => void = console.log): DiagramCache {
  try {
    return createDiagramCache(loadCacheConfig(env, runtime), log);
  } catch (error) {
    log(error instanceof CacheConfigError ? `${error.message}; cache disabled` : 'diagram-cache could not be created; cache disabled');
    return createDiagramCache(undefined, log);
  }
}
