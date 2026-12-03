import { PrismaPg } from '@prisma/adapter-pg';
import { loadRuntimeConfig } from './config';
import { PrismaClient } from './generated/client';
import { identityProbe } from './probe';
import { expectedIdentity } from './target';

// Guarded: runs only with RUN_DATABASE_TESTS=1 and DIAGRAM_DATABASE_URL set to the isolated test database
// (archloom_diagrams_test, role archloom_diagrams_test). The config guard rejects anything else before connecting.
const enabled = process.env.RUN_DATABASE_TESTS === '1';
(enabled ? describe : describe.skip)('Diagram test database isolation', () => {
  let prisma: PrismaClient;
  let url: string;
  const rows = <T>(sql: string) => prisma.$queryRawUnsafe<T[]>(sql);
  beforeAll(() => {
    url = loadRuntimeConfig().url;
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 2000 }) });
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('connects as the restricted test role to the test database', async () => {
    const [row] = await rows<{ db: string; role: string }>('SELECT current_database() AS db, current_user AS role');
    expect(row).toEqual({ db: 'archloom_diagrams_test', role: 'archloom_diagrams_test' });
    await expect(identityProbe(async () => [row], expectedIdentity(url))()).resolves.toBeUndefined();
  });
  it('has no elevated attributes', async () => {
    const [row] = await rows<Record<string, boolean>>('SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = current_user');
    expect(Object.values(row)).toEqual([false, false, false, false, false]);
  });
  // Catalog lookups only: if a privilege were wrong, nothing is created. CREATEDB and CREATEROLE are covered above.
  it('cannot create objects and inherits from no other role', async () => {
    const [row] = await rows<Record<string, boolean>>(`
      SELECT has_schema_privilege('public', 'CREATE') AS "table", has_database_privilege(current_database(), 'CREATE') AS "schema",
        has_database_privilege(current_database(), 'TEMPORARY') AS "temp", EXISTS (SELECT 1 FROM pg_auth_members WHERE member = current_user::regrole) AS "member"`);
    expect(row).toEqual({ table: false, schema: false, temp: false, member: false });
  });
  it('cannot connect to another service database with the same credentials', async () => {
    for (const database of ['archloom', 'archloom_test', 'archloom_notifications', 'archloom_notifications_test', 'archloom_diagrams', 'postgres', 'template1']) {
      const other = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.replace('/archloom_diagrams_test', `/${database}`), connectionTimeoutMillis: 2000 }) });
      await expect(other.$queryRawUnsafe('SELECT 1')).rejects.toThrow();
      await other.$disconnect().catch(() => undefined);
    }
  });
});
