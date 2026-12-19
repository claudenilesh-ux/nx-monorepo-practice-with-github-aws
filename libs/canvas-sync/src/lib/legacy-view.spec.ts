// V2.03D R3.11 S1: the shared read-only legacy loader (spec 03-r3-11-legacy-read-only.spec.md §5.1-§5.7) on in-memory
// APIs: classes, wire contract, error priority, version degradation, confirm pass, typed access, recheck.
import { KAFKA, type Board } from '@nx-learning/canvas-core';
import { BoardApiError } from './board-api';
import type { AuthorityState, LoadedCanvas } from './canvas-api';
import { LegacyApi, type LegacyVersionDetail } from './legacy-api';
import { ProjectsApiError } from './projects-api';
import { LEGACY_TEXT, accessCheck, extent, legacyHistory, loadLegacyView, readOnlySession, recheckLegacyView, type AccessResult, type LegacyApis } from './legacy-view';

const P = '0000bbbb-0000-4000-8000-000000000001';
let n = 0;
const uuid = () => `0000aaaa-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}`;
const node = (x: number, y: number, componentId = 'aws-ec2') => ({ id: uuid(), componentId, position: { x, y } });
const edge = (a: { id: string }, b: { id: string }) => ({ id: uuid(), source: a.id, target: b.id, sourceHandle: 'out', targetHandle: 'in' });
function graph(x: number, y: number) { const a = node(x, y), b = node(x + 300, y, 'postgresql'), c = node(x + 600, y, 'aws-s3'); return { nodes: [a, b, c], edges: [edge(a, b), edge(b, c)] }; }
const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps }; };
const boardDoc = { format: 1, diagrams: [{ key: 'kafka', row: 0, ...split(KAFKA), previous: [] }], edits: { over: {}, added: [], removed: [], order: [] } };
const empty = { nodes: [], edges: [] };

interface Rows {
  state: AuthorityState; canvasRevision?: number; canvasError?: BoardApiError;
  diagram?: { revision: number; snapshot: Record<string, unknown> }; board?: { revision: number; document: Record<string, unknown> | null };
  versions?: LegacyVersionDetail[]; listError?: BoardApiError; detailError?: (id: string) => BoardApiError | undefined;
  access?: AccessResult;
}
const canvasOf = (rows: Rows): LoadedCanvas => ({ schemaVersion: 1, revision: rows.canvasRevision ?? 0, text: '', document: { format: 1, elements: [], frames: [], lessons: [] } as unknown as LoadedCanvas['document'], authority: { state: rows.state, writable: rows.state === 'NEW' || rows.state === 'CANVAS' } });
/** in-memory APIs over mutable rows; `calls` records every request; `between` runs just before the second /canvas read */
function apis(rows: Rows, between?: () => void) {
  const calls: string[] = [];
  let canvasCalls = 0;
  const a: LegacyApis = {
    canvas: { load: async () => { calls.push('canvas'); if (++canvasCalls === 2 && between) between(); if (rows.canvasError) throw rows.canvasError; return canvasOf(rows); } },
    legacy: {
      diagram: async () => { calls.push('diagram'); return rows.diagram ?? { revision: 0, snapshot: empty }; },
      versions: async () => { calls.push('versions'); if (rows.listError) throw rows.listError; return (rows.versions ?? []).map(({ snapshot: _, ...m }) => m); },
      version: async (_p, id) => { calls.push(`version:${id}`); const e = rows.detailError?.(id); if (e) throw e; const v = rows.versions?.find((x) => x.id === id); if (!v) throw new BoardApiError('VERSION_NOT_FOUND'); return v; },
    },
    boards: { load: async () => { calls.push('board'); return rows.board ?? { revision: 0, document: null }; } },
    access: async () => { calls.push('access'); return rows.access ?? { ok: true, role: 'VIEWER' }; },
  };
  return { a, calls };
}
const version = (snapshot: Record<string, unknown>, versionNumber: number): LegacyVersionDetail => ({ id: uuid(), versionNumber, sourceRevision: versionNumber * 2, name: `v${versionNumber}`, createdBy: 'user_synthetic1', createdAt: `2026-12-0${versionNumber}T00:00:00.000Z`, snapshot });

