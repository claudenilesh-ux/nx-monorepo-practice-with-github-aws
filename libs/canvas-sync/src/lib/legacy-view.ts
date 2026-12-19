import { CanvasSession, migrateProject, type AnyCanvasDocument, type Rect, type CanvasDocument, type LegacyProject, type LegacyVersion } from '@nx-learning/canvas-core';
import { BoardApiError, type BoardApi } from './board-api';
import type { AuthorityState, CanvasApi, VersionMeta } from './canvas-api';
import { route, type Role } from './canvas-sync';
import type { LegacyApi, LegacyVersionMeta } from './legacy-api';
import { ProjectsApiError, type ProjectsApi } from './projects-api';

/**
 * V2.03D R3.11: the read-only view of a project that is still on its legacy rows, shared by web and iOS.
 * Everything is read with GETs and converted in memory with migrateProject (unchanged); nothing here can write: no
 * CanvasStore, no DocumentSync, no local storage, no tutor. One typed outcome per load; the host only renders it.
 * Spec: feature-specs/v2.03d-legacy-canvas-retirement/03-r3-11-legacy-read-only.spec.md §5.
 */

// ---- copy (D3, one constant for both platforms) ----
export const LEGACY_TEXT = {
  /** N1: genuine legacy content */
  legacy: 'This project was created with an earlier version of Archloom. You can view it here, but editing is unavailable.',
  /** N2: a proven LEGACY pin without content */
  empty: 'This project has no saved content and is currently read-only.',
  /** N3 / N4: the existing texts */
  frozen: 'This project is being moved to the new canvas. It is view only for now.',
  maintenance: 'This canvas is under maintenance. It is view only for now.',
  versionsError: 'Unable to load versions.',
  historyFooter: 'You can view versions. Editing is unavailable for this project.',
  preview: 'Viewing a saved version.',
} as const;

// ---- typed access check (F2): never a cached role, never a swallowed error ----
export type AccessError = 'UNAUTHORIZED' | 'FORBIDDEN' | 'PROJECT_NOT_FOUND' | 'UNAVAILABLE';
export type AccessResult = { ok: true; role: Role } | { ok: false; error: AccessError };
export async function accessCheck(projects: Pick<ProjectsApi, 'detail'>, projectId: string, signal?: AbortSignal): Promise<AccessResult> {
  try { return { ok: true, role: (await projects.detail(projectId, signal)).accessRole }; }
  catch (error) {
    const code = error instanceof ProjectsApiError ? error.code : 'UNAVAILABLE';
    return { ok: false, error: code === 'UNAUTHORIZED' || code === 'FORBIDDEN' || code === 'PROJECT_NOT_FOUND' ? code : 'UNAVAILABLE' };
  }
}

// ---- read-only History (F4) ----
export interface ReadOnlyHistoryApi {
  versions(projectId: string): Promise<VersionMeta[]>;
  version(projectId: string, versionId: string): Promise<VersionMeta & { document: AnyCanvasDocument }>;
}
export type WritableHistoryApi = ReadOnlyHistoryApi & Pick<CanvasApi, 'createVersion' | 'restore' | 'load'>;
export type LegacyVersionView = VersionMeta & { document: CanvasDocument };

/** History from memory: the converted versions with their original metadata. Nothing to create or restore. */
export function legacyHistory(versions: LegacyVersionView[]): ReadOnlyHistoryApi {
  return {
    versions: async () => versions.map(({ document: _, ...meta }) => meta),
    version: async (_projectId, versionId) => {
      const found = versions.find((v) => v.id === versionId);
      if (!found) throw new BoardApiError('VERSION_NOT_FOUND');
      return found;
    },
  };
}

/** A store-less session for a document, or null when the document is refused (F5: never shown as an empty canvas). */
const noTutor = (async () => { throw new Error('A read-only view has no tutor'); }) as unknown as typeof fetch;
export function readOnlySession(document: AnyCanvasDocument): CanvasSession | null {
  const session = new CanvasSession({ endpoint: '', fetch: noTutor });
  return session.recover(document) ? session : null;
}

