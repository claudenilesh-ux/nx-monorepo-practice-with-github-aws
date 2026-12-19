'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { AnyCanvasDocument, CanvasSession } from '@nx-learning/canvas-core';
import { SYSTEM_FONTS, TutorFrame, TutorStyles, Whiteboard, type BoardApi } from '@nx-learning/canvas-web';
import { LEGACY_TEXT, extent, legacyHistory, loadLegacyView, readOnlySession, recheckLegacyView, type LegacyApis, type LegacyView } from '@nx-learning/canvas-sync';
import CanvasHistory, { historyIcon } from './canvas-history';
import { CANVAS_TEXT } from './canvas-workspace';
import { announcePanel, useOtherPanel } from './workspace-shell';

/**
 * V2.03D R3.11 (spec 03-r3-11-legacy-read-only.spec.md §5, UI-24 V01): a project still on its legacy rows, read only.
 * The rows are read with GETs and converted in memory (loadLegacyView); the board is a store-less session (no
 * CanvasStore, DocumentSync, tutor or local storage), so nothing here can write anything anywhere, for every role.
 * `onCanvas` absent (EP-3, the canvas document is off): a project that is not proven legacy is the unavailable state.
 */
type Phase = { kind: 'loading' } | { kind: 'error'; cx: boolean } | { kind: 'view'; view: Extract<LegacyView, { kind: 'content' | 'empty' }>; n: number };
export const LEGACY_CX = "This diagram can't be shown here.";

