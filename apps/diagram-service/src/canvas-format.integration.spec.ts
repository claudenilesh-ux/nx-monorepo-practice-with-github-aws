/**
 * C2a.3 on the isolated test database (contract rev 3 §9-§10, T-M4-2…T-M4-8, T-M5-7): rows of format 1 and 2, the
 * write format W of two service configurations side by side (W = 1 and W = 2 stores on the same database, as before and
 * after activation and after a rollback), the persistence matrix, the precedence of the transaction steps 7-15,
 * idempotency across formats, mixed-format versions and restores, the identity floor, the U5 ambiguous legacy document,
 * atomicity and the immutability of every GET and refused request. Runs only with RUN_DATABASE_TESTS=1 against
 * archloom_diagrams_test after the C2a.2 migration (the same three connections as canvas-store.integration.spec.ts).
 * Synthetic random project IDs only.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import {
  DEFAULT, KAFKA, SAMPLES, compileLesson, connection, placeNode, upgradeToFormat2,
  type AnyCanvasDocument, type Board, type CanvasDocument, type CanvasDocument2, type CanvasElement,
} from '../../../libs/canvas-core/src';
import { canvasFingerprint, canvasRestoreFingerprint, canvasVersionFingerprint, checkCanvasDocument, type CanvasFormat } from './canvas-document';
import { createCanvasStore } from './canvas-store';
import { createDiagramStore } from './diagram-store';
import { PrismaClient } from './generated/client';
import { fingerprint } from './snapshot';
import { ADMIN_ROLE, TEST_DATABASE, TEST_ROLE, validateMigrationTarget, validateRuntimeTarget } from './target';

const enabled = process.env.RUN_DATABASE_TESTS === '1' && !!process.env.DIAGRAM_CLEANUP_DATABASE_URL;
const actor = 'user_synthetic1';
const other = 'user_synthetic2';
const API = { database: TEST_DATABASE, role: TEST_ROLE };

function lesson(key: string, board: Board = KAFKA, firstItemId?: string): CanvasDocument {
  const { steps, ...header } = structuredClone(board);
  if (firstItemId) (steps[0] as { add: { id: string }[] }).add[0].id = firstItemId;
  const c = compileLesson({ key, header: { board: header }, steps });
  if (!c.ok) throw new Error('fixture did not compile');
  return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
}
const up = (doc: CanvasDocument): CanvasDocument2 => {
  const u = upgradeToFormat2(doc);
  if (!u.ok) throw new Error(`fixture did not upgrade: ${JSON.stringify(u)}`);
  return u.document;
};
const one = () => lesson('kafka');
const two = () => up(one());
/** U5: an item named page1 in a three-page lesson shares its owner with page 1's furniture: the upgrade is refused */
const ambiguous = () => lesson('l2', SAMPLES.spotlight as Board, 'page1');
const mine = (id: string, type: 'note' | 'draw'): CanvasElement =>
  ({ ...DEFAULT, id, type, seed: 1, x: 10, y: -300, w: 50, h: 40, ...(type === 'note' ? { text: 'mine' } : { points: [[0, 0], [5, 7]] }) }) as CanvasElement;
const node = (component: string, x: number) => placeNode(component, [x, -800], randomUUID(), DEFAULT) as CanvasElement;
const link = (a: CanvasElement, b: CanvasElement) => ({ ...connection(a, b, randomUUID(), DEFAULT), startPort: 'out', endPort: 'in' }) as CanvasElement;
const checked = (document: AnyCanvasDocument, format: CanvasFormat = document.format as CanvasFormat) => {
  const r = checkCanvasDocument(JSON.parse(JSON.stringify(document)), undefined, format);
  if ('reason' in r) throw new Error(`fixture refused: ${r.reason} ${r.at}`);
  return r;
};

