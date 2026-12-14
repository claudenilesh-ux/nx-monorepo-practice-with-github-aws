import { runInThisContext } from 'node:vm';
import { DEFAULT, EMPTY_DOCUMENT } from '@nx-learning/canvas-core';
import { BoardApiError } from '../src/app/ui-v2/board-api';
import { CanvasApi } from '../src/app/ui-v2/canvas-api';

// V2.03C-U5 G2: the client of the U3 /canvas routes. Anything that is not exactly the contract is UNAVAILABLE, so a
// broken or hostile answer can never open an empty writable canvas.
Object.assign(globalThis, runInThisContext('({ Response, Headers, Request })'));
const P = '11111111-1111-4111-8111-111111111111';
const V = '22222222-2222-4222-8222-222222222222';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const api = new CanvasApi('http://diagram', async () => 'token');
let reply: Response;
beforeEach(() => { global.fetch = jest.fn(async () => reply) as typeof fetch; });
const code = async (call: Promise<unknown>) => { try { await call; return 'OK'; } catch (e) { return e instanceof BoardApiError ? e.code : String(e); } };
const loaded = (over: Record<string, unknown> = {}) => ({ schemaVersion: 1, revision: 2, document: { ...EMPTY_DOCUMENT }, updatedAt: '2026-12-01T00:00:00.000Z', authority: { state: 'CANVAS', writable: true }, ...over });
const meta = { id: V, versionNumber: 1, sourceRevision: 2, name: 'v1', kind: 'CANVAS', createdBy: 'u', createdAt: '2026-12-01T00:00:00.000Z' };

describe('load', () => {
  it('accepts the contract and sends the token, no cookies', async () => {
    reply = json(loaded());
    await expect(api.load(P)).resolves.toMatchObject({ revision: 2, authority: { state: 'CANVAS', writable: true } });
    const [url, init] = jest.mocked(fetch).mock.calls[0];
    expect(url).toBe(`http://diagram/api/projects/${P}/canvas`);
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'error', headers: { Authorization: 'Bearer token' } });
  });
  it.each([
    ['an extra field', loaded({ extra: 1 })],
    ['another schema version', loaded({ schemaVersion: 2 })],
    ['FROZEN claimed writable', loaded({ authority: { state: 'FROZEN', writable: true } })],
    ['CANVAS claimed read only', loaded({ authority: { state: 'CANVAS', writable: false } })],
    ['an unknown state', loaded({ authority: { state: 'OPEN', writable: true } })],
    ['no authority', loaded({ authority: undefined })],
    ['revision 0 with a time', loaded({ revision: 0 })],
    ['revision 0 with content', loaded({ revision: 0, updatedAt: null, document: { ...EMPTY_DOCUMENT, elements: [{ ...DEFAULT, id: 'r', type: 'rect', seed: 1, x: 0, y: 0, w: 10, h: 10 }] } })],
    ['a negative revision', loaded({ revision: -1 })],
    ['not JSON', 'nope'],
  ])('%s is UNAVAILABLE', async (_name, body) => {
    reply = typeof body === 'string' ? new Response(body, { status: 200 }) : json(body);
    expect(await code(api.load(P))).toBe('UNAVAILABLE');
  });
  it('a newer document format is UNSUPPORTED_FORMAT', async () => {
    reply = json(loaded({ document: { format: 99, elements: [], frames: [], lessons: [] } }));
    expect(await code(api.load(P))).toBe('UNSUPPORTED_FORMAT');
  });
  it.each([
    [401, { error: { code: 'UNAUTHORIZED' } }, 'UNAUTHORIZED'],
    [403, { error: { code: 'FORBIDDEN' } }, 'FORBIDDEN'],
    [404, { error: { code: 'PROJECT_NOT_FOUND' } }, 'PROJECT_NOT_FOUND'],
    [503, { error: { code: 'ACCESS_UNAVAILABLE' } }, 'UNAVAILABLE'],
    [403, { error: { code: 'PROJECT_NOT_FOUND' } }, 'UNAVAILABLE'], // code and status disagree
    [500, 'oops', 'UNAVAILABLE'],
  ])('HTTP %i %j → %s', async (status, body, expected) => {
    reply = typeof body === 'string' ? new Response(body, { status }) : json(body, status);
    expect(await code(api.load(P))).toBe(expected);
  });
  it('no token: UNAUTHORIZED without a request; a network failure: UNAVAILABLE', async () => {
    expect(await code(new CanvasApi('http://diagram', async () => null).load(P))).toBe('UNAUTHORIZED');
    expect(fetch).not.toHaveBeenCalled();
    jest.mocked(fetch).mockRejectedValueOnce(new TypeError('down'));
    expect(await code(api.load(P))).toBe('UNAVAILABLE');
  });
});

