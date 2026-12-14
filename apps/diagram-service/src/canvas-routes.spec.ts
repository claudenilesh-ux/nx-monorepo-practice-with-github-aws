/**
 * V2.03C-U3 routes (U3.5, U3.6 and the route half of U3.4, U3.8, U3.W2): Clerk's real verifier with a synthetic key
 * pair; authorization and storage are doubles. PostgreSQL behaviour is canvas-store.integration.spec.ts.
 */
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { CANVAS_LIMITS, KAFKA, compileLesson, upgradeToFormat2, type CanvasDocument } from '../../../libs/canvas-core/src';
import { AccessOutcome } from './access-client';
import { canvasDocumentEnabled, canvasWriteFormat } from './activation';
import { authorityRefusal, canvasFingerprint, validateCanvasEnvelope } from './canvas-document';
import { canvasRouter } from './canvas-routes';
import { diagramRouter } from './diagram-routes';
import { assertKnownProjectTables, deleteProjectRows, PROJECT_TABLES } from './project-tables';
import { createApp } from './service';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const origin = 'http://localhost:3000';
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin, jwtKey: pair.publicKey };
const now = Math.floor(Date.now() / 1000);
function token(sub: string) {
  const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' }, { iss: 'https://example.clerk.accounts.dev', sub, sid: 'sess_1', azp: origin, iat: now - 5, nbf: now - 5, exp: now + 600, v: 2 }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return `Bearer ${input}.${sign('RSA-SHA256', Buffer.from(input), pair.privateKey).toString('base64url')}`;
}
const authorization = token('user_abc123');
const projectId = randomUUID();
const versionId = randomUUID();
const updatedAt = new Date('2026-12-08T10:00:00.123Z');
const steps: string[] = [];
const resolve = jest.fn<Promise<AccessOutcome>, [unknown]>();
const store = { load: jest.fn(), save: jest.fn(), createVersion: jest.fn(), listVersions: jest.fn(), getVersion: jest.fn(), restore: jest.fn() };
const diagrams = { load: jest.fn(), save: jest.fn(), createVersion: jest.fn(), listVersions: jest.fn(), getVersion: jest.fn(), restore: jest.fn() };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;

function kafka(): CanvasDocument {
  const { steps: lessonSteps, ...board } = KAFKA, c = compileLesson({ key: 'kafka', header: { board }, steps: lessonSteps });
  if (!c.ok) throw new Error('fixture did not compile');
  return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
}
const valid = (document: unknown = kafka()) => ({ operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, document });
const CANVAS = `/api/projects/${projectId}/canvas`;
const meta = { id: versionId, versionNumber: 3, sourceRevision: 7, name: 'Before', kind: 'CANVAS', createdBy: 'user_abc123', createdAt: updatedAt };
/** What the pg driver adapter raises for a trigger's RAISE ... USING ERRCODE (Prisma P2010). */
const raised = (code: string) => Object.assign(new Error('Raw query failed'), { code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: code } } } });

beforeAll(async () => {
  const app = createApp(async () => undefined);
  app.use(diagramRouter({ clerk, resolve, store: diagrams }));
  app.use(canvasRouter({ clerk, resolve, store }));
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => {
  steps.length = 0;
  jest.spyOn(console, 'error').mockReset().mockImplementation(() => undefined);
  resolve.mockReset().mockImplementation(async () => { steps.push('authorize'); return { outcome: 'ALLOWED', role: 'OWNER' }; });
  for (const f of Object.values(store)) f.mockReset();
  store.load.mockResolvedValue({ schemaVersion: 1, revision: 0, document: { format: 1, elements: [], frames: [], lessons: [] }, updatedAt: null, authority: { state: 'NEW', writable: true } });
  store.save.mockImplementation(async () => { steps.push('save'); return { outcome: 'SAVED', revision: 1, updatedAt }; });
});

async function call(method: string, body?: unknown, { path = CANVAS, headers = {} as Record<string, string> } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { authorization, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, json: text.startsWith('{') ? JSON.parse(text) : undefined, text, cache: response.headers.get('cache-control') };
}

describe('GET canvas', () => {
  it('returns the document and the write authority with READ, never cached; a Viewer reads', async () => {
    resolve.mockResolvedValue({ outcome: 'ALLOWED', role: 'VIEWER' });
    const result = await call('GET');
    expect([result.status, result.cache]).toEqual([200, 'no-store']);
    expect(result.json).toEqual({ schemaVersion: 1, revision: 0, document: { format: 1, elements: [], frames: [], lessons: [] }, updatedAt: null, authority: { state: 'NEW', writable: true } });
    expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'READ' });
  });
  it('never sends the identity floor or migration source, maps deletion to 404 and hides storage failures', async () => {
    store.load.mockResolvedValueOnce({ schemaVersion: 1, revision: 2, document: kafka(), updatedAt, authority: { state: 'CANVAS', writable: true }, identity: { v: 1, lessons: [] }, migratedFrom: {} })
      .mockResolvedValueOnce({ outcome: 'DELETED' }).mockRejectedValueOnce(new Error('postgresql://u:secret@h/db SELECT'));
    expect(Object.keys((await call('GET')).json).sort()).toEqual(['authority', 'document', 'revision', 'schemaVersion', 'updatedAt']);
    expect([(await call('GET')).status, (await call('GET')).status]).toEqual([404, 503]);
    expect(JSON.stringify((console.error as jest.Mock).mock.calls)).not.toMatch(/secret|SELECT/);
  });
});

