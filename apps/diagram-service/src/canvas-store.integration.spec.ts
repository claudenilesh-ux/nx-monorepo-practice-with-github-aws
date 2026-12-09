/**
 * V2.03C-U3 on the isolated test database (U3.2-U3.4, U3.7-U3.11, U3.W1-U3.W5): canvas saves, receipts, versions,
 * restores, durable identity, the write authority from independent connections, direct SQL privilege attempts,
 * deletion and reconciliation. Runs only with RUN_DATABASE_TESTS=1 after the U3 migration and runtime grants are applied
 * (separate approval). Needs three connections: the API role, the cleanup role and the migration owner
 * (CANVAS_OWNER_TEST_URL: archloom_local on archloom_diagrams_test only; it plays U4's part and drives transitions).
 * Synthetic random project IDs only.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { serializeProjectDeleted } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { DEFAULT, KAFKA, compileLesson, connection, placeNode, type CanvasDocument, type CanvasElement } from '../../../libs/canvas-core/src';
import { PROJECT_SCOPE, boardFingerprint } from './board';
import { createBoardStore } from './board-store';
import { canvasFingerprint, canvasRestoreFingerprint, canvasVersionFingerprint, checkCanvasDocument, sqlState } from './canvas-document';
import { createCanvasStore } from './canvas-store';
import { classifyDeletion } from './deletion-record';
import { createDeletionStore } from './deletion-store';
import { RECEIPT_LIMIT, VERSION_LIMIT, createDiagramStore } from './diagram-store';
import { PrismaClient } from './generated/client';
import { assertKnownProjectTables } from './project-tables';
import { ExistenceCheck, reconcileMissingProject, reconciliationDryRun } from './reconciliation';
import { fingerprint } from './snapshot';
import { ADMIN_ROLE, CLEANUP_TEST_ROLE, TEST_DATABASE, TEST_ROLE, validateCleanupTarget, validateMigrationTarget, validateRuntimeTarget } from './target';

const enabled = process.env.RUN_DATABASE_TESTS === '1' && !!process.env.DIAGRAM_CLEANUP_DATABASE_URL;
const actor = 'user_synthetic1';
const other = 'user_synthetic2';
const API = { database: TEST_DATABASE, role: TEST_ROLE };
const CLEANUP = { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE };

function lessonDoc(): CanvasDocument {
  const { steps, ...board } = KAFKA, c = compileLesson({ key: 'kafka', header: { board }, steps });
  if (!c.ok) throw new Error('fixture did not compile');
  return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
}
const node = (component: string, x: number) => placeNode(component, [x, -800], randomUUID(), DEFAULT) as CanvasElement;
const link = (a: CanvasElement, b: CanvasElement) => ({ ...connection(a, b, randomUUID(), DEFAULT), startPort: 'out', endPort: 'in' }) as CanvasElement;
/** a lesson, an architecture a-b-c and a learner arrow from a lesson card to c (removed with c by an architecture restore) */
function mixed() {
  const doc = lessonDoc(), card = doc.elements.find((e) => e.of?.[1] === 'producer' && e.type === 'rect');
  if (!card) throw new Error('fixture has no producer card');
  const a = node('aws-ec2', 100), b = node('postgresql', 400), c = node('aws-s3', 700);
  const mine = { ...DEFAULT, id: 'e1x', type: 'arrow', seed: 1, x: 10, y: -300, w: 50, h: 40, points: [[0, 0], [40, 40]], start: card.id, end: c.id } as CanvasElement;
  const ab = link(a, b);
  doc.elements.push(a, b, c, ab, link(b, c), mine);
  return { doc, a, b, c, ab, mine };
}
const checked = (document: CanvasDocument) => {
  const r = checkCanvasDocument(JSON.parse(JSON.stringify(document)));
  if ('reason' in r) throw new Error(`fixture refused: ${r.reason} ${r.at}`);
  return r;
};
/** outcome of a promise as its SQLSTATE (or OK), for direct SQL attempts and trigger refusals */
const state = (work: Promise<unknown>) => work.then(() => 'OK', (error) => sqlState(error) ?? `UNEXPECTED: ${String(error?.message).slice(0, 80)}`);

