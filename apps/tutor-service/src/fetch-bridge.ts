import { RequestHandler, Response as ExpressResponse } from 'express';
import { once } from 'node:events';

export type Handler = (request: Request) => Promise<Response>;

/**
 * Runs a Fetch-style handler for an Express request. Only the body and its content type reach the handler (never the
 * Authorization header, cookies or x-llm-* headers). The body is read up to `limit` bytes: a larger declared or actual
 * body is refused with 413 before the handler runs. A client that goes away aborts the handler's AI call.
 */
export function bridge(handler: Handler, limit: number, tooLarge: (response: ExpressResponse) => void): RequestHandler {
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
    const type = req.get('content-type');
    const response = await handler(new Request(`http://tutor-service${req.originalUrl}`, {
      method: 'POST', body: Buffer.concat(chunks), signal: abort.signal, headers: type ? { 'content-type': type } : {},
    }));
    res.status(response.status);
    res.set('Content-Type', response.headers.get('content-type') ?? 'application/octet-stream');
    res.set('Cache-Control', 'no-store');
    if (!response.body) { res.end(); return; }
    try {
      for await (const chunk of response.body) if (!res.write(chunk)) await once(res, 'drain');
      res.end();
    } catch { res.destroy(); } // the client left mid-stream
  };
}
