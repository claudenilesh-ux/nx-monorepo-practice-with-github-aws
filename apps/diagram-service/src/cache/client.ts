import { ClientClosedError, ClientOfflineError, createClient, ErrorReply, TimeoutError } from 'redis';
import { withDeadline } from '../service';
import type { CacheConfig } from './config';

/** Feature 13A.02 R4-R6. */
export const LIMITS = Object.freeze({
  pendingCommands: 16,
  connectTimeoutMs: 1000,
  socketTimeoutMs: 2000,
  /** Must stay below socketTimeoutMs: without traffic the inactivity timeout would drop a healthy connection. */
  pingIntervalMs: 1000,
  closeBudgetMs: 1500,
});

export type CacheState = 'disabled' | 'connecting' | 'ready' | 'reconnecting' | 'failed' | 'closing' | 'closed';
export type CommandFailure = 'unavailable' | 'timeout' | 'auth' | 'busy' | 'error';
/** `uncertain`: the command may have reached Redis and run. Nothing here ever sends it again. */
export type CommandResult<T> = { ok: true; value: T } | { ok: false; reason: CommandFailure; uncertain: boolean };

const AUTH_REJECTED = /^(WRONGPASS|NOAUTH|ERR AUTH|ERR invalid password)/;
const isAuthRejection = (error: unknown) => error instanceof ErrorReply && AUTH_REJECTED.test(error.message);

export function reconnectDelayMs(retries: number): number {
  const cap = Math.min(2000, 100 * 2 ** retries);
  return Math.round(100 + Math.random() * (cap - 100));
}

function classify(error: unknown): { reason: CommandFailure; uncertain: boolean } {
  if (error instanceof ErrorReply) return { reason: isAuthRejection(error) ? 'auth' : 'error', uncertain: false };
  // The driver's own timeout removes a command that was still waiting to be written.
  if (error instanceof TimeoutError) return { reason: 'timeout', uncertain: false };
  if (error instanceof Error && error.message === 'deadline') return { reason: 'timeout', uncertain: true };
  if (error instanceof Error && error.message === 'The queue is full') return { reason: 'busy', uncertain: false };
  if (error instanceof ClientOfflineError || error instanceof ClientClosedError) return { reason: 'unavailable', uncertain: false };
  return { reason: 'unavailable', uncertain: true };
}

/**
 * One managed connection. Driver behaviour this relies on (node-redis 6.4.0, see the 13A.02 report):
 * - The driver `timeout` covers only the wait to be written. `rejectInFlight` stays off on purpose: a written command's
 *   promise then settles only when the driver really lets go of it (reply or socket loss), so `pending` is exactly what is
 *   retained. The caller's deadline is applied here and never frees a slot.
 * - The socket inactivity timeout is refreshed by writes. A stalled server is detected because admission stops writes
 *   once 16 commands are unanswered; the socket then goes quiet, is destroyed and every pending command is flushed.
 * - With the offline queue disabled nothing is replayed on the next connection.
 * Diagnostics are fixed strings: no keys, payloads, endpoints, credentials or driver messages.
 */
