import express from 'express';

export function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('deadline')), ms); });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/** Health is the only route. Failures are reduced to a fixed body: no database errors, URLs or credentials. */
export function createApp(probe: () => Promise<void>, deadlineMs = 2000) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    try {
      await withDeadline(probe(), deadlineMs);
      response.status(200).json({ status: 'ok' });
    } catch {
      response.status(503).json({ status: 'unavailable' });
    }
  });
  return app;
}
