/** @jest-environment node */
import { DiagramApi, REQUEST_DEADLINE_MS, diagramOrigin } from '../src/app/editor/diagram-api';

const projectId = '11111111-1111-4111-8111-111111111111';
const operationId = '22222222-2222-4222-8222-222222222222';
const origin = 'http://localhost:3913';
const updatedAt = '2026-12-03T10:00:00.000Z';
const empty = { nodes: [], edges: [] };
const request = { operationId, expectedRevision: 4, schemaVersion: 1, snapshot: empty };
const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const answer = (status: number, body?: unknown) => jest.spyOn(global, 'fetch').mockResolvedValue(reply(status, body));
const api = (token: () => Promise<string | null> = async () => 'session') => new DiagramApi(origin, token);
const live = () => new AbortController().signal;
const env = { ...process.env };
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); process.env = { ...env }; });

describe('diagramOrigin', () => {
  const enable = (patch: Record<string, string | undefined> = {}) => Object.assign(process.env, { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_DIAGRAM_API_URL: origin, NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' }, patch);
  it('is off by default and on only for the complete isolated configuration', () => {
    delete process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE;
    expect(diagramOrigin()).toBeNull();
    enable(); expect(diagramOrigin()).toBe(origin);
  });
  it.each([
    ['another switch value', { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'true' }],
    ['a live Clerk key', { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_x' }],
    ['the development Project Service', { NEXT_PUBLIC_API_URL: 'http://localhost:3001' }],
    ['the development Diagram Service', { NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3003' }],
    ['a remote host', { NEXT_PUBLIC_DIAGRAM_API_URL: 'https://diagrams.example.com' }],
    ['a path', { NEXT_PUBLIC_DIAGRAM_API_URL: `${origin}/x` }],
    ['no origin', { NEXT_PUBLIC_DIAGRAM_API_URL: '' }],
    ['one origin for both services', { NEXT_PUBLIC_API_URL: origin }],
  ])('stays off with %s', (_name, patch) => { enable(patch); expect(diagramOrigin()).toBeNull(); });
  // 13.07 R8: the ordinary local-development profile, bound to exactly the development pair.
  const local = { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'local-development', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3003', NEXT_PUBLIC_API_URL: 'http://localhost:3001' };
  it('is on for the complete local development configuration', () => { enable(local); expect(diagramOrigin()).toBe('http://localhost:3003'); });
  it.each([
    ['an isolated Diagram port', { NEXT_PUBLIC_DIAGRAM_API_URL: origin }],
    ['an isolated Project port', { NEXT_PUBLIC_API_URL: 'http://localhost:3911' }],
    ['a live Clerk key', { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_x' }],
    ['https or a remote host', { NEXT_PUBLIC_DIAGRAM_API_URL: 'https://localhost:3003' }],
    ['a cloud Project Service', { NEXT_PUBLIC_API_URL: 'https://api.example.com' }],
    ['another spelling', { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'local' }],
  ])('local profile stays off with %s', (_name, patch) => { enable({ ...local, ...patch }); expect(diagramOrigin()).toBeNull(); });
});

it('rejects invalid origins', () => {
  for (const bad of ['https://localhost:3913', 'http://example.com', `${origin}/`, 'http://a:b@localhost:3913']) expect(() => new DiagramApi(bad, async () => 'x')).toThrow();
});
it('loads with a fresh token and safe request options', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async () => reply(200, { schemaVersion: 1, revision: 0, snapshot: empty, updatedAt: null }));
  const token = jest.fn(async () => 'session');
  const client = api(token);
  expect(await client.load(projectId, live())).toEqual({ revision: 0, snapshot: empty, updatedAt: null });
  await client.load(projectId, live());
  expect(token).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[0][0]).toBe(`${origin}/api/projects/${projectId}/diagram`);
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', headers: { Authorization: 'Bearer session' } });
  expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined();
});
it.each([
  ['an extra field', { schemaVersion: 1, revision: 0, snapshot: empty, updatedAt: null, extra: 1 }],
  ['another schema version', { schemaVersion: 2, revision: 0, snapshot: empty, updatedAt: null }],
  ['a missing timestamp', { schemaVersion: 1, revision: 1, snapshot: empty, updatedAt: null }],
  ['a timestamp at revision 0', { schemaVersion: 1, revision: 0, snapshot: empty, updatedAt }],
  ['a fractional revision', { schemaVersion: 1, revision: 1.5, snapshot: empty, updatedAt }],
  ['an invalid graph', { schemaVersion: 1, revision: 1, snapshot: { nodes: [{ id: 'x' }], edges: [] }, updatedAt }],
])('rejects a loaded diagram with %s', async (_name, body) => {
  answer(200, body);
  await expect(api().load(projectId, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
});
it('accepts only the exact receipt of the submitted operation', async () => {
  const fetchMock = answer(200, { operationId, revision: 5, updatedAt });
  expect(await api().save(projectId, request, live())).toEqual({ operationId, revision: 5, updatedAt });
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(request) });
  for (const body of [{ operationId, revision: 6, updatedAt }, { operationId, revision: 4, updatedAt }, { operationId: projectId, revision: 5, updatedAt }, { operationId, revision: 5, updatedAt: 'now' }, { operationId, revision: 5, updatedAt, more: true }, {}]) {
    answer(200, body);
    await expect(api().save(projectId, request, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  }
});
it.each([
  [400, 'VALIDATION_ERROR'], [401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'], [404, 'PROJECT_NOT_FOUND'], [409, 'IDEMPOTENCY_KEY_REUSED'], [413, 'PAYLOAD_TOO_LARGE'], [503, 'ACCESS_UNAVAILABLE'], [503, 'DIAGRAM_UNAVAILABLE'],
  // V2.03C: a project edited on the canvas now refuses every legacy write; definitive, never an unknown outcome
  [409, 'LEGACY_READ_ONLY'],
])('maps %i %s', async (status, code) => {
  answer(status, { error: { code, message: 'private detail' } });
  await expect(api().save(projectId, request, live())).rejects.toMatchObject({ code, message: code });
});
it('keeps the current revision of a conflict and treats mismatched errors as unknown', async () => {
  answer(409, { error: { code: 'REVISION_CONFLICT', message: 'x', currentRevision: 9 } });
  await expect(api().save(projectId, request, live())).rejects.toMatchObject({ code: 'REVISION_CONFLICT', currentRevision: 9 });
  for (const [status, body] of [[409, { error: { code: 'REVISION_CONFLICT' } }], [500, { error: { code: 'FORBIDDEN' } }], [404, { error: { code: 'toString' } }], [404, undefined], [502, undefined]] as const) {
    answer(status, body);
    await expect(api().save(projectId, request, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  }
});
const rejected = (error: unknown) => ({ error });
it.each<[string, number, unknown]>([
  ['no message', 400, rejected({ code: 'VALIDATION_ERROR' })],
  ['an empty message', 400, rejected({ code: 'VALIDATION_ERROR', message: '' })],
  ['a numeric message', 400, rejected({ code: 'VALIDATION_ERROR', message: 7 })],
  ['no code', 400, rejected({ message: 'x' })],
  ['a numeric code', 400, rejected({ code: 7, message: 'x' })],
  ['an extra error field', 413, rejected({ code: 'PAYLOAD_TOO_LARGE', message: 'x', detail: 'y' })],
  ['an extra envelope field', 403, { error: { code: 'FORBIDDEN', message: 'x' }, status: 403 }],
  ['a text error', 404, rejected('PROJECT_NOT_FOUND')],
  ['a null error', 404, rejected(null)],
  ['no envelope', 404, { code: 'PROJECT_NOT_FOUND', message: 'x' }],
  ['another status than its code', 404, rejected({ code: 'FORBIDDEN', message: 'x' })],
  ['a revision outside a conflict', 409, rejected({ code: 'IDEMPOTENCY_KEY_REUSED', message: 'x', currentRevision: 1 })],
  ['a conflict without a revision', 409, rejected({ code: 'REVISION_CONFLICT', message: 'x' })],
  ['a text revision', 409, rejected({ code: 'REVISION_CONFLICT', message: 'x', currentRevision: '1' })],
  ['a negative revision', 409, rejected({ code: 'REVISION_CONFLICT', message: 'x', currentRevision: -1 })],
  ['a fractional revision', 409, rejected({ code: 'REVISION_CONFLICT', message: 'x', currentRevision: 1.5 })],
  ['an oversized revision', 409, rejected({ code: 'REVISION_CONFLICT', message: 'x', currentRevision: 2_147_483_648 })],
])('treats an error with %s as unknown', async (_name, status, body) => {
  answer(status, body);
  await expect(api().save(projectId, request, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
});
it.each([undefined, {}, { error: { code: 'FORBIDDEN' } }])('ends the session on any 401, also with the body %j', async body => {
  answer(401, body);
  await expect(api().load(projectId, live())).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
});
it('never retries and never fetches without a token', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('offline'));
  await expect(api().save(projectId, request, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await expect(api(async () => null).load(projectId, live())).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  await expect(api(async () => { throw new Error('clerk offline'); }).load(projectId, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it.each(['token', 'request', 'body'])('applies one deadline when the %s never settles', async stage => {
  jest.useFakeTimers();
  const never = () => new Promise<never>(() => undefined);
  jest.spyOn(global, 'fetch').mockImplementation(async () => stage === 'request' ? never() : { status: 200, json: never } as unknown as Response);
  const result = expect(api(stage === 'token' ? never : undefined).load(projectId, live())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  await jest.advanceTimersByTimeAsync(REQUEST_DEADLINE_MS);
  await result;
});
it('does not send a request whose caller gave up while the token was loading', async () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  let finish!: (token: string) => void;
  const controller = new AbortController();
  const result = expect(api(() => new Promise(resolve => { finish = resolve; })).save(projectId, request, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort(); finish('late');
  await result;
  await new Promise(resolve => setTimeout(resolve));
  expect(fetchMock).not.toHaveBeenCalled();
});

/* Feature 13.06 history endpoints. */
const vid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const meta = (n: number) => ({ id: vid(900 + n), versionNumber: n, sourceRevision: 1, name: `v${n}`, createdBy: 'user_a', createdAt: '2026-12-04T10:00:00.000Z' });
describe('DiagramApi history', () => {
  it('accepts only a newest-first list within the cap', async () => {
    answer(200, { versions: [meta(2), meta(1)] });
    await expect(api().listVersions(projectId, new AbortController().signal)).resolves.toEqual([meta(2), meta(1)]);
    jest.restoreAllMocks(); answer(200, { versions: [meta(1), meta(2)] });
    await expect(api().listVersions(projectId, new AbortController().signal)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
  it('requires 201 and the requested name and revision for a creation', async () => {
    const request = { operationId: vid(1), expectedRevision: 1, name: 'v1' };
    answer(201, meta(1));
    await expect(api().createVersion(projectId, request, new AbortController().signal)).resolves.toEqual(meta(1));
    jest.restoreAllMocks(); answer(200, meta(1));
    await expect(api().createVersion(projectId, request, new AbortController().signal)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
  it('maps the version error contract', async () => {
    answer(404, { error: { code: 'VERSION_NOT_FOUND', message: 'Version not found' } });
    await expect(api().getVersion(projectId, vid(901), new AbortController().signal)).rejects.toMatchObject({ code: 'VERSION_NOT_FOUND' });
  });
});
