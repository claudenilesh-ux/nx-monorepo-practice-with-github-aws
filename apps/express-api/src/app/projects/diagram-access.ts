import express, { ErrorRequestHandler } from 'express';
import { KeyObject } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, ExistenceRequest, isIsolatedKeyId, isLocalDevelopmentKeyId, permits, validateAccessRequest, validateExistenceRequest, verificationKey, verifyDiagramToken, verifyExistenceToken } from '../../../../../libs/diagram-access/src';
import { validateDatabaseTarget, validateLocalProjectUrl } from '../config/load-local';
import { localCaptureInstalled } from '../config/lifecycle-profile';
import { getPrisma } from '../database/prisma';
import type { PrismaClient } from '../../generated/prisma/client';
import { parseServicePublicKeys } from './notification-access-runtime';
import { type CharacterMeter, characterStep } from './character-meter';
import { getAccessibleProject, ProjectError } from './projects.service';

type Key = string | Buffer | KeyObject;
type Options = { keys: Record<string, Key>; resolveRole: (userId: string, projectId: string) => Promise<string>; projectExists?: (projectId: string) => Promise<boolean>; verify?: (token: string, keys: Record<string, Key>) => AccessRequest | null; /** tutor only: the monthly count of AI characters */ character?: CharacterMeter };

/**
 * Mounted at /internal/v1/diagram-access. Authenticates the Diagram Service before reading the body or any permission.
 * V2.03: also mounted at /internal/v1/tutor-access with the tutor-service's verifier and no /exists route.
 */
export function diagramAccessRouter({ keys, resolveRole, projectExists, verify = verifyDiagramToken, character }: Options) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const loopback = (address: string | undefined) => address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    const encrypted = 'encrypted' in req.socket && req.socket.encrypted === true;
    if (!encrypted && !(loopback(req.socket.localAddress) && loopback(req.socket.remoteAddress))) { res.sendStatus(403); return; }
    const auth = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(req.get('Authorization') || '');
    // Each path accepts only tokens of its own scope.
    const bound = auth && (req.path === '/exists' && projectExists ? verifyExistenceToken : verify)(auth[1], keys);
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
  /** 13.06 A5: whether the project exists at all, for the Diagram Service's reconciliation dry-run. No user, no role. */
  if (projectExists) router.post('/exists', async (req, res) => {
    let request: ExistenceRequest;
    try { request = validateExistenceRequest(req.body); } catch { res.sendStatus(400); return; }
    if ((res.locals.bound as ExistenceRequest).projectId !== request.projectId) { res.sendStatus(401); return; }
    try { res.json({ projectId: request.projectId, exists: await projectExists(request.projectId) }); }
    catch { res.sendStatus(503); }
  });
  // The token was made for this user and project after their WRITE check; the body must name the same ones.
  if (character) router.post('/character', async (req, res) => {
    const { userId, projectId, action, ...step } = req.body ?? {}, bound: AccessRequest = res.locals.bound;
    if (bound.userId !== userId || bound.projectId !== projectId || bound.action !== action) { res.sendStatus(401); return; }
    try { const reply = await characterStep(character, bound.userId, step); if (reply) res.json(reply); else res.sendStatus(400); }
    catch { res.sendStatus(503); } // Redis off, down or slow: nothing is admitted without being counted
  });
  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    res.sendStatus(error?.type === 'entity.too.large' ? 413 : 400);
  };
  router.use(errors);
  return router;
}

const testMode = (env: NodeJS.ProcessEnv) => env.RUN_DATABASE_TESTS === '1';
const testProfile = (env: NodeJS.ProcessEnv) => env.ARCHLOOM_DATABASE_PROFILE === 'test';

/**
 * Reserved isolated-test keys work only in the complete isolated test profile; reserved local-development keys (13.07)
 * only in the local profile on the exact development database and role, never mixed with other keys; every other key only
 * outside both. Half a test profile accepts no key at all. The port plays no role. Any violation stops startup.
 */
function assertKeysMatchProfile(keyIds: string[], env: NodeJS.ProcessEnv): 'isolated' | 'local' | 'ordinary' {
  if (!keyIds.length) return 'ordinary';
  const mismatch = () => { throw new Error('Diagram service keys do not match the database profile'); };
  const isolated = testMode(env) && testProfile(env);
  if (testMode(env) !== testProfile(env) || keyIds.some((id) => isIsolatedKeyId(id) !== isolated)) mismatch();
  if (isolated) {
    if (env.ARCHLOOM_NOTIFICATION_MODE === 'local-development') mismatch();
    validateDatabaseTarget('test', env.DATABASE_URL, env.DIRECT_URL);
    return 'isolated';
  }
  const local = keyIds.filter(isLocalDevelopmentKeyId).length;
  if (!local) return 'ordinary';
  if (local !== keyIds.length || env.ARCHLOOM_DATABASE_PROFILE !== 'local') mismatch();
  validateLocalProjectUrl(env);
  return 'local';
}

