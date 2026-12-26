import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadTutorConfig } from './config';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const valid = {
  TUTOR_CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`,
  TUTOR_CLERK_SECRET_KEY: 'sk_test_example',
  TUTOR_CORS_ORIGIN: 'http://localhost:3000',
  TUTOR_ACCESS_URL: 'http://127.0.0.1:3001/internal/v1/tutor-access/resolve',
  TUTOR_SIGNING_KEY_ID: 'tutor-dev-1',
  TUTOR_SIGNING_KEY: privateKey,
};

describe('tutor-service configuration', () => {
  let directory: string;
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'tutor-config-')); });
  afterEach(() => { rmSync(directory, { recursive: true, force: true }); });

  it('loads a complete local configuration on loopback port 3004', () => {
    expect(loadTutorConfig({ ...valid }, directory)).toMatchObject({ host: '127.0.0.1', port: 3004, project: { keyId: 'tutor-dev-1' } });
  });
  it('runs in local development only, against Groq only (G2)', () => {
    expect(() => loadTutorConfig({ ...valid, NODE_ENV: 'production' }, directory)).toThrow('local development only');
    expect(() => loadTutorConfig({ ...valid, LLM_BASE_URL: 'https://api.openai.com/v1' }, directory)).toThrow('Invalid LLM_BASE_URL');
    expect(loadTutorConfig({ ...valid, LLM_BASE_URL: 'https://api.groq.com/openai/v1' }, directory).port).toBe(3004);
  });
  it('a live release needs production keys, a public https origin, production mode and a daily limit, and nothing half-way', () => {
    const live = { ...valid, NODE_ENV: 'production', ARCHLOOM_RELEASE: 'live', TUTOR_DAILY_LIMIT: '30', TUTOR_CORS_ORIGIN: 'https://app.example.com',
      TUTOR_CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from('clerk.example.com$').toString('base64')}`, TUTOR_CLERK_SECRET_KEY: 'sk_live_example' };
    expect(loadTutorConfig({ ...live } as NodeJS.ProcessEnv, directory).dailyLimit).toBe(30);
    expect(loadTutorConfig({ ...valid }, directory).dailyLimit).toBeUndefined();
    const refused: [Record<string, string>, string][] = [
      [{ TUTOR_DAILY_LIMIT: '' }, 'Missing TUTOR_DAILY_LIMIT'], [{ TUTOR_DAILY_LIMIT: '0' }, 'Invalid TUTOR_DAILY_LIMIT'], [{ TUTOR_DAILY_LIMIT: '1e3' }, 'Invalid TUTOR_DAILY_LIMIT'],
      [{ NODE_ENV: 'development' }, 'NODE_ENV=production'], [{ RUN_DATABASE_TESTS: '0' }, 'no test mode'],
      [{ TUTOR_CLERK_PUBLISHABLE_KEY: valid.TUTOR_CLERK_PUBLISHABLE_KEY, TUTOR_CLERK_SECRET_KEY: 'sk_test_example' }, 'Clerk production keys'],
      ...['http://app.example.com', 'https://localhost', 'https://app.example.com:8443', 'https://10.0.0.1', 'https://app.localhost', 'https://app.internal'].map((o): [Record<string, string>, string] => [{ TUTOR_CORS_ORIGIN: o }, 'public https origin']),
    ];
    for (const [change, message] of refused) expect(() => loadTutorConfig({ ...live, ...change } as NodeJS.ProcessEnv, directory)).toThrow(message);
    const trial = { ...live, ARCHLOOM_RELEASE: 'trial', TUTOR_CLERK_PUBLISHABLE_KEY: valid.TUTOR_CLERK_PUBLISHABLE_KEY, TUTOR_CLERK_SECRET_KEY: 'sk_test_example' };
    expect(loadTutorConfig({ ...trial } as NodeJS.ProcessEnv, directory).dailyLimit).toBe(30);
    for (const [change, message] of [...refused.filter(([, m]) => m !== 'Clerk production keys'), [{ TUTOR_CLERK_PUBLISHABLE_KEY: live.TUTOR_CLERK_PUBLISHABLE_KEY, TUTOR_CLERK_SECRET_KEY: 'sk_live_example' }, 'Clerk development keys'] as const])
      expect(() => loadTutorConfig({ ...trial, ...change } as NodeJS.ProcessEnv, directory)).toThrow(message);
    for (const value of ['Live', 'production', '1']) expect(() => loadTutorConfig({ ...valid, ARCHLOOM_RELEASE: value }, directory)).toThrow('Invalid ARCHLOOM_RELEASE');
  });
  it('V3.05: the paid characters key is a second Gemini key, never the shared one', () => {
    const gemini = { ...valid, LLM_PROVIDER: 'gemini', LLM_MODEL: 'gemini-x', LLM_API_KEY: 'shared' };
    expect(loadTutorConfig({ ...gemini }, directory).characterKey).toBeUndefined();
    expect(loadTutorConfig({ ...gemini, TUTOR_CHARACTER_PAID_KEY: 'paid' }, directory).characterKey).toBe('paid');
    for (const bad of [{ ...gemini, TUTOR_CHARACTER_PAID_KEY: 'shared' }, { ...gemini, TUTOR_CHARACTER_PAID_KEY: 'gsk_x' }, { ...valid, TUTOR_CHARACTER_PAID_KEY: 'paid' }])
      expect(() => loadTutorConfig(bad, directory)).toThrow(/^Invalid TUTOR_CHARACTER_PAID_KEY: a second/);
  });
  it('G2-A: Groq or Gemini at its own URL, with a key and model that match, naming variables only (U03-D11)', () => {
    const gemini = { ...valid, LLM_PROVIDER: 'gemini', LLM_API_KEY: 'AIza-example-gemini', LLM_MODEL: 'gemini-example' };
    expect(loadTutorConfig({ ...gemini }, directory).port).toBe(3004);
    expect(loadTutorConfig({ ...gemini, LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai' }, directory).port).toBe(3004);
    expect(loadTutorConfig({ ...valid, LLM_API_KEY: 'gsk_example' }, directory).port).toBe(3004);
    const refused: [Record<string, string>, string][] = [
      [{ ...valid, LLM_PROVIDER: 'openai' }, 'Invalid LLM_PROVIDER'],
      [{ ...valid, LLM_PROVIDER: 'toString' }, 'Invalid LLM_PROVIDER'],
      [{ ...gemini, LLM_MODEL: '' }, 'Missing LLM_MODEL'],
      [{ ...gemini, LLM_BASE_URL: 'https://api.groq.com/openai/v1' }, 'Invalid LLM_BASE_URL'],
      [{ ...valid, LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai' }, 'Invalid LLM_BASE_URL'],
      [{ ...valid, LLM_API_KEY: 'AIza-example-gemini' }, 'Invalid LLM_API_KEY'], // today's mistake: a Gemini key on Groq
      [{ ...gemini, LLM_API_KEY: 'gsk_example' }, 'Invalid LLM_API_KEY'],
    ];
    for (const [env, message] of refused) {
      expect(() => loadTutorConfig(env, directory)).toThrow(message);
      try { loadTutorConfig(env, directory); } catch (error) { expect(String(error)).not.toMatch(/AIza-example|gsk_example/); }
    }
  });
  it.each<[string, string]>([
    ['TUTOR_ACCESS_URL', 'http://example.com:3001/internal/v1/tutor-access/resolve'],
    ['TUTOR_ACCESS_URL', 'http://127.0.0.1:3001/internal/v1/diagram-access/resolve'],
    ['TUTOR_CLERK_SECRET_KEY', 'sk_live_example'],
    ['TUTOR_CORS_ORIGIN', 'http://localhost:3000/path'],
    ['TUTOR_SIGNING_KEY_ID', 'isolated-test-1'],
    ['TUTOR_SIGNING_KEY_ID', 'local-development-1'],
    ['TUTOR_SIGNING_KEY', 'not a key'],
  ])('refuses an invalid %s and names only the variable', (name, value) => {
    expect(() => loadTutorConfig({ ...valid, [name]: value }, directory)).toThrow(`Invalid ${name}`);
  });
  it('C3 §4.8 (D3.5): the /edit planner is deterministic unless switched, keyed and authorised; anything else stops the start', () => {
    const approval = 'D-12-20261214-edit-provider';
    expect(loadTutorConfig({ ...valid }, directory).editPlanner).toBe('deterministic'); // 1. default
    expect(loadTutorConfig({ ...valid, LLM_API_KEY: 'gsk_example' }, directory).editPlanner).toBe('deterministic'); // 2. a key alone
    expect(loadTutorConfig({ ...valid, LLM_API_KEY: 'gsk_example', TUTOR_EDIT_PLANNER: 'deterministic', TUTOR_EDIT_PROVIDER_APPROVAL: approval }, directory).editPlanner).toBe('deterministic');
    expect(loadTutorConfig({ ...valid, LLM_API_KEY: 'gsk_example', TUTOR_EDIT_PLANNER: 'provider', TUTOR_EDIT_PROVIDER_APPROVAL: approval }, directory).editPlanner).toBe('provider');
    const refused: [Record<string, string>, string][] = [
      [{ ...valid, TUTOR_EDIT_PLANNER: 'provider', TUTOR_EDIT_PROVIDER_APPROVAL: approval }, 'Missing LLM_API_KEY'], // 3. no key
      [{ ...valid, LLM_API_KEY: 'gsk_example', TUTOR_EDIT_PLANNER: 'provider' }, 'Invalid TUTOR_EDIT_PROVIDER_APPROVAL'], // 4. no approval
      [{ ...valid, LLM_API_KEY: 'gsk_example', TUTOR_EDIT_PLANNER: 'provider', TUTOR_EDIT_PROVIDER_APPROVAL: 'replace_with_recorded_D-12_id' }, 'Invalid TUTOR_EDIT_PROVIDER_APPROVAL'], // the .env.example placeholder
      [{ ...valid, LLM_API_KEY: 'gsk_example', TUTOR_EDIT_PLANNER: 'provider', TUTOR_EDIT_PROVIDER_APPROVAL: 'D-12-2026121-x' }, 'Invalid TUTOR_EDIT_PROVIDER_APPROVAL'],
      [{ ...valid, TUTOR_EDIT_PLANNER: 'gpt' }, 'Invalid TUTOR_EDIT_PLANNER'], // 5. unknown value
      [{ ...valid, TUTOR_EDIT_PLANNER: 'Provider' }, 'Invalid TUTOR_EDIT_PLANNER'],
    ];
    for (const [env, message] of refused) {
      expect(() => loadTutorConfig(env, directory)).toThrow(message);
      try { loadTutorConfig(env, directory); } catch (error) { expect(String(error)).not.toMatch(/gsk_example|D-12-20261214|D-12-2026121-x|\bgpt\b/); }
    }
  });
  it('refuses a missing variable', () => {
    expect(() => loadTutorConfig({ ...valid, TUTOR_SIGNING_KEY: '' }, directory)).toThrow('Missing TUTOR_SIGNING_KEY');
  });
});
