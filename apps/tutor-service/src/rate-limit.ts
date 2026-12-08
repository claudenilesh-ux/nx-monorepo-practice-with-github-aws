import { RequestHandler, Response } from 'express';

/**
 * Per-user sliding window, in memory (T3): this service runs as one local process.
 * ponytail: per-process memory; move to Feature 12B's Redis limiter when more than one instance runs.
 */
export function rateLimit(perMinute: number, bucket: string, refuse: (response: Response, retryAfter: number) => void, now = () => Date.now()): RequestHandler {
  const seen = new Map<string, number[]>();
  return (req, res, next) => {
    const key = `${res.locals.userId}:${bucket}`, t = now();
    const recent = (seen.get(key) ?? []).filter((at) => t - at < 60_000);
    if (recent.length >= perMinute) { seen.set(key, recent); refuse(res, Math.max(1, Math.ceil((recent[0] + 60_000 - t) / 1000))); return; }
    recent.push(t);
    seen.set(key, recent);
    next();
  };
}
