import { validateProjectAccessGranted } from '@nx-learning/notification-events';

const event = {
  eventId: '11111111-1111-4111-8111-111111111111', eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1,
  projectId: '22222222-2222-4222-8222-222222222222', grantId: '33333333-3333-4333-8333-333333333333',
  recipientUserId: 'user_example', role: 'EDITOR', occurredAt: '2026-11-29T07:00:00.000Z',
};
const now = Date.parse('2026-11-29T07:00:00.000Z');
describe('project access event contract', () => {
  it('accepts the versioned event and matching key', () => expect(validateProjectAccessGranted(event, event.projectId, now)).toEqual(event));
  it('accepts a valid UTC RFC3339 timestamp without fractional seconds', () => expect(validateProjectAccessGranted({ ...event, occurredAt: '2026-11-29T07:00:00Z' }, event.projectId, now)).toBeDefined());
  it.each([
    [{ ...event, eventId: 'bad' }, event.projectId], [{ ...event, projectId: 'bad' }, event.projectId],
    [{ ...event, grantId: 'bad' }, event.projectId], [{ ...event, role: 'OWNER' }, event.projectId],
    [{ ...event, schemaVersion: 2 }, event.projectId], [{ ...event, eventType: 'OTHER' }, event.projectId],
    [event, 'different'], [{ ...event, recipientUserId: '' }, event.projectId],
    [{ ...event, recipientUserId: 'x'.repeat(257) }, event.projectId],
    [{ ...event, occurredAt: '2026-11-29T07:01:01.000Z' }, event.projectId],
    [{ ...event, occurredAt: '2026-02-30T07:00:00.000Z' }, event.projectId],
    [{ ...event, extra: 'x' }, event.projectId], [{ ...event, extra: 'x'.repeat(17000) }, event.projectId],
  ])('rejects invalid data', (value, key) => expect(() => validateProjectAccessGranted(value, key, now)).toThrow());
});
