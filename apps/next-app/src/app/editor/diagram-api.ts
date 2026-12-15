import { REQUEST_DEADLINE_MS } from '@nx-learning/canvas-sync';
import { SCHEMA_VERSION, exactRecord, isUuid, parseSnapshot, type SaveRequest, type Snapshot } from './diagram-mapper';

export { REQUEST_DEADLINE_MS };
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The Diagram Service origin, or null when persistence is off. Off unless NEXT_PUBLIC_DIAGRAM_PERSISTENCE names a profile,
 * with Clerk development keys and loopback http origins only. isolated-test: never the development ports 3001 and 3003.
 * local-development (13.07, set only by the launcher after its preflight): exactly the development pair 3001 and 3003.
 * This only avoids accidents; the services enforce the real boundary.
 */
export function diagramOrigin(): string | null {
  const mode = process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE;
  if (mode !== 'isolated-test' && mode !== 'local-development') return null;
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_')) return null;
  const diagram = process.env.NEXT_PUBLIC_DIAGRAM_API_URL ?? '';
  const bound = (origin: string, developmentPort: string) => {
    try {
      const url = new URL(origin);
      return url.protocol === 'http:' && LOOPBACK.includes(url.hostname) && url.origin === origin && (mode === 'local-development') === (url.port === developmentPort);
    } catch { return false; }
  };
  return bound(diagram, '3003') && bound(process.env.NEXT_PUBLIC_API_URL ?? '', '3001') && diagram !== process.env.NEXT_PUBLIC_API_URL ? diagram : null;
}

const statuses = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  PROJECT_NOT_FOUND: 404,
  VERSION_NOT_FOUND: 404,
  REVISION_CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  VERSION_LIMIT_REACHED: 409,
  DIAGRAM_NOT_SAVED: 409,
  /** V2.03C: the project is edited on the canvas now; the database refuses every legacy write. Definitive, not unknown. */
  LEGACY_READ_ONLY: 409,
  PAYLOAD_TOO_LARGE: 413,
  ACCESS_UNAVAILABLE: 503,
  DIAGRAM_UNAVAILABLE: 503,
} as const;
/** UNAVAILABLE covers everything that is not an exact contract answer: no network, deadline, malformed or unexpected responses. */
export type DiagramErrorCode = keyof typeof statuses | 'UNAVAILABLE';
export class DiagramApiError extends Error {
  constructor(public readonly code: DiagramErrorCode, public readonly currentRevision?: number) { super(code); }
}

export interface LoadedDiagram { revision: number; snapshot: Snapshot; updatedAt: string | null }
export interface SaveReceipt { operationId: string; revision: number; updatedAt: string }
export interface VersionMetadata { id: string; versionNumber: number; sourceRevision: number; name: string; createdBy: string; createdAt: string }
export interface VersionDetail extends VersionMetadata { snapshot: Snapshot }
export interface CreateVersionRequest { readonly operationId: string; readonly expectedRevision: number; readonly name: string }
export interface RestoreRequest { readonly operationId: string; readonly expectedRevision: number }
export const MAX_VERSIONS = 50;
export const MAX_VERSION_NAME = 100;
/** The service's own rule (A2): trimmed, 1-100 characters, no control characters. */
export const versionName = (value: string): string | null => {
  const name = value.trim();
  // eslint-disable-next-line no-control-regex
  return [...name].length >= 1 && [...name].length <= MAX_VERSION_NAME && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name) ? name : null;
};

const isRevision = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647;
const isTimestamp = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const METADATA = ['id', 'versionNumber', 'sourceRevision', 'name', 'createdBy', 'createdAt'] as const;
const positive = (value: unknown): value is number => isRevision(value) && value >= 1;
function metadata(record: Record<string, unknown> | null): VersionMetadata | null {
  if (!record || !isUuid(record.id) || !positive(record.versionNumber) || !positive(record.sourceRevision) || typeof record.name !== 'string' ||
      versionName(record.name) !== record.name || typeof record.createdBy !== 'string' || !/^user_[A-Za-z0-9]{1,64}$/.test(record.createdBy) || !isTimestamp(record.createdAt)) return null;
  return { id: record.id, versionNumber: record.versionNumber, sourceRevision: record.sourceRevision, name: record.name, createdBy: record.createdBy, createdAt: record.createdAt };
}

/** Only the exact error contract is a definitive answer. Anything else proves nothing about what the service did. */
function contractError(status: number, body: unknown): DiagramApiError {
  // A rejected session ends here whatever the body says.
  if (status === 401) return new DiagramApiError('UNAUTHORIZED');
  const raw = exactRecord(body, ['error'])?.error;
  const code = (raw as { code?: unknown } | null | undefined)?.code;
  if (typeof code !== 'string' || !Object.prototype.hasOwnProperty.call(statuses, code) || statuses[code as keyof typeof statuses] !== status) return new DiagramApiError('UNAVAILABLE');
  const conflict = code === 'REVISION_CONFLICT';
  const error = exactRecord(raw, conflict ? ['code', 'message', 'currentRevision'] : ['code', 'message']);
  if (!error || typeof error.message !== 'string' || !error.message) return new DiagramApiError('UNAVAILABLE');
  if (!conflict) return new DiagramApiError(code as DiagramErrorCode);
  return isRevision(error.currentRevision) ? new DiagramApiError('REVISION_CONFLICT', error.currentRevision) : new DiagramApiError('UNAVAILABLE');
}

