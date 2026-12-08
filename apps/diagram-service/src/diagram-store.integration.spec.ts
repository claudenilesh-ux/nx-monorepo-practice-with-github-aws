import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { AddressInfo, Socket, connect, createServer } from 'node:net';
import { loadRuntimeConfig } from './config';
import { RECEIPT_LIMIT, createDiagramStore } from './diagram-store';
import { Prisma, PrismaClient } from './generated/client';
import { Identity, identityProbe } from './probe';
import { COMPONENT_IDS, SaveRequest, fingerprint } from './snapshot';
import { TEST_DATABASE, TEST_ROLE } from './target';

// Guarded like database-isolation.integration.spec.ts: isolated test database only, as the restricted runtime role.
// Fixtures use random project IDs; the runtime role cannot delete diagrams, so those synthetic rows stay behind.
const enabled = process.env.RUN_DATABASE_TESTS === '1';
const actor = 'user_synthetic1';

/** What every write in this file must land on: fixed, not derived from the configured URL. */
const ISOLATED: Identity = { database: TEST_DATABASE, role: TEST_ROLE };
const assertLive = (db: Pick<Prisma.TransactionClient, '$queryRaw'>, expected = ISOLATED) =>
  identityProbe(() => db.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`, expected)();
/** Raw fixture writes go only through here: the writing connection itself first proves its live database and role. */
const fixture = <T>(prisma: Pick<PrismaClient, '$transaction'>, write: (tx: Prisma.TransactionClient) => Promise<T>, expected = ISOLATED): Promise<T> =>
  prisma.$transaction(async (tx) => { await assertLive(tx, expected); return write(tx); });

// Needs no database: PostgreSQL's answer is simulated, as if a valid-looking URL had led somewhere else.
describe('fixture write guard', () => {
  const answering = (rows: { db: string; role: string }[] | Error) => {
    const tx = { $queryRaw: jest.fn(async () => { if (rows instanceof Error) throw rows; return rows; }) };
    return { $transaction: (work: (client: unknown) => Promise<unknown>) => work(tx) } as unknown as PrismaClient;
  };
  const live = { db: TEST_DATABASE, role: TEST_ROLE };
  it.each([
    ['development database', [{ ...live, db: 'archloom_diagrams' }]],
    ['project database', [{ ...live, db: 'archloom' }]],
    ['administrator role', [{ ...live, role: 'archloom_local' }]],
    ['development role', [{ ...live, role: 'archloom_diagrams_dev' }]],
    ['missing answer', []],
    ['failed identity query', new Error('unavailable')],
  ])('stops the write: %s', async (_name, rows) => {
    const write = jest.fn(async () => 1);
    await expect(fixture(answering(rows), write)).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
  });
  it('lets the write run on the isolated database and role', async () => {
    const write = jest.fn(async () => 1);
    await expect(fixture(answering([live]), write)).resolves.toBe(1);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

(enabled ? describe : describe.skip)('diagram store on the isolated test database', () => {
  let url: string;
  let projectId: string;
  const clients: PrismaClient[] = [];
  /** A service instance of its own: separate client and pool, configured like main.ts. */
  const instance = (connectionString = url, expected: Identity = ISOLATED, timeoutMs = 2000, max = 10, name = 'diagram-store-spec') => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max, application_name: name, connectionTimeoutMillis: timeoutMs, query_timeout: timeoutMs, statement_timeout: timeoutMs }) });
    clients.push(prisma);
    const store = createDiagramStore(prisma, expected);
    return { prisma, load: store.load, save: (request: SaveRequest, by = actor) => store.save(projectId, by, request, fingerprint(by, projectId, request)) };
  };
  let one: ReturnType<typeof instance>;
  let two: ReturnType<typeof instance>;

  const request = (expectedRevision: number, extra: Partial<SaveRequest> = {}): SaveRequest =>
    ({ operationId: randomUUID(), expectedRevision, schemaVersion: 1, snapshot: { nodes: [{ id: randomUUID(), componentId: 'backend', position: { x: 1, y: 2 } }], edges: [] }, ...extra });
  const counts = async () => ({ diagrams: await one.prisma.diagram.count({ where: { projectId } }), receipts: await one.prisma.diagramSaveOperation.count({ where: { projectId } }) });
  const ageReceipt = (interval: string, revision: number, operationId: string = randomUUID(), hash = '0'.repeat(64)) => fixture(one.prisma, (tx) => tx.$executeRaw`
    INSERT INTO "DiagramSaveOperation" VALUES (${projectId}::uuid, ${operationId}::uuid, ${actor}, ${hash}, ${revision}::int, clock_timestamp() - ${interval}::text::interval)`);
  const seed = (revision: number) => fixture(one.prisma, (tx) => tx.$executeRaw`
    INSERT INTO "Diagram" VALUES (${projectId}::uuid, '{"nodes":[],"edges":[]}', 1, ${revision}::int, now(), now(), ${actor})`);

  beforeAll(() => { url = loadRuntimeConfig().url; one = instance(); two = instance(); });
  beforeEach(() => { projectId = randomUUID(); });
  afterAll(async () => { await Promise.all(clients.map((client) => client.$disconnect().catch(() => undefined))); });

  // Catalog lookups only: a wrong grant must fail this test, not execute something destructive.
  it('gives the runtime role only the approved privileges', async () => {
    const tables = await one.prisma.$queryRaw<{ name: string; granted: string[]; owner: boolean }[]>`
      SELECT c.relname::text AS name, pg_has_role(current_user, c.relowner, 'MEMBER') AS owner,
        ARRAY(SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p WHERE has_table_privilege(c.oid, p)) AS granted
      FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace ORDER BY 1`;
    expect(tables).toEqual([
      // V2.03 unit 05: the board tables follow the diagram pattern (no DELETE on the document, receipts pruned).
      { name: 'Board', owner: false, granted: ['SELECT', 'INSERT'] },
      { name: 'BoardSaveOperation', owner: false, granted: ['SELECT', 'INSERT', 'DELETE'] },
      // V2.03C-U3: the canvas tables again; the write authority is read only (changed through the owner's functions).
      { name: 'CanvasDocument', owner: false, granted: ['SELECT', 'INSERT'] },
      { name: 'CanvasSaveOperation', owner: false, granted: ['SELECT', 'INSERT', 'DELETE'] },
      { name: 'CanvasVersion', owner: false, granted: ['SELECT', 'INSERT'] },
      { name: 'CanvasWriteAuthority', owner: false, granted: ['SELECT'] },
      { name: 'Diagram', owner: false, granted: ['SELECT', 'INSERT'] },
      // 13.06: markers read-only, quarantine not at all, versions insert-only.
      { name: 'DiagramDeletionQuarantine', owner: false, granted: [] },
      { name: 'DiagramDeletionTombstone', owner: false, granted: ['SELECT'] },
      { name: 'DiagramSaveOperation', owner: false, granted: ['SELECT', 'INSERT', 'DELETE'] },
      { name: 'DiagramVersion', owner: false, granted: ['SELECT', 'INSERT'] },
      { name: '_prisma_migrations', owner: false, granted: [] },
    ]);
    const updatable = await one.prisma.$queryRaw<{ name: string }[]>`
      SELECT c.relname || '.' || a.attname AS name FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
      WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped AND has_column_privilege(c.oid, a.attnum, 'UPDATE') ORDER BY 1`;
    expect(updatable.map((row) => row.name).sort()).toEqual([
      'Board.document', 'Board.revision', 'Board.schemaVersion', 'Board.updatedAt', 'Board.updatedBy',
      'CanvasDocument.document', 'CanvasDocument.identity', 'CanvasDocument.revision', 'CanvasDocument.schemaVersion', 'CanvasDocument.updatedAt', 'CanvasDocument.updatedBy',
      'Diagram.revision', 'Diagram.schemaVersion', 'Diagram.snapshot', 'Diagram.updatedAt', 'Diagram.updatedBy',
    ]);
  });
  it('enforces the database constraints', async () => {
    const insert = (snapshot: string, version: number, revision: number, by: string) => fixture(one.prisma, (tx) => tx.$executeRaw`INSERT INTO "Diagram" VALUES (${projectId}::uuid, ${snapshot}::jsonb, ${version}::int, ${revision}::int, now(), now(), ${by})`);
    const ok = '{"nodes":[],"edges":[]}';
    for (const [snapshot, version, revision, by] of [['[]', 1, 1, actor], ['{}', 1, 1, actor], ['{"nodes":{},"edges":[]}', 1, 1, actor], [ok, 2, 1, actor], [ok, 1, 0, actor], [ok, 1, 1, 'nobody']] as const) {
      await expect(insert(snapshot, version, revision, by)).rejects.toThrow(/check constraint/);
    }
    await expect(ageReceipt('0', 1)).rejects.toThrow(/foreign key/);
  });

  it('loads an absent diagram as revision 0 without creating a row', async () => {
    expect(await one.load(projectId)).toEqual({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    expect(await counts()).toEqual({ diagrams: 0, receipts: 0 });
  });
  it('round-trips a full-size snapshot and increments once per save', async () => {
    const ids = [...COMPONENT_IDS];
    const nodes = Array.from({ length: 500 }, (_, i) => ({ id: randomUUID(), componentId: ids[i % 12], position: { x: (Math.random() - 0.5) * 2e6, y: i ? 0.1 + 0.2 : 1e-7 } }));
    const edges = Array.from({ length: 2000 }, (_, i) => ({ id: randomUUID(), source: nodes[i % 500].id, target: nodes[(i + 1 + Math.floor(i / 500)) % 500].id, sourceHandle: 'out' as const, targetHandle: 'in' as const }));
    const first = await one.save(request(0, { snapshot: { nodes, edges } }));
    expect(first).toEqual({ outcome: 'SAVED', revision: 1, updatedAt: expect.any(Date) });
    expect(await two.load(projectId)).toEqual({ schemaVersion: 1, revision: 1, snapshot: { nodes, edges }, updatedAt: (first as { updatedAt: Date }).updatedAt });
    const next = request(1);
    const second = await two.save(next);
    expect(second).toMatchObject({ outcome: 'SAVED', revision: 2 });
    expect(await one.load(projectId)).toMatchObject({ revision: 2, snapshot: next.snapshot });
    expect(Math.abs(Date.now() - (second as { updatedAt: Date }).updatedAt.getTime())).toBeLessThan(10_000);
  });
  it('reports stale, future and absent revisions as conflicts', async () => {
    expect(await one.save(request(3))).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 0 });
    expect(await counts()).toEqual({ diagrams: 0, receipts: 0 });
    await one.save(request(0));
    for (const stale of [0, 2]) expect(await one.save(request(stale))).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 1 });
    expect(await counts()).toEqual({ diagrams: 1, receipts: 1 });
  });

  it('accepts exactly one of many concurrent first saves and later updates across instances', async () => {
    for (const revision of [0, 1, 2]) {
      const requests = Array.from({ length: 16 }, () => request(revision));
      const results = await Promise.all(requests.map((item, i) => (i % 2 ? one : two).save(item)));
      const winner = results.findIndex((result) => result.outcome === 'SAVED');
      expect(results.filter((result) => result.outcome === 'SAVED')).toHaveLength(1);
      expect(results.filter((result) => result.outcome === 'REVISION_CONFLICT' && result.currentRevision === revision + 1)).toHaveLength(15);
      expect(await one.load(projectId)).toMatchObject({ revision: revision + 1, snapshot: requests[winner].snapshot });
    }
    expect((await counts()).receipts).toBe(3);
  });
  it('commits concurrent duplicates once and gives everyone the same receipt', async () => {
    for (const revision of [0, 1]) {
      const same = request(revision);
      const results = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? one : two).save(same)));
      expect(new Set(results.map((result) => JSON.stringify(result))).size).toBe(1);
      expect(results[0]).toMatchObject({ outcome: 'SAVED', revision: revision + 1 });
    }
    expect((await counts()).receipts).toBe(2);
  });
  it('replays the original receipt after later saves and rejects mismatched reuse', async () => {
    const first = request(0);
    const original = await one.save(first);
    await two.save(request(1));
    expect(await two.save(first)).toEqual(original);
    for (const changed of [{ ...first, expectedRevision: 2 }, { ...first, snapshot: { nodes: [], edges: [] } }]) expect(await one.save(changed)).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await one.save(first, 'user_synthetic2')).toEqual({ outcome: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await one.load(projectId)).toMatchObject({ revision: 2 });
  });
  it('lets one of two concurrent payloads sharing an operation ID win', async () => {
    const a = request(0);
    const results = await Promise.all([one.save(a), two.save({ ...a, snapshot: { nodes: [], edges: [] } })]);
    expect(results.map((result) => result.outcome).sort()).toEqual(['IDEMPOTENCY_KEY_REUSED', 'SAVED']);
    expect(await counts()).toEqual({ diagrams: 1, receipts: 1 });
  });

  it('honours receipts for just under 24 hours and not after', async () => {
    await seed(5);
    const young = request(3); const old = request(2);
    await ageReceipt('23:59:30', 4, young.operationId, fingerprint(actor, projectId, young));
    await ageReceipt('24:00:01', 3, old.operationId, fingerprint(actor, projectId, old));
    expect(await one.save(young)).toMatchObject({ outcome: 'SAVED', revision: 4 });
    // Expired: no replay, and the revision check still applies.
    expect(await one.save(old)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: 5 });
    // The expired ID may start a genuinely new save, whose pruning removes the old row.
    expect(await one.save({ ...old, expectedRevision: 5 })).toMatchObject({ outcome: 'SAVED', revision: 6 });
    expect((await one.prisma.diagramSaveOperation.findMany({ where: { projectId }, orderBy: { revision: 'asc' } })).map((row) => row.revision)).toEqual([4, 6]);
  });
  it('keeps at most 1,000 receipts per diagram, evicting the oldest revision', async () => {
    await seed(RECEIPT_LIMIT);
    await fixture(one.prisma, (tx) => tx.$executeRaw`INSERT INTO "DiagramSaveOperation" SELECT ${projectId}::uuid, gen_random_uuid(), ${actor}, repeat('0', 64), g, clock_timestamp() FROM generate_series(2, ${RECEIPT_LIMIT}::int) g`);
    const oldest = request(0);
    await ageReceipt('0', 1, oldest.operationId, fingerprint(actor, projectId, oldest));
    expect((await counts()).receipts).toBe(RECEIPT_LIMIT);
    expect(await one.save(oldest)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    expect(await one.save(request(RECEIPT_LIMIT))).toMatchObject({ outcome: 'SAVED', revision: RECEIPT_LIMIT + 1 });
    expect((await counts()).receipts).toBe(RECEIPT_LIMIT);
    expect(await one.save(oldest)).toEqual({ outcome: 'REVISION_CONFLICT', currentRevision: RECEIPT_LIMIT + 1 });
  });

  it('rolls back the snapshot when the receipt cannot be written', async () => {
    await one.save(request(0));
    const before = await one.load(projectId);
    await ageReceipt('0', 2); // the next save's receipt will violate the (projectId, revision) key, after its UPDATE
    await expect(one.save(request(1))).rejects.toThrow();
    expect(await one.load(projectId)).toEqual(before);
    expect((await counts()).receipts).toBe(2);
  });
  it('refuses another database or role identity before touching data', async () => {
    const { database, role } = ISOLATED;
    for (const expected of [{ database: 'archloom_diagrams', role }, { database, role: 'archloom_diagrams_dev' }]) {
      const wrong = instance(url, expected);
      await expect(wrong.load(projectId)).rejects.toThrow('Unexpected database connection');
      await expect(wrong.save(request(0))).rejects.toThrow('Unexpected database connection');
    }
    expect(await counts()).toEqual({ diagrams: 0, receipts: 0 });
  });
  it('writes no raw fixture when the live identity is not the expected one', async () => {
    const insert = (tx: Prisma.TransactionClient) => tx.$executeRaw`INSERT INTO "Diagram" VALUES (${projectId}::uuid, '{"nodes":[],"edges":[]}', 1, 1, now(), now(), ${actor})`;
    for (const expected of [{ ...ISOLATED, database: 'archloom_diagrams' }, { ...ISOLATED, role: 'archloom_diagrams_dev' }]) {
      await expect(fixture(one.prisma, insert, expected)).rejects.toThrow('Unexpected database identity');
    }
    expect(await counts()).toEqual({ diagrams: 0, receipts: 0 });
  });
  it('never waits for a lock beyond its bounds, and changes nothing', async () => {
    await one.save(request(0));
    await two.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Diagram" WHERE "projectId" = ${projectId}::uuid FOR UPDATE`;
      const started = Date.now();
      await expect(one.save(request(1))).rejects.toThrow();
      expect(Date.now() - started).toBeLessThan(4500);
    }, { timeout: 10_000 });
    expect(await one.load(projectId)).toMatchObject({ revision: 1 });
  }, 15_000);

  /**
   * Loopback proxy to the test database that fails at the real COMMIT statement (its terminating zero byte excludes
   * "READ COMMITTED"): `mute` forwards it and withholds every answer, `drop` closes the connection instead of forwarding it.
   * `reached` proves that the receipt had been written before the fault. `stall` instead withholds answers from the
   * snapshot UPDATE on; `resume` delivers what was withheld, like a network that recovers.
   */
  async function proxied(initialFault: 'mute' | 'drop' | 'stall') {
    let fault: 'mute' | 'drop' | 'stall' | 'none' = initialFault;
    let wroteReceipt = false;
    let reached = false;
    const held: (() => void)[] = [];
    const sent: string[] = [];
    const target = new URL(url);
    const sockets = new Set<Socket>();
    let muted = false;
    const proxy = createServer((client) => {
      const upstream = connect(Number(target.port || 5432), target.hostname.replace(/[[\]]/g, ''));
      for (const socket of [client, upstream]) { sockets.add(socket); socket.on('error', () => undefined); }
      client.on('close', () => upstream.destroy()); upstream.on('close', () => client.destroy());
      upstream.on('data', (data) => { if (muted) held.push(() => client.write(data)); else client.write(data); });
      client.on('data', (data) => {
        const text = data.toString('latin1');
        wroteReceipt ||= text.includes('INSERT INTO "DiagramSaveOperation"');
        if (muted) sent.push(text);
        if (fault === 'stall' && text.includes('UPDATE "Diagram" SET')) { muted = true; reached = true; }
        const commit = (fault === 'mute' || fault === 'drop') && text.includes('COMMIT\0');
        if (commit) reached = wroteReceipt;
        if (commit && fault === 'drop') { client.destroy(); return; }
        if (commit) muted = true;
        upstream.write(data);
      });
    });
    await new Promise<void>((ready) => proxy.listen(0, '127.0.0.1', ready));
    const through = new URL(url); through.hostname = '127.0.0.1'; through.port = String((proxy.address() as AddressInfo).port);
    return { url: through.toString(), reached: () => reached, sentWhileStalled: () => sent, resume: () => { muted = false; fault = 'none'; held.splice(0).forEach((deliver) => deliver()); }, close: async () => { sockets.forEach((socket) => socket.destroy()); await new Promise<void>((done) => proxy.close(() => done())); } };
  }

  it('reconciles a commit whose answer was lost: the retry returns the one original receipt', async () => {
    const proxy = await proxied('mute');
    try {
      const uncertain = request(0);
      await expect(instance(proxy.url, ISOLATED).save(uncertain)).rejects.toThrow();
      expect(proxy.reached()).toBe(true);
      expect(await one.load(projectId)).toMatchObject({ revision: 1, snapshot: uncertain.snapshot });
      expect(await one.save(uncertain)).toMatchObject({ outcome: 'SAVED', revision: 1 });
      expect(await counts()).toEqual({ diagrams: 1, receipts: 1 });
    } finally { await proxy.close(); }
  }, 20_000);
  it('leaves nothing behind when the connection dies before COMMIT arrives, and the retry saves once', async () => {
    const proxy = await proxied('drop');
    try {
      const lost = request(0);
      await expect(instance(proxy.url, ISOLATED).save(lost)).rejects.toThrow();
      expect(proxy.reached()).toBe(true);
      expect(await counts()).toEqual({ diagrams: 0, receipts: 0 });
      expect(await one.save(lost)).toMatchObject({ outcome: 'SAVED', revision: 1 });
    } finally { await proxy.close(); }
  }, 20_000);
  it('never commits an abandoned update through a reused dirty connection', async () => {
    await one.save(request(0));
    const before = await one.load(projectId);
    const single = instance(url, ISOLATED, 2000, 1);
    // What a timed-out ROLLBACK leaves in the pool: an open transaction holding an uncommitted update.
    await single.prisma.$executeRawUnsafe('BEGIN');
    await assertLive(single.prisma); // a pool of one: the same connection, inside the transaction that writes
    await single.prisma.$executeRaw`UPDATE "Diagram" SET "revision" = 99 WHERE "projectId" = ${projectId}::uuid`;
    await expect(single.save(request(99))).rejects.toThrow('Unexpected database connection');
    expect(await one.load(projectId)).toEqual(before);
    expect(await single.save(request(1))).toMatchObject({ outcome: 'SAVED', revision: 2 }); // the rejection rolled the old transaction back
  });

  /** Connections of one application name, as PostgreSQL sees them; the role may read its own sessions. */
  const sessions = async (name: string) => (await one.prisma.$queryRaw<{ state: string; holds: boolean }[]>`
    SELECT state, backend_xid IS NOT NULL AS holds FROM pg_stat_activity WHERE application_name = ${name} ORDER BY 1`);
  const until = async (check: () => Promise<boolean>, ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end;) { if (await check()) return true; await new Promise((next) => setTimeout(next, 50)); }
    return false;
  };

  it('recovers a connection whose ROLLBACK timed out, without committing its abandoned update', async () => {
    await one.save(request(0));
    const before = await one.load(projectId);
    const proxy = await proxied('stall');
    const name = `stall-${projectId.slice(0, 8)}`;
    try {
      const single = instance(proxy.url, ISOLATED, 300, 1, name);
      await expect(single.save(request(1))).rejects.toThrow();
      expect(proxy.reached()).toBe(true);
      // The driver gave up on ROLLBACK without sending it, so the server still holds the uncommitted update...
      expect(proxy.sentWhileStalled().join('')).not.toContain('ROLLBACK');
      expect(await sessions(name)).toEqual([{ state: 'idle in transaction', holds: true }]);
      proxy.resume();
      // ...and the pool hands that very connection to the next request, which must refuse it and roll it back.
      await expect(single.save(request(1))).rejects.toThrow('Unexpected database connection');
      expect(await sessions(name)).toEqual([{ state: 'idle', holds: false }]);
      expect(await one.load(projectId)).toEqual(before);
      expect(await counts()).toEqual({ diagrams: 1, receipts: 1 });
      expect(await single.save(request(1))).toMatchObject({ outcome: 'SAVED', revision: 2 });
      expect(await sessions(name)).toHaveLength(1);
    } finally { await proxy.close(); }
  }, 15_000);
  it('lets PostgreSQL end an abandoned transaction that nobody reuses, releasing its lock', async () => {
    await one.save(request(0));
    const proxy = await proxied('stall');
    const name = `kill-${projectId.slice(0, 8)}`;
    try {
      const single = instance(proxy.url, ISOLATED, 300, 1, name);
      await expect(single.save(request(1))).rejects.toThrow();
      expect(await sessions(name)).toEqual([{ state: 'idle in transaction', holds: true }]);
      expect(await until(async () => (await sessions(name)).length === 0, 4000)).toBe(true);
      expect(await one.save(request(1))).toMatchObject({ outcome: 'SAVED', revision: 2 });
      proxy.resume();
      expect(await single.save(request(2))).toMatchObject({ outcome: 'SAVED', revision: 3 });
    } finally { await proxy.close(); }
  }, 15_000);
  it('keeps a small pool usable after many failures of every kind', async () => {
    await one.save(request(0));
    const name = `many-${projectId.slice(0, 8)}`;
    await ageReceipt('0', 2); // every save fails after its UPDATE
    const direct = instance(url, ISOLATED, 2000, 2, name);
    for (let i = 0; i < 25; i++) await expect(direct.save(request(1))).rejects.toThrow();
    expect((await sessions(name)).every((session) => session.state === 'idle' && !session.holds)).toBe(true);
    expect((await sessions(name)).length).toBeLessThanOrEqual(2);
    expect(await direct.load(projectId)).toMatchObject({ revision: 1 });

    projectId = randomUUID();
    await one.save(request(0));
    const proxy = await proxied('stall');
    try {
      const stalled = instance(proxy.url, ISOLATED, 300, 2, `${name}-s`);
      // Far more failures than connections: later ones hit connections that never answer, which are discarded on use.
      for (let i = 0; i < 12; i++) await expect(stalled.save(request(1))).rejects.toThrow();
      proxy.resume();
      expect(await until(async () => stalled.save(request(1)).then((result) => result.outcome === 'SAVED', () => false), 4000)).toBe(true);
      const results = await Promise.all(Array.from({ length: 6 }, () => stalled.load(projectId)));
      expect(results.every((result) => 'revision' in result && result.revision === 2)).toBe(true);
      expect((await sessions(`${name}-s`)).every((session) => session.state === 'idle' && !session.holds)).toBe(true);
      expect((await counts()).receipts).toBe(2);
    } finally { await proxy.close(); }
  }, 40_000);
});
