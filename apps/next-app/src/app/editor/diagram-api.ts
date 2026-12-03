import { SCHEMA_VERSION, exactRecord, isUuid, parseSnapshot, type SaveRequest, type Snapshot } from './diagram-mapper';

export const REQUEST_DEADLINE_MS = 15_000;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The Diagram Service origin, or null when persistence is off. Off unless NEXT_PUBLIC_DIAGRAM_PERSISTENCE=isolated-test, and also
 * off for any target that is not the isolated pair: development keeps ports 3001 and 3003. This only avoids accidents; the
 * services enforce the real boundary. There is deliberately no value that enables ordinary development before 13.06.
 */
export function diagramOrigin(): string | null {
  if (process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE !== 'isolated-test') return null;
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_')) return null;
  const diagram = process.env.NEXT_PUBLIC_DIAGRAM_API_URL ?? '';
  const isolated = (origin: string, developmentPort: string) => {
    try {
      const url = new URL(origin);
      return url.protocol === 'http:' && LOOPBACK.includes(url.hostname) && url.origin === origin && url.port !== developmentPort;
    } catch { return false; }
  };
  return isolated(diagram, '3003') && isolated(process.env.NEXT_PUBLIC_API_URL ?? '', '3001') && diagram !== process.env.NEXT_PUBLIC_API_URL ? diagram : null;
}

const statuses = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  PROJECT_NOT_FOUND: 404,
  REVISION_CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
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

const isRevision = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647;
const isTimestamp = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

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

  private async request(method: 'GET' | 'PUT', projectId: string, body: string | undefined, signal: AbortSignal): Promise<unknown> {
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
      const response = await fetch(`${this.origin}/api/projects/${encodeURIComponent(projectId)}/diagram`, {
        method,
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body }),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      });
      if (response.status === 200) return response.json() as Promise<unknown>;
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
}
