// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, ProjectRole, permits } from '../../diagram-access/src';

export type AccessOutcome = { outcome: 'ALLOWED'; role: ProjectRole } | { outcome: 'FORBIDDEN' | 'NOT_FOUND' | 'UNAVAILABLE' };

const MAX_BYTES = 1024;

/** Cancels without waiting: a stalled transport may never settle the cancellation, and the caller must not wait on it. */
export const discard = (body: ReadableStream | null | undefined) => { body?.cancel().catch(() => undefined); };

export async function readJson(response: Response, signal?: AbortSignal): Promise<Record<string, unknown>> {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  // The transport does not reliably abort a body that has started and then stalls, so the reader is cancelled directly.
  const stop = () => { reader.cancel().catch(() => undefined); };
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      length += part.value.length;
      if (length > MAX_BYTES) throw new Error('Response too large');
      chunks.push(part.value);
    }
  } catch (error) { stop(); throw error; } finally {
    signal?.removeEventListener('abort', stop);
    reader.releaseLock(); // No read is pending here; a cancellation already requested continues without the lock.
  }
  // A cancelled reader ends the loop like a complete body would; what arrived before the abort is not an answer.
  if (signal?.aborted) throw new Error('Response aborted');
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid response');
  return value as Record<string, unknown>;
}

/** Exactly { error: { code: 'PROJECT_NOT_FOUND', message: <text> } }; any other 404 (an unmatched route, a proxy) proves nothing. */
function isProjectNotFound(data: Record<string, unknown>): boolean {
  const error = data.error as Record<string, unknown> | null | undefined;
  return Object.keys(data).length === 1 && !!error && typeof error === 'object' && Object.keys(error).length === 2 &&
    error.code === 'PROJECT_NOT_FOUND' && typeof error.message === 'string' && error.message !== '';
}

/** What deadline-bounded work receives: the transport and body abort signals, and a monotonic in-time check. */
export type Deadline = { transport: AbortSignal; body: AbortSignal; assertInTime: () => void };

/**
 * One deadline from entry for one outbound request (13.07a; reused by the 13.07b existence client). A timer and two
 * AbortControllers owned here, not AbortSignal.timeout() (which left calls pending on a body that never ends, see the
 * 13.07a report): at the deadline the caller gets `fallback` and the body is cancelled before the transport aborts,
 * because the transport's own abort handling can error a stalled body without closing its socket, which would make a
 * later cancel a no-op. The work promise is observed, so a late settlement cannot change the returned value or raise an
 * unhandled rejection. Every exit clears the timer and aborts both. Never throws; any error is `fallback`, including a
 * synchronous throw from `work` (it is started inside a promise).
 */
export async function withDeadline<T>(timeoutMs: number, fallback: T, work: (deadline: Deadline) => Promise<T>): Promise<T> {
  const started = performance.now();
  const transport = new AbortController();
  const body = new AbortController();
  const abort = () => { body.abort(); transport.abort(); };
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<T>((done) => { timer = setTimeout(() => { abort(); done(fallback); }, timeoutMs); });
  // Synchronous work can delay the timer, so callers also check the clock before sending and after parsing.
  const assertInTime = () => { if (performance.now() - started >= timeoutMs) throw new Error('Deadline exceeded'); };
  try { return await Promise.race([Promise.resolve().then(() => work({ transport: transport.signal, body: body.signal, assertInTime })).catch(() => fallback), expired]); }
  finally { clearTimeout(timer); abort(); }
}

/** `url` checks the endpoint (throws when it is not allowed); `sign` makes this service's request-bound token. */
export type ResolveOptions = { url: () => URL; sign: (request: AccessRequest) => string; timeoutMs?: number };

/**
 * Asks the Project Service on every call: nothing is cached or retried. One deadline, counted from entry, covers
 * validation, signing, connect, headers, body and parsing; no answer is accepted after it.
 * Only an exact, request-bound answer allows or denies; everything else is UNAVAILABLE. Never throws.
 * The deadline is `withDeadline` (13.07a).
 */
export async function resolveServiceAccess(request: AccessRequest, options: ResolveOptions): Promise<AccessOutcome> {
  const UNAVAILABLE: AccessOutcome = { outcome: 'UNAVAILABLE' };
  return withDeadline(options.timeoutMs ?? 2000, UNAVAILABLE, async ({ transport, body, assertInTime }) => {
    const url = options.url();
    const token = options.sign(request);
    assertInTime();
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: transport,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(request),
    });
    if (![200, 403, 404].includes(response.status)) { discard(response.body); return UNAVAILABLE; }
    const data = await readJson(response, body);
    assertInTime();
    if (response.status === 404) return { outcome: isProjectNotFound(data) ? 'NOT_FOUND' : 'UNAVAILABLE' };
    const echoed = data.userId === request.userId && data.projectId === request.projectId && data.action === request.action;
    if (echoed && response.status === 403 && Object.keys(data).length === 4 && data.allowed === false) return { outcome: 'FORBIDDEN' };
    if (echoed && response.status === 200 && Object.keys(data).length === 5 && data.allowed === true && permits(data.role, request.action)) return { outcome: 'ALLOWED', role: data.role };
    return UNAVAILABLE;
  });
}
