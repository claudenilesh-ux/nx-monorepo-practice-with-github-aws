import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRuntimeConfig } from './config';

describe('runtime configuration', () => {
  let directory: string;
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'notification-config-')); });
  afterEach(() => { rmSync(directory, { recursive: true, force: true }); });
  const local = 'postgresql://dev:placeholder@127.0.0.1/archloom_notifications';
  const remote = 'postgresql://dev:placeholder@db.example/notifications';
  it('loads the local file when no process value is present', () => {
    writeFileSync(join(directory, '.env.local'), `DATABASE_URL=${local}\n`);
    expect(loadRuntimeConfig({}, directory)).toBe(local);
  });
  it('gives the process value precedence and accepts a remote runtime host', () => {
    writeFileSync(join(directory, '.env.local'), `DATABASE_URL=${local}\n`);
    expect(loadRuntimeConfig({ DATABASE_URL: remote }, directory)).toBe(remote);
  });
  it('accepts an explicitly supplied isolated test database', () => {
    const testUrl = 'postgresql://test:placeholder@127.0.0.1/archloom_notifications_test';
    expect(loadRuntimeConfig({ RUN_DATABASE_TESTS: '1', DATABASE_URL: testUrl }, directory)).toBe(testUrl);
  });
  it('does not load local development credentials in test mode', () => {
    writeFileSync(join(directory, '.env.local'), `DATABASE_URL=${local}\n`);
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS:'1' }, directory)).toThrow();
  });
  it('rejects migration credentials in the runtime environment', () => {
    expect(() => loadRuntimeConfig({ DATABASE_URL: local, NOTIFICATION_MIGRATION_URL: 'placeholder' }, directory)).toThrow();
  });
  it('rejects an administrator as runtime identity', () => {
    expect(() => loadRuntimeConfig({ DATABASE_URL:'postgresql://archloom_local:placeholder@127.0.0.1/archloom_notifications' }, directory)).toThrow();
  });
  it('rejects project databases and administrator test credentials', () => {
    expect(() => loadRuntimeConfig({ DATABASE_URL:'postgresql://other:placeholder@127.0.0.1/archloom' }, directory)).toThrow();
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS:'1', DATABASE_URL:'postgresql://archloom_local:placeholder@127.0.0.1/archloom_notifications_test' }, directory)).toThrow();
  });
  it('rejects unsafe or overridden test targets', () => {
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS:'1', DATABASE_URL: remote }, directory)).toThrow();
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS:'1', DATABASE_URL:'postgresql://test:placeholder@127.0.0.1/archloom_notifications_test', PGHOST:'other' }, directory)).toThrow();
  });
  it('restricts local-development to the exact loopback database and runtime role', () => {
    const url = 'postgresql://archloom_notification_dev:placeholder@127.0.0.1:5432/archloom_notifications';
    const env = { ARCHLOOM_NOTIFICATION_MODE:'local-development', DATABASE_URL:url };
    expect(loadRuntimeConfig(env, directory)).toBe(url);
    for (const bad of [
      { DATABASE_URL:url.replace('127.0.0.1', 'remote.example') },
      { DATABASE_URL:url.replace('archloom_notification_dev', 'other') },
      { DATABASE_URL:url.replace('archloom_notifications', 'archloom_notifications_test') },
      { PGHOST:'remote' }, { RUN_DATABASE_TESTS:'1' },
    ]) expect(() => loadRuntimeConfig({...env, ...bad}, directory)).toThrow();
  });
});
