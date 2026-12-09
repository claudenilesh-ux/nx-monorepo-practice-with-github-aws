import { act, renderHook, waitFor } from '@testing-library/react';
import { Suspense, startTransition, useEffect, useState, type ReactNode } from 'react';
import { DiagramApiError, type DiagramApi, type DiagramErrorCode, type LoadedDiagram, type SaveReceipt } from '../src/app/editor/diagram-api';
import { toFlow, type SaveRequest, type Snapshot } from '../src/app/editor/diagram-mapper';
import { AUTOSAVE_DELAY_MS, SAVED_FEEDBACK_MS, useDiagram } from '../src/app/editor/use-diagram';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const graph = (...ids: number[]): Snapshot => ({ nodes: ids.map(n => ({ id: id(n), componentId: 'aws-ec2', position: { x: n, y: n } })), edges: [] });
type Pending<T> = { resolve: (value: T) => void; reject: (error: unknown) => void; signal: AbortSignal; projectId: string };
let loads: Pending<LoadedDiagram>[]; let saves: (Pending<SaveReceipt> & { request: SaveRequest; body: string })[];
const api = {
  load: (projectId: string, signal: AbortSignal) => new Promise<LoadedDiagram>((resolve, reject) => loads.push({ resolve, reject, signal, projectId })),
  save: (projectId: string, request: SaveRequest, signal: AbortSignal) => new Promise<SaveReceipt>((resolve, reject) => saves.push({ resolve, reject, signal, projectId, request, body: JSON.stringify(request) })),
} as unknown as DiagramApi;
const onUnauthorized = jest.fn(); const revalidateAccess = jest.fn();
type Props = { base: string; projectId: string | null; role: 'OWNER' | 'EDITOR' | 'VIEWER' | null; access: 'loading' | 'loaded' | 'unavailable' | 'error'; paused?: boolean };
const owner: Props = { base: 'u1:s1:A', projectId: 'A', role: 'OWNER', access: 'loaded' };
const mount = (props = owner) => renderHook((current: Props) => useDiagram({ ...current, api: () => api, onUnauthorized, revalidateAccess }), { initialProps: props });
type Hook = ReturnType<typeof mount>;
const loaded = (snapshot: Snapshot, revision = 1): LoadedDiagram => ({ revision, snapshot, updatedAt: null });
const settle = (work: () => void) => act(async () => { work(); });
const edit = (hook: Hook, snapshot: Snapshot, dragging = false) => act(() => {
  const flow = toFlow(snapshot);
  hook.result.current.edit(hook.result.current.epoch, flow.nodes.map(node => ({ ...node, dragging })), flow.edges);
});
const receipt = (index: number): SaveReceipt => ({ operationId: saves[index].request.operationId, revision: saves[index].request.expectedRevision + 1, updatedAt: '' });
const fail = (index: number, code: DiagramErrorCode) => settle(() => saves[index].reject(new DiagramApiError(code, 7)));
async function ready(props = owner, snapshot = graph(1)) {
  const hook = mount(props);
  await settle(() => loads[0].resolve(loaded(snapshot)));
  return hook;
}
async function saving() {
  const hook = await ready();
  edit(hook, graph(1, 2)); act(() => hook.result.current.save());
  return hook;
}
beforeEach(() => { loads = []; saves = []; jest.clearAllMocks(); });
afterEach(() => jest.useRealTimers());

