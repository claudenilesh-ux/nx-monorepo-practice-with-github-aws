import { projectMigrationTarget } from './migration-target';
describe('project migration target', () => {
  it('accepts the matching local administrator target', () => expect(projectMigrationTarget('postgresql://archloom_local:x@127.0.0.1:5432/archloom_test', 'test')).toBeTruthy());
  it.each(['postgresql://archloom_local:x@127.0.0.1:5432/archloom', 'postgresql://archloom_local:x@remote.example:5432/archloom_test', 'postgresql://other:x@127.0.0.1:5432/archloom_test'])('rejects unsafe test target', (url) => expect(() => projectMigrationTarget(url, 'test')).toThrow());
});