describe('PUT canvas', () => {
  it('checks the envelope, authorizes WRITE, then parses the document, then saves the canonical text', async () => {
    const body = valid();
    const result = await call('PUT', body);
    expect([result.status, result.json]).toEqual([200, { operationId: body.operationId, revision: 1, updatedAt: updatedAt.toISOString() }]);
    expect(steps).toEqual(['authorize', 'save']);
    const [project, actor, request, document, text, hash] = store.save.mock.calls[0];
    expect([project, actor, request.operationId, request.expectedRevision]).toEqual([projectId, 'user_abc123', body.operationId, 0]);
    expect(text).toBe(JSON.stringify(document));
    expect(hash).toBe(canvasFingerprint('user_abc123', projectId, request, text));
  });
  it('fingerprints the canonical text: reordered keys and whitespace replay, a different document does not (U3.4)', async () => {
    const body = valid();
    const reordered = { document: Object.fromEntries(Object.entries(body.document as object).reverse()), schemaVersion: 1, expectedRevision: 0, operationId: body.operationId };
    await call('PUT', body);
    await call('PUT', JSON.stringify(reordered, null, 2));
    const changed = kafka(); changed.elements[0].x += 1;
    await call('PUT', { ...body, document: changed });
    const hashes = store.save.mock.calls.map((c) => c[5]);
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[2]).not.toBe(hashes[0]);
  });
  it('refuses a bad envelope with 400 before authorization', async () => {
    for (const bad of [{ ...valid(), schemaVersion: 3 }, { ...valid(), schemaVersion: '1' }, { ...valid(), extra: 1 }, { ...valid(), operationId: randomUUID().toUpperCase() }, { ...valid(), expectedRevision: -1 }, '{"operationId":', '[]']) {
      const refused = await call('PUT', bad);
      expect([refused.status, refused.json.error.code, refused.json.error.reason]).toEqual([400, 'VALIDATION_ERROR', 'INVALID_REQUEST']);
    }
    expect(steps).toEqual([]);
  });
  it('parses the document only after authorization: an outsider never costs a full parse (U3.5, U3.6)', async () => {
    resolve.mockResolvedValue({ outcome: 'NOT_FOUND' });
    const bad = kafka(); (bad.elements[0] as { kind?: string }).kind = 'x';
    expect((await call('PUT', valid(bad))).status).toBe(404);
    resolve.mockImplementation(async () => { steps.push('authorize'); return { outcome: 'ALLOWED', role: 'EDITOR' }; });
    const refused = await call('PUT', valid(bad));
    expect([refused.status, refused.json.error]).toEqual([422, { code: 'CANVAS_INVALID', message: expect.any(String), reason: 'UNKNOWN_FIELD', at: 'elements[0].kind' }]);
    expect(steps).toEqual(['authorize']);
    const twice = kafka(); twice.elements.push({ ...twice.elements[0] }); // the connection rules themselves are canvas-core's (U1)
    expect((await call('PUT', valid(twice))).json.error).toMatchObject({ code: 'CANVAS_INVALID', reason: 'DUPLICATE_ID' });
    expect((await call('PUT', valid({ ...kafka(), format: 3 }))).status).toBe(503);
    expect((await call('PUT', valid({ ...kafka(), format: 2 }))).json.error).toMatchObject({ code: 'CANVAS_INVALID', reason: 'INVALID_DOCUMENT', at: 'format' });
    expect(store.save).not.toHaveBeenCalled();
  });
  it.each<[AccessOutcome, number, string]>([
    [{ outcome: 'FORBIDDEN' }, 403, 'FORBIDDEN'], [{ outcome: 'NOT_FOUND' }, 404, 'PROJECT_NOT_FOUND'], [{ outcome: 'UNAVAILABLE' }, 503, 'ACCESS_UNAVAILABLE'],
  ])('a Viewer or outsider never reaches storage: %j', async (outcome, status, code) => {
    resolve.mockResolvedValue(outcome);
    const result = await call('PUT', valid());
    expect([result.status, result.json.error.code]).toEqual([status, code]);
    expect(store.save).not.toHaveBeenCalled();
  });
  it.each<[unknown, number, Record<string, unknown>]>([
    [{ outcome: 'REVISION_CONFLICT', currentRevision: 4 }, 409, { code: 'REVISION_CONFLICT', currentRevision: 4 }],
    [{ outcome: 'IDEMPOTENCY_KEY_REUSED' }, 409, { code: 'IDEMPOTENCY_KEY_REUSED' }],
    [{ outcome: 'READ_ONLY', state: 'FROZEN' }, 409, { code: 'CANVAS_READ_ONLY', state: 'FROZEN' }],
    [{ outcome: 'REFUSED', reason: 'IDENTITY_REGRESSION', at: 'lessons[0].next' }, 422, { code: 'CANVAS_INVALID', reason: 'IDENTITY_REGRESSION', at: 'lessons[0].next' }],
    [{ outcome: 'DELETED' }, 404, { code: 'PROJECT_NOT_FOUND' }],
  ])('maps store outcome %j', async (outcome, status, error) => {
    store.save.mockResolvedValue(outcome);
    const result = await call('PUT', valid());
    expect([result.status, result.json.error]).toEqual([status, { ...error, message: expect.any(String) }]);
  });
  it('answers the write-authority triggers as refusals, not outages (U3.W2 backstop)', async () => {
    for (const [code, status, answer] of [['UC002', 409, 'CANVAS_READ_ONLY'], ['UC004', 409, 'CANVAS_READ_ONLY'], ['UC003', 404, 'PROJECT_NOT_FOUND'], ['23505', 503, 'CANVAS_UNAVAILABLE']] as const) {
      store.save.mockRejectedValueOnce(raised(code));
      const result = await call('PUT', valid());
      expect([result.status, result.json.error.code]).toEqual([status, answer]);
    }
    // a legacy store refused by the trigger: LEGACY_READ_ONLY on the existing diagram route
    diagrams.save.mockRejectedValueOnce(raised('UC001'));
    const legacy = await call('PUT', { operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, snapshot: { nodes: [], edges: [] } }, { path: `/api/projects/${projectId}/diagram` });
    expect([legacy.status, legacy.json.error.code]).toEqual([409, 'LEGACY_READ_ONLY']);
  });
  it('limits the whole request body to 4 MiB (413), accepts exactly the limit, and needs a session before reading it', async () => {
    const tooLarge = await call('PUT', JSON.stringify(valid()).padEnd(CANVAS_LIMITS.bytes + 1));
    expect([tooLarge.status, tooLarge.json.error.code]).toEqual([413, 'PAYLOAD_TOO_LARGE']);
    const body = JSON.stringify(valid()), extra = Buffer.byteLength(body) - body.length; // the fixture has multi-byte characters
    const atLimit = body.padEnd(CANVAS_LIMITS.bytes - extra);
    expect(Buffer.byteLength(atLimit)).toBe(CANVAS_LIMITS.bytes);
    expect((await call('PUT', atLimit)).status).toBe(200);
    const anonymous = await call('PUT', 'x'.repeat(CANVAS_LIMITS.bytes + 1), { headers: { authorization: '' } });
    expect([anonymous.status, anonymous.json.error.code]).toEqual([401, 'UNAUTHORIZED']);
    expect(steps).toEqual(['authorize', 'save']);
  });
});

