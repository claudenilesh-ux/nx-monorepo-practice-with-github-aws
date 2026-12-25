import { generateKeyPairSync } from 'node:crypto';
import { loadAccessConfig } from './access-config';
import { ISOLATED, LOCAL, assertModeAccess, persistenceMode } from './activation';

const on = { DIAGRAM_PERSISTENCE: 'isolated-test' };
const clerk = { publishableKey: 'pk_test_x', secretKey: 'sk_test_x' };
const project = { url: 'http://[::1]:3911/internal/v1/diagram-access/resolve', keyId: 'isolated-test-1' };

describe('persistence activation gate', () => {
  it('is off by default, in test mode too', () => {
    for (const test of [false, true]) for (const env of [{}, { DIAGRAM_PERSISTENCE: '' }]) expect(persistenceMode(env, { test })).toBeNull();
  });
  it('binds each value to exactly one runtime and refuses every other value', () => {
    expect(() => persistenceMode(on, { test: false })).toThrow('isolated-test needs test mode');
    expect(() => persistenceMode({ DIAGRAM_PERSISTENCE: LOCAL }, { test: true })).toThrow('local-development needs the development runtime');
    for (const value of ['1', 'true', 'on', 'enabled', 'ISOLATED-TEST', ' isolated-test', 'development', 'local', 'LOCAL-DEVELOPMENT', 'local-development ']) {
      for (const test of [false, true]) expect(() => persistenceMode({ DIAGRAM_PERSISTENCE: value }, { test })).toThrow('Invalid DIAGRAM_PERSISTENCE');
    }
  });
  it('is isolated only in test mode and local only in the development runtime', () => {
    expect(persistenceMode(on, { test: true })).toBe(ISOLATED);
    expect(persistenceMode({ DIAGRAM_PERSISTENCE: LOCAL }, { test: false })).toBe(LOCAL);
  });
  it('requires an isolated Project Service and key', () => {
    const check = (change: object) => () => assertModeAccess(ISOLATED, { clerk, project: { ...project, ...change } });
    expect(check({})).not.toThrow();
    expect(check({ url: project.url.replace('3911', '3001') })).toThrow('isolated Project Service');
    for (const keyId of ['diagram-dev', 'isolated-test', 'x-isolated-test-1', 'local-development-1']) expect(check({ keyId })).toThrow('isolated Project Service');
  });
  it('requires the development Project Service and a local-development key, never an isolated one', () => {
    const local = { url: 'http://[::1]:3001/internal/v1/diagram-access/resolve', keyId: 'local-development-1' };
    const check = (change: object) => () => assertModeAccess(LOCAL, { clerk, project: { ...local, ...change } });
    expect(check({})).not.toThrow();
    expect(check({ url: local.url.replace('3001', '3911') })).toThrow('development Project Service');
    for (const keyId of ['isolated-test-1', 'diagram-dev', 'local-development', 'x-local-development-1']) expect(check({ keyId })).toThrow('local-development signing key');
    expect(() => assertModeAccess(LOCAL, { clerk: { publishableKey: 'pk_live_x', secretKey: 'sk_live_x' }, project: local })).toThrow('Clerk development keys');
  });
  it('a live release runs the local profile with production keys, and never the isolated one', () => {
    const access = { clerk: { publishableKey: 'pk_live_x', secretKey: 'sk_live_x' }, project: { url: 'http://[::1]:3001/internal/v1/diagram-access/resolve', keyId: 'local-development-live-1' } };
    expect(() => assertModeAccess(LOCAL, access, true)).not.toThrow();
    expect(() => assertModeAccess(LOCAL, { ...access, project }, true)).toThrow('development Project Service');
    expect(() => assertModeAccess(ISOLATED, { ...access, project }, true)).toThrow('isolated persistence');
  });
  it.each([
    ['a live pair', { publishableKey: 'pk_live_x', secretKey: 'sk_live_x' }],
    ['a live publishable key', { publishableKey: 'pk_live_x' }],
    ['a live secret key', { secretKey: 'sk_live_x' }],
    ['other prefixes', { publishableKey: 'PK_TEST_x', secretKey: ' sk_test_x' }],
  ])('requires Clerk development keys: rejects %s without echoing it', (_name, change) => {
    expect(() => assertModeAccess(ISOLATED, { clerk: { ...clerk, ...change }, project })).toThrow(new Error('Diagram persistence requires Clerk development keys'));
  });
  it('rejects on the isolated path a live pair that the general configuration still accepts', () => {
    const load = (mode: 'test' | 'live') => loadAccessConfig({
      RUN_DATABASE_TESTS: '1', DIAGRAM_CORS_ORIGIN: 'http://localhost:3000', DIAGRAM_ACCESS_URL: project.url, DIAGRAM_SIGNING_KEY_ID: project.keyId,
      DIAGRAM_CLERK_PUBLISHABLE_KEY: `pk_${mode}_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, DIAGRAM_CLERK_SECRET_KEY: `sk_${mode}_example`,
      DIAGRAM_SIGNING_KEY: generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey,
    } as NodeJS.ProcessEnv);
    expect(() => assertModeAccess(ISOLATED, load('test'))).not.toThrow();
    const live = load('live');
    expect(() => assertModeAccess(ISOLATED, live)).toThrow('Clerk development keys');
  });
});