export const fingerprint = (key: string) => verificationKey(key).export({ type: 'spki', format: 'der' }).toString('base64');

/** Diagram keys come from their own variable and may never repeat a Notification Service key. Empty means every call is rejected. */
export function diagramPublicKeys(env: NodeJS.ProcessEnv): Record<string, string> {
  const keys = parseServicePublicKeys(env.DIAGRAM_SERVICE_PUBLIC_KEYS);
  const notification = new Set(Object.values(parseServicePublicKeys(env.NOTIFICATION_SERVICE_PUBLIC_KEYS)).map(fingerprint));
  if (Object.values(keys).some((key) => notification.has(fingerprint(key)))) throw new Error('Diagram and Notification service keys must differ');
  assertKeysMatchProfile(Object.keys(keys), env);
  return keys;
}

/** The binding of the configured keys: decides whether role and existence lookups must prove their live identity first. */
export const diagramKeyProfile = (env: NodeJS.ProcessEnv) => assertKeysMatchProfile(Object.keys(parseServicePublicKeys(env.DIAGRAM_SERVICE_PUBLIC_KEYS)), env);

const ISOLATED_IDENTITY = { database: 'archloom_test', role: 'archloom_project_test' };
const LOCAL_IDENTITY = { database: 'archloom', role: 'archloom_project_dev' };

/**
 * The role lookup for isolated credentials. The same transaction, and so the same connection, first proves its live
 * database, current role and login role. A mismatch is a plain error (503), never ProjectError, so it cannot look like a 404.
 */
export function isolatedRole(db: Pick<PrismaClient, '$transaction'>, userId: string, projectId: string, expected = ISOLATED_IDENTITY, ready?: typeof localCaptureInstalled): Promise<string> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ database: string; role: string; login: string }[]>`SELECT current_database() AS database, current_user AS role, session_user AS login`;
    if (rows.length !== 1 || rows[0].database !== expected.database || rows[0].role !== expected.role || rows[0].login !== expected.role) throw new Error('Unexpected project database identity');
    if (ready && !(await ready(tx))) throw new Error('Deletion capture is not installed');
    return (await getAccessibleProject(userId, projectId, tx)).accessRole;
  });
}

/**
 * 13.07 R9: whatever started the services, a local-development credential authorizes persistence only while this process
 * captures deletions and the migration that lets it do so is installed. Refused as unavailable (503), not at startup, so
 * the ordinary local stack still runs with the public key configured.
 */
export async function localRole(db: Pick<PrismaClient, '$transaction'>, userId: string, projectId: string, env: NodeJS.ProcessEnv): Promise<string> {
  if (env.PROJECT_LIFECYCLE_OUTBOX_ENABLED !== 'true' || env.ARCHLOOM_LIFECYCLE_MODE !== 'local-development') throw new Error('Deletion capture is not enabled');
  return isolatedRole(db, userId, projectId, LOCAL_IDENTITY, localCaptureInstalled);
}

/** Existence in the isolated profile, behind the same live identity proof as the role lookup. */
export function isolatedExists(db: Pick<PrismaClient, '$transaction'>, projectId: string, expected = ISOLATED_IDENTITY): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ database: string; role: string; login: string }[]>`SELECT current_database() AS database, current_user AS role, session_user AS login`;
    if (rows.length !== 1 || rows[0].database !== expected.database || rows[0].role !== expected.role || rows[0].login !== expected.role) throw new Error('Unexpected project database identity');
    return !!(await tx.project.findUnique({ where: { id: projectId }, select: { id: true } }));
  });
}

export function internalDiagramRouter(env: NodeJS.ProcessEnv = process.env, prisma: () => PrismaClient = getPrisma) {
  const keys = diagramPublicKeys(env);
  // Isolated and (13.07) local-development credentials prove the live database and role in the lookup's own transaction.
  const identity = testMode(env) || testProfile(env) ? ISOLATED_IDENTITY : diagramKeyProfile(env) === 'local' ? LOCAL_IDENTITY : null;
  return diagramAccessRouter({
    keys,
    resolveRole: identity === LOCAL_IDENTITY
      ? async (userId, projectId) => localRole(prisma(), userId, projectId, env)
      : identity
      ? async (userId, projectId) => isolatedRole(prisma(), userId, projectId, identity)
      : async (userId, projectId) => (await getAccessibleProject(userId, projectId, prisma())).accessRole,
    projectExists: identity
      ? (projectId) => isolatedExists(prisma(), projectId, identity)
      : async (projectId) => !!(await prisma().project.findUnique({ where: { id: projectId }, select: { id: true } })),
  });
}
