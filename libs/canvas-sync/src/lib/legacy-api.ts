import { deadline, exactRecord, isUuid } from './contract';
import { BoardApiError } from './board-api';
import { canvasError } from './canvas-api';

/**
 * V2.03D R3.11: the legacy Diagram rows of a project, read only (GET /api/projects/:id/diagram[/versions[/:versionId]] on
 * the Diagram Service, same origin and token rules as board-api.ts and canvas-api.ts). There is no write method: the
 * legacy view converts these rows in memory (migrateProject) and never saves anything.
 * Strict like CanvasApi: a body that is not exactly the contract is UNAVAILABLE; errors are mapped by exact status and code
 * (canvasError), so 404 PROJECT_NOT_FOUND and 404 VERSION_NOT_FOUND stay different codes.
 */
export const LEGACY_SCHEMA_VERSION = 1;
export interface LegacyDiagram { revision: number; snapshot: Record<string, unknown> }
export interface LegacyVersionMeta { id: string; versionNumber: number; sourceRevision: number; name: string; createdBy: string; createdAt: string }
export interface LegacyVersionDetail extends LegacyVersionMeta { snapshot: Record<string, unknown> }

const META = ['id', 'versionNumber', 'sourceRevision', 'name', 'createdBy', 'createdAt'];
const isRevision = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === 'string';
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function metaOf(value: unknown, extra: string[] = []): LegacyVersionMeta {
  const v = exactRecord(value, [...META, ...extra]);
  if (!v || !isUuid(v.id) || !isRevision(v.versionNumber) || v.versionNumber < 1 || !isRevision(v.sourceRevision) || !isText(v.name) || !isText(v.createdBy) || !isText(v.createdAt))
    throw new BoardApiError('UNAVAILABLE');
  return { id: v.id, versionNumber: v.versionNumber, sourceRevision: v.sourceRevision, name: v.name, createdBy: v.createdBy, createdAt: v.createdAt };
}

export class LegacyApi {
  constructor(private readonly origin: string, private readonly token: () => Promise<string | null>) {}

  private async get(projectId: string, path: string, signal?: AbortSignal): Promise<unknown> {
    let response: Response;
    try {
      const token = await this.token();
      if (!token) throw new BoardApiError('UNAUTHORIZED');
      const timeout = deadline();
      response = await fetch(`${this.origin}/api/projects/${encodeURIComponent(projectId)}/diagram${path}`, {
        method: 'GET',
        signal: signal ? anySignal(signal, timeout) : timeout,
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      });
    } catch (error) { throw error instanceof BoardApiError ? error : new BoardApiError('UNAVAILABLE'); }
    const json = await response.json().catch(() => null);
    if (response.status !== 200) throw canvasError(response.status, json);
    return json;
  }

  /** revision 0: no Diagram row (the server answers an empty snapshot and no time). */
  async diagram(projectId: string, signal?: AbortSignal): Promise<LegacyDiagram> {
    const body = exactRecord(await this.get(projectId, '', signal), ['schemaVersion', 'revision', 'snapshot', 'updatedAt']);
    if (!body || body.schemaVersion !== LEGACY_SCHEMA_VERSION || !isRevision(body.revision) || !isObject(body.snapshot)
      || (body.revision === 0) !== (body.updatedAt === null) || (body.revision > 0 && !isText(body.updatedAt))) throw new BoardApiError('UNAVAILABLE');
    return { revision: body.revision, snapshot: body.snapshot };
  }

  async versions(projectId: string, signal?: AbortSignal): Promise<LegacyVersionMeta[]> {
    const body = exactRecord(await this.get(projectId, '/versions', signal), ['versions']);
    if (!body || !Array.isArray(body.versions)) throw new BoardApiError('UNAVAILABLE');
    return body.versions.map((v) => metaOf(v));
  }

  async version(projectId: string, versionId: string, signal?: AbortSignal): Promise<LegacyVersionDetail> {
    const body = await this.get(projectId, `/versions/${encodeURIComponent(versionId)}`, signal);
    const meta = metaOf(body, ['schemaVersion', 'snapshot']), record = body as Record<string, unknown>;
    if (meta.id !== versionId || record.schemaVersion !== LEGACY_SCHEMA_VERSION || !isObject(record.snapshot)) throw new BoardApiError('UNAVAILABLE');
    return { ...meta, snapshot: record.snapshot };
  }
}

/** Aborts when either signal does (AbortSignal.any is missing on Hermes). */
function anySignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (a.aborted || b.aborted) stop();
  else { a.addEventListener('abort', stop, { once: true }); b.addEventListener('abort', stop, { once: true }); }
  return controller.signal;
}
