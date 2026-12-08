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
  it('refuses a missing variable', () => {
    expect(() => loadTutorConfig({ ...valid, TUTOR_SIGNING_KEY: '' }, directory)).toThrow('Missing TUTOR_SIGNING_KEY');
  });
});
