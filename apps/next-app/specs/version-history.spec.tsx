/* Feature 13.06: version history in the persistence controller and the Diagram API client. */
import { act, renderHook } from '@testing-library/react';
import { DiagramApiError, type DiagramApi, type DiagramErrorCode, type LoadedDiagram, type SaveReceipt, type VersionDetail, type VersionMetadata } from '../src/app/editor/diagram-api';
import { toFlow, type Snapshot } from '../src/app/editor/diagram-mapper';
import { AUTOSAVE_DELAY_MS, useDiagram } from '../src/app/editor/use-diagram';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const graph = (...ids: number[]): Snapshot => ({ nodes: ids.map(n => ({ id: id(n), componentId: 'aws-ec2', position: { x: n, y: n } })), edges: [] });
const meta = (n: number, sourceRevision = 1): VersionMetadata => ({ id: id(900 + n), versionNumber: n, sourceRevision, name: `v${n}`, createdBy: 'user_a', createdAt: '2026-12-04T10:00:00.000Z' });
type Pending<T> = { resolve: (value: T) => void; reject: (error: unknown) => void; signal: AbortSignal; args: unknown[] };
let calls: Record<string, Pending<unknown>[]>;
const pend = (name: string) => (...args: unknown[]) => new Promise((resolve, reject) => (calls[name] ??= []).push({ resolve, reject, signal: args.find(a => a instanceof AbortSignal) as AbortSignal, args }));
const api = { load: pend('load'), save: pend('save'), listVersions: pend('list'), getVersion: pend('get'), createVersion: pend('create'), restoreVersion: pend('restore') } as unknown as DiagramApi;
const at = (name: string, index = 0) => calls[name]?.[index] as Pending<unknown>;
const count = (name: string) => calls[name]?.length ?? 0;
type Props = { base: string; projectId: string | null; role: 'OWNER' | 'EDITOR' | 'VIEWER' | null; access: 'loading' | 'loaded' | 'unavailable' | 'error'; paused?: boolean };
const owner: Props = { base: 'u1:s1:A', projectId: 'A', role: 'OWNER', access: 'loaded' };
const mount = (props = owner) => renderHook((current: Props) => useDiagram({ ...current, api: () => api, onUnauthorized: jest.fn(), revalidateAccess: jest.fn() }), { initialProps: props });
type Hook = ReturnType<typeof mount>;
const settle = (work: () => void) => act(async () => { work(); });
const loaded = (snapshot: Snapshot, revision = 1): LoadedDiagram => ({ revision, snapshot, updatedAt: null });
async function ready(props = owner, revision = 1) {
  const hook = mount(props);
  await settle(() => at('load', count('load') - 1).resolve(loaded(graph(1), revision)));
  return hook;
}
const edit = (hook: Hook, snapshot: Snapshot) => act(() => { const flow = toFlow(snapshot); hook.result.current.edit(hook.result.current.epoch, flow.nodes, flow.edges); });
beforeEach(() => { calls = {}; });
afterEach(() => jest.useRealTimers());