describe('save', () => {
  const request = { operationId: '33333333-3333-4333-8333-333333333333', expectedRevision: 2, document: '{"format":1,"elements":[],"frames":[],"lessons":[]}' };
  it('sends the envelope with the canonical text as is', async () => {
    reply = json({ operationId: request.operationId, revision: 3, updatedAt: '2026-12-01T00:00:00.000Z' });
    await expect(api.save(P, request)).resolves.toEqual({ revision: 3 });
    const body = JSON.parse(String(jest.mocked(fetch).mock.calls[0][1]?.body));
    expect(body).toEqual({ operationId: request.operationId, expectedRevision: 2, schemaVersion: 1, document: JSON.parse(request.document) });
  });
  it.each([
    ['another operation', { operationId: V, revision: 3, updatedAt: 'x' }],
    ['a revision that skips', { operationId: '33333333-3333-4333-8333-333333333333', revision: 5, updatedAt: 'x' }],
  ])('an answer for %s is UNAVAILABLE (outcome unknown)', async (_n, body) => {
    reply = json(body);
    expect(await code(api.save(P, request))).toBe('UNAVAILABLE');
  });
  it.each([
    [409, { error: { code: 'REVISION_CONFLICT', currentRevision: 9 } }, 'REVISION_CONFLICT'],
    [409, { error: { code: 'REVISION_CONFLICT' } }, 'UNAVAILABLE'],
    [409, { error: { code: 'CANVAS_READ_ONLY', state: 'FROZEN' } }, 'READ_ONLY'],
    [409, { error: { code: 'LEGACY_READ_ONLY' } }, 'READ_ONLY'],
    [409, { error: { code: 'IDEMPOTENCY_KEY_REUSED' } }, 'IDEMPOTENCY_KEY_REUSED'],
    [413, { error: { code: 'PAYLOAD_TOO_LARGE' } }, 'PAYLOAD_TOO_LARGE'],
    [422, { error: { code: 'CANVAS_INVALID', reason: 'DANGLING_EDGE', at: 'elements[1]' } }, 'VALIDATION_ERROR'],
    [503, { error: { code: 'CANVAS_UNAVAILABLE' } }, 'UNAVAILABLE'],
  ])('HTTP %i %j → %s', async (status, body, expected) => {
    reply = json(body, status);
    expect(await code(api.save(P, request))).toBe(expected);
  });
  it('carries the conflict revision and the refusal reason', async () => {
    reply = json({ error: { code: 'REVISION_CONFLICT', currentRevision: 9 } }, 409);
    await expect(api.save(P, request)).rejects.toMatchObject({ currentRevision: 9 });
    reply = json({ error: { code: 'CANVAS_READ_ONLY', state: 'MAINTENANCE' } }, 409);
    await expect(api.save(P, request)).rejects.toMatchObject({ reason: 'MAINTENANCE' });
    reply = json({ error: { code: 'CANVAS_INVALID', reason: 'DANGLING_EDGE', at: 'elements[1]' } }, 422);
    await expect(api.save(P, request)).rejects.toMatchObject({ reason: 'DANGLING_EDGE at elements[1]' });
  });
});

describe('versions and restore', () => {
  it('lists versions; one malformed entry fails the list', async () => {
    reply = json({ versions: [meta, { ...meta, kind: 'LEGACY_ARCHITECTURE' }] });
    await expect(api.versions(P)).resolves.toHaveLength(2);
    reply = json({ versions: [meta, { ...meta, kind: 'OTHER' }] });
    expect(await code(api.versions(P))).toBe('UNAVAILABLE');
  });
  it('a version answer for another id is UNAVAILABLE', async () => {
    reply = json({ ...meta, schemaVersion: 1, document: EMPTY_DOCUMENT });
    await expect(api.version(P, V)).resolves.toMatchObject({ id: V });
    reply = json({ ...meta, id: '44444444-4444-4444-8444-444444444444', schemaVersion: 1, document: EMPTY_DOCUMENT });
    expect(await code(api.version(P, V))).toBe('UNAVAILABLE');
  });
  it('create expects 201; restore checks operation and revision and passes removed ids', async () => {
    reply = json(meta, 201);
    await expect(api.createVersion(P, { operationId: V, expectedRevision: 2, name: 'v1' })).resolves.toMatchObject({ id: V });
    reply = json(meta, 200);
    expect(await code(api.createVersion(P, { operationId: V, expectedRevision: 2, name: 'v1' }))).toBe('UNAVAILABLE');
    reply = json({ error: { code: 'VERSION_LIMIT_REACHED' } }, 409);
    expect(await code(api.createVersion(P, { operationId: V, expectedRevision: 2, name: 'v1' }))).toBe('VERSION_LIMIT_REACHED');
    const op = '55555555-5555-4555-8555-555555555555';
    reply = json({ operationId: op, revision: 3, updatedAt: 'x', removed: ['n1'] });
    await expect(api.restore(P, V, { operationId: op, expectedRevision: 2 })).resolves.toEqual({ revision: 3, removed: ['n1'] });
    expect(jest.mocked(fetch).mock.calls.at(-1)?.[0]).toBe(`http://diagram/api/projects/${P}/canvas/versions/${V}/restore`);
    reply = json({ operationId: op, revision: 4, updatedAt: 'x' });
    expect(await code(api.restore(P, V, { operationId: op, expectedRevision: 2 }))).toBe('UNAVAILABLE');
    reply = json({ error: { code: 'VERSION_NOT_FOUND' } }, 404);
    expect(await code(api.restore(P, V, { operationId: op, expectedRevision: 2 }))).toBe('VERSION_NOT_FOUND');
  });
});