describe('loadLegacyView classes (§4)', () => {
  it('diagram-only: every node and connection 1:1, offset [0,0], N1, versions newest first with original metadata', async () => {
    const g = graph(100, 100), v1 = version(graph(0, 0), 1), v2 = version(g, 2);
    const { a, calls } = apis({ state: 'LEGACY', diagram: { revision: 10, snapshot: g }, versions: [v1, v2] });
    const view = await loadLegacyView(P, a);
    if (view.kind !== 'content') throw new Error(view.kind);
    expect(view.notice).toBe(LEGACY_TEXT.legacy);
    expect(view.offset).toEqual([0, 0]);
    const nodes = view.document.elements.filter((e) => e.type === 'node');
    expect(nodes.map((e) => [e.id, (e as { component?: string }).component, e.x, e.y])).toEqual(g.nodes.map((x) => [x.id, x.componentId, x.position.x, x.position.y]));
    expect(view.document.elements.filter((e) => e.type === 'arrow').map((e) => e.id)).toEqual(g.edges.map((x) => x.id));
    expect(view.versions.map((v) => [v.id, v.versionNumber, v.sourceRevision, v.name, v.createdAt, v.kind])).toEqual([
      [v2.id, 2, 4, 'v2', v2.createdAt, 'LEGACY_ARCHITECTURE'], [v1.id, 1, 2, 'v1', v1.createdAt, 'LEGACY_ARCHITECTURE']]);
    expect(view.versionsError).toBe(false);
    expect(calls.filter((c) => c === 'access')).toHaveLength(1);
  });
  it('board-only: lessons and frames, no architecture', async () => {
    const view = await loadLegacyView(P, apis({ state: 'LEGACY', board: { revision: 3, document: boardDoc } }).a);
    if (view.kind !== 'content') throw new Error(view.kind);
    expect(view.document.lessons).toHaveLength(1);
    expect(view.document.frames.length).toBeGreaterThan(0);
    expect(view.document.elements.some((e) => e.type === 'node')).toBe(false);
  });
  it('combined: the architecture is shown at snapshot + report.offset', async () => {
    const g = graph(0, 0);
    const view = await loadLegacyView(P, apis({ state: 'LEGACY', diagram: { revision: 2, snapshot: g }, board: { revision: 3, document: boardDoc } }).a);
    if (view.kind !== 'content') throw new Error(view.kind);
    expect(view.offset[1]).toBeGreaterThan(0);
    const nodes = view.document.elements.filter((e) => e.type === 'node');
    expect(nodes.map((e) => [e.x, e.y])).toEqual(g.nodes.map((x) => [x.position.x + view.offset[0], x.position.y + view.offset[1]]));
  });
  it('empty LEGACY pin: N2; FROZEN and MAINTENANCE without a canvas: N3 / N4', async () => {
    expect(await loadLegacyView(P, apis({ state: 'LEGACY' }).a)).toMatchObject({ kind: 'empty', notice: LEGACY_TEXT.empty, versionsError: false });
    // History tells zero versions from a failed list (R3.11 pass 2, iOS/web runtime finding)
    expect(await loadLegacyView(P, apis({ state: 'LEGACY', listError: new BoardApiError('UNAVAILABLE') }).a)).toMatchObject({ kind: 'empty', versionsError: true });
    expect(await loadLegacyView(P, apis({ state: 'FROZEN' }).a)).toMatchObject({ kind: 'empty', notice: LEGACY_TEXT.frozen });
    expect(await loadLegacyView(P, apis({ state: 'MAINTENANCE', diagram: { revision: 1, snapshot: graph(0, 0) } }).a)).toMatchObject({ kind: 'content', notice: LEGACY_TEXT.maintenance });
  });
  it('LEGACY with a stored canvas document (aborted migration) still shows the legacy rows', async () => {
    expect(await loadLegacyView(P, apis({ state: 'LEGACY', canvasRevision: 4, diagram: { revision: 1, snapshot: graph(0, 0) } }).a)).toMatchObject({ kind: 'content' });
  });
  it('NEW, CANVAS without legacy rows (C2a), migrated with retained rows (C2b) and FROZEN with a document go to the canvas route', async () => {
    for (const rows of [{ state: 'NEW' }, { state: 'CANVAS', canvasRevision: 3 }, { state: 'CANVAS', canvasRevision: 3, diagram: { revision: 7, snapshot: graph(0, 0) } }, { state: 'FROZEN', canvasRevision: 2 }] as Rows[]) {
      const { a, calls } = apis(rows);
      expect(await loadLegacyView(P, a)).toEqual({ kind: 'canvas' });
      expect(calls).toEqual(['canvas']);
    }
  });
  it('EP-3: /canvas not mounted or unavailable is the unavailable state, never N2 or retained rows', async () => {
    const { a, calls } = apis({ state: 'LEGACY', canvasError: new BoardApiError('UNAVAILABLE'), diagram: { revision: 7, snapshot: graph(0, 0) } });
    expect(await loadLegacyView(P, a)).toEqual({ kind: 'unavailable' });
    expect(calls).toEqual(['canvas']);
  });
});