describe('canvas versions', () => {
  const op = (expectedRevision = 7) => ({ operationId: randomUUID(), expectedRevision });
  it('creates (201, with kind), lists newest first and reads one with its document; Viewers read, never write', async () => {
    store.createVersion.mockResolvedValue({ outcome: 'CREATED', version: meta });
    store.listVersions.mockResolvedValue([meta, { ...meta, id: randomUUID(), versionNumber: 2, kind: 'LEGACY_ARCHITECTURE' }]);
    store.getVersion.mockResolvedValue({ ...meta, schemaVersion: 1, document: kafka() });
    const created = await call('POST', { ...op(), name: '  Before  ' }, { path: `${CANVAS}/versions` });
    expect([created.status, created.json]).toEqual([201, { ...meta, createdAt: updatedAt.toISOString() }]);
    expect(store.createVersion.mock.calls[0][2].name).toBe('Before');
    expect((await call('GET', undefined, { path: `${CANVAS}/versions` })).json.versions.map((v: { kind: string }) => v.kind)).toEqual(['CANVAS', 'LEGACY_ARCHITECTURE']);
    expect((await call('GET', undefined, { path: `${CANVAS}/versions/${versionId.toUpperCase()}` })).json.document.format).toBe(1);
    expect(store.getVersion).toHaveBeenCalledWith(projectId, versionId);
    resolve.mockResolvedValue({ outcome: 'FORBIDDEN' });
    expect((await call('POST', { ...op(), name: 'x' }, { path: `${CANVAS}/versions` })).status).toBe(403);
    expect((await call('POST', op(), { path: `${CANVAS}/versions/${versionId}/restore` })).status).toBe(403);
    expect(store.createVersion).toHaveBeenCalledTimes(1);
    expect(store.restore).not.toHaveBeenCalled();
  });
  it.each<[unknown, number, string]>([
    [{ outcome: 'VERSION_LIMIT_REACHED' }, 409, 'VERSION_LIMIT_REACHED'], [{ outcome: 'CANVAS_NOT_SAVED' }, 409, 'CANVAS_NOT_SAVED'],
    [{ outcome: 'READ_ONLY', state: 'MAINTENANCE' }, 409, 'CANVAS_READ_ONLY'], [{ outcome: 'IDEMPOTENCY_KEY_REUSED' }, 409, 'IDEMPOTENCY_KEY_REUSED'],
  ])('maps version creation outcome %j', async (outcome, status, code) => {
    store.createVersion.mockResolvedValue(outcome);
    const result = await call('POST', { ...op(), name: 'v' }, { path: `${CANVAS}/versions` });
    expect([result.status, result.json.error.code]).toEqual([status, code]);
  });
  it('restores: answers what an architecture restore removed, exactly as the receipt replays it (U3.8)', async () => {
    store.restore.mockResolvedValue({ outcome: 'SAVED', revision: 8, updatedAt, removed: ['e9x'] });
    const body = op();
    const result = await call('POST', body, { path: `${CANVAS}/versions/${versionId}/restore` });
    expect([result.status, result.json]).toEqual([200, { operationId: body.operationId, revision: 8, updatedAt: updatedAt.toISOString(), removed: ['e9x'] }]);
    store.restore.mockResolvedValue({ outcome: 'SAVED', revision: 9, updatedAt });
    expect('removed' in (await call('POST', op(), { path: `${CANVAS}/versions/${versionId}/restore` })).json).toBe(false);
    store.restore.mockResolvedValue({ outcome: 'REFUSED', reason: 'PROTECTED_REFERENCE', at: 'elements[4]' });
    expect((await call('POST', op(), { path: `${CANVAS}/versions/${versionId}/restore` })).json.error).toMatchObject({ code: 'CANVAS_INVALID', reason: 'PROTECTED_REFERENCE' });
    store.restore.mockResolvedValue({ outcome: 'VERSION_NOT_FOUND' });
    expect((await call('POST', op(), { path: `${CANVAS}/versions/${versionId}/restore` })).status).toBe(404);
    expect((await call('POST', op(), { path: `${CANVAS}/versions/nope/restore` })).status).toBe(400);
  });
});

