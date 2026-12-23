'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CanvasSession, COMPONENTS, learnedLines, type AnyCanvasDocument, type Font } from '@nx-learning/canvas-core';
import { Learned } from './settings-dialog';
import { Chat, TutorFrame, TutorStyles, Whiteboard, useTutor, type BoardApi as WhiteboardApi, type Design, type Incoming } from '@nx-learning/canvas-web';
import { editStory, tutorClient, type EditStoryRequest } from '@nx-learning/tutor-api';
import { BoardApiError, type BoardApi, type CanvasApi, type LegacyApis, type LoadedCanvas } from '@nx-learning/canvas-sync';
import type { BoardState, Loaded } from './board-sync';
import CanvasHistory, { historyIcon } from './canvas-history';
import LegacyWorkspace from './legacy-workspace';
import { CanvasTools } from './canvas-tools';
import type { PlanEdit } from './studio-edit';
import CreatorStudio, { ExportDialog, type ExportJob } from './creator-studio';
import { announcePanel, useOtherPanel } from './workspace-shell';
import { CanvasStore, draftFor, draftKey, dropLegacy, route, writeDraft, type Offer, type Role } from './canvas-sync';
export { draftFor } from './canvas-sync';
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
  draftConflict: 'The canvas has been saved elsewhere since then. Continuing lets you load the latest canvas or keep yours.',
  draftKept: 'Unsaved changes from another canvas format are kept in this browser. They cannot be opened here yet.',
  draftDiscard: 'Discard your unsaved changes? This cannot be undone.',
  frozen: 'This project is being moved to the new canvas. It is view only for now.',
  maintenance: 'This canvas is under maintenance. It is view only for now.',
  viewer: 'View only.',
  saved: 'Saved to this project. Members can view it. Your chat is private to you.',
  chatReadOnly: 'View only: you can watch and play stories.',
  editLocked: 'An AI edit preview is open: apply or cancel it first.',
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
  /** C3 §4.7 V-b: the member's role as the server says now (the project detail); revalidation re-checks it. */
  currentRole?: () => Promise<Role | null>;
  getToken: () => Promise<string | null>;
  panel: HTMLElement | null;
  /** The chat created or plays a story: bring the canvas into view. */
  onShowCanvas?: () => void;
  /** C1: New story from the workspace header; pending opens the story dialog once. */
  newStory?: { pending: boolean; done: () => void };
  /** LI-5: a question asked on Home for this new project; asked once in the AI Chat, then done() acknowledges it. */
  ask?: { text: string; file?: File; clip?: Blob; done: () => void };
  /** C2b: the header places where the Studio puts its story selector (title), History (start) and Export (end). */
  header?: { title: HTMLElement | null; start: HTMLElement | null; end: HTMLElement | null; bar?: HTMLElement | null };
  /** C2b: the Studio's empty state starts a story the way the header New story does. */
  onNewStory?: () => void;
  /** Null when diagram persistence is off: the canvas needs the Diagram Service, so today's workspace is used. */
  canvasApi: Pick<CanvasApi, 'load' | 'save' | 'versions' | 'version' | 'createVersion' | 'restore'> | null;
  boards: Pick<BoardApi, 'load' | 'save'> | null;
  onUnauthorized: () => void;
  onAccessLost: () => void;
  onBoardState?: (state: BoardState | null) => void;
  /** R3.11 UI-24 rule 2: true while the read-only legacy view is shown (the header shows View only, New story is off). */
  onLegacy?: (on: boolean) => void;
  onLesson?: () => void;
  /**
   * V2.03D R3.11: the read-only legacy view's reads (GET only). A legacy project, and every project while the canvas
   * document is off (EP-3), opens read only through them; the legacy board writer is never mounted here. null: no
   * Diagram Service, so nothing can be shown (the unavailable state).
   */
  legacyApis: LegacyApis | null;
  /** Tests only: the draft storage. */
  local?: Local | null;
}

type CanvasRoute = { kind: 'canvas'; writable: boolean; state: LoadedCanvas['authority']['state'] };
type Phase =
  | { kind: 'loading' } | { kind: 'error'; unsupported: boolean } | { kind: 'legacy'; readOnly: boolean }
  | { kind: 'offer'; canvas: LoadedCanvas; chat: Loaded; route: CanvasRoute; draft: Offer; discard: boolean; kept: boolean }
  | { kind: 'ready'; generation: number; canvas: LoadedCanvas; chat: Loaded; route: CanvasRoute; resume?: Offer; kept?: boolean };