describe('error priority and version degradation (§5.2 step 7, F1)', () => {
  const g = () => graph(0, 0);
  it('a version list or detail failure degrades History only', async () => {
    for (const rows of [{ listError: new BoardApiError('UNAVAILABLE') }, { detailError: () => new BoardApiError('VERSION_NOT_FOUND') }, { detailError: () => new BoardApiError('UNAVAILABLE') }] as Partial<Rows>[]) {
      const view = await loadLegacyView(P, apis({ state: 'LEGACY', diagram: { revision: 1, snapshot: g() }, versions: [version(g(), 1)], ...rows }).a);
      expect(view).toMatchObject({ kind: 'content', versionsError: true, versions: [] });
    }
  });
  it('PROJECT_NOT_FOUND or FORBIDDEN on a version request is access loss; 401 beats everything', async () => {
    const base = { state: 'LEGACY' as const, diagram: { revision: 1, snapshot: g() }, versions: [version(g(), 1), version(g(), 2)] };
    expect(await loadLegacyView(P, apis({ ...base, detailError: () => new BoardApiError('PROJECT_NOT_FOUND') }).a)).toEqual({ kind: 'accessLost' });
    expect(await loadLegacyView(P, apis({ ...base, detailError: () => new BoardApiError('FORBIDDEN') }).a)).toEqual({ kind: 'accessLost' });
    expect(await loadLegacyView(P, apis({ ...base, listError: new BoardApiError('PROJECT_NOT_FOUND') }).a)).toEqual({ kind: 'accessLost' });
    const ids = base.versions.map((v) => v.id);
    expect(await loadLegacyView(P, apis({ ...base, detailError: (id) => new BoardApiError(id === ids[0] ? 'FORBIDDEN' : 'UNAUTHORIZED') }).a)).toEqual({ kind: 'unauthorized' });
    expect(await loadLegacyView(P, apis({ ...base, listError: new BoardApiError('UNAUTHORIZED') }).a)).toEqual({ kind: 'unauthorized' });
  });
  it('a detail that no longer matches its list entry degrades History', async () => {
    const v = version(g(), 1);
    const { a } = apis({ state: 'LEGACY', diagram: { revision: 1, snapshot: g() }, versions: [v] });
    a.legacy.version = async () => ({ ...v, name: 'renamed' });
    expect(await loadLegacyView(P, a)).toMatchObject({ kind: 'content', versionsError: true });
  });
  it('a converter refusal in a version degrades History; in the current rows it is CX', async () => {
    const bad = { nodes: [], edges: [{}] };
    expect(await loadLegacyView(P, apis({ state: 'LEGACY', diagram: { revision: 1, snapshot: g() }, versions: [version(bad, 1)] }).a)).toMatchObject({ kind: 'content', versionsError: true, versions: [] });
    expect(await loadLegacyView(P, apis({ state: 'LEGACY', diagram: { revision: 1, snapshot: bad } }).a)).toMatchObject({ kind: 'refused', reason: expect.stringContaining('UNSUPPORTED') });
  });
  it('an unsupported board format is CX, an unavailable board the unavailable state', async () => {
    const { a } = apis({ state: 'LEGACY' });
    a.boards.load = async () => { throw new BoardApiError('UNSUPPORTED_FORMAT'); };
    expect(await loadLegacyView(P, a)).toMatchObject({ kind: 'refused' });
    a.boards.load = async () => { throw new BoardApiError('UNAVAILABLE'); };
    expect(await loadLegacyView(P, a)).toEqual({ kind: 'unavailable' });
  });
});

