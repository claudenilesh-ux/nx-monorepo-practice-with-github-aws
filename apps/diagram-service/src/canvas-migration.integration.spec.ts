/**
 * V2.03C-U4 on the isolated test database (U4.3-U4.7): dry-run, freeze, apply, verify and abort against real legacy
 * rows written through the legacy stores, from independent connections (API role twice, cleanup role, migration owner).
 * Runs only with RUN_DATABASE_TESTS=1 and CANVAS_OWNER_TEST_URL (archloom_local on archloom_diagrams_test only).
 * Synthetic random project IDs only; nothing outside them is written.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { serializeProjectDeleted } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { DEFAULT, KAFKA, SAMPLES, migrateLesson, type Board } from '../../../libs/canvas-core/src';
import { PROJECT_SCOPE, boardFingerprint } from './board';
import { createBoardStore } from './board-store';
import { canvasVersionFingerprint, canvasRestoreFingerprint, sqlState } from './canvas-document';
import { abort, apply, dryRun, freeze, verify } from './canvas-migration';
import { createCanvasStore } from './canvas-store';
import { classifyDeletion } from './deletion-record';
import { createDeletionStore } from './deletion-store';
import { createDiagramStore, guardedTransaction } from './diagram-store';
import { PrismaClient } from './generated/client';
import { createVersionFingerprint, fingerprint } from './snapshot';
import { ADMIN_ROLE, CLEANUP_TEST_ROLE, TEST_DATABASE, TEST_ROLE, validateCleanupTarget, validateMigrationTarget, validateRuntimeTarget } from './target';

const enabled = process.env.RUN_DATABASE_TESTS === '1' && !!process.env.DIAGRAM_CLEANUP_DATABASE_URL && !!process.env.CANVAS_OWNER_TEST_URL;
const actor = 'user_synthetic1';
const API = { database: TEST_DATABASE, role: TEST_ROLE };
const OWNER = { database: TEST_DATABASE, role: ADMIN_ROLE };
const CLEANUP = { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE };
const state = (work: Promise<unknown>) => work.then(() => 'OK', (error) => sqlState(error) ?? `UNEXPECTED: ${String(error?.message).slice(0, 80)}`);
const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps }; };
const graph = (y: number) => {
  const node = (x: number, componentId: string) => ({ id: randomUUID(), componentId, position: { x, y } });
  const a = node(100, 'aws-ec2'), b = node(400, 'postgresql'), c = node(700, 'aws-s3');
  const edge = (s: { id: string }, t: { id: string }) => ({ id: randomUUID(), source: s.id, target: t.id, sourceHandle: 'out' as const, targetHandle: 'in' as const });
  return { nodes: [a, b, c], edges: [edge(a, b), edge(b, c)] };
};

(enabled ? describe : describe.skip)('V2.03C-U4 legacy to canvas migration on the isolated test database', () => {
  const clients: PrismaClient[] = [];
  const client = (url: string) => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 2000, query_timeout: 3000, statement_timeout: 3000 }) });
    clients.push(prisma);
    return prisma;
  };
  let api: PrismaClient, api2: PrismaClient, owner: PrismaClient, cleanupDb: PrismaClient;
  let projectId: string;
  let offset = 0;

  beforeAll(async () => {
    const apiUrl = process.env.DIAGRAM_DATABASE_URL ?? '', cleanupUrl = process.env.DIAGRAM_CLEANUP_DATABASE_URL ?? '', ownerUrl = process.env.CANVAS_OWNER_TEST_URL ?? '';
    validateRuntimeTarget(apiUrl, true, process.env);
    validateCleanupTarget(cleanupUrl, process.env);
    validateMigrationTarget(ownerUrl, TEST_DATABASE, process.env);
    api = client(apiUrl); api2 = client(apiUrl); cleanupDb = client(cleanupUrl); owner = client(ownerUrl);
    const [live] = await owner.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`;
    if (live?.db !== TEST_DATABASE || live.role !== ADMIN_ROLE) throw new Error('Unexpected owner connection');
  });
  beforeEach(() => { projectId = randomUUID(); });
  afterAll(async () => { await Promise.all(clients.map((c) => c.$disconnect().catch(() => undefined))); });

  const diagrams = () => createDiagramStore(api2, API), boards = () => createBoardStore(api2, API), canvas = () => createCanvasStore(api, API);
  const saveDiagram = (expectedRevision: number, snapshot: unknown) => {
    const request = { operationId: randomUUID(), expectedRevision, schemaVersion: 1, snapshot } as never;
    return diagrams().save(projectId, actor, request, fingerprint(actor, projectId, request));
  };
  const diagramVersion = (expectedRevision: number, name: string) => {
    const request = { operationId: randomUUID(), expectedRevision, name };
    return diagrams().createVersion(projectId, actor, request, createVersionFingerprint(actor, projectId, request));
  };
  const saveBoard = (scope: string, document: unknown, expectedRevision = 0) => {
    const request = { operationId: randomUUID(), expectedRevision, schemaVersion: 1, document } as never, by = scope === PROJECT_SCOPE ? actor : scope; // a chat is written by its member
    return boards().save(projectId, scope, by, request, boardFingerprint(by, projectId, scope, request));
  };
  const ai = (() => { const c = migrateLesson({ key: 'kafka', ...split(KAFKA), previous: [] }); if (!c.ok) throw new Error('fixture'); return c.elements; })();
  const card = ai.find((e) => e.of?.[1] === 'producer' && e.type === 'rect');
  const mine = { ...DEFAULT, id: 'e1mine', type: 'rect', seed: 1, x: -400, y: 40, w: 80, h: 60 };
  const tied = { ...DEFAULT, id: 'e2tied', type: 'arrow', seed: 2, x: -320, y: 70, w: 300, h: 10, points: [[0, 0], [300, 10]], start: 'e1mine', end: card?.id };
  const sharedBoard = (added: unknown[] = [mine, tied], lessons = [{ key: 'kafka', row: 0, ...split(KAFKA), previous: [] }]) =>
    ({ format: 1, diagrams: lessons, edits: { over: {}, added, removed: [], order: [] } });
  /** a legacy project as users make one: two diagram revisions with a version each, a shared board, two private chats */
  async function seed(board = sharedBoard()) {
    const first = graph(100), second = graph(140);
    expect(await saveDiagram(0, first)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await diagramVersion(1, 'First')).toMatchObject({ outcome: 'CREATED' });
    expect(await saveDiagram(1, second)).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await diagramVersion(2, 'Second')).toMatchObject({ outcome: 'CREATED' });
    expect(await saveBoard(PROJECT_SCOPE, board)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await saveBoard(actor, { format: 1, messages: [{ role: 'user', text: 'private question' }] })).toMatchObject({ outcome: 'SAVED' });
    expect(await saveBoard('user_synthetic2', { format: 1, messages: [{ role: 'tutor', text: 'private answer' }] })).toMatchObject({ outcome: 'SAVED' });
    return { first, second };
  }
  /** every legacy and chat row of the project, as text: byte-equal before and after proves nothing touched them */
  const legacyRows = async () => (await owner.$queryRaw<{ h: string }[]>`
    SELECT md5(concat_ws('|',
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "Diagram" t WHERE "projectId" = ${projectId}::uuid),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "DiagramVersion" t WHERE "projectId" = ${projectId}::uuid),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "DiagramSaveOperation" t WHERE "projectId" = ${projectId}::uuid),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "Board" t WHERE "projectId" = ${projectId}::uuid),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "BoardSaveOperation" t WHERE "projectId" = ${projectId}::uuid))) AS h`)[0].h;
  /** the whole database: schema objects and every row of every table */
  const everything = async () => (await owner.$queryRaw<{ h: string }[]>`
    SELECT md5(concat_ws('|',
      (SELECT string_agg(concat_ws(':', table_name, column_name, data_type, is_nullable, column_default), ',' ORDER BY table_name, column_name) FROM information_schema.columns WHERE table_schema = 'public'),
      (SELECT string_agg(concat_ws(':', tgname, tgenabled), ',' ORDER BY tgname) FROM pg_trigger WHERE NOT tgisinternal),
      (SELECT string_agg(md5(prosrc), ',' ORDER BY proname) FROM pg_proc WHERE pronamespace = 'public'::regnamespace),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "Diagram" t), (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "DiagramVersion" t),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "DiagramSaveOperation" t), (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "Board" t),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "BoardSaveOperation" t), (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "CanvasDocument" t),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "CanvasSaveOperation" t), (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "CanvasVersion" t),
      (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "CanvasWriteAuthority" t), (SELECT string_agg(t::text, ',' ORDER BY t::text) FROM "DiagramDeletionTombstone" t))) AS h`)[0].h;
  const canvasRows = async () => (await cleanupDb.$queryRaw<{ documents: number; versions: number; authority: string | null }[]>`
    SELECT (SELECT count(*)::int FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid) AS documents,
           (SELECT count(*)::int FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid) AS versions,
           (SELECT "state" FROM "CanvasWriteAuthority" WHERE "projectId" = ${projectId}::uuid) AS authority`)[0];
  const stored = async () => (await owner.$queryRaw<{ document: unknown; migratedFrom: unknown; updatedBy: string; revision: number }[]>`
    SELECT "document", "migratedFrom", "updatedBy", "revision" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`)[0];
  const transition = (from: string, to: string, on = owner) => on.$executeRaw`SELECT public."canvas_set_authority"(${projectId}::uuid, ${from}, ${to}, 'UNIT_TEST')`;
  const deliver = () => {
    const value = Buffer.from(serializeProjectDeleted({ eventId: randomUUID(), eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId, occurredAt: new Date().toISOString() } as never));
    const record = { topic: 'archloom-test-v203c-u4', partition: 0, offset: String(Date.now() * 1000 + offset++), key: Buffer.from(projectId), value };
    return createDeletionStore(cleanupDb, CLEANUP).apply(record, classifyDeletion(value, record.key));
  };
  const legacyWrite = (on: PrismaClient) => on.$executeRaw`UPDATE "Diagram" SET "updatedBy" = "updatedBy" WHERE "projectId" = ${projectId}::uuid`;

  it('U4.4: dry-run writes nothing (READ ONLY at the database, whole-database hashes equal) and refuses the owner', async () => {
    await seed();
    const before = await everything();
    const line = await dryRun(api, API, projectId);
    expect(line).toMatchObject({ status: 'MIGRATED', authority: 'LEGACY', source: { diagramRevision: 2, boardRevision: 1 } });
    expect(line.report?.counts).toMatchObject({ lessons: 1, nodes: 3, connections: 2, versions: 2, learnerElements: 2 });
    expect(line.offset?.[1]).toBeGreaterThan(0); // the diagram sat on top of the lesson
    expect(await everything()).toBe(before);
    expect(await dryRun(owner, OWNER, projectId)).toMatchObject({ status: 'FAILED', reason: 'OWNER_ROLE' });
    expect(await verify(owner, OWNER, projectId)).toMatchObject({ status: 'FAILED', reason: 'OWNER_ROLE' });
    // the transaction dry-run uses refuses a write at the database, whatever the code tries
    expect(await state(guardedTransaction(api, API)(async (tx) => { await tx.$executeRaw`SET TRANSACTION READ ONLY`; await tx.$executeRaw`UPDATE "Board" SET "updatedBy" = "updatedBy" WHERE "projectId" = ${projectId}::uuid`; }))).toBe('25006');
    expect(await everything()).toBe(before);
  }, 60_000); // C3.0 P5: whole-database hashes grow with accumulated test data (5 s default was exceeded)

  it('U4.5, U4.6: apply only by the owner and only in FROZEN; legacy and chat rows untouched; read-back equal; FROZEN after; rerun UNCHANGED', async () => {
    await seed();
    expect(await apply(owner, OWNER, projectId)).toMatchObject({ status: 'NOT_FROZEN', authority: 'LEGACY' });
    expect(await apply(api, API, projectId)).toMatchObject({ status: 'FAILED', reason: 'NOT_OWNER' });
    expect(await freeze(api, API, projectId)).toMatchObject({ status: 'FAILED', reason: 'NOT_OWNER' });
    expect(await state(transition('LEGACY', 'FROZEN', api))).toBe('42501');
    expect(await canvasRows()).toEqual({ documents: 0, versions: 0, authority: null });

    expect(await freeze(owner, OWNER, projectId)).toMatchObject({ status: 'FROZEN' });
    expect(await freeze(owner, OWNER, projectId)).toMatchObject({ status: 'NOT_LEGACY', authority: 'FROZEN' });
    expect(await state(legacyWrite(api2))).toBe('UC001'); // another instance's legacy visual write
    expect(await state(legacyWrite(api))).toBe('UC001');
    expect(await saveBoard(actor, { format: 1, messages: [{ role: 'user', text: 'still private' }] }, 1)).toMatchObject({ outcome: 'SAVED' }); // chat stays open
    const legacy = await legacyRows(), planned = await dryRun(api, API, projectId);

    const done = await apply(owner, OWNER, projectId);
    expect(done).toMatchObject({ status: 'MIGRATED', revision: 1, authority: 'FROZEN', sha256: planned.sha256, offset: planned.offset });
    expect(await legacyRows()).toBe(legacy);
    expect(await canvasRows()).toEqual({ documents: 1, versions: 2, authority: 'FROZEN' });
    const row = await stored();
    expect(row).toMatchObject({ updatedBy: 'migration', revision: 1, migratedFrom: { diagramRevision: 2, boardRevision: 1, offset: done.offset, tool: 1 } });
    const versions = await owner.$queryRaw<{ versionNumber: number; name: string; kind: string; createdBy: string; same: boolean; elements: number }[]>`
      SELECT c."versionNumber", c."name", c."kind", c."createdBy", (c."createdAt" = d."createdAt" AND c."sourceRevision" = d."sourceRevision") AS same, jsonb_array_length(c."document"->'elements')::int AS elements
      FROM "CanvasVersion" c JOIN "DiagramVersion" d ON d."id" = c."legacyVersionId" WHERE c."projectId" = ${projectId}::uuid ORDER BY 1`;
    expect(versions).toEqual([
      { versionNumber: 1, name: 'First', kind: 'LEGACY_ARCHITECTURE', createdBy: actor, same: true, elements: 5 },
      { versionNumber: 2, name: 'Second', kind: 'LEGACY_ARCHITECTURE', createdBy: actor, same: true, elements: 5 },
    ]);
    const loaded = await canvas().load(projectId);
    expect(loaded).toMatchObject({ revision: 1, authority: { state: 'FROZEN', writable: false } });

    expect(await apply(owner, OWNER, projectId)).toMatchObject({ status: 'UNCHANGED', sha256: done.sha256 });
    expect(await verify(api, API, projectId)).toMatchObject({ status: 'VERIFIED', revision: 1, sha256: done.sha256 });
    expect(await dryRun(api, API, projectId)).toMatchObject({ status: 'UNCHANGED' });
    expect(await stored()).toEqual(row);
    expect(await canvasRows()).toEqual({ documents: 1, versions: 2, authority: 'FROZEN' }); // never CANVAS
    // the API role cannot write what only the migration writes, nor change authority
    const other = randomUUID();
    expect(await state(api.$executeRaw`INSERT INTO "CanvasDocument" ("projectId", "document", "schemaVersion", "revision", "identity", "migratedFrom", "createdAt", "updatedAt", "updatedBy")
      VALUES (${other}::uuid, '{"format":1,"elements":[],"frames":[],"lessons":[]}'::jsonb, 1, 1, '{"v":1,"lessons":[]}'::jsonb, '{}'::jsonb, now(), now(), 'migration')`)).toBe('42501');
    expect(await state(transition('FROZEN', 'CANVAS', api))).toBe('42501');
  });

  it('U4.5, U4-Q7: abort, a legacy change, freeze again: the staged document is refused (SOURCE_CHANGED), never replaced; cutover refuses UC006', async () => {
    await seed();
    await freeze(owner, OWNER, projectId);
    const done = await apply(owner, OWNER, projectId), row = await stored();
    expect(done.status).toBe('MIGRATED');
    expect(await abort(owner, OWNER, projectId)).toMatchObject({ status: 'LEGACY' });
    expect(await saveDiagram(2, graph(900))).toMatchObject({ outcome: 'SAVED', revision: 3 }); // legacy writable again
    expect(await freeze(owner, OWNER, projectId)).toMatchObject({ status: 'FROZEN' });
    expect(await apply(owner, OWNER, projectId)).toMatchObject({ status: 'SOURCE_CHANGED' });
    expect(await dryRun(api, API, projectId)).toMatchObject({ status: 'SOURCE_CHANGED' });
    expect(await verify(api, API, projectId)).toMatchObject({ status: 'SOURCE_CHANGED' });
    expect(await stored()).toEqual(row);
    expect(await state(transition('FROZEN', 'CANVAS'))).toBe('UC006');
    expect(await abort(owner, OWNER, projectId)).toMatchObject({ status: 'LEGACY' });
    expect(await abort(owner, OWNER, projectId)).toMatchObject({ status: 'NOT_FROZEN', authority: 'LEGACY' });
  });

  it('U4.3: a project that cannot convert stops with its reason; nothing is written and it stays FROZEN', async () => {
    await seed(sharedBoard([{ ...mine, id: 'e1mine' }, { ...mine, id: 'e1mine' }]));
    await freeze(owner, OWNER, projectId);
    expect(await apply(owner, OWNER, projectId)).toMatchObject({ status: 'ID_COLLISION', reason: 'DUPLICATE_ID' });
    expect(await canvasRows()).toEqual({ documents: 0, versions: 0, authority: 'FROZEN' });

    projectId = randomUUID();
    const code = SAMPLES['codereel'] as Board, footerFirst = { ...code, steps: [code.steps[code.steps.length - 1], ...code.steps.slice(0, -1)] };
    await seed(sharedBoard([], [{ key: 'x', row: 0, ...split(footerFirst), previous: [] }]));
    await freeze(owner, OWNER, projectId);
    expect(await apply(owner, OWNER, projectId)).toMatchObject({ status: 'LESSON_NOT_EXACT', reason: 'REPLAY_NOT_EXACT', at: 'board.document.diagrams[0]' });
    expect(await canvasRows()).toEqual({ documents: 0, versions: 0, authority: 'FROZEN' });
  });

  it('U4.6: a tombstoned project is DELETED in every mode; a deletion during apply waits and then removes everything', async () => {
    await seed();
    await freeze(owner, OWNER, projectId);
    expect(await deliver()).toMatchObject({ outcome: 'DELETED' });
    for (const mode of [dryRun, verify]) expect(await mode(api, API, projectId)).toMatchObject({ status: 'DELETED' });
    for (const mode of [freeze, apply, abort]) expect(await mode(owner, OWNER, projectId)).toMatchObject({ status: 'DELETED' });
    expect(await canvasRows()).toEqual({ documents: 0, versions: 0, authority: null });

    projectId = randomUUID();
    await seed();
    await freeze(owner, OWNER, projectId);
    const [applied, deleted] = await Promise.all([apply(owner, OWNER, projectId), deliver()]);
    expect(['MIGRATED', 'DELETED']).toContain(applied.status);
    expect(deleted).toMatchObject({ outcome: 'DELETED' });
    expect(await canvasRows()).toEqual({ documents: 0, versions: 0, authority: null });
    expect(await freeze(owner, OWNER, projectId)).toMatchObject({ status: 'DELETED' });
  });

  it('U4.7: after cutover (test project only) a new CANVAS version numbers at max + 1, and a migrated legacy version restores architecture only', async () => {
    const { first } = await seed();
    await freeze(owner, OWNER, projectId);
    expect((await apply(owner, OWNER, projectId)).status).toBe('MIGRATED');
    await transition('FROZEN', 'CANVAS');
    const store = canvas(), request = { operationId: randomUUID(), expectedRevision: 1, name: 'After migration' };
    expect(await store.createVersion(projectId, actor, request, canvasVersionFingerprint(actor, projectId, request))).toMatchObject({ outcome: 'CREATED', version: { versionNumber: 3, kind: 'CANVAS' } });
    const [legacyOne] = await owner.$queryRaw<{ id: string }[]>`SELECT "id"::text AS id FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid AND "versionNumber" = 1`;
    const restore = { operationId: randomUUID(), expectedRevision: 1 };
    const restored = await store.restore(projectId, actor, legacyOne.id, restore, canvasRestoreFingerprint(actor, projectId, legacyOne.id, restore));
    expect(restored).toMatchObject({ outcome: 'SAVED', revision: 2 });
    const doc = await store.load(projectId);
    if (!('document' in doc)) throw new Error('not loaded');
    const nodes = doc.document.elements.filter((e) => e.type === 'node');
    expect(nodes.map((e) => e.id)).toEqual(first.nodes.map((n) => n.id));
    expect(doc.document.elements.filter((e) => e.of).length).toBe(ai.length); // every lesson element kept
    expect(doc.document.elements.some((e) => e.id === 'e2tied')).toBe(true); // tied to an AI card, not a node: kept
  });

  it('empty: freeze refuses a project without legacy rows; dry-run reports EMPTY', async () => {
    expect(await freeze(owner, OWNER, projectId)).toMatchObject({ status: 'EMPTY' });
    expect(await dryRun(api, API, projectId)).toMatchObject({ status: 'EMPTY' });
    expect(await canvasRows()).toEqual({ documents: 0, versions: 0, authority: null });
  });
});
