const overrides = ['DIRECT_URL', 'DATABASE_URL', 'PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGSERVICE', 'PGOPTIONS'];
export function validateTarget(url: string, database: string, env: NodeJS.ProcessEnv): void {
  if (overrides.some((key) => env[key] !== undefined) || Object.keys(env).some((key) => key.startsWith('PG')))  throw new Error('Alternate database overrides are forbidden');
  let target: URL;
  try { target = new URL(url); } catch { throw new Error('Invalid database target'); }
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || target.pathname !== `/${database}` || [...target.searchParams.keys()].some((key) => ['host', 'hostaddr', 'port', 'dbname', 'service', 'options'].includes(key.toLowerCase()))) throw new Error('Invalid database target');
}
export function validateTestTarget(url: string, env: NodeJS.ProcessEnv): void { validateTarget(url, 'archloom_notifications_test', env); }

export function validateMigrationTarget(url: string, database: string, env: NodeJS.ProcessEnv): void {
  if (!['archloom_notifications', 'archloom_notifications_test'].includes(database) || (env.RUN_DATABASE_TESTS === '1' && database !== 'archloom_notifications_test')) throw new Error('Invalid migration target');
  validateTarget(url, database, env);
  const target = new URL(url);
  if (target.username !== 'archloom_local' || (target.port && target.port !== '5432')) throw new Error('Invalid migration target');
}
