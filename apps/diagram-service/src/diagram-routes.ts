import express, { ErrorRequestHandler, RequestHandler, Response, Router } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, isProjectId } from '../../../libs/diagram-access/src';
import { AccessOutcome } from './access-client';
import { authorityRefusal } from './canvas-document';
import { DiagramStore, VersionMetadata } from './diagram-store';
import { ErrorCode, fail, projectAccess, userGuard } from './guards';
import {
  CreateVersionRequest, RestoreRequest, SaveRequest, canonicalId, createVersionFingerprint, fingerprint, restoreFingerprint,
  validateCreateVersionRequest, validateRestoreRequest, validateSaveRequest,
} from './snapshot';

export const DIAGRAM_PATH = '/api/projects/:projectId/diagram';
export const VERSIONS_PATH = `${DIAGRAM_PATH}/versions`;
export const VERSION_PATH = `${VERSIONS_PATH}/:versionId`;
export const RESTORE_PATH = `${VERSION_PATH}/restore`;
export const MAX_BODY_BYTES = 1024 * 1024;

interface RouterDeps {
  clerk: Parameters<typeof userGuard>[0];
  resolve: (request: AccessRequest) => Promise<AccessOutcome>;
  store: DiagramStore;
}
interface Prepared<T> { projectId: string; actorId: string; versionId: string; request: T; requestHash: string }

const projectOf = (value: unknown) => String(value).toLowerCase();

/**
 * All parsing and hashing happens before the WRITE check, so only the transaction follows that decision. Authorization
 * still precedes every protected answer, replays included: nothing is read before projectAccess allows it.
 */
function prepare<T>(parse: (body: unknown) => T, hash: (actorId: string, projectId: string, versionId: string, request: T) => string, withVersion = false): RequestHandler {
  return (request, response, next) => {
    if (!isProjectId(request.params.projectId)) { fail(response, 'VALIDATION_ERROR'); return; }
    try {
      const actorId: string = response.locals.userId;
      const projectId = projectOf(request.params.projectId);
      const versionId = withVersion ? canonicalId(request.params.versionId) : '';
      const parsed = parse(request.body);
      response.locals.prepared = { projectId, actorId, versionId, request: parsed, requestHash: hash(actorId, projectId, versionId, parsed) } satisfies Prepared<T>;
    } catch { fail(response, 'VALIDATION_ERROR'); return; }
    next();
  };
}
const versionParam: RequestHandler = (request, response, next) => {
  try { response.locals.versionId = canonicalId(request.params.versionId); } catch { fail(response, 'VALIDATION_ERROR'); return; }
  next();
};

function unavailable(response: Response, error: unknown) {
  // V2.03C-U3: the write-authority trigger refused a legacy write (the project is on the canvas now, or deleted).
  const refusal = authorityRefusal(error);
  if (refusal) { fail(response, refusal); return; }
  const code = (error as { code?: unknown } | undefined)?.code;
  console.error(`diagram persistence unavailable${typeof code === 'string' && /^P\d{4}$/.test(code) ? ` (${code})` : ''}`);
  fail(response, 'DIAGRAM_UNAVAILABLE');
}

/** Store outcomes that are errors. DELETED looks exactly like any other missing project. */
function refuse(response: Response, result: { outcome: string; currentRevision?: number }) {
  if (result.outcome === 'DELETED') fail(response, 'PROJECT_NOT_FOUND');
  else if (result.outcome === 'REVISION_CONFLICT') fail(response, 'REVISION_CONFLICT', { currentRevision: result.currentRevision });
  else fail(response, result.outcome as ErrorCode);
}

const metadata = ({ id, versionNumber, sourceRevision, name, createdBy, createdAt }: VersionMetadata) =>
  ({ id, versionNumber, sourceRevision, name, createdBy, createdAt });

// Body parser and URL decoding faults only; handlers answer their own errors. Never Express's default page with a stack.
const requestFault: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) { next(error); return; }
  if (error?.status === 413) fail(response, 'PAYLOAD_TOO_LARGE');
  else if (error?.status >= 400 && error?.status < 500) fail(response, 'VALIDATION_ERROR');
  else unavailable(response, error);
};

export function diagramRouter({ clerk, resolve, store }: RouterDeps): Router {
  const router = express.Router();
  const json = express.json({ limit: MAX_BODY_BYTES, inflate: false });
  router.use(DIAGRAM_PATH, userGuard(clerk));
  router.get(DIAGRAM_PATH, projectAccess('READ', resolve), async (request, response) => {
    try {
      const result = await store.load(projectOf(request.params.projectId));
      if ('outcome' in result) { refuse(response, result); return; }
      const { schemaVersion, revision, snapshot, updatedAt } = result;
      response.json({ schemaVersion, revision, snapshot, updatedAt });
    } catch (error) { unavailable(response, error); }
  });
  router.put(DIAGRAM_PATH, json, prepare(validateSaveRequest, (actor, project, _version, save: SaveRequest) => fingerprint(actor, project, save)), projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, request: save, requestHash }: Prepared<SaveRequest> = response.locals.prepared;
    try {
      const result = await store.save(projectId, actorId, save, requestHash);
      if (result.outcome === 'SAVED') response.json({ operationId: save.operationId, revision: result.revision, updatedAt: result.updatedAt });
      else refuse(response, result);
    } catch (error) { unavailable(response, error); }
  });

  router.post(VERSIONS_PATH, json, prepare(validateCreateVersionRequest, (actor, project, _version, create: CreateVersionRequest) => createVersionFingerprint(actor, project, create)), projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, request: create, requestHash }: Prepared<CreateVersionRequest> = response.locals.prepared;
    try {
      const result = await store.createVersion(projectId, actorId, create, requestHash);
      if (result.outcome === 'CREATED') response.status(201).json(metadata(result.version));
      else refuse(response, result);
    } catch (error) { unavailable(response, error); }
  });
  router.get(VERSIONS_PATH, projectAccess('READ', resolve), async (request, response) => {
    try {
      const result = await store.listVersions(projectOf(request.params.projectId));
      if ('outcome' in result) refuse(response, result);
      else response.json({ versions: result.map(metadata) });
    } catch (error) { unavailable(response, error); }
  });
  router.get(VERSION_PATH, versionParam, projectAccess('READ', resolve), async (request, response) => {
    try {
      const result = await store.getVersion(projectOf(request.params.projectId), response.locals.versionId);
      if ('outcome' in result) { refuse(response, result); return; }
      response.json({ ...metadata(result), schemaVersion: result.schemaVersion, snapshot: result.snapshot });
    } catch (error) { unavailable(response, error); }
  });
  router.post(RESTORE_PATH, json, prepare(validateRestoreRequest, (actor, project, version, restore: RestoreRequest) => restoreFingerprint(actor, project, version, restore), true), projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, versionId, request: restore, requestHash }: Prepared<RestoreRequest> = response.locals.prepared;
    try {
      const result = await store.restore(projectId, actorId, versionId, restore, requestHash);
      if (result.outcome === 'SAVED') response.json({ operationId: restore.operationId, revision: result.revision, updatedAt: result.updatedAt });
      else refuse(response, result);
    } catch (error) { unavailable(response, error); }
  });
  router.use(requestFault);
  return router;
}