it('waits for verified access, then loads without writing', async () => {
  const hook = mount({ ...owner, role: null, access: 'loading' });
  expect(loads).toHaveLength(0);
  hook.rerender(owner);
  expect(loads).toHaveLength(1);
  expect(hook.result.current).toMatchObject({ phase: 'loading', editable: false, canSave: false });
  await settle(() => loads[0].resolve(loaded(graph(1), 3)));
  expect(hook.result.current).toMatchObject({ phase: 'ready', editable: true, canSave: false, unsafe: false });
  expect(saves).toHaveLength(0);
});
it('stays inert without a base', () => { const hook = mount({ ...owner, base: '' }); expect(loads).toHaveLength(0); expect(hook.result.current.editable).toBe(false); });
it('never turns a load failure into an editable empty diagram and retries on request', async () => {
  const hook = mount();
  await settle(() => loads[0].reject(new DiagramApiError('DIAGRAM_UNAVAILABLE')));
  expect(hook.result.current).toMatchObject({ phase: 'load-error', editable: false });
  act(() => { void hook.result.current.load(); });
  await settle(() => loads[1].resolve(loaded(graph(), 0)));
  expect(hook.result.current).toMatchObject({ phase: 'ready', editable: true });
});
it('derives dirty state from logical changes only and clears it on return', async () => {
  const hook = await ready();
  act(() => { const flow = toFlow(graph(1)); hook.result.current.edit(hook.result.current.epoch, flow.nodes.map(node => ({ ...node, selected: true, measured: { width: 9, height: 9 } })), flow.edges); });
  expect(hook.result.current.unsafe).toBe(false);
  edit(hook, graph(1, 2)); expect(hook.result.current.canSave).toBe(true);
  edit(hook, graph(1)); expect(hook.result.current).toMatchObject({ canSave: false, unsafe: false });
});
it('does not save during an active drag', async () => {
  const hook = await ready();
  edit(hook, graph(1, 2)); edit(hook, graph(1, 2, 3), true);
  expect(hook.result.current.canSave).toBe(false);
  act(() => hook.result.current.save()); expect(saves).toHaveLength(0);
  edit(hook, graph(1, 2, 3)); act(() => hook.result.current.save());
  expect(saves[0].request.snapshot.nodes).toHaveLength(3);
});
it('refuses to save a locally invalid graph', async () => {
  const hook = await ready();
  edit(hook, graph(...Array.from({ length: 501 }, (_, i) => i + 1)));
  expect(hook.result.current).toMatchObject({ invalid: true, canSave: false, unsafe: true });
  act(() => hook.result.current.save()); expect(saves).toHaveLength(0);
});
it('sends one immutable request for duplicate clicks', async () => {
  const hook = await ready();
  edit(hook, graph(1, 2));
  act(() => { hook.result.current.save(); hook.result.current.save(); });
  expect(saves).toHaveLength(1);
  expect(saves[0].request).toMatchObject({ expectedRevision: 1, schemaVersion: 1, snapshot: graph(1, 2) });
  expect(hook.result.current).toMatchObject({ status: 'saving', canSave: false });
});
it('confirms only the submitted snapshot and keeps later edits dirty without another save', async () => {
  const hook = await saving();
  edit(hook, graph(1, 2, 3));
  await settle(() => saves[0].resolve(receipt(0)));
  expect(hook.result.current).toMatchObject({ status: 'idle', saved: false, canSave: true });
  expect(saves).toHaveLength(1);
  act(() => hook.result.current.save());
  expect(saves[1].request.expectedRevision).toBe(2);
  expect(saves[1].request.operationId).not.toBe(saves[0].request.operationId);
});
it('shows success for three seconds and cancels it on a newer edit', async () => {
  const hook = await saving();
  jest.useFakeTimers();
  await settle(() => saves[0].resolve(receipt(0)));
  expect(hook.result.current.saved).toBe(true);
  act(() => { jest.advanceTimersByTime(SAVED_FEEDBACK_MS - 1); }); expect(hook.result.current.saved).toBe(true);
  act(() => { jest.advanceTimersByTime(1); }); expect(hook.result.current.saved).toBe(false);
  edit(hook, graph(1)); act(() => hook.result.current.save());
  await settle(() => saves[1].resolve(receipt(1)));
  expect(hook.result.current.saved).toBe(true);
  edit(hook, graph(1, 5)); expect(hook.result.current.saved).toBe(false);
});
it.each<DiagramErrorCode>(['UNAVAILABLE', 'DIAGRAM_UNAVAILABLE'])('retries the identical operation after %s, also after newer edits', async code => {
  const hook = await saving();
  await fail(0, code);
  expect(hook.result.current).toMatchObject({ status: 'unknown', canSave: false, unsafe: true, editable: true });
  edit(hook, graph(1, 2, 3));
  act(() => hook.result.current.save()); expect(saves).toHaveLength(1);
  act(() => { hook.result.current.retrySave(); hook.result.current.retrySave(); });
  expect(saves).toHaveLength(2);
  expect(saves[1].body).toBe(saves[0].body);
  await settle(() => saves[1].resolve(receipt(1)));
  expect(hook.result.current).toMatchObject({ status: 'idle', saved: false, canSave: true });
});
it('keeps an uncertain operation unresolved when a retry is refused', async () => {
  const hook = await saving();
  await fail(0, 'UNAVAILABLE');
  act(() => hook.result.current.retrySave());
  await fail(1, 'FORBIDDEN');
  expect(hook.result.current).toMatchObject({ status: 'unknown', editable: false });
  expect(revalidateAccess).toHaveBeenCalledTimes(1);
});
it('requires reconciliation instead of a retry once the receipt window has passed', async () => {
  const hook = await saving();
  await fail(0, 'UNAVAILABLE');
  const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 24 * 60 * 60 * 1000);
  act(() => hook.result.current.retrySave());
  now.mockRestore();
  expect(saves).toHaveLength(1);
  expect(hook.result.current.status).toBe('unconfirmed');
});
it.each<[DiagramErrorCode, string]>([['REVISION_CONFLICT', 'conflict'], ['IDEMPOTENCY_KEY_REUSED', 'unconfirmed']])('keeps the draft after %s until a replacement has loaded', async (code, status) => {
  const hook = await saving();
  await fail(0, code);
  expect(hook.result.current).toMatchObject({ status, canSave: false, draft: graph(1, 2) });
  act(() => { hook.result.current.save(); hook.result.current.retrySave(); }); expect(saves).toHaveLength(1);
  act(() => { void hook.result.current.load(); });
  expect(hook.result.current).toMatchObject({ reload: 'loading', editable: false, draft: graph(1, 2) });
  await settle(() => loads[1].reject(new DiagramApiError('UNAVAILABLE')));
  expect(hook.result.current).toMatchObject({ reload: 'failed', status, editable: true, draft: graph(1, 2) });
  act(() => { void hook.result.current.load(); });
  await settle(() => loads[2].resolve(loaded(graph(9), 7)));
  expect(hook.result.current).toMatchObject({ status: 'idle', reload: 'idle', unsafe: false, draft: graph(9) });
  edit(hook, graph(9, 10)); act(() => hook.result.current.save());
  expect(saves[1].request.expectedRevision).toBe(7);
});
it('lets the user change and save a rejected draft', async () => {
  const hook = await saving();
  await fail(0, 'PAYLOAD_TOO_LARGE');
  expect(hook.result.current).toMatchObject({ status: 'rejected', canSave: true, draft: graph(1, 2) });
  edit(hook, graph(1)); expect(hook.result.current.status).toBe('idle');
});
it('ends the session on 401', async () => {
  const hook = await saving();
  await fail(0, 'UNAUTHORIZED');
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
  expect(hook.result.current.draft).toEqual(graph());
});
it('suspends on 403 and continues with the draft when the same role is verified', async () => {
  const hook = await saving();
  await fail(0, 'FORBIDDEN');
  expect(hook.result.current).toMatchObject({ editable: false, canSave: false, draft: graph(1, 2) });
  expect(revalidateAccess).toHaveBeenCalledTimes(1);
  hook.rerender({ ...owner, access: 'loading' }); hook.rerender(owner);
  expect(hook.result.current).toMatchObject({ editable: true, canSave: true });
  expect(loads).toHaveLength(1);
});
it('clears everything on a conclusive not-found answer', async () => {
  const hook = await saving();
  await fail(0, 'PROJECT_NOT_FOUND');
  expect(hook.result.current).toMatchObject({ phase: 'denied', editable: false, unsafe: false, draft: graph() });
  expect(revalidateAccess).toHaveBeenCalledTimes(1);
  hook.rerender({ ...owner, role: null, access: 'unavailable' });
  expect(hook.result.current.scope).toBe('');
});
it('drops drafts and retries on a downgrade, then loads the read-only snapshot', async () => {
  const hook = await saving();
  hook.rerender({ ...owner, role: 'VIEWER' });
  expect(saves[0].signal.aborted).toBe(true);
  expect(hook.result.current).toMatchObject({ phase: 'loading', status: 'idle', draft: graph() });
  await settle(() => { saves[0].resolve(receipt(0)); loads[1].resolve(loaded(graph(1))); });
  expect(hook.result.current).toMatchObject({ phase: 'ready', editable: false, canSave: false, saved: false, draft: graph(1) });
});
it('keeps the draft through focus revalidation and a temporary access failure', async () => {
  const hook = await ready();
  edit(hook, graph(1, 2));
  hook.rerender({ ...owner, access: 'loading' }); expect(hook.result.current.canSave).toBe(false);
  hook.rerender({ ...owner, role: null, access: 'error' }); expect(hook.result.current.editable).toBe(false);
  hook.rerender({ ...owner, role: null, access: 'loading' }); hook.rerender(owner);
  expect(hook.result.current).toMatchObject({ canSave: true, draft: graph(1, 2) });
  expect(loads).toHaveLength(1);
});
it('reloads when access failed during the first load', async () => {
  const hook = mount();
  hook.rerender({ ...owner, role: null, access: 'error' });
  expect(loads[0].signal.aborted).toBe(true);
  hook.rerender(owner);
  expect(loads).toHaveLength(2);
});
it('discards late answers after A to B to A and after an account switch', async () => {
  const hook = mount();
  const other = { ...owner, base: 'u1:s1:B', projectId: 'B' };
  hook.rerender(other); hook.rerender(owner);
  expect(loads.map(item => item.projectId)).toEqual(['A', 'B', 'A']);
  await settle(() => { loads[0].resolve(loaded(graph(1))); loads[1].resolve(loaded(graph(2))); });
  expect(hook.result.current.phase).toBe('loading');
  await settle(() => loads[2].resolve(loaded(graph(3))));
  expect(hook.result.current.draft).toEqual(graph(3));
  edit(hook, graph(3, 4)); act(() => hook.result.current.save());
  hook.rerender({ ...owner, base: 'u2:s2:A' });
  expect(hook.result.current).toMatchObject({ draft: graph(), unsafe: false });
  await fail(0, 'UNAUTHORIZED');
  expect(onUnauthorized).not.toHaveBeenCalled();
});
const revalidating: Props = { ...owner, access: 'loading' };
const failed: Props = { ...owner, role: null, access: 'error' };
const revoked: Props = { ...owner, role: null, access: 'unavailable' };
const downgraded: Props = { ...owner, role: 'VIEWER' };

