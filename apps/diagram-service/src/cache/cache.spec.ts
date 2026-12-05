import { BypassReason, createDiagramCache, readThrough, ReadResult, WriteResult } from './cache';
import { CacheResource } from './entry';

const resource: CacheResource = { kind: 'diagram', projectId: '11111111-1111-4111-8111-111111111111', revision: 1 };
const text = (value: unknown) => { if (typeof value !== 'string') throw new Error('not text'); return value; };

function fake(read: ReadResult<string>, write: WriteResult = { outcome: 'stored' }) {
  return { get: jest.fn(async () => read), set: jest.fn(async () => write) };
}

describe('cache-aside composition', () => {
  const run = (cache: ReturnType<typeof fake>, load: () => Promise<string>) => readThrough(cache as never, resource, text, load);

  it('returns a valid hit without loading', async () => {
    const cache = fake({ outcome: 'hit', value: 'cached' });
    const load = jest.fn(async () => 'fresh');
    await expect(run(cache, load)).resolves.toBe('cached');
    expect(load).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });
  it('loads once on a miss and populates; a failed population changes nothing', async () => {
    for (const write of [{ outcome: 'stored' }, { outcome: 'bypass', reason: 'timeout' }, { outcome: 'skipped', reason: 'oversized' }] as WriteResult[]) {
      const cache = fake({ outcome: 'miss' }, write);
      const load = jest.fn(async () => 'fresh');
      await expect(run(cache, load)).resolves.toBe('fresh');
      expect(load).toHaveBeenCalledTimes(1);
      expect(cache.set).toHaveBeenCalledTimes(1);
    }
  });
  it.each<[BypassReason, number]>([['disabled', 0], ['unavailable', 0], ['busy', 0], ['auth', 0], ['timeout', 0], ['invalid', 1], ['oversized', 1], ['error', 1]])('loads once on a %s bypass and writes %i time(s)', async (reason, writes) => {
    const cache = fake({ outcome: 'bypass', reason });
    const load = jest.fn(async () => 'fresh');
    await expect(run(cache, load)).resolves.toBe('fresh');
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.set).toHaveBeenCalledTimes(writes);
  });
  it('propagates the loader failure and stores nothing', async () => {
    for (const read of [{ outcome: 'miss' }, { outcome: 'bypass', reason: 'unavailable' }] as ReadResult<string>[]) {
      const cache = fake(read);
      const failure = new Error('database down');
      await expect(run(cache, () => Promise.reject(failure))).rejects.toBe(failure);
      expect(cache.set).not.toHaveBeenCalled();
    }
  });
});

describe('disabled cache', () => {
  it('answers every operation without a client, and counts it', async () => {
    const cache = createDiagramCache(undefined);
    cache.start();
    await expect(cache.get(resource, text)).resolves.toEqual({ outcome: 'bypass', reason: 'disabled' });
    await expect(cache.set(resource, 'x', text)).resolves.toEqual({ outcome: 'skipped', reason: 'disabled' });
    await expect(cache.del(resource)).resolves.toEqual({ outcome: 'not-executed', reason: 'disabled' });
    await expect(readThrough(cache, resource, text, async () => 'fresh')).resolves.toBe('fresh');
    expect(cache.status()).toEqual({ state: 'disabled', pending: 0, pendingBytes: 0 });
    expect(cache.metrics()).toEqual({ hits: 0, misses: 0, bypasses: 2, timeouts: 0, busy: 0, invalid: 0, oversized: 0, writeFailures: 0, reconnects: 0 });
    cache.stop();
    await cache.close();
    await cache.close();
  });
});
