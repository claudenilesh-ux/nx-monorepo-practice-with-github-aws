'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CanvasSession, COMPONENTS, upgradeCanvasDocument, type CanvasDocument, type Font } from '@nx-learning/canvas-core';
import { Chat, TutorFrame, TutorStyles, Whiteboard, useTutor, type BoardApi as WhiteboardApi, type Design } from '@nx-learning/canvas-web';
import { tutorClient } from '@nx-learning/tutor-api';
import { BoardApiError, type BoardApi } from './board-api';
import type { BoardState, Loaded } from './board-sync';
import type { CanvasApi, LoadedCanvas } from './canvas-api';
import CanvasHistory from './canvas-history';
import { CanvasTools } from './canvas-tools';
import CreatorStudio, { ExportDialog, type ExportJob } from './creator-studio';
import { historyIcon } from '../editor/version-history';
import { CanvasStore, draftKey, readDraft, route, writeDraft, type Draft, type Role } from './canvas-sync';
import { DISABLED, pruneBoards } from './tutor-workspace';
import './canvas-workspace.css';

/**
 * V2.03C-U5: the one Magic Canvas of a project in the V2 workspace (u5-canvas-workspace.spec.md §2), behind the server
 * flag ARCHLOOM_CANVAS_DOCUMENT. One CanvasSession on the project's CanvasDocument: drawing, components, connections and
 * the tutor's lessons on the same canvas, one undo history, one autosave (PUT /canvas), one version history.
 * - G2: the canvas is loaded first; a failed, unauthorized or invalid load is an error with Retry, never an empty
 *   writable canvas and never the legacy writer. LEGACY opens today's workspace; FROZEN/MAINTENANCE are read only.
 * - G1: unsaved canvas text is kept per user and project in this browser and offered again (never sent silently).
 * - G5: a role downgrade or lost access stops autosave and the tutor at once; answers to older loads are ignored.
 * Private chat stays the member's own document (/board/chat), never part of the canvas.
 */
export const CANVAS_PREFIX = 'archloom.v2.canvas:';
export const canvasStoreKey = (userId: string, projectId: string) => `${CANVAS_PREFIX}${userId}:${projectId}`;
export const CANVAS_TEXT = {
  loading: 'Loading canvas…',
  loadError: 'Unable to load the canvas.',
  unsupported: 'This canvas was saved by a newer version of Archloom. Update this page to open it.',
  conflict: 'This canvas was changed elsewhere.',
  keepMineConfirm: 'Replace the latest saved canvas with yours?',
  keepMineDetail: 'Changes saved elsewhere since you opened this canvas will be replaced.',
  tooLarge: 'This canvas is too large to save.',
  invalid: 'This canvas cannot be saved',
  draftOffer: 'You have unsaved changes to this canvas.',
  draftNewer: 'The canvas has been saved elsewhere since then. Continuing replaces the latest saved canvas.',
  draftDiscard: 'Discard your unsaved changes? This cannot be undone.',
  frozen: 'This project is being moved to the new canvas. It is view only for now.',
  maintenance: 'This canvas is under maintenance. It is view only for now.',
  viewer: 'View only.',
  saved: 'Saved to this project. Members can view it. Your chat is private to you.',
  chatReadOnly: 'View only: you can watch and play stories.',
  accessLost: 'Your access to this project changed. Nothing more is saved.',
};

type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Props {
  /** ARCHLOOM_CANVAS_DOCUMENT=1 (server flag, U5.0 D2-A). Off: today's workspace, unchanged. */
  enabled: boolean;
  /** C1 Q4, ARCHLOOM_AUTHORING_TOOLS=enabled: components, Connect and every drawing tool; off: the creator Studio set. */
  authoring?: boolean;
  userId: string;
  projectId: string;
  role: Role;
  getToken: () => Promise<string | null>;
  panel: HTMLElement | null;
  /** C1: New story from the workspace header; pending opens the story dialog once. */
  newStory?: { pending: boolean; done: () => void };
  /** C2b: the header places where the Studio puts its story selector (title), History (start) and Export (end). */
  header?: { title: HTMLElement | null; start: HTMLElement | null; end: HTMLElement | null };
  /** C2b: the Studio's empty state starts a story the way the header New story does. */
  onNewStory?: () => void;
  /** Null when diagram persistence is off: the canvas needs the Diagram Service, so today's workspace is used. */
  canvasApi: Pick<CanvasApi, 'load' | 'save' | 'versions' | 'version' | 'createVersion' | 'restore'> | null;
  boards: Pick<BoardApi, 'load' | 'save'> | null;
  onUnauthorized: () => void;
  onAccessLost: () => void;
  onBoardState?: (state: BoardState | null) => void;
  onLesson?: () => void;
  /** Today's workspace for this project; readOnly: FROZEN/MAINTENANCE without a canonical document. */
  legacy: (readOnly: boolean) => ReactNode;
  /** Tests only: the draft storage. */
  local?: Local | null;
}