describe('U3 helpers', () => {
  it('the flag only mounts on exactly 1 (default off, anything else stops startup)', () => {
    expect([undefined, '', '0'].map((v) => canvasDocumentEnabled({ ARCHLOOM_CANVAS_DOCUMENT: v }))).toEqual([false, false, false]);
    expect(canvasDocumentEnabled({ ARCHLOOM_CANVAS_DOCUMENT: '1' })).toBe(true);
    for (const v of ['true', 'yes', ' 1']) expect(() => canvasDocumentEnabled({ ARCHLOOM_CANVAS_DOCUMENT: v })).toThrow('Invalid ARCHLOOM_CANVAS_DOCUMENT');
  });
  it('maps only the trigger SQLSTATEs, from the driver adapter error shape', () => {
    expect(['UC001', 'UC002', 'UC003', 'UC004', 'UC005', '42501'].map((c) => authorityRefusal(raised(c))))
      .toEqual(['LEGACY_READ_ONLY', 'CANVAS_READ_ONLY', 'PROJECT_NOT_FOUND', 'CANVAS_READ_ONLY', undefined, undefined]);
    expect([authorityRefusal(new Error('UC001')), authorityRefusal(undefined), authorityRefusal({ code: 'UC001' })]).toEqual([undefined, undefined, undefined]);
  });
  it('the envelope keeps the document unparsed and accepts the boundary revisions only', () => {
    const body = valid({ anything: true });
    expect(validateCanvasEnvelope(body)).toEqual({ operationId: body.operationId, expectedRevision: 0, schemaVersion: 1, document: { anything: true } });
    expect(validateCanvasEnvelope({ ...body, expectedRevision: 2147483646 })?.expectedRevision).toBe(2147483646);
    for (const r of [2147483647, 1.5, '1', -0.5]) expect(validateCanvasEnvelope({ ...body, expectedRevision: r })).toBeUndefined();
  });
  it('the deletion list covers the canvas tables, children first, and a worker stops on a table it does not know (U3.W5)', async () => {
    expect(PROJECT_TABLES.indexOf('CanvasVersion')).toBeLessThan(PROJECT_TABLES.indexOf('CanvasDocument'));
    expect(PROJECT_TABLES.indexOf('CanvasSaveOperation')).toBeLessThan(PROJECT_TABLES.indexOf('CanvasDocument'));
    expect(PROJECT_TABLES.at(-1)).toBe('CanvasWriteAuthority');
    const sql: string[] = [];
    const tx = { $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => { sql.push(String(s.join('?')) + JSON.stringify(v)); return Promise.resolve(1); } };
    const counts = await deleteProjectRows(tx as never, projectId);
    expect(Object.keys(counts)).toEqual([...PROJECT_TABLES]);
    const known = [...PROJECT_TABLES, 'DiagramDeletionTombstone'].map((table) => ({ table }));
    await expect(assertKnownProjectTables({ $queryRaw: async () => known } as never)).resolves.toBeUndefined();
    await expect(assertKnownProjectTables({ $queryRaw: async () => [...known, { table: 'CanvasComment' }] } as never)).rejects.toThrow('UNKNOWN_PROJECT_TABLE');
    // a database before the canvas migration: every listed table and the tombstone must exist
    for (const gone of ['CanvasVersion', 'DiagramDeletionTombstone']) {
      await expect(assertKnownProjectTables({ $queryRaw: async () => known.filter((r) => r.table !== gone) } as never)).rejects.toThrow('MISSING_PROJECT_TABLE');
    }
  });
});

