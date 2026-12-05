import { CacheEnvironment, NAMESPACE_PATTERN } from './config';

/** Feature 13A.02 R8-R10: keys, envelope and expiry. Callers name a resource, never a Redis key. */
export type CacheResource =
  | { kind: 'diagram'; projectId: string; revision: number }
  | { kind: 'version'; projectId: string; versionId: string };

/** Returns the typed payload or throws. Applied before storing and again to everything read back. */
export type Validator<T> = (value: unknown) => T;

export const MAX_ENTRY_BYTES = 1_048_576;
export const MAX_TTL_MS = Object.freeze({ diagram: 60_000, version: 300_000 });
const ENVELOPE_VERSION = 1;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid = (value: unknown) => typeof value === 'string' && UUID.test(value);

/** The identity fields of a valid resource, in envelope order; undefined for anything else. */
function identity(resource: CacheResource): [string, string | number][] | undefined {
  if (!isUuid(resource.projectId)) return undefined;
  if (resource.kind === 'diagram') {
    // Revision 0 is the empty, never-saved diagram: not cached.
    return Number.isSafeInteger(resource.revision) && resource.revision > 0 ? [['projectId', resource.projectId], ['revision', resource.revision]] : undefined;
  }
  return resource.kind === 'version' && isUuid(resource.versionId) ? [['projectId', resource.projectId], ['versionId', resource.versionId]] : undefined;
}

export function cacheKey(environment: CacheEnvironment, namespace: string, resource: CacheResource): string | undefined {
  const fields = identity(resource);
  if (environment !== 'test' || !NAMESPACE_PATTERN.test(namespace) || !fields) return undefined;
  return ['archloom:cache:v1', environment, namespace, resource.kind, ...fields.map(([, value]) => value)].join(':');
}

/** JSON.stringify silently drops or rewrites what JSON cannot hold; refuse it instead. */
function jsonOnly(this: Record<string, unknown>, key: string, value: unknown) {
  const raw = this[key];
  const ok = raw === null || typeof raw === 'string' || typeof raw === 'boolean' || (typeof raw === 'number' && Number.isFinite(raw))
    || (typeof raw === 'object' && raw === value && (Array.isArray(raw) || Object.getPrototypeOf(raw) === Object.prototype || Object.getPrototypeOf(raw) === null));
  if (!ok) throw new Error('unsupported value');
  return value;
}

export type EntryFailure = 'invalid' | 'oversized';

export function encodeEntry<T>(resource: CacheResource, payload: unknown, validate: Validator<T>): { ok: true; text: string } | { ok: false; reason: EntryFailure } {
  const fields = identity(resource);
  if (!fields) return { ok: false, reason: 'invalid' };
  let text: string;
  try {
    text = JSON.stringify({ v: ENVELOPE_VERSION, kind: resource.kind, ...Object.fromEntries(fields), payload: validate(payload) }, jsonOnly);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  return Buffer.byteLength(text, 'utf8') > MAX_ENTRY_BYTES ? { ok: false, reason: 'oversized' } : { ok: true, text };
}

export function decodeEntry<T>(resource: CacheResource, text: string, validate: Validator<T>): { ok: true; value: T } | { ok: false; reason: EntryFailure } {
  if (Buffer.byteLength(text, 'utf8') > MAX_ENTRY_BYTES) return { ok: false, reason: 'oversized' };
  const fields = identity(resource);
  try {
    const entry: unknown = JSON.parse(text);
    if (!fields || !entry || typeof entry !== 'object') return { ok: false, reason: 'invalid' };
    const record = entry as Record<string, unknown>;
    const expected: [string, unknown][] = [['v', ENVELOPE_VERSION], ['kind', resource.kind], ...fields];
    if (Object.keys(record).length !== expected.length + 1 || record['payload'] === undefined || expected.some(([name, value]) => record[name] !== value)) {
      return { ok: false, reason: 'invalid' };
    }
    return { ok: true, value: validate(record['payload']) };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

/** A positive whole number of milliseconds up to the kind's maximum, shortened by up to 20%. Undefined if refused. */
export function expiryMs(kind: CacheResource['kind'], requested: number = MAX_TTL_MS[kind], random: () => number = Math.random): number | undefined {
  if (!Number.isInteger(requested) || requested < 1 || requested > MAX_TTL_MS[kind]) return undefined;
  return requested - Math.floor(random() * requested * 0.2);
}
