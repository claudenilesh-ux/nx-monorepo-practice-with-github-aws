import express, { ErrorRequestHandler } from 'express';
import { KeyObject } from 'node:crypto';
import { validateProjectAccessGranted } from '@nx-learning/notification-events';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { verifyServiceToken } from '../../../../../libs/notification-events/src/service-token';

export type AccessIdentity = { eventId: string; projectId: string; grantId: string; recipientUserId: string };
type Key = string | Buffer | KeyObject;
export function validateIdentity(value: unknown): AccessIdentity {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 4) throw new Error('Invalid request');
  const v = value as AccessIdentity;
  validateProjectAccessGranted({ ...v, eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1, role: 'VIEWER', occurredAt: new Date().toISOString() }, v.projectId);
  return v;
}
export function notificationAccessRouter(options: { keys: Record<string, Key>; resolve: (identity: AccessIdentity) => Promise<unknown> }) {
  const router = express.Router();
  const attempts: number[] = [];
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use((req, res, next) => {
    const loopback = (address: string | undefined) => address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    const encrypted = 'encrypted' in req.socket && req.socket.encrypted === true;
    if (!encrypted && !(loopback(req.socket.localAddress) && loopback(req.socket.remoteAddress))) { res.sendStatus(403); return; }
    const auth = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(req.get('Authorization') || '');
    if (!auth || !verifyServiceToken(auth[1], options.keys)) { res.sendStatus(401); return; }
    const now = Date.now();
    while (attempts.length && attempts[0] <= now - 60_000) attempts.shift();
    if (attempts.length >= 60) { res.status(429).set('Retry-After', '60').end(); return; }
    attempts.push(now); next();
  });
  router.use(express.json({ limit: '4kb' }));
  router.post('/resolve', async (req, res) => {
    let identity: AccessIdentity;
    try { identity = validateIdentity(req.body); } catch { res.sendStatus(400); return; }
    try { res.json(await options.resolve(identity)); } catch { res.sendStatus(503); }
  });
  const errors: ErrorRequestHandler = (_error, _req, res, next) => { if (res.headersSent) return next(_error); res.sendStatus(400); };
  router.use(errors);
  return router;
}