describe('history list and preview', () => {
  it('lists versions newest first and keeps them per scope', async () => {
    const hook = await ready();
    act(() => { void hook.result.current.loadHistory(); });
    expect(hook.result.current.history.phase).toBe('loading');
    await settle(() => at('list').resolve([meta(2), meta(1)]));
    expect(hook.result.current.history).toEqual({ phase: 'ready', versions: [meta(2), meta(1)] });
  });
  it('drops a list answer of an earlier scope', async () => {
    const hook = await ready();
    act(() => { void hook.result.current.loadHistory(); });
    hook.rerender({ ...owner, base: 'u1:s1:B', projectId: 'B' });
    await settle(() => at('list').resolve([meta(1)]));
    expect(at('list').signal.aborted).toBe(true);
    expect(hook.result.current.history.versions).toEqual([]);
  });
  it('shows a list failure as an error with the earlier versions kept', async () => {
    const hook = await ready();
    act(() => { void hook.result.current.loadHistory(); });
    await settle(() => at('list').reject(new DiagramApiError('DIAGRAM_UNAVAILABLE')));
    expect(hook.result.current.history.phase).toBe('error');
  });
  it('loads a preview read-only: never into the draft, never saved, editing paused', async () => {
    jest.useFakeTimers();
    const hook = await ready();
    const draft = hook.result.current.draft;
    act(() => { void hook.result.current.openPreview(meta(1).id); });
    expect(hook.result.current).toMatchObject({ editable: false, preview: { phase: 'loading' } });
    const detail: VersionDetail = { ...meta(1), snapshot: graph(7, 8) };
    await settle(() => at('get').resolve(detail));
    expect(hook.result.current.preview).toMatchObject({ phase: 'ready', version: detail });
    expect(hook.result.current.draft).toBe(draft);
    await act(async () => { jest.advanceTimersByTime(AUTOSAVE_DELAY_MS * 3); });
    expect(count('save')).toBe(0);
    const epoch = hook.result.current.epoch;
    act(() => hook.result.current.closePreview());
    expect(hook.result.current).toMatchObject({ preview: null, editable: true, draft });
    expect(hook.result.current.epoch).toBe(epoch + 1);
    expect(count('save') + count('create') + count('restore')).toBe(0);
  });
  it('enters a preview only from a settled live graph', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2));
    expect(hook.result.current.canPreview).toBe(false);
    act(() => { void hook.result.current.openPreview(meta(1).id); });
    expect(count('get')).toBe(0);
  });
  it('closes a preview of a version that no longer exists', async () => {
    const hook = await ready();
    act(() => { void hook.result.current.openPreview(meta(1).id); });
    await settle(() => at('get').reject(new DiagramApiError('VERSION_NOT_FOUND')));
    expect(hook.result.current).toMatchObject({ preview: null, historyOutcome: 'version-missing' });
    expect(count('list')).toBe(1);
  });
});

describe('checkpoint creation', () => {
  it('creates from the confirmed revision and refreshes history', async () => {
    const hook = await ready(owner, 4);
    let started = false;
    act(() => { started = hook.result.current.createVersion('Before refactor'); });
    expect(started).toBe(true);
    const [, request] = at('create').args as [string, { operationId: string; expectedRevision: number; name: string }];
    expect(request).toMatchObject({ expectedRevision: 4, name: 'Before refactor' });
    expect(hook.result.current).toMatchObject({ editable: false, canSave: false, historyOperation: { kind: 'create', state: 'sending' } });
    await settle(() => at('create').resolve(meta(1, 4)));
    expect(hook.result.current).toMatchObject({ historyOperation: null, historyOutcome: 'created', editable: true });
    expect(count('list')).toBe(1);
  });
  it('refuses with unsaved changes, before the first save and for a Viewer', async () => {
    const dirty = await ready();
    edit(dirty, graph(1, 2));
    expect(dirty.result.current.canMutateHistory).toBe(false);
    act(() => { expect(dirty.result.current.createVersion('x')).toBe(false); });
    const unsaved = await ready(owner, 0);
    act(() => { expect(unsaved.result.current.createVersion('x')).toBe(false); });
    const viewer = await ready({ ...owner, role: 'VIEWER' });
    expect(viewer.result.current).toMatchObject({ canMutateHistory: false, canRestore: false, canPreview: true });
    act(() => { expect(viewer.result.current.createVersion('x')).toBe(false); });
    expect(count('create')).toBe(0);
  });
  it('keeps the exact operation for an explicit retry after an unknown outcome; never retries itself', async () => {
    jest.useFakeTimers();
    const hook = await ready();
    act(() => { hook.result.current.createVersion('A'); });
    await settle(() => at('create').reject(new DiagramApiError('UNAVAILABLE')));
    expect(hook.result.current).toMatchObject({ historyOperation: { state: 'unknown' }, editable: false });
    await act(async () => { jest.advanceTimersByTime(60_000); });
    expect(count('create')).toBe(1);
    act(() => { hook.result.current.save(); });
    expect(count('save')).toBe(0);
    act(() => hook.result.current.retryHistory());
    expect(at('create', 1).args[1]).toEqual(at('create', 0).args[1]);
  });
  it.each<[DiagramErrorCode, string]>([['VERSION_LIMIT_REACHED', 'limit'], ['DIAGRAM_NOT_SAVED', 'not-saved'], ['IDEMPOTENCY_KEY_REUSED', 'reused']])('reports %s as a definitive refusal', async (code, outcome) => {
    const hook = await ready();
    act(() => { hook.result.current.createVersion('A'); });
    await settle(() => at('create').reject(new DiagramApiError(code)));
    expect(hook.result.current).toMatchObject({ historyOperation: null, historyOutcome: outcome, editable: true });
  });
  it('treats a revision conflict as the existing conflict state', async () => {
    const hook = await ready();
    act(() => { hook.result.current.createVersion('A'); });
    await settle(() => at('create').reject(new DiagramApiError('REVISION_CONFLICT')));
    expect(hook.result.current).toMatchObject({ historyOperation: null, status: 'conflict' });
  });
});

