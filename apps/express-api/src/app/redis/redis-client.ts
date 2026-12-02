import { createClient, ClientClosedError, ClientOfflineError, ConnectionTimeoutError, ErrorReply, SocketClosedUnexpectedlyError, TimeoutError, TimeoutReadError } from 'redis';
import type { RedisConfig } from './redis-config';

export type RedisFailure = 'unavailable' | 'timeout' | 'auth' | 'busy' | 'error';
export type RedisState = 'connecting' | 'ready' | 'reconnecting' | 'failed' | 'closed';

/** The only error callers see. Carries a reason code, never the driver message, which could echo endpoints or credentials. */
export class RedisCommandError extends Error {
  constructor(readonly reason: RedisFailure) { super(`Redis ${reason}`); this.name = 'RedisCommandError'; }
}

const MAX_QUEUED_COMMANDS = 64;
const CONNECT_TIMEOUT_MS = 1000;
const CLOSE_BUDGET_MS = 1500;

export function classifyRedisError(error: unknown): RedisFailure {
  if (error instanceof TimeoutError || error instanceof TimeoutReadError) return 'timeout';
  if (error instanceof ErrorReply) return /^(WRONGPASS|NOAUTH|ERR AUTH|ERR invalid password)/.test(error.message) ? 'auth' : 'error';
  if (error instanceof ClientClosedError || error instanceof ClientOfflineError || error instanceof ConnectionTimeoutError || error instanceof SocketClosedUnexpectedlyError) return 'unavailable';
  if (error instanceof Error && /queue is full/i.test(error.message)) return 'busy';
  if ((error as NodeJS.ErrnoException | undefined)?.code?.startsWith?.('E')) return 'unavailable';
  return 'error';
}

// Capped exponential backoff, 100 ms to 2 s, with jitter so instances do not reconnect in lockstep.
export function reconnectDelayMs(retries: number): number {
  const cap = Math.min(2000, 100 * 2 ** retries);
  return Math.round(100 + Math.random() * (cap - 100));
}

/**
 * One managed node-redis client per process. Commands never wait offline: while Redis is not ready they fail at once.
 * A command that times out after being sent may still have run on Redis, so nothing here retries a command;
 * callers (the limiter) must treat a timeout as "outcome unknown".
 */
export function createRedisService(config: RedisConfig, log: (message: string) => void = console.log) {
  let state: RedisState = 'connecting';
  let lastFailure: RedisFailure | undefined;
  let closing = false;
  let started = false;
  let lastLogged = '';
  let lastLoggedAt = 0;
  const note = (failure: RedisFailure) => {
    lastFailure = failure;
    const now = Date.now();
    if (failure !== lastLogged || now - lastLoggedAt > 30000) { lastLogged = failure; lastLoggedAt = now; log(`Redis connection problem: ${failure}`); }
  };
  const client = createClient({
    password: config.password,
    socket: {
      host: config.host,
      port: config.port,
      connectTimeout: CONNECT_TIMEOUT_MS,
      reconnectStrategy: (retries, cause) => {
        if (closing) return false;
        // Retrying a rejected password cannot succeed; stop and report instead of looping.
        if (classifyRedisError(cause) === 'auth') return new Error('Redis authentication failed');
        return reconnectDelayMs(retries);
      },
    },
    disableOfflineQueue: true,
    commandsQueueMaxLength: MAX_QUEUED_COMMANDS,
  });
  // Must exist before connect(): an unhandled 'error' event would crash the process.
  client.on('error', (error) => note(classifyRedisError(error)));
  client.on('ready', () => { state = 'ready'; lastFailure = undefined; lastLogged = ''; log('Redis ready'); });
  client.on('reconnecting', () => { if (!closing) state = 'reconnecting'; });
  // timeout + rejectInFlight make node-redis reject a command that was queued or already sent; a late reply is discarded.
  const bounded = client.withCommandOptions({ timeout: config.commandTimeoutMs, rejectInFlight: true });

  async function run<T>(command: () => Promise<T>): Promise<T> {
    if (!client.isReady) throw new RedisCommandError('unavailable');
    try { return await command(); } catch (error) { throw new RedisCommandError(classifyRedisError(error)); }
  }

  return {
    /** Non-blocking: begins connecting and keeps retrying in the background. Safe to call twice. */
    start(): void {
      if (started) return;
      started = true;
      // connect() settles only on success or a terminal failure (the reconnect strategy gave up); the error was already reported.
      client.connect().catch(() => { if (!closing) state = 'failed'; });
    },
    status: () => ({ state, ready: client.isReady, lastFailure }),
    ping: () => run(() => bounded.ping()),
    get: (key: string) => run(() => bounded.get(key)),
    /** Always expires: the interface offers no way to create a key without a TTL. */
    set: (key: string, value: string, ttlMs: number) => run(async () => { await bounded.set(key, value, { PX: ttlMs }); }),
    del: (key: string) => run(() => bounded.del(key)),
    eval: (script: string, keys: string[], args: string[]) => run(() => bounded.eval(script, { keys, arguments: args })),
    /** Stops reconnect work and closes the socket within the budget; destroy() is the hard stop. */
    async close(): Promise<void> {
      closing = true;
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([client.close(), new Promise<void>((resolve) => { timer = setTimeout(resolve, CLOSE_BUDGET_MS); })]);
      } catch { /* fall through to destroy */ } finally {
        clearTimeout(timer);
        client.destroy();
        state = 'closed';
      }
    },
  };
}

export type RedisService = ReturnType<typeof createRedisService>;
