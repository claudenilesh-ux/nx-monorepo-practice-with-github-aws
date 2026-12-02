import { generateKeyPairSync } from 'node:crypto';
import { assertAccessUrl, loadAccessConfig } from './access-config';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const publishable = `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`;
const valid = () => ({
  RUN_DATABASE_TESTS: '1', // never read a developer .env.local from a test
  DIAGRAM_CLERK_PUBLISHABLE_KEY: publishable,
  DIAGRAM_CLERK_SECRET_KEY: 'sk_test_example',
  DIAGRAM_CORS_ORIGIN: 'http://localhost:3000',
  DIAGRAM_ACCESS_URL: 'http://localhost:3001/internal/v1/diagram-access/resolve',
  DIAGRAM_SIGNING_KEY_ID: 'diagram-local',
  DIAGRAM_SIGNING_KEY: privateKey,
}) as NodeJS.ProcessEnv;

describe('authorization configuration', () => {
  it('loads a complete configuration', () => {
    expect(loadAccessConfig(valid())).toMatchObject({ clerk: { origin: 'http://localhost:3000' }, project: { keyId: 'diagram-local' } });
  });

  it.each(Object.keys(valid()).filter((name) => name !== 'RUN_DATABASE_TESTS'))('refuses to start without %s', (name) => {
    const env = valid();
    delete env[name];
    expect(() => loadAccessConfig(env)).toThrow(`Missing ${name}`);
  });

  it.each([
    ['DIAGRAM_CLERK_PUBLISHABLE_KEY', 'pk_test_example'],
    ['DIAGRAM_CLERK_SECRET_KEY', 'sk_live_other_instance'],
    ['DIAGRAM_CORS_ORIGIN', '*'],
    ['DIAGRAM_CORS_ORIGIN', 'http://localhost:3000/'],
    ['DIAGRAM_ACCESS_URL', 'http://example.com/internal/v1/diagram-access/resolve'],
    ['DIAGRAM_SIGNING_KEY_ID', 'bad id'],
    ['DIAGRAM_SIGNING_KEY', publicKey],
    ['DIAGRAM_SIGNING_KEY', generateKeyPairSync('rsa', { modulusLength: 1024, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey],
  ])('rejects an invalid %s without echoing it', (name, value) => {
    expect(() => loadAccessConfig({ ...valid(), [name]: value })).toThrow(new Error(`Invalid ${name}`));
  });

  it('accepts only the loopback internal resolve path', () => {
    for (const ok of ['http://127.0.0.1:3001', 'http://localhost:3001', 'http://[::1]:3001']) expect(() => assertAccessUrl(`${ok}/internal/v1/diagram-access/resolve`)).not.toThrow();
    for (const bad of [
      'https://127.0.0.1:3001/internal/v1/diagram-access/resolve', 'http://10.0.0.1/internal/v1/diagram-access/resolve',
      'http://127.0.0.1.example.com/internal/v1/diagram-access/resolve', 'http://user:pass@127.0.0.1/internal/v1/diagram-access/resolve',
      'http://127.0.0.1:3001/internal/v1/notification-access/resolve', 'http://127.0.0.1:3001/internal/v1/diagram-access/resolve?x=1',
      'http://127.0.0.1:3001/internal/v1/diagram-access/resolve#x', 'not a url',
    ]) expect(() => assertAccessUrl(bad)).toThrow();
  });
});