describe('restore', () => {
  const receipt = (n: number) => ({ operationId: (at('restore', n).args[2] as { operationId: string }).operationId, revision: 2, updatedAt: '2026-12-04T10:00:00.000Z' } as SaveReceipt);
  it('restores, then takes the diagram from a fresh authorized read', async () => {
    const hook = await ready();
    act(() => { void hook.result.current.openPreview(meta(1).id); });
    await settle(() => at('get').resolve({ ...meta(1), snapshot: graph(5) }));
    expect(hook.result.current.canRestore).toBe(true);
    act(() => { hook.result.current.restoreVersion(meta(1)); });
    expect(at('restore').args).toEqual(['A', meta(1).id, { operationId: expect.any(String), expectedRevision: 1 }, expect.any(AbortSignal)]);
    await settle(() => at('restore').resolve(receipt(0)));
    expect(hook.result.current).toMatchObject({ preview: null, historyOutcome: 'restored' });
    expect(count('load')).toBe(2);
    await settle(() => at('load', 1).resolve(loaded(graph(5), 2)));
    expect(hook.result.current).toMatchObject({ revision: 2, draft: graph(5), historyOutcome: 'restored', editable: true });
  });
  it('does not call a newer server state the restored one', async () => {
    const hook = await ready();
    act(() => { hook.result.current.restoreVersion(meta(1)); });
    await settle(() => at('restore').resolve(receipt(0)));
    await settle(() => at('load', 1).resolve(loaded(graph(9), 3)));
    expect(hook.result.current).toMatchObject({ revision: 3, historyOutcome: 'restored-newer' });
  });
  it('keeps a blocked recovery state when the restored diagram cannot be loaded', async () => {
    const hook = await ready();
    act(() => { hook.result.current.restoreVersion(meta(1)); });
    await settle(() => at('restore').resolve(receipt(0)));
    await settle(() => at('load', 1).reject(new DiagramApiError('DIAGRAM_UNAVAILABLE')));
    expect(hook.result.current).toMatchObject({ status: 'stale', editable: false, canSave: false, canMutateHistory: false });
    // Reload latest establishes the server state and only then allows editing again.
    act(() => { void hook.result.current.load(); });
    await settle(() => at('load', 2).resolve(loaded(graph(1), 2)));
    expect(hook.result.current).toMatchObject({ status: 'idle', editable: true, revision: 2 });
  });
  it('retries an unknown restore with the same operation, or gives it up for a reload', async () => {
    const hook = await ready();
    act(() => { hook.result.current.restoreVersion(meta(1)); });
    await settle(() => at('restore').reject(new DiagramApiError('UNAVAILABLE')));
    expect(hook.result.current.historyOperation).toMatchObject({ kind: 'restore', state: 'unknown', versionNumber: 1 });
    act(() => hook.result.current.retryHistory());
    expect(at('restore', 1).args[2]).toEqual(at('restore', 0).args[2]);
    await settle(() => at('restore', 1).reject(new DiagramApiError('UNAVAILABLE')));
    const operation = hook.result.current.historyOperation;
    act(() => { void hook.result.current.reconcileRestore(); });
    await settle(() => at('load', 1).reject(new DiagramApiError('DIAGRAM_UNAVAILABLE')));
    // A failed reconciliation stays blocked with the same exact operation to retry (R6).
    expect(hook.result.current).toMatchObject({ historyOperation: operation, editable: false, canSave: false, canRestore: false });
    act(() => { void hook.result.current.reconcileRestore(); });
    await settle(() => at('load', 2).resolve(loaded(graph(1), 2)));
    expect(hook.result.current).toMatchObject({ historyOperation: null, revision: 2, editable: true });
  });
  it('abandons a pending restore with its scope', async () => {
    const hook = await ready();
    act(() => { hook.result.current.restoreVersion(meta(1)); });
    hook.rerender({ ...owner, base: 'u1:s1:B', projectId: 'B' });
    expect(at('restore').signal.aborted).toBe(true);
    await settle(() => at('restore').resolve(receipt(0)));
    expect(hook.result.current).toMatchObject({ historyOperation: null, historyOutcome: null });
  });
});