it('stays denied after not-found through revalidation, and ignores a load that answers late', async () => {
  const hook = await saving();
  act(() => { void hook.result.current.load(); });
  await fail(0, 'PROJECT_NOT_FOUND');
  expect(loads[1].signal.aborted).toBe(true);
  await settle(() => loads[1].resolve(loaded(graph(9))));
  for (const props of [revalidating, owner, failed, revalidating, owner]) {
    hook.rerender(props);
    expect(hook.result.current).toMatchObject({ phase: 'denied', editable: false, draft: graph() });
  }
  await act(async () => { await hook.result.current.load(); });
  expect(loads).toHaveLength(2);
  // Only a new access lifecycle, after the project check agreed, starts over.
  hook.rerender(revoked); hook.rerender({ ...revalidating, role: null }); hook.rerender(owner);
  expect(loads).toHaveLength(3);
});
it.each(['first load', 'reload'])('is denied, not retryable, after not-found on the %s', async kind => {
  const hook = kind === 'reload' ? await ready() : mount();
  if (kind === 'reload') act(() => { void hook.result.current.load(); });
  await settle(() => loads[loads.length - 1].reject(new DiagramApiError('PROJECT_NOT_FOUND')));
  expect(hook.result.current).toMatchObject({ phase: 'denied', draft: graph() });
});
it.each<[string, Props]>([['a downgrade', downgraded], ['a revocation', revoked]])('ignores save errors that arrive after %s', async (_name, props) => {
  const hook = await saving();
  hook.rerender(props);
  for (const code of ['UNAUTHORIZED', 'FORBIDDEN', 'PROJECT_NOT_FOUND'] as const) await fail(0, code);
  expect(onUnauthorized).not.toHaveBeenCalled();
  expect(revalidateAccess).not.toHaveBeenCalled();
  expect(hook.result.current.draft).toEqual(graph());
});
it('ignores a first load that answers after a revocation', async () => {
  const hook = mount();
  hook.rerender(revoked);
  await settle(() => loads[0].resolve(loaded(graph(1))));
  expect(hook.result.current).toMatchObject({ scope: '', draft: graph() });
});
it('cancels obsolete work within the commit, before any passive effect', async () => {
  const seen: boolean[] = [];
  const hook = renderHook((props: Props) => {
    useEffect(() => { if (props.role === 'VIEWER') seen.push(saves[0].signal.aborted); }, [props.role]);
    return useDiagram({ ...props, api: () => api, onUnauthorized, revalidateAccess });
  }, { initialProps: owner });
  await settle(() => loads[0].resolve(loaded(graph(1))));
  edit(hook, graph(1, 2)); act(() => hook.result.current.save());
  hook.rerender(downgraded);
  expect(seen).toEqual([true]);
});
/** Renders new access without committing it, so no effect runs: only the answer's own check can protect the state. */
function mountUncommitted(next: Props, nextCallbacks = { onUnauthorized, revalidateAccess }) {
  let change!: (props: Props) => void;
  const never = new Promise<never>(() => undefined);
  const hook = renderHook(() => {
    const [props, setProps] = useState(owner); change = setProps;
    const diagram = useDiagram({ ...props, api: () => api, ...(props === next ? nextCallbacks : { onUnauthorized, revalidateAccess }) });
    if (props === next) throw never;
    return diagram;
  }, { wrapper: ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense> });
  return { hook, render: () => act(() => { startTransition(() => change(next)); }) };
}
it.each<[string, Props]>([['a downgrade', downgraded], ['a revocation', revoked], ['an access failure', failed]])('rejects a load that answers while %s is rendered but not committed', async (_name, next) => {
  const { hook, render } = mountUncommitted(next);
  render();
  expect(loads[0].signal.aborted).toBe(false);
  await settle(() => loads[0].resolve(loaded(graph(1))));
  expect(hook.result.current).toMatchObject({ phase: 'loading', draft: graph() });
});
it.each<[DiagramErrorCode, jest.Mock]>([['FORBIDDEN', revalidateAccess], ['ACCESS_UNAVAILABLE', revalidateAccess], ['PROJECT_NOT_FOUND', revalidateAccess], ['UNAUTHORIZED', onUnauthorized]])('reports a first load that answers %s during a pending navigation to the committed workspace', async (code, committed) => {
  const next = { onUnauthorized: jest.fn(), revalidateAccess: jest.fn() };
  const { hook, render } = mountUncommitted({ ...owner, base: 'u1:s1:B', projectId: 'B' }, next);
  act(() => hook.result.current.abandon());
  render();
  await settle(() => loads[0].reject(new DiagramApiError(code)));
  expect(next.onUnauthorized).not.toHaveBeenCalled();
  expect(next.revalidateAccess).not.toHaveBeenCalled();
  expect(committed).toHaveBeenCalledTimes(1);
});
it.each<[string, Props]>([['a downgrade', downgraded], ['a revocation', revoked]])('rejects save answers while %s is rendered but not committed', async (_name, next) => {
  const { hook, render } = mountUncommitted(next);
  await settle(() => loads[0].resolve(loaded(graph(1))));
  edit(hook as unknown as Hook, graph(1, 2)); act(() => hook.result.current.save());
  render();
  await fail(0, 'UNAUTHORIZED');
  expect(onUnauthorized).not.toHaveBeenCalled();
  expect(hook.result.current.status).toBe('saving');
});
it('refuses stale save and retry handlers, and manual loads, without verified access', async () => {
  const hook = await saving();
  await fail(0, 'UNAVAILABLE');
  const stale = hook.result.current;
  for (const props of [revalidating, failed, downgraded]) {
    hook.rerender(props);
    const before = loads.length;
    act(() => { stale.retrySave(); stale.save(); });
    if (props !== downgraded) await act(async () => { expect(await stale.load()).toBe(false); });
    expect(saves).toHaveLength(1);
    expect(loads).toHaveLength(before);
  }
});
it('does not retry a first load while a 403 awaits revalidation', async () => {
  const hook = mount();
  await settle(() => loads[0].reject(new DiagramApiError('FORBIDDEN')));
  await act(async () => { expect(await hook.result.current.load()).toBe(false); });
  hook.rerender(revalidating); hook.rerender(owner);
  act(() => { void hook.result.current.load(); });
  expect(loads).toHaveLength(2);
});
it.each<[string, Props]>([['revalidation', revalidating], ['an access failure', failed]])('records a save that settles during %s for the same role only', async (_name, during) => {
  const hook = await saving();
  hook.rerender(during);
  await settle(() => saves[0].resolve(receipt(0)));
  hook.rerender(owner);
  expect(hook.result.current).toMatchObject({ status: 'idle', unsafe: false, draft: graph(1, 2) });
  edit(hook, graph(1, 2, 3)); act(() => hook.result.current.save());
  expect(saves[1].request.expectedRevision).toBe(2);
  hook.rerender(during);
  await settle(() => saves[1].resolve(receipt(1)));
  hook.rerender(downgraded);
  expect(hook.result.current).toMatchObject({ phase: 'loading', saved: false, draft: graph() });
});
it('keeps the identical operation when a save becomes unknown during an access failure', async () => {
  const hook = await saving();
  hook.rerender(failed);
  await fail(0, 'UNAVAILABLE');
  hook.rerender(owner);
  act(() => hook.result.current.retrySave());
  expect(saves[1].body).toBe(saves[0].body);
});
it('ignores graph reports of a replaced canvas', async () => {
  const hook = await ready();
  act(() => { const flow = toFlow(graph(8)); hook.result.current.edit(hook.result.current.epoch - 1, flow.nodes, flow.edges); });
  expect(hook.result.current.unsafe).toBe(false);
});
it('warns before unload only while something could be lost', async () => {
  const hook = await ready();
  const prevented = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
  expect(prevented()).toBe(false);
  edit(hook, graph(1, 2)); expect(prevented()).toBe(true);
  edit(hook, graph(1)); expect(prevented()).toBe(false);
  hook.unmount(); expect(prevented()).toBe(false);
});
it('aborts everything on unmount', async () => {
  const hook = await saving();
  hook.unmount();
  expect(saves[0].signal.aborted).toBe(true);
  await waitFor(() => expect(loads).toHaveLength(1));
});