type CanvasRoute = { kind: 'canvas'; writable: boolean; state: LoadedCanvas['authority']['state'] };
type Phase =
  | { kind: 'loading' } | { kind: 'error'; unsupported: boolean } | { kind: 'legacy'; readOnly: boolean }
  | { kind: 'offer'; canvas: LoadedCanvas; chat: Loaded; route: CanvasRoute; draft: Draft; discard: boolean }
  | { kind: 'ready'; generation: number; canvas: LoadedCanvas; chat: Loaded; route: CanvasRoute; resume?: string };
const IDLE: BoardState = { status: 'idle', unsafe: false };

/** A draft worth offering: valid canvas text that differs from what the server holds. Anything else is dropped. */
function usable(draft: Draft | null, canvas: LoadedCanvas, key: string, local?: Local | null): Draft | null {
  if (!draft) return null;
  let ok = false;
  try { ok = draft.text !== canvas.text && upgradeCanvasDocument(JSON.parse(draft.text)).ok; } catch { ok = false; }
  if (!ok) writeDraft(key, null, local);
  return ok ? draft : null;
}

export default function CanvasWorkspace(props: Props) {
  const { enabled, canvasApi, boards } = props;
  // NB3: the export dialog lives above the loader. A reload (downgrade to Viewer, a newer canvas) keeps a running export;
  // closing the workspace (access revoked, another project) unmounts it, which aborts the run and releases its file.
  const [job, setJob] = useState<ExportJob | null>(null);
  if (!enabled || !canvasApi || !boards) return <>{props.legacy(false)}</>;
  return <>
    <CanvasLoader {...props} canvasApi={canvasApi} boards={boards} exporting={!!job} onExport={setJob} />
    {job && <ExportDialog {...job} onClose={() => setJob(null)} />}
  </>;
}
type Export = { exporting: boolean; onExport: (job: ExportJob) => void };