(enabled ? describe : describe.skip)('C2a.3 canvas formats 1 and 2 on the isolated test database', () => {
  const clients: PrismaClient[] = [];
  const client = (url: string) => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 2000, query_timeout: 3000, statement_timeout: 3000 }) });
    clients.push(prisma);
    return prisma;
  };
  let api: PrismaClient, api2: PrismaClient, owner: PrismaClient;
  /** W = 1 (today, and after a rollback) and W = 2 (after activation); w2b: a second W = 2 instance with its own pool */
  let w1: ReturnType<typeof createCanvasStore>, w2: ReturnType<typeof createCanvasStore>, w2b: ReturnType<typeof createCanvasStore>;
  let projectId: string;

  beforeAll(async () => {
    const apiUrl = process.env.DIAGRAM_DATABASE_URL ?? '', ownerUrl = process.env.CANVAS_OWNER_TEST_URL ?? '';
    validateRuntimeTarget(apiUrl, true, process.env);
    validateMigrationTarget(ownerUrl, TEST_DATABASE, process.env); // the administrator, on the isolated test database only
    api = client(apiUrl); api2 = client(apiUrl); owner = client(ownerUrl);
    const [live] = await owner.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`;
    if (live?.db !== TEST_DATABASE || live.role !== ADMIN_ROLE) throw new Error('Unexpected owner connection');
    // C2a.2 must be applied: the widened constraints accept format 2
    const [c] = await owner.$queryRaw<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'CanvasDocument_schemaVersion_check'`;
    if (!c?.def.includes('1, 2')) throw new Error('C2a.2 migration not applied to the isolated test database');
    w1 = createCanvasStore(api, API, 1); w2 = createCanvasStore(api, API, 2); w2b = createCanvasStore(api2, API, 2);
  });
  beforeEach(() => { projectId = randomUUID(); });
  afterAll(async () => { await Promise.all(clients.map((c) => c.$disconnect().catch(() => undefined))); });

  type Store = typeof w1;
  const save = (on: Store, expectedRevision: number, document: AnyCanvasDocument, { by = actor, operationId = randomUUID(), envelope = document.format as CanvasFormat } = {}) => {
    const { document: doc, text } = checked(document, envelope), request = { operationId, expectedRevision, schemaVersion: envelope };
    return on.save(projectId, by, request, doc, text, canvasFingerprint(by, projectId, request, text));
  };
  const version = async (on: Store, expectedRevision: number) => {
    const request = { operationId: randomUUID(), expectedRevision, name: 'checkpoint' };
    const r = await on.createVersion(projectId, actor, request, canvasVersionFingerprint(actor, projectId, request));
    if (r.outcome !== 'CREATED') throw new Error(`version not created: ${r.outcome}`);
    return r.version.id;
  };
  const restore = (on: Store, versionId: string, expectedRevision: number, operationId = randomUUID()) => {
    const request = { operationId, expectedRevision };
    return on.restore(projectId, actor, versionId, request, canvasRestoreFingerprint(actor, projectId, versionId, request));
  };
  const transition = (from: string, to: string) => owner.$executeRaw`SELECT public."canvas_set_authority"(${projectId}::uuid, ${from}, ${to}, 'UNIT_TEST')`;
  /** everything a write could touch, byte for byte: document row, receipts, versions, authority */
  const snapshot = async () => (await owner.$queryRaw<{ doc: string | null; receipts: string | null; versions: string | null; authority: string | null }[]>`
    SELECT (SELECT row_to_json(c)::text FROM "CanvasDocument" c WHERE c."projectId" = ${projectId}::uuid) AS doc,
      (SELECT json_agg(r ORDER BY r."operationId")::text FROM "CanvasSaveOperation" r WHERE r."projectId" = ${projectId}::uuid) AS receipts,
      (SELECT json_agg(v ORDER BY v."versionNumber")::text FROM "CanvasVersion" v WHERE v."projectId" = ${projectId}::uuid) AS versions,
      (SELECT row_to_json(a)::text FROM "CanvasWriteAuthority" a WHERE a."projectId" = ${projectId}::uuid) AS authority`)[0];
  const stored = async () => (await owner.$queryRaw<{ schemaVersion: number; format: number; revision: number; text: string }[]>`
    SELECT "schemaVersion", ("document"->>'format')::int AS "format", "revision", "document"::text AS "text" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`)[0];
  const versionRow = async (id: string) => (await owner.$queryRaw<{ schemaVersion: number; text: string }[]>`
    SELECT "schemaVersion", "document"::text AS "text" FROM "CanvasVersion" WHERE "id" = ${id}::uuid`)[0];
  /** run a refusal or a read and prove it wrote nothing */
  const unchanged = async <T>(work: () => Promise<T>): Promise<T> => {
    const before = await snapshot();
    const result = await work();
    expect(await snapshot()).toEqual(before);
    return result;
  };
  const MAINTENANCE = { state: 'MAINTENANCE', writable: false };

  it('§10 persistence matrix, every cell: GET, old and new client PUT, with nothing written by any read or refusal', async () => {
    // no row: an empty document of format W; the first save of each format creates its own row format
    for (const [on, f] of [[w1, 1], [w2, 2]] as const) {
      const empty = await unchanged(() => on.load(projectId));
      expect(empty).toMatchObject({ schemaVersion: f, revision: 0, document: { format: f, elements: [], frames: [], lessons: [] }, authority: { state: 'NEW', writable: true } });
    }
    expect(await unchanged(() => save(w1, 0, two()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_NOT_ENABLED' });
    expect(await unchanged(() => save(w2, 0, one()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_OUTDATED' });

    // W=1, row 1: works as today
    expect(await save(w1, 0, one())).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await unchanged(() => w1.load(projectId))).toMatchObject({ schemaVersion: 1, revision: 1, document: { format: 1 }, authority: { state: 'CANVAS', writable: true } });
    expect(await unchanged(() => save(w1, 1, two()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_NOT_ENABLED' });

    // W=2, row 1: upgraded in memory (no rewrite), writable; old client refused FORMAT_OUTDATED
    const read = await unchanged(() => w2.load(projectId));
    expect(read).toMatchObject({ schemaVersion: 2, revision: 1, authority: { state: 'CANVAS', writable: true } });
    expect(read).not.toHaveProperty('outcome');
    expect(JSON.stringify((read as { document: unknown }).document)).toBe(JSON.stringify(two()));
    expect(await stored()).toMatchObject({ schemaVersion: 1, format: 1, revision: 1 });
    expect(await unchanged(() => save(w2, 1, one()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_OUTDATED' });
    // new client saves 2: the row becomes 2
    expect(await save(w2, 1, two())).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await stored()).toMatchObject({ schemaVersion: 2, format: 2, revision: 2 });

    // W=2, row 2: writable for the new client, refused for the old one
    expect(await unchanged(() => w2.load(projectId))).toMatchObject({ schemaVersion: 2, document: { format: 2 }, authority: { state: 'CANVAS', writable: true } });
    expect(await unchanged(() => save(w2, 2, one()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_OUTDATED' });
    expect(await save(w2, 2, two())).toMatchObject({ outcome: 'SAVED', revision: 3 });

    // W=1, row 2 (rollback): shown as format 2, read-only MAINTENANCE for the response only; never overwritten
    const rolled = await unchanged(() => w1.load(projectId));
    expect(rolled).toMatchObject({ schemaVersion: 2, revision: 3, document: { format: 2 }, authority: MAINTENANCE });
    expect((await snapshot()).authority).toContain('"state":"CANVAS"'); // the stored authority row is not changed
    expect(await unchanged(() => save(w1, 3, one()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_DOWNGRADE' });
    expect(await unchanged(() => save(w1, 3, two()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_NOT_ENABLED' });
    // return to W=2: writable again
    expect(await save(w2, 3, two())).toMatchObject({ outcome: 'SAVED', revision: 4 });
  });

  it('T-M4-2/T-M4-4 idempotency across formats: committed retries keep their answer after activation and rollback; reuse is refused', async () => {
    const op1 = randomUUID(), doc1 = one();
    const first = await save(w1, 0, doc1, { operationId: op1 });
    expect(first).toMatchObject({ outcome: 'SAVED', revision: 1 });
    // activation: the same format-1 request is answered from its receipt, nothing written (not FORMAT_OUTDATED)
    expect(await unchanged(() => save(w2, 0, doc1, { operationId: op1 }))).toEqual(first);
    // same operation ID, changed content / other format / other actor: refused, nothing written
    const changed = one(); changed.elements[0].x += 1;
    expect(await unchanged(() => save(w2, 0, changed, { operationId: op1 }))).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await unchanged(() => save(w2, 0, up(doc1), { operationId: op1 }))).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await unchanged(() => save(w2, 0, doc1, { operationId: op1, by: other }))).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    // an uncommitted format-1 request after activation leaves no receipt: its retry is refused again, never saved
    const op2 = randomUUID();
    for (let i = 0; i < 2; i++) expect(await unchanged(() => save(w2, 1, doc1, { operationId: op2 }))).toMatchObject({ reason: 'FORMAT_OUTDATED' });
    // a committed format-2 save replays after a rollback to W=1 (receipt before the format gates)
    const op3 = randomUUID(), saved2 = await save(w2, 1, two(), { operationId: op3 });
    expect(saved2).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await unchanged(() => save(w1, 1, two(), { operationId: op3 }))).toEqual(saved2);
    // and the format-1 receipt still replays under W=1 over the format-2 row
    expect(await unchanged(() => save(w1, 0, doc1, { operationId: op1 }))).toEqual(first);
    expect(await stored()).toMatchObject({ revision: 2, schemaVersion: 2 });
  });

  it('T-M4-5 transaction precedence: receipt, authority, format gates, revision, downgrade guard, identity', async () => {
    const op = randomUUID(), base = one();
    const committed = await save(w1, 0, base, { operationId: op });
    // 8 before 9: a stored authority that is no longer writable still answers a committed retry
    await transition('CANVAS', 'MAINTENANCE');
    expect(await unchanged(() => save(w2, 0, base, { operationId: op }))).toEqual(committed);
    // 9 before 10/11: the authority's own refusal (no format reason) comes first
    expect(await unchanged(() => save(w2, 1, base))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE' });
    expect(await unchanged(() => save(w1, 1, two()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE' });
    await transition('MAINTENANCE', 'CANVAS');
    // 10 and 11 before 12: format refusals even with a stale revision (an old writer never enters a conflict loop)
    expect(await unchanged(() => save(w2, 0, base))).toMatchObject({ reason: 'FORMAT_OUTDATED' });
    expect(await unchanged(() => save(w1, 0, two()))).toMatchObject({ reason: 'FORMAT_NOT_ENABLED' });
    // 12 before 13: over a format-2 row, a stale format-1 save at W=1 is a conflict; at the right revision, a downgrade
    const higher = two(); higher.lessons[0].next += 5;
    expect(await save(w2, 1, higher)).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await unchanged(() => save(w1, 1, base))).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 2 });
    expect(await unchanged(() => save(w1, 2, base))).toMatchObject({ reason: 'FORMAT_DOWNGRADE' });
    // 12 before 14: a stale identity regression is a conflict; at the right revision it is refused by the floor
    const regressed = two(); // valid on its own, but its counter is below the floor the last save raised
    expect(await unchanged(() => save(w2, 1, regressed))).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 2 });
    expect(await unchanged(() => save(w2, 2, regressed))).toMatchObject({ outcome: 'REFUSED', reason: 'IDENTITY_REGRESSION', at: 'lessons[0].next' });
  });

  it('write authority comes before the write format: a legacy project stays LEGACY read-only for every format', async () => {
    const diagrams = createDiagramStore(api2, API);
    const request = { operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, snapshot: { nodes: [], edges: [] } };
    expect(await diagrams.save(projectId, actor, request, fingerprint(actor, projectId, request))).toMatchObject({ outcome: 'SAVED' });
    for (const [on, doc] of [[w2, one()], [w2, two()], [w1, one()], [w1, two()]] as const) {
      expect(await unchanged(() => save(on, 0, doc))).toEqual({ outcome: 'READ_ONLY', state: 'LEGACY' });
    }
    expect(await unchanged(() => w2.load(projectId))).toMatchObject({ schemaVersion: 2, revision: 0, authority: { state: 'LEGACY', writable: false } });
  });

  it('identity floor on format 2 (G1, G3): regression and kind changes refused, nothing written', async () => {
    const doc = two(); doc.elements.push(mine('m1x', 'note'));
    expect(await save(w2, 0, doc)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    const kind = two(); kind.elements.push(mine('m1x', 'draw'));
    expect(await unchanged(() => save(w2, 1, kind))).toMatchObject({ outcome: 'REFUSED', reason: 'IDENTITY_CONFLICT' });
    // the floor advanced with the counters: a later lower counter is a regression
    const higher = two(); higher.lessons[0].next += 5;
    expect(await save(w2, 1, higher)).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await unchanged(() => save(w2, 2, two()))).toMatchObject({ outcome: 'REFUSED', reason: 'IDENTITY_REGRESSION' });
  });

  it('versions and restore across formats (§9.4, T-M5-7): stored versions immutable, upgrade then floor, no downgrade', async () => {
    expect(await save(w1, 0, one())).toMatchObject({ revision: 1 });
    const v1 = await version(w1, 1); // a format-1 version
    const v1Row = await versionRow(v1);
    expect(v1Row.schemaVersion).toBe(1);
    const higher = two(); higher.lessons[0].next += 7;
    expect(await save(w2, 1, higher)).toMatchObject({ revision: 2 });
    const v2 = await version(w2, 2); // a format-2 version (copied with its own schemaVersion)
    expect((await versionRow(v2)).schemaVersion).toBe(2);
    // version detail: the stored document with its own stored schemaVersion, for either W
    for (const on of [w1, w2]) {
      expect(await unchanged(() => on.getVersion(projectId, v1))).toMatchObject({ schemaVersion: 1, document: { format: 1 } });
      expect(await unchanged(() => on.getVersion(projectId, v2))).toMatchObject({ schemaVersion: 2, document: { format: 2 } });
    }
    // W=1 (rollback): a format-2 version is not enabled; a format-1 version over the format-2 row is a downgrade
    expect(await unchanged(() => restore(w1, v2, 2))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_NOT_ENABLED' });
    expect(await unchanged(() => restore(w1, v1, 2))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'FORMAT_DOWNGRADE' });
    // the format gate comes before the revision
    expect(await unchanged(() => restore(w1, v1, 0))).toMatchObject({ reason: 'FORMAT_DOWNGRADE' });
    // W=2: the format-1 version is upgraded, its counters raised to the floor, written as format 2
    const op = randomUUID(), restored = await restore(w2, v1, 2, op);
    expect(restored).toMatchObject({ outcome: 'SAVED', revision: 3 });
    const row = await stored();
    expect(row).toMatchObject({ schemaVersion: 2, format: 2, revision: 3 });
    const doc = JSON.parse(row.text) as CanvasDocument2;
    expect(doc.lessons[0].next).toBe(higher.lessons[0].next);
    // no element id is reissued: the restored ids are exactly the version's, all below the raised counter
    expect(doc.elements.map((e) => e.id)).toEqual(one().elements.map((e) => e.id));
    expect(doc.elements.every((e) => !/^kafka:\d+$/.test(e.id) || Number(e.id.split(':')[1]) < doc.lessons[0].next)).toBe(true);
    expect({ ...doc, lessons: [] }).toEqual(JSON.parse(JSON.stringify({ ...two(), lessons: [] })));
    // the version rows never change; a committed restore replays, also after a rollback to W=1
    expect(await versionRow(v1)).toEqual(v1Row);
    expect(await unchanged(() => restore(w1, v1, 2, op))).toEqual(restored);
    // restore of a format-2 version at W=2
    expect(await restore(w2, v2, 3)).toMatchObject({ outcome: 'SAVED', revision: 4 });
  });

  it('a legacy architecture version restores into a format-1 row at W=2 as format 2; at W=1 exactly as today', async () => {
    const a = node('aws-ec2', 100), b = node('postgresql', 400), c = node('aws-s3', 700), ab = link(a, b), bc = link(b, c);
    const doc = one(); doc.elements.push(a, b, c, ab, bc);
    const legacyVersion = async () => (await owner.$queryRaw<{ id: string }[]>`
      INSERT INTO "CanvasVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "document", "schemaVersion", "kind", "legacyVersionId", "createdBy", "createdAt", "operationId", "requestHash")
      VALUES (gen_random_uuid(), ${projectId}::uuid, 1, 1, 'Legacy', ${checked({ format: 1, elements: [a, b, ab], frames: [], lessons: [] }).text}::jsonb, 1,
        'LEGACY_ARCHITECTURE', gen_random_uuid(), ${actor}, now(), gen_random_uuid(), repeat('a', 64)) RETURNING "id"::text AS "id"`)[0].id;
    expect(await save(w1, 0, doc)).toMatchObject({ revision: 1 });
    const legacy = await legacyVersion();
    const atOne = await restore(w1, legacy, 1);
    expect(atOne).toMatchObject({ outcome: 'SAVED', revision: 2, removed: [c.id, bc.id] });
    expect(await stored()).toMatchObject({ schemaVersion: 1, format: 1 });
    const atTwo = await restore(w2, legacy, 2);
    expect(atTwo).toMatchObject({ outcome: 'SAVED', revision: 3 });
    expect(await stored()).toMatchObject({ schemaVersion: 2, format: 2 });
  });

  it('U5 ambiguous legacy document: kept, readable and read-only at W=2, writable again at W=1, never rewritten or emptied', async () => {
    const legacy = ambiguous();
    expect(upgradeToFormat2(legacy)).toMatchObject({ ok: false, reason: 'UPGRADE_AMBIGUOUS' });
    expect(await save(w1, 0, legacy)).toMatchObject({ revision: 1 });
    const v = await version(w1, 1);
    const before = await stored();
    // W=2 GET: the format-1 document as it is, schemaVersion 1 (consistent pair), read-only
    const read = await unchanged(() => w2.load(projectId));
    expect(read).toMatchObject({ schemaVersion: 1, revision: 1, document: { format: 1 }, authority: MAINTENANCE });
    expect(JSON.stringify((read as { document: unknown }).document)).toBe(checked(legacy).text);
    expect(JSON.parse(before.text)).toEqual(JSON.parse(checked(legacy).text));
    // restore at W=2 over the ambiguous row: refused as read-only, nothing written
    expect(await unchanged(() => restore(w2, v, 1))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'UPGRADE_AMBIGUOUS' });
    expect(await unchanged(() => save(w2, 1, legacy))).toMatchObject({ reason: 'FORMAT_OUTDATED' });
    // what GET reports is enforced: no format-2 save or restore replaces the ambiguous row at W=2
    expect(await unchanged(() => save(w2, 1, two()))).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE', reason: 'UPGRADE_AMBIGUOUS' });
    expect(await unchanged(() => save(w2, 0, two()))).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 1 });
    // recovery: at W=1 the project is exactly as before, writable
    expect(await unchanged(() => w1.load(projectId))).toMatchObject({ schemaVersion: 1, authority: { state: 'CANVAS', writable: true } });
    expect(await save(w1, 1, legacy)).toMatchObject({ outcome: 'SAVED', revision: 2 });
    // an ambiguous version restored into a format-2 project at W=2: 422 with the version's path, nothing written
    expect(await save(w1, 2, one())).toMatchObject({ revision: 3 });
    expect(await save(w2, 3, two())).toMatchObject({ revision: 4 });
    expect(await unchanged(() => restore(w2, v, 4))).toMatchObject({ outcome: 'REFUSED', reason: 'UPGRADE_AMBIGUOUS', at: expect.stringMatching(/^version\.lessons\[0\]\.items\[/) });
  });

  it('restore at W=2 is checked by the identity rules: an id of the stored revision cannot come back as another kind', async () => {
    const doc = two(); doc.elements.push(mine('m1x', 'note'));
    expect(await save(w2, 0, doc)).toMatchObject({ revision: 1 });
    const v = await version(w2, 1);
    expect(await save(w2, 1, two())).toMatchObject({ revision: 2 }); // m1x removed
    const reused = two(); reused.elements.push(mine('m1x', 'draw')); // N1: an absent id may be reused
    expect(await save(w2, 2, reused)).toMatchObject({ revision: 3 });
    expect(await unchanged(() => restore(w2, v, 3))).toMatchObject({ outcome: 'REFUSED', reason: 'IDENTITY_CONFLICT' });
  });

  it('stored content the readers refuse fails closed: thrown (unavailable), nothing written', async () => {
    expect(await save(w2, 0, two())).toMatchObject({ revision: 1 });
    // the administrator writes a format-2 row that passes the DB CHECK but not the format-2 reader
    await owner.$executeRaw`UPDATE "CanvasDocument" SET "document" = jsonb_set("document", '{elements,0,bogus}', '1'::jsonb) WHERE "projectId" = ${projectId}::uuid`;
    const before = await snapshot();
    for (const on of [w1, w2]) await expect(on.load(projectId)).rejects.toThrow('Invalid stored canvas');
    await expect(save(w2, 1, two())).rejects.toThrow('Invalid stored canvas');
    expect(await snapshot()).toEqual(before);
  });

  it('T-M4-8 concurrency: two W=2 instances race; one save wins, the other conflicts; revisions and the floor stay consistent', async () => {
    expect(await save(w2, 0, two())).toMatchObject({ revision: 1 });
    const a = two(), b = two(); a.lessons[0].next += 3; b.lessons[0].next += 9;
    const results = await Promise.all([save(w2, 1, a), save(w2b, 1, b)]);
    expect(results.map((r) => r.outcome).sort()).toEqual(['REVISION_CONFLICT', 'SAVED']);
    const winner = results[0].outcome === 'SAVED' ? a : b;
    const row = await stored();
    expect([row.revision, JSON.parse(row.text).lessons[0].next]).toEqual([2, winner.lessons[0].next]);
    const [{ identity }] = await owner.$queryRaw<{ identity: { lessons: [string, number, number][] } }[]>`SELECT "identity" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`;
    expect(identity.lessons).toEqual([['kafka', winner.lessons[0].next, 2]]);
    // a mixed race (a W=1 instance still running beside W=2 during activation): serialized, never a format-1 write over 2
    const v = await version(w2, 2);
    const races = await Promise.all([save(w1, 2, one()), save(w2b, 2, two()), restore(w2, v, 2)]);
    const row2 = await stored();
    expect(row2.schemaVersion).toBe(2);
    expect(races.filter((r) => r.outcome === 'SAVED')).toHaveLength(1);
    expect(races[0].outcome === 'SAVED').toBe(false); // the format-1 save never wins over the format-2 row
  });

  it('T-M4-8 the UPDATE requires the stored format read under the lock: a changed schemaVersion rolls the whole save back', async () => {
    expect(await save(w1, 0, one())).toMatchObject({ revision: 1 });
    const before = await snapshot();
    // a client whose transactions change the row's format just before the store's UPDATE (inside the same transaction,
    // the only way past the row lock): the guarded UPDATE matches nothing and the transaction is rolled back
    const twoText = checked(two()).text;
    const intercepted = new Proxy(api, {
      get(target, key) {
        if (key !== '$transaction') { const v = Reflect.get(target, key); return typeof v === 'function' ? v.bind(target) : v; }
        return (work: (tx: unknown) => Promise<unknown>, options: unknown) => target.$transaction((tx) => work(new Proxy(tx, {
          get(t, k) {
            const v = Reflect.get(t, k);
            if (k !== '$queryRaw') return typeof v === 'function' ? v.bind(t) : v;
            return async (strings: TemplateStringsArray, ...values: unknown[]) => {
              if (strings.join('?').includes('UPDATE "CanvasDocument" SET "document"')) {
                await t.$executeRaw`UPDATE "CanvasDocument" SET "document" = ${twoText}::jsonb, "schemaVersion" = 2 WHERE "projectId" = ${projectId}::uuid`;
              }
              return t.$queryRaw(strings, ...values);
            };
          },
        })) as never, options as never);
      },
    }) as PrismaClient;
    const guarded = createCanvasStore(intercepted, API, 2);
    await expect(save(guarded, 1, two())).rejects.toThrow('Canvas changed under lock');
    expect(await snapshot()).toEqual(before);
  });
});
