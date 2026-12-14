import express, { ErrorRequestHandler, RequestHandler, Response, Router } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, isProjectId } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AUTH_ERRORS, failWith } from '../../../libs/service-auth/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { CANVAS_LIMITS } from '../../../libs/canvas-core/src';
import { AccessOutcome } from './access-client';
import {
  CanvasEnvelope, authorityRefusal, canvasFingerprint, canvasRestoreFingerprint, canvasVersionFingerprint, checkCanvasDocument,
  validateCanvasEnvelope,
} from './canvas-document';
import { CanvasStore, CanvasVersionMetadata } from './canvas-store';
import { projectAccess, userGuard } from './guards';
import { CreateVersionRequest, RestoreRequest, canonicalId, validateCreateVersionRequest, validateRestoreRequest } from './snapshot';

/**
 * V2.03C-U3: the canonical canvas document, mounted only when ARCHLOOM_CANVAS_DOCUMENT=1 (U3-Q6). The flag only mounts
 * routes: whether a project's canvas may be written is the database's write authority, never a service setting.
 * Order on every write: cheap envelope check, then authorization, then the full document check (the expensive part),
 * then the transaction. Every member reads; Owner and Editor write.
 */
export const CANVAS_PATH = '/api/projects/:projectId/canvas';
export const CANVAS_VERSIONS_PATH = `${CANVAS_PATH}/versions`;
export const CANVAS_VERSION_PATH = `${CANVAS_VERSIONS_PATH}/:versionId`;
export const CANVAS_RESTORE_PATH = `${CANVAS_VERSION_PATH}/restore`;

const fail = failWith({
  ...AUTH_ERRORS,
  CANVAS_INVALID: [422, 'The canvas cannot be saved'],
  VERSION_NOT_FOUND: [404, 'Version not found'],
  REVISION_CONFLICT: [409, 'The canvas has changed since it was loaded'],
  IDEMPOTENCY_KEY_REUSED: [409, 'This operation ID was already used for a different save'],
  VERSION_LIMIT_REACHED: [409, 'This project already has the maximum number of versions'],
  CANVAS_NOT_SAVED: [409, 'Save the canvas before creating a version'],
  CANVAS_READ_ONLY: [409, 'This canvas cannot be changed right now'],
  LEGACY_READ_ONLY: [409, 'This project is edited on the canvas now'],
  CANVAS_UNAVAILABLE: [503, 'Canvas storage is unavailable'],
} as const);
type Code = Parameters<typeof fail>[1];

interface RouterDeps {
  clerk: Parameters<typeof userGuard>[0];
  resolve: (request: AccessRequest) => Promise<AccessOutcome>;
  store: CanvasStore;
}
interface Prepared<T> { projectId: string; actorId: string; versionId: string; request: T }

const projectOf = (value: unknown) => String(value).toLowerCase();

function unavailable(response: Response, error: unknown) {
  // The triggers' refusals, if a write gets past the store's own authority check (it should not: same lock).
  const refusal = authorityRefusal(error);
  if (refusal) { fail(response, refusal); return; }
  const code = (error as { code?: unknown } | undefined)?.code;
  console.error(`canvas persistence unavailable${typeof code === 'string' && /^P\d{4}$/.test(code) ? ` (${code})` : ''}`);
  fail(response, 'CANVAS_UNAVAILABLE');
}

function refuse(response: Response, result: { outcome: string; currentRevision?: number; state?: string; reason?: string; at?: string }) {
  if (result.outcome === 'DELETED') fail(response, 'PROJECT_NOT_FOUND');
  else if (result.outcome === 'REVISION_CONFLICT') fail(response, 'REVISION_CONFLICT', { currentRevision: result.currentRevision });
  // C2a §9.3: a format refusal is CANVAS_READ_ONLY (every client stops writing and keeps its draft) with its reason
  else if (result.outcome === 'READ_ONLY') fail(response, 'CANVAS_READ_ONLY', { state: result.state, ...(result.reason ? { reason: result.reason } : {}) });
  else if (result.outcome === 'REFUSED') fail(response, 'CANVAS_INVALID', { reason: result.reason, at: result.at });
  else fail(response, result.outcome as Code);
}

