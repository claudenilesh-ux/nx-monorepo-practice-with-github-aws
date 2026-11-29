import { publishOne } from '../../outbox-publisher';

const event = { eventId: '11111111-1111-4111-8111-111111111111', eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1, projectId: '22222222-2222-4222-8222-222222222222', grantId: '33333333-3333-4333-8333-333333333333', recipientUserId: 'user_example', role: 'VIEWER', occurredAt: '2026-11-29T07:00:00.000Z' };
const claim = { eventId: event.eventId, payload: event, attemptCount: 1 };
const updateMany = jest.fn().mockResolvedValue({ count: 1 });
const db = { $queryRaw: jest.fn(), projectOutbox: { updateMany } };
beforeEach(() => { jest.clearAllMocks(); db.$queryRaw.mockResolvedValue([claim]); });
it('marks a claim published only after acknowledgement', async () => {
  const send = jest.fn().mockResolvedValue(undefined);
  await publishOne(db as never, send);
  expect(send).toHaveBeenCalledWith(event);
  expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ eventId: event.eventId, status: 'PROCESSING', claimToken: expect.any(String) }), data: expect.objectContaining({ status: 'PUBLISHED' }) }));
});
it('retains a failed claim with a retry time', async () => {
  await publishOne(db as never, jest.fn().mockRejectedValue(new Error('broker down')));
  expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING', lastErrorCode: 'PUBLISH_FAILED', nextAttemptAt: expect.any(Date) }) }));
});
it('stops the publisher if the producer cannot close', async () => {
  const { PublisherShutdownError } = await import('../../outbox-publisher');
  await expect(publishOne(db as never, jest.fn().mockRejectedValue(new PublisherShutdownError()))).rejects.toBeInstanceOf(PublisherShutdownError);
  expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING' }) }));
});
it('stops even if recording a shutdown failure also fails', async () => {
  const { PublisherShutdownError } = await import('../../outbox-publisher');
  updateMany.mockRejectedValueOnce(new Error('database unavailable'));
  await expect(publishOne(db as never, jest.fn().mockRejectedValue(new PublisherShutdownError()))).rejects.toBeInstanceOf(PublisherShutdownError);
});
