import express, { ErrorRequestHandler } from 'express';
import { KeyObject } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, permits, validateAccessRequest, verificationKey, verifyDiagramToken } from '../../../../../libs/diagram-access/src';
import { parseServicePublicKeys } from './notification-access-runtime';
import { getAccessibleProject, ProjectError } from './projects.service';

type Key = string | Buffer | KeyObject;
type Options = { keys: Record<string, Key>; resolveRole: (userId: string, projectId: string) => Promise<string> };

/** Mounted at /internal/v1/diagram-access. Authenticates the Diagram Service before reading the body or any permission. */
export function diagramAccessRouter({ keys, resolveRole }: Options) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const loopback = (address: string | undefined) => address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    const encrypted = 'encrypted' in req.socket && req.socket.encrypted === true;
    if (!encrypted && !(loopback(req.socket.localAddress) && loopback(req.socket.remoteAddress))) { res.sendStatus(403); return; }
    const auth = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(req.get('Authorization') || '');
    const bound = auth && verifyDiagramToken(auth[1], keys);
    if (!bound) { res.sendStatus(401); return; }
    res.locals.bound = bound;
    next();
  });
  router.use(express.json({ limit: '1kb' }));
  router.post('/resolve', async (req, res) => {
    let request: AccessRequest;
    try { request = validateAccessRequest(req.body); } catch { res.sendStatus(400); return; }
    const bound: AccessRequest = res.locals.bound;
    if (bound.userId !== request.userId || bound.projectId !== request.projectId || bound.action !== request.action) { res.sendStatus(401); return; }
    let role: string;
    try { role = await resolveRole(request.userId, request.projectId); }
    catch (error) {
      if (error instanceof ProjectError && error.status === 404) res.status(404).json({ error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } });
      else res.sendStatus(503);
      return;
    }
    if (!permits(role, request.action)) { res.status(403).json({ ...request, allowed: false }); return; }
    res.json({ ...request, role, allowed: true });
  });
  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    res.sendStatus(error?.type === 'entity.too.large' ? 413 : 400);
  };
  router.use(errors);
  return router;
}

/** Diagram keys come from their own variable and may never repeat a Notification Service key. Empty means every call is rejected. */
export function diagramPublicKeys(env: NodeJS.ProcessEnv): Record<string, string> {
  const keys = parseServicePublicKeys(env.DIAGRAM_SERVICE_PUBLIC_KEYS);
  const fingerprint = (key: string) => verificationKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  const notification = new Set(Object.values(parseServicePublicKeys(env.NOTIFICATION_SERVICE_PUBLIC_KEYS)).map(fingerprint));
  if (Object.values(keys).some((key) => notification.has(fingerprint(key)))) throw new Error('Diagram and Notification service keys must differ');
  return keys;
}

export function internalDiagramRouter() {
  return diagramAccessRouter({
    keys: diagramPublicKeys(process.env),
    resolveRole: async (userId, projectId) => (await getAccessibleProject(userId, projectId)).accessRole,
  });
}
