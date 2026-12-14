import { CANVAS_FORMAT_2, parseAnyCanvasDocument, serializeAnyCanvasDocument, type AnyCanvasDocument } from '@nx-learning/canvas-core';
import { REQUEST_DEADLINE_MS } from '../editor/diagram-api';
import { exactRecord, isUuid } from '../editor/diagram-mapper';
import { BoardApiError, type BoardErrorCode, type DocumentSave } from './board-api';

/**
 * V2.03C-U5: the project's canonical canvas on the Diagram Service (U3 routes, same origin and token rules as board-api.ts).
 * Strict: a response that is not exactly the contract proves nothing and is UNAVAILABLE. In particular a load never
 * yields an empty writable document unless the server said so (revision 0, authority writable) (U5 G2).
 * Never retries; DocumentSync and the workspace decide what happens next.
 * C2a.4 (contract §9.6, A-17.2): reads formats 1 and 2. The server decides the format: `schemaVersion` must equal the
 * document's `format`, the document is kept in that format (never converted here), and a save is sent in the format of
 * the text the session wrote, so a format-2 canvas is never sent back as format 1.
 */
export const CANVAS_SCHEMA_VERSIONS = [1, CANVAS_FORMAT_2] as const;
export type CanvasSchemaVersion = (typeof CANVAS_SCHEMA_VERSIONS)[number];
export type AuthorityState = 'NEW' | 'LEGACY' | 'FROZEN' | 'CANVAS' | 'MAINTENANCE';
export interface Authority { state: AuthorityState; writable: boolean }
export interface LoadedCanvas {
  /** The format the server returned (= document.format); a save goes back in the same format. */
  schemaVersion: CanvasSchemaVersion;
  revision: number;
  document: AnyCanvasDocument;
  /** serializeAnyCanvasDocument(document): what CanvasSession writes, so "unchanged" is a string comparison. */
  text: string;
  authority: Authority;
}
export type VersionKind = 'CANVAS' | 'LEGACY_ARCHITECTURE';
export interface VersionMeta { id: string; versionNumber: number; sourceRevision: number; name: string; kind: VersionKind; createdBy: string; createdAt: string }

const STATES: AuthorityState[] = ['NEW', 'LEGACY', 'FROZEN', 'CANVAS', 'MAINTENANCE'];
/** The server's error codes, their HTTP status, and what this client calls them. */
const ERRORS: Record<string, [number, BoardErrorCode]> = {
  VALIDATION_ERROR: [400, 'VALIDATION_ERROR'], UNAUTHORIZED: [401, 'UNAUTHORIZED'], FORBIDDEN: [403, 'FORBIDDEN'],
  PROJECT_NOT_FOUND: [404, 'PROJECT_NOT_FOUND'], VERSION_NOT_FOUND: [404, 'VERSION_NOT_FOUND'],
  REVISION_CONFLICT: [409, 'REVISION_CONFLICT'], IDEMPOTENCY_KEY_REUSED: [409, 'IDEMPOTENCY_KEY_REUSED'],
  VERSION_LIMIT_REACHED: [409, 'VERSION_LIMIT_REACHED'], CANVAS_NOT_SAVED: [409, 'CANVAS_NOT_SAVED'],
  CANVAS_READ_ONLY: [409, 'READ_ONLY'], LEGACY_READ_ONLY: [409, 'READ_ONLY'],
  PAYLOAD_TOO_LARGE: [413, 'PAYLOAD_TOO_LARGE'], CANVAS_INVALID: [422, 'VALIDATION_ERROR'],
};

const isRevision = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === 'string';

