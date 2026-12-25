// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { MISSING_PARTS } from '../../../../../libs/canvas-core/src/lib/character';
import { RedisCommandError, type RedisService } from '../redis/redis-client';

/** AI characters a person may ask for in a calendar month (UTC): made from words or a picture, and changes asked in words. */
export const CHARACTER_MONTH = { new: 30, change: 300 } as const;
type Kind = keyof typeof CHARACTER_MONTH;
type Bucket = 'heavy' | 'light';
export type CharacterMeter = {
  reserve: (userId: string, kind: Kind) => Promise<{ allowed: boolean; left: number; month: string; resets: string }>;
  refund: (userId: string, kind: Kind, month: string) => Promise<void>;
  missing: (types: string[]) => Promise<void>;
  /** one AI request of the day (UTC); `resets`: seconds until the next day */
  day: (userId: string, bucket: Bucket, limit: number) => Promise<{ allowed: boolean; resets: number }>;
};

// One atomic step, so two requests at once cannot both take the last one. `#!lua`: a full Redis refuses it before it runs.
const RESERVE = `#!lua
local n = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
if n >= limit then return -1 end
n = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return limit - n`;
const REFUND = `#!lua
if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then redis.call('DECR', KEYS[1]) end
return 1`;
const COUNT = `#!lua
for _, type in ipairs(ARGV) do redis.call('HINCRBY', KEYS[1], type, 1) end
return 1`;
const KEEP_SECONDS = 40 * 24 * 3600;

/**
 * ponytail: the counts live in Redis only. A lost Redis volume starts the month again, which is fine for a free allowance;
 * paid plans (stage 5) need them in the database.
 */
export function characterMeter(redis: () => Pick<RedisService, 'eval'> | undefined, now = () => new Date()): CharacterMeter {
  const run = async (script: string, key: string, args: string[]) => {
    const client = redis();
    if (!client) throw new RedisCommandError('unavailable');
    const reply = await client.eval(script, [`archloom:characters:${key}`], args);
    if (typeof reply !== 'number') throw new RedisCommandError('error');
    return reply;
  };
  return {
    async reserve(userId, kind) {
      const at = now(), month = at.toISOString().slice(0, 7);
      const left = await run(RESERVE, `${kind}:${month}:${userId}`, [String(CHARACTER_MONTH[kind]), String(KEEP_SECONDS)]);
      return { allowed: left >= 0, left: Math.max(0, left), month, resets: new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1)).toISOString().slice(0, 10) };
    },
    async refund(userId, kind, month) { await run(REFUND, `${kind}:${month}:${userId}`, []); },
    async missing(types) { if (types.length) await run(COUNT, 'missing', types); },
    async day(userId, bucket, limit) {
      const at = now(), left = await run(RESERVE, `day:${bucket}:${at.toISOString().slice(0, 10)}:${userId}`, [String(limit), String(2 * 24 * 3600)]);
      return { allowed: left >= 0, resets: Math.ceil((Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + 1) - at.getTime()) / 1000) };
    },
  };
}

/** One step the tutor-service asks for; undefined when it is not one of the four. */
export async function characterStep(meter: CharacterMeter, userId: string, body: Record<string, unknown>): Promise<object | undefined> {
  const { step, kind, month, types, bucket, limit } = body, isKind = kind === 'new' || kind === 'change';
  if (step === 'reserve' && isKind) return meter.reserve(userId, kind);
  if (step === 'refund' && isKind && typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) { await meter.refund(userId, kind, month); return { ok: true }; }
  if (step === 'missing' && Array.isArray(types) && types.length <= MISSING_PARTS.length && types.every((t) => (MISSING_PARTS as readonly unknown[]).includes(t))) { await meter.missing([...new Set(types as string[])]); return { ok: true }; }
  if (step === 'day' && (bucket === 'heavy' || bucket === 'light') && Number.isInteger(limit) && Number(limit) >= 1 && Number(limit) <= 99990) return meter.day(userId, bucket, Number(limit));
  return undefined;
}
