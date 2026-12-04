'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Edge } from '@xyflow/react';
import { DiagramApiError, type DiagramApi } from './diagram-api';
import { SCHEMA_VERSION, isSavable, snapshotKey, toSnapshot, type FlowNode, type SaveRequest, type Snapshot } from './diagram-mapper';
import type { AccessRole } from './projects-api';

export const SAVED_FEEDBACK_MS = 3000;
/** Quiet time after the last logical edit before an automatic save. Continuous editing postpones it. */
export const AUTOSAVE_DELAY_MS = 1500;
/** The server honours a receipt for 24 hours; after that a retry proves nothing, so the user has to reconcile. */
const RECEIPT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * unknown: the submitted operation may or may not be committed; only that exact operation may be sent again.
 * conflict and unconfirmed: that operation is over; nothing is saved until the user reloads.
 * rejected: the service refused the content; the draft can be changed and saved again.
 */
type SaveStatus = 'idle' | 'saving' | 'unknown' | 'conflict' | 'unconfirmed' | 'rejected';
/** auto is the save's origin; a retry keeps it. */
interface Operation { request: SaveRequest; startedAt: number; uncertain: boolean; auto: boolean }
interface State {
  /** identity:project:role this state belongs to; '' when there is none. */
  scope: string;
  /** denied: the service answered that this project does not exist for the caller. Final for this scope. */
  phase: 'loading' | 'load-error' | 'denied' | 'ready';
  revision: number;
  /** Last server-confirmed snapshot. The editable graph lives in the canvas; draft is its latest logical snapshot. */
  baseline: Snapshot;
  draft: Snapshot;
  dragging: boolean;
  /** Changes whenever the canvas must be rebuilt from draft. */
  epoch: number;
  status: SaveStatus;
  operation: Operation | null;
  saved: boolean;
  savedAutomatically: boolean;
  /** Key of content the service refused. Autosave never sends exactly that again; the Save button still can. */
  refused: string;
  /** A navigation away from this workspace has started. Nothing more is edited or sent from it until its scope is replaced. */
  abandoned: boolean;
  suspended: boolean;
  reload: 'idle' | 'loading' | 'failed';
}
const EMPTY: Snapshot = { nodes: [], edges: [] };
const initial: State = { scope: '', phase: 'loading', revision: 0, baseline: EMPTY, draft: EMPTY, dragging: false, epoch: 0, status: 'idle', operation: null, saved: false, savedAutomatically: false, refused: '', abandoned: false, suspended: false, reload: 'idle' };

interface Options {
  /** identity:project, or '' when persistence is off or nothing is selected. */
  base: string;
  projectId: string | null;
  role: AccessRole | null;
  access: 'loading' | 'loaded' | 'unavailable' | 'error';
  api: () => DiagramApi;
  /** A discard or destructive confirmation is open: no new automatic save starts. */
  paused?: boolean;
  onUnauthorized: () => void;
  revalidateAccess: () => void;
}