describe('C2a.3 write formats (contract rev 3 §9.1-§9.3)', () => {
  const kafka2 = () => { const up = upgradeToFormat2(kafka()); if (!up.ok) throw new Error('fixture did not upgrade'); return up.document; };
  it('T-M4-9 the write format: unset is 1; exactly "1" or "2"; anything else stops startup', () => {
    expect([canvasWriteFormat({}), canvasWriteFormat({ DIAGRAM_CANVAS_WRITE_FORMAT: '1' }), canvasWriteFormat({ DIAGRAM_CANVAS_WRITE_FORMAT: '2' })]).toEqual([1, 1, 2]);
    for (const v of ['', ' 2', '2 ', '02', '3', '0', 'two', '1.0']) expect(() => canvasWriteFormat({ DIAGRAM_CANVAS_WRITE_FORMAT: v })).toThrow('Invalid DIAGRAM_CANVAS_WRITE_FORMAT');
  });
  it('PUT envelope 2 hands the store a format-2 document, its canonical text and a hash over schemaVersion 2', async () => {
    const body = { ...valid(kafka2()), schemaVersion: 2 };
    expect((await call('PUT', body)).status).toBe(200);
    const [, , request, document, text, hash] = store.save.mock.calls[0];
    expect([request.schemaVersion, document.format, text]).toEqual([2, 2, JSON.stringify(document)]);
    expect(hash).toBe(canvasFingerprint('user_abc123', projectId, { ...request, schemaVersion: 2 }, text));
    expect(hash).not.toBe(canvasFingerprint('user_abc123', projectId, { ...request, schemaVersion: 1 }, text));
  });
  it('T-M4-5 precedence of the route steps 1-6: size, envelope, authorization, newer format, mismatch', async () => {
    const order: [unknown, number, string, string?][] = [];
    const check = async (body: unknown, status: number, code: string, outcome: AccessOutcome = { outcome: 'ALLOWED', role: 'OWNER' }) => {
      resolve.mockReset().mockImplementation(async () => { steps.push('authorize'); return outcome; });
      steps.length = 0;
      const r = await call('PUT', body);
      order.push([status, r.status, r.json.error.code, steps.join()]);
      expect([r.status, r.json.error.code]).toEqual([status, code]);
    };
    const forbidden: AccessOutcome = { outcome: 'FORBIDDEN' };
    await check(JSON.stringify({ ...valid(), schemaVersion: 3 }).padEnd(CANVAS_LIMITS.bytes + 1), 413, 'PAYLOAD_TOO_LARGE', forbidden); // 1 before 2, 3
    await check({ ...valid({ ...kafka(), format: 3 }), schemaVersion: 3 }, 400, 'VALIDATION_ERROR', forbidden);                   // 2 before 3, 4
    await check(valid({ ...kafka(), format: 3 }), 403, 'FORBIDDEN', forbidden);                                                     // 3 before 4
    await check({ ...valid({ ...kafka(), format: 3 }), schemaVersion: 2 }, 503, 'CANVAS_UNAVAILABLE');                              // 4 before 5
    await check({ ...valid(kafka2()), schemaVersion: 1 }, 422, 'CANVAS_INVALID');                                                    // 5
    expect(order.map((o) => o[3])).toEqual(['', '', 'authorize', 'authorize', 'authorize']);
    expect(store.save).not.toHaveBeenCalled();
  });
  it.each<[string, number]>([['FORMAT_OUTDATED', 1], ['FORMAT_NOT_ENABLED', 2], ['FORMAT_DOWNGRADE', 1]])(
    'a format refusal (%s) is CANVAS_READ_ONLY with state MAINTENANCE and its reason, for saves and restores', async (reason, format) => {
      const outcome = { outcome: 'READ_ONLY', state: 'MAINTENANCE', reason };
      store.save.mockResolvedValue(outcome); store.restore.mockResolvedValue(outcome);
      const saved = await call('PUT', format === 2 ? { ...valid(kafka2()), schemaVersion: 2 } : valid());
      const restored = await call('POST', { operationId: randomUUID(), expectedRevision: 1 }, { path: `${CANVAS}/versions/${versionId}/restore` });
      for (const r of [saved, restored]) expect([r.status, r.json.error]).toEqual([409, { code: 'CANVAS_READ_ONLY', message: expect.any(String), state: 'MAINTENANCE', reason }]);
    });
  it('GET returns the store\'s format and schemaVersion as they are (format 2, or a format-2 row read-only after a rollback)', async () => {
    const doc = kafka2();
    store.load.mockResolvedValueOnce({ schemaVersion: 2, revision: 3, document: doc, updatedAt, authority: { state: 'MAINTENANCE', writable: false } });
    const r = await call('GET');
    expect([r.json.schemaVersion, r.json.document.format, r.json.authority]).toEqual([2, 2, { state: 'MAINTENANCE', writable: false }]);
  });
});
