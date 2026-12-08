import { config } from 'dotenv';
import { KeyObject } from 'node:crypto';
import { resolve } from 'node:path';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { RESOLVE_PATH, isKeyId, signingKey } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { assertLoopbackUrl, isPublishableKey } from '../../../libs/service-auth/src';

export interface AccessConfig {
  clerk: { publishableKey: string; secretKey: string; origin: string };
  project: { url: string; key: KeyObject; keyId: string };
}

/** Plain HTTP is accepted only to loopback, and only for the exact internal resolve path. */
export const assertAccessUrl = (value: string): URL => assertLoopbackUrl(value, RESOLVE_PATH);

/**
 * Everything protected routes need, validated before any of them is enabled; there is no partial or unauthenticated mode.
 * Errors name the variable, never its value. Process variables win over .env.local, which test mode never loads.
 */
export function loadAccessConfig(env: NodeJS.ProcessEnv = process.env, directory = resolve(process.cwd(), 'apps/diagram-service')): AccessConfig {
  if (env.RUN_DATABASE_TESTS !== '1') config({ path: resolve(directory, '.env.local'), processEnv: env, quiet: true });
  const required = (name: string) => {
    const value = env[name];
    if (!value?.trim()) throw new Error(`Missing ${name}`);
    return value;
  };
  const checked = <T>(name: string, parse: (value: string) => T): T => {
    const value = required(name);
    try { return parse(value); } catch { throw new Error(`Invalid ${name}`); }
  };
  const must = (ok: boolean) => { if (!ok) throw new Error(); };
  const publishableKey = checked('DIAGRAM_CLERK_PUBLISHABLE_KEY', (v) => { must(isPublishableKey(v)); return v; });
  const secretKey = checked('DIAGRAM_CLERK_SECRET_KEY', (v) => { must(/^sk_(test|live)_\S+$/.test(v) && v.split('_')[1] === publishableKey.split('_')[1]); return v; });
  const origin = checked('DIAGRAM_CORS_ORIGIN', (v) => { const u = new URL(v); must(['http:', 'https:'].includes(u.protocol) && u.origin === v); return v; });
  const url = checked('DIAGRAM_ACCESS_URL', (v) => { assertAccessUrl(v); return v; });
  const keyId = checked('DIAGRAM_SIGNING_KEY_ID', (v) => { must(isKeyId(v)); return v; });
  const key = checked('DIAGRAM_SIGNING_KEY', signingKey);
  return { clerk: { publishableKey, secretKey, origin }, project: { url, key, keyId } };
}