export function useDiagram(options: Options) {
  const { base, role, access } = options;
  const current = useRef(options); current.current = options;
  /**
   * Committed callbacks only. While a navigation is pending the latest render is the next page's: a late answer for the
   * workspace on screen must revalidate that workspace, or it would wait for access without anything asking for it.
   */
  const callbacks = useRef(options);
  useLayoutEffect(() => { callbacks.current = options; });
  const [state, setState] = useState(initial);
  const model = useRef(initial);
  const update = useCallback((patch: Partial<State>) => {
    model.current = { ...model.current, ...patch };
    setState(model.current);
  }, []);
  /** Increases on every scope change and never repeats, so A to B to A cannot revive an old answer. */
  const generation = useRef(0);
  const loadRequest = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  /** The scope a pending navigation is leaving, or ''. A role or access change meanwhile starts a new scope that is leaving too. */
  const leaving = useRef('');

  const clear = useCallback((patch: Partial<State> = {}) => {
    generation.current++;
    loadRequest.current?.abort(); loadRequest.current = null;
    saveRequest.current?.abort(); saveRequest.current = null;
    update({ ...initial, epoch: model.current.epoch + 1, ...patch });
  }, [update]);

  /**
   * The answer still belongs to the access it was requested under: same generation, identity, project and role. It reads the
   * latest render, so it also holds for a render whose effects have not run yet.
   */
  const isLive = (started: number, scope: string) => {
    const { base, role, access } = current.current;
    return generation.current === started && access !== 'unavailable' && scope.startsWith(`${base}:`) && (!role || scope === `${base}:${role}`);
  };
  /** Access is verified right now for the scope the model holds. Reads refs, so a handler of an earlier render cannot act on it. */
  const authorized = () => {
    const { base, role, access } = current.current;
    return !!base && !!role && access === 'loaded' && !model.current.suspended && model.current.scope === `${base}:${role}`;
  };
  const mayWrite = () => authorized() && current.current.role !== 'VIEWER' && model.current.reload !== 'loading' && !model.current.abandoned;

  /** Answers about the caller rather than the diagram. Returns true when the state was replaced. */
  const accessFailure = (code: string) => {
    if (code === 'UNAUTHORIZED') { clear(); callbacks.current.onUnauthorized(); return true; }
    if (code === 'PROJECT_NOT_FOUND') { clear({ scope: model.current.scope, phase: 'denied' }); callbacks.current.revalidateAccess(); return true; }
    if (code === 'FORBIDDEN' || code === 'ACCESS_UNAVAILABLE') { update({ suspended: true }); callbacks.current.revalidateAccess(); }
    return false;
  };

  const load = async (): Promise<boolean> => {
    const { projectId, api } = current.current;
    if (!projectId || loadRequest.current || !authorized() || model.current.phase === 'denied') return false;
    const started = generation.current, scope = model.current.scope;
    const controller = new AbortController(); loadRequest.current = controller;
    const replacing = model.current.phase === 'ready';
    // While a navigation is pending the latest render is the next page's, so only the generation can tell. Loads only: nothing is written.
    const wanted = () => leaving.current ? generation.current === started : isLive(started, scope);
    update(replacing ? { reload: 'loading', saved: false } : { phase: 'loading' });
    try {
      const { revision, snapshot } = await api().load(projectId, controller.signal);
      if (controller.signal.aborted || !wanted() || (!leaving.current && current.current.access === 'error')) return false;
      update({ phase: 'ready', revision, baseline: snapshot, draft: snapshot, dragging: false, epoch: model.current.epoch + 1, status: 'idle', operation: null, saved: false, refused: '', reload: 'idle' });
      return true;
    } catch (error) {
      if (controller.signal.aborted || !wanted() || (!leaving.current && current.current.access === 'error')) return false;
      if (!accessFailure(error instanceof DiagramApiError ? error.code : 'UNAVAILABLE')) update(replacing ? { reload: 'failed' } : { phase: 'load-error' });
      return false;
    } finally { if (loadRequest.current === controller) loadRequest.current = null; }
  };

  const loadRef = useRef(load); loadRef.current = load;
  const [rejoined, setRejoined] = useState(0);

  const send = async (operation: Operation) => {
    const { projectId, api } = current.current;
    if (!projectId || saveRequest.current) return;
    const started = generation.current, scope = model.current.scope;
    const controller = new AbortController(); saveRequest.current = controller;
    update({ status: 'saving', operation, saved: false });
    try {
      const receipt = await api().save(projectId, operation.request, controller.signal);
      if (!isLive(started, scope)) return;
      // Only the submitted snapshot is confirmed; edits made meanwhile stay dirty.
      const baseline = operation.request.snapshot;
      const clean = !model.current.dragging && snapshotKey(baseline) === snapshotKey(model.current.draft);
      update({ status: 'idle', operation: null, revision: receipt.revision, baseline, saved: clean, savedAutomatically: operation.auto, refused: '' });
    } catch (error) {
      if (!isLive(started, scope)) return;
      const code = error instanceof DiagramApiError ? error.code : 'UNAVAILABLE';
      if (accessFailure(code)) return;
      if (code === 'REVISION_CONFLICT') update({ status: 'conflict', operation: null });
      else if (code === 'IDEMPOTENCY_KEY_REUSED') update({ status: 'unconfirmed', operation: null });
      // Refused before anything was written. After an uncertain attempt that says nothing about the earlier one.
      // A verified access afterwards does not send it again by itself.
      else if (!operation.uncertain && code === 'FORBIDDEN') update({ status: 'idle', operation: null, refused: snapshotKey(model.current.draft) });
      else if (!operation.uncertain && (code === 'VALIDATION_ERROR' || code === 'PAYLOAD_TOO_LARGE')) update({ status: 'rejected', operation: null, refused: snapshotKey(operation.request.snapshot) });
      else update({ status: 'unknown', operation: { ...operation, uncertain: true } });
    } finally { if (saveRequest.current === controller) saveRequest.current = null; }
  };

  // Layout effects: obsolete work is cancelled within the commit that changes access, before any late answer can run.
  useLayoutEffect(() => {
    // Committed base: the navigation arrived, or the identity changed.
    if (!leaving.current.startsWith(`${base}:`)) leaving.current = '';
    if (!base || access === 'unavailable') { if (model.current.scope) clear(); return; }
    if (model.current.scope && !model.current.scope.startsWith(`${base}:`)) clear();
    if (access === 'error') {
      // Nothing is rendered now. The draft stays in memory, so the same role continues once access is verified again.
      loadRequest.current?.abort(); loadRequest.current = null;
      if (model.current.reload === 'loading') update({ reload: 'failed' });
      return;
    }
    if (access !== 'loaded' || !role) return;
    const scope = `${base}:${role}`;
    if (model.current.scope !== scope) clear({ scope, abandoned: !!leaving.current });
    else if (model.current.suspended) update({ suspended: false });
    if (model.current.phase === 'loading') void loadRef.current();
  }, [base, role, access, rejoined, clear, update]);
  useLayoutEffect(() => () => {
    generation.current++;
    loadRequest.current?.abort(); loadRequest.current = null;
    saveRequest.current?.abort(); saveRequest.current = null;
    model.current = initial;
  }, []);

  // A stale state is never shown, not even for the render before the effect above clears it.
  const visible = base && access !== 'unavailable' && state.scope.startsWith(`${base}:`) && (!role || state.scope === `${base}:${role}`) ? state : initial;
  const ready = visible.phase === 'ready';
  const dirty = ready && snapshotKey(visible.draft) !== snapshotKey(visible.baseline);
  const invalid = dirty && !isSavable({ operationId: '00000000-0000-4000-8000-000000000000', expectedRevision: visible.revision, schemaVersion: SCHEMA_VERSION, snapshot: visible.draft });
  const editable = ready && !visible.suspended && visible.reload !== 'loading' && !visible.abandoned && access === 'loaded' && (role === 'OWNER' || role === 'EDITOR');
  const unsettled = ['saving', 'unknown', 'conflict', 'unconfirmed'].includes(visible.status);
  const canSave = editable && dirty && !invalid && !visible.dragging && !unsettled;
  /** Leaving now would lose edits or an unresolved save. Once the workspace is given up, that was already accepted. */
  const unsafe = ready && !visible.abandoned && (dirty || visible.dragging || unsettled);
  /** The scope lifecycle of this render. Handlers and timers created by it never act on a later one. */
  const lifecycle = generation.current;

  /** The only way a new operation starts, for the button and the timer alike. Decides on the model and the latest access. */
  const admit = (auto: boolean) => {
    if (generation.current !== lifecycle || !mayWrite() || saveRequest.current) return;
    const { status, draft, baseline, revision, dragging, phase, refused } = model.current;
    if (phase !== 'ready' || dragging || (status !== 'idle' && status !== 'rejected') || snapshotKey(draft) === snapshotKey(baseline)) return;
    if (auto && (current.current.paused || snapshotKey(draft) === refused)) return;
    const request: SaveRequest = { operationId: crypto.randomUUID(), expectedRevision: revision, schemaVersion: SCHEMA_VERSION, snapshot: draft };
    if (isSavable(request)) void send({ request, startedAt: Date.now(), uncertain: false, auto });
  };
  const admitRef = useRef(admit); admitRef.current = admit;

  // Trailing debounce. Any change of draft or eligibility drops the pending timer; becoming eligible starts a full new one.
  const scheduled = useRef(0);
  const armed = canSave && !options.paused && snapshotKey(visible.draft) !== visible.refused;
  useLayoutEffect(() => {
    if (!armed) return;
    const ticket = ++scheduled.current, draft = model.current.draft;
    const timer = setTimeout(() => {
      // Checked again here, so a timer that outlived its cancellation does nothing.
      if (ticket === scheduled.current && lifecycle === generation.current && draft === model.current.draft) admitRef.current(true);
    }, AUTOSAVE_DELAY_MS);
    return () => { scheduled.current++; clearTimeout(timer); };
  }, [armed, visible.draft, lifecycle]);

  useEffect(() => {
    if (!visible.saved) return;
    const timer = setTimeout(() => { if (lifecycle === generation.current && model.current.revision === visible.revision) update({ saved: false }); }, SAVED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [visible.saved, visible.revision, lifecycle, update]);
  useEffect(() => {
    if (!unsafe) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsafe]);

  /** Called by the canvas for every graph change; an active drag is not a logical change yet. */
  const edit = useCallback((epoch: number, nodes: readonly FlowNode[], edges: readonly Edge[]) => {
    const { phase, epoch: active, draft, baseline, dragging, status, abandoned } = model.current;
    if (phase !== 'ready' || epoch !== active || abandoned) return;
    if (nodes.some(node => node.dragging)) { if (!dragging) update({ dragging: true, saved: false }); return; }
    const next = toSnapshot(nodes, edges);
    const key = snapshotKey(next);
    if (key === snapshotKey(draft)) { if (dragging) update({ dragging: false }); return; }
    const clean = key === snapshotKey(baseline);
    update({ draft: next, dragging: false, saved: false, ...(clean && status === 'rejected' ? { status: 'idle' } : {}) });
  }, [update]);

  // The model, not the render, decides: a second click in the same frame finds the request already started.
  const save = () => { if (canSave) admit(false); };
  const retrySave = () => {
    const { status, operation } = model.current;
    if (generation.current !== lifecycle || !mayWrite() || saveRequest.current || status !== 'unknown' || !operation) return;
    if (Date.now() - operation.startedAt >= RECEIPT_WINDOW_MS) update({ status: 'unconfirmed', operation: null });
    else void send(operation);
  };

  /** Called when a navigation away starts: while it loads, the workspace takes no edits and sends nothing, so nothing is silently lost or saved. */
  const abandon = () => { if (generation.current === lifecycle && model.current.scope) { leaving.current = model.current.scope; update({ abandoned: true }); } };
  /** The user came back before that navigation completed: a new lifecycle with the stored diagram, never a draft they gave up. */
  const rejoin = () => {
    if (generation.current !== lifecycle || !model.current.abandoned) return;
    leaving.current = '';
    clear({ scope: model.current.scope });
    // Loaded by the effect above: while a navigation is pending, the refs may describe a workspace that is rendered but not shown.
    setRejoined(count => count + 1);
  };

  return {
    phase: visible.phase, epoch: visible.epoch, draft: visible.draft, status: visible.status, saved: visible.saved && !dirty, savedAutomatically: visible.savedAutomatically,
    reload: visible.reload, scope: visible.scope, departing: visible.abandoned, editable, invalid, canSave, unsafe,
    edit, save, retrySave, abandon, rejoin, lifecycle,
    /** Also used for "Reload latest": a loaded graph is only replaced once the new one has arrived. */
    load,
  } as const;
}
