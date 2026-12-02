import { config } from 'dotenv';
import { KeyObject } from 'node:crypto';
import { resolve } from 'node:path';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { RESOLVE_PATH, isKeyId, signingKey } from '../../../libs/diagram-access/src';

export interface AccessConfig {
  clerk: { publishableKey: string; secretKey: string; origin: string };
  project: { url: string; key: KeyObject; keyId: string };
}

/** Plain HTTP is accepted only to loopback, and only for the exact internal resolve path. */
export function assertAccessUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password ||
      url.pathname !== RESOLVE_PATH || value.includes('?') || value.includes('#')) throw new Error('Invalid access endpoint');
  return url;
}

// The same shape @clerk/shared's isPublishableKey accepts; its subpath has no types under this app's module resolution.
const isPublishableKey = (value: string) => /^pk_(test|live)_[A-Za-z0-9+/=]+$/.test(value) && Buffer.from(value.slice(8), 'base64').toString().endsWith('$');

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
