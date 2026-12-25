import { config } from 'dotenv';
import { KeyObject } from 'node:crypto';
import { resolve } from 'node:path';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { TUTOR_RESOLVE_PATH, isIsolatedKeyId, isKeyId, isLocalDevelopmentKeyId, signingKey } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { ClerkConfig, assertLoopbackUrl, isPublishableKey, liveRelease } from '../../../libs/service-auth/src';
import { PROVIDERS, provider } from './ai/key';

export interface TutorConfig {
  host: string;
  port: number;
  clerk: ClerkConfig;
  project: { url: string; key: KeyObject; keyId: string };
  /** C3 §4.8: the /edit planner. A key alone never selects the provider */
  editPlanner: EditPlanner;
  /** V3.05: a paid Gemini key used for characters only. With it they can be made from a picture: a free plan may keep what it is sent */
  characterKey?: string;
  /** AI requests one person may make per UTC day (TUTOR_DAILY_LIMIT); unset: no daily limit, local development only */
  dailyLimit?: number;
}
export type EditPlanner = 'deterministic' | 'provider';
/** a recorded D-12 authorisation (C3 §4.8): added by the developer after recording the decision in the tracker */
const D12 = /^D-12-[0-9]{8}-[a-z0-9-]{1,40}$/;

/**
 * Everything the service needs, validated before it listens; there is no partial or unauthenticated mode. G2: local
 * development, or the live release (liveRelease), Groq or Gemini (G2-A). Errors name the variable, never its value. Process variables win over .env.local.
 * LLM_API_KEY may be missing: the AI routes then answer that the AI is not connected (rehearsal still works).
 */
export function loadTutorConfig(env: NodeJS.ProcessEnv = process.env, directory = resolve(process.cwd(), 'apps/tutor-service')): TutorConfig {
  config({ path: resolve(directory, '.env.local'), processEnv: env, quiet: true });
  if (env.NODE_ENV === 'production' && env.ARCHLOOM_RELEASE !== 'live') throw new Error('tutor-service runs in local development only (NODE_ENV=production)');
  // G2-A: Groq or Gemini, each at its one fixed URL; a key is never sent to the other company
  if (env.LLM_PROVIDER && !Object.hasOwn(PROVIDERS, env.LLM_PROVIDER)) throw new Error('Invalid LLM_PROVIDER: groq or gemini');
  const ai = provider(env), llmKey = env.LLM_API_KEY?.trim();
  if (env.LLM_BASE_URL && env.LLM_BASE_URL !== PROVIDERS[ai]) throw new Error(`Invalid LLM_BASE_URL: only the ${ai} URL is allowed (G2)`);
  if (llmKey && (ai === 'groq') !== llmKey.startsWith('gsk_')) throw new Error(`Invalid LLM_API_KEY: not a ${ai} key for LLM_PROVIDER=${ai}`);
  if (ai === 'gemini' && !env.LLM_MODEL?.trim()) throw new Error('Missing LLM_MODEL: required with LLM_PROVIDER=gemini');
  const characterKey = env.TUTOR_CHARACTER_PAID_KEY?.trim() || undefined;
  if (characterKey && (ai !== 'gemini' || characterKey.startsWith('gsk_') || characterKey === llmKey)) throw new Error('Invalid TUTOR_CHARACTER_PAID_KEY: a second Gemini key, from a paid project, with LLM_PROVIDER=gemini');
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
  const publishableKey = checked('TUTOR_CLERK_PUBLISHABLE_KEY', (v) => { must(isPublishableKey(v)); return v; });
  const secretKey = checked('TUTOR_CLERK_SECRET_KEY', (v) => { must(/^sk_(test|live)_\S+$/.test(v) && v.split('_')[1] === publishableKey.split('_')[1]); return v; });
  const origin = checked('TUTOR_CORS_ORIGIN', (v) => { const u = new URL(v); must(['http:', 'https:'].includes(u.protocol) && u.origin === v); return v; });
  const url = checked('TUTOR_ACCESS_URL', (v) => { assertLoopbackUrl(v, TUTOR_RESOLVE_PATH); return v; });
  const keyId = checked('TUTOR_SIGNING_KEY_ID', (v) => { must(isKeyId(v) && !isIsolatedKeyId(v) && !isLocalDevelopmentKeyId(v)); return v; });
  const key = checked('TUTOR_SIGNING_KEY', signingKey);
  const daily = env.TUTOR_DAILY_LIMIT?.trim() || undefined;
  if (daily !== undefined && !/^[1-9]\d{0,3}$/.test(daily)) throw new Error('Invalid TUTOR_DAILY_LIMIT: 1 to 9999');
  if (liveRelease(env, { publishableKey, secretKey, origin }) && !daily) throw new Error('Missing TUTOR_DAILY_LIMIT: required for a live release');
  // C3 §4.8: read once at start, fails closed; never a silent fallback to the other planner
  const planner = env.TUTOR_EDIT_PLANNER?.trim() || 'deterministic';
  if (planner !== 'deterministic' && planner !== 'provider') throw new Error('Invalid TUTOR_EDIT_PLANNER');
  if (planner === 'provider' && !llmKey) throw new Error('Missing LLM_API_KEY: required with TUTOR_EDIT_PLANNER=provider');
  if (planner === 'provider' && !D12.test(env.TUTOR_EDIT_PROVIDER_APPROVAL?.trim() ?? '')) throw new Error('Invalid TUTOR_EDIT_PROVIDER_APPROVAL: a recorded D-12 authorisation is required with TUTOR_EDIT_PLANNER=provider');
  const port = env.PORT ? checked('PORT', (v) => { const n = Number(v); must(Number.isInteger(n) && n > 0 && n < 65536); return n; }) : 3004;
  return { host: '127.0.0.1', port, clerk: { publishableKey, secretKey, origin }, project: { url, key, keyId }, editPlanner: planner, characterKey, ...(daily && { dailyLimit: Number(daily) }) };
}
