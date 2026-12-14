'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Edge } from '@xyflow/react';
import { DiagramApiError, type DiagramApi, type VersionDetail, type VersionMetadata } from './diagram-api';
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
 * moved: the project is edited on the canvas now (409 LEGACY_READ_ONLY): read only, nothing more is sent (spec: read only at cutover).
 */
type SaveStatus = 'idle' | 'saving' | 'unknown' | 'conflict' | 'unconfirmed' | 'rejected' | 'stale' | 'moved';
/** 13.06. One checkpoint or restore operation, kept unchanged for an explicit retry while its outcome is unknown. */
export interface HistoryOperation { kind: 'create' | 'restore'; operationId: string; expectedRevision: number; name: string; versionId: string; versionNumber: number; startedAt: number; state: 'sending' | 'unknown' }
/** Feedback about the last history operation; separate from what the diagram now holds. */
export type HistoryOutcome = 'created' | 'restored' | 'restored-newer' | 'limit' | 'not-saved' | 'version-missing' | 'refused' | 'reused';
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
  history: { phase: 'idle' | 'loading' | 'ready' | 'error'; versions: VersionMetadata[] };
  /** Read-only historical content, never the editable draft. */
  preview: { versionId: string; phase: 'loading' | 'ready' | 'error'; version: VersionDetail | null } | null;
  historyOperation: HistoryOperation | null;
  outcome: HistoryOutcome | null;
}
const EMPTY: Snapshot = { nodes: [], edges: [] };
const initial: State = { scope: '', phase: 'loading', revision: 0, baseline: EMPTY, draft: EMPTY, dragging: false, epoch: 0, status: 'idle', operation: null, saved: false, savedAutomatically: false, refused: '', abandoned: false, suspended: false, reload: 'idle', history: { phase: 'idle', versions: [] }, preview: null, historyOperation: null, outcome: null };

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
  /** 13.06: list, preview and history mutation requests of this scope. */
  const historyRequests = useRef(new Set<AbortController>());
  const historyMutation = useRef<AbortController | null>(null);
  const abortHistory = () => { historyRequests.current.forEach(c => c.abort()); historyRequests.current.clear(); historyMutation.current?.abort(); historyMutation.current = null; };
  /** The scope a pending navigation is leaving, or ''. A role or access change meanwhile starts a new scope that is leaving too. */
  const leaving = useRef('');
  /** Increases with every departure, so the undo of an earlier one never touches a later one. */
  const departures = useRef(0);

  const clear = useCallback((patch: Partial<State> = {}) => {
    generation.current++;
    loadRequest.current?.abort(); loadRequest.current = null;
    saveRequest.current?.abort(); saveRequest.current = null;
    abortHistory();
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
      update({ phase: 'ready', revision, baseline: snapshot, draft: snapshot, dragging: false, epoch: model.current.epoch + 1, status: 'idle', operation: null, saved: false, refused: '', reload: 'idle', preview: null });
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
      // The refused draft can never be saved here: show the stored diagram, read only.
      if (code === 'LEGACY_READ_ONLY') update({ status: 'moved', operation: null, draft: model.current.baseline, dragging: false, epoch: model.current.epoch + 1 });
      else if (code === 'REVISION_CONFLICT') update({ status: 'conflict', operation: null });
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
    abortHistory();
    model.current = initial;
  }, []);

  // A stale state is never shown, not even for the render before the effect above clears it.
  const visible = base && access !== 'unavailable' && state.scope.startsWith(`${base}:`) && (!role || state.scope === `${base}:${role}`) ? state : initial;
  const ready = visible.phase === 'ready';
  const dirty = ready && snapshotKey(visible.draft) !== snapshotKey(visible.baseline);
  const invalid = dirty && !isSavable({ operationId: '00000000-0000-4000-8000-000000000000', expectedRevision: visible.revision, schemaVersion: SCHEMA_VERSION, snapshot: visible.draft });
  // 'stale': a confirmed restore whose result could not be loaded stays read-only until Reload latest succeeds (R6).
  const editable = ready && !visible.suspended && visible.reload !== 'loading' && !visible.abandoned && !visible.preview && !visible.historyOperation && visible.status !== 'stale' && visible.status !== 'moved' && access === 'loaded' && (role === 'OWNER' || role === 'EDITOR');
  const unsettled = ['saving', 'unknown', 'conflict', 'unconfirmed', 'stale'].includes(visible.status);
  const canSave = editable && dirty && !invalid && !visible.dragging && !unsettled;
  /** The live graph is server-confirmed and nothing about it is pending: the only state history may act from. */
  const settled = ready && !dirty && !visible.dragging && visible.status === 'idle' && visible.reload === 'idle' && !visible.suspended && !visible.abandoned && access === 'loaded';
  const writer = role === 'OWNER' || role === 'EDITOR';
  /** Leaving now would lose edits or an unresolved save. Once the workspace is given up, that was already accepted. */
  const unsafe = ready && !visible.abandoned && (dirty || visible.dragging || unsettled || !!visible.historyOperation);
  /** The scope lifecycle of this render. Handlers and timers created by it never act on a later one. */
  const lifecycle = generation.current;

  /** The only way a new operation starts, for the button and the timer alike. Decides on the model and the latest access. */
  const admit = (auto: boolean) => {
    if (generation.current !== lifecycle || !mayWrite() || saveRequest.current || historyMutation.current) return;
    const { status, draft, baseline, revision, dragging, phase, refused, preview, historyOperation } = model.current;
    if (preview || historyOperation) return;
    if (phase !== 'ready' || dragging || (status !== 'idle' && status !== 'rejected') || snapshotKey(draft) === snapshotKey(baseline)) return;
    if (auto && (current.current.paused || snapshotKey(draft) === refused)) return;
    const request: SaveRequest = { operationId: crypto.randomUUID(), expectedRevision: revision, schemaVersion: SCHEMA_VERSION, snapshot: draft };
    if (isSavable(request)) void send({ request, startedAt: Date.now(), uncertain: false, auto });
  };
  const admitRef = useRef(admit); admitRef.current = admit;

  // Trailing debounce. Any change of draft or eligibility drops the pending timer; becoming eligible starts a full new one.
  const scheduled = useRef(0);
  const armed = canSave && !options.paused && !visible.preview && !visible.historyOperation && snapshotKey(visible.draft) !== visible.refused;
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

  const restart = () => {
    if (!model.current.abandoned) return;
    leaving.current = '';
    clear({ scope: model.current.scope });
    // Loaded by the effect above: while a navigation is pending, the refs may describe a workspace that is rendered but not shown.
    setRejoined(count => count + 1);
  };
  /** The user came back before that navigation completed: a new lifecycle with the stored diagram, never a draft they gave up. */
  const rejoin = () => { if (generation.current === lifecycle) restart(); };
  /**
   * Called when a navigation away starts: while it loads, the workspace takes no edits and sends nothing, so nothing is silently lost or saved.
   * Returns the undo for a navigation that failed. It acts on this departure only, also after a role change meanwhile.
   */
  const abandon = () => {
    if (generation.current !== lifecycle || !model.current.scope) return () => undefined;
    const departure = ++departures.current;
    leaving.current = model.current.scope;
    update({ abandoned: true });
    return () => { if (departures.current === departure) restart(); };
  };

  // ---- 13.06 version history ----
  /** Model-level twin of `settled`, read at the moment of the action rather than from the render. */
  const settledNow = () => {
    const m = model.current;
    return authorized() && m.phase === 'ready' && !m.dragging && m.status === 'idle' && m.reload === 'idle' && !m.abandoned &&
      snapshotKey(m.draft) === snapshotKey(m.baseline) && !saveRequest.current && !historyMutation.current;
  };
  /** Starts a read for this lifecycle; its answer is dropped once the scope changes. */
  const read = async <T,>(work: (api: DiagramApi, projectId: string, signal: AbortSignal) => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; code: string } | null> => {
    const { projectId, api } = current.current;
    if (!projectId || generation.current !== lifecycle || !authorized()) return null;
    const started = generation.current, scope = model.current.scope;
    const controller = new AbortController(); historyRequests.current.add(controller);
    try {
      const value = await work(api(), projectId, controller.signal);
      return controller.signal.aborted || !isLive(started, scope) ? null : { ok: true, value };
    } catch (error) {
      if (controller.signal.aborted || !isLive(started, scope)) return null;
      const code = error instanceof DiagramApiError ? error.code : 'UNAVAILABLE';
      return accessFailure(code) ? null : { ok: false, code };
    } finally { historyRequests.current.delete(controller); }
  };
  // Admission and the dropped-answer reset both belong to this lifecycle: a callback of an earlier scope never touches a later one's request.
  const loadHistory = async () => {
    if (generation.current !== lifecycle || model.current.history.phase === 'loading') return;
    update({ history: { ...model.current.history, phase: 'loading' } });
    const result = await read((api, id, signal) => api.listVersions(id, signal));
    if (result) update({ history: result.ok ? { phase: 'ready', versions: result.value } : { ...model.current.history, phase: 'error' } });
    else if (generation.current === lifecycle) { const { history } = model.current; if (history.phase === 'loading') update({ history: { ...history, phase: history.versions.length ? 'ready' : 'idle' } }); }
  };
  /** Opens a separately loaded read-only version. Only from a settled live graph of this lifecycle; nothing of it reaches the draft. */
  const openPreview = async (versionId: string) => {
    if (generation.current !== lifecycle || !settledNow() || model.current.historyOperation) return;
    update({ preview: { versionId, phase: 'loading', version: null }, epoch: model.current.epoch + 1 });
    const result = await read((api, id, signal) => api.getVersion(id, versionId, signal));
    if (!result || model.current.preview?.versionId !== versionId) return;
    if (result.ok) update({ preview: { versionId, phase: 'ready', version: result.value } });
    else if (result.code === 'VERSION_NOT_FOUND') { update({ preview: null, epoch: model.current.epoch + 1, outcome: 'version-missing' }); void loadHistory(); }
    else update({ preview: { versionId, phase: 'error', version: null } });
  };
  /** Back to current: never writes; the canvas is rebuilt from the unchanged live draft. */
  const closePreview = () => { if (generation.current === lifecycle && model.current.preview) update({ preview: null, epoch: model.current.epoch + 1 }); };

  const sendHistory = async (operation: HistoryOperation) => {
    const { projectId, api } = current.current;
    if (!projectId || historyMutation.current || saveRequest.current) return;
    const started = generation.current, scope = model.current.scope;
    const controller = new AbortController(); historyMutation.current = controller;
    update({ historyOperation: { ...operation, state: 'sending' }, outcome: null, saved: false });
    try {
      if (operation.kind === 'create') {
        await api().createVersion(projectId, { operationId: operation.operationId, expectedRevision: operation.expectedRevision, name: operation.name }, controller.signal);
        if (!isLive(started, scope)) return;
        update({ historyOperation: null, outcome: 'created' });
        historyMutation.current = null;
        void loadHistory();
      } else {
        const receipt = await api().restoreVersion(projectId, operation.versionId, { operationId: operation.operationId, expectedRevision: operation.expectedRevision }, controller.signal);
        if (!isLive(started, scope)) return;
        // The receipt confirms the restore; the diagram itself comes from a fresh authorized read, never assumed.
        update({ historyOperation: null, preview: null, outcome: 'restored' });
        historyMutation.current = null;
        const loaded = await load();
        if (!isLive(started, scope)) return;
        if (!loaded) update({ status: 'stale' });
        else if (model.current.revision !== receipt.revision) update({ outcome: 'restored-newer' });
      }
    } catch (error) {
      if (!isLive(started, scope)) return;
      const code = error instanceof DiagramApiError ? error.code : 'UNAVAILABLE';
      const was = operation.state === 'unknown';
      if (code === 'UNAUTHORIZED' || code === 'PROJECT_NOT_FOUND') { accessFailure(code); return; }
      if ((code === 'FORBIDDEN' || code === 'ACCESS_UNAVAILABLE') && !was) { accessFailure(code); update({ historyOperation: null, outcome: 'refused' }); return; }
      if (code === 'LEGACY_READ_ONLY') update({ historyOperation: null, status: 'moved' });
      else if (code === 'REVISION_CONFLICT') update({ historyOperation: null, status: 'conflict' });
      else if (code === 'VERSION_LIMIT_REACHED') { update({ historyOperation: null, outcome: 'limit' }); void loadHistory(); }
      else if (code === 'DIAGRAM_NOT_SAVED') update({ historyOperation: null, outcome: 'not-saved' });
      else if (code === 'VERSION_NOT_FOUND') { update({ historyOperation: null, preview: null, outcome: 'version-missing' }); void loadHistory(); }
      else if (code === 'IDEMPOTENCY_KEY_REUSED') { update({ historyOperation: null, outcome: 'reused' }); void loadHistory(); }
      else if (!was && (code === 'VALIDATION_ERROR' || code === 'PAYLOAD_TOO_LARGE')) update({ historyOperation: null, outcome: 'refused' });
      // Anything else may have committed: keep the exact operation for an explicit retry or reconciliation.
      else { if (code === 'FORBIDDEN' || code === 'ACCESS_UNAVAILABLE') accessFailure(code); update({ historyOperation: { ...operation, state: 'unknown' } }); }
    } finally { if (historyMutation.current === controller) historyMutation.current = null; }
  };
  /** The one admission for history mutations: settled live graph, writer role, nothing else in flight. */
  const admitHistory = (kind: 'create' | 'restore', name: string, version?: VersionMetadata) => {
    if (generation.current !== lifecycle || !mayWrite() || !settledNow() || model.current.historyOperation) return false;
    if (kind === 'create' && model.current.revision < 1) return false;
    void sendHistory({ kind, operationId: crypto.randomUUID(), expectedRevision: model.current.revision, name, versionId: version?.id ?? '', versionNumber: version?.versionNumber ?? 0, startedAt: Date.now(), state: 'sending' });
    return true;
  };
  const createVersion = (name: string) => admitHistory('create', name);
  const restoreVersion = (version: VersionMetadata) => admitHistory('restore', '', version);
  /** Same immutable operation and creation time; after the receipt window only reconciliation is offered. */
  const retryHistory = () => {
    const operation = model.current.historyOperation;
    if (generation.current !== lifecycle || !mayWrite() || !operation || operation.state !== 'unknown' || historyMutation.current || saveRequest.current) return;
    if (operation.kind === 'restore' && Date.now() - operation.startedAt >= RECEIPT_WINDOW_MS) { update({ historyOperation: null, status: 'unconfirmed' }); return; }
    void sendHistory(operation);
  };
  /** Explicit reconciliation of an unknown creation: read the authorized history. Absence alone proves nothing, so the operation stays retryable. */
  const reconcileHistory = () => { if (generation.current === lifecycle) void loadHistory(); };
  /** Explicit reconciliation of an unknown restore: load what the server has. The operation, its warning and its exact retry
   * stay until that authorized load has established the current snapshot and revision; a failed load stays blocked (R6). */
  const reconcileRestore = async () => {
    const operation = model.current.historyOperation;
    if (generation.current !== lifecycle || !operation || historyMutation.current) return false;
    const loaded = await load();
    if (loaded && model.current.historyOperation === operation) update({ historyOperation: null });
    return loaded;
  };
  const dismissOutcome = () => { if (generation.current === lifecycle) update({ outcome: null }); };

  return {
    history: visible.history, preview: visible.preview, historyOperation: visible.historyOperation, historyOutcome: visible.outcome,
    canPreview: settled && !visible.historyOperation, canMutateHistory: settled && writer && !visible.preview && !visible.historyOperation && visible.revision >= 1 && !visible.abandoned,
    /** Restore is offered from the list and from a read-only preview; never while the live graph is unsettled. */
    canRestore: settled && writer && !visible.historyOperation && visible.revision >= 1 && !visible.abandoned,
    revision: visible.revision, loadHistory, openPreview, closePreview, createVersion, restoreVersion, retryHistory, reconcileHistory, reconcileRestore, dismissOutcome,
    phase: visible.phase, epoch: visible.epoch, draft: visible.draft, status: visible.status, saved: visible.saved && !dirty, savedAutomatically: visible.savedAutomatically,
    reload: visible.reload, scope: visible.scope, departing: visible.abandoned, editable, invalid, canSave, unsafe,
    edit, save, retrySave, abandon, rejoin, lifecycle,
    /** Also used for "Reload latest": a loaded graph is only replaced once the new one has arrived. */
    load,
  } as const;
}
