import { RedisCommandError } from './redis-client';
import { createSlidingWindowLimiter, SLIDING_WINDOW_SCRIPT } from './sliding-window-limiter';

const options = { scope: 'lookup', limit: 10, windowMs: 60000, requestId: () => 'req-1' };

describe('sliding window limiter (unit)', () => {
  it('sends the script, namespaced key, limit, window and a request id', async () => {
    const evalFn = jest.fn().mockResolvedValue([1, 9, 0]);
    const limiter = createSlidingWindowLimiter({ eval: evalFn }, options);
    await expect(limiter.check('user_abc')).resolves.toEqual({ allowed: true, remaining: 9, retryAfterSeconds: 0 });
    expect(evalFn).toHaveBeenCalledWith(SLIDING_WINDOW_SCRIPT, ['archloom:ratelimit:lookup:user_abc', 'archloom:ratelimit-gate:lookup'], ['10', '60000', 'req-1']);
    expect(SLIDING_WINDOW_SCRIPT).toContain("redis.call('TIME')");
    expect(limiter.gateKey).toBe('archloom:ratelimit-gate:lookup');
  });

  it('maps a quarantine reply (code 2) to a denied decision with a rounded-up Retry-After', async () => {
    const limiter = createSlidingWindowLimiter({ eval: jest.fn().mockResolvedValueOnce([2, 0, 59001]).mockResolvedValueOnce([2, 0, 3]) }, options);
    await expect(limiter.check('u')).resolves.toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 60, quarantined: true });
    await expect(limiter.check('u')).resolves.toMatchObject({ quarantined: true, retryAfterSeconds: 1 });
  });

  it('keeps the gate atomic, persistent and write-on-detection only', () => {
    const s = SLIDING_WINDOW_SCRIPT;
    expect(s).toContain("redis.call('INFO', 'server')");
    expect(s).toContain("'run_id:(%x+)'");
    expect(s).toContain("redis.call('HMGET', KEYS[2]");
    // The gate is only ever HSET (never PEXPIRE/EXPIRE/DEL): it must not expire, and only KEYS[1] gets the sliding-window TTL.
    expect(s.match(/PEXPIRE[^\n]*/g)).toEqual(["PEXPIRE', KEYS[1], window)"]);
    expect(s).not.toMatch(/(EXPIRE|DEL|UNLINK)[^\n]*KEYS\[2\]/);
    // Quarantine is decided before any window write, so a quarantined call adds no member.
    expect(s.indexOf('return {2, 0, hold - now}')).toBeLessThan(s.indexOf("redis.call('ZADD'"));
    expect(s).toContain("redis.error_reply('RUN_ID_UNAVAILABLE')");
    expect(s).toContain("redis.error_reply('GATE_CORRUPT')");
  });

  it('declares the #!lua shebang first, with no allow-oom / no-writes flags, so Redis enforces maxmemory before running it', () => {
    expect(SLIDING_WINDOW_SCRIPT.startsWith('#!lua\n')).toBe(true);
    expect(SLIDING_WINDOW_SCRIPT.split('\n')[0]).toBe('#!lua'); // no flags= on the shebang line
    expect(SLIDING_WINDOW_SCRIPT).not.toMatch(/allow-oom|no-writes|allow-stale|flags\s*=/);
  });

  it('rejects unknown reply codes (fail closed)', async () => {
    const limiter = createSlidingWindowLimiter({ eval: jest.fn().mockResolvedValue([7, 0, 0]) }, options);
    await expect(limiter.check('u')).rejects.toMatchObject({ reason: 'error' });
  });

  it('turns a rejection into a rounded-up Retry-After of at least 1 second', async () => {
    const limiter = createSlidingWindowLimiter({ eval: jest.fn().mockResolvedValueOnce([0, 0, 1200]).mockResolvedValueOnce([0, 0, -5]) }, options);
    await expect(limiter.check('u')).resolves.toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 2 });
    await expect(limiter.check('u')).resolves.toMatchObject({ allowed: false, retryAfterSeconds: 1 });
  });

  it('rejects malformed replies and invalid ids or options', async () => {
    const limiter = createSlidingWindowLimiter({ eval: jest.fn().mockResolvedValue('nope') }, options);
    await expect(limiter.check('u')).rejects.toMatchObject({ reason: 'error' });
    for (const id of ['', 'a b', 'a:b', 'x'.repeat(129)]) await expect(limiter.check(id)).rejects.toThrow('Invalid rate limit id');
    expect(() => createSlidingWindowLimiter({ eval: jest.fn() }, { ...options, limit: 0 })).toThrow('Invalid sliding window options');
    expect(() => createSlidingWindowLimiter({ eval: jest.fn() }, { ...options, scope: 'a:b' })).toThrow('Invalid sliding window options');
  });

  it('never fails open: Redis errors propagate', async () => {
    const limiter = createSlidingWindowLimiter({ eval: jest.fn().mockRejectedValue(new RedisCommandError('unavailable')) }, options);
    await expect(limiter.check('u')).rejects.toMatchObject({ reason: 'unavailable' });
  });
});