export function canvasError(status: number, body: unknown): BoardApiError {
  if (status === 401) return new BoardApiError('UNAUTHORIZED');
  const error = exactRecord(body, ['error'])?.error as Record<string, unknown> | undefined;
  const code = error?.code, known = typeof code === 'string' ? ERRORS[code] : undefined;
  if (!known || known[0] !== status) return new BoardApiError('UNAVAILABLE');
  if (code === 'REVISION_CONFLICT') return isRevision(error?.currentRevision) ? new BoardApiError('REVISION_CONFLICT', error.currentRevision) : new BoardApiError('UNAVAILABLE');
  const reason = code === 'CANVAS_READ_ONLY' ? error?.state : code === 'LEGACY_READ_ONLY' ? 'LEGACY' : error?.reason;
  const at = code === 'CANVAS_INVALID' && isText(error?.at) ? ` at ${error.at}` : '';
  return new BoardApiError(known[1], undefined, isText(reason) ? `${reason}${at}` : undefined);
}

function authorityOf(value: unknown): Authority | null {
  const a = exactRecord(value, ['state', 'writable']);
  if (!a || !STATES.includes(a.state as AuthorityState) || typeof a.writable !== 'boolean') return null;
  // The server's rule (canvas-store.ts): only NEW and CANVAS are writable. Anything else is not this contract.
  if (a.writable !== (a.state === 'NEW' || a.state === 'CANVAS')) return null;
  return { state: a.state as AuthorityState, writable: a.writable };
}
const isSchema = (value: unknown): value is CanvasSchemaVersion => CANVAS_SCHEMA_VERSIONS.includes(value as CanvasSchemaVersion);
/** A newer integer document format is UNSUPPORTED_FORMAT (update the page); else schemaVersion must be 1 or 2 and equal document.format (M4). */
function documentOf(schemaVersion: unknown, value: unknown): { schemaVersion: CanvasSchemaVersion; document: AnyCanvasDocument; text: string } {
  const format = (value as { format?: unknown } | null)?.format;
  if (Number.isInteger(format) && (format as number) > CANVAS_FORMAT_2) throw new BoardApiError('UNSUPPORTED_FORMAT', undefined, 'FORMAT_TOO_NEW');
  if (!isSchema(schemaVersion) || format !== schemaVersion) throw new BoardApiError('UNAVAILABLE');
  const parsed = parseAnyCanvasDocument(value);
  if (!parsed.ok) throw new BoardApiError('UNSUPPORTED_FORMAT', undefined, (parsed as { reason: string }).reason);
  return { schemaVersion, document: parsed.document, text: serializeAnyCanvasDocument(parsed.document) };
}
/** The format of a text CanvasSession wrote (its first key, by the canonical key order). */
const FORMAT_OF = /^\{"format":([12]),/;
function metaOf(value: unknown, extra: string[] = []): VersionMeta {
  const v = exactRecord(value, ['id', 'versionNumber', 'sourceRevision', 'name', 'kind', 'createdBy', 'createdAt', ...extra]);
  if (!v || !isUuid(v.id) || !isRevision(v.versionNumber) || !isRevision(v.sourceRevision) || !isText(v.name) || !isText(v.createdBy) || !isText(v.createdAt)
    || (v.kind !== 'CANVAS' && v.kind !== 'LEGACY_ARCHITECTURE')) throw new BoardApiError('UNAVAILABLE');
  return { id: v.id, versionNumber: v.versionNumber, sourceRevision: v.sourceRevision, name: v.name, kind: v.kind, createdBy: v.createdBy, createdAt: v.createdAt };
}

export class CanvasApi {
  constructor(private readonly origin: string, private readonly token: () => Promise<string | null>) {}

  private async request(method: 'GET' | 'PUT' | 'POST', projectId: string, path: string, body?: string, created = false): Promise<unknown> {
    let response: Response;
    try {
      const token = await this.token();
      if (!token) throw new BoardApiError('UNAUTHORIZED');
      response = await fetch(`${this.origin}/api/projects/${encodeURIComponent(projectId)}/canvas${path}`, {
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
    if (response.status !== (created ? 201 : 200)) throw canvasError(response.status, json);
    return json;
  }

  /** G2: throws on anything but the exact contract; revision 0 always comes with the empty document and no time. */
  async load(projectId: string): Promise<LoadedCanvas> {
    const body = exactRecord(await this.request('GET', projectId, ''), ['schemaVersion', 'revision', 'document', 'updatedAt', 'authority']);
    const authority = authorityOf(body?.authority);
    if (!body || !isRevision(body.revision) || !authority) throw new BoardApiError('UNAVAILABLE');
    if ((body.revision === 0) !== (body.updatedAt === null) || (body.revision > 0 && !isText(body.updatedAt))) throw new BoardApiError('UNAVAILABLE');
    const { schemaVersion, document, text } = documentOf(body.schemaVersion, body.document);
    if (body.revision === 0 && (document.elements.length || document.frames.length || document.lessons.length)) throw new BoardApiError('UNAVAILABLE');
    return { schemaVersion, revision: body.revision, document, text, authority };
  }

  /** request.document is the canonical text CanvasSession wrote; its own format is the envelope's schemaVersion. */
  async save(projectId: string, request: DocumentSave): Promise<{ revision: number }> {
    const format = FORMAT_OF.exec(request.document)?.[1];
    if (!format) throw new BoardApiError('VALIDATION_ERROR', undefined, 'format'); // not a canvas text: never sent
    const payload = `{"operationId":${JSON.stringify(request.operationId)},"expectedRevision":${request.expectedRevision},"schemaVersion":${format},"document":${request.document}}`;
    const body = exactRecord(await this.request('PUT', projectId, '', payload), ['operationId', 'revision', 'updatedAt']);
    if (!body || body.operationId !== request.operationId || body.revision !== request.expectedRevision + 1 || !isText(body.updatedAt)) throw new BoardApiError('UNAVAILABLE');
    return { revision: body.revision };
  }

  async versions(projectId: string): Promise<VersionMeta[]> {
    const body = exactRecord(await this.request('GET', projectId, '/versions'), ['versions']);
    if (!body || !Array.isArray(body.versions)) throw new BoardApiError('UNAVAILABLE');
    return body.versions.map((v) => metaOf(v));
  }

  /** A version in its own stored format (1 or 2); a preview only, never written back from here. */
  async version(projectId: string, versionId: string): Promise<VersionMeta & { document: AnyCanvasDocument }> {
    const body = await this.request('GET', projectId, `/versions/${encodeURIComponent(versionId)}`);
    const meta = metaOf(body, ['schemaVersion', 'document']), record = body as Record<string, unknown>;
    if (meta.id !== versionId) throw new BoardApiError('UNAVAILABLE');
    return { ...meta, document: documentOf(record.schemaVersion, record.document).document };
  }

  async createVersion(projectId: string, request: { operationId: string; expectedRevision: number; name: string }): Promise<VersionMeta> {
    return metaOf(await this.request('POST', projectId, '/versions', JSON.stringify(request), true));
  }

  /** G3: the server commits the restore (new revision, receipt, identity rules); the caller then loads the canvas again. */
  async restore(projectId: string, versionId: string, request: { operationId: string; expectedRevision: number }): Promise<{ revision: number; removed: string[] }> {
    const raw = await this.request('POST', projectId, `/versions/${encodeURIComponent(versionId)}/restore`, JSON.stringify(request));
    const body = exactRecord(raw, ['operationId', 'revision', 'updatedAt']) ?? exactRecord(raw, ['operationId', 'revision', 'updatedAt', 'removed']);
    if (!body || body.operationId !== request.operationId || body.revision !== request.expectedRevision + 1 || !isText(body.updatedAt)
      || (body.removed !== undefined && !(Array.isArray(body.removed) && body.removed.every(isText)))) throw new BoardApiError('UNAVAILABLE');
    return { revision: body.revision, removed: (body.removed as string[] | undefined) ?? [] };
  }
}