export default function LegacyWorkspace({ projectId, apis, panel, header, onLegacy, onCanvas, onUnauthorized, onAccessLost }: {
  projectId: string;
  /** null: the Diagram Service is not configured; nothing can be proven, so the unavailable state */
  apis: LegacyApis | null;
  panel: HTMLElement | null;
  header?: { start: HTMLElement | null };
  onCanvas?: () => void;
  onLegacy?: (on: boolean) => void;
  onUnauthorized: () => void;
  onAccessLost: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [historyOpen, setHistoryOpen] = useState(false);
  useOtherPanel(['studio-history'], () => setHistoryOpen(false)); // UI-20: one panel at a time
  const [preview, setPreview] = useState<{ id: string; document: AnyCanvasDocument } | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { if (!historyOpen) { setPreview(null); setCollapsed(false); } }, [historyOpen]);
  const callbacks = useRef({ onCanvas, onUnauthorized, onAccessLost });
  callbacks.current = { onCanvas, onUnauthorized, onAccessLost };
  const loads = useRef(0), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { onLegacy?.(true); return () => onLegacy?.(false); }, [onLegacy]);

  /** §5.2: one load at a time counts; anything else drops its answer. */
  const load = async () => {
    const mine = ++loads.current;
    setPhase({ kind: 'loading' }); setPreview(null); setHistoryOpen(false);
    const view: LegacyView = apis ? await loadLegacyView(projectId, apis) : { kind: 'unavailable' };
    if (mine !== loads.current || !live.current) return;
    if (view.kind === 'content' || view.kind === 'empty') setPhase({ kind: 'view', view, n: mine });
    else if (view.kind === 'canvas' && callbacks.current.onCanvas) callbacks.current.onCanvas();
    else {
      if (view.kind === 'unauthorized') callbacks.current.onUnauthorized();
      if (view.kind === 'accessLost') callbacks.current.onAccessLost();
      setPhase({ kind: 'error', cx: view.kind === 'refused' });
    }
  };
  useEffect(() => { void load(); }, [projectId]);

  // §5.5 freshness: on focus and on History open, the rows and access again; a newer recheck wins, a reload beats all
  const rechecks = useRef(0);
  const recheck = async () => {
    if (phase.kind !== 'view' || !apis) return;
    const mine = ++rechecks.current, generation = loads.current;
    const now = await recheckLegacyView(projectId, apis, phase.view.fingerprint);
    if (mine !== rechecks.current || generation !== loads.current || !live.current) return;
    if (now.kind === 'reload') void load();
    else if (now.kind === 'unauthorized') { ++loads.current; setPhase({ kind: 'error', cx: false }); callbacks.current.onUnauthorized(); }
    else if (now.kind === 'accessLost') { ++loads.current; setPhase({ kind: 'error', cx: false }); callbacks.current.onAccessLost(); }
    else if (now.kind === 'unavailable' && now.access) { ++loads.current; setPhase({ kind: 'error', cx: false }); } // never answered from the last success
  };
  const latest = useRef(recheck); latest.current = recheck;
  useEffect(() => {
    const focus = () => void latest.current();
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, []);

  const overlay = (children: React.ReactNode) => <div className="diagram-overlay">{children}</div>;
  if (phase.kind === 'loading') return overlay(<p role="status">{CANVAS_TEXT.loading}</p>);
  if (phase.kind === 'error') return overlay(phase.cx
    ? <section className="access-card" role="alert"><h1>{LEGACY_CX}</h1><a className="v2-board-action" href="/ui-v2/editor">All projects</a></section>
    : <section className="access-card" role="alert"><h1>{CANVAS_TEXT.loadError}</h1><p>Check your connection and try again.</p>
        <button type="button" className="v2-board-action" onClick={() => void load()}>Retry load</button></section>);

  const { view } = phase;
  const content = view.kind === 'content' ? view : null;
  const history = !view.versionsError ? legacyHistory(content?.versions ?? []) : { versions: async () => { throw new Error('versions'); }, version: async () => { throw new Error('versions'); } };
  const toggle = () => { if (!historyOpen) { announcePanel('studio-history'); void recheck(); } setHistoryOpen(!historyOpen); };
  return <>
    <TutorStyles />
    <LegacyBoard key={`${phase.n}:${preview?.id ?? 'current'}`} document={preview?.document ?? content?.document ?? EMPTY} onRefused={() => setPhase({ kind: 'error', cx: true })} />
    {preview && collapsed
      ? <section className="diagram-card v2-board-card legacy-preview-bar" role="status"><strong>{LEGACY_TEXT.preview}</strong>
          <div className="v2-board-actions">
            <button type="button" className="v2-board-action" onClick={() => setCollapsed(false)}>History</button>
            <button type="button" className="v2-board-action primary" onClick={() => { setPreview(null); setCollapsed(false); setHistoryOpen(false); }}>Back to current</button>
          </div></section>
      : <p className="diagram-notice v2-tutor-notice legacy-notice" role="status">{preview ? 'Preview. Close it in History to return to the canvas.' : view.notice}</p>}
    {header?.start && createPortal(<button type="button" className="history-toggle" title="History" aria-expanded={historyOpen} aria-controls="version-history" onClick={toggle}>{historyIcon} <span className="nav-label">History</span></button>, header.start)}
    {panel && createPortal(<TutorFrame fonts={SYSTEM_FONTS} className="v2-tutor-chat"><p className="diagram-notice legacy-chat-notice" role="status">{view.notice}</p></TutorFrame>, panel)}
    {historyOpen && <div hidden={collapsed}>
      <CanvasHistory key={phase.n} api={history} projectId={projectId} writer={false} legacy={{ onRetry: () => void load() }}
        message={null} onMessage={() => undefined} onClose={() => setHistoryOpen(false)}
        onPreview={(document, id) => {
          setPreview(document && id ? { id, document } : null);
          // §5.6 C2: below 768 px the History drawer covers the board, so the preview gets the board and a bar
          if (document && window.matchMedia('(max-width: 767px)').matches) setCollapsed(true);
        }}
        onUnauthorized={onUnauthorized} onAccessLost={onAccessLost} />
    </div>}
  </>;
}

const EMPTY = { format: 1, elements: [], frames: [], lessons: [] } as const satisfies AnyCanvasDocument;

/** F5: a session only from a document recover() accepted; a refused one is the CX card, never an empty board. */
function LegacyBoard({ document, onRefused }: { document: AnyCanvasDocument; onRefused: () => void }) {
  const session = useMemo(() => readOnlySession(document), [document]);
  useEffect(() => { if (!session) onRefused(); }, [session]);
  return session ? <ReadOnlyBoard session={session} /> : null;
}
function ReadOnlyBoard({ session }: { session: CanvasSession }) {
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  // a converted diagram has no pages: show all of it, wherever it was saved (keyed per document, so each preview too)
  const board = useRef<BoardApi>(null);
  useEffect(() => {
    const r = extent(session.scene().els);
    if (!r) return;
    const id = requestAnimationFrame(() => board.current?.frame(r)); // after the canvas has its size
    return () => cancelAnimationFrame(id);
  }, [session]);
  return <TutorFrame fonts={SYSTEM_FONTS} className="v2-tutor-board v2-canvas-preview legacy-board">
    <Whiteboard ref={board} session={session} fonts={SYSTEM_FONTS} readOnly />
  </TutorFrame>;
}
