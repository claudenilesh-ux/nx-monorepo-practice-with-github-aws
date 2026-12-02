import { createServer } from 'node:http';
import { createApp } from './service';
import { validateMigrationTarget, validateTestTarget } from './target';

describe('health', () => {
  async function check(probe: () => Promise<void>) {
    const server = createServer(createApp(probe));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('missing address');
      const response = await fetch(`http://127.0.0.1:${address.port}/health`);
      return [response.status, await response.json()];
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
  }
  it('reports readiness', async () => expect(await check(async () => undefined)).toEqual([200, {status:'ok'}]));
  it('hides database errors', async () => expect(await check(async () => { throw new Error('private'); })).toEqual([503, {status:'unavailable'}]));
});

describe('test database target', () => {
  const valid = 'postgresql://test:test@127.0.0.1:5432/archloom_notifications_test';
  it('accepts the isolated local database', () => expect(() => validateTestTarget(valid, {})).not.toThrow());
  it.each(['postgresql://test:test@127.0.0.1:5432/archloom_notifications', 'postgresql://test:test@127.0.0.1:5432/archloom', 'postgresql://test:test@cloud.example/archloom_notifications_test', valid+'?host=cloud.example'])('rejects unsafe target', (url) => expect(() => validateTestTarget(url, {})).toThrow());
  it('rejects alternate overrides', () => expect(() => validateTestTarget(valid, {PGHOST:'elsewhere'})).toThrow());
});

describe('migration guard', () => {
  it('rejects development database in test mode', () => {
    expect(() => validateMigrationTarget('postgresql://archloom_local:x@127.0.0.1:5432/archloom_notifications', 'archloom_notifications', {RUN_DATABASE_TESTS:'1'})).toThrow();
  });
  it('rejects inherited PostgreSQL settings', () => expect(() => validateTestTarget('postgresql://test:test@127.0.0.1/archloom_notifications_test', {PGSSLMODE:'disable'})).toThrow());
});
