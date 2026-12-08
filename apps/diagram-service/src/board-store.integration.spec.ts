/**
 * U05-D5, U05-D6 and the database half of U05-D11 on the isolated test database: board and personal-chat saves,
 * conflicts, receipts, CHECKs, grants, concurrent saves, deletion, reconciliation and tombstones.
 * Runs only with RUN_DATABASE_TESTS=1 after the unit 05 migration and runtime grants are applied (separate approval).
 * Synthetic random project IDs only.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { serializeProjectDeleted } from '../../../libs/diagram-access/src';
import { BoardDocument, BoardSaveRequest, PROJECT_SCOPE, boardFingerprint } from './board';
import { createBoardStore } from './board-store';
import { classifyDeletion } from './deletion-record';
import { createDeletionStore } from './deletion-store';
import { RECEIPT_LIMIT } from './diagram-store';
import { Prisma, PrismaClient } from './generated/client';
import { identityProbe } from './probe';
import { ExistenceCheck, reconcileMissingProject, reconciliationDryRun } from './reconciliation';
import { CLEANUP_TEST_ROLE, TEST_DATABASE, TEST_ROLE, validateCleanupTarget, validateRuntimeTarget } from './target';

const enabled = process.env.RUN_DATABASE_TESTS === '1' && !!process.env.DIAGRAM_CLEANUP_DATABASE_URL;
const actor = 'user_synthetic1';
const other = 'user_synthetic2';

(enabled ? describe : describe.skip)('V2.03 unit 05 board persistence on the isolated test database', () => {
  const clients: PrismaClient[] = [];
  const client = (url: string) => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 2000, query_timeout: 2000, statement_timeout: 2000 }) });
    clients.push(prisma);
    return prisma;
  };
  let api: PrismaClient, cleanupDb: PrismaClient;
  let store: ReturnType<typeof createBoardStore>, cleanup: ReturnType<typeof createDeletionStore>;
  let projectId: string;
  let offset = 0;

  beforeAll(() => {
    const apiUrl = process.env.DIAGRAM_DATABASE_URL ?? '';
    const cleanupUrl = process.env.DIAGRAM_CLEANUP_DATABASE_URL ?? '';
    validateRuntimeTarget(apiUrl, true, process.env);
    validateCleanupTarget(cleanupUrl, process.env);
    api = client(apiUrl); cleanupDb = client(cleanupUrl);
    store = createBoardStore(api, { database: TEST_DATABASE, role: TEST_ROLE });
    cleanup = createDeletionStore(cleanupDb, { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE });
  });
  beforeEach(() => { projectId = randomUUID(); });
  afterAll(async () => { await Promise.all(clients.map((c) => c.$disconnect().catch(() => undefined))); });

  const board = (title = 'Kafka') => ({ format: 1, diagrams: [{ key: 'k1', row: 0, header: { board: { title } }, steps: [], previous: [] }], edits: { over: {}, added: [], removed: [], order: [] } });
  const chat = (text = 'What is Kafka?') => ({ format: 1, messages: [{ role: 'user', text }] });
  const save = (expectedRevision: number, document: BoardDocument = board(), by = actor, operationId = randomUUID(), scope = PROJECT_SCOPE) => {
    const request: BoardSaveRequest = { operationId, expectedRevision, schemaVersion: 1, document };
    return store.save(projectId, scope, by, request, boardFingerprint(by, projectId, scope, request));
  };
  const saveChat = (expectedRevision: number, by = actor, text?: string) => save(expectedRevision, chat(text), by, randomUUID(), by);
  const deliver = () => {
    const value = Buffer.from(serializeProjectDeleted({ eventId: randomUUID(), eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId, occurredAt: new Date().toISOString() } as never));
    const record = { topic: 'archloom-test-v203-board', partition: 0, offset: String(Date.now() * 1000 + offset++), key: Buffer.from(projectId), value };
    return cleanup.apply(record, classifyDeletion(value, record.key));
  };
  const rows = async () => (await cleanupDb.$queryRaw<{ boards: number; receipts: number }[]>`
    SELECT (SELECT count(*)::int FROM "Board" WHERE "projectId" = ${projectId}::uuid) AS boards,
           (SELECT count(*)::int FROM "BoardSaveOperation" WHERE "projectId" = ${projectId}::uuid) AS receipts`)[0];

  /** Raw fixture writes only after the writing connection proves it is the isolated test database and runtime role. */
  const fixture = (write: (tx: Prisma.TransactionClient) => Promise<unknown>) => api.$transaction(async (tx) => {
    await identityProbe(() => tx.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`, { database: TEST_DATABASE, role: TEST_ROLE })();
    return write(tx);
  });
  const setRevision = (revision: number) => fixture((tx) => tx.$executeRaw`UPDATE "Board" SET "revision" = ${revision}::int WHERE "projectId" = ${projectId}::uuid AND "scope" = 'project'`);
  const ageReceipt = (interval: string, revision: number, request: BoardSaveRequest) => fixture((tx) => tx.$executeRaw`
    INSERT INTO "BoardSaveOperation" ("projectId", "scope", "operationId", "actorId", "requestHash", "revision", "committedAt")
    VALUES (${projectId}::uuid, 'project', ${request.operationId}::uuid, ${actor}, ${boardFingerprint(actor, projectId, PROJECT_SCOPE, request)}, ${revision}::int, clock_timestamp() - ${interval}::text::interval)`);
  const receiptRevisions = async () => (await api.$queryRaw<{ revision: number }[]>`
    SELECT "revision" FROM "BoardSaveOperation" WHERE "projectId" = ${projectId}::uuid ORDER BY "revision"`).map((r) => r.revision);

  it('empty, first save, next save, conflict, replay and key reuse', async () => {
    expect(await store.load(projectId, PROJECT_SCOPE)).toEqual({ schemaVersion: 1, revision: 0, document: null, updatedAt: null });
    const operationId = randomUUID();
    expect(await save(0, board(), actor, operationId)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await save(0, board(), actor, operationId)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await save(0, board('changed'), actor, operationId)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await save(0, board(), other, operationId)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await save(1, board('second'))).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await save(1, board('stale'))).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 2 });
    // a retry of a commit whose answer was lost replays, even though the revision moved on
    expect(await save(0, board(), actor, operationId)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await store.load(projectId, PROJECT_SCOPE)).toMatchObject({ revision: 2, document: board('second') });
    expect(await rows()).toEqual({ boards: 1, receipts: 2 });
  });

  it('concurrent saves on one revision: exactly one wins', async () => {
    const first = await Promise.all([save(0, board('a')), save(0, board('b')), save(0, board('c'))]);
    expect(first.map((r) => r.outcome).sort()).toEqual(['REVISION_CONFLICT', 'REVISION_CONFLICT', 'SAVED']);
    const next = await Promise.all([save(1, board('d')), save(1, board('e'))]);
    expect(next.map((r) => r.outcome).sort()).toEqual(['REVISION_CONFLICT', 'SAVED']);
  });

  it('keeps each member\'s chat apart from the board and from other members', async () => {
    await save(0);
    expect(await saveChat(0, actor, 'mine')).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await saveChat(0, other, 'theirs')).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await store.load(projectId, actor)).toMatchObject({ document: chat('mine') });
    expect(await store.load(projectId, other)).toMatchObject({ document: chat('theirs') });
    expect(JSON.stringify(await store.load(projectId, PROJECT_SCOPE))).not.toContain('mine');
    expect(await rows()).toEqual({ boards: 3, receipts: 3 });
  });

  it('honours receipts for just under 24 hours and not after; an expired ID may start a new save, whose pruning removes the old row', async () => {
    await save(0); await setRevision(5);
    const y = randomUUID(), o = randomUUID();
    const young: BoardSaveRequest = { operationId: y, expectedRevision: 3, schemaVersion: 1, document: board('young') };
    const old: BoardSaveRequest = { operationId: o, expectedRevision: 2, schemaVersion: 1, document: board('old') };
    await ageReceipt('23:59:30', 4, young); await ageReceipt('24:00:01', 3, old);
    expect(await save(3, board('young'), actor, y)).toMatchObject({ outcome: 'SAVED', revision: 4 });
    expect(await save(2, board('old'), actor, o)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 5 });
    expect(await save(5, board('old'), actor, o)).toMatchObject({ outcome: 'SAVED', revision: 6 });
    expect(await receiptRevisions()).toEqual([1, 4, 6]);
  });

  it('keeps at most 1,000 receipts per board, evicting the oldest revision', async () => {
    const first = randomUUID();
    await save(0, board(), actor, first); await setRevision(RECEIPT_LIMIT);
    await fixture((tx) => tx.$executeRaw`INSERT INTO "BoardSaveOperation" SELECT ${projectId}::uuid, 'project', gen_random_uuid(), ${actor}, repeat('0', 64), g, clock_timestamp() FROM generate_series(2, ${RECEIPT_LIMIT}::int) g`);
    expect((await rows()).receipts).toBe(RECEIPT_LIMIT);
    expect(await save(0, board(), actor, first)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await save(RECEIPT_LIMIT, board('next'))).toMatchObject({ outcome: 'SAVED', revision: RECEIPT_LIMIT + 1 });
    expect((await rows()).receipts).toBe(RECEIPT_LIMIT);
    expect(await save(0, board(), actor, first)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: RECEIPT_LIMIT + 1 });
  });

  it('CHECKs and grants refuse what the API role must not do', async () => {
    await save(0); await saveChat(0);
    const refuse = (statement: Promise<unknown>) => expect(statement).rejects.toThrow();
    await refuse(api.$executeRaw`UPDATE "Board" SET "revision" = 0 WHERE "projectId" = ${projectId}::uuid`);
    await refuse(api.$executeRaw`UPDATE "Board" SET "document" = '{"format":1,"messages":[]}'::jsonb WHERE "projectId" = ${projectId}::uuid AND "scope" = 'project'`);
    await refuse(api.$executeRaw`UPDATE "Board" SET "document" = '{"format":2,"messages":[]}'::jsonb WHERE "projectId" = ${projectId}::uuid AND "scope" = ${actor}`);
    await refuse(api.$executeRaw`UPDATE "Board" SET "updatedBy" = ${other} WHERE "projectId" = ${projectId}::uuid AND "scope" = ${actor}`);
    await refuse(api.$executeRaw`UPDATE "Board" SET "scope" = ${other} WHERE "projectId" = ${projectId}::uuid AND "scope" = ${actor}`);
    await refuse(api.$executeRaw`UPDATE "Board" SET "createdAt" = now() WHERE "projectId" = ${projectId}::uuid`);
    await refuse(api.$executeRaw`DELETE FROM "Board" WHERE "projectId" = ${projectId}::uuid`);
    await refuse(api.$executeRaw`UPDATE "BoardSaveOperation" SET "revision" = 9 WHERE "projectId" = ${projectId}::uuid`);
    await refuse(api.$executeRaw`
      INSERT INTO "Board" ("projectId", "scope", "document", "schemaVersion", "revision", "createdAt", "updatedAt", "updatedBy")
      VALUES (${randomUUID()}::uuid, 'everyone', '{"format":1,"messages":[]}'::jsonb, 1, 1, now(), now(), ${actor})`);
  });

  it('project deletion removes the board, chats and receipts with the diagram rows; the tombstone stops any recreation', async () => {
    const retried = randomUUID();
    await save(0, board(), actor, retried); await save(1, board('again')); await saveChat(0); await saveChat(0, other);
    expect(await rows()).toEqual({ boards: 3, receipts: 4 });
    expect(await deliver()).toMatchObject({ outcome: 'DELETED' });
    expect(await rows()).toEqual({ boards: 0, receipts: 0 });
    expect(await store.load(projectId, PROJECT_SCOPE)).toEqual({ outcome: 'DELETED' });
    expect(await store.load(projectId, actor)).toEqual({ outcome: 'DELETED' });
    expect(await save(0)).toEqual({ outcome: 'DELETED' });
    expect(await save(0, board(), actor, retried)).toEqual({ outcome: 'DELETED' });
    expect(await saveChat(0)).toEqual({ outcome: 'DELETED' });
    expect(await rows()).toEqual({ boards: 0, receipts: 0 });
  });

  it('reconciliation lists a board-only project and removes it atomically', async () => {
    await save(0); await saveChat(0);
    const check: ExistenceCheck = async (id) => (id === projectId ? 'MISSING' : 'EXISTS');
    const dryRun = await reconciliationDryRun(api, { database: TEST_DATABASE, role: TEST_ROLE }, check);
    expect(dryRun.missing).toContain(projectId);
    expect(await reconcileMissingProject(cleanupDb, { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE }, projectId, check)).toMatchObject({ outcome: 'DELETED' });
    expect(await rows()).toEqual({ boards: 0, receipts: 0 });
    expect(await save(1)).toEqual({ outcome: 'DELETED' });
  });
});
