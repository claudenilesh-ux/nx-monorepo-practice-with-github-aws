"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Session, Store } from '@nx-learning/canvas-core';
import { Chat, TutorFrame, TutorStyles, Whiteboard, useTutor } from '@nx-learning/canvas-web';
import { tutorClient } from '@nx-learning/tutor-api';
import { BoardApiError, type BoardApi } from '@nx-learning/canvas-sync';
import { SessionStore, type BoardState, type Loaded } from './board-sync';

/**
 * V2.03 units 04-05: the Magic Canvas for one project in the V2 workspace. The board renders here (the stage); the chat is
 * placed into the AI panel while it is open. Give this a new key per user and project: one tutor session each.
 * With diagram persistence on (B8) the board is the project's, saved on the Diagram Service (unit 05, A1): the lessons and
 * drawing edits are shared with members, the chat is the member's own. Otherwise it is kept in this browser per Clerk
 * user and project (unit 04, W3). The tutor's memory of the learner always stays in this browser.
 */
export const BOARD_PREFIX = 'archloom.v2.board:';
export const boardKey = (userId: string, projectId: string) => `${BOARD_PREFIX}${userId}:${projectId}`;

/** U5: the canvas route's tutor memory and unsaved drafts (canvas-workspace CANVAS_PREFIX, canvas-sync DRAFT_PREFIX; literals, as canvas-workspace imports this module). */
const PRUNED = [BOARD_PREFIX, 'archloom.v2.canvas:', 'archloom.v2.canvas-draft:', 'archloom.v3.canvas-draft:'];
/** Removes every saved board, canvas memory and canvas draft in this browser except the given user's (all of them when no user is given). */
export function pruneBoards(keepUserId?: string) {
  try {
    const stale = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
      .filter((key) => PRUNED.some((prefix) => key.startsWith(prefix) && !(keepUserId && key.startsWith(`${prefix}${keepUserId}:`))));
    for (const key of stale) localStorage.removeItem(key);
  } catch { /* storage blocked: nothing was saved either */ }
}

export const NOTICE = {
  writer: 'This board is kept in this browser only — not saved to your account or shared.', viewer: 'View only. Boards are not shared yet.',
  savedWriter: 'Saved to this project. Members can view it. Your chat is private to you.', savedViewer: 'View only.',
};
export const DISABLED = { viewer: 'View only: you can watch and play stories.', offline: 'AI Chat is not running. Start the stack with --tutor.' };
export const BOARD_TEXT = {
  offer: "Save this browser's board to the project?",
  discard: "Discard this browser's board? This cannot be undone.",
  conflict: 'This board was changed elsewhere.',
  tooLarge: 'This board is too large to save. Start a new project for new stories.',
  invalid: 'This board cannot be saved',
  loadError: 'Unable to load the board.',
  unsupported: 'This board was saved by a newer version of Archloom. Update this page to open it.',
  moved: 'This project is edited on the canvas now',
  movedText: 'Changes made here were not saved. Open the project with the canvas turned on to edit it.',
};

interface Props {
  userId: string;
  projectId: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  getToken: () => Promise<string | null>;
  /** The open AI panel's body, or null while the panel is closed. */
  panel: HTMLElement | null;
  /** 401: the session is no longer valid (the editor's sign-out flow). */
  onUnauthorized: () => void;
  /** 403/404: access changed (the editor re-checks the project). */
  onAccessLost: () => void;
  /** Unit 05: the project's board on the Diagram Service; null keeps the unit 04 browser board. */
  boards?: BoardApi | null;
  /** Unit 05: save status for the title and the leave guard; null when there is none. */
  onBoardState?: (state: BoardState | null) => void;
  /** C1 Q4: the internal authoring tools; off (default): the creator Studio set. */
  authoring?: boolean;
  /** C1: New story from the workspace header; pending opens the story dialog once. */
  newStory?: { pending: boolean; done: () => void };
}

export default function TutorWorkspace(props: Props) {
  return props.boards ? <SavedBoard {...props} boards={props.boards} /> : <TutorBoard {...props} />;
}

const readLocal = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const removeLocal = (key: string) => { try { localStorage.removeItem(key); } catch { /* storage blocked */ } };

type Phase =
  | { kind: 'loading' } | { kind: 'error'; unsupported: boolean } | { kind: 'moved' }
  | { kind: 'offer'; local: string; confirmDiscard: boolean; board: Loaded; chat: Loaded }
  | { kind: 'ready'; generation: number; board: Loaded; chat: Loaded; upload?: string };
const IDLE: BoardState = { status: 'idle', unsafe: false };