// C2a.4 (contract §9.2, §9.6, A-17.1, A-17.2): formats 1 and 2, server-authoritative; schemaVersion = document.format;
// the save envelope takes the format of the text the session wrote, so a format-2 canvas is never sent as format 1.
describe('C2a.4 formats', () => {
  const EMPTY2 = { format: 2, elements: [], frames: [], lessons: [] };
  const save = { operationId: '33333333-3333-4333-8333-333333333333', expectedRevision: 2 };
  it('loads format 2 as format 2 (schemaVersion 2, canonical format-2 text)', async () => {
    reply = json(loaded({ schemaVersion: 2, document: EMPTY2 }));
    const got = await api.load(P);
    expect(got).toMatchObject({ schemaVersion: 2, document: { format: 2 }, authority: { writable: true } });
    expect(got.text).toBe(JSON.stringify(EMPTY2));
    reply = json(loaded());
    await expect(api.load(P)).resolves.toMatchObject({ schemaVersion: 1, document: { format: 1 } });
  });
  it.each([
    ['schemaVersion 1 with a format-2 document', loaded({ document: EMPTY2 }), 'UNAVAILABLE'],
    ['schemaVersion 2 with a format-1 document', loaded({ schemaVersion: 2 }), 'UNAVAILABLE'],
    ['schemaVersion 3 with a format-3 document', loaded({ schemaVersion: 3, document: { ...EMPTY2, format: 3 } }), 'UNSUPPORTED_FORMAT'],
    ['schemaVersion "2"', loaded({ schemaVersion: '2', document: EMPTY2 }), 'UNAVAILABLE'],
    ['a malformed format-2 document', loaded({ schemaVersion: 2, document: { ...EMPTY2, extra: 1 } }), 'UNSUPPORTED_FORMAT'],
  ])('%s → %s', async (_n, body, expected) => {
    reply = json(body);
    expect(await code(api.load(P))).toBe(expected);
  });
  it('R > W (MAINTENANCE format 2) and A-17.1 (ambiguous format 1 at W = 2) load read only, not UNAVAILABLE', async () => {
    reply = json(loaded({ schemaVersion: 2, document: EMPTY2, authority: { state: 'MAINTENANCE', writable: false } }));
    await expect(api.load(P)).resolves.toMatchObject({ schemaVersion: 2, authority: { state: 'MAINTENANCE', writable: false } });
    reply = json(loaded({ authority: { state: 'MAINTENANCE', writable: false } }));
    await expect(api.load(P)).resolves.toMatchObject({ schemaVersion: 1, authority: { state: 'MAINTENANCE', writable: false } });
  });
  it('the envelope schemaVersion is the format of the text: 2 for format 2, 1 for format 1', async () => {
    for (const [format, document] of [[2, JSON.stringify(EMPTY2)], [1, '{"format":1,"elements":[],"frames":[],"lessons":[]}']] as const) {
      jest.mocked(fetch).mockClear();
      reply = json({ operationId: save.operationId, revision: 3, updatedAt: '2026-12-01T00:00:00.000Z' });
      await api.save(P, { ...save, document });
      expect(JSON.parse(String(jest.mocked(fetch).mock.calls[0][1]?.body))).toMatchObject({ schemaVersion: format, document: { format } });
    }
  });
  it('a text that is not a canvas of format 1 or 2 is refused locally and never sent', async () => {
    for (const document of ['{"format":3,"elements":[]}', '{"elements":[],"format":2}', 'null']) {
      jest.mocked(fetch).mockClear();
      expect(await code(api.save(P, { ...save, document }))).toBe('VALIDATION_ERROR');
      expect(fetch).not.toHaveBeenCalled();
    }
  });
  it.each(['FORMAT_OUTDATED', 'FORMAT_NOT_ENABLED', 'FORMAT_DOWNGRADE', 'UPGRADE_AMBIGUOUS'])('a %s refusal is READ_ONLY (MAINTENANCE): writes stop, no retry', async (reason) => {
    reply = json({ error: { code: 'CANVAS_READ_ONLY', message: 'x', state: 'MAINTENANCE', reason } }, 409);
    await expect(api.save(P, { ...save, document: JSON.stringify(EMPTY2) })).rejects.toMatchObject({ code: 'READ_ONLY', reason: 'MAINTENANCE' });
  });
  it('version details of format 1 and 2 are accepted in their own format; a mismatch is UNAVAILABLE', async () => {
    reply = json({ ...meta, schemaVersion: 2, document: EMPTY2 });
    await expect(api.version(P, V)).resolves.toMatchObject({ document: { format: 2 } });
    reply = json({ ...meta, schemaVersion: 1, document: EMPTY2 });
    expect(await code(api.version(P, V))).toBe('UNAVAILABLE');
  });
});
