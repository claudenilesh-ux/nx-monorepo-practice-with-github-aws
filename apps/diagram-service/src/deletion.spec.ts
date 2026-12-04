import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { lifecycleFingerprint, serializeProjectDeleted, validateProjectDeleted } from '../../../libs/diagram-access/src';
import { classifyDeletion, coordinateId, nextOffset } from './deletion-record';
import { checkDelivered, checkOffsets, loadWorkerConfig } from './deletion-worker';

const projectId = randomUUID();
const event = { eventId: randomUUID(), eventType: 'PROJECT_DELETED', schemaVersion: 1, projectId, occurredAt: '2026-12-04T10:00:00.000Z' };
const cleanupUrl = 'postgresql://archloom_diagrams_cleanup_test:x@127.0.0.1:5432/archloom_diagrams_test';
const env = { RUN_DATABASE_TESTS: '1', DIAGRAM_DELETION_WORKER: 'isolated-test', DIAGRAM_CLEANUP_DATABASE_URL: cleanupUrl, DIAGRAM_DELETION_TOPIC: 'archloom-test-x', DIAGRAM_DELETION_GROUP: 'archloom-diagram-deletion-test-x', KAFKA_BROKERS: '127.0.0.1:9092' };

describe('PROJECT_DELETED contract', () => {
  it('accepts exactly the contract and serializes canonically', () => {
    expect(validateProjectDeleted(event, projectId)).toEqual(event);
    expect(serializeProjectDeleted(validateProjectDeleted({ occurredAt: event.occurredAt, projectId, schemaVersion: 1, eventType: 'PROJECT_DELETED', eventId: event.eventId }, projectId))).toBe(JSON.stringify(event));
    expect(lifecycleFingerprint(validateProjectDeleted(event, projectId))).toMatch(/^[0-9a-f]{64}$/);
  });
  it.each([
    ['wrong key', event, randomUUID()], ['extra field', { ...event, name: 'x' }, projectId], ['missing field', { ...event, occurredAt: undefined }, projectId],
    ['other type', { ...event, eventType: 'PROJECT_RENAMED' }, projectId], ['version 2', { ...event, schemaVersion: 2 }, projectId],
    ['string version', { ...event, schemaVersion: '1' }, projectId], ['uppercase', { ...event, projectId: projectId.toUpperCase() }, projectId.toUpperCase()],
    ['offset timestamp', { ...event, occurredAt: '2026-12-04T15:30:00.000+05:30' }, projectId], ['no millis', { ...event, occurredAt: '2026-12-04T10:00:00Z' }, projectId],
    ['impossible date', { ...event, occurredAt: '2026-02-30T10:00:00.000Z' }, projectId], ['array', [event], projectId],
  ])('rejects %s', (_name, value, key) => expect(() => validateProjectDeleted(value, key)).toThrow());
});