const IDLE: BoardState = { status: 'idle', unsafe: false };

export default function CanvasWorkspace(props: Props) {
  const { enabled, canvasApi, boards } = props;
  // NB3: the export dialog lives above the loader. A reload (downgrade to Viewer, a newer canvas) keeps a running export;
  // closing the workspace (access revoked, another project) unmounts it, which aborts the run and releases its file.
  const [job, setJob] = useState<ExportJob | null>(null);
  // R3.11 EP-3 (OD-1, C1): without the canvas document only a proven legacy project is shown, read only; never a writer
  if (!enabled || !canvasApi || !boards) return <LegacyWorkspace projectId={props.projectId} apis={props.legacyApis} panel={props.panel} header={props.header}
    onLegacy={props.onLegacy} onUnauthorized={props.onUnauthorized} onAccessLost={props.onAccessLost} />;
  return <>
    <CanvasLoader {...props} canvasApi={canvasApi} boards={boards} exporting={!!job} onExport={setJob} />
    {job && <ExportDialog {...job} onClose={() => setJob(null)} />}
  </>;
}
type Export = { exporting: boolean; onExport: (job: ExportJob) => void };

function CanvasLoader(props: Props & Export & { canvasApi: NonNullable<Props['canvasApi']>; boards: NonNullable<Props['boards']> }) {
  const { userId, projectId, role, canvasApi, boards, local } = props;
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  // a failed load or an unsaved draft needs an answer, so it is never left behind the full-width chat
  const asks = phase.kind === 'error' || phase.kind === 'offer', { onShowCanvas } = props;
  useEffect(() => { if (asks) onShowCanvas?.(); }, [asks]);
  const [state, setState] = useState<BoardState>(IDLE);
  const [lost, setLost] = useState(false);
  const [confirmKeep, setConfirmKeep] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  useOtherPanel(['studio-history'], () => setHistoryOpen(false)); // UI-20: one panel at a time
  const [preview, setPreview] = useState<AnyCanvasDocument | null>(null);
  useEffect(() => { if (!historyOpen) setPreview(null); }, [historyOpen]); // a version preview lives only while History is open, however History closes
  const [restoring, setRestoring] = useState(false);
  const [historyMessage, setHistoryMessage] = useState<string | null>(null);
  const session = useRef<CanvasSession | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const loads = useRef(0), generation = useRef(0), roleNow = useRef(role), live = useRef(true), lostNow = useRef(lost);
  roleNow.current = role; lostNow.current = lost;
  /**
   * C3 §4.7 V-b: the G5 check again, at the server: the member's current role (the project detail, not the cached prop)
   * is still Owner/Editor, and the canvas is writable (fail closed). Without `currentRole` (tests) the prop is used.
   */
  const access = useRef(async () => {
    if (roleNow.current === 'VIEWER' || lostNow.current) return false;
    try {
      const now = callbacks.current.currentRole ? await callbacks.current.currentRole() : roleNow.current;
      if (now !== 'OWNER' && now !== 'EDITOR') return false;
      const r = route(true, await canvasApi.load(projectId), now);
      return r.kind === 'canvas' && r.writable;
    } catch { return false; }
  }).current;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []); // StrictMode remounts: set again

  const ready = (canvas: LoadedCanvas, chat: Loaded, r: CanvasRoute, resume?: Offer, kept?: boolean) =>
    setPhase({ kind: 'ready', generation: ++generation.current, canvas, chat, route: r, resume, kept });

  /** G2/G5: one load at a time counts; an answer to an older one is ignored. */
  const load = async () => {
    const mine = ++loads.current;
    setPhase({ kind: 'loading' }); setConfirmKeep(false); setPreview(null);
    try {
      // R3.11 §5.1: authority first; a legacy project takes the store-less path and never reads chat, so a chat outage cannot block it
      const canvas = await canvasApi.load(projectId);
      if (mine !== loads.current || !live.current) return;
      setLost(false);
      const r = route(true, canvas, roleNow.current);
      if (r.kind === 'legacy') { setPhase({ kind: 'legacy', readOnly: r.readOnly }); return; }
      const chat = await boards.load(projectId, 'chat');
      if (mine !== loads.current || !live.current) return;
      const { offer, kept } = r.writable ? draftFor(canvas, userId, projectId, local) : { offer: null, kept: false };
      if (offer) setPhase({ kind: 'offer', canvas, chat, route: r, draft: offer, discard: false, kept });
      else ready(canvas, chat, r, undefined, kept);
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
    const { resume } = phase;
    // §9.5: a stale upgraded draft is saved against its own base, so the server answers REVISION_CONFLICT and the
    // existing recovery (Load latest / Keep mine) decides; it never replaces newer server data silently
    const stale = !!resume?.upgraded && resume.base !== phase.canvas.revision;
    const made = new CanvasStore({
      canvasApi, boards, projectId, storeKey: canvasStoreKey(userId, projectId), draft: draftKey(userId, projectId, phase.canvas.schemaVersion),
      upgradedFrom: resume?.legacy && resume.from !== undefined ? { key: resume.legacy, from: resume.from, fromBase: resume.fromBase } : undefined, canvas: stale && resume ? { ...phase.canvas, revision: resume.base } : phase.canvas, chat: phase.chat,
      writable: phase.route.writable, resume: resume?.text, local,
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
      if (store.state.unsafe || session.current?.busy || session.current?.editLocked || restoring) return; // C3: an open AI preview is never dropped by a reload; Apply meets the newer revision as a conflict
      try {
        const latest = await canvasApi.load(projectId);
        if ((latest.revision > store.canvas.revision || latest.authority.state !== (phase.kind === 'ready' ? phase.route.state : '') || latest.schemaVersion !== (phase.kind === 'ready' ? phase.canvas.schemaVersion : 0)) && !store.state.unsafe && !session.current?.busy && !session.current?.editLocked) void load(); // C2a.4 (C3: rechecked after the await, a preview may have opened meanwhile): a format change (activation, rollback) reopens it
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
  // R3.11 (EP-1, EP-2): LEGACY, or FROZEN/MAINTENANCE without a canonical document: the read-only legacy view; a project
  // that moved on meanwhile comes back here through a full load
  if (phase.kind === 'legacy') return <LegacyWorkspace projectId={projectId} apis={props.legacyApis} panel={props.panel} header={props.header}
    onLegacy={props.onLegacy} onCanvas={() => void load()} onUnauthorized={() => callbacks.current.onUnauthorized()} onAccessLost={() => callbacks.current.onAccessLost()} />;
  if (phase.kind === 'offer') {
    const { draft, canvas, chat, route: r, kept } = phase;
    return overlay(phase.discard
      ? <section className="access-card" role="alertdialog" aria-label={CANVAS_TEXT.draftDiscard}>
          <h1>{CANVAS_TEXT.draftDiscard}</h1>
          <div className="v2-board-actions">
            <button type="button" className="v2-board-action" onClick={() => setPhase({ ...phase, discard: false })}>Keep them</button>
            <button type="button" className="v2-board-action primary" onClick={() => { if (draft.key !== draft.legacy) writeDraft(draft.key, null, local); if (draft.legacy) dropLegacy(draft.legacy, draft, local); ready(canvas, chat, r, undefined, kept); }}>Discard</button>
          </div>
        </section>
      : <section className="access-card" role="dialog" aria-label={CANVAS_TEXT.draftOffer}>
          <h1>{CANVAS_TEXT.draftOffer}</h1>
          {draft.base !== canvas.revision && <p>{draft.upgraded ? CANVAS_TEXT.draftConflict : CANVAS_TEXT.draftNewer}</p>}
          <div className="v2-board-actions">
            <button type="button" className="v2-board-action" onClick={() => setPhase({ ...phase, discard: true })}>Discard</button>
            <button type="button" className="v2-board-action primary" onClick={() => ready(canvas, chat, r, draft, kept)}>Continue with my changes</button>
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
      : lost ? <section className="diagram-card v2-board-card" role="alert"><strong>{CANVAS_TEXT.accessLost}</strong></section>
      : phase.kept ? <p className="diagram-card v2-board-card" role="status">{CANVAS_TEXT.draftKept}</p> : null;
  const line = phase.route.state === 'FROZEN' ? CANVAS_TEXT.frozen : phase.route.state === 'MAINTENANCE' ? CANVAS_TEXT.maintenance
    : phase.route.writable ? CANVAS_TEXT.saved : CANVAS_TEXT.viewer;

  return <>
    <CanvasBoard key={phase.generation} {...props} store={store ?? undefined} writable={writable} preview={preview} access={access}
      onSession={(s) => { session.current = s; }} historyOpen={historyOpen} onHistory={() => { if (!historyOpen) announcePanel('studio-history'); setHistoryOpen(!historyOpen); }} notice={notice} line={line} />
    {historyOpen && store && docked(<CanvasHistory api={canvasApi} projectId={projectId} writer={phase.route.writable && !lost}
      edit={{ api: canvasApi, sync: store.canvas, state, onBusy: setRestoring,
        // The chat goes on from what its sync last confirmed, not the page-load copy (that revision is stale: chat PUT 409).
        onRestored: (loaded) => { if (loaded && phase.kind === 'ready') ready(loaded, chatNow(store), { ...phase.route, state: loaded.authority.state }); else void load(); } }}
      message={historyMessage} onMessage={setHistoryMessage}
      onClose={() => { setHistoryOpen(false); setHistoryMessage(null); }} onPreview={(document) => setPreview(document)}
      onUnauthorized={() => callbacks.current.onUnauthorized()} onAccessLost={() => { setLost(true); callbacks.current.onAccessLost(); }} />)}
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

// History docks beside the stage like AI Chat (the shell moves the canvas over for it), not over the canvas card.
const inSettings = (row: ReactNode) => { const host = document.getElementById('st-developer'); return host ? createPortal(row, host) : row; }; // off the canvas: a development switch is not part of the work
function docked(panel: ReactNode) {
  const host = document.querySelector<HTMLElement>('.v2-workspace .editor-workspace');
  return host ? createPortal(panel, host) : panel;
}

function CanvasBoard({ userId, projectId, getToken, panel, onShowCanvas, onUnauthorized, onAccessLost, onLesson, store, writable, preview, access, onSession, historyOpen, onHistory, authoring = false, newStory, ask, header, onNewStory, notice, line, exporting, onExport }: Props & Export & {
  store?: CanvasStore; writable: boolean; preview: AnyCanvasDocument | null; access: () => Promise<boolean>; onSession: (session: CanvasSession) => void; historyOpen: boolean; onHistory: () => void; notice: ReactNode; line: string;
}) {
  const baseUrl = process.env.NEXT_PUBLIC_TUTOR_API_URL ?? '';
  const callbacks = useRef({ getToken, onUnauthorized, onAccessLost });
  callbacks.current = { getToken, onUnauthorized, onAccessLost };
  const send = useMemo(() => tutorClient({
    baseUrl, projectId, getToken: () => callbacks.current.getToken(),
    onError: (status) => { if (status === 401) callbacks.current.onUnauthorized(); else if (status === 403 || status === 404) callbacks.current.onAccessLost(); },
  }), [baseUrl, projectId]);
  // C3.5: the AI edit planner (POST …/tutor/edit with exactly base, scope, summary, instruction: I14); none without the tutor service
  const planEdit = useMemo<PlanEdit | undefined>(() => (baseUrl ? (request, signal) => editStory({
    baseUrl, projectId, getToken: () => callbacks.current.getToken(),
    onError: (status) => { if (status === 401) callbacks.current.onUnauthorized(); else if (status === 403 || status === 404) callbacks.current.onAccessLost(); },
  }, request as EditStoryRequest, signal) : undefined), [baseUrl, projectId]);
  const { session: tutor, fonts } = useTutor({ storeKey: canvasStoreKey(userId, projectId), store, fetch: send, exports: true, document: true });
  const session = tutor as CanvasSession;
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => { onSession(session); }, [session]);
  // Rehearse (canned replies, no AI call) is on by default in development and survives a reload; NEXT_PUBLIC_REHEARSE=off turns the default off
  useEffect(() => { if (process.env.NODE_ENV !== 'production') session.setRehearse((localStorage.getItem('tutor.rehearse') ?? process.env.NEXT_PUBLIC_REHEARSE ?? 'on') === 'on'); }, [session]);
  useEffect(() => pruneBoards(userId), [userId]); // U5: another account's boards, canvas memory and drafts leave this browser
  const lesson = useRef(onLesson); lesson.current = onLesson;
  useEffect(() => { let was = session.busy; return session.subscribe(() => { if (session.busy && !was) lesson.current?.(); was = session.busy; }); }, [session]);
  // G5: not writable (Viewer, closed authority, lost access, a restore being committed): nothing more is drawn, and a
  // staged AI edit is dropped (C3 §4.7, fail closed).
  useEffect(() => { if (!writable) { session.stop(); session.cancelStaged(); } }, [writable, session]);
  // C3.4: AI edits plan and apply only on a settled document of this sync (§4.6); the draft offer is resolved before this board exists
  const canWrite = useRef(writable); canWrite.current = writable;
  useEffect(() => {
    if (!store) return;
    session.attachEdits({ sync: store.canvas, identity: () => ({ projectId, user: userId }), writable: () => canWrite.current, draftPending: () => false, access });
    return () => { session.cancelStaged(); session.attachEdits(undefined); };
  }, [session, store, projectId, userId, access]);
  // LI-5: Home's question, asked once on a writable board with the tutor running
  const [incoming, setIncoming] = useState<Incoming>();
  useEffect(() => {
    if (!ask || !writable || !baseUrl || session.busy || session.editLocked) return;
    // on the next tick: an unmount in between (Strict Mode's mount check stops the session) must not lose the question
    const later = setTimeout(() => {
      ask.done();
      if (ask.file || ask.clip) setIncoming({ text: ask.text, file: ask.file, clip: ask.clip }); // the chat reads or hears it
      else void session.ask(ask.text);
    });
    return () => clearTimeout(later);
  }, [ask?.text, ask?.file, ask?.clip, writable, baseUrl, session]);
  const board = useRef<WhiteboardApi>(null);
  const disabled = !writable ? CANVAS_TEXT.chatReadOnly : !baseUrl ? DISABLED.offline : session.editLocked ? CANVAS_TEXT.editLocked : undefined;

  return <>
    <TutorStyles />
    <Learned lines={learnedLines(session.memory)} onForget={() => session.forget()} />
    {/* C2b: the Creator Studio around the one board (storyboard, preview, timeline, inspector, export) */}
    <div className="v2-canvas-main" hidden={!!preview}>
      <CreatorStudio session={session} fonts={fonts} writable={writable} exporting={exporting} onExport={onExport} board={board} header={header} notices={notice} line={line} onNewStory={onNewStory} planEdit={planEdit} tutor={baseUrl ? send : undefined}
        history={<button type="button" className="history-toggle" title="History" aria-expanded={historyOpen} aria-controls="version-history" onClick={onHistory}>{historyIcon} <span className="nav-label">History</span></button>}
        // U5 F7: development only, the tutor answers from canned replies (no AI call); the tutor-service accepts it only outside production
        extras={process.env.NODE_ENV !== 'production' && writable && inSettings(<label className="st-row"><span className="st-row-text"><span className="st-row-title">Rehearse</span><span className="st-row-hint" id="st-rehearse-hint">Canned replies, no AI call. Development only.</span></span>
          <input type="checkbox" role="switch" className="st-switch" aria-label="Rehearse" aria-describedby="st-rehearse-hint" checked={session.rehearse} onChange={(event) => { session.setRehearse(event.target.checked); localStorage.setItem('tutor.rehearse', event.target.checked ? 'on' : 'off'); }} /></label>)}
        canvas={({ inspector, onSelection }) => <>
          {/* developer, 2026-12-15: editors draw in Canvas view (shapes, arrows, text, freehand, eraser); Viewers stay read-only.
              The internal authoring flag still adds the architecture components (UNIFIED) and their panel. */}
          <TutorFrame fonts={fonts} className="v2-tutor-board v2-canvas-board">
            <Whiteboard session={session} fonts={fonts} readOnly={!writable || session.editLocked} design={authoring ? UNIFIED : undefined} authoring inspector={inspector} onSelection={onSelection} ref={board} />
          </TutorFrame>
          {writable && authoring && <CanvasTools board={board} els={session.scene().els} />}
        </>} />
    </div>
    {preview && <PreviewBoard document={preview} fonts={fonts} />}
    {panel && createPortal(<TutorFrame fonts={fonts} className="v2-tutor-chat">
      <Chat session={session} transcribeUrl="/api/transcribe" fetch={send} exports disabled={disabled} newStory={newStory} incoming={incoming} onBoard={onShowCanvas} />
    </TutorFrame>, panel)}
  </>;
}

/** A version, read only, in its own session: nothing in it can reach the project's canvas or its history. */
function PreviewBoard({ document, fonts }: { document: AnyCanvasDocument; fonts: Record<Font, string> }) {
  const [session] = useState(() => { const s = new CanvasSession({ endpoint: '', fetch: refuse }); s.recover(document); return s; });
  return <TutorFrame fonts={fonts} className="v2-tutor-board v2-canvas-preview">
    <Whiteboard session={session} fonts={fonts} readOnly />
    <p className="diagram-notice v2-tutor-notice" role="status">Preview{document.characters?.length ? ` of the canvas. This version also has ${document.characters.length} ${document.characters.length === 1 ? 'character' : 'characters'}` : ''}. Close it in History to return to the canvas.</p>
  </TutorFrame>;
}
