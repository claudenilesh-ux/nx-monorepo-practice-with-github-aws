import { RequestHandler, Response as ExpressResponse } from 'express';
import { once } from 'node:events';
import { Operation, operation, outcomeOf, pseudonym, usage } from './ai/usage';

export type Handler = (request: Request) => Promise<Response>;

type Options = {
  /** body limit in bytes: a larger declared or actual body is refused with 413 before the handler runs */
  limit: number;
  tooLarge: (response: ExpressResponse) => void;
  /** C1 Q5: one absolute deadline (ms) for the whole operation, retries and the streamed reply included */
  deadline: number;
  /** the deadline passed before the handler answered: refuse (504 PROVIDER_TIMEOUT) */
  timedOut: (response: ExpressResponse) => void;
  route: string;
};

/** What a streamed (JSON Lines) reply ends with when the deadline passes mid-stream: the canvas lands nothing. */
export const TIMEOUT_LINE = { error: 'The AI took too long to answer, so nothing was changed. Try again.', code: 'PROVIDER_TIMEOUT' };
const TIMEOUT = Symbol('timeout');

/**
 * Runs a Fetch-style handler for an Express request. Only the body and its content type reach the handler (never the
 * Authorization header, cookies or x-llm-* headers). A client that goes away, or the deadline, aborts the handler's AI
 * call; after the deadline nothing more of the handler's reply is sent (a late result is dropped and its body cancelled).
 * One usage line per operation (route, outcome, status, attempts, latency, hashed project and actor).
 */
export function bridge(handler: Handler, { limit, tooLarge, deadline, timedOut, route }: Options): RequestHandler {
  return async (req, res) => {
    const declared = Number(req.get('content-length'));
    if (declared > limit) { res.set('Connection', 'close'); tooLarge(res); return; }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > limit) { res.set('Connection', 'close'); tooLarge(res); return; }
      chunks.push(chunk as Buffer);
    }
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableEnded) abort.abort(); });
    const op: Operation = { route, project: pseudonym(req.params.projectId), actor: pseudonym(res.locals.userId), attempts: 0, expired: false };
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<typeof TIMEOUT>((done) => { timer = setTimeout(() => { op.expired = true; abort.abort(); done(TIMEOUT); }, deadline); });
    const finish = (outcome: string, status: number) => {
      clearTimeout(timer);
      usage({ kind: 'operation', route, outcome, status, attempts: op.attempts, latencyMs: Date.now() - started, project: op.project, actor: op.actor, ...(op.planner && { planner: op.planner, result: op.result }) });
    };
    const type = req.get('content-type');
    const pending = operation.run(op, () => handler(new Request(`http://tutor-service${req.originalUrl}`, {
      method: 'POST', body: Buffer.concat(chunks), signal: abort.signal, headers: type ? { 'content-type': type } : {},
    })));
    const response = await Promise.race([pending, expired]).catch((error) => { finish('error', 500); throw error; });
    if (response === TIMEOUT) {
      void pending.then((late) => late.body?.cancel(), () => undefined); // the late result is never sent
      finish('timeout', 504); timedOut(res); return;
    }
    res.status(response.status);
    const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'no-store');
    if (!response.body) { finish(outcomeOf(response.status), response.status); res.end(); return; }
    const reader = response.body.getReader();
    // The deadline or a client that leaves aborts the operation; that cancels the reader once, which ends a pending
    // read. Nothing is raced per chunk, so no listener or reaction piles up while a long reply streams (review 1 N5).
    const stop = () => void reader.cancel().catch(() => undefined);
    abort.signal.addEventListener('abort', stop, { once: true });
    if (abort.signal.aborted) stop(); // the client left before the reply's head was handled
    let failed = false;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done || abort.signal.aborted) break;
        if (!res.write(next.value)) await once(res, 'drain', { signal: abort.signal });
      }
    } catch { failed = true; } finally { abort.signal.removeEventListener('abort', stop); }
    if (op.expired) {
      stop(); finish('timeout', response.status);
      // a JSON Lines reply ends on an error line the canvas reads (nothing lands); any other body is cut off
      if (contentType.includes('ndjson')) res.end(`\n${JSON.stringify(TIMEOUT_LINE)}\n`); else res.destroy();
    } else if (failed || abort.signal.aborted) { finish(abort.signal.aborted ? 'aborted' : 'error', response.status); res.destroy(); } // the client left mid-stream
    else { finish(outcomeOf(response.status), response.status); res.end(); }
  };
}