export function createCacheTransport(config: CacheConfig, log: (message: string) => void = console.log) {
  let state: CacheState = 'connecting';
  let terminal: 'auth' | 'mismatch' | undefined;
  let verified = false;
  let started = false;
  let closing: Promise<void> | undefined;
  let stopping = false;
  let generation = 0;
  let pending = 0;
  let pendingBytes = 0;
  let reconnects = 0;
  const logged = new Map<string, number>();
  const say = (message: string) => {
    const now = Date.now();
    if (now - (logged.get(message) ?? -Infinity) < 30_000) return;
    logged.set(message, now);
    log(message);
  };
  const enter = (next: CacheState) => {
    if (state === next) return;
    state = next;
    say(`diagram-cache state: ${next}`);
  };
  const fail = (reason: 'auth' | 'mismatch') => {
    if (terminal || stopping) return;
    terminal = reason;
    verified = false;
    say(`diagram-cache disabled until restart: ${reason}`);
    enter('failed');
  };

  const client = createClient({
    password: config.password,
    RESP: 2,
    maintNotifications: 'disabled',
    disableClientInfo: true,
    disableOfflineQueue: true,
    commandsQueueMaxLength: LIMITS.pendingCommands,
    pingInterval: LIMITS.pingIntervalMs,
    socket: {
      host: config.host,
      port: config.port,
      connectTimeout: LIMITS.connectTimeoutMs,
      socketTimeout: LIMITS.socketTimeoutMs,
      reconnectStrategy: (retries, cause) => {
        if (isAuthRejection(cause)) fail('auth');
        return stopping || terminal ? false : reconnectDelayMs(retries);
      },
    },
  });
  const bounded = client.withCommandOptions({ timeout: config.commandTimeoutMs });

  /** Port and password prove no identity; these settings keep a wrong or reconfigured instance out of use. */
  async function verify(connection: number) {
    try {
      const settings = await client.configGet(['maxmemory-policy', 'appendonly', 'save', 'maxmemory']);
      if (connection !== generation || terminal || stopping) return;
      if (settings['maxmemory-policy'] === 'allkeys-lfu' && settings['appendonly'] === 'no' && settings['save'] === '' && Number(settings['maxmemory']) > 0) {
        verified = true;
        enter('ready');
        return;
      }
      fail('mismatch');
    } catch (error) {
      // A lost socket is handled by the driver's reconnect, which verifies again. A server refusal is final.
      if (connection !== generation || !(error instanceof ErrorReply)) return;
      fail(isAuthRejection(error) ? 'auth' : 'mismatch');
    }
    client.destroy();
  }

  // Registered before connect(): an unhandled 'error' event would crash the process.
  client.on('error', (error) => {
    if (terminal || stopping) return;
    say(`diagram-cache connection problem: ${classify(error).reason}`);
    if (client.isReady) return;
    verified = false;
    generation++;
    enter('reconnecting');
  });
  client.on('ready', () => {
    verified = false;
    void verify(++generation);
  });
  client.on('reconnecting', () => { reconnects++; });

  async function run<T>(bytes: number, command: () => Promise<T>): Promise<CommandResult<T>> {
    const refused: CommandFailure | undefined = terminal === 'auth' ? 'auth'
      : stopping || !verified || !client.isReady ? 'unavailable'
      : pending >= LIMITS.pendingCommands ? 'busy'
      : undefined;
    if (refused) return { ok: false, reason: refused, uncertain: false };
    pending++;
    pendingBytes += bytes;
    const release = () => { pending--; pendingBytes -= bytes; };
    const work = (async () => command())();
    work.then(release, release);
    try {
      return { ok: true, value: await withDeadline(work, config.commandTimeoutMs) };
    } catch (error) {
      const failure = classify(error);
      if (failure.reason === 'auth') { fail('auth'); client.destroy(); }
      return { ok: false, ...failure };
    }
  }

  function stop() {
    if (stopping) return;
    stopping = true;
    verified = false;
    enter('closing');
  }

  return {
    /** Non-blocking and idempotent: one client, one connection attempt loop. */
    start(): void {
      if (started || stopping) return;
      started = true;
      // Settles only on success or when the reconnect strategy gives up, which was already reported.
      client.connect().catch(() => undefined);
    },
    status: () => ({ state, pending, pendingBytes, reconnects, failure: terminal }),
    // Casts: RESP2 with no type mapping returns plain strings and numbers.
    get: (key: string) => run(0, () => bounded.get(key) as Promise<string | null>),
    set: (key: string, value: string, ttlMs: number) => run(Buffer.byteLength(value), async () => { await bounded.set(key, value, { expiration: { type: 'PX', value: ttlMs } }); }),
    del: (key: string) => run(0, () => bounded.del(key) as Promise<number>),
    /** Stops admitting commands at once; the connection stays until close(). */
    stop,
    /** Graceful within the budget, then destroy(), which rejects everything still pending. Safe to repeat. */
    close(): Promise<void> {
      stop();
      return closing ??= (async () => {
        if (client.isOpen) await withDeadline(client.close(), LIMITS.closeBudgetMs).catch(() => say('diagram-cache close forced'));
        client.destroy();
        // Let the rejections from destroy() release their slots before reporting closed.
        await new Promise((resolve) => setImmediate(resolve));
        enter('closed');
      })();
    },
  };
}

export type CacheTransport = ReturnType<typeof createCacheTransport>;