/**
 * The world rectangle of every element: a diagram-only conversion has no pages, so a board fits this instead of
 * opening at its default camera, where saved positions far from the origin look like an empty canvas (Codex P2).
 */
export function extent(elements: readonly { x: number; y: number; w: number; h: number }[]): Rect | null {
  if (!elements.length) return null;
  const xs = elements.flatMap((e) => [e.x, e.x + e.w]), ys = elements.flatMap((e) => [e.y, e.y + e.h]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(Math.max(...xs) - x, 1), h: Math.max(Math.max(...ys) - y, 1) };
}

// ---- the load ----
export interface LegacyApis {
  canvas: Pick<CanvasApi, 'load'>;
  legacy: Pick<LegacyApi, 'diagram' | 'versions' | 'version'>;
  boards: Pick<BoardApi, 'load'>;
  access: (projectId: string, signal?: AbortSignal) => Promise<AccessResult>;
}
export type LegacyNotice = typeof LEGACY_TEXT.legacy | typeof LEGACY_TEXT.empty | typeof LEGACY_TEXT.frozen | typeof LEGACY_TEXT.maintenance;
/** What the reads saw: the confirm pass and every recheck must see the same. */
export interface LegacyFingerprint { state: AuthorityState; diagram: number; board: number; versions: string | null }
export type LegacyView =
  | { kind: 'content'; document: CanvasDocument; versions: LegacyVersionView[]; versionsError: boolean; offset: [number, number]; notice: LegacyNotice; fingerprint: LegacyFingerprint }
  /** versionsError: the list could not be read (or named versions an empty project cannot show); false means truly none */
  | { kind: 'empty'; notice: LegacyNotice; versionsError: boolean; fingerprint: LegacyFingerprint }
  /** not a legacy project: the canvas route decides (EP-1/EP-2), or the unavailable state (EP-3) */
  | { kind: 'canvas' }
  | { kind: 'unauthorized' }
  | { kind: 'accessLost' }
  | { kind: 'unavailable' }
  | { kind: 'refused'; reason: string }
  | { kind: 'changed' };

const VERSION_CONCURRENCY = 4;
type Fail = { kind: 'unauthorized' } | { kind: 'accessLost' } | { kind: 'unavailable' } | { kind: 'refused'; reason: string };
const codeOf = (error: unknown) => (error instanceof BoardApiError ? error.code : 'UNAVAILABLE');
/** F1 priority: sign-in, then access loss, then anything else; null when nothing failed. */
function worst(errors: unknown[]): Fail | null {
  const codes = errors.map(codeOf);
  if (codes.includes('UNAUTHORIZED')) return { kind: 'unauthorized' };
  if (codes.includes('FORBIDDEN') || codes.includes('PROJECT_NOT_FOUND')) return { kind: 'accessLost' };
  if (codes.includes('UNSUPPORTED_FORMAT')) return { kind: 'refused', reason: 'UNSUPPORTED_FORMAT' };
  return codes.length ? { kind: 'unavailable' } : null;
}
const accessFail = (error: AccessError): Fail =>
  error === 'UNAUTHORIZED' ? { kind: 'unauthorized' } : error === 'UNAVAILABLE' ? { kind: 'unavailable' } : { kind: 'accessLost' };
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

async function mapLimited<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await run(items[i]); } }));
  return out;
}

/**
 * The current state of the rows, or why it cannot be known. `kind: 'canvas'` when /canvas does not say legacy.
 * Version list failures are not failures here (they only degrade History): fingerprint.versions is null then.
 */
type Probe =
  | { kind: 'legacy'; fingerprint: LegacyFingerprint; diagram: { revision: number; snapshot: unknown }; board: { revision: number; document: unknown }; list: LegacyVersionMeta[] | null; listError: unknown }
  | { kind: 'canvas' } | Fail;
