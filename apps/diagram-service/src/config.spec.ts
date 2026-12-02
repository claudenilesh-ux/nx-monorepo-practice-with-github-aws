import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRuntimeConfig } from './config';

const dev = 'postgresql://archloom_diagrams_dev:placeholder@127.0.0.1:5432/archloom_diagrams';
const test = 'postgresql://archloom_diagrams_test:placeholder@127.0.0.1:5432/archloom_diagrams_test';
const project = 'postgresql://archloom_project_dev:placeholder@127.0.0.1:5432/archloom';

describe('runtime configuration', () => {
  let directory: string;
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'diagram-config-')); });
  afterEach(() => { rmSync(directory, { recursive: true, force: true }); });

  it('loads the app-local file and applies defaults', () => {
    writeFileSync(join(directory, '.env.local'), `DIAGRAM_DATABASE_URL=${dev}\n`);
    expect(loadRuntimeConfig({}, directory)).toEqual({ url: dev, host: '127.0.0.1', port: 3003, timeoutMs: 2000, test: false });
  });
  it('gives process variables precedence over the file', () => {
    writeFileSync(join(directory, '.env.local'), `DIAGRAM_DATABASE_URL=${project}\nDIAGRAM_PORT=4000\n`);
    expect(loadRuntimeConfig({ DIAGRAM_DATABASE_URL: dev, DIAGRAM_PORT: '3100' }, directory)).toMatchObject({ url: dev, port: 3100 });
  });
  it('never uses inherited Project or Notification configuration', () => {
    expect(() => loadRuntimeConfig({ DATABASE_URL: dev }, directory)).toThrow('Missing');
    expect(() => loadRuntimeConfig({ DATABASE_URL: dev, PORT: '3001' }, directory)).toThrow('Missing');
    expect(loadRuntimeConfig({ DIAGRAM_DATABASE_URL: dev, DATABASE_URL: project, PORT: '3001' }, directory)).toMatchObject({ url: dev, port: 3003 });
  });
  it('rejects Project, Notification and cloud targets', () => {
    for (const url of [project, 'postgresql://archloom_diagrams_dev:x@127.0.0.1/archloom_notifications', 'postgresql://archloom_diagrams_dev:x@db.prisma.io/archloom_diagrams']) {
      expect(() => loadRuntimeConfig({ DIAGRAM_DATABASE_URL: url }, directory)).toThrow();
    }
  });
  it('rejects conflicting connection overrides and runtime migration credentials', () => {
    for (const extra of [{ PGHOST: 'other' }, { PGDATABASE: 'archloom' }, { DIRECT_URL: 'x' }, { DIAGRAM_MIGRATION_URL: 'x' }]) {
      expect(() => loadRuntimeConfig({ DIAGRAM_DATABASE_URL: dev, ...extra }, directory)).toThrow();
    }
  });
  it('rejects overrides that arrive from the local file', () => {
    writeFileSync(join(directory, '.env.local'), `DIAGRAM_DATABASE_URL=${dev}\nPGHOST=other\n`);
    expect(() => loadRuntimeConfig({}, directory)).toThrow();
  });
  it('test mode accepts only the explicit test database and never loads the local file', () => {
    writeFileSync(join(directory, '.env.local'), `DIAGRAM_DATABASE_URL=${dev}\n`);
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS: '1' }, directory)).toThrow('Missing');
    expect(loadRuntimeConfig({ RUN_DATABASE_TESTS: '1', DIAGRAM_DATABASE_URL: test }, directory)).toMatchObject({ url: test, test: true });
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS: '1', DIAGRAM_DATABASE_URL: dev }, directory)).toThrow();
    expect(() => loadRuntimeConfig({ DIAGRAM_DATABASE_URL: test }, directory)).toThrow();
    expect(() => loadRuntimeConfig({ RUN_DATABASE_TESTS: 'yes', DIAGRAM_DATABASE_URL: test }, directory)).toThrow();
  });
  it('validates host, port and timeout', () => {
    const base = { DIAGRAM_DATABASE_URL: dev };
    expect(() => loadRuntimeConfig({ ...base, DIAGRAM_HOST: '0.0.0.0' }, directory)).toThrow();
    for (const port of ['0', '70000', 'abc', '30.5']) expect(() => loadRuntimeConfig({ ...base, DIAGRAM_PORT: port }, directory)).toThrow();
    for (const ms of ['10', '20000', 'x']) expect(() => loadRuntimeConfig({ ...base, DIAGRAM_DB_TIMEOUT_MS: ms }, directory)).toThrow();
    expect(loadRuntimeConfig({ ...base, DIAGRAM_DB_TIMEOUT_MS: '500', DIAGRAM_HOST: '::1' }, directory)).toMatchObject({ timeoutMs: 500, host: '::1' });
  });
  it('does not put the database URL or password in error messages', () => {
    try { loadRuntimeConfig({ DIAGRAM_DATABASE_URL: project }, directory); } catch (error) { expect(String(error)).not.toMatch(/placeholder|archloom_project_dev|postgresql:/); }
    expect.assertions(1);
  });
});
