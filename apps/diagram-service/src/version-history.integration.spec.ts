/**
 * Feature 13.06 on the isolated test database: checkpoints, restore, deletion cleanup, tombstones and lock ordering.
 * Two real roles: the restricted API role and the restricted cleanup role. Every write goes through the stores, whose
 * first statement proves database and role on the very connection. Synthetic random project IDs only.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { serializeProjectDeleted } from '../../../libs/diagram-access/src';
import { classifyDeletion } from './deletion-record';
import { createDeletionStore } from './deletion-store';
import { LOCK_NAMESPACE, VERSION_LIMIT, createDiagramStore } from './diagram-store';
import { PrismaClient } from './generated/client';
import { Existence, reconcileMissingProject, reconciliationDryRun } from './reconciliation';
import { CreateVersionRequest, SaveRequest, createVersionFingerprint, fingerprint, restoreFingerprint } from './snapshot';
import { CLEANUP_TEST_ROLE, TEST_DATABASE, TEST_ROLE, validateCleanupTarget, validateRuntimeTarget } from './target';

const enabled = process.env.RUN_DATABASE_TESTS === '1' && !!process.env.DIAGRAM_CLEANUP_DATABASE_URL;
const actor = 'user_synthetic1';
const other = 'user_synthetic2';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

(enabled ? describe : describe.skip)('13.06 version history and deletion on the isolated test database', () => {
  const clients: PrismaClient[] = [];
  const client = (url: string, max = 10) => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max, connectionTimeoutMillis: 2000, query_timeout: 2000, statement_timeout: 2000 }) });
    clients.push(prisma);
    return prisma;
  };
  let api: PrismaClient, apiTwo: PrismaClient, cleanupDb: PrismaClient;
  let store: ReturnType<typeof createDiagramStore>, storeTwo: ReturnType<typeof createDiagramStore>, cleanup: ReturnType<typeof createDeletionStore>;
  let projectId: string;
  let offset = 0;

  beforeAll(() => {
    const apiUrl = process.env.DIAGRAM_DATABASE_URL ?? '';
    const cleanupUrl = process.env.DIAGRAM_CLEANUP_DATABASE_URL ?? '';
    validateRuntimeTarget(apiUrl, true, process.env);
    validateCleanupTarget(cleanupUrl, process.env);
    api = client(apiUrl); apiTwo = client(apiUrl); cleanupDb = client(cleanupUrl);
    store = createDiagramStore(api, { database: TEST_DATABASE, role: TEST_ROLE });
    storeTwo = createDiagramStore(apiTwo, { database: TEST_DATABASE, role: TEST_ROLE });
    cleanup = createDeletionStore(cleanupDb, { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE });
  });
  beforeEach(() => { projectId = randomUUID(); });
  afterAll(async () => { await Promise.all(clients.map((c) => c.$disconnect().catch(() => undefined))); });

  const graph = (x = 1) => ({ nodes: [{ id: randomUUID(), componentId: 'backend', position: { x, y: 2 } }], edges: [] });
  const save = (expectedRevision: number, snapshot = graph(), s = store, by = actor) => {
    const request: SaveRequest = { operationId: randomUUID(), expectedRevision, schemaVersion: 1, snapshot };
    return s.save(projectId, by, request, fingerprint(by, projectId, request)).then((result) => ({ result, request }));
  };
  const create = (expectedRevision: number, name = 'Checkpoint', operationId = randomUUID(), s = store, by = actor) => {
    const request: CreateVersionRequest = { operationId, expectedRevision, name };
    return s.createVersion(projectId, by, request, createVersionFingerprint(by, projectId, request));
  };
  const restore = (versionId: string, expectedRevision: number, operationId = randomUUID(), by = actor) =>
    store.restore(projectId, by, versionId, { operationId, expectedRevision }, restoreFingerprint(by, projectId, versionId, { operationId, expectedRevision }));
  const event = (project = projectId, eventId = randomUUID()) => ({ eventId, eventType: 'PROJECT_DELETED' as const, schemaVersion: 1 as const, projectId: project, occurredAt: new Date().toISOString() });
  const source = () => ({ topic: 'archloom-test-1306-integration', partition: 0, offset: String(Date.now() * 1000 + offset++) });
  const deliver = (e: object, key = (e as { projectId: string }).projectId, raw?: Buffer) => {
    const value = raw ?? Buffer.from(serializeProjectDeleted(e as never));
    const record = { ...source(), key: Buffer.from(key), value };
    return cleanup.apply(record, classifyDeletion(value, record.key));
  };
  const rows = async () => {
    const [counts] = await cleanupDb.$queryRaw<{ diagrams: number; versions: number; receipts: number; markers: number }[]>`
      SELECT (SELECT count(*)::int FROM "Diagram" WHERE "projectId" = ${projectId}::uuid) AS diagrams,
             (SELECT count(*)::int FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid) AS versions,
             (SELECT count(*)::int FROM "DiagramSaveOperation" WHERE "projectId" = ${projectId}::uuid) AS receipts,
             (SELECT count(*)::int FROM "DiagramDeletionTombstone" WHERE "projectId" = ${projectId}::uuid) AS markers`;
    return counts;
  };
  /** Holds the project's advisory lock in a separate transaction until released. */
  const holdLock = (prisma: PrismaClient) => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => { locked = resolve; });
    const done = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_NAMESPACE}::text || ${projectId}::uuid::text, 0))`;
      locked();
      await released;
    }, { timeout: 4000 });
    return { ready, release, done };
  };

  it('D2: the API role cannot delete content or write markers; the cleanup role cannot update or touch other tables', async () => {
    await save(0);
    await expect(api.$executeRaw`DELETE FROM "Diagram" WHERE "projectId" = ${projectId}::uuid`).rejects.toThrow();
    await expect(api.$executeRaw`DELETE FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid`).rejects.toThrow();
    await expect(api.$executeRaw`INSERT INTO "DiagramDeletionTombstone" VALUES (${projectId}::uuid, ${randomUUID()}::uuid, ${'0'.repeat(64)}, now(), now(), 'RECONCILIATION', NULL, NULL, NULL)`).rejects.toThrow();
    await expect(cleanupDb.$executeRaw`UPDATE "Diagram" SET "revision" = 9 WHERE "projectId" = ${projectId}::uuid`).rejects.toThrow();
    await expect(cleanupDb.$executeRaw`TRUNCATE "DiagramVersion"`).rejects.toThrow();
    await expect(cleanupDb.$executeRaw`INSERT INTO "Diagram" VALUES (${randomUUID()}::uuid, '{"nodes":[],"edges":[]}', 1, 1, now(), now(), ${actor})`).rejects.toThrow();
    expect(await deliver(event())).toMatchObject({ outcome: 'DELETED' });
  });

  it('D3: creation copies the stored snapshot, does not advance the revision; empty saved graph allowed; revision zero refused', async () => {
    expect(await create(1)).toEqual({ outcome: 'DIAGRAM_NOT_SAVED' });
    const { request } = await save(0, { nodes: [], edges: [] });
    const created = await create(1, 'Empty');
    expect(created).toMatchObject({ outcome: 'CREATED', version: { versionNumber: 1, sourceRevision: 1, name: 'Empty', createdBy: actor } });
    const { request: second } = await save(1);
    const v2 = await create(2, 'Second');
    if (v2.outcome !== 'CREATED' || created.outcome !== 'CREATED') throw new Error('expected creations');
    const detail = await store.getVersion(projectId, v2.version.id);
    expect(detail).toMatchObject({ versionNumber: 2, sourceRevision: 2, schemaVersion: 1, snapshot: second.snapshot });
    expect(await store.getVersion(projectId, created.version.id)).toMatchObject({ snapshot: request.snapshot });
    expect(await store.load(projectId)).toMatchObject({ revision: 2 });
    expect(await create(1)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 2 });
    const list = await store.listVersions(projectId);
    expect(Array.isArray(list) && list.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect(Array.isArray(list) && list.every((v) => !('snapshot' in v))).toBe(true);
    // Immutable even for an update attempt that reaches the table.
    await expect(api.$executeRaw`UPDATE "DiagramVersion" SET "name" = 'x' WHERE "projectId" = ${projectId}::uuid`).rejects.toThrow();
  });

  it('R2: a corrupt stored source fails closed and takes no checkpoint slot', async () => {
    await save(0);
    await api.$executeRaw`UPDATE "Diagram" SET "snapshot" = '{"nodes":[{"id":"not-a-uuid","componentId":"aws-ec2","position":{"x":0,"y":0}}],"edges":[]}'::jsonb WHERE "projectId" = ${projectId}::uuid`;
    await expect(create(1, 'Corrupt')).rejects.toThrow();
    expect(await store.listVersions(projectId)).toEqual([]);
  });
  it('D4: identical retry returns the original metadata, also after the cap; mismatched reuse is refused', async () => {
    await save(0);
    const operationId = randomUUID();
    const first = await create(1, 'Same', operationId);
    expect(await create(1, 'Same', operationId)).toEqual(first);
    expect(await create(1, 'Other', operationId)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await create(1, 'Same', operationId, store, other)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    for (let i = 2; i <= VERSION_LIMIT; i++) expect((await create(1, `V${i}`)).outcome).toBe('CREATED');
    expect(await create(1, 'Too many')).toEqual({ outcome: 'VERSION_LIMIT_REACHED' });
    expect(await create(1, 'Same', operationId)).toEqual(first);
    expect(await create(1, 'Other', operationId)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    const list = await store.listVersions(projectId);
    expect(Array.isArray(list) && list.length).toBe(VERSION_LIMIT);
  }, 60_000);

  it('D5: real concurrent creation from two instances never exceeds 50 and keeps numbers unique', async () => {
    await save(0);
    for (let i = 1; i <= 40; i++) await create(1, `Seed ${i}`);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => create(1, `Race ${i}`, randomUUID(), i % 2 ? store : storeTwo)));
    expect(results.filter((r) => r.outcome === 'CREATED')).toHaveLength(10);
    expect(results.filter((r) => r.outcome === 'VERSION_LIMIT_REACHED')).toHaveLength(10);
    const list = await store.listVersions(projectId);
    if (!Array.isArray(list)) throw new Error('expected list');
    expect(list.map((v) => v.versionNumber)).toEqual(Array.from({ length: 50 }, (_, i) => 50 - i));
  }, 60_000);

  it('D6: versions are scoped by project and version ID', async () => {
    await save(0);
    const created = await create(1);
    if (created.outcome !== 'CREATED') throw new Error('expected creation');
    const elsewhere = projectId;
    projectId = randomUUID();
    await save(0);
    expect(await store.getVersion(projectId, created.version.id)).toEqual({ outcome: 'VERSION_NOT_FOUND' });
    expect(await restore(created.version.id, 1)).toEqual({ outcome: 'VERSION_NOT_FOUND' });
    expect(await store.listVersions(projectId)).toEqual([]);
    expect(await store.getVersion(elsewhere, randomUUID())).toEqual({ outcome: 'VERSION_NOT_FOUND' });
  });

  it('D8/D9: restore is atomic, keeps history, replays exactly, refuses mismatches and reports real conflicts', async () => {
    const { request: original } = await save(0);
    const created = await create(1, 'Original');
    if (created.outcome !== 'CREATED') throw new Error('expected creation');
    await save(1);
    const operationId = randomUUID();
    const restored = await restore(created.version.id, 2, operationId);
    expect(restored).toMatchObject({ outcome: 'SAVED', revision: 3 });
    expect(await store.load(projectId)).toMatchObject({ revision: 3, snapshot: original.snapshot });
    expect(await rows()).toMatchObject({ versions: 1, receipts: 3 });
    // Exact retry after a later save still gets its original receipt, never a second write.
    await save(3);
    expect(await restore(created.version.id, 2, operationId)).toEqual(restored);
    expect(await store.load(projectId)).toMatchObject({ revision: 4 });
    // Same operation ID: another version, another actor, or a save in the shared namespace are all refused.
    const v2 = await create(4, 'Later');
    if (v2.outcome !== 'CREATED') throw new Error('expected creation');
    expect(await restore(v2.version.id, 2, operationId)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await restore(created.version.id, 2, operationId, other)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    const saveRequest: SaveRequest = { operationId, expectedRevision: 4, schemaVersion: 1, snapshot: graph() };
    expect(await store.save(projectId, actor, saveRequest, fingerprint(actor, projectId, saveRequest))).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await restore(created.version.id, 2)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 4 });
    expect(await restore(randomUUID(), 4)).toEqual({ outcome: 'VERSION_NOT_FOUND' });
  });

  it('D9: after the 24 h receipt window a retry is not replayed and cannot write over newer content', async () => {
    await save(0);
    const created = await create(1);
    if (created.outcome !== 'CREATED') throw new Error('expected creation');
    const operationId = randomUUID();
    expect(await restore(created.version.id, 1, operationId)).toMatchObject({ outcome: 'SAVED', revision: 2 });
    // Age only this receipt (API role may delete receipts, as pruning does), as if 24 hours had passed.
    await api.$executeRaw`DELETE FROM "DiagramSaveOperation" WHERE "projectId" = ${projectId}::uuid AND "operationId" = ${operationId}::uuid`;
    expect(await restore(created.version.id, 1, operationId)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 2 });
  });

  it('D15/D17: one deletion removes diagram, versions and receipts atomically; a project without a diagram still gets a marker', async () => {
    await save(0); await create(1); await save(1); await create(2);
    expect(await rows()).toEqual({ diagrams: 1, versions: 2, receipts: 2, markers: 0 });
    const e = event();
    expect(await deliver(e)).toEqual({ outcome: 'DELETED', diagrams: 1, versions: 2, receipts: 2 });
    expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
    expect(await deliver(e)).toEqual({ outcome: 'DUPLICATE' });
    projectId = randomUUID();
    expect(await deliver(event())).toEqual({ outcome: 'DELETED', diagrams: 0, versions: 0, receipts: 0 });
    expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
  });

  it('D15: a cleanup that fails part-way commits nothing', async () => {
    await save(0); await create(1);
    // Another transaction holds the diagram row: the cleanup's DELETE waits past its limits and the transaction aborts.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => { release = resolve; });
    const holder = api.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Diagram" WHERE "projectId" = ${projectId}::uuid FOR UPDATE`;
      await released;
    }, { timeout: 6000 });
    await sleep(100);
    await expect(deliver(event())).rejects.toThrow();
    release(); await holder;
    expect(await rows()).toEqual({ diagrams: 1, versions: 1, receipts: 1, markers: 0 });
    expect(await deliver(event())).toMatchObject({ outcome: 'DELETED' });
  }, 20_000);

  it('R10: after the marker every read and mutation answers DELETED, including a first save and a committed retry', async () => {
    const { result, request } = await save(0);
    expect(result).toMatchObject({ outcome: 'SAVED' });
    const created = await create(1);
    if (created.outcome !== 'CREATED') throw new Error('expected creation');
    await deliver(event());
    expect(await store.save(projectId, actor, request, fingerprint(actor, projectId, request))).toEqual({ outcome: 'DELETED' });
    expect((await save(0)).result).toEqual({ outcome: 'DELETED' });
    expect(await create(1)).toEqual({ outcome: 'DELETED' });
    expect(await restore(created.version.id, 1)).toEqual({ outcome: 'DELETED' });
    expect(await store.load(projectId)).toEqual({ outcome: 'DELETED' });
    expect(await store.listVersions(projectId)).toEqual({ outcome: 'DELETED' });
    expect(await store.getVersion(projectId, created.version.id)).toEqual({ outcome: 'DELETED' });
    expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
  });

  describe('D16: concurrent mutation vs deletion in both lock orders', () => {
    const mutations: [string, () => Promise<unknown>][] = [
      ['first save', () => save(0).then((r) => r.result)],
      ['save', () => save(1).then((r) => r.result)],
      ['checkpoint creation', () => create(1)],
    ];
    it.each(mutations)('%s queued before the deletion commits and is then removed', async (name, mutation) => {
      if (name !== 'first save') await save(0);
      const hold = holdLock(api);
      await hold.ready;
      const first = mutation();
      await sleep(150);
      const deletion = deliver(event());
      await sleep(150);
      hold.release(); await hold.done;
      expect((await first as { outcome: string }).outcome).toMatch(/^(SAVED|CREATED)$/);
      expect(await deletion).toMatchObject({ outcome: 'DELETED' });
      expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
    }, 20_000);
    it.each(mutations)('%s queued after the deletion is refused and recreates nothing', async (name, mutation) => {
      if (name !== 'first save') await save(0);
      const hold = holdLock(api);
      await hold.ready;
      const deletion = deliver(event());
      await sleep(150);
      const later = mutation();
      await sleep(150);
      hold.release(); await hold.done;
      expect(await deletion).toMatchObject({ outcome: 'DELETED' });
      expect(await later).toEqual({ outcome: 'DELETED' });
      expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
    }, 20_000);
    it('restore queued on either side of the deletion', async () => {
      for (const restoreFirst of [true, false]) {
        projectId = randomUUID();
        await save(0);
        const created = await create(1);
        if (created.outcome !== 'CREATED') throw new Error('expected creation');
        const hold = holdLock(api);
        await hold.ready;
        const a = restoreFirst ? restore(created.version.id, 1) : deliver(event());
        await sleep(150);
        const b = restoreFirst ? deliver(event()) : restore(created.version.id, 1);
        await sleep(150);
        hold.release(); await hold.done;
        const [ra, rb] = await Promise.all([a, b]);
        expect(restoreFirst ? [ra.outcome, rb.outcome] : [ra.outcome, rb.outcome]).toEqual(restoreFirst ? ['SAVED', 'DELETED'] : ['DELETED', 'DELETED']);
        expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
      }
    }, 30_000);
    it('a burst of saves racing one deletion never leaves content behind the marker', async () => {
      await save(0);
      const results = await Promise.all([
        ...Array.from({ length: 8 }, (_, i) => save(1, graph(i), i % 2 ? store : storeTwo).then((r) => r.result.outcome)),
        deliver(event()).then((r) => r.outcome),
      ]);
      expect(results).toContain('DELETED');
      expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
    }, 20_000);
  });

  describe('D18: malformed, conflicting and wrong-key records are quarantined without mutation', () => {
    const quarantined = async () => (await cleanupDb.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "DiagramDeletionQuarantine" WHERE "topic" = 'archloom-test-1306-integration'`)[0].n;
    it.each<[string, () => [object, string, Buffer?]]>([
      ['wrong key', () => [event(), randomUUID()]],
      ['unknown field', () => [{ ...event(), extra: 1 }, projectId]],
      ['wrong version', () => [{ ...event(), schemaVersion: 2 }, projectId]],
      ['uppercase UUID', () => [{ ...event(), projectId: projectId.toUpperCase() }, projectId.toUpperCase()]],
      ['non-UTC timestamp', () => [{ ...event(), occurredAt: '2026-12-04T10:00:00+05:30' }, projectId]],
      ['not JSON', () => [{}, projectId, Buffer.from('{"eventId":')]],
      ['oversized', () => [{}, projectId, Buffer.alloc(16 * 1024 + 1, 32)]],
    ])('%s', async (_name, make) => {
      await save(0);
      const before = await quarantined();
      const [e, key, raw] = make();
      expect(await deliver(e, key, raw ?? Buffer.from(JSON.stringify(e)))).toEqual({ outcome: 'QUARANTINED', reason: 'INVALID_EVENT' });
      expect(await quarantined()).toBe(before + 1);
      expect(await rows()).toEqual({ diagrams: 1, versions: 0, receipts: 1, markers: 0 });
    });
    it('a different deletion identity for a deleted project never overrides the first', async () => {
      const first = event();
      await deliver(first);
      const [marker] = await cleanupDb.$queryRaw<{ eventId: string }[]>`SELECT "eventId"::text AS "eventId" FROM "DiagramDeletionTombstone" WHERE "projectId" = ${projectId}::uuid`;
      expect(await deliver(event())).toEqual({ outcome: 'QUARANTINED', reason: 'IDENTITY_CONFLICT' });
      expect(await deliver({ ...first, occurredAt: new Date(Date.now() + 1000).toISOString() })).toEqual({ outcome: 'QUARANTINED', reason: 'IDENTITY_CONFLICT' });
      // The same event ID claimed for another project.
      const reused = { ...first, projectId: randomUUID() };
      expect(await deliver(reused, reused.projectId)).toEqual({ outcome: 'QUARANTINED', reason: 'IDENTITY_CONFLICT' });
      const [after] = await cleanupDb.$queryRaw<{ eventId: string }[]>`SELECT "eventId"::text AS "eventId" FROM "DiagramDeletionTombstone" WHERE "projectId" = ${projectId}::uuid`;
      expect(after).toEqual(marker);
    });
    it('the same source coordinate with different bytes stops processing', async () => {
      const coordinate = source();
      const bad = Buffer.from('not json');
      await cleanup.apply({ ...coordinate, key: Buffer.from(projectId), value: bad }, classifyDeletion(bad, Buffer.from(projectId)));
      const other = Buffer.from('also not json');
      await expect(cleanup.apply({ ...coordinate, key: Buffer.from(projectId), value: other }, classifyDeletion(other, Buffer.from(projectId)))).rejects.toThrow('SOURCE_COORDINATE_CONFLICT');
    });
  });

  describe('D19: historical orphan dry-run and reconciliation (synthetic fixtures only)', () => {
    const ids = () => ({ live: randomUUID(), orphan: randomUUID(), unknown: randomUUID(), deleted: randomUUID() });
    const seed = async (id: string) => { projectId = id; await save(0); await create(1); };
    const proof = (map: Record<string, Existence>) => async (id: string): Promise<Existence> => map[id] ?? 'EXISTS';
    const tombstone = (id: string) => cleanupDb.$queryRaw<{ provenance: string }[]>`SELECT "provenance" FROM "DiagramDeletionTombstone" WHERE "projectId" = ${id}::uuid`;
    it('classifies without changing anything; deleted projects are not candidates; uncertain fails closed', async () => {
      const p = ids();
      for (const id of Object.values(p)) await seed(id);
      projectId = p.deleted; await deliver(event());
      const before = await Promise.all(Object.values(p).map((id) => { projectId = id; return rows(); }));
      const check = proof({ [p.live]: 'EXISTS', [p.orphan]: 'MISSING', [p.unknown]: 'UNCERTAIN', [p.deleted]: 'MISSING' });
      const result = await reconciliationDryRun(api, { database: TEST_DATABASE, role: TEST_ROLE }, check);
      expect(result.missing).toContain(p.orphan);
      expect(result.uncertain).toContain(p.unknown);
      expect([...result.missing, ...result.uncertain]).not.toContain(p.live);
      expect([...result.missing, ...result.uncertain]).not.toContain(p.deleted);
      const after = await Promise.all(Object.values(p).map((id) => { projectId = id; return rows(); }));
      expect(after).toEqual(before);
    }, 30_000);
    it('the API role cannot run the cleanup; the cleanup role removes only a freshly proven orphan, under the shared marker', async () => {
      const p = ids();
      for (const id of [p.live, p.orphan, p.unknown]) await seed(id);
      const check = proof({ [p.live]: 'EXISTS', [p.orphan]: 'MISSING', [p.unknown]: 'UNCERTAIN' });
      const expected = { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE };
      await expect(reconcileMissingProject(api, { database: TEST_DATABASE, role: TEST_ROLE }, p.orphan, check)).rejects.toThrow();
      expect(await reconcileMissingProject(cleanupDb, expected, p.live, check)).toEqual({ outcome: 'REFUSED', existence: 'EXISTS' });
      expect(await reconcileMissingProject(cleanupDb, expected, p.unknown, check)).toEqual({ outcome: 'REFUSED', existence: 'UNCERTAIN' });
      expect(await reconcileMissingProject(cleanupDb, expected, p.orphan, check)).toEqual({ outcome: 'DELETED', diagrams: 1, versions: 1, receipts: 1 });
      expect(await reconcileMissingProject(cleanupDb, expected, p.orphan, check)).toEqual({ outcome: 'DUPLICATE' });
      expect(await tombstone(p.orphan)).toEqual([{ provenance: 'RECONCILIATION' }]);
      projectId = p.orphan;
      expect(await rows()).toEqual({ diagrams: 0, versions: 0, receipts: 0, markers: 1 });
      expect((await save(0)).result).toEqual({ outcome: 'DELETED' }); // no resurrection
      for (const id of [p.live, p.unknown]) { projectId = id; expect(await rows()).toMatchObject({ diagrams: 1, versions: 1, markers: 0 }); }
    }, 30_000);
  });
});
