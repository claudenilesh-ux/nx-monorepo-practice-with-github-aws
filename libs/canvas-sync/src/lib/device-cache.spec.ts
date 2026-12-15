import { DeviceCache, type AsyncBackend } from './device-cache';

function backend(initial: Record<string, string> = {}) {
  const disk = new Map(Object.entries(initial));
  let fail = false;
  const calls: string[] = [];
  const api: AsyncBackend = {
    getItem: async (k) => disk.get(k) ?? null,
    getAllKeys: async () => [...disk.keys()],
    setItem: async (k, v) => { calls.push(`set ${k}=${v}`); if (fail) throw new Error('disk full'); disk.set(k, v); },
    removeItem: async (k) => { calls.push(`rm ${k}`); if (fail) throw new Error('disk full'); disk.delete(k); },
  };
  return { api, disk, calls, setFail: (f: boolean) => { fail = f; } };
}

describe('DeviceCache', () => {
  it('hydrates only the given prefixes and reads synchronously', async () => {
    const b = backend({ 'archloom.v3.canvas-draft:u1:p1': 'A', 'other:x': 'B' });
    const cache = await DeviceCache.hydrate(b.api, ['archloom.v3.canvas-draft:']);
    expect(cache.getItem('archloom.v3.canvas-draft:u1:p1')).toBe('A');
    expect(cache.getItem('other:x')).toBeNull();
  });

  it('writes in order, coalescing to the newest value', async () => {
    const b = backend();
    const cache = await DeviceCache.hydrate(b.api, []);
    cache.setItem('k', '1'); cache.setItem('k', '2'); cache.removeItem('j'); cache.setItem('k', '3');
    expect(cache.getItem('k')).toBe('3');
    expect(await cache.flush()).toBe(true);
    expect(b.disk.get('k')).toBe('3');
    expect(b.calls.filter((c) => c.startsWith('set k'))).toEqual(['set k=3']);
  });

  it('keeps a failed write dirty, reports it, and stores it on the next flush', async () => {
    const b = backend(); const errors: unknown[] = [];
    const cache = await DeviceCache.hydrate(b.api, [], (e) => errors.push(e));
    b.setFail(true);
    cache.setItem('draft', 'mine');
    expect(await cache.flush()).toBe(false);
    expect(errors.length).toBeGreaterThan(0);
    expect(cache.getItem('draft')).toBe('mine'); // nothing lost in memory
    expect(cache.pending).toBe(1);
    b.setFail(false);
    expect(await cache.flush()).toBe(true);
    expect(b.disk.get('draft')).toBe('mine');
  });

  it('a removal reaches the backend', async () => {
    const b = backend({ 'd:1': 'x' });
    const cache = await DeviceCache.hydrate(b.api, ['d:']);
    cache.removeItem('d:1');
    await cache.flush();
    expect(b.disk.has('d:1')).toBe(false);
  });
});
