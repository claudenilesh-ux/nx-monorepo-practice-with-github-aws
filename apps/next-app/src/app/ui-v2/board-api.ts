import { REQUEST_DEADLINE_MS } from '../editor/diagram-api';
import { exactRecord, isUuid } from '../editor/diagram-mapper';

/**
 * V2.03 unit 05 (A1.4): the project's Magic Canvas documents on the Diagram Service, against the same origin as diagram
 * persistence (diagramOrigin(), B8):
 * - 'board': the shared board `{ format, diagrams, edits }` (GET/PUT /api/projects/:id/board);
 * - 'chat': the signed-in member's own conversation `{ format, messages }` (GET/PUT /api/projects/:id/board/chat).
 * Never retries; DocumentSync decides what happens next.
 */
export type BoardDoc = 'board' | 'chat';
/** P3: the only document format this client reads or writes. Another one is never loaded, so never overwritten. */
export const BOARD_FORMAT = 1;
const PATHS: Record<BoardDoc, string> = { board: '/board', chat: '/board/chat' };

export type BoardErrorCode =
  | 'UNAUTHORIZED' | 'FORBIDDEN' | 'PROJECT_NOT_FOUND' | 'REVISION_CONFLICT' | 'IDEMPOTENCY_KEY_REUSED' | 'PAYLOAD_TOO_LARGE'
  | 'VALIDATION_ERROR' | 'UNSUPPORTED_FORMAT' | 'UNAVAILABLE'
  /** V2.03C-U5: the canvas is not writable now (authority FROZEN or MAINTENANCE); reason carries the state. */
  | 'READ_ONLY'
  /** V2.03C-U5 canvas versions. */
  | 'VERSION_NOT_FOUND' | 'VERSION_LIMIT_REACHED' | 'CANVAS_NOT_SAVED';
const STATUSES: Record<string, number> = {
  UNAUTHORIZED: 401, FORBIDDEN: 403, PROJECT_NOT_FOUND: 404, REVISION_CONFLICT: 409, IDEMPOTENCY_KEY_REUSED: 409,
  PAYLOAD_TOO_LARGE: 413, VALIDATION_ERROR: 422,
};
export class BoardApiError extends Error {
  constructor(readonly code: BoardErrorCode, readonly currentRevision?: number, readonly reason?: string) { super(code); }
}
export interface LoadedDocument { revision: number; document: Record<string, unknown> | null }
/** document: the document as canonical JSON text (see canonical in board-sync.ts). */
export interface DocumentSave { operationId: string; expectedRevision: number; document: string }

const isRevision = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Only the exact error contract is a definitive answer; anything else proves nothing (UNAVAILABLE). */
function contractError(status: number, body: unknown): BoardApiError {
  if (status === 401) return new BoardApiError('UNAUTHORIZED');
  const error = exactRecord(body, ['error'])?.error as Record<string, unknown> | undefined;
  const code = error?.code;
  // V2.03C-U5 F10: the project moved to the canvas, so its legacy board refuses every write; that is definitive, not "unknown".
  if (code === 'LEGACY_READ_ONLY' && status === 409) return new BoardApiError('READ_ONLY', undefined, 'LEGACY');
  if (typeof code !== 'string' || STATUSES[code] !== status) return new BoardApiError('UNAVAILABLE');
  if (code === 'REVISION_CONFLICT') return isRevision(error?.currentRevision) ? new BoardApiError(code, error.currentRevision) : new BoardApiError('UNAVAILABLE');
  return new BoardApiError(code as BoardErrorCode, undefined, typeof error?.reason === 'string' ? error.reason : undefined);
}

export class BoardApi {
  constructor(private readonly origin: string, private readonly token: () => Promise<string | null>) {}

  private async request(method: 'GET' | 'PUT', projectId: string, doc: BoardDoc, body?: string): Promise<Record<string, unknown> | null> {
    let response: Response;
    try {
      const token = await this.token();
      if (!token) throw new BoardApiError('UNAUTHORIZED');
      response = await fetch(`${this.origin}/api/projects/${encodeURIComponent(projectId)}${PATHS[doc]}`, {
        method,
        signal: AbortSignal.timeout(REQUEST_DEADLINE_MS),
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body }),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      });
    } catch (error) { throw error instanceof BoardApiError ? error : new BoardApiError('UNAVAILABLE'); }
    const json = await response.json().catch(() => null);
    if (response.status !== 200) throw contractError(response.status, json);
    return isObject(json) ? json : null;
  }

  /** document: null when there is none yet. A document in another format is refused here (UNSUPPORTED_FORMAT). */
  async load(projectId: string, doc: BoardDoc): Promise<LoadedDocument> {
    const body = exactRecord(await this.request('GET', projectId, doc), ['schemaVersion', 'revision', 'document', 'updatedAt']);
    if (!body || body.schemaVersion !== 1 || !isRevision(body.revision)) throw new BoardApiError('UNAVAILABLE');
    if (body.revision === 0) {
      if (body.document !== null || body.updatedAt !== null) throw new BoardApiError('UNAVAILABLE');
      return { revision: 0, document: null };
    }
    if (!isObject(body.document) || typeof body.updatedAt !== 'string') throw new BoardApiError('UNAVAILABLE');
    if (body.document.format !== BOARD_FORMAT) throw new BoardApiError('UNSUPPORTED_FORMAT');
    return { revision: body.revision, document: body.document };
  }

  async save(projectId: string, doc: BoardDoc, request: DocumentSave): Promise<{ revision: number }> {
    const payload = `{"operationId":${JSON.stringify(request.operationId)},"expectedRevision":${request.expectedRevision},"schemaVersion":1,"document":${request.document}}`;
    const body = exactRecord(await this.request('PUT', projectId, doc, payload), ['operationId', 'revision', 'updatedAt']);
    // A replayed receipt carries the same revision as the original commit.
    if (!body || !isUuid(body.operationId) || body.operationId !== request.operationId || body.revision !== request.expectedRevision + 1 || typeof body.updatedAt !== 'string') throw new BoardApiError('UNAVAILABLE');
    return { revision: body.revision };
  }
}