describe('autosave (13.05)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.restoreAllMocks());
  const wait = (ms = AUTOSAVE_DELAY_MS) => act(() => { jest.advanceTimersByTime(ms); });
  const confirm = (index: number) => settle(() => saves[index].resolve(receipt(index)));
  /** Loaded, one edit, debounce elapsed: the first automatic operation is in flight. */
  async function autosaving(props = owner) {
    const hook = await ready(props);
    edit(hook, graph(1, 2)); wait();
    return hook;
  }

  it('uses a 1500 ms trailing debounce', async () => {
    const hook = await ready();
    expect(AUTOSAVE_DELAY_MS).toBe(1500);
    edit(hook, graph(1, 2)); wait(1000);
    edit(hook, graph(1, 2, 3)); wait(1499);
    expect(saves).toHaveLength(0);
    wait(1);
    expect(saves).toHaveLength(1);
    expect(saves[0].request).toMatchObject({ expectedRevision: 1, schemaVersion: 1, snapshot: graph(1, 2, 3) });
    expect(hook.result.current.status).toBe('saving');
  });
  it('lets continuous editing postpone the save without a periodic one', async () => {
    const hook = await ready();
    for (let n = 2; n < 30; n++) { edit(hook, graph(1, n)); wait(1000); }
    expect(saves).toHaveLength(0);
    wait(500); expect(saves).toHaveLength(1);
  });
  it.each<[string, Props]>([['an Owner', owner], ['an Editor', { ...owner, role: 'EDITOR' }]])('saves for %s', async (_name, props) => {
    await autosaving(props);
    expect(saves).toHaveLength(1);
  });
  it('never writes for hydration or rendering-only changes, which also do not reset a pending debounce', async () => {
    const hook = await ready();
    const rendering = (snapshot: Snapshot) => act(() => { const flow = toFlow(snapshot); hook.result.current.edit(hook.result.current.epoch, flow.nodes.map(node => ({ ...node, selected: true, measured: { width: 9, height: 9 } })), flow.edges); });
    rendering(graph(1)); wait(60_000);
    expect(saves).toHaveLength(0);
    edit(hook, graph(1, 2)); wait(1000); rendering(graph(1, 2)); wait(500);
    expect(saves).toHaveLength(1);
  });
  it('cancels the schedule when the graph returns to its baseline', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); wait(1000); edit(hook, graph(1)); wait(60_000);
    expect(saves).toHaveLength(0);
  });
  it('suspends during a drag and saves only the final graph after a fresh interval', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); wait(1000);
    edit(hook, graph(1, 3), true); wait(60_000);
    expect(saves).toHaveLength(0);
    edit(hook, graph(1, 4)); wait(1499); expect(saves).toHaveLength(0);
    wait(1);
    expect(saves.map(item => item.request.snapshot)).toEqual([graph(1, 4)]);
  });
  it('starts a fresh interval when a drag ends where the dirty draft already was', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); wait(1000); edit(hook, graph(1, 2), true); wait(5000);
    edit(hook, graph(1, 2)); wait(1499); expect(saves).toHaveLength(0);
    wait(1); expect(saves).toHaveLength(1);
  });
  it('never submits an invalid graph and resumes once it is valid', async () => {
    const hook = await ready();
    edit(hook, graph(...Array.from({ length: 501 }, (_, i) => i + 1))); wait(60_000);
    expect(saves).toHaveLength(0);
    edit(hook, graph(1, 2)); wait();
    expect(saves).toHaveLength(1);
  });
  it.each<[string, Props]>([['a Viewer', { ...owner, role: 'VIEWER' }], ['a disabled workspace', { ...owner, base: '' }]])('never schedules for %s', async (_name, props) => {
    const hook = mount(props);
    if (loads.length) await settle(() => loads[0].resolve(loaded(graph(1))));
    edit(hook, graph(1, 2)); wait(60_000);
    expect(saves).toHaveLength(0);
  });
  it('shares one admission with manual Save, which replaces the pending debounce', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); wait(1499);
    act(() => { hook.result.current.save(); jest.advanceTimersByTime(1); hook.result.current.save(); });
    wait(60_000);
    expect(saves).toHaveLength(1);
    await confirm(0);
    expect(hook.result.current).toMatchObject({ saved: true, savedAutomatically: false });
    wait(60_000); expect(saves).toHaveLength(1);
  });
  it('sends one request when the timer and a click arrive in the same frame', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2));
    act(() => { jest.advanceTimersByTime(AUTOSAVE_DELAY_MS); hook.result.current.save(); });
    expect(saves).toHaveLength(1);
  });
  it('coalesces edits made during a save into one follow-up from the confirmed revision', async () => {
    const hook = await autosaving();
    edit(hook, graph(1, 2, 3)); edit(hook, graph(1, 2, 3, 4)); wait(60_000);
    expect(saves).toHaveLength(1);
    expect(JSON.stringify(saves[0].request)).toBe(saves[0].body);
    expect(saves[0].request.snapshot).toEqual(graph(1, 2));
    await confirm(0);
    expect(hook.result.current).toMatchObject({ saved: false, unsafe: true });
    wait(1499); expect(saves).toHaveLength(1);
    wait(1);
    expect(saves[1].request).toMatchObject({ expectedRevision: 2, snapshot: graph(1, 2, 3, 4) });
    expect(saves[1].request.operationId).not.toBe(saves[0].request.operationId);
    await confirm(1); wait(60_000);
    expect(saves).toHaveLength(2);
  });
  it('schedules nothing more when the draft equals the confirmed baseline', async () => {
    const hook = await autosaving();
    edit(hook, graph(1, 2, 3)); edit(hook, graph(1, 2));
    await confirm(0); wait(60_000);
    expect(saves).toHaveLength(1);
  });
  it('saves a return to the previous baseline made during a save', async () => {
    const hook = await autosaving();
    edit(hook, graph(1)); await confirm(0); wait();
    expect(saves[1].request).toMatchObject({ expectedRevision: 2, snapshot: graph(1) });
  });
  it('shows automatic success for three seconds only while nothing newer is dirty', async () => {
    const hook = await autosaving();
    expect(hook.result.current.saved).toBe(false);
    await confirm(0);
    expect(hook.result.current).toMatchObject({ saved: true, savedAutomatically: true, unsafe: false });
    wait(SAVED_FEEDBACK_MS - 1); expect(hook.result.current.saved).toBe(true);
    wait(1); expect(hook.result.current.saved).toBe(false);
    edit(hook, graph(1)); wait(); await confirm(1);
    edit(hook, graph(1, 5)); expect(hook.result.current.saved).toBe(false);
  });
  it('is not dismissed early by an older feedback timer that outlived its cancellation', async () => {
    const hook = await ready();
    jest.spyOn(global, 'clearTimeout').mockImplementation(() => undefined);
    edit(hook, graph(1, 2)); act(() => hook.result.current.save()); await confirm(0);
    wait(1000);
    edit(hook, graph(1, 3)); act(() => hook.result.current.save()); await confirm(1);
    wait(SAVED_FEEDBACK_MS - 1000);
    expect(hook.result.current.saved).toBe(true);
  });
  it.each<DiagramErrorCode>(['UNAVAILABLE', 'DIAGRAM_UNAVAILABLE', 'ACCESS_UNAVAILABLE'])('never retries by itself after %s', async code => {
    const hook = await autosaving();
    await fail(0, code);
    edit(hook, graph(1, 2, 3)); wait(10 * 60_000);
    hook.rerender({ ...owner, access: 'loading' }); hook.rerender(owner); wait(60_000);
    expect(saves).toHaveLength(1);
    expect(hook.result.current).toMatchObject({ status: 'unknown', saved: false, unsafe: true });
  });
  it.each([['automatic', true], ['manual', false]])('keeps the %s origin and exact request through a retry, then continues', async (_name, auto) => {
    const hook = await ready();
    edit(hook, graph(1, 2));
    if (auto) wait(); else act(() => hook.result.current.save());
    await fail(0, 'UNAVAILABLE');
    act(() => hook.result.current.retrySave());
    expect(saves[1].body).toBe(saves[0].body);
    await settle(() => saves[1].resolve(receipt(1)));
    expect(hook.result.current).toMatchObject({ saved: true, savedAutomatically: auto });
    edit(hook, graph(1, 2, 3)); wait();
    expect(saves[2].request.expectedRevision).toBe(2);
  });
  it('autosaves the newer draft after a confirmed retry', async () => {
    const hook = await autosaving();
    await fail(0, 'UNAVAILABLE'); edit(hook, graph(1, 2, 3));
    act(() => hook.result.current.retrySave());
    await settle(() => saves[1].resolve(receipt(1)));
    expect(hook.result.current.saved).toBe(false);
    wait();
    expect(saves[2].request).toMatchObject({ expectedRevision: 2, snapshot: graph(1, 2, 3) });
  });
  it('counts the receipt window from the original operation', async () => {
    const hook = await autosaving();
    await fail(0, 'UNAVAILABLE'); wait(23 * 60 * 60 * 1000);
    act(() => hook.result.current.retrySave()); await fail(1, 'UNAVAILABLE');
    wait(60 * 60 * 1000);
    act(() => hook.result.current.retrySave()); wait(60_000);
    expect(saves).toHaveLength(2);
    expect(hook.result.current.status).toBe('unconfirmed');
  });
  it('stays blocked after a conflict until a reload succeeds, then schedules from the new revision', async () => {
    const hook = await autosaving();
    await fail(0, 'REVISION_CONFLICT');
    edit(hook, graph(1, 2, 3)); wait(60_000);
    act(() => { void hook.result.current.load(); }); wait(60_000);
    await settle(() => loads[1].reject(new DiagramApiError('UNAVAILABLE'))); wait(60_000);
    expect(saves).toHaveLength(1);
    expect(hook.result.current).toMatchObject({ status: 'conflict', draft: graph(1, 2, 3) });
    act(() => { void hook.result.current.load(); });
    await settle(() => loads[2].resolve(loaded(graph(9), 7))); wait(60_000);
    expect(saves).toHaveLength(1);
    edit(hook, graph(9, 10)); wait();
    expect(saves[1].request.expectedRevision).toBe(7);
  });
  it('cancels a pending save when an explicit reload starts and replaces the draft', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); act(() => { void hook.result.current.load(); }); wait(60_000);
    await settle(() => loads[1].resolve(loaded(graph(9), 7))); wait(60_000);
    expect(saves).toHaveLength(0);
  });
  it.each<DiagramErrorCode>(['VALIDATION_ERROR', 'PAYLOAD_TOO_LARGE'])('never loops on content rejected with %s', async code => {
    const hook = await autosaving();
    await fail(0, code); wait(60_000);
    hook.rerender({ ...owner, access: 'loading' }); hook.rerender(owner); wait(60_000);
    expect(saves).toHaveLength(1);
    edit(hook, graph(1, 3)); edit(hook, graph(1, 2)); wait(60_000); // Back to exactly the rejected content.
    expect(saves).toHaveLength(1);
    act(() => hook.result.current.save()); expect(saves).toHaveLength(2); // Explicit.
    await fail(1, code);
    edit(hook, graph(1, 3)); wait();
    expect(saves).toHaveLength(3);
  });
  it('does not resend a refused save just because access was verified again', async () => {
    const hook = await autosaving();
    await fail(0, 'FORBIDDEN');
    hook.rerender({ ...owner, access: 'loading' }); hook.rerender(owner); wait(60_000);
    expect(saves).toHaveLength(1);
    expect(hook.result.current).toMatchObject({ editable: true, canSave: true });
    edit(hook, graph(1, 2, 3)); wait();
    expect(saves).toHaveLength(2);
  });
  it.each<[string, Partial<Props>]>([['revalidation', { access: 'loading' }], ['an access failure', { access: 'error', role: null }], ['a confirmation', { paused: true }]])('pauses during %s and resumes with a fresh interval', async (_name, during) => {
    const hook = await ready();
    edit(hook, graph(1, 2)); wait(1000);
    hook.rerender({ ...owner, ...during }); wait(60_000);
    expect(saves).toHaveLength(0);
    hook.rerender(owner); wait(1499); expect(saves).toHaveLength(0);
    wait(1); expect(saves).toHaveLength(1);
  });
  it('admits no edit and no save for an abandoned workspace, also after a verified access, until the scope is replaced', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); act(() => hook.result.current.abandon()); wait(60_000);
    edit(hook, graph(1, 3)); wait(60_000);
    // Given up: the edit is refused, and leaving needs no further question.
    expect(hook.result.current).toMatchObject({ draft: graph(1, 2), editable: false, canSave: false, unsafe: false });
    act(() => hook.result.current.save());
    hook.rerender({ ...owner, access: 'loading' }); hook.rerender(owner); wait(60_000);
    expect(saves).toHaveLength(0);
    hook.rerender({ ...owner, base: 'u1:s1:B', projectId: 'B' }); hook.rerender(owner);
    await settle(() => loads[loads.length - 1].resolve(loaded(graph(1))));
    edit(hook, graph(1, 4)); wait();
    expect(saves).toHaveLength(1);
    expect(saves[0].request.snapshot).toEqual(graph(1, 4));
  });
  it('undoes its own departure after a role change, and nothing after a later departure', async () => {
    const hook = await ready();
    let undo: () => void = () => undefined;
    act(() => { undo = hook.result.current.abandon(); });
    hook.rerender({ ...owner, role: 'EDITOR' });
    act(() => undo());
    await settle(() => loads[loads.length - 1].resolve(loaded(graph(1))));
    expect(hook.result.current.editable).toBe(true);
    act(() => { hook.result.current.abandon(); });
    act(() => undo());
    expect(hook.result.current.departing).toBe(true);
  });
  it('does not retry an unresolved save of an abandoned workspace', async () => {
    const hook = await autosaving();
    await fail(0, 'UNAVAILABLE');
    act(() => hook.result.current.abandon());
    act(() => hook.result.current.retrySave());
    expect(saves).toHaveLength(1);
  });
  const departures: [string, Props[]][] = [
    ['a downgrade', [{ ...owner, role: 'VIEWER' }]], ['a revocation', [{ ...owner, role: null, access: 'unavailable' }]],
    ['another project', [{ ...owner, base: 'u1:s1:B', projectId: 'B' }]], ['A to B to A', [{ ...owner, base: 'u1:s1:B', projectId: 'B' }, owner]],
    ['another session', [{ ...owner, base: 'u1:s2:A' }]], ['another account', [{ ...owner, base: 'u2:s3:A' }]], ['sign-out', [{ ...owner, base: '' }]],
  ];
  it.each(departures)('drops the schedule on %s, also when the timer cannot be cancelled', async (_name, steps) => {
    const hook = await ready();
    jest.spyOn(global, 'clearTimeout').mockImplementation(() => undefined);
    edit(hook, graph(1, 2));
    const stale = hook.result.current;
    for (const props of steps) {
      hook.rerender(props);
      if (loads[loads.length - 1] && hook.result.current.phase === 'loading') await settle(() => loads[loads.length - 1].resolve(loaded(graph(7))));
    }
    // A dirty graph in the new workspace, so a stale handler would have something to send.
    edit(hook, graph(7, 8));
    act(() => { stale.save(); stale.retrySave(); });
    expect(saves).toHaveLength(0);
    hook.rerender({ ...steps[steps.length - 1], paused: true }); wait(60_000);
    expect(saves).toHaveLength(0);
  });
  it('ignores a superseded debounce that outlived its cancellation', async () => {
    const hook = await ready();
    jest.spyOn(global, 'clearTimeout').mockImplementation(() => undefined);
    edit(hook, graph(1, 2)); wait(1000); edit(hook, graph(1, 3)); wait(500);
    expect(saves).toHaveLength(0);
    wait(1000); expect(saves).toHaveLength(1);
  });
  it.each<[string, Props]>([['a downgrade', downgraded], ['a revocation', revoked], ['an access failure', failed], ['revalidation', revalidating]])('does not fire while %s is rendered but not committed', async (_name, next) => {
    const { hook, render } = mountUncommitted(next);
    await settle(() => loads[0].resolve(loaded(graph(1))));
    edit(hook as unknown as Hook, graph(1, 2));
    render(); wait(60_000);
    expect(saves).toHaveLength(0);
  });
  it('cancels on unmount', async () => {
    const hook = await ready();
    edit(hook, graph(1, 2)); hook.unmount(); wait(60_000);
    expect(saves).toHaveLength(0);
  });
});

it('V2.03C: 409 LEGACY_READ_ONLY (the project is edited on the canvas now) makes the editor read only and sends nothing more', async () => {
  jest.useFakeTimers();
  const hook = await saving();
  await fail(0, 'LEGACY_READ_ONLY');
  expect(hook.result.current).toMatchObject({ status: 'moved', editable: false, canSave: false, unsafe: false, draft: graph(1), canMutateHistory: false, canRestore: false });
  edit(hook, graph(1, 3)); act(() => hook.result.current.save()); act(() => hook.result.current.retrySave());
  await act(async () => { await jest.advanceTimersByTimeAsync(10 * AUTOSAVE_DELAY_MS); });
  expect(saves).toHaveLength(1);
  expect(revalidateAccess).not.toHaveBeenCalled();
});
