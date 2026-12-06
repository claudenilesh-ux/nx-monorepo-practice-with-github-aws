import { CacheResource, cacheKey, decodeEntry, encodeEntry, expiryMs, MAX_ENTRY_BYTES } from './entry';

const projectId = '11111111-1111-4111-8111-111111111111';
const versionId = '22222222-2222-4222-8222-222222222222';
const diagram: CacheResource = { kind: 'diagram', projectId, revision: 7 };
const version: CacheResource = { kind: 'version', projectId, versionId };
const text = (value: unknown) => { if (typeof value !== 'string') throw new Error('not text'); return value; };
const anything = (value: unknown) => value;
const encoded = (resource: CacheResource, payload: unknown) => { const entry = encodeEntry(resource, payload, anything); if (entry.ok === false) throw new Error(entry.reason); return entry.text; };

describe('cache keys', () => {
  it('builds the two approved formats', () => {
    expect(cacheKey('test', 'ns-1', diagram)).toBe(`archloom:cache:v1:test:ns-1:diagram:${projectId}:7`);
    expect(cacheKey('test', 'ns-1', version)).toBe(`archloom:cache:v1:test:ns-1:version:${projectId}:${versionId}`);
    expect(cacheKey('test', 'n'.repeat(48), version).length).toBeLessThanOrEqual(160);
  });
  it('refuses every other component', () => {
    for (const revision of [0, -1, 1.5, NaN, Infinity, 2 ** 53, '7' as unknown as number]) expect(cacheKey('test', 'ns', { ...diagram, revision })).toBeUndefined();
    for (const id of ['', 'x', projectId.toUpperCase().replace(/1/g, 'A'), `${projectId}:*`, `{${projectId}}`]) {
      expect(cacheKey('test', 'ns', { ...diagram, projectId: id })).toBeUndefined();
      expect(cacheKey('test', 'ns', { ...version, versionId: id })).toBeUndefined();
    }
    for (const namespace of ['', 'a:b', 'A', 'n'.repeat(49)]) expect(cacheKey('test', namespace, diagram)).toBeUndefined();
    expect(cacheKey('production' as 'test', 'ns', diagram)).toBeUndefined();
    expect(cacheKey('test', 'ns', { kind: 'other', projectId } as unknown as CacheResource)).toBeUndefined();
  });
});

describe('cache envelope', () => {
  it('round-trips both resource kinds', () => {
    for (const resource of [diagram, version]) {
      const stored = encoded(resource, { nodes: [{ x: 1.5, label: 'é', n: null, on: true }] });
      expect(JSON.parse(stored)).toMatchObject({ v: 1, kind: resource.kind, projectId });
      expect(decodeEntry(resource, stored, anything)).toEqual({ ok: true, value: { nodes: [{ x: 1.5, label: 'é', n: null, on: true }] } });
    }
  });
  it('validates on the way in and on the way out', () => {
    expect(encodeEntry(diagram, 5, text)).toEqual({ ok: false, reason: 'invalid' });
    expect(decodeEntry(diagram, encoded(diagram, 5), text)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('never turns malformed, foreign or altered data into a hit', () => {
    const good = JSON.parse(encoded(diagram, 'p'));
    const bad = ['', '{', 'null', '7', '"x"', '[]', encoded(version, 'p'), encoded({ ...diagram, revision: 8 }, 'p'), encoded({ ...diagram, projectId: versionId }, 'p'),
      JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, extra: 1 }), JSON.stringify({ ...good, revision: '7' }), JSON.stringify({ ...good, payload: undefined }),
      JSON.stringify({ v: 1, kind: 'diagram', projectId, revision: 7, other: 'p' })];
    for (const value of bad) expect(decodeEntry(diagram, value, anything)).toEqual({ ok: false, reason: 'invalid' });
    expect(decodeEntry(version, encoded({ ...version, versionId: projectId }, 'p'), anything)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('refuses payloads JSON would drop or rewrite', () => {
    const cycle: Record<string, unknown> = {};
    cycle['self'] = cycle;
    for (const payload of [undefined, NaN, Infinity, BigInt(1), () => 1, Symbol('s'), { a: undefined }, [undefined], new Array(1), new Date(0), new Map(), { toJSON: () => 1 }, Object.create({ inherited: 1 }), cycle]) {
      expect(encodeEntry(diagram, payload, anything)).toEqual({ ok: false, reason: 'invalid' });
    }
  });
  it('limits the whole envelope to 1 MiB of UTF-8, not string length', () => {
    const overhead = Buffer.byteLength(encoded(diagram, ''));
    const room = MAX_ENTRY_BYTES - overhead;
    const exact = encoded(diagram, 'a'.repeat(room));
    expect(Buffer.byteLength(exact)).toBe(MAX_ENTRY_BYTES);
    expect(decodeEntry(diagram, exact, anything).ok).toBe(true);
    expect(encodeEntry(diagram, 'a'.repeat(room + 1), anything)).toEqual({ ok: false, reason: 'oversized' });
    expect(decodeEntry(diagram, `${exact} `, anything)).toEqual({ ok: false, reason: 'oversized' });
    // Three bytes per character: far fewer than 1 Mi characters is already too large.
    const euros = '€'.repeat(Math.floor(room / 3));
    expect(encodeEntry(diagram, euros, anything).ok).toBe(true);
    expect(encodeEntry(diagram, `${euros}€`, anything)).toEqual({ ok: false, reason: 'oversized' });
    expect(`${euros}€`.length).toBeLessThan(MAX_ENTRY_BYTES / 2);
    // Surrogate pairs: four bytes, two UTF-16 units.
    expect(encodeEntry(diagram, '😀'.repeat(Math.floor(room / 4) + 1), anything)).toEqual({ ok: false, reason: 'oversized' });
  });
});

describe('cache expiry', () => {
  it('jitters downwards by at most 20% and never above the maximum', () => {
    expect(expiryMs('diagram', undefined, () => 0)).toBe(60_000);
    expect(expiryMs('version', undefined, () => 0)).toBe(300_000);
    expect(expiryMs('diagram', undefined, () => 0.9999999)).toBeGreaterThanOrEqual(48_000);
    expect(expiryMs('version', undefined, () => 0.9999999)).toBeGreaterThanOrEqual(240_000);
    for (let i = 0; i < 2000; i++) { const ms = expiryMs('diagram', 1 + (i % 60_000)); expect(Number.isInteger(ms) && ms >= 1 && ms <= 1 + (i % 60_000)).toBe(true); }
    expect(expiryMs('diagram', 1, () => 0.9999999)).toBe(1);
  });
  it('refuses zero, negative, fractional, non-finite and excessive values', () => {
    for (const ms of [0, -1, 1.5, NaN, Infinity, 60_001, '5' as unknown as number]) expect(expiryMs('diagram', ms)).toBeUndefined();
    expect(expiryMs('version', 300_001)).toBeUndefined();
    expect(expiryMs('version', 300_000)).toBeDefined();
  });
});