async function probe(projectId: string, apis: LegacyApis, signal?: AbortSignal): Promise<Probe> {
  let canvas;
  try { canvas = await apis.canvas.load(projectId); } catch (error) { return worst([error]) ?? { kind: 'unavailable' }; }
  if (route(true, canvas, 'VIEWER').kind === 'canvas') return { kind: 'canvas' };
  const [diagram, board, list] = await Promise.all([settle(apis.legacy.diagram(projectId, signal)), settle(apis.boards.load(projectId, 'board')), settle(apis.legacy.versions(projectId, signal))]);
  const failed = worst([diagram, board].flatMap((r) => (r.ok ? [] : [r.error])));
  const listAccess = list.ok ? null : worst([list.error]);
  // priority across every answer: a list's 401/403/PROJECT_NOT_FOUND beats an unavailable diagram
  const top = [failed, listAccess].find((f) => f?.kind === 'unauthorized') ?? [failed, listAccess].find((f) => f?.kind === 'accessLost') ?? failed;
  if (top) return top;
  if (!diagram.ok || !board.ok) return { kind: 'unavailable' };
  return {
    kind: 'legacy',
    fingerprint: { state: canvas.authority.state, diagram: diagram.value.revision, board: board.value.revision, versions: list.ok ? list.value.map((v) => `${v.id}:${v.versionNumber}`).join(',') : null },
    diagram: diagram.value, board: board.value, list: list.ok ? list.value : null, listError: list.ok ? null : list.error,
  };
}
const same = (a: LegacyFingerprint, b: LegacyFingerprint) => a.state === b.state && a.diagram === b.diagram && a.board === b.board && a.versions === b.versions;

const noticeOf = (state: AuthorityState, content: boolean): LegacyNotice =>
  state === 'FROZEN' ? LEGACY_TEXT.frozen : state === 'MAINTENANCE' ? LEGACY_TEXT.maintenance : content ? LEGACY_TEXT.legacy : LEGACY_TEXT.empty;

async function attempt(projectId: string, apis: LegacyApis, signal?: AbortSignal): Promise<LegacyView | 'retry'> {
  const read = await probe(projectId, apis, signal);
  if (read.kind !== 'legacy') return read;

  // version details, at most four at a time; any failure here only degrades History (unless it is sign-in or access loss)
  let versionsError = read.list === null;
  let legacyVersions: LegacyVersion[] = [];
  if (read.list) {
    const details = await mapLimited(read.list, VERSION_CONCURRENCY, (v) => settle(apis.legacy.version(projectId, v.id, signal)));
    const failed = worst(details.flatMap((d) => (d.ok ? [] : [d.error])));
    if (failed && failed.kind !== 'unavailable' && failed.kind !== 'refused') return failed;
    const list = read.list;
    const values = details.flatMap((d) => (d.ok ? [d.value] : []));
    // a detail must repeat its list entry (the version did not change between list and detail)
    if (failed || values.some((v, i) => v.versionNumber !== list[i].versionNumber || v.sourceRevision !== list[i].sourceRevision || v.name !== list[i].name || v.createdAt !== list[i].createdAt)) versionsError = true;
    else legacyVersions = values.map(({ id, versionNumber, name, createdBy, createdAt, snapshot }) => ({ id, versionNumber, name, createdBy, createdAt, snapshot }));
  }

  // convert in memory (D2): a versions[…] refusal degrades History only, any other refusal is CX
  const project: Omit<LegacyProject, 'versions'> = {
    ...(read.diagram.revision > 0 && { diagram: { revision: read.diagram.revision, snapshot: read.diagram.snapshot } }),
    ...(read.board.revision > 0 && { board: { revision: read.board.revision, document: read.board.document } }),
  };
  let migration = await migrateProject({ ...project, versions: legacyVersions });
  if (migration.report.status !== 'MIGRATED' && migration.report.status !== 'EMPTY' && migration.report.at?.startsWith('versions[')) {
    versionsError = true; legacyVersions = [];
    migration = await migrateProject({ ...project, versions: [] });
  }

  // confirm pass (authority revalidation), then the typed access check
  const confirm = await probe(projectId, apis, signal);
  if (confirm.kind !== 'legacy') return confirm;
  // a version list unavailable in either pass is not a change: History degrades, the content stays (§5.2.1, Codex P2)
  const listGap = read.fingerprint.versions === null || confirm.fingerprint.versions === null;
  if (!same(read.fingerprint, listGap ? { ...confirm.fingerprint, versions: read.fingerprint.versions } : confirm.fingerprint)) return 'retry';
  if (listGap) versionsError = true;
  const fingerprint = listGap ? { ...read.fingerprint, versions: null } : read.fingerprint;
  const access = await apis.access(projectId, signal);
  if (!access.ok) return accessFail(access.error);

  const { state } = fingerprint;
  // History tells zero versions from a failed list (fail closed: listed versions without content are not shown as none)
  if (migration.report.status === 'EMPTY') return { kind: 'empty', notice: noticeOf(state, false), versionsError: versionsError || !!read.list?.length, fingerprint };
  if (migration.report.status !== 'MIGRATED' || !migration.result) return { kind: 'refused', reason: `${migration.report.status}${migration.report.at ? ` at ${migration.report.at}` : ''}` };
  const meta = new Map((read.list ?? []).map((v) => [v.id, v]));
  const versions: LegacyVersionView[] = [];
  for (const v of listGap ? [] : migration.result.versions) {
    const m = meta.get(v.legacyVersionId);
    if (!m || m.versionNumber !== v.versionNumber) return { kind: 'refused', reason: 'VERSION_JOIN' };
    versions.push({ ...m, kind: 'LEGACY_ARCHITECTURE', document: v.document });
  }
  versions.sort((a, b) => b.versionNumber - a.versionNumber);
  return { kind: 'content', document: migration.result.document, versions, versionsError, offset: migration.report.offset, notice: noticeOf(state, true), fingerprint };
}