describe('stale history callbacks (D20)', () => {
  const projectB: Props = { ...owner, base: 'u1:s1:B', projectId: 'B' };
  /** Moves the hook to another scope and loads it; the earlier scope's callbacks stay in `stale`. */
  const move = async (hook: Hook, props: Props) => {
    hook.rerender(props);
    await settle(() => at('load', count('load') - 1).resolve(loaded(graph(2))));
  };
  const paths: [string, Props[]][] = [['A to B', [projectB]], ['A to B to A', [projectB, owner]]];

  it.each(paths)('%s: a late list answer of the earlier scope leaves the active request alone', async (_, steps) => {
    const hook = await ready();
    act(() => { void hook.result.current.loadHistory(); });
    for (const props of steps) await move(hook, props);
    act(() => { void hook.result.current.loadHistory(); });
    expect(count('list')).toBe(2);
    await settle(() => at('list', 0).resolve([meta(9)]));
    expect(hook.result.current.history.phase).toBe('loading');
    act(() => { void hook.result.current.loadHistory(); });
    expect(count('list')).toBe(2);
    await settle(() => at('list', 1).resolve([meta(1)]));
    expect(hook.result.current.history).toEqual({ phase: 'ready', versions: [meta(1)] });
  });
  it.each(paths)('%s: a stale list callback neither starts nor cancels the active scope\'s request', async (_, steps) => {
    const hook = await ready();
    const stale = hook.result.current;
    for (const props of steps) await move(hook, props);
    await settle(() => { void stale.loadHistory(); void hook.result.current.loadHistory(); });
    expect(count('list')).toBe(1);
    expect(hook.result.current.history.phase).toBe('loading');
    await settle(() => at('list').resolve([meta(1)]));
    expect(hook.result.current.history).toEqual({ phase: 'ready', versions: [meta(1)] });
  });
  it.each(paths)('%s: a stale preview callback does not turn the live workspace into a preview', async (_, steps) => {
    const hook = await ready();
    const stale = hook.result.current;
    for (const props of steps) await move(hook, props);
    const { epoch, draft } = hook.result.current;
    await settle(() => { void stale.openPreview(meta(1).id); });
    expect(count('get')).toBe(0);
    expect(hook.result.current).toMatchObject({ preview: null, editable: true, canPreview: true, epoch, draft });
  });
});
