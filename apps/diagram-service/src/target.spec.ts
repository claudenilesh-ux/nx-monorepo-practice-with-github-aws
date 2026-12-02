import { expectedIdentity, validateMigrationTarget, validateRuntimeTarget } from './target';

const dev = 'postgresql://archloom_diagrams_dev:x@127.0.0.1:5432/archloom_diagrams';
const test = 'postgresql://archloom_diagrams_test:x@127.0.0.1:5432/archloom_diagrams_test';

describe('runtime target guard', () => {
  it('accepts the intended development and test targets', () => {
    expect(() => validateRuntimeTarget(dev, false, {})).not.toThrow();
    expect(() => validateRuntimeTarget(test, true, {})).not.toThrow();
    expect(() => validateRuntimeTarget(dev.replace('127.0.0.1', 'localhost'), false, {})).not.toThrow();
  });
  it.each([
    ['project database', 'postgresql://archloom_diagrams_dev:x@127.0.0.1/archloom'],
    ['project test database', 'postgresql://archloom_diagrams_dev:x@127.0.0.1/archloom_test'],
    ['notification database', 'postgresql://archloom_diagrams_dev:x@127.0.0.1/archloom_notifications'],
    ['notification test database', 'postgresql://archloom_diagrams_dev:x@127.0.0.1/archloom_notifications_test'],
    ['test database in development', 'postgresql://archloom_diagrams_dev:x@127.0.0.1/archloom_diagrams_test'],
    ['cloud host', 'postgresql://archloom_diagrams_dev:x@db.prisma.io/archloom_diagrams'],
    ['administrator role', 'postgresql://archloom_local:x@127.0.0.1/archloom_diagrams'],
    ['project role', 'postgresql://archloom_project_dev:x@127.0.0.1/archloom_diagrams'],
    ['notification role', 'postgresql://archloom_notification_dev:x@127.0.0.1/archloom_diagrams'],
    ['host override in query', `${dev}?host=db.example`],
    ['dbname override in query', `${dev}?dbname=archloom`],
    ['user override', `${dev}?user=archloom_local`],
    ['database override', `${dev}?database=archloom`],
    ['host override pointing to loopback', `${dev}?host=127.0.0.1`],
    ['port override', `${dev}?port=5433`],
    ['mixed-case parameter', `${dev}?HoSt=db.example`],
    ['mixed-case user', `${dev}?USER=archloom_local`],
    ['encoded parameter name', `${dev}?%75ser=archloom_local`],
    ['encoded database name', `${dev}?%64atabase=archloom`],
    ['duplicate parameters', `${dev}?sslmode=disable&sslmode=disable`],
    ['duplicate override', `${dev}?user=archloom_diagrams_dev&user=archloom_local`],
    ['unknown parameter', `${dev}?application_name=x`],
    ['benign-looking parameter', `${dev}?sslmode=disable`],
    ['empty query string', `${dev}?`],
    ['fragment', `${dev}#x`],
    ['garbage', 'not a url'],
  ])('rejects %s', (_name, url) => expect(() => validateRuntimeTarget(url, false, {})).toThrow());
  it('keeps test mode on the test database and role only', () => {
    expect(() => validateRuntimeTarget(dev, true, {})).toThrow();
    expect(() => validateRuntimeTarget(test, false, {})).toThrow();
  });
  it.each(['PGHOST', 'PGDATABASE', 'PGUSER', 'PGSSLMODE', 'DIRECT_URL'])('rejects inherited %s', (key) => expect(() => validateRuntimeTarget(dev, false, { [key]: 'x' })).toThrow());
});

describe('migration target guard', () => {
  const admin = (database: string) => `postgresql://archloom_local:x@127.0.0.1:5432/${database}`;
  it('accepts the administrator on the matching Diagram database', () => {
    expect(() => validateMigrationTarget(admin('archloom_diagrams'), 'archloom_diagrams', {})).not.toThrow();
    expect(() => validateMigrationTarget(admin('archloom_diagrams_test'), 'archloom_diagrams_test', { RUN_DATABASE_TESTS: '1' })).not.toThrow();
  });
  it('rejects other databases, mismatches, runtime roles and development targets in test mode', () => {
    expect(() => validateMigrationTarget(admin('archloom'), 'archloom', {})).toThrow();
    expect(() => validateMigrationTarget(admin('archloom_notifications'), 'archloom_notifications', {})).toThrow();
    expect(() => validateMigrationTarget(admin('archloom_diagrams'), 'archloom_diagrams_test', {})).toThrow();
    expect(() => validateMigrationTarget(dev, 'archloom_diagrams', {})).toThrow();
    expect(() => validateMigrationTarget(admin('archloom_diagrams'), 'archloom_diagrams', { RUN_DATABASE_TESTS: '1' })).toThrow();
    expect(() => validateMigrationTarget(admin('archloom_diagrams'), 'archloom_diagrams', { PGHOST: 'x' })).toThrow();
  });
  it.each(['?user=archloom_notification_dev', '?database=archloom', '?host=db.example', '?port=5433', '?HOST=x', '?%75ser=x', '?a=1&a=2', '?unknown=1', '?'])('rejects migration URL query %s', (query) => {
    expect(() => validateMigrationTarget(`${admin('archloom_diagrams')}${query}`, 'archloom_diagrams', {})).toThrow();
  });
});

describe('expectedIdentity', () => {
  it('reads the claimed database and role', () => expect(expectedIdentity(dev)).toEqual({ database: 'archloom_diagrams', role: 'archloom_diagrams_dev' }));
});
