export const DEV_DATABASE = 'archloom_diagrams';
export const TEST_DATABASE = 'archloom_diagrams_test';
export const DEV_ROLE = 'archloom_diagrams_dev';
export const TEST_ROLE = 'archloom_diagrams_test';
export const ADMIN_ROLE = 'archloom_local';

const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];

/** libpq-style variables could silently redirect a connection; none may be present. */
export function assertNoOverrides(env: NodeJS.ProcessEnv): void {
  if (env.DIRECT_URL !== undefined || Object.keys(env).some((key) => key.startsWith('PG'))) throw new Error('Alternate database overrides are forbidden');
}

function parse(url: string): URL {
  try { return new URL(url); } catch { throw new Error('Invalid database target'); }
}

/** Accepts only a loopback PostgreSQL URL for exactly `database`, optionally for exactly `role`.
 * Fail closed: no query string or fragment at all, because pg-connection-string lets query parameters
 * (user, database, host, port, options, ...) override the URL's own parts, in any case or encoding. */
export function validateTarget(url: string, database: string, role: string | undefined, env: NodeJS.ProcessEnv): void {
  assertNoOverrides(env);
  const target = parse(url);
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !LOOPBACK.includes(target.hostname) || target.pathname !== `/${database}` || target.search !== '' || target.hash !== '' || url.includes('?') || url.includes('#')) throw new Error('Invalid database target');
  if (role !== undefined && decodeURIComponent(target.username) !== role) throw new Error('Invalid database target');
}

export function validateRuntimeTarget(url: string, test: boolean, env: NodeJS.ProcessEnv): void {
  validateTarget(url, test ? TEST_DATABASE : DEV_DATABASE, test ? TEST_ROLE : DEV_ROLE, env);
}

/** Migrations use the administrator on one of the two Diagram databases; test mode only allows the test database. */
export function validateMigrationTarget(url: string, database: string, env: NodeJS.ProcessEnv): void {
  if (![DEV_DATABASE, TEST_DATABASE].includes(database) || (env.RUN_DATABASE_TESTS === '1' && database !== TEST_DATABASE)) throw new Error('Invalid migration target');
  validateTarget(url, database, ADMIN_ROLE, env);
}

/** The database and role the URL claims; compared with what PostgreSQL reports on the live connection. */
export function expectedIdentity(url: string): { database: string; role: string } {
  const target = parse(url);
  return { database: target.pathname.slice(1), role: decodeURIComponent(target.username) };
}

/** Feature 13.06 B6: the restricted role of the destructive lifecycle transaction; 13.07 adds its development twin. */
export const CLEANUP_TEST_ROLE = 'archloom_diagrams_cleanup_test';
export const CLEANUP_DEV_ROLE = 'archloom_diagrams_cleanup_dev';
/** The cleanup identity of one profile: isolated test (default) or ordinary local development. */
export const cleanupIdentity = (test = true) => test ? { database: TEST_DATABASE, role: CLEANUP_TEST_ROLE } : { database: DEV_DATABASE, role: CLEANUP_DEV_ROLE };
export function validateCleanupTarget(url: string, env: NodeJS.ProcessEnv, test = true): void {
  const { database, role } = cleanupIdentity(test);
  validateTarget(url, database, role, env);
}