/** §5.2: read pass, convert, confirm pass, access check; a moving project is read once more, then `changed`. */
export async function loadLegacyView(projectId: string, apis: LegacyApis, signal?: AbortSignal): Promise<LegacyView> {
  const first = await attempt(projectId, apis, signal);
  if (first !== 'retry') return first;
  const second = await attempt(projectId, apis, signal);
  return second === 'retry' ? { kind: 'changed' } : second;
}

/**
 * §5.5 focus / foreground / History-open recheck: `same` when nothing moved and access holds; `reload` when anything
 * moved (the host loads again); otherwise the typed failure. `unavailable` content reads change nothing (the next focus
 * tries again), but an unavailable access check is never answered from an earlier success.
 */
export type Recheck = { kind: 'same' } | { kind: 'reload' } | { kind: 'unauthorized' } | { kind: 'accessLost' } | { kind: 'unavailable'; access: boolean };
export async function recheckLegacyView(projectId: string, apis: LegacyApis, seen: LegacyFingerprint, signal?: AbortSignal): Promise<Recheck> {
  const [now, access] = await Promise.all([probe(projectId, apis, signal), apis.access(projectId, signal)]);
  if (now.kind === 'unauthorized' || (!access.ok && access.error === 'UNAUTHORIZED')) return { kind: 'unauthorized' };
  if (now.kind === 'accessLost' || (!access.ok && (access.error === 'FORBIDDEN' || access.error === 'PROJECT_NOT_FOUND'))) return { kind: 'accessLost' };
  if (!access.ok) return { kind: 'unavailable', access: true };
  if (now.kind === 'unavailable' || now.kind === 'refused') return { kind: 'unavailable', access: false };
  if (now.kind === 'canvas') return { kind: 'reload' };
  // a version list that is only unavailable now is not a change (§5.2.1: version-only failures keep the view, Codex P2)
  const fingerprint = now.fingerprint.versions === null ? { ...now.fingerprint, versions: seen.versions } : now.fingerprint;
  return same(seen, fingerprint) ? { kind: 'same' } : { kind: 'reload' };
}