/**
 * Unit 05 (A1): loads the project's board and the member's own chat, offers this browser's unit 04 board (A1.6), then
 * autosaves both (A1.5, A1.7). Load failures show Retry and never fall back to a browser or an empty board.
 */
function SavedBoard(props: Props & { boards: BoardApi }) {
  const { userId, projectId, role, boards, onUnauthorized, onAccessLost, onBoardState } = props;
  const writer = role !== 'VIEWER';
  const key = boardKey(userId, projectId);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [state, setState] = useState<BoardState>(IDLE);
  const session = useRef<Session | null>(null);
  const callbacks = useRef({ onUnauthorized, onAccessLost, onBoardState });
  callbacks.current = { onUnauthorized, onAccessLost, onBoardState };
  const generation = useRef(0);

  const ready = (board: Loaded, chat: Loaded, upload?: string) =>
    setPhase({ kind: 'ready', generation: ++generation.current, board, chat, upload });
  const fetchBoth = () => Promise.all([boards.load(projectId, 'board'), boards.load(projectId, 'chat')]);
  const load = async () => {
    setPhase({ kind: 'loading' });
    try {
      const [board, chat] = await fetchBoth();
      // A1.6: only a writer is asked, only while the project has no board; Viewers' browser copies are left alone.
      const local = writer && board.revision === 0 ? readLocal(key) : null;
      if (local) setPhase({ kind: 'offer', local, confirmDiscard: false, board, chat });
      else ready(board, chat);
    } catch (error) {
      const code = error instanceof BoardApiError ? error.code : 'UNAVAILABLE';
      if (code === 'UNAUTHORIZED') callbacks.current.onUnauthorized();
      else if (code === 'FORBIDDEN' || code === 'PROJECT_NOT_FOUND') callbacks.current.onAccessLost();
      setPhase({ kind: 'error', unsupported: code === 'UNSUPPORTED_FORMAT' });
    }
  };
  useEffect(() => { void load(); }, []);

  // Made in an effect, not during render: a discarded render must never leave a second saver behind.
  const [current, setCurrent] = useState<{ store: SessionStore; generation: number } | null>(null);
  useEffect(() => {
    if (phase.kind !== 'ready') { setCurrent(null); return; }
    const made = new SessionStore({
      api: boards, projectId, storeKey: key, board: phase.board, chat: phase.chat, writer, upload: phase.upload,
      busy: () => !!session.current?.busy,
      onChange: setState,
      // A1.6: the browser copy goes only once the server has confirmed both documents.
      onUploaded: () => removeLocal(key),
      onUnauthorized: () => callbacks.current.onUnauthorized(),
      onAccessLost: () => callbacks.current.onAccessLost(),
      // F10: with the canvas flag off, a project already on the canvas refuses legacy writes; say so instead of "Not saved".
      onReadOnly: () => setPhase({ kind: 'moved' }),
    });
    setCurrent({ store: made, generation: phase.generation });
    setState(made.state);
    return () => made.dispose();
  }, [phase]);
  const store = current?.store ?? null;
  useEffect(() => { callbacks.current.onBoardState?.(store ? state : null); }, [store, state]);
  useEffect(() => () => callbacks.current.onBoardState?.(null), []);

  // Freshness: back on this page with nothing unsaved, a newer board (another member) or chat (another device) is loaded.
  useEffect(() => {
    if (!store) return;
    const refresh = async () => {
      if (store.state.unsafe || session.current?.busy) return;
      try {
        const [board, chat] = await fetchBoth();
        if ((board.revision > store.board.revision || chat.revision > store.chat.revision) && !store.state.unsafe && !session.current?.busy) ready(board, chat);
      } catch { /* the next focus tries again */ }
    };
    const warn = (event: BeforeUnloadEvent) => { if (store.state.unsafe) event.preventDefault(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('beforeunload', warn); };
  }, [store]);

  const save = () => { if (phase.kind === 'offer') ready(phase.board, phase.chat, phase.local); };
  const discard = () => {
    if (phase.kind !== 'offer') return;
    if (!phase.confirmDiscard) { setPhase({ ...phase, confirmDiscard: true }); return; }
    removeLocal(key);
    ready(phase.board, phase.chat);
  };

  const overlay = (children: React.ReactNode) => <div className="diagram-overlay">{children}</div>;
  if (phase.kind === 'loading' || (phase.kind === 'ready' && current?.generation !== phase.generation)) return overlay(<p role="status">Loading board…</p>);
  if (phase.kind === 'moved') return overlay(<section className="access-card" role="alert"><h1>{BOARD_TEXT.moved}</h1><p>{BOARD_TEXT.movedText}</p></section>);
  if (phase.kind === 'error') return overlay(<section className="access-card" role="alert">
    <h1>{phase.unsupported ? BOARD_TEXT.unsupported : BOARD_TEXT.loadError}</h1>{!phase.unsupported && <p>Check your connection and try again.</p>}
    <button type="button" className="v2-board-action" onClick={() => void load()}>Retry load</button>
  </section>);
  if (phase.kind === 'offer') return overlay(phase.confirmDiscard
    ? <section className="access-card" role="alertdialog" aria-label={BOARD_TEXT.discard}>
        <h1>{BOARD_TEXT.discard}</h1>
        <div className="v2-board-actions">
          <button type="button" className="v2-board-action" onClick={() => setPhase({ ...phase, confirmDiscard: false })}>Keep it</button>
          <button type="button" className="v2-board-action primary" onClick={discard}>Discard</button>
        </div>
      </section>
    : <section className="access-card" role="dialog" aria-label={BOARD_TEXT.offer}>
        <h1>{BOARD_TEXT.offer}</h1><p>Members of this project will see its lessons. Your chat stays private to you.</p>
        <div className="v2-board-actions">
          <button type="button" className="v2-board-action" onClick={discard}>Discard</button>
          <button type="button" className="v2-board-action primary" onClick={save}>Save</button>
        </div>
      </section>);

  const notice = state.status === 'conflict'
    ? <section className="diagram-card v2-board-card" role="alert"><strong>{BOARD_TEXT.conflict}</strong>
        <div className="v2-board-actions">
          <button type="button" className="v2-board-action" onClick={() => void load()}>Load latest</button>
          <button type="button" className="v2-board-action" onClick={() => store?.keepMine()}>Keep mine</button>
        </div></section>
    : state.status === 'rejected'
      ? <section className="diagram-card v2-board-card" role="alert"><strong>{state.reason === 'TOO_LARGE' ? BOARD_TEXT.tooLarge : `${BOARD_TEXT.invalid}${state.reason ? ` (${state.reason})` : ''}.`}</strong></section>
      : null;
  return <TutorBoard key={current?.generation} {...props} store={store ?? undefined} notice={writer ? NOTICE.savedWriter : NOTICE.savedViewer}
    onSession={(s) => { session.current = s; }}>{notice}</TutorBoard>;
}

function TutorBoard({ userId, projectId, role, getToken, panel, onUnauthorized, onAccessLost, store, notice, onSession, authoring, newStory, children }: Props & {
  store?: Store; notice?: string; onSession?: (session: Session) => void; children?: React.ReactNode;
}) {
  const baseUrl = process.env.NEXT_PUBLIC_TUTOR_API_URL ?? '';
  const writer = role !== 'VIEWER';
  const callbacks = useRef({ getToken, onUnauthorized, onAccessLost });
  callbacks.current = { getToken, onUnauthorized, onAccessLost };
  // Made once per mount (the session keeps the fetch it was given); callbacks always reach the latest editor state.
  const send = useMemo(() => tutorClient({
    baseUrl, projectId, getToken: () => callbacks.current.getToken(),
    onError: (status) => { if (status === 401) callbacks.current.onUnauthorized(); else if (status === 403 || status === 404) callbacks.current.onAccessLost(); },
  }), [baseUrl, projectId]);
  const { session, fonts } = useTutor({ storeKey: boardKey(userId, projectId), store, fetch: send, exports: false });
  useEffect(() => { onSession?.(session); }, [session]);
  useEffect(() => pruneBoards(userId), [userId]);
  // A role can drop to Viewer while a lesson is playing: stop it, so nothing more is drawn for them.
  useEffect(() => { if (!writer) session.stop(); }, [writer, session]);

  const disabled = !writer ? DISABLED.viewer : !baseUrl ? DISABLED.offline : undefined;
  return <>
    <TutorStyles />
    <TutorFrame fonts={fonts} className="v2-tutor-board">
      <Whiteboard session={session} fonts={fonts} readOnly={!writer} authoring={!!authoring} />
      {children}
      <p className="diagram-notice v2-tutor-notice">{notice ?? (writer ? NOTICE.writer : NOTICE.viewer)}</p>
    </TutorFrame>
    {panel && createPortal(<TutorFrame fonts={fonts} className="v2-tutor-chat">
      <Chat session={session} transcribeUrl="/api/transcribe" fetch={send} exports={false} disabled={disabled} newStory={newStory} />
    </TutorFrame>, panel)}
  </>;
}
