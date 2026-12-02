import { assertIsolatedProject, persistenceRequested } from './activation';

const on = { DIAGRAM_PERSISTENCE: 'isolated-test' };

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
    const url = 'http://[::1]:3911/internal/v1/diagram-access/resolve';
    expect(() => assertIsolatedProject({ url, keyId: 'isolated-test-1' })).not.toThrow();
    expect(() => assertIsolatedProject({ url: url.replace('3911', '3001'), keyId: 'isolated-test-1' })).toThrow();
    for (const keyId of ['diagram-dev', 'isolated-test', 'x-isolated-test-1']) expect(() => assertIsolatedProject({ url, keyId })).toThrow();
  });
});
