import { KafkaJSConnectionError, KafkaJSNonRetriableError, KafkaJSNumberOfRetriesExceeded } from 'kafkajs';
import { isRecoverable, runRecoveryLoop } from './consumer-recovery';

it('retries a transient session only after cleanup, with one session at a time', async () => {
  const abort = new AbortController(); const calls: string[] = [];
  let attempts = 0;
  await runRecoveryLoop(async () => {
    calls.push('start'); attempts++;
    try { if (attempts === 1) throw new KafkaJSConnectionError('Connection timeout'); abort.abort(); }
    finally { calls.push('cleanup'); }
  }, abort.signal, async () => { calls.push('wait'); }, () => 0);
  expect(calls).toEqual(['start', 'cleanup', 'wait', 'start', 'cleanup']);
});

it('does not retry integrity, configuration, unknown, or wrapped fatal errors', async () => {
  for (const error of [new Error('MISSING_GROUP_OFFSETS'), new Error('unknown'), new KafkaJSConnectionError('unknown connection failure'), new KafkaJSNonRetriableError('invalid'), new KafkaJSNumberOfRetriesExceeded(new KafkaJSNonRetriableError('fatal'), { retryCount: 3, retryTime: 1 })]) {
    expect(isRecoverable(error)).toBe(false);
    const start = jest.fn().mockRejectedValue(error);
    await expect(runRecoveryLoop(start, new AbortController().signal)).rejects.toBe(error);
    expect(start).toHaveBeenCalledTimes(1);
  }
});

it('recognizes only the adapter’s structured database-unreachable error', () => {
  const unreachable = Object.assign(new Error('query failed'), { name: 'PrismaClientKnownRequestError', code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'DatabaseNotReachable' } } } });
  const other = Object.assign(new Error('query failed'), { name: 'PrismaClientKnownRequestError', code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'Other' } } } });
  expect(isRecoverable(unreachable)).toBe(true);
  expect(isRecoverable(other)).toBe(false);
});

it('uses capped exponential jitter and interrupts the retry wait', async () => {
  jest.useFakeTimers();
  try {
    const abort = new AbortController(); const start = jest.fn().mockRejectedValue(new KafkaJSConnectionError('Connection timeout'));
    const run = runRecoveryLoop(start, abort.signal, undefined, () => 1);
    await jest.advanceTimersByTimeAsync(1000); expect(start).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1999); expect(start).toHaveBeenCalledTimes(2);
    abort.abort(); await run; expect(start).toHaveBeenCalledTimes(2);
  } finally { jest.useRealTimers(); }
});

it('caps retry delays and keeps jitter within the upper half of each interval', async () => {
  const abort = new AbortController(); const delays: number[] = [];
  await runRecoveryLoop(async () => { throw new KafkaJSConnectionError('Connection timeout'); }, abort.signal, async ms => { delays.push(ms); if (delays.length === 8) abort.abort(); }, () => 0);
  expect(delays).toEqual([500, 1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  const maximum = new AbortController(); const upper: number[] = [];
  await runRecoveryLoop(async () => { throw new KafkaJSConnectionError('Connection timeout'); }, maximum.signal, async ms => { upper.push(ms); if (upper.length === 8) maximum.abort(); }, () => 1);
  expect(upper).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
});