function CanvasLoader(props: Props & Export & { canvasApi: NonNullable<Props['canvasApi']>; boards: NonNullable<Props['boards']> }) {
  const { userId, projectId, role, canvasApi, boards, local } = props;
  const key = draftKey(userId, projectId);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [state, setState] = useState<BoardState>(IDLE);
  const [lost, setLost] = useState(false);
  const [confirmKeep, setConfirmKeep] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [preview, setPreview] = useState<CanvasDocument | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [historyMessage, setHistoryMessage] = useState<string | null>(null);
  const session = useRef<CanvasSession | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const loads = useRef(0), generation = useRef(0), roleNow = useRef(role), live = useRef(true);
  roleNow.current = role;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []); // StrictMode remounts: set again

  const ready = (canvas: LoadedCanvas, chat: Loaded, r: CanvasRoute, resume?: string) =>
    setPhase({ kind: 'ready', generation: ++generation.current, canvas, chat, route: r, resume });

  /** G2/G5: one load at a time counts; an answer to an older one is ignored. */
  const load = async () => {
    const mine = ++loads.current;
    setPhase({ kind: 'loading' }); setConfirmKeep(false); setPreview(null);
    try {
      const [canvas, chat] = await Promise.all([canvasApi.load(projectId), boards.load(projectId, 'chat')]);
      if (mine !== loads.current || !live.current) return;
      setLost(false);
      const r = route(true, canvas, roleNow.current);
      if (r.kind === 'legacy') { setPhase({ kind: 'legacy', readOnly: r.readOnly }); return; }
      const draft = r.writable ? usable(readDraft(key, local), canvas, key, local) : null;
      if (draft) setPhase({ kind: 'offer', canvas, chat, route: r, draft, discard: false });
      else ready(canvas, chat, r);
    } catch (error) {
      if (mine !== loads.current || !live.current) return;
      const code = error instanceof BoardApiError ? error.code : 'UNAVAILABLE';
      if (code === 'UNAUTHORIZED') callbacks.current.onUnauthorized();
      else if (code === 'FORBIDDEN' || code === 'PROJECT_NOT_FOUND') callbacks.current.onAccessLost();
      setPhase({ kind: 'error', unsupported: code === 'UNSUPPORTED_FORMAT' });
    }
  };
  useEffect(() => { void load(); }, []);

  // Made in an effect, not during render: a discarded render must never leave a second saver behind.
  const [current, setCurrent] = useState<{ store: CanvasStore; generation: number } | null>(null);
  useEffect(() => {
    if (phase.kind !== 'ready') { setCurrent(null); return; }
    const made = new CanvasStore({
      canvasApi, boards, projectId, storeKey: canvasStoreKey(userId, projectId), draft: key, canvas: phase.canvas, chat: phase.chat,
      writable: phase.route.writable, resume: phase.resume, local,
      busy: () => !!session.current?.busy,
      onChange: setState,
      onUnauthorized: () => callbacks.current.onUnauthorized(),
      onAccessLost: () => { setLost(true); session.current?.stop(); callbacks.current.onAccessLost(); },
      // G2: the database closed the canvas (FROZEN, MAINTENANCE): stop, keep the draft, open it as it is now.
      onReadOnly: () => { session.current?.stop(); void load(); },
    });
    setCurrent({ store: made, generation: phase.generation });
    setState(made.state);
    return () => made.dispose();
  }, [phase]);
  const store = current?.store ?? null;
  useEffect(() => { callbacks.current.onBoardState?.(store ? state : null); }, [store, state]);
  useEffect(() => () => callbacks.current.onBoardState?.(null), []);

  // G5: a role change applies at once: a downgrade stops sending and stops the tutor before anything is reloaded.
  const roleSeen = useRef(role);
  useEffect(() => {
    if (roleSeen.current === role) return;
    roleSeen.current = role;
    if (role === 'VIEWER') { store?.stopWrites(); session.current?.stop(); }
    void load();
  }, [role]);

  // Freshness: back on this page with nothing unsaved, a newer canvas (another member) is loaded.
  useEffect(() => {
    if (!store) return;
    const refresh = async () => {
      if (store.state.unsafe || session.current?.busy || restoring) return;
      try {
        const latest = await canvasApi.load(projectId);
        if ((latest.revision > store.canvas.revision || latest.authority.state !== (phase.kind === 'ready' ? phase.route.state : '')) && !store.state.unsafe && !session.current?.busy) void load();
      } catch { /* the next focus tries again */ }
    };
    const warn = (event: BeforeUnloadEvent) => { if (store.state.unsafe) event.preventDefault(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('beforeunload', warn); };
  }, [store, restoring]);

  const overlay = (children: ReactNode) => <div className="diagram-overlay">{children}</div>;
  if (phase.kind === 'loading' || (phase.kind === 'ready' && current?.generation !== phase.generation)) return overlay(<p role="status">{CANVAS_TEXT.loading}</p>);
  if (phase.kind === 'error') return overlay(<section className="access-card" role="alert">
    <h1>{phase.unsupported ? CANVAS_TEXT.unsupported : CANVAS_TEXT.loadError}</h1>{!phase.unsupported && <p>Check your connection and try again.</p>}
    <button type="button" className="v2-board-action" onClick={() => void load()}>Retry load</button>
  </section>);
  if (phase.kind === 'legacy') return <>
    {props.legacy(phase.readOnly)}
    {phase.readOnly && <p className="diagram-card v2-board-card v2-canvas-state" role="status">{CANVAS_TEXT.frozen}</p>}
  </>;
  if (phase.kind === 'offer') {
    const { draft, canvas, chat, route: r } = phase;
    return overlay(phase.discard
      ? <section className="access-card" role="alertdialog" aria-label={CANVAS_TEXT.draftDiscard}>
          <h1>{CANVAS_TEXT.draftDiscard}</h1>
          <div className="v2-board-actions">
            <button type="button" className="v2-board-action" onClick={() => setPhase({ ...phase, discard: false })}>Keep them</button>
            <button type="button" className="v2-board-action primary" onClick={() => { writeDraft(key, null, local); ready(canvas, chat, r); }}>Discard</button>
          </div>
        </section>
      : <section className="access-card" role="dialog" aria-label={CANVAS_TEXT.draftOffer}>
          <h1>{CANVAS_TEXT.draftOffer}</h1>
          {draft.base !== canvas.revision && <p>{CANVAS_TEXT.draftNewer}</p>}
          <div className="v2-board-actions">
            <button type="button" className="v2-board-action" onClick={() => setPhase({ ...phase, discard: true })}>Discard</button>
            <button type="button" className="v2-board-action primary" onClick={() => ready(canvas, chat, r, draft.text)}>Continue with my changes</button>
          </div>
        </section>);
  }

  const writable = phase.route.writable && !lost && !restoring;
  const notice = state.status === 'conflict'
    ? <section className="diagram-card v2-board-card" role="alert"><strong>{confirmKeep ? CANVAS_TEXT.keepMineConfirm : CANVAS_TEXT.conflict}</strong>
        {confirmKeep && <p>{CANVAS_TEXT.keepMineDetail}</p>}
        <div className="v2-board-actions">{confirmKeep
          ? <><button type="button" className="v2-board-action" onClick={() => setConfirmKeep(false)}>Cancel</button>
              <button type="button" className="v2-board-action primary" onClick={() => { setConfirmKeep(false); store?.canvas.keepMine(); store?.chat.keepMine(); }}>Replace</button></>
          : <><button type="button" className="v2-board-action" onClick={() => void load()}>Load latest</button>
              <button type="button" className="v2-board-action" onClick={() => setConfirmKeep(true)}>Keep mine</button></>}
        </div></section>
    : state.status === 'rejected'
      ? <section className="diagram-card v2-board-card" role="alert"><strong>{state.reason === 'TOO_LARGE' ? CANVAS_TEXT.tooLarge : `${CANVAS_TEXT.invalid}${state.reason ? ` (${state.reason})` : ''}.`}</strong></section>
      : lost ? <section className="diagram-card v2-board-card" role="alert"><strong>{CANVAS_TEXT.accessLost}</strong></section> : null;
  const line = phase.route.state === 'FROZEN' ? CANVAS_TEXT.frozen : phase.route.state === 'MAINTENANCE' ? CANVAS_TEXT.maintenance
    : phase.route.writable ? CANVAS_TEXT.saved : CANVAS_TEXT.viewer;

  return <>
    <CanvasBoard key={phase.generation} {...props} store={store ?? undefined} writable={writable} preview={preview}
      onSession={(s) => { session.current = s; }} historyOpen={historyOpen} onHistory={() => setHistoryOpen((open) => !open)} notice={notice} line={line} />
    {historyOpen && store && <CanvasHistory api={canvasApi} projectId={projectId} writer={phase.route.writable && !lost} sync={store.canvas} state={state}
      message={historyMessage} onMessage={setHistoryMessage}
      onClose={() => { setHistoryOpen(false); setHistoryMessage(null); }} onPreview={setPreview} onBusy={setRestoring}
      // The chat goes on from what its sync last confirmed, not the page-load copy (that revision is stale: chat PUT 409).
      onRestored={(loaded) => { if (loaded && phase.kind === 'ready') ready(loaded, chatNow(store), { ...phase.route, state: loaded.authority.state }); else void load(); }}
      onUnauthorized={() => callbacks.current.onUnauthorized()} onAccessLost={() => { setLost(true); callbacks.current.onAccessLost(); }} />}
  </>;
}

