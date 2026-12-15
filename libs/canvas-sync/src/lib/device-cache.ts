import type { Local } from './contract';

/** An asynchronous key-value store (the shape of React Native AsyncStorage). */
export interface AsyncBackend {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

/**
 * Unit 07 amendment 1: the synchronous `Local` the canvas stores need, over an asynchronous backend.
 * - Hydrated: `hydrate` reads every key under the given prefixes once, before any store is built; reads are then
 *   served from memory (a key outside the prefixes reads as absent until this cache writes it).
 * - Durable writes: each change goes to the backend in order, one at a time, always with the key's newest value.
 *   A failed write keeps the key dirty (memory still has the value, so nothing is lost while the app runs) and is
 *   retried by the next change or `flush()`; `onError` lets the host warn that the device copy is behind.
 * - `flush()` (the host calls it when the app goes to the background) resolves true once every change is on disk.
 */
export class DeviceCache implements Local {
  private readonly values = new Map<string, string>();
  private readonly dirty = new Set<string>();
  private queue: Promise<void> = Promise.resolve();

  private constructor(private readonly backend: AsyncBackend, private readonly onError?: (error: unknown) => void) {}

  static async hydrate(backend: AsyncBackend, prefixes: readonly string[], onError?: (error: unknown) => void): Promise<DeviceCache> {
    const cache = new DeviceCache(backend, onError);
    const keys = (await backend.getAllKeys()).filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
    for (const key of keys) {
      const value = await backend.getItem(key);
      if (value !== null) cache.values.set(key, value);
    }
    return cache;
  }

  getItem(key: string): string | null { return this.values.get(key) ?? null; }

  setItem(key: string, value: string): void { this.values.set(key, value); this.persist(key); }

  removeItem(key: string): void { this.values.delete(key); this.persist(key); }

  /** Keys whose newest value is not confirmed on the backend yet. */
  get pending(): number { return this.dirty.size; }

  async flush(): Promise<boolean> {
    for (const key of this.dirty) this.enqueue(key);
    await this.queue;
    return this.dirty.size === 0;
  }

  private persist(key: string) { this.dirty.add(key); this.enqueue(key); }

  private enqueue(key: string) {
    this.queue = this.queue.then(async () => {
      if (!this.dirty.has(key)) return; // an earlier queued write already stored the newest value
      const value = this.values.get(key);
      try {
        await (value === undefined ? this.backend.removeItem(key) : this.backend.setItem(key, value));
        if (this.values.get(key) === value) this.dirty.delete(key); // changed meanwhile: its own queued write follows
      } catch (error) { this.onError?.(error); }
    });
  }
}