/** Envelope only (cheap, bounded): no access decision depends on it, and the document is not parsed yet. */
function prepare<T>(parse: (body: unknown) => T | undefined, withVersion = false): RequestHandler {
  return (request, response, next) => {
    if (!isProjectId(request.params.projectId)) { fail(response, 'VALIDATION_ERROR', { reason: 'INVALID_REQUEST' }); return; }
    let parsed: T | undefined;
    let versionId = '';
    try { parsed = parse(request.body); if (withVersion) versionId = canonicalId(request.params.versionId); } catch { parsed = undefined; }
    if (parsed === undefined) { fail(response, 'VALIDATION_ERROR', { reason: 'INVALID_REQUEST' }); return; }
    response.locals.prepared = { projectId: projectOf(request.params.projectId), actorId: response.locals.userId, versionId, request: parsed } satisfies Prepared<T>;
    next();
  };
}
const versionParam: RequestHandler = (request, response, next) => {
  try { response.locals.versionId = canonicalId(request.params.versionId); } catch { fail(response, 'VALIDATION_ERROR', { reason: 'INVALID_REQUEST' }); return; }
  next();
};

const metadata = ({ id, versionNumber, sourceRevision, name, kind, createdBy, createdAt }: CanvasVersionMetadata) =>
  ({ id, versionNumber, sourceRevision, name, kind, createdBy, createdAt });

const requestFault: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) { next(error); return; }
  if (error?.status === 413) fail(response, 'PAYLOAD_TOO_LARGE');
  else if (error?.status >= 400 && error?.status < 500) fail(response, 'VALIDATION_ERROR', { reason: 'INVALID_REQUEST' });
  else unavailable(response, error);
};

export function canvasRouter({ clerk, resolve, store }: RouterDeps): Router {
  const router = express.Router();
  // The limit covers the whole request body; the stored canonical text is checked against the same limit again.
  const json = express.json({ limit: CANVAS_LIMITS.bytes, inflate: false });
  router.use(CANVAS_PATH, userGuard(clerk));

  router.get(CANVAS_PATH, projectAccess('READ', resolve), async (request, response) => {
    try {
      const result = await store.load(projectOf(request.params.projectId));
      if ('outcome' in result) { refuse(response, result); return; }
      const { schemaVersion, revision, document, updatedAt, authority } = result;
      response.json({ schemaVersion, revision, document, updatedAt, authority });
    } catch (error) { unavailable(response, error); }
  });

  router.put(CANVAS_PATH, json, prepare(validateCanvasEnvelope), projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, request: save }: Prepared<CanvasEnvelope> = response.locals.prepared;
    const checked = checkCanvasDocument(save.document, undefined, save.schemaVersion);
    if ('reason' in checked) {
      if (checked.status === 413) fail(response, 'PAYLOAD_TOO_LARGE');
      else if (checked.status === 503) fail(response, 'CANVAS_UNAVAILABLE', { reason: checked.reason });
      else fail(response, 'CANVAS_INVALID', { reason: checked.reason, at: checked.at });
      return;
    }
    try {
      const result = await store.save(projectId, actorId, save, checked.document, checked.text, canvasFingerprint(actorId, projectId, save, checked.text));
      if (result.outcome === 'SAVED') response.json({ operationId: save.operationId, revision: result.revision, updatedAt: result.updatedAt });
      else refuse(response, result);
    } catch (error) { unavailable(response, error); }
  });

  router.post(CANVAS_VERSIONS_PATH, json, prepare(validateCreateVersionRequest), projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, request: create }: Prepared<CreateVersionRequest> = response.locals.prepared;
    try {
      const result = await store.createVersion(projectId, actorId, create, canvasVersionFingerprint(actorId, projectId, create));
      if (result.outcome === 'CREATED') response.status(201).json(metadata(result.version));
      else refuse(response, result);
    } catch (error) { unavailable(response, error); }
  });
  router.get(CANVAS_VERSIONS_PATH, projectAccess('READ', resolve), async (request, response) => {
    try {
      const result = await store.listVersions(projectOf(request.params.projectId));
      if ('outcome' in result) refuse(response, result);
      else response.json({ versions: result.map(metadata) });
    } catch (error) { unavailable(response, error); }
  });
  router.get(CANVAS_VERSION_PATH, versionParam, projectAccess('READ', resolve), async (request, response) => {
    try {
      const result = await store.getVersion(projectOf(request.params.projectId), response.locals.versionId);
      if ('outcome' in result) { refuse(response, result); return; }
      response.json({ ...metadata(result), schemaVersion: result.schemaVersion, document: result.document });
    } catch (error) { unavailable(response, error); }
  });
  router.post(CANVAS_RESTORE_PATH, json, prepare(validateRestoreRequest, true), projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, versionId, request: restore }: Prepared<RestoreRequest> = response.locals.prepared;
    try {
      const result = await store.restore(projectId, actorId, versionId, restore, canvasRestoreFingerprint(actorId, projectId, versionId, restore));
      if (result.outcome === 'SAVED') response.json({ operationId: restore.operationId, revision: result.revision, updatedAt: result.updatedAt, ...(result.removed ? { removed: result.removed } : {}) });
      else refuse(response, result);
    } catch (error) { unavailable(response, error); }
  });
  router.use(requestFault);
  return router;
}
