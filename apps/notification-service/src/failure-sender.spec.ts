import { createFailureSender, FailurePublisherShutdownError } from './failure-sender';

it('reuses a producer and replaces it after a fatal error', async () => {
  const first = { connect: jest.fn().mockResolvedValue(undefined), disconnect: jest.fn().mockResolvedValue(undefined), send: jest.fn().mockRejectedValueOnce(Object.assign(new Error('fatal'), { fatal: true })) };
  const second = { connect: jest.fn().mockResolvedValue(undefined), disconnect: jest.fn().mockResolvedValue(undefined), send: jest.fn().mockResolvedValue([]) };
  const create = jest.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const sender = createFailureSender(create, 'disposable');
  await expect(sender.send('failure-id', 'payload')).rejects.toThrow('fatal');
  await sender.send('failure-id', 'payload');
  await sender.send('failure-id', 'payload');
  expect(first.disconnect).toHaveBeenCalledTimes(1);
  expect(second.connect).toHaveBeenCalledTimes(1);
  expect(second.send).toHaveBeenCalledWith({ topic: 'disposable', messages: [{ key: 'failure-id', value: 'payload' }] });
  await sender.close();
  expect(second.disconnect).toHaveBeenCalledTimes(1);
});

it('stops a stalled send before the claim expires', async () => {
  jest.useFakeTimers();
  try {
    const producer = { connect: jest.fn().mockResolvedValue(undefined), disconnect: jest.fn().mockResolvedValue(undefined), send: jest.fn().mockReturnValue(new Promise(() => undefined)) };
    const sender = createFailureSender(() => producer, 'disposable');
    const assertion = expect(sender.send('id', 'payload')).rejects.toBeInstanceOf(FailurePublisherShutdownError);
    await jest.advanceTimersByTimeAsync(45_000);
    await assertion;
    await sender.close();
  } finally { jest.useRealTimers(); }
});