describe('classifyDeletion', () => {
  const raw = Buffer.from(JSON.stringify(event));
  it('classifies a valid record with a stable fingerprint and never keeps raw bytes', () => {
    const result = classifyDeletion(raw, Buffer.from(projectId));
    expect(result).toMatchObject({ kind: 'valid', event, fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(classifyDeletion(Buffer.from('{"email":"x@y.z"}'), Buffer.from(projectId)))).not.toMatch(/x@y\.z/);
  });
  it.each([
    ['null value', null, Buffer.from(projectId)], ['null key', raw, null], ['invalid UTF-8', Buffer.from([0xff, 0xfe]), Buffer.from(projectId)],
    ['oversized', Buffer.alloc(16 * 1024 + 1, 32), Buffer.from(projectId)], ['long key', raw, Buffer.alloc(65, 97)],
  ])('quarantines %s', (_name, value, key) => expect(classifyDeletion(value as Buffer | null, key as Buffer | null)).toMatchObject({ kind: 'invalid', reason: 'INVALID_EVENT', payloadHash: expect.stringMatching(/^[0-9a-f]{64}$/) }));
  it('derives one ID per coordinate and the next offset', () => {
    const a = { topic: 't', partition: 1, offset: '5' };
    expect(coordinateId(a)).toBe(coordinateId({ ...a }));
    expect(coordinateId(a)).not.toBe(coordinateId({ ...a, offset: '6' }));
    expect(nextOffset('9223372036854775806')).toBe('9223372036854775807');
    expect(() => nextOffset('-1')).toThrow();
  });
});

describe('worker safety', () => {
  it('accepts only the explicit isolated configuration', () => {
    expect(loadWorkerConfig(env)).toMatchObject({ topic: 'archloom-test-x', groupId: 'archloom-diagram-deletion-test-x', initialize: false });
    expect(loadWorkerConfig({ ...env, DIAGRAM_DELETION_INITIALIZE_GROUP: 'earliest' }).initialize).toBe(true);
  });
  it.each([
    ['no opt-in', { DIAGRAM_DELETION_WORKER: undefined }], ['not test mode', { RUN_DATABASE_TESTS: undefined }],
    ['business topic', { DIAGRAM_DELETION_TOPIC: 'archloom.project-deleted.v1' }], ['business group', { DIAGRAM_DELETION_GROUP: 'archloom-diagram-deletion-v1' }],
    ['notification topic', { DIAGRAM_DELETION_TOPIC: 'archloom-local-project-access' }], ['remote broker', { KAFKA_BROKERS: 'kafka.example.com:9092' }],
    ['API role', { DIAGRAM_CLEANUP_DATABASE_URL: cleanupUrl.replace('archloom_diagrams_cleanup_test', 'archloom_diagrams_test') }],
    ['development database', { DIAGRAM_CLEANUP_DATABASE_URL: cleanupUrl.replace('/archloom_diagrams_test', '/archloom_diagrams') }],
    ['API URL present', { DIAGRAM_DATABASE_URL: cleanupUrl }], ['other initialization', { DIAGRAM_DELETION_INITIALIZE_GROUP: 'latest' }],
    ['libpq override', { PGHOST: 'elsewhere' }],
  ])('refuses %s', (_name, patch) => expect(() => loadWorkerConfig({ ...env, ...patch } as NodeJS.ProcessEnv)).toThrow());
  // 13.07 R9: the ordinary local profile, with its fixed names and development cleanup role only.
  const localUrl = cleanupUrl.replace('archloom_diagrams_cleanup_test', 'archloom_diagrams_cleanup_dev').replace('/archloom_diagrams_test', '/archloom_diagrams');
  const local = { DIAGRAM_DELETION_WORKER: 'local-development', DIAGRAM_CLEANUP_DATABASE_URL: localUrl, DIAGRAM_DELETION_TOPIC: 'archloom-local-project-lifecycle', DIAGRAM_DELETION_GROUP: 'archloom-local-diagram-deletion', KAFKA_BROKERS: '127.0.0.1:9092' };
  it('accepts exactly the local development configuration', () => {
    expect(loadWorkerConfig(local)).toMatchObject({ topic: 'archloom-local-project-lifecycle', groupId: 'archloom-local-diagram-deletion', test: false });
    expect(loadWorkerConfig(env).test).toBe(true);
  });
  it.each([
    ['test mode', { RUN_DATABASE_TESTS: '1' }], ['isolated value outside test mode', { DIAGRAM_DELETION_WORKER: 'isolated-test' }],
    ['isolated topic', { DIAGRAM_DELETION_TOPIC: 'archloom-test-x' }], ['other group', { DIAGRAM_DELETION_GROUP: 'archloom-diagram-deletion-test-x' }],
    ['notification topic', { DIAGRAM_DELETION_TOPIC: 'archloom-local-project-access' }], ['other broker', { KAFKA_BROKERS: 'localhost:9092' }],
    ['test cleanup role', { DIAGRAM_CLEANUP_DATABASE_URL: cleanupUrl }], ['API role', { DIAGRAM_CLEANUP_DATABASE_URL: localUrl.replace('archloom_diagrams_cleanup_dev', 'archloom_diagrams_dev') }],
    ['remote host', { DIAGRAM_CLEANUP_DATABASE_URL: localUrl.replace('127.0.0.1', 'db.example.com') }], ['API URL present', { DIAGRAM_DATABASE_URL: localUrl }],
  ])('local profile refuses %s', (_name, patch) => expect(() => loadWorkerConfig({ ...local, ...patch } as NodeJS.ProcessEnv)).toThrow());
  const bounds = [{ partition: 0, low: '2', high: '5' }, { partition: 1, low: '0', high: '0' }];
  it('accepts committed offsets inside the retained range', () => expect(() => checkOffsets([{ partition: 0, offset: '2' }, { partition: 1, offset: '0' }], bounds)).not.toThrow());
  it.each<[string, { partition: number; offset: string }[], string]>([
    ['missing partition', [{ partition: 0, offset: '3' }], 'MISSING_GROUP_OFFSETS'], ['no commit', [{ partition: 0, offset: '-1' }, { partition: 1, offset: '0' }], 'MISSING_GROUP_OFFSETS'],
    ['retention gap', [{ partition: 0, offset: '1' }, { partition: 1, offset: '0' }], 'RETENTION_GAP'], ['beyond end', [{ partition: 0, offset: '6' }, { partition: 1, offset: '0' }], 'GROUP_OFFSET_OUT_OF_RANGE'],
  ])('fails closed: %s', (_name, offsets, code) => expect(() => checkOffsets(offsets, bounds)).toThrow(code));
  it('processes only exactly the next committed offset', () => {
    expect(() => checkDelivered('4', '4')).not.toThrow();
    for (const [committed, delivered] of [['4', '5'], ['4', '3'], [undefined, '0'], ['-1', '0']] as const) expect(() => checkDelivered(committed, delivered)).toThrow('INVALID_DELIVERED_OFFSET');
  });
});
