'use client';
import { useEffect, useRef, useState, type DetailedHTMLProps, type HTMLAttributes } from 'react';
import type { AnyCanvasDocument } from '@nx-learning/canvas-core';
import { BoardApiError, LEGACY_TEXT, type LoadedCanvas, type ReadOnlyHistoryApi, type VersionMeta, type WritableHistoryApi } from '@nx-learning/canvas-sync';
import type { BoardState, DocumentSync } from './board-sync';
import './version-history.css';

/**
 * V2.03C-U5 §2.4 (A10): one history for the canvas: CANVAS versions and LEGACY_ARCHITECTURE versions (U4), labelled.
 * Create and restore are server operations with their own operation ID and expectedRevision (G3): restore is committed
 * by POST …/restore (never an autosave of the old document); while it runs the canvas autosave is held, and afterwards
 * the canvas is loaded again so the workspace continues from the restored revision. Restoring an architecture-only
 * version first asks for confirmation (U5-Q5).
 */
type ElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
const Button = 'uic-button' as React.ElementType<ElementProps & { variant?: string; disabled?: boolean }>;
const Icon = 'uic-icon' as React.ElementType<ElementProps & { name?: string; size?: string }>;

export const historyIcon = <svg className="history-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>;

export const MAX_CANVAS_VERSIONS = 50;
export const HISTORY_TEXT = {
  legacyLabel: 'Architecture only, before migration',
  legacyConfirm: 'Restore the architecture from this version?',
  legacyDetail: 'Components and connections are replaced by this version. Stories, scenes and notes on the canvas are kept.',
  unsafe: 'Save your changes before creating or restoring a version.',
  created: 'Version created', restored: 'Version restored',
  limit: `Version limit reached. A project keeps at most ${MAX_CANVAS_VERSIONS} versions.`,
  notSaved: 'Save the canvas before creating a version.',
  conflict: 'The canvas changed elsewhere. Load the latest canvas, then try again.',
  missing: 'This version is no longer available.',
  readOnly: 'This canvas cannot be changed right now.',
  refused: 'The request was refused. Check your access and try again.',
  failed: 'The request did not complete. Check your connection and try again.',
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Create and restore: only with a writable API (F4, R3.11 §5.6), so the read-only legacy History cannot reach them. */
export interface HistoryEdit {
  api: WritableHistoryApi;
  sync: DocumentSync;
  /** The workspace's save state (re-renders this panel when it changes). */
  state: BoardState;
  /** Called with the canvas as loaded after a committed restore, or after a refusal that needs a fresh load. */
  onRestored: (loaded: LoadedCanvas | null) => void;
  /** The canvas is locked while a restore is being committed (G3: no edit is made against the old revision). */
  onBusy: (busy: boolean) => void;
}
interface Props {
  api: ReadOnlyHistoryApi;
  projectId: string;
  /** Role and authority allow writing (route(...).writable); create/restore also need `edit`. */
  writer: boolean;
  /** Absent: view and preview only (CANVAS viewers keep it; the legacy view has none). */
  edit?: HistoryEdit;
  /** R3.11: the legacy view (UI-24 rule 6): a Preview button per row, the legacy footer, Retry reloads the whole view. */
  legacy?: { onRetry: () => void };
  onClose: () => void;
  /** A version's document to show read only, or null to show the canvas again. */
  onPreview: (document: AnyCanvasDocument | null, versionId?: string) => void;
  onUnauthorized: () => void;
  onAccessLost: () => void;
  /** Kept by the workspace: the panel is remounted when the canvas is loaded again after a restore. */
  message: string | null;
  onMessage: (message: string | null) => void;
}

export default function CanvasHistory({ api, projectId, writer: canWrite, edit, legacy, onClose, onPreview, onUnauthorized, onAccessLost, message, onMessage: setMessage }: Props) {
  const writer = canWrite && !!edit;
  const state: BoardState = edit?.state ?? { status: 'idle', unsafe: false };
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [versions, setVersions] = useState<VersionMeta[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<VersionMeta | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []); // StrictMode remounts: set again

  const settled = !state.unsafe && state.status !== 'conflict';
  const full = versions.filter((v) => v.kind === 'CANVAS').length >= MAX_CANVAS_VERSIONS;

  const failure = (error: unknown): string => {
    const code = error instanceof BoardApiError ? error.code : 'UNAVAILABLE';
    if (code === 'UNAUTHORIZED') onUnauthorized();
    if (code === 'FORBIDDEN' || code === 'PROJECT_NOT_FOUND') onAccessLost();
    return code === 'VERSION_LIMIT_REACHED' ? HISTORY_TEXT.limit : code === 'CANVAS_NOT_SAVED' ? HISTORY_TEXT.notSaved
      : code === 'REVISION_CONFLICT' ? HISTORY_TEXT.conflict : code === 'VERSION_NOT_FOUND' ? HISTORY_TEXT.missing
        : code === 'READ_ONLY' ? HISTORY_TEXT.readOnly : code === 'UNAVAILABLE' ? HISTORY_TEXT.failed : HISTORY_TEXT.refused;
  };

  const list = async () => {
    setPhase('loading');
    try { const v = await api.versions(projectId); if (live.current) { setVersions(v); setPhase('ready'); } }
    catch (error) { if (live.current) { failure(error); setPhase('error'); } }
  };
  useEffect(() => { void list(); }, []);

  const open = async (version: VersionMeta) => {
    if (preview === version.id) { setPreview(null); onPreview(null); return; }
    try {
      const full = await api.version(projectId, version.id);
      if (!live.current) return;
      setPreview(version.id); onPreview(full.document, version.id);
    } catch (error) { if (live.current) setMessage(failure(error)); }
  };

  const create = async (name: string) => {
    if (!edit) return;
    const { api, sync } = edit;
    setWorking(true); setMessage(null);
    try {
      await api.createVersion(projectId, { operationId: crypto.randomUUID(), expectedRevision: sync.revision, name: name.trim() });
      if (!live.current) return;
      setNaming(null); setMessage(HISTORY_TEXT.created); await list();
    } catch (error) { if (live.current) setMessage(failure(error)); }
    finally { if (live.current) setWorking(false); }
  };

  /** G3: hold the autosave (waits for a save in flight), commit on the server, then continue from the loaded result. */
  const restore = async (version: VersionMeta) => {
    if (!edit) return;
    const { api, sync, onBusy, onRestored } = edit;
    setConfirm(null); setWorking(true); setMessage(null); onBusy(true);
    await sync.hold();
    let committed = false;
    try {
      await api.restore(projectId, version.id, { operationId: crypto.randomUUID(), expectedRevision: sync.revision });
      committed = true;
      const loaded = await api.load(projectId);
      sync.rebase(loaded.revision, loaded.text);
      setPreview(null); onPreview(null);
      setMessage(HISTORY_TEXT.restored);
      onRestored(loaded);
    } catch (error) {
      if (committed) { onRestored(null); return; } // restored, but the reload failed: the workspace loads again
      sync.release();
      setMessage(failure(error));
      if (error instanceof BoardApiError && (error.code === 'REVISION_CONFLICT' || error.code === 'READ_ONLY')) onRestored(null);
    } finally { onBusy(false); if (live.current) setWorking(false); }
  };

  const ask = (version: VersionMeta) => { if (version.kind === 'LEGACY_ARCHITECTURE') setConfirm(version); else void restore(version); };
  const canChange = writer && settled && !working;

  return <aside id="version-history" className="copilot-panel history-panel v2-canvas-history" aria-label="Version history"
    onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
    <header>
      <div><strong>History</strong><span>{phase === 'ready' ? `${versions.length} versions` : 'Saved versions'}</span></div>
      <button type="button" className="copilot-close" aria-label="Close history" onClick={() => { onPreview(null); onClose(); }}><Icon name="x" aria-hidden="true" /></button>
    </header>
    <div className="history-body">
      {writer
        ? naming === null
          ? <Button className="history-create" variant="secondary" disabled={!canChange || full || (edit?.sync.revision ?? 0) < 1} onClick={() => setNaming('')}><Icon name="plus" size="sm" aria-hidden="true" /> Create version</Button>
          : <form className="history-name" onSubmit={(event) => { event.preventDefault(); if (naming.trim()) void create(naming); }}>
              <label>Version name <input value={naming} maxLength={100} autoFocus placeholder="For example: First draft" onChange={(event) => setNaming(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setNaming(null); } }} /></label>
              <div className="history-name-actions">
                <Button variant="secondary" onClick={() => setNaming(null)}>Cancel</Button>
                <button type="submit" className="v2-board-action primary" disabled={!naming.trim() || !canChange}>Create</button>
              </div>
            </form>
        : <p className="history-note">{legacy ? LEGACY_TEXT.historyFooter : 'You can view and preview versions. Only owners and editors can create or restore them.'}</p>}
      {writer && !settled && <p className="history-note" role="status">{HISTORY_TEXT.unsafe}</p>}
      {message && <p className={message === HISTORY_TEXT.created || message === HISTORY_TEXT.restored ? 'history-note' : 'history-alert'} role={message === HISTORY_TEXT.created || message === HISTORY_TEXT.restored ? 'status' : 'alert'}>
        {message} <button type="button" onClick={() => setMessage(null)}>Dismiss</button></p>}
      {confirm && <section className="history-alert" role="alertdialog" aria-label={HISTORY_TEXT.legacyConfirm}>
        <strong>{HISTORY_TEXT.legacyConfirm}</strong><p>{HISTORY_TEXT.legacyDetail}</p>
        <div className="v2-board-actions">
          <button type="button" className="v2-board-action" onClick={() => setConfirm(null)}>Cancel</button>
          <button type="button" className="v2-board-action primary" onClick={() => void restore(confirm)}>Restore architecture</button>
        </div>
      </section>}
      {phase === 'loading' ? <p role="status" className="history-note">Loading versions…</p>
        : phase === 'error' ? <p className="history-alert" role="alert">{LEGACY_TEXT.versionsError} <button type="button" onClick={() => (legacy ? legacy.onRetry() : void list())}>Retry</button></p>
          : !versions.length ? <div className="history-empty"><strong>No saved versions</strong><p>{writer ? 'Create a version to keep a named checkpoint of this canvas.' : 'Versions created by owners and editors appear here.'}</p></div>
            : <ul className="history-list">{versions.map((version) => {
              const isOpen = preview === version.id;
              return <li key={version.id} className={isOpen ? 'is-open' : undefined}>
                <button type="button" aria-current={isOpen ? 'true' : undefined} disabled={working} onClick={() => void open(version)}>
                  <span className="history-number">V{version.versionNumber}</span>
                  <span className="history-meta"><strong title={version.name}>{version.name}</strong>
                    <span>{version.kind === 'LEGACY_ARCHITECTURE' ? `${HISTORY_TEXT.legacyLabel} · ` : ''}{when(version.createdAt)} · revision {version.sourceRevision}</span></span>
                </button>
                {writer && <Button variant="secondary" disabled={!canChange} onClick={() => ask(version)}>Restore</Button>}
                {legacy && <button type="button" className="v2-board-action history-preview" aria-pressed={isOpen} onClick={() => void open(version)}>{isOpen ? 'Close preview' : 'Preview'}</button>}
              </li>;
            })}</ul>}
    </div>
  </aside>;
}