describe('confirm pass and typed access (§5.2 steps 4-5)', () => {
  it('reads once more when the rows moved, then gives changed', async () => {
    const rows: Rows = { state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) } };
    expect(await loadLegacyView(P, apis(rows, () => { rows.diagram = { revision: 2, snapshot: graph(0, 0) }; }).a)).toMatchObject({ kind: 'content', fingerprint: { diagram: 2 } });
    let r = 3;
    const moving: Rows = { state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) } };
    const always = apis(moving);
    always.a.canvas.load = async () => { moving.diagram = { revision: r++, snapshot: graph(0, 0) }; return canvasOf(moving); };
    expect(await loadLegacyView(P, always.a)).toEqual({ kind: 'changed' });
  });
  it('the project moving to the canvas during the load hands it to the canvas route', async () => {
    const rows: Rows = { state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) } };
    expect(await loadLegacyView(P, apis(rows, () => { rows.state = 'CANVAS'; rows.canvasRevision = 1; }).a)).toEqual({ kind: 'canvas' });
  });
  it('access check failures are typed; UNAVAILABLE shows nothing', async () => {
    const base = { state: 'LEGACY' as const, diagram: { revision: 1, snapshot: graph(0, 0) } };
    expect(await loadLegacyView(P, apis({ ...base, access: { ok: false, error: 'UNAUTHORIZED' } }).a)).toEqual({ kind: 'unauthorized' });
    expect(await loadLegacyView(P, apis({ ...base, access: { ok: false, error: 'FORBIDDEN' } }).a)).toEqual({ kind: 'accessLost' });
    expect(await loadLegacyView(P, apis({ ...base, access: { ok: false, error: 'PROJECT_NOT_FOUND' } }).a)).toEqual({ kind: 'accessLost' });
    expect(await loadLegacyView(P, apis({ ...base, access: { ok: false, error: 'UNAVAILABLE' } }).a)).toEqual({ kind: 'unavailable' });
  });
  it('accessCheck keeps the ProjectsApi code and never returns a role on failure', async () => {
    const detail = (e?: unknown) => ({ detail: async () => { if (e) throw e; return { accessRole: 'EDITOR' } as never; } });
    expect(await accessCheck(detail(), P)).toEqual({ ok: true, role: 'EDITOR' });
    for (const code of ['UNAUTHORIZED', 'FORBIDDEN', 'PROJECT_NOT_FOUND'] as const) expect(await accessCheck(detail(new ProjectsApiError(code)), P)).toEqual({ ok: false, error: code });
    expect(await accessCheck(detail(new ProjectsApiError('VALIDATION_ERROR')), P)).toEqual({ ok: false, error: 'UNAVAILABLE' });
    expect(await accessCheck(detail(new Error('network')), P)).toEqual({ ok: false, error: 'UNAVAILABLE' });
  });
});

describe('recheck (§5.5)', () => {
  it('same, reload on any change, typed failures; an unavailable access check is never answered from before', async () => {
    const rows: Rows = { state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) }, versions: [version(graph(0, 0), 1)] };
    const { a } = apis(rows);
    const view = await loadLegacyView(P, a);
    if (view.kind !== 'content') throw new Error(view.kind);
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'same' });
    rows.versions = [...(rows.versions ?? []), version(graph(0, 0), 2)];
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'reload' });
    rows.versions = rows.versions.slice(0, 1); rows.state = 'CANVAS'; rows.canvasRevision = 1;
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'reload' });
    rows.state = 'LEGACY'; rows.canvasRevision = 0; rows.access = { ok: false, error: 'UNAVAILABLE' };
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'unavailable', access: true });
    rows.access = { ok: false, error: 'FORBIDDEN' };
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'accessLost' });
    rows.access = undefined; rows.canvasError = new BoardApiError('UNAUTHORIZED');
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'unauthorized' });
    rows.canvasError = new BoardApiError('UNAVAILABLE');
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'unavailable', access: false });
  });
  it('a version list that is only unavailable on a recheck keeps the view (Codex P2, §5.2.1); access loss on it still wins', async () => {
    const rows: Rows = { state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) }, versions: [version(graph(0, 0), 1)] };
    const { a } = apis(rows);
    const view = await loadLegacyView(P, a);
    if (view.kind !== 'content') throw new Error(view.kind);
    rows.listError = new BoardApiError('UNAVAILABLE');
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'same' });
    rows.diagram = { revision: 2, snapshot: graph(0, 0) };
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'reload' }); // content moved: reload all the same
    rows.listError = new BoardApiError('FORBIDDEN');
    expect(await recheckLegacyView(P, a, view.fingerprint)).toEqual({ kind: 'accessLost' });
  });
});

describe('a version list that fails in one load pass (Codex P2 on d957b2b)', () => {
  it('keeps the current content and degrades History, in either order', async () => {
    for (const failFirst of [false, true]) {
      const rows: Rows = { state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) }, versions: [version(graph(0, 0), 1)], ...(failFirst && { listError: new BoardApiError('UNAVAILABLE') }) };
      const view = await loadLegacyView(P, apis(rows, () => { rows.listError = failFirst ? undefined : new BoardApiError('UNAVAILABLE'); }).a);
      if (view.kind !== 'content') throw new Error(view.kind);
      expect(view.document.elements.length).toBeGreaterThan(0);
      expect(view.versionsError).toBe(true);
      expect(view.versions).toEqual([]);
      expect(view.fingerprint.versions).toBeNull(); // the next recheck with a list reloads and brings History back
    }
  });
});