/** Never retries. An aborted caller signal rejects with AbortError; every other failure is a DiagramApiError. */
export class DiagramApi {
  constructor(private readonly origin: string, private readonly token: () => Promise<string | null>) {
    const url = new URL(origin);
    if (url.protocol !== 'http:' || !LOOPBACK.includes(url.hostname) || url.origin !== origin) throw new Error('Invalid Diagram API origin');
  }

  private async request(method: 'GET' | 'PUT' | 'POST', projectId: string, body: string | undefined, signal: AbortSignal, path = '', success = 200): Promise<unknown> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal.aborted) abort();
    signal.addEventListener('abort', abort);
    const timer = setTimeout(abort, REQUEST_DEADLINE_MS);
    const stopped = new Promise<never>((_, reject) => {
      const stop = () => reject(new DOMException('Aborted', 'AbortError'));
      if (controller.signal.aborted) stop();
      controller.signal.addEventListener('abort', stop);
    });
    // One deadline for the token, the request and the body, also when one of them ignores the signal.
    const work = async () => {
      const token = await this.token();
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      if (!token) throw new DiagramApiError('UNAUTHORIZED');
      const response = await fetch(`${this.origin}/api/projects/${encodeURIComponent(projectId)}/diagram${path}`, {
        method,
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body }),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      });
      if (response.status === success) return response.json() as Promise<unknown>;
      throw contractError(response.status, await response.json().catch(() => null));
    };
    try {
      return await Promise.race([work(), stopped]);
    } catch (error) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      throw error instanceof DiagramApiError ? error : new DiagramApiError('UNAVAILABLE');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }

  async load(projectId: string, signal: AbortSignal): Promise<LoadedDiagram> {
    const body = exactRecord(await this.request('GET', projectId, undefined, signal), ['schemaVersion', 'revision', 'snapshot', 'updatedAt']);
    const snapshot = parseSnapshot(body?.snapshot);
    if (!body || !snapshot || body.schemaVersion !== SCHEMA_VERSION || !isRevision(body.revision)) throw new DiagramApiError('UNAVAILABLE');
    const { revision, updatedAt } = body;
    // Revision 0 is the service's answer for "never saved": empty and without a timestamp.
    if (revision === 0 ? updatedAt !== null || snapshot.nodes.length > 0 : !isTimestamp(updatedAt)) throw new DiagramApiError('UNAVAILABLE');
    return { revision, snapshot, updatedAt: updatedAt as string | null };
  }

  async save(projectId: string, request: SaveRequest, signal: AbortSignal): Promise<SaveReceipt> {
    const body = exactRecord(await this.request('PUT', projectId, JSON.stringify(request), signal), ['operationId', 'revision', 'updatedAt']);
    // A replayed receipt carries the same revision as the original commit.
    if (!body || !isUuid(body.operationId) || body.operationId !== request.operationId || body.revision !== request.expectedRevision + 1 || !isTimestamp(body.updatedAt)) throw new DiagramApiError('UNAVAILABLE');
    return { operationId: body.operationId, revision: body.revision as number, updatedAt: body.updatedAt };
  }

  async listVersions(projectId: string, signal: AbortSignal): Promise<VersionMetadata[]> {
    const body = exactRecord(await this.request('GET', projectId, undefined, signal, '/versions'), ['versions']);
    const list = Array.isArray(body?.versions) && body.versions.length <= MAX_VERSIONS ? body.versions.map(item => metadata(exactRecord(item, METADATA))) : null;
    // Newest first, unique numbers: anything else is not the contract.
    if (!list || list.some((item, i) => !item || (i > 0 && item.versionNumber >= (list[i - 1] as VersionMetadata).versionNumber))) throw new DiagramApiError('UNAVAILABLE');
    return list as VersionMetadata[];
  }

  async getVersion(projectId: string, versionId: string, signal: AbortSignal): Promise<VersionDetail> {
    if (!isUuid(versionId)) throw new DiagramApiError('UNAVAILABLE');
    const body = exactRecord(await this.request('GET', projectId, undefined, signal, `/versions/${versionId}`), [...METADATA, 'schemaVersion', 'snapshot']);
    const meta = metadata(body);
    const snapshot = parseSnapshot(body?.snapshot);
    if (!meta || meta.id !== versionId || !snapshot || body?.schemaVersion !== SCHEMA_VERSION) throw new DiagramApiError('UNAVAILABLE');
    return { ...meta, snapshot };
  }

  async createVersion(projectId: string, request: CreateVersionRequest, signal: AbortSignal): Promise<VersionMetadata> {
    const meta = metadata(exactRecord(await this.request('POST', projectId, JSON.stringify(request), signal, '/versions', 201), METADATA));
    // A replay returns the original checkpoint: same name, taken from the expected revision.
    if (!meta || meta.name !== request.name || meta.sourceRevision !== request.expectedRevision) throw new DiagramApiError('UNAVAILABLE');
    return meta;
  }

  async restoreVersion(projectId: string, versionId: string, request: RestoreRequest, signal: AbortSignal): Promise<SaveReceipt> {
    if (!isUuid(versionId)) throw new DiagramApiError('UNAVAILABLE');
    const body = exactRecord(await this.request('POST', projectId, JSON.stringify(request), signal, `/versions/${versionId}/restore`), ['operationId', 'revision', 'updatedAt']);
    if (!body || body.operationId !== request.operationId || body.revision !== request.expectedRevision + 1 || !isTimestamp(body.updatedAt)) throw new DiagramApiError('UNAVAILABLE');
    return { operationId: body.operationId as string, revision: body.revision as number, updatedAt: body.updatedAt };
  }
}
