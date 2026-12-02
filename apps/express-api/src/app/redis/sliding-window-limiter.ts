import { randomUUID } from 'node:crypto';
import { RedisCommandError, type RedisService } from './redis-client';

export type LimitDecision = { allowed: boolean; remaining: number; retryAfterSeconds: number; quarantined?: true };

// One atomic decision. Redis server time (TIME) keeps every Express instance on the same clock.
// Rejected calls neither add a member nor touch the TTL, so the key expires one window after the last accepted call.
//
// Restart-safety gate (12B.05). KEYS[2] is a persistent hash {run_id, until} per scope, never given a TTL. A Redis process that
// restarted (graceful, crash, failover, replaced volume) has a new run_id, and a wiped or missing gate reads the same way: the
// first decision that notices quarantines everything for one full window (until = now + window), because entries written just
// before a crash may be lost (AOF everysec) and cannot be told apart from a fresh start. Later calls only read the gate: denied
// calls never extend it, and it is written again only on detection (or to cap an abnormal `until` after a clock step back).
// Anything unreadable (no run_id, corrupt gate, wrong key type) is a script error, which callers treat as fail closed.
// This detects a Redis restart only; it does not detect loss of a single limiter key while Redis keeps running.
// Memory protection (12B.06): the `#!lua` shebang (no flags: neither allow-oom nor no-writes) makes Redis check `maxmemory` before the
// script runs and reject the whole call with an OOM error while over the limit. Without it Redis skips the check for every command after
// the script's first write-flagged one (ZREMRANGEBYSCORE), so the limiter silently ignored `maxmemory`. An OOM rejection is a Redis error
// (fail closed, 503) and happens before any command ran, so it admits nothing and changes neither quota nor gate. Because the check is
// made at script start, a decision that starts just under the limit may still write its few hundred bytes: `maxmemory` is not an absolute ceiling.
// Reply: {1, remaining, 0} allowed | {0, 0, retryMs} rate limited | {2, 0, retryMs} quarantined.
export const SLIDING_WINDOW_SCRIPT = `#!lua
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local run = string.match(redis.call('INFO', 'server'), 'run_id:(%x+)')
if not run then return redis.error_reply('RUN_ID_UNAVAILABLE') end
local gate = redis.call('HMGET', KEYS[2], 'run_id', 'until')
local hold
if gate[1] ~= run then
  hold = now + window
  redis.call('HSET', KEYS[2], 'run_id', run, 'until', string.format('%d', hold))
else
  hold = tonumber(gate[2])
  if not hold then return redis.error_reply('GATE_CORRUPT') end
  if hold > now + window then
    hold = now + window
    redis.call('HSET', KEYS[2], 'until', string.format('%d', hold))
  end
end
if hold > now then return {2, 0, hold - now} end
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[1])
if count >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {0, 0, tonumber(oldest[2]) + window - now}
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return {1, limit - count - 1, 0}
`;

export interface SlidingWindowOptions {
  scope: string;
  limit: number;
  windowMs: number;
  /** Test seam; defaults to a random UUID so every request is a distinct sorted-set member. */
  requestId?: () => string;
}

/**
 * Sliding-window-log limiter. Redis failures propagate as RedisCommandError and are never treated as "allowed".
 * A 'timeout' means the outcome is unknown (the member may have been recorded): callers must fail closed and not retry blindly.
 */
export function createSlidingWindowLimiter(redis: Pick<RedisService, 'eval'>, options: SlidingWindowOptions) {
  const { scope, limit, windowMs, requestId = randomUUID } = options;
  if (!/^[a-z0-9-]+$/.test(scope) || !Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1) {
    throw new Error('Invalid sliding window options');
  }
  return {
    key: (id: string) => `archloom:ratelimit:${scope}:${id}`,
    /** Persistent restart-safety gate of this scope (outside the `archloom:ratelimit:*` pattern; never expires). */
    gateKey: `archloom:ratelimit-gate:${scope}`,
    async check(id: string): Promise<LimitDecision> {
      // Rejecting odd ids keeps one caller from addressing another caller's key.
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error('Invalid rate limit id');
      const reply = await redis.eval(SLIDING_WINDOW_SCRIPT, [`archloom:ratelimit:${scope}:${id}`, `archloom:ratelimit-gate:${scope}`], [String(limit), String(windowMs), requestId()]);
      if (!Array.isArray(reply) || reply.length !== 3 || reply.some((v) => typeof v !== 'number') || ![0, 1, 2].includes(reply[0] as number)) throw new RedisCommandError('error');
      const [code, remaining, retryMs] = reply as number[];
      if (code === 1) return { allowed: true, remaining, retryAfterSeconds: 0 };
      const retryAfterSeconds = Math.max(1, Math.ceil(retryMs / 1000));
      return code === 2 ? { allowed: false, remaining: 0, retryAfterSeconds, quarantined: true } : { allowed: false, remaining, retryAfterSeconds };
    },
  };
}

export type SlidingWindowLimiter = ReturnType<typeof createSlidingWindowLimiter>;
