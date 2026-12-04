import { randomUUID } from 'node:crypto';
import { publishLifecycleOne, retryDelayMs, validatePublisherEnvironment } from './lifecycle-publisher';

const projectId = randomUUID();
const eventId = randomUUID();
const payload = { eventId, eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId, occurredAt: '2026-12-04T10:00:00.000Z' };
const fakeDb = (claim: unknown) => ({ $queryRaw: jest.fn(async () => (claim ? [claim] : [])), $executeRaw: jest.fn<Promise<number>, unknown[]>(async () => 1) });
/** The SQL text and values of the n-th claim-bound update. */
const update = (db: ReturnType<typeof fakeDb>, n = 0) => { const [strings, ...values] = db.$executeRaw.mock.calls[n] as [TemplateStringsArray, ...unknown[]]; return { sql: strings.join('?'), values }; };
const testUrl = 'postgresql://archloom_project_test:x@127.0.0.1:5432/archloom_test';

describe('publishLifecycleOne', () => {
  it('returns false when nothing is due', async () => expect(await publishLifecycleOne(fakeDb(null) as never, jest.fn())).toBe(false));
  it('sends the validated event, then marks only its own unexpired claim published', async () => {
    const db = fakeDb({ eventId, projectId, payload, attemptCount: 1 });
    const send = jest.fn(async () => undefined);
    expect(await publishLifecycleOne(db as never, send)).toBe(true);
    expect(send).toHaveBeenCalledWith(payload);
    const { sql, values } = update(db);
    expect(sql).toContain(`"status" = 'PUBLISHED'`);
    // Lease expiry is evaluated by the database at the update itself, never against a time captured before the send.
    expect(sql).toMatch(/"status" = 'PROCESSING' AND "claimToken" = \?::uuid AND "leaseExpiresAt" > now\(\)/);
    expect(values).toEqual([eventId, expect.any(String)]);
  });
  it('keeps a failed event pending with backoff and a reason code, never dropped', async () => {
    const db = fakeDb({ eventId, projectId, payload, attemptCount: 3 });
    await publishLifecycleOne(db as never, async () => { throw new Error('broker'); });
    const { sql, values } = update(db);
    expect(sql).toContain(`"status" = 'PENDING'`);
    expect(sql).toContain(`"leaseExpiresAt" > now()`);
    expect(values).toEqual([expect.any(Number), 'PUBLISH_FAILED', eventId, expect.any(String)]);
    expect(values[0]).toBeGreaterThanOrEqual(1);
  });
  it.each([['mismatched event ID', { ...payload, eventId: randomUUID() }], ['malformed payload', { ...payload, extra: 1 }], ['wrong project', { ...payload, projectId: randomUUID() }]])('never sends a %s', async (_name, bad) => {
    const db = fakeDb({ eventId, projectId, payload: bad, attemptCount: 1 });
    const send = jest.fn();
    await publishLifecycleOne(db as never, send);
    expect(send).not.toHaveBeenCalled();
    expect(update(db).values).toContain('INVALID_EVENT');
  });
  it('bounds the retry delay between 1 and 60 seconds', () => {
    expect(retryDelayMs(1, () => 0)).toBe(1000);
    expect(retryDelayMs(30, () => 1)).toBe(60_000);
    expect(retryDelayMs(4, () => 0.5)).toBe(6000);
  });
});

describe('validatePublisherEnvironment', () => {
  const env = { ARCHLOOM_DATABASE_PROFILE: 'test', RUN_DATABASE_TESTS: '1', PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true', DATABASE_URL: testUrl, PROJECT_LIFECYCLE_TOPIC: 'archloom-test-x', KAFKA_BROKERS: '127.0.0.1:9092' };
  it('accepts the isolated profile', () => expect(validatePublisherEnvironment(env)).toMatchObject({ topic: 'archloom-test-x', binding: { environment: 'isolated-test', database: 'archloom_test' } }));
  // 13.07: the local development profile, with its own environment value, identity and fixed topic only.
  const local = { ARCHLOOM_DATABASE_PROFILE: 'local', ARCHLOOM_LIFECYCLE_MODE: 'local-development', PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true', DATABASE_URL: 'postgresql://archloom_project_dev:x@127.0.0.1:5432/archloom', PROJECT_LIFECYCLE_TOPIC: 'archloom-local-project-lifecycle', KAFKA_BROKERS: '127.0.0.1:9092' };
  it('accepts the local development profile', () => expect(validatePublisherEnvironment(local)).toMatchObject({ topic: 'archloom-local-project-lifecycle', binding: { environment: 'local-development', database: 'archloom', role: 'archloom_project_dev' } }));
  it.each([
    ['test flag', { RUN_DATABASE_TESTS: '1' }], ['cloud profile', { ARCHLOOM_DATABASE_PROFILE: 'cloud' }], ['isolated topic', { PROJECT_LIFECYCLE_TOPIC: 'archloom-test-x' }],
    ['notification topic', { PROJECT_LIFECYCLE_TOPIC: 'archloom-local-project-access' }], ['other broker', { KAFKA_BROKERS: 'localhost:9092' }],
    ['test database', { DATABASE_URL: testUrl }], ['other role', { DATABASE_URL: local.DATABASE_URL.replace('archloom_project_dev', 'archloom_local') }],
    ['other port', { DATABASE_URL: local.DATABASE_URL.replace(':5432', ':55432') }], ['remote host', { DATABASE_URL: local.DATABASE_URL.replace('127.0.0.1', 'db.prisma.io') }],
    ['direct URL', { DIRECT_URL: local.DATABASE_URL }], ['capture off', { PROJECT_LIFECYCLE_OUTBOX_ENABLED: undefined }], ['other mode', { ARCHLOOM_LIFECYCLE_MODE: 'isolated-test' }],
  ])('local profile refuses %s', (_name, patch) => expect(() => validatePublisherEnvironment({ ...local, ...patch } as NodeJS.ProcessEnv)).toThrow());
  it.each([
    ['local profile', { ARCHLOOM_DATABASE_PROFILE: 'local' }], ['lifecycle mode in test', { ARCHLOOM_LIFECYCLE_MODE: 'local-development' }], ['capture off', { PROJECT_LIFECYCLE_OUTBOX_ENABLED: undefined }],
    ['business topic', { PROJECT_LIFECYCLE_TOPIC: 'archloom.project-deleted.v1' }], ['notification topic', { PROJECT_LIFECYCLE_TOPIC: 'archloom-local-project-access' }],
    ['remote broker', { KAFKA_BROKERS: 'kafka:9092' }], ['development database', { DATABASE_URL: testUrl.replace('/archloom_test', '/archloom') }],
  ])('refuses %s', (_name, patch) => expect(() => validatePublisherEnvironment({ ...env, ...patch } as NodeJS.ProcessEnv)).toThrow());
});
