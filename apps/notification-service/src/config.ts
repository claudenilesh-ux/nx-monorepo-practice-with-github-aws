import { config } from 'dotenv';
import { resolve } from 'node:path';
import { validateTarget, validateTestTarget } from './target';

export function loadRuntimeConfig(env: NodeJS.ProcessEnv = process.env, directory = resolve(process.cwd(), 'apps/notification-service')): string {
  if (env.RUN_DATABASE_TESTS !== '1') config({ path: resolve(directory, '.env.local'), processEnv: env, quiet: true });
  const value = env.DATABASE_URL;
  if (!value) throw new Error('Missing runtime database configuration');
  if (env.NOTIFICATION_MIGRATION_URL !== undefined) throw new Error('Migration configuration is forbidden at runtime');
  let target: URL;
  try { target = new URL(value); } catch { throw new Error('Invalid runtime database configuration'); }
  if (target.username === 'archloom_local' || ['archloom_project_dev', 'archloom_project_test'].includes(target.username) || ['/archloom', '/archloom_test'].includes(target.pathname)) throw new Error('Invalid runtime database configuration');
  if (env.ARCHLOOM_NOTIFICATION_MODE === 'local-development') {
    if (env.RUN_DATABASE_TESTS !== undefined || target.username !== 'archloom_notification_dev' || (target.port && target.port !== '5432')) throw new Error('Invalid runtime database configuration');
    const overrides = { ...env };
    delete overrides.DATABASE_URL;
    validateTarget(value, 'archloom_notifications', overrides);
    return value;
  }
  if (env.RUN_DATABASE_TESTS === '1') {
    const overrides = { ...env };
    delete overrides.DATABASE_URL;
    validateTestTarget(value, overrides);
  } else {
    if (!['postgres:', 'postgresql:'].includes(target.protocol) || !target.hostname || !target.username || target.username === 'archloom_local' || target.username === 'archloom_notification_test' || target.pathname === '/archloom_notifications_test' || env.DIRECT_URL !== undefined || Object.keys(env).some((key) => key.startsWith('PG')) || [...target.searchParams.keys()].some((key) => ['host', 'hostaddr', 'port', 'dbname', 'service', 'options'].includes(key.toLowerCase()))) throw new Error('Invalid runtime database configuration');
  }
  return value;
}
