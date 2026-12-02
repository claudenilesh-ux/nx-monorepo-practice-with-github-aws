import { validateDatabaseTarget } from './load-local';
const url = 'postgresql://archloom_project_test:x@127.0.0.1:5432/archloom_test';
describe('project test database target', () => {
  it('rejects development, notification and remote databases', () => {
    expect(() => validateDatabaseTarget('test', url.replace('archloom_test', 'archloom'))).toThrow();
    expect(() => validateDatabaseTarget('test', url.replace('archloom_test', 'archloom_notifications_test'))).toThrow();
    expect(() => validateDatabaseTarget('test', url.replace('127.0.0.1', 'remote.example'))).toThrow();
  });
  it('rejects connection-string host overrides', () => expect(() => validateDatabaseTarget('test', url + '?host=remote.example')).toThrow());
  it('rejects inherited PostgreSQL connection settings', () => {
    process.env.PGHOST = 'remote.example';
    try { expect(() => validateDatabaseTarget('test', url)).toThrow(); } finally { delete process.env.PGHOST; }
  });
});
