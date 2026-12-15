/** Shared response-contract helpers of the persistence clients (moved from next-app editor/diagram-api and diagram-mapper). */
export const REQUEST_DEADLINE_MS = 15_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** A plain object with exactly these fields, or null. */
export function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(record, key)) ? record : null;
}

/** The request deadline signal; AbortSignal.timeout where the runtime has it (browsers), a timer otherwise (Hermes). */
export function deadline(ms = REQUEST_DEADLINE_MS): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** Synchronous key-value storage the stores keep drafts and memory in (browser localStorage, or DeviceCache on native). */
export interface Local { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
