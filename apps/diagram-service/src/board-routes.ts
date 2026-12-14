import express, { ErrorRequestHandler, RequestHandler, Response, Router } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, isProjectId } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AUTH_ERRORS, failWith } from '../../../libs/service-auth/src';
import { AccessOutcome } from './access-client';
import { authorityRefusal } from './canvas-document';
import {
  BOARD_LIMITS, BoardDocument, BoardRejected, BoardSaveRequest, PROJECT_SCOPE, boardFingerprint, validateBoardRequest, validateConversation,
  validateSharedBoard,
} from './board';
import { BoardStore } from './board-store';
import { projectAccess, userGuard } from './guards';

/**
 * V2.03 unit 05. Same guards and error shape as the diagram routes; a refused document is 422 with a reason code only.
 * - the shared board: every member reads it, Owner and Editor write it;
 * - `/chat`: the caller's own conversation (A1.4, P1 a). Any member may keep their own; the scope is always the
 *   verified session's user ID, so nobody can address another member's conversation.
 */
export const BOARD_PATH = '/api/projects/:projectId/board';
export const CHAT_PATH = `${BOARD_PATH}/chat`;

const fail = failWith({
  ...AUTH_ERRORS,
  VALIDATION_ERROR: [422, 'The board cannot be saved'],
  REVISION_CONFLICT: [409, 'The board has changed since it was loaded'],
  IDEMPOTENCY_KEY_REUSED: [409, 'This operation ID was already used for a different save'],
  LEGACY_READ_ONLY: [409, 'This project is edited on the canvas now'],
  CANVAS_READ_ONLY: [409, 'This canvas cannot be changed right now'],
  DIAGRAM_UNAVAILABLE: [503, 'Board storage is unavailable'],
} as const);

interface RouterDeps {
  clerk: Parameters<typeof userGuard>[0];
  resolve: (request: AccessRequest) => Promise<AccessOutcome>;
  store: BoardStore;
}
interface Prepared { projectId: string; scope: string; actorId: string; request: BoardSaveRequest; requestHash: string }
type Scope = (actorId: string) => string;

const projectOf = (value: unknown) => String(value).toLowerCase();
const shared: Scope = () => PROJECT_SCOPE;
const own: Scope = (actorId) => actorId;

function unavailable(response: Response, error: unknown) {
  // V2.03C-U3: the write-authority trigger refused a legacy write (the project is on the canvas now, or deleted).
  const refusal = authorityRefusal(error);
  if (refusal) { fail(response, refusal); return; }
  const code = (error as { code?: unknown } | undefined)?.code;
  console.error(`board persistence unavailable${typeof code === 'string' && /^P\d{4}$/.test(code) ? ` (${code})` : ''}`);
  fail(response, 'DIAGRAM_UNAVAILABLE');
}

/** Parsing and hashing before the access check, so only the transaction follows that decision. */
const prepare = (scopeOf: Scope, document: (value: unknown) => BoardDocument): RequestHandler => (request, response, next) => {
  if (!isProjectId(request.params.projectId)) { fail(response, 'VALIDATION_ERROR', { reason: 'INVALID_REQUEST' }); return; }
  try {
    const actorId: string = response.locals.userId;
    const projectId = projectOf(request.params.projectId);
    const scope = scopeOf(actorId);
    const parsed = validateBoardRequest(request.body, document);
    response.locals.prepared = { projectId, scope, actorId, request: parsed, requestHash: boardFingerprint(actorId, projectId, scope, parsed) } satisfies Prepared;
  } catch (error) {
    fail(response, 'VALIDATION_ERROR', { reason: error instanceof BoardRejected ? error.reason : 'INVALID_REQUEST' });
    return;
  }
  next();
};

// Body parser and URL decoding faults only. Never Express's default page with a stack.
const requestFault: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) { next(error); return; }
  if (error?.status === 413) fail(response, 'PAYLOAD_TOO_LARGE');
  else if (error?.status >= 400 && error?.status < 500) fail(response, 'VALIDATION_ERROR', { reason: 'INVALID_REQUEST' });
  else unavailable(response, error);
};

export function boardRouter({ clerk, resolve, store }: RouterDeps): Router {
  const router = express.Router();
  const json = express.json({ limit: BOARD_LIMITS.bytes, inflate: false });
  const routes: [string, Scope, (value: unknown) => BoardDocument, 'READ' | 'WRITE'][] = [
    [CHAT_PATH, own, validateConversation, 'READ'],
    [BOARD_PATH, shared, validateSharedBoard, 'WRITE'],
  ];
  router.use(BOARD_PATH, userGuard(clerk));
  for (const [path, scopeOf, document, write] of routes) {
    router.get(path, projectAccess('READ', resolve), async (request, response) => {
      try {
        const result = await store.load(projectOf(request.params.projectId), scopeOf(response.locals.userId));
        if ('outcome' in result) { fail(response, 'PROJECT_NOT_FOUND'); return; }
        response.json(result);
      } catch (error) { unavailable(response, error); }
    });
    router.put(path, json, prepare(scopeOf, document), projectAccess(write, resolve), async (_request, response) => {
      const { projectId, scope, actorId, request, requestHash }: Prepared = response.locals.prepared;
      try {
        const result = await store.save(projectId, scope, actorId, request, requestHash);
        if (result.outcome === 'SAVED') response.json({ operationId: request.operationId, revision: result.revision, updatedAt: result.updatedAt });
        else if (result.outcome === 'DELETED') fail(response, 'PROJECT_NOT_FOUND');
        else if (result.outcome === 'REVISION_CONFLICT') fail(response, 'REVISION_CONFLICT', { currentRevision: result.currentRevision });
        else fail(response, 'IDEMPOTENCY_KEY_REUSED');
      } catch (error) { unavailable(response, error); }
    });
  }
  router.use(requestFault);
  return router;
}
