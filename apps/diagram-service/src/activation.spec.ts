import { generateKeyPairSync } from 'node:crypto';
import { loadAccessConfig } from './access-config';
import { assertIsolatedAccess, persistenceRequested } from './activation';

const on = { DIAGRAM_PERSISTENCE: 'isolated-test' };
const clerk = { publishableKey: 'pk_test_x', secretKey: 'sk_test_x' };
const project = { url: 'http://[::1]:3911/internal/v1/diagram-access/resolve', keyId: 'isolated-test-1' };

describe('persistence activation gate', () => {
  it('is off by default, in test mode too', () => {
    for (const test of [false, true]) for (const env of [{}, { DIAGRAM_PERSISTENCE: '' }]) expect(persistenceRequested(env, { test })).toBe(false);
  });
  it('cannot be switched on for normal development or with any other value', () => {
    expect(() => persistenceRequested(on, { test: false })).toThrow('isolated tests');
    for (const value of ['1', 'true', 'on', 'enabled', 'ISOLATED-TEST', ' isolated-test', 'development']) {
      for (const test of [false, true]) expect(() => persistenceRequested({ DIAGRAM_PERSISTENCE: value }, { test })).toThrow('isolated tests');
    }
  });
  it('is on only for the isolated test runtime', () => { expect(persistenceRequested(on, { test: true })).toBe(true); });
  it('requires an isolated Project Service and key', () => {
    const check = (change: object) => () => assertIsolatedAccess({ clerk, project: { ...project, ...change } });
    expect(check({})).not.toThrow();
    expect(check({ url: project.url.replace('3911', '3001') })).toThrow('isolated Project Service');
    for (const keyId of ['diagram-dev', 'isolated-test', 'x-isolated-test-1']) expect(check({ keyId })).toThrow('isolated Project Service');
  });
  it.each([
    ['a live pair', { publishableKey: 'pk_live_x', secretKey: 'sk_live_x' }],
    ['a live publishable key', { publishableKey: 'pk_live_x' }],
    ['a live secret key', { secretKey: 'sk_live_x' }],
    ['other prefixes', { publishableKey: 'PK_TEST_x', secretKey: ' sk_test_x' }],
  ])('requires Clerk development keys: rejects %s without echoing it', (_name, change) => {
    expect(() => assertIsolatedAccess({ clerk: { ...clerk, ...change }, project })).toThrow(new Error('Diagram persistence requires Clerk development keys'));
  });
  it('rejects on the isolated path a live pair that the general configuration still accepts', () => {
    const load = (mode: 'test' | 'live') => loadAccessConfig({
      RUN_DATABASE_TESTS: '1', DIAGRAM_CORS_ORIGIN: 'http://localhost:3000', DIAGRAM_ACCESS_URL: project.url, DIAGRAM_SIGNING_KEY_ID: project.keyId,
      DIAGRAM_CLERK_PUBLISHABLE_KEY: `pk_${mode}_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, DIAGRAM_CLERK_SECRET_KEY: `sk_${mode}_example`,
      DIAGRAM_SIGNING_KEY: generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey,
    } as NodeJS.ProcessEnv);
    expect(() => assertIsolatedAccess(load('test'))).not.toThrow();
    const live = load('live');
    expect(() => assertIsolatedAccess(live)).toThrow('Clerk development keys');
  });
});
