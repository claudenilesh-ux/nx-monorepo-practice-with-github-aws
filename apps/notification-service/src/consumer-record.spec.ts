import { classifyRecord, nextOffset } from './consumer-record';

const now = Date.parse('2026-01-01T01:00:00.000Z');
const projectId = '11111111-1111-4111-8111-111111111111';
const event = { eventId: '22222222-2222-4222-8222-222222222222', eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1, projectId, grantId: '33333333-3333-4333-8333-333333333333', recipientUserId: 'user_test', role: 'EDITOR', occurredAt: '2026-01-01T00:00:00.000Z' };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value));

describe('consumer record validation', () => {
  it('expires at the one-hour boundary', () => {
    expect(classifyRecord(encode(event), Buffer.from(projectId), now)).toMatchObject({ kind: 'valid', status: 'CANCELLED', reason: 'EXPIRED' });
    expect(classifyRecord(encode(event), Buffer.from(projectId), now - 1)).toMatchObject({ kind: 'valid', status: 'PENDING', reason: null });
  });
  it('rejects invalid bytes, wrong keys, oversized data and future timestamps', () => {
    for (const [value, key] of [[Buffer.from([0xff]), Buffer.from(projectId)], [encode(event), Buffer.from('wrong')], [Buffer.alloc(16385), Buffer.from(projectId)], [encode({...event, occurredAt: '2026-01-01T01:01:01.000Z'}), Buffer.from(projectId)]] as const) {
      expect(classifyRecord(value, key, now).kind).toBe('invalid');
    }
  });
  it('preserves offset precision', () => expect(nextOffset('9007199254740993')).toBe('9007199254740994'));
});
