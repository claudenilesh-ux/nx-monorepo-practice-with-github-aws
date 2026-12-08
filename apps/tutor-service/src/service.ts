import express, { ErrorRequestHandler, Router } from 'express';

/** Health, the tutor routes, and fixed JSON for anything else: no stack traces, URLs or keys in a reply. */
export function createApp(routes?: Router) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => { res.set('Cache-Control', 'no-store').json({ status: 'ok' }); });
  if (routes) app.use(routes);
  app.use((_req, res) => { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } }); });
  const errors: ErrorRequestHandler = (_error, _req, res, next) => {
    if (res.headersSent) { next(_error); return; }
    console.error('tutor-service request failed');
    res.status(500).json({ error: { code: 'INTERNAL', message: 'The tutor service had a problem' } });
  };
  app.use(errors);
  return app;
}
