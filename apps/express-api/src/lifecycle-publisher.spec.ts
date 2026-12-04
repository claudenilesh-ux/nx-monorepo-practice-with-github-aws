import { randomUUID } from 'node:crypto';
import { publishLifecycleOne, retryDelayMs, validatePublisherEnvironment } from './lifecycle-publisher';

const projectId = randomUUID();
const eventId = randomUUID();
const payload = { eventId, eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId, occurredAt: '2026-12-04T10:00:00.000Z' };
const fakeDb = (claim: unknown) => ({ $queryRaw: jest.fn(async () => (claim ? [claim] : [])), projectLifecycleOutbox: { updateMany: jest.fn(async () => ({ count: 1 })) } });
const testUrl = 'postgresql://archloom_project_test:x@127.0.0.1:5432/archloom_test';

describe('publishLifecycleOne', () => {
  it('returns false when nothing is due', async () => expect(await publishLifecycleOne(fakeDb(null) as never, jest.fn())).toBe(false));
  it('sends the validated event, then marks only its own unexpired claim published', async () => {
    const db = fakeDb({ eventId, projectId, payload, attemptCount: 1 });
    const send = jest.fn(async () => undefined);
    expect(await publishLifecycleOne(db as never, send)).toBe(true);
    expect(send).toHaveBeenCalledWith(payload);
    const [{ where, data }] = (db.projectLifecycleOutbox.updateMany.mock.calls[0] as unknown) as [{ where: Record<string, unknown>; data: Record<string, unknown> }];
    expect(where).toMatchObject({ eventId, status: 'PROCESSING', claimToken: expect.any(String), leaseExpiresAt: { gt: expect.any(Date) } });
    expect(data).toMatchObject({ status: 'PUBLISHED', claimToken: null, leaseExpiresAt: null, lastErrorCode: null });
  });
  it('keeps a failed event pending with backoff and a reason code, never dropped', async () => {
    const db = fakeDb({ eventId, projectId, payload, attemptCount: 3 });
    await publishLifecycleOne(db as never, async () => { throw new Error('broker'); });
    const [{ data }] = (db.projectLifecycleOutbox.updateMany.mock.calls[0] as unknown) as [{ data: { status: string; nextAttemptAt: Date; lastErrorCode: string } }];
    expect(data).toMatchObject({ status: 'PENDING', lastErrorCode: 'PUBLISH_FAILED' });
    expect(data.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });
  it.each([['mismatched event ID', { ...payload, eventId: randomUUID() }], ['malformed payload', { ...payload, extra: 1 }], ['wrong project', { ...payload, projectId: randomUUID() }]])('never sends a %s', async (_name, bad) => {
    const db = fakeDb({ eventId, projectId, payload: bad, attemptCount: 1 });
    const send = jest.fn();
    await publishLifecycleOne(db as never, send);
    expect(send).not.toHaveBeenCalled();
    expect(db.projectLifecycleOutbox.updateMany.mock.calls[0]).toMatchObject([{ data: { status: 'PENDING', lastErrorCode: 'INVALID_EVENT' } }]);
  });
  it('bounds the retry delay between 1 and 60 seconds', () => {
    expect(retryDelayMs(1, () => 0)).toBe(1000);
    expect(retryDelayMs(30, () => 1)).toBe(60_000);
    expect(retryDelayMs(4, () => 0.5)).toBe(6000);
  });
});

describe('validatePublisherEnvironment', () => {
  const env = { ARCHLOOM_DATABASE_PROFILE: 'test', RUN_DATABASE_TESTS: '1', PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true', DATABASE_URL: testUrl, PROJECT_LIFECYCLE_TOPIC: 'archloom-test-x', KAFKA_BROKERS: '127.0.0.1:9092' };
  it('accepts the isolated profile only', () => expect(validatePublisherEnvironment(env)).toBe('archloom-test-x'));
  it.each([
    ['local profile', { ARCHLOOM_DATABASE_PROFILE: 'local' }], ['capture off', { PROJECT_LIFECYCLE_OUTBOX_ENABLED: undefined }],
    ['business topic', { PROJECT_LIFECYCLE_TOPIC: 'archloom.project-deleted.v1' }], ['notification topic', { PROJECT_LIFECYCLE_TOPIC: 'archloom-local-project-access' }],
    ['remote broker', { KAFKA_BROKERS: 'kafka:9092' }], ['development database', { DATABASE_URL: testUrl.replace('/archloom_test', '/archloom') }],
  ])('refuses %s', (_name, patch) => expect(() => validatePublisherEnvironment({ ...env, ...patch } as NodeJS.ProcessEnv)).toThrow());
});
