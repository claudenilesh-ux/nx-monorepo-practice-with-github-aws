/**
 * 13.07a / 13.07b x V2.03C: both deadline fixes (access, existence) against the unified canvas persistence and the
 * deletion lifecycle on the isolated test database. Real transport, real canvas store and routes, Clerk's real verifier
 * with a synthetic key pair; only the Project Service is a loopback double. Runs only with RUN_DATABASE_TESTS=1 and the
 * cleanup URL. Synthetic random project IDs only.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { EXISTS_PATH, RESOLVE_PATH } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { KAFKA, compileLesson, type CanvasDocument } from '../../../libs/canvas-core/src';
import { resolveDiagramAccess } from './access-client';
import { canvasRouter } from './canvas-routes';
import { createCanvasStore } from './canvas-store';
import { PrismaClient } from './generated/client';
import { projectExistence, reconcileMissingProject } from './reconciliation';
import { createApp } from './service';
import { CLEANUP_TEST_ROLE, TEST_DATABASE, TEST_ROLE, validateCleanupTarget, validateRuntimeTarget } from './target';

const enabled = process.env.RUN_DATABASE_TESTS === '1' && !!process.env.DIAGRAM_CLEANUP_DATABASE_URL;
const API = { database: TEST_DATABASE, role: TEST_ROLE }, CLEANUP = { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE };
const pair = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const svc = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const origin = 'http://localhost:3000';
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin, jwtKey: pair.publicKey };
const now = Math.floor(Date.now() / 1000);
const user = 'user_integ1';
const bearer = (() => {
  const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' }, { iss: 'https://example.clerk.accounts.dev', sub: user, sid: 'sess_1', azp: origin, iat: now - 5, nbf: now - 5, exp: now + 600, v: 2 }]
    .map((p) => Buffer.from(JSON.stringify(p)).toString('base64url')).join('.');
  return `Bearer ${input}.${sign('RSA-SHA256', Buffer.from(input), pair.privateKey).toString('base64url')}`;
})();
function kafka(): CanvasDocument {
  const { steps, ...board } = KAFKA, c = compileLesson({ key: 'kafka', header: { board }, steps });
  if (!c.ok) throw new Error('fixture');
  return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
}

// Project Service double: mode decides each answer; tracks requests and server-side closure
let mode: 'allow' | 'stall' | 'missing' | 'late-missing' = 'allow';
let requests = 0; const live = new Set<ServerResponse>();
const ps = createServer((req: IncomingMessage, res: ServerResponse) => {
  requests++; live.add(res); res.on('close', () => live.delete(res));
  const chunks: Buffer[] = []; req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    const send = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (mode === 'stall') { res.writeHead(200); res.write('{'); return; }
    if (req.url === EXISTS_PATH) {
      if (mode === 'missing') send({ projectId: body.projectId, exists: false });
      else if (mode === 'late-missing') setTimeout(() => send({ projectId: body.projectId, exists: false }), 2600);
      else send({ projectId: body.projectId, exists: true });
    } else send({ ...body, role: 'OWNER', allowed: true });
  });
});

(enabled ? describe : describe.skip)('deadline fixes x unified canvas persistence and deletion (integration)', () => {
  let api: PrismaClient, cleanupDb: PrismaClient, base: string, psUrl: string;
  let app: ReturnType<ReturnType<typeof createApp>['listen']>;
  const until = async (done: () => boolean, ms: number) => { for (const end = Date.now() + ms; !done() && Date.now() < end;) await new Promise((r) => setTimeout(r, 25)); };
  const rows = async (p: string) => (await cleanupDb.$queryRaw<{ d: number; v: number; o: number; a: number; t: number }[]>`
    SELECT (SELECT count(*)::int FROM "CanvasDocument" WHERE "projectId" = ${p}::uuid) d, (SELECT count(*)::int FROM "CanvasVersion" WHERE "projectId" = ${p}::uuid) v,
           (SELECT count(*)::int FROM "CanvasSaveOperation" WHERE "projectId" = ${p}::uuid) o, (SELECT count(*)::int FROM "CanvasWriteAuthority" WHERE "projectId" = ${p}::uuid) a,
           (SELECT count(*)::int FROM "DiagramDeletionTombstone" WHERE "projectId" = ${p}::uuid) t`)[0];
  const exists = (p: string) => projectExistence(p, { url: psUrl, key: svc.privateKey as never, keyId: 'k' });
  const put = (p: string, expectedRevision: number) => fetch(`${base}/api/projects/${p}/canvas`, {
    method: 'PUT', headers: { authorization: bearer, origin, 'content-type': 'application/json' },
    body: JSON.stringify({ operationId: randomUUID(), expectedRevision, schemaVersion: 1, document: kafka() }),
  });

  beforeAll(async () => {
    const apiUrl = process.env.DIAGRAM_DATABASE_URL ?? '', cleanupUrl = process.env.DIAGRAM_CLEANUP_DATABASE_URL ?? '';
    validateRuntimeTarget(apiUrl, true, process.env); validateCleanupTarget(cleanupUrl, process.env);
    const c = (url: string) => new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 2000, query_timeout: 3000, statement_timeout: 3000 }) });
    api = c(apiUrl); cleanupDb = c(cleanupUrl);
    await new Promise<void>((r) => ps.listen(0, '127.0.0.1', r));
    psUrl = `http://127.0.0.1:${(ps.address() as AddressInfo).port}${RESOLVE_PATH}`;
    const resolve = (request: never) => resolveDiagramAccess(request, { url: psUrl, key: svc.privateKey as never, keyId: 'k' });
    const e = createApp(async () => undefined);
    e.use(canvasRouter({ clerk, resolve, store: createCanvasStore(api, API) }));
    app = await new Promise((r) => { const l = e.listen(0, '127.0.0.1', () => r(l)); });
    base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
  });
  afterAll(async () => { app.closeAllConnections(); app.close(); ps.closeAllConnections(); ps.close(); await api.$disconnect(); await cleanupDb.$disconnect(); });
  beforeEach(() => { requests = 0; mode = 'allow'; jest.spyOn(console, 'error').mockImplementation(() => undefined); });

  it('13.07a x canvas: a stalled access answer refuses PUT /canvas at the deadline, writes nothing and closes the request; then a healthy answer saves', async () => {
    const p = randomUUID();
    mode = 'stall';
    const t = Date.now(), r = await put(p, 0), ms = Date.now() - t;
    expect(r.status).toBe(503);
    expect(ms).toBeGreaterThanOrEqual(1900); expect(ms).toBeLessThan(4500);
    await until(() => live.size === 0, 3000);
    expect([requests, live.size]).toEqual([1, 0]);
    expect(await rows(p)).toMatchObject({ d: 0, a: 0, o: 0 });
    mode = 'allow';
    const ok = await put(p, 0);
    expect(ok.status).toBe(200);
    expect(await rows(p)).toMatchObject({ d: 1, a: 1, o: 1 }); // NEW -> CANVAS on the first save
  }, 20000);

  it('13.07b x deletion lifecycle: stalled and late MISSING refuse cleanup with canvas rows intact; an exact MISSING deletes every canvas row and blocks later saves', async () => {
    const p = randomUUID();
    expect((await put(p, 0)).status).toBe(200);
    const before = await rows(p);
    expect(before).toMatchObject({ d: 1, a: 1, t: 0 });

    mode = 'stall';
    let t = Date.now();
    expect(await reconcileMissingProject(cleanupDb, CLEANUP, p, exists)).toEqual({ outcome: 'REFUSED', existence: 'UNCERTAIN' });
    const stalledMs = Date.now() - t;
    await until(() => live.size === 0, 3000);
    expect(live.size).toBe(0);
    expect(await rows(p)).toEqual(before);

    mode = 'late-missing';
    t = Date.now();
    expect(await reconcileMissingProject(cleanupDb, CLEANUP, p, exists)).toEqual({ outcome: 'REFUSED', existence: 'UNCERTAIN' });
    const lateMs = Date.now() - t;
    expect(await rows(p)).toEqual(before);

    mode = 'missing';
    expect(await reconcileMissingProject(cleanupDb, CLEANUP, p, exists)).toMatchObject({ outcome: 'DELETED' });
    expect(await rows(p)).toEqual({ d: 0, v: 0, o: 0, a: 0, t: 1 });
    mode = 'allow';
    const after = await put(p, 0);
    expect(stalledMs).toBeLessThan(4500); expect(lateMs).toBeLessThan(4500); // released at the 2 s deadline (load tolerant upper bound)
    expect(after.status).not.toBe(200);
    expect(await rows(p)).toEqual({ d: 0, v: 0, o: 0, a: 0, t: 1 });
    await new Promise((r) => setTimeout(r, 800)); // let the late reply arrive: no unhandled rejection
  }, 30000);
});