(enabled ? describe : describe.skip)('V2.03C-U3 canvas persistence on the isolated test database', () => {
  const clients: PrismaClient[] = [];
  const client = (url: string) => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 2000, query_timeout: 3000, statement_timeout: 3000 }) });
    clients.push(prisma);
    return prisma;
  };
  let api: PrismaClient, api2: PrismaClient, cleanupDb: PrismaClient, owner: PrismaClient;
  let store: ReturnType<typeof createCanvasStore>, store2: ReturnType<typeof createCanvasStore>;
  let diagrams: ReturnType<typeof createDiagramStore>, boards: ReturnType<typeof createBoardStore>, cleanup: ReturnType<typeof createDeletionStore>;
  let projectId: string;
  let offset = 0;

  beforeAll(async () => {
    const apiUrl = process.env.DIAGRAM_DATABASE_URL ?? '', cleanupUrl = process.env.DIAGRAM_CLEANUP_DATABASE_URL ?? '', ownerUrl = process.env.CANVAS_OWNER_TEST_URL ?? '';
    validateRuntimeTarget(apiUrl, true, process.env);
    validateCleanupTarget(cleanupUrl, process.env);
    validateMigrationTarget(ownerUrl, TEST_DATABASE, process.env); // the administrator, on the isolated test database only
    api = client(apiUrl); api2 = client(apiUrl); cleanupDb = client(cleanupUrl); owner = client(ownerUrl);
    const [live] = await owner.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`;
    if (live?.db !== TEST_DATABASE || live.role !== ADMIN_ROLE) throw new Error('Unexpected owner connection');
    store = createCanvasStore(api, API); store2 = createCanvasStore(api2, API); // two service instances: separate pools
    diagrams = createDiagramStore(api2, API); boards = createBoardStore(api2, API);
    cleanup = createDeletionStore(cleanupDb, CLEANUP);
  });
  beforeEach(() => { projectId = randomUUID(); });
  afterAll(async () => { await Promise.all(clients.map((c) => c.$disconnect().catch(() => undefined))); });

  const save = (expectedRevision: number, document: CanvasDocument, { by = actor, operationId = randomUUID(), on = store } = {}) => {
    const { document: doc, text } = checked(document), request = { operationId, expectedRevision };
    return on.save(projectId, by, request, doc, text, canvasFingerprint(by, projectId, request, text));
  };
  const version = (expectedRevision: number, name = 'checkpoint', operationId = randomUUID()) => {
    const request = { operationId, expectedRevision, name };
    return store.createVersion(projectId, actor, request, canvasVersionFingerprint(actor, projectId, request));
  };
  const restore = (versionId: string, expectedRevision: number, operationId = randomUUID()) => {
    const request = { operationId, expectedRevision };
    return store.restore(projectId, actor, versionId, request, canvasRestoreFingerprint(actor, projectId, versionId, request));
  };
  const legacySave = (expectedRevision = 0) => {
    const request = { operationId: randomUUID(), expectedRevision, schemaVersion: 1, snapshot: { nodes: [], edges: [] } };
    return diagrams.save(projectId, actor, request, fingerprint(actor, projectId, request));
  };
  const boardSave = (scope: string, expectedRevision = 0) => {
    const document = scope === PROJECT_SCOPE
      ? { format: 1, diagrams: [], edits: { over: {}, added: [], removed: [], order: [] } } : { format: 1, messages: [{ role: 'user', text: 'hi' }] };
    const request = { operationId: randomUUID(), expectedRevision, schemaVersion: 1, document };
    return boards.save(projectId, scope, actor, request, boardFingerprint(actor, projectId, scope, request));
  };
  const transition = (from: string, to: string, on = owner) => on.$executeRaw`SELECT public."canvas_set_authority"(${projectId}::uuid, ${from}, ${to}, 'UNIT_TEST')`;
  const authority = async () => (await cleanupDb.$queryRaw<{ state: string; baseRevision: number | null; reason: string }[]>`
    SELECT "state", "baseRevision", "reason" FROM "CanvasWriteAuthority" WHERE "projectId" = ${projectId}::uuid`)[0];
  /** U4's part, played by the owner: the migrated document inserted while FROZEN, built from the legacy revisions */
  const migrate = async (document: CanvasDocument, from: { diagramRevision: number | null; boardRevision: number | null }) => owner.$executeRaw`
    INSERT INTO "CanvasDocument" ("projectId", "document", "schemaVersion", "revision", "identity", "migratedFrom", "createdAt", "updatedAt", "updatedBy")
    VALUES (${projectId}::uuid, ${checked(document).text}::jsonb, 1, 1, '{"v":1,"lessons":[]}'::jsonb, ${JSON.stringify(from)}::jsonb, now(), now(), 'migration')`;
  const legacyVersion = async (document: CanvasDocument, versionNumber: number) => (await owner.$queryRaw<{ id: string }[]>`
    INSERT INTO "CanvasVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "document", "schemaVersion", "kind", "legacyVersionId", "createdBy", "createdAt", "operationId", "requestHash")
    VALUES (gen_random_uuid(), ${projectId}::uuid, ${versionNumber}::int, 1, 'Legacy', ${checked(document).text}::jsonb, 1, 'LEGACY_ARCHITECTURE', gen_random_uuid(), ${actor}, now(), gen_random_uuid(), repeat('a', 64))
    RETURNING "id"::text AS "id"`)[0].id;
  const rows = async () => (await cleanupDb.$queryRaw<{ documents: number; receipts: number; versions: number; authority: number }[]>`
    SELECT (SELECT count(*)::int FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid) AS documents,
           (SELECT count(*)::int FROM "CanvasSaveOperation" WHERE "projectId" = ${projectId}::uuid) AS receipts,
           (SELECT count(*)::int FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid) AS versions,
           (SELECT count(*)::int FROM "CanvasWriteAuthority" WHERE "projectId" = ${projectId}::uuid) AS authority`)[0];
  const deliver = () => {
    const value = Buffer.from(serializeProjectDeleted({ eventId: randomUUID(), eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId, occurredAt: new Date().toISOString() } as never));
    const record = { topic: 'archloom-test-v203c-canvas', partition: 0, offset: String(Date.now() * 1000 + offset++), key: Buffer.from(projectId), value };
    return cleanup.apply(record, classifyDeletion(value, record.key));
  };

  it('U3.2, U3.W4: empty, first save records CANVAS for a new project, reload is the canonical text, identity never leaves', async () => {
    expect(await store.load(projectId)).toEqual({ schemaVersion: 1, revision: 0, document: { format: 1, elements: [], frames: [], lessons: [] }, updatedAt: null, authority: { state: 'NEW', writable: true } });
    const doc = lessonDoc();
    expect(await save(0, doc)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await authority()).toEqual({ state: 'CANVAS', baseRevision: null, reason: 'NEW_PROJECT' });
    const loaded = await store.load(projectId);
    if ('outcome' in loaded) throw new Error('deleted');
    expect(JSON.stringify(loaded.document)).toBe(checked(doc).text);
    expect(Object.keys(loaded).sort()).toEqual(['authority', 'document', 'revision', 'schemaVersion', 'updatedAt']);
    expect(loaded.authority).toEqual({ state: 'CANVAS', writable: true });
    const [{ text }] = await api.$queryRaw<{ text: string }[]>`SELECT "document"::text AS text FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`;
    expect(JSON.parse(text)).toEqual(JSON.parse(checked(doc).text));
  });

  it('U3.3: concurrent writers at one revision from two service instances: one commit, the rest conflict; nothing partial', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => save(0, lessonDoc(), { on: i % 2 ? store2 : store })));
    expect(results.filter((r) => r.outcome === 'SAVED')).toHaveLength(1);
    expect(results.filter((r) => r.outcome === 'REVISION_CONFLICT')).toEqual(Array(5).fill({ outcome: 'REVISION_CONFLICT', currentRevision: 1 }));
    const next = await Promise.all([save(1, lessonDoc(), { on: store }), save(1, lessonDoc(), { on: store2 })]);
    expect(next.map((r) => r.outcome).sort()).toEqual(['REVISION_CONFLICT', 'SAVED']);
    expect(await rows()).toEqual({ documents: 1, receipts: 2, versions: 0, authority: 1 });
  });

  it('U3.4: a lost response replays (same revision), reordered keys replay, a different body is key reuse, receipts stay bounded', async () => {
    const operationId = randomUUID(), doc = lessonDoc();
    const first = await save(0, doc, { operationId });
    expect(await save(0, JSON.parse(JSON.stringify(doc)), { operationId })).toEqual(first);
    const reordered = Object.fromEntries(Object.entries(doc).reverse()) as CanvasDocument;
    expect(await save(0, reordered, { operationId })).toEqual(first);
    const changed = lessonDoc(); changed.elements[0].x += 1;
    expect(await save(0, changed, { operationId })).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await save(0, doc, { operationId, by: other })).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    await api.$executeRaw`UPDATE "CanvasDocument" SET "revision" = ${RECEIPT_LIMIT + 1}::int WHERE "projectId" = ${projectId}::uuid`;
    expect(await save(RECEIPT_LIMIT + 1, doc)).toMatchObject({ outcome: 'SAVED', revision: RECEIPT_LIMIT + 2 });
    expect((await rows()).receipts).toBe(1); // revision 1's receipt is more than RECEIPT_LIMIT behind: pruned
  });

  it('U3.7: versions with kind, numbering across kinds, 50 CANVAS cap, immutable', async () => {
    await save(0, lessonDoc());
    const created = await version(1, 'First');
    if (created.outcome !== 'CREATED') throw new Error(created.outcome);
    expect(created.version).toMatchObject({ versionNumber: 1, sourceRevision: 1, name: 'First', kind: 'CANVAS', createdBy: actor });
    const legacyId = await legacyVersion({ format: 1, elements: [node('aws-ec2', 0)], frames: [], lessons: [] }, 2);
    const fill = VERSION_LIMIT - 2;
    await api.$executeRaw`
      INSERT INTO "CanvasVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "document", "schemaVersion", "kind", "createdBy", "createdAt", "operationId", "requestHash")
      SELECT gen_random_uuid(), c."projectId", n, 1, 'fixture', c."document", 1, 'CANVAS', ${actor}, now(), gen_random_uuid(), repeat('b', 64)
      FROM "CanvasDocument" c, generate_series(3, ${2 + fill}::int) n WHERE c."projectId" = ${projectId}::uuid`;
    expect(await version(1, 'Fiftieth')).toMatchObject({ outcome: 'CREATED', version: { versionNumber: VERSION_LIMIT + 1, kind: 'CANVAS' } });
    expect(await version(1, 'Over')).toEqual({ outcome: 'VERSION_LIMIT_REACHED' }); // the legacy row is not counted
    const listed = await store.listVersions(projectId);
    if ('outcome' in listed) throw new Error('deleted');
    expect(listed[0].versionNumber).toBe(VERSION_LIMIT + 1);
    expect(listed.find((v) => v.id === legacyId)?.kind).toBe('LEGACY_ARCHITECTURE');
    expect(await state(api.$executeRaw`UPDATE "CanvasVersion" SET "name" = 'x' WHERE "id" = ${created.version.id}::uuid`)).toBe('42501');
    expect(await state(owner.$executeRaw`UPDATE "CanvasVersion" SET "name" = 'x' WHERE "id" = ${created.version.id}::uuid`)).toBe('P0001'); // trigger
    // migration-only rows: the API role cannot write a legacy version or a migrated document
    expect(await state(api.$executeRaw`
      INSERT INTO "CanvasVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "document", "schemaVersion", "kind", "legacyVersionId", "createdBy", "createdAt", "operationId", "requestHash")
      SELECT gen_random_uuid(), "projectId", 999, 1, 'x', "document", 1, 'LEGACY_ARCHITECTURE', gen_random_uuid(), ${actor}, now(), gen_random_uuid(), repeat('c', 64) FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`)).toBe('42501');
  });

  it('U3.8: CANVAS restore replaces the document; LEGACY_ARCHITECTURE restore keeps lessons and drawings, lists removals, replays them', async () => {
    const { doc, a, b, c, ab, mine } = mixed();
    await save(0, doc);
    const v1 = await version(1, 'Before');
    if (v1.outcome !== 'CREATED') throw new Error(v1.outcome);
    await save(1, lessonDoc());
    expect(await restore(v1.version.id, 2)).toMatchObject({ outcome: 'SAVED', revision: 3 });
    const back = await store.load(projectId);
    if ('outcome' in back) throw new Error('deleted');
    expect(back.document.elements.map((e) => e.id)).toEqual(doc.elements.map((e) => e.id));

    const legacyId = await legacyVersion({ format: 1, elements: [a, b, ab], frames: [], lessons: [] }, 2);
    const operationId = randomUUID();
    const restored = await restore(legacyId, 3, operationId);
    expect(restored).toEqual({ outcome: 'SAVED', revision: 4, updatedAt: expect.any(Date), removed: expect.arrayContaining([c.id, mine.id]) });
    expect(await restore(legacyId, 3, operationId)).toEqual(restored); // the retry answers exactly as the commit, removals included
    const after = await store.load(projectId);
    if ('outcome' in after) throw new Error('deleted');
    expect(after.document.lessons).toEqual(doc.lessons);
    expect(after.document.elements.filter((e) => e.of)).toEqual(doc.elements.filter((e) => e.of));
    expect(after.document.elements.some((e) => e.id === c.id || e.id === mine.id)).toBe(false);
    expect(await restore(randomUUID(), 4)).toEqual({ outcome: 'VERSION_NOT_FOUND' });
  });

  it('U3.9: durable identity: a counter below the floor is refused, a restore raises it, the floor survives reload and restore', async () => {
    const doc = lessonDoc();
    await save(0, doc);
    const v1 = await version(1);
    if (v1.outcome !== 'CREATED') throw new Error(v1.outcome);
    const ahead = lessonDoc(); ahead.lessons[0].next = doc.lessons[0].next + 5;
    await save(1, ahead);
    const behind = lessonDoc(); behind.lessons[0].next = doc.lessons[0].next + 4;
    expect(await save(2, behind)).toEqual({ outcome: 'REFUSED', reason: 'IDENTITY_REGRESSION', at: 'lessons[0].next' });
    expect(await restore(v1.version.id, 2)).toMatchObject({ outcome: 'SAVED', revision: 3 });
    const loaded = await store.load(projectId);
    if ('outcome' in loaded) throw new Error('deleted');
    expect(loaded.document.lessons[0].next).toBe(doc.lessons[0].next + 5); // raised to the floor on restore
    expect(await save(3, doc)).toMatchObject({ outcome: 'REFUSED', reason: 'IDENTITY_REGRESSION' }); // still refused after reload and restore
    const [{ identity }] = await api.$queryRaw<{ identity: { v: number; lessons: [string, number, number][] } }[]>`SELECT "identity" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`;
    expect(identity.lessons).toEqual([['kafka', doc.lessons[0].next + 5, 3]]);
  });

  it('U3.W2, U3.10: in CANVAS state legacy writes are refused by the trigger from another instance; chat is writable in every state', async () => {
    await save(0, lessonDoc());
    expect(await state(legacySave())).toBe('UC001');
    expect(await state(boardSave(PROJECT_SCOPE))).toBe('UC001');
    expect(await boardSave(actor)).toMatchObject({ outcome: 'SAVED' });
    expect(await state(api2.$executeRaw`INSERT INTO "Diagram" VALUES (${projectId}::uuid, '{"nodes":[],"edges":[]}', 1, 1, now(), now(), ${actor})`)).toBe('UC001');
    // no /canvas answer carries chat
    const loaded = await store.load(projectId);
    expect(JSON.stringify(loaded)).not.toContain('"messages"');
  });

  it('U3.W4: a legacy project without authority is refused on the canvas side (store and direct SQL); racing first writes: one side wins', async () => {
    expect(await legacySave()).toMatchObject({ outcome: 'SAVED' });
    expect(await save(0, lessonDoc())).toEqual({ outcome: 'READ_ONLY', state: 'LEGACY' });
    expect(await state(api.$executeRaw`
      INSERT INTO "CanvasDocument" ("projectId", "document", "schemaVersion", "revision", "identity", "createdAt", "updatedAt", "updatedBy")
      VALUES (${projectId}::uuid, '{"format":1,"elements":[],"frames":[],"lessons":[]}', 1, 1, '{"v":1,"lessons":[]}', now(), now(), ${actor})`)).toBe('UC004');
    expect(await state(api.$executeRaw`SELECT public."canvas_authority_init"(${projectId}::uuid)`)).toBe('UC004');
    for (let i = 0; i < 5; i++) {
      projectId = randomUUID();
      const [legacy, canvas] = await Promise.allSettled([legacySave(), save(0, lessonDoc(), { on: store })]); // legacy on the second instance's pool
      const legacyWon = legacy.status === 'fulfilled' && legacy.value.outcome === 'SAVED';
      const canvasWon = canvas.status === 'fulfilled' && canvas.value.outcome === 'SAVED';
      expect([legacyWon, canvasWon].filter(Boolean)).toHaveLength(1);
      expect((await rows()).documents).toBe(canvasWon ? 1 : 0);
    }
  });

  it('R16 (C1 option B): a stored canvas that fails validation fails closed: load refused, the row untouched; the database refuses a future format', async () => {
    expect(await save(0, lessonDoc())).toMatchObject({ outcome: 'SAVED', revision: 1 });
    const raw = async () => (await owner.$queryRaw<{ text: string; revision: number; schemaVersion: number; updatedAt: Date }[]>`
      SELECT "document"::text AS text, "revision", "schemaVersion", "updatedAt" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`)[0];
    const bad = '{"format":1,"elements":[{"id":"x"}],"frames":[],"lessons":[]}'; // valid JSON, not a valid canvas
    expect(await state(owner.$executeRaw`UPDATE "CanvasDocument" SET "document" = ${bad}::jsonb WHERE "projectId" = ${projectId}::uuid`)).toBe('OK');
    const before = await raw();
    await expect(store.load(projectId)).rejects.toThrow('Invalid stored canvas'); // the route answers 503 CANVAS_UNAVAILABLE
    await expect(store2.load(projectId)).rejects.toThrow('Invalid stored canvas');
    expect(await raw()).toEqual(before);
    for (const [doc, version] of [['{"format":2,"elements":[],"frames":[],"lessons":[]}', 1], [bad, 2]] as const) {
      expect(await state(owner.$executeRaw`UPDATE "CanvasDocument" SET "document" = ${doc}::jsonb, "schemaVersion" = ${version}::int WHERE "projectId" = ${projectId}::uuid`)).toBe('23514');
    }
    expect(await raw()).toEqual(before);
  });

  it('U3.W1, U3.W3: transitions only through the owner function, with their preconditions; the API role cannot change authority', async () => {
    // API role: no EXECUTE on the transition, no write on the table
    expect(await state(transition('LEGACY', 'FROZEN', api))).toBe('42501');
    expect(await state(api.$executeRaw`INSERT INTO "CanvasWriteAuthority" VALUES (${projectId}::uuid, 'CANVAS', NULL, now(), 'x', 'X')`)).toBe('42501');
    expect(await legacySave()).toMatchObject({ outcome: 'SAVED', revision: 1 });
    await transition('LEGACY', 'FROZEN');
    expect(await state(legacySave(1))).toBe('UC001'); // FROZEN: neither side writes
    expect(await save(0, lessonDoc())).toEqual({ outcome: 'READ_ONLY', state: 'FROZEN' });
    expect(await state(transition('FROZEN', 'CANVAS'))).toBe('UC005'); // no migrated document yet
    await migrate(lessonDoc(), { diagramRevision: 1, boardRevision: null });
    await transition('FROZEN', 'CANVAS');
    expect(await authority()).toEqual({ state: 'CANVAS', baseRevision: 1, reason: 'UNIT_TEST' });
    await transition('CANVAS', 'LEGACY'); // no canvas write yet: rollback allowed
    expect(await legacySave(1)).toMatchObject({ outcome: 'SAVED', revision: 2 });
    await transition('LEGACY', 'FROZEN');
    expect(await state(transition('FROZEN', 'CANVAS'))).toBe('UC006'); // the legacy diagram moved on since the migration
    await owner.$executeRaw`UPDATE "CanvasDocument" SET "migratedFrom" = '{"diagramRevision":2,"boardRevision":null}' WHERE "projectId" = ${projectId}::uuid`;
    await transition('FROZEN', 'CANVAS');
    expect(await save(1, lessonDoc())).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await state(transition('CANVAS', 'LEGACY'))).toBe('UC007'); // written: no rollback
    await transition('CANVAS', 'MAINTENANCE');
    expect(await save(2, lessonDoc())).toEqual({ outcome: 'READ_ONLY', state: 'MAINTENANCE' });
    expect(await state(legacySave(2))).toBe('UC001');
    await transition('MAINTENANCE', 'CANVAS');
    for (const [from, to] of [['CANVAS', 'FROZEN'], ['CANVAS', 'CANVAS'], ['LEGACY', 'CANVAS'], ['CANVAS', 'NOPE']]) expect(await state(transition(from, to))).toBe('UC005');
    expect(await state(owner.$executeRaw`SELECT public."canvas_set_authority"(${projectId}::uuid, 'CANVAS', 'MAINTENANCE', 'lower case')`)).toBe('22023');
    const v = await version(2);
    expect(v.outcome).toBe('CREATED');
  });

  it('U3.11, U3.W5: deletion removes every canvas row with the tombstone; reconciliation lists canvas-only and authority-only projects', async () => {
    await save(0, lessonDoc()); await version(1); await boardSave(actor);
    expect(await rows()).toEqual({ documents: 1, receipts: 1, versions: 1, authority: 1 });
    expect(await deliver()).toMatchObject({ outcome: 'DELETED' });
    expect(await rows()).toEqual({ documents: 0, receipts: 0, versions: 0, authority: 0 });
    expect(await store.load(projectId)).toEqual({ outcome: 'DELETED' });
    expect(await save(0, lessonDoc())).toEqual({ outcome: 'DELETED' });
    expect(await state(api.$executeRaw`SELECT public."canvas_authority_init"(${projectId}::uuid)`)).toBe('UC003');

    const canvasOnly = randomUUID(), authorityOnly = randomUUID();
    projectId = canvasOnly; await save(0, lessonDoc());
    projectId = authorityOnly; await transition('LEGACY', 'FROZEN');
    const check: ExistenceCheck = async (id) => ([canvasOnly, authorityOnly].some((p) => p === id) ? 'MISSING' : 'EXISTS');
    const dry = await reconciliationDryRun(api, API, check);
    expect(dry.missing).toEqual(expect.arrayContaining([canvasOnly, authorityOnly]));
    for (const id of [canvasOnly, authorityOnly]) {
      expect(await reconcileMissingProject(cleanupDb, CLEANUP, id, check)).toMatchObject({ outcome: 'DELETED' });
      projectId = id;
      expect(await rows()).toEqual({ documents: 0, receipts: 0, versions: 0, authority: 0 });
    }

    // a project table this build does not know: the worker check and reconciliation refuse to run
    const table = `U3Probe_${randomUUID().slice(0, 8)}`;
    await owner.$executeRawUnsafe(`CREATE TABLE public."${table}" ("projectId" UUID)`);
    try {
      await expect(assertKnownProjectTables(cleanupDb)).rejects.toThrow('UNKNOWN_PROJECT_TABLE');
      await expect(reconciliationDryRun(api, API, check)).rejects.toThrow('UNKNOWN_PROJECT_TABLE');
    } finally { await owner.$executeRawUnsafe(`DROP TABLE public."${table}"`); }
    await expect(assertKnownProjectTables(cleanupDb)).resolves.toBeUndefined();

    // a listed table missing (a database before the canvas migration): refused too; the drop is rolled back
    await expect(owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('DROP TABLE public."CanvasVersion"');
      await assertKnownProjectTables(tx);
    })).rejects.toThrow('MISSING_PROJECT_TABLE');
    await expect(assertKnownProjectTables(cleanupDb)).resolves.toBeUndefined();
  });
});