/** The chat as the server holds it now (a restore is only allowed while nothing is unsaved). */
const chatNow = (store: CanvasStore): Loaded => {
  const text = store.chat.savedText;
  return { revision: store.chat.revision, document: text === null ? null : JSON.parse(text) };
};

/** Placeholder hook until the Whiteboard takes `unified` (see the U5 report, G4): components and drawing on one canvas. */
const UNIFIED: Design & { unified?: boolean } = { components: COMPONENTS, id: () => crypto.randomUUID(), unified: true };
const refuse = (async () => { throw new Error('A preview has no tutor'); }) as unknown as typeof fetch;

function CanvasBoard({ userId, projectId, getToken, panel, onUnauthorized, onAccessLost, onLesson, store, writable, preview, onSession, historyOpen, onHistory, authoring = false, newStory, header, onNewStory, notice, line, exporting, onExport }: Props & Export & {
  store?: CanvasStore; writable: boolean; preview: CanvasDocument | null; onSession: (session: CanvasSession) => void; historyOpen: boolean; onHistory: () => void; notice: ReactNode; line: string;
}) {
  const baseUrl = process.env.NEXT_PUBLIC_TUTOR_API_URL ?? '';
  const callbacks = useRef({ getToken, onUnauthorized, onAccessLost });
  callbacks.current = { getToken, onUnauthorized, onAccessLost };
  const send = useMemo(() => tutorClient({
    baseUrl, projectId, getToken: () => callbacks.current.getToken(),
    onError: (status) => { if (status === 401) callbacks.current.onUnauthorized(); else if (status === 403 || status === 404) callbacks.current.onAccessLost(); },
  }), [baseUrl, projectId]);
  const { session: tutor, fonts } = useTutor({ storeKey: canvasStoreKey(userId, projectId), store, fetch: send, exports: true, document: true });
  const session = tutor as CanvasSession;
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => { onSession(session); }, [session]);
  useEffect(() => pruneBoards(userId), [userId]); // U5: another account's boards, canvas memory and drafts leave this browser
  const lesson = useRef(onLesson); lesson.current = onLesson;
  useEffect(() => { let was = session.busy; return session.subscribe(() => { if (session.busy && !was) lesson.current?.(); was = session.busy; }); }, [session]);
  // G5: not writable (Viewer, closed authority, lost access, a restore being committed): nothing more is drawn.
  useEffect(() => { if (!writable) session.stop(); }, [writable, session]);
  const board = useRef<WhiteboardApi>(null);
  const disabled = !writable ? CANVAS_TEXT.chatReadOnly : !baseUrl ? DISABLED.offline : undefined;

  return <>
    <TutorStyles />
    {/* C2b: the Creator Studio around the one board (storyboard, preview, timeline, inspector, export) */}
    <div className="v2-canvas-main" hidden={!!preview}>
      <CreatorStudio session={session} fonts={fonts} writable={writable} exporting={exporting} onExport={onExport} board={board} header={header} notices={notice} line={line} onNewStory={onNewStory}
        history={<button type="button" className="history-toggle" title="History" aria-expanded={historyOpen} aria-controls="version-history" onClick={onHistory}>{historyIcon} <span className="nav-label">History</span></button>}
        // U5 F7: development only, the tutor answers from canned replies (no AI call); the tutor-service accepts it only outside production
        extras={process.env.NODE_ENV !== 'production' && writable && <label className="v2-canvas-rehearse">
          <input type="checkbox" checked={session.rehearse} onChange={(event) => session.setRehearse(event.target.checked)} /> Rehearse</label>}
        canvas={({ inspector, onSelection }) => <>
          <TutorFrame fonts={fonts} className="v2-tutor-board v2-canvas-board">
            <Whiteboard session={session} fonts={fonts} readOnly={!writable} design={authoring ? UNIFIED : undefined} authoring={authoring} inspector={inspector} onSelection={onSelection} ref={board} />
          </TutorFrame>
          {writable && authoring && <CanvasTools board={board} els={session.scene().els} />}
        </>} />
    </div>
    {preview && <PreviewBoard document={preview} fonts={fonts} />}
    {panel && createPortal(<TutorFrame fonts={fonts} className="v2-tutor-chat">
      <Chat session={session} transcribeUrl="/api/transcribe" fetch={send} exports disabled={disabled} newStory={newStory} />
    </TutorFrame>, panel)}
  </>;
}

/** A version, read only, in its own session: nothing in it can reach the project's canvas or its history. */
function PreviewBoard({ document, fonts }: { document: CanvasDocument; fonts: Record<Font, string> }) {
  const [session] = useState(() => { const s = new CanvasSession({ endpoint: '', fetch: refuse }); s.recover(document); return s; });
  return <TutorFrame fonts={fonts} className="v2-tutor-board v2-canvas-preview">
    <Whiteboard session={session} fonts={fonts} readOnly />
    <p className="diagram-notice v2-tutor-notice" role="status">Preview. Close it in History to return to the canvas.</p>
  </TutorFrame>;
}