describe('extent (Codex P2: a page-less document is fitted, not shown at the default camera)', () => {
  it('covers every element, lines with negative size included; null when empty', () => {
    expect(extent([])).toBeNull();
    expect(extent([{ x: 4000, y: 3000, w: 112, h: 72 }, { x: 4400, y: 3100, w: -300, h: -40 }])).toEqual({ x: 4000, y: 3000, w: 400, h: 100 });
  });
});

describe('read-only History and sessions (F4, F5)', () => {
  it('the adapter lists and returns versions and has nothing to create or restore', async () => {
    const view = await loadLegacyView(P, apis({ state: 'LEGACY', diagram: { revision: 1, snapshot: graph(0, 0) }, versions: [version(graph(0, 0), 1)] }).a);
    if (view.kind !== 'content') throw new Error(view.kind);
    const history = legacyHistory(view.versions);
    expect(Object.keys(history).sort()).toEqual(['version', 'versions']);
    expect((await history.versions(P)).map((v) => v.versionNumber)).toEqual([1]);
    expect((await history.version(P, view.versions[0].id)).document).toBe(view.versions[0].document);
    await expect(history.version(P, uuid())).rejects.toMatchObject({ code: 'VERSION_NOT_FOUND' });
  });
  it('a refused document gives no session, never an empty canvas', () => {
    expect(readOnlySession({ format: 1, elements: [], frames: [], lessons: [] } as never)).not.toBeNull();
    expect(readOnlySession({ format: 1, elements: [{ id: 'x' }], frames: [], lessons: [] } as never)).toBeNull();
  });
});

describe('LegacyApi wire contract (§5.1)', () => {
  const real = global.fetch;
  afterEach(() => { global.fetch = real; });
  const answer = (status: number, body: unknown) => { const f = jest.fn(async () => ({ status, json: async () => body }) as unknown as Response); global.fetch = f as unknown as typeof fetch; return f; };
  const api = new LegacyApi('https://diagram.test', async () => 'token');
  const meta = { id: P, versionNumber: 1, sourceRevision: 3, name: 'v1', createdBy: 'user_1', createdAt: '2026-12-01T00:00:00.000Z' };
  it('reads the exact bodies with GET only', async () => {
    const f = answer(200, { schemaVersion: 1, revision: 0, snapshot: empty, updatedAt: null });
    expect(await api.diagram(P)).toEqual({ revision: 0, snapshot: empty });
    expect(f.mock.calls[0]).toEqual([`https://diagram.test/api/projects/${P}/diagram`, expect.objectContaining({ method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error' })]);
    answer(200, { versions: [meta] });
    expect(await api.versions(P)).toEqual([meta]);
    answer(200, { ...meta, schemaVersion: 1, snapshot: empty });
    expect(await api.version(P, P)).toEqual({ ...meta, snapshot: empty });
  });
  it('anything but the exact contract is UNAVAILABLE', async () => {
    for (const body of [{ schemaVersion: 2, revision: 1, snapshot: empty, updatedAt: 'x' }, { schemaVersion: 1, revision: 1, snapshot: empty, updatedAt: null }, { schemaVersion: 1, revision: 0, snapshot: empty, updatedAt: null, extra: 1 }, { schemaVersion: 1, revision: 1, snapshot: null, updatedAt: 'x' }]) {
      answer(200, body);
      await expect(api.diagram(P)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    }
    answer(200, [meta]);
    await expect(api.versions(P)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    answer(200, { ...meta, id: uuid(), schemaVersion: 1, snapshot: empty });
    await expect(api.version(P, P)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
  it('maps errors by exact status and code: PROJECT_NOT_FOUND and VERSION_NOT_FOUND stay apart', async () => {
    answer(404, { error: { code: 'VERSION_NOT_FOUND', message: 'Version not found' } });
    await expect(api.version(P, P)).rejects.toMatchObject({ code: 'VERSION_NOT_FOUND' });
    answer(404, { error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } });
    await expect(api.version(P, P)).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
    answer(404, '<html>Cannot GET</html>');
    await expect(api.diagram(P)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    answer(401, null);
    await expect(api.diagram(P)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
