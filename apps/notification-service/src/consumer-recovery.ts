import { KafkaJSConnectionError, KafkaJSNumberOfRetriesExceeded, KafkaJSRequestTimeoutError } from 'kafkajs';

export function isRecoverable(error: unknown): boolean {
  if (error instanceof KafkaJSNumberOfRetriesExceeded) return isRecoverable(error.cause);
  if (error instanceof KafkaJSRequestTimeoutError) return true;
  if (error instanceof KafkaJSConnectionError) {
    const code = (error as KafkaJSConnectionError & {code?: string}).code;
    return code ? ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code) :
      ['Connection timeout', 'Connection closed by the server', 'Closed connection', 'Not connected'].includes(error.message);
  }
  if (!(error instanceof Error)) return false;
  const e = error as Error & { code?: unknown; errorCode?: unknown; meta?: {driverAdapterError?: {cause?: {kind?: unknown}}} };
  return (e.name === 'PrismaClientInitializationError' && (e.errorCode === 'P1001' || e.errorCode === 'P1002')) ||
    (e.name === 'PrismaClientKnownRequestError' && (e.code === 'P1001' || e.code === 'P1002' || (e.code === 'P2010' && e.meta?.driverAdapterError?.cause?.kind === 'DatabaseNotReachable')));
}

async function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>(resolve => {
    const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

export async function runRecoveryLoop(session: () => Promise<void>, signal: AbortSignal, wait = waitForRetry, random = Math.random): Promise<void> {
  let failures = 0;
  while (!signal.aborted) {
    try { await session(); return; }
    catch (error) {
      if (!isRecoverable(error)) throw error;
      if (signal.aborted) return;
      const cap = Math.min(30000, 1000 * 2 ** Math.min(failures++, 5));
      console.warn('CONSUMER_RECOVERY_RETRY');
      await wait(Math.floor(cap / 2 + random() * cap / 2), signal);
    }
  }
}
