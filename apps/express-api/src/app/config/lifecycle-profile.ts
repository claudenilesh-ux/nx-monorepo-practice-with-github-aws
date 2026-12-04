import type { Prisma } from '../../generated/prisma/client';
import { validateDatabaseTarget, validateLocalProjectUrl } from './load-local';

type RawDb = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One PROJECT_DELETED capture binding: the outbox environment value and the live database identity it must run on. */
export interface LifecycleBinding { environment: 'isolated-test' | 'local-development'; database: string; role: string }
export const ISOLATED_LIFECYCLE: LifecycleBinding = { environment: 'isolated-test', database: 'archloom_test', role: 'archloom_project_test' };
/** 13.07 R8/R9: the ordinary local-development binding, chosen only by ARCHLOOM_LIFECYCLE_MODE=local-development. */
export const LOCAL_LIFECYCLE: LifecycleBinding = { environment: 'local-development', database: 'archloom', role: 'archloom_project_dev' };
export const LOCAL_LIFECYCLE_TOPIC = 'archloom-local-project-lifecycle';

/**
 * The binding of this process, or an error for any partial or mixed configuration (fail closed). Isolated: the complete
 * isolated test profile and no lifecycle mode. Local: the local profile, no test flag, and the exact loopback development
 * Project database and role. A cloud profile never matches.
 */
export function lifecycleBinding(env: NodeJS.ProcessEnv): LifecycleBinding {
  const mode = env.ARCHLOOM_LIFECYCLE_MODE;
  if (mode === undefined && env.ARCHLOOM_DATABASE_PROFILE === 'test' && env.RUN_DATABASE_TESTS === '1') {
    validateDatabaseTarget('test', env.DATABASE_URL, env.DIRECT_URL);
    return ISOLATED_LIFECYCLE;
  }
  if (mode === 'local-development') {
    validateLocalProjectUrl(env);
    return LOCAL_LIFECYCLE;
  }
  throw new Error('Project lifecycle capture requires the isolated test profile or the local development profile');
}

/** The live connection's database and role, read inside the caller's transaction; anything else is refused. */
export async function assertLifecycleIdentity(tx: RawDb, binding: LifecycleBinding): Promise<void> {
  const identity = await tx.$queryRaw<Array<{ current_database: string; current_user: string }>>`SELECT current_database(), current_user`;
  if (identity.length !== 1 || identity[0].current_database !== binding.database || identity[0].current_user !== binding.role) throw new Error('Invalid project database identity');
}

/**
 * 13.07 R9: once the local lifecycle migration is installed, stored diagrams may exist, so an ordinary deletion without
 * capture would orphan them. Read from the database catalog, so no launcher flag can switch it off.
 */
export async function localCaptureInstalled(tx: RawDb): Promise<boolean> {
  const [row] = await tx.$queryRaw<Array<{ installed: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public."ProjectLifecycleOutbox"')
      AND conname = 'ProjectLifecycleOutbox_environment_check' AND pg_get_constraintdef(oid) LIKE '%local-development%') AS installed`;
  return row?.installed === true;
}
