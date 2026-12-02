import express, { ErrorRequestHandler, RequestHandler, Response, Router } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, isProjectId } from '../../../libs/diagram-access/src';
import { AccessOutcome } from './access-client';
import { DiagramStore } from './diagram-store';
import { fail, projectAccess, userGuard } from './guards';
import { SaveRequest, fingerprint, validateSaveRequest } from './snapshot';

export const DIAGRAM_PATH = '/api/projects/:projectId/diagram';
export const MAX_BODY_BYTES = 1024 * 1024;

interface RouterDeps {
  clerk: Parameters<typeof userGuard>[0];
  resolve: (request: AccessRequest) => Promise<AccessOutcome>;
  store: DiagramStore;
}
interface PreparedSave { projectId: string; actorId: string; request: SaveRequest; requestHash: string }

const projectOf = (value: unknown) => String(value).toLowerCase();

/** All parsing and hashing happens before the WRITE check, so only the transaction follows that decision. */
const prepareSave: RequestHandler = (request, response, next) => {
  if (!isProjectId(request.params.projectId)) { fail(response, 'VALIDATION_ERROR'); return; }
  try {
    const actorId: string = response.locals.userId;
    const projectId = projectOf(request.params.projectId);
    const save = validateSaveRequest(request.body);
    response.locals.save = { projectId, actorId, request: save, requestHash: fingerprint(actorId, projectId, save) } satisfies PreparedSave;
  } catch { fail(response, 'VALIDATION_ERROR'); return; }
  next();
};

function unavailable(response: Response, error: unknown) {
  const code = (error as { code?: unknown } | undefined)?.code;
  console.error(`diagram persistence unavailable${typeof code === 'string' && /^P\d{4}$/.test(code) ? ` (${code})` : ''}`);
  fail(response, 'DIAGRAM_UNAVAILABLE');
}

// Body parser and URL decoding faults only; handlers answer their own errors. Never Express's default page with a stack.
const requestFault: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) { next(error); return; }
  if (error?.status === 413) fail(response, 'PAYLOAD_TOO_LARGE');
  else if (error?.status >= 400 && error?.status < 500) fail(response, 'VALIDATION_ERROR');
  else unavailable(response, error);
};

export function diagramRouter({ clerk, resolve, store }: RouterDeps): Router {
  const router = express.Router();
  router.use(DIAGRAM_PATH, userGuard(clerk));
  router.get(DIAGRAM_PATH, projectAccess('READ', resolve), async (request, response) => {
    try {
      const { schemaVersion, revision, snapshot, updatedAt } = await store.load(projectOf(request.params.projectId));
      response.json({ schemaVersion, revision, snapshot, updatedAt });
    } catch (error) { unavailable(response, error); }
  });
  router.put(DIAGRAM_PATH, express.json({ limit: MAX_BODY_BYTES, inflate: false }), prepareSave, projectAccess('WRITE', resolve), async (_request, response) => {
    const { projectId, actorId, request: save, requestHash }: PreparedSave = response.locals.save;
    try {
      const result = await store.save(projectId, actorId, save, requestHash);
      if (result.outcome === 'SAVED') response.json({ operationId: save.operationId, revision: result.revision, updatedAt: result.updatedAt });
      else if (result.outcome === 'REVISION_CONFLICT') fail(response, result.outcome, { currentRevision: result.currentRevision });
      else fail(response, result.outcome);
    } catch (error) { unavailable(response, error); }
  });
  router.use(requestFault);
  return router;
}
