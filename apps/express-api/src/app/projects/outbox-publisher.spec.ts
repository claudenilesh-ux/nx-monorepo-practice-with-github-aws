import { publishOne, createReliableSender } from '../../outbox-publisher';

const event = { eventId: '11111111-1111-4111-8111-111111111111', eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1, projectId: '22222222-2222-4222-8222-222222222222', grantId: '33333333-3333-4333-8333-333333333333', recipientUserId: 'user_example', role: 'VIEWER', occurredAt: '2026-11-29T07:00:00.000Z' } as const;
const claim = { eventId: event.eventId, payload: event, attemptCount: 1 };
const updateMany = jest.fn().mockResolvedValue({ count: 1 });
const db = { $queryRaw: jest.fn(), projectOutbox: { updateMany } };
it('reuses a connected producer and replaces it after a fatal send error', async () => {
  const first = { connect: jest.fn().mockResolvedValue(undefined), disconnect: jest.fn().mockResolvedValue(undefined), send: jest.fn().mockRejectedValueOnce(Object.assign(new Error('fatal'), { fatal: true })) };
  const second = { connect: jest.fn().mockResolvedValue(undefined), disconnect: jest.fn().mockResolvedValue(undefined), send: jest.fn().mockResolvedValue([]) };
  const create = jest.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const sender = createReliableSender(create, 'test-topic');
  await expect(sender.send(event)).rejects.toThrow('fatal');
  await sender.send(event);
  await sender.send(event);
  expect(first.disconnect).toHaveBeenCalledTimes(1);
  expect(second.connect).toHaveBeenCalledTimes(1);
  expect(second.send).toHaveBeenCalledWith({ topic: 'test-topic', messages: [{ key: event.projectId, value: JSON.stringify(event) }] });
  await sender.close();
  expect(second.disconnect).toHaveBeenCalledTimes(1);
});
it('stops when a producer operation exceeds the claim-safe deadline', async () => {
  jest.useFakeTimers();
  try {
    const producer = { connect: jest.fn().mockResolvedValue(undefined), disconnect: jest.fn().mockResolvedValue(undefined), send: jest.fn().mockReturnValue(new Promise(() => undefined)) };
    const sender = createReliableSender(() => producer, 'test-topic');
    const result = sender.send(event);
    const assertion = expect(result).rejects.toMatchObject({ name: 'Error' });
    await jest.advanceTimersByTimeAsync(45_000);
    await assertion;
    await sender.close();
  } finally { jest.useRealTimers(); }
});
beforeEach(() => { jest.clearAllMocks(); db.$queryRaw.mockResolvedValue([claim]); });
it('marks a claim published only after acknowledgement', async () => {
  const send = jest.fn().mockResolvedValue(undefined);
  await publishOne(db as never, send);
  expect(send).toHaveBeenCalledWith(event);
  expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ eventId: event.eventId, status: 'PROCESSING', claimToken: expect.any(String) }), data: expect.objectContaining({ status: 'PUBLISHED' }) }));
});
it('selects only local-development outbox records in local mode', async () => {
  await publishOne(db as never, jest.fn().mockResolvedValue(undefined), 'local-development');
  const [sql, ...values] = db.$queryRaw.mock.calls[0];
  expect(sql.join('?')).toContain('"environment"=');
  expect(values).toContain('local-development');
});
it('restricts live publishing to bound smtp events', async () => {
  const payload={...event,schemaVersion:2,deliveryMode:'smtp'};
  db.$queryRaw.mockResolvedValue([{...claim,payload,deliveryMode:'smtp'}]);
  const send=jest.fn().mockResolvedValue(undefined);
  await publishOne(db as never,send,'local-development','smtp',true);
  expect(send).toHaveBeenCalledWith(payload);
  const [sql,...values]=db.$queryRaw.mock.calls[0];
  expect(sql.join('?')).toContain('"deliveryMode"=');
  expect(values).toContain('smtp');
  await expect(publishOne(db as never,send,'local-development','smtp')).rejects.toThrow('Missing delivery binding');
});
it('refuses a legacy mock event or mismatched payload in the live publisher', async () => {
  const send=jest.fn();
  db.$queryRaw.mockResolvedValue([{...claim,deliveryMode:null}]);
  await publishOne(db as never,send,'local-development','smtp',true);
  expect(send).not.toHaveBeenCalled();
  expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'PENDING',lastErrorCode:'PUBLISH_FAILED'})}));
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
