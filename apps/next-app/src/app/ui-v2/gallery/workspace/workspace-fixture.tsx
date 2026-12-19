"use client";
import { useEffect, useMemo, useRef, useState, type FunctionComponent } from 'react';
import { UserButton } from '@clerk/nextjs';
import { fromSnapshot, MIGRATION_LOOK, upgradeToFormat2, CanvasSession, type AnyCanvasDocument } from '@nx-learning/canvas-core';
import { TutorFrame, TutorStyles, Whiteboard, useTutor, type BoardApi } from '@nx-learning/canvas-web';
import type { CanvasApi, VersionMeta } from '@nx-learning/canvas-sync';
import CanvasHistory, { historyIcon } from '../../canvas-history';
import type { DocumentSync } from '../../board-sync';
import '../../canvas-shell.css'; // the shared shell (R1.1); the editor gets it through project-canvas.tsx
import '../../../editor/diagram-persistence.css'; // the real V2 editor loads it too (editor.tsx); same cascade as the workspace
import '../../canvas-workspace.css';
import WorkspaceShell, { ACCOUNT_APPEARANCE } from '../../workspace-shell';

/**
 * The V2 shell around the unified canvas (the Whiteboard engine), sidebar and canvas History, with fixtures only:
 * no project, canvas or tutor API call, nothing kept in this browser and nothing saved (V2.03D R2.1).
 */
const el = (tag: string) => tag as unknown as FunctionComponent<Record<string, unknown>>;
const Sidebar = el('sic-sidebar');
const Button = el('uic-button');
const Icon = el('uic-icon');

const PROJECTS = ['Kafka fundamentals', 'RAG architecture'].map((name, index) => ({ id: String(index), name, slug: String(index), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }));
/** The same synthetic architecture as before (a backend writing to PostgreSQL), as a canvas document. */
function fixtureDocument(): AnyCanvasDocument {
  const snapshot = fromSnapshot({
    nodes: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', componentId: 'backend', position: { x: 160, y: 330 } }, { id: 'bbbbbbbb-0000-4000-8000-000000000002', componentId: 'postgresql', position: { x: 330, y: 430 } }],
    edges: [{ id: 'eeeeeeee-0000-4000-8000-000000000003', source: 'aaaaaaaa-0000-4000-8000-000000000001', target: 'bbbbbbbb-0000-4000-8000-000000000002', sourceHandle: 'out', targetHandle: 'in' }],
  }, MIGRATION_LOOK);
  if (!snapshot.ok) throw new Error('fixture snapshot');
  const upgraded = upgradeToFormat2({ format: 1, elements: snapshot.els.map((e) => (e.type === 'arrow' ? { ...e, startPort: 'out', endPort: 'in' } : e)), frames: [], lessons: [] });
  if (!upgraded.ok) throw new Error('fixture document');
  return upgraded.document;
}
const VERSIONS: VersionMeta[] = [[2, 'Before consumers', 14], [1, 'First draft', 6]].map(([versionNumber, name, sourceRevision]) => ({ id: `v${versionNumber}`, versionNumber: versionNumber as number, name: name as string, sourceRevision: sourceRevision as number, kind: 'CANVAS', createdBy: 'fixture', createdAt: '2026-01-01T00:00:00.000Z' }));
/** Answers from memory: History lists and previews the fixture versions; nothing is created or restored. */
const refused = async () => { throw new Error('Fixture: nothing is saved'); };
const API = { versions: async () => VERSIONS, version: async (_p: string, id: string) => ({ ...VERSIONS.find((v) => v.id === id), document: fixtureDocument() }), createVersion: refused, restore: refused, load: refused, save: refused } as unknown as CanvasApi;
const SYNC = { revision: 14, hold: async () => undefined, release: () => undefined, rebase: () => undefined } as unknown as DocumentSync;
/** The board's store: it opens the fixture document and keeps nothing (never this browser's storage). */
const FIXTURE_STORE = { getItem: (key: string) => (key.endsWith('.canvas') ? JSON.stringify(fixtureDocument()) : null), setItem: () => undefined };
const noNetwork = (async () => { throw new Error('Fixture: no network'); }) as unknown as typeof fetch;

type Box = { left: number; right: number; top: number; bottom: number };
const PAD = 48; // as canvas-core fit()
/**
 * The world rectangle for Whiteboard.frame() that puts `content` fully inside the part of the board no overlay covers
 * (the sidebar or the History panel over the board at narrow widths). An overlay that covers most of the board is
 * ignored: the board is not on display then. Fixture only; the workspace keeps its own camera.
 */
export function frameRect(content: { x: number; y: number; w: number; h: number }, board: Box, overlays: Box[]) {
  const w = board.right - board.left, h = board.bottom - board.top;
  let left = 0, right = 0;
  for (const o of overlays) {
    if (o.right <= board.left || o.left >= board.right || o.bottom <= board.top || o.top >= board.bottom) continue;
    const covers = Math.min(o.right, board.right) - Math.max(o.left, board.left);
    if (covers > w * 0.6) continue;
    if (o.left <= board.left) left = Math.max(left, o.right - board.left); else right = Math.max(right, board.right - o.left);
  }
  const free = w - left - right, z = Math.max(0.15, Math.min(1.6, (free - PAD) / content.w, (h - PAD) / content.h));
  const cx = content.x + content.w / 2 - (left + free / 2 - w / 2) / z, cy = content.y + content.h / 2;
  const fw = (w - PAD) / z, fh = (h - PAD) / z; // fit() of this rectangle gives exactly zoom z centred on (cx, cy)
  return { x: cx - fw / 2, y: cy - fh / 2, w: fw, h: fh };
}

export default function WorkspaceFixture() {
  const [ready, setReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [panel, setPanel] = useState<'ai' | 'history' | null>(null);
  const [unknown, setUnknown] = useState(false);
  const [preview, setPreview] = useState<AnyCanvasDocument | null>(null);
  const { session: tutor, fonts } = useTutor({ storeKey: 'archloom.gallery.fixture', store: FIXTURE_STORE, fetch: noNetwork, exports: false, document: true });
  const session = tutor as CanvasSession;
  // a version opens read only in its own session, as in the workspace: nothing in it reaches the fixture board
  const previewSession = useMemo(() => { if (!preview) return null; const s = new CanvasSession({ endpoint: '', fetch: noNetwork }); s.recover(preview); return s; }, [preview]);
  // History shows a version only while it is open: closing it by any path (its close button, the History or AI
  // toggle, the sidebar toggle) returns to the editable board
  useEffect(() => { if (panel !== 'history') setPreview(null); }, [panel]);
  // Back to current also clears the version selected in History: the panel opens again with nothing selected
  const [historyKey, setHistoryKey] = useState(0);
  const backToCurrent = () => { setPreview(null); setHistoryKey((k) => k + 1); };
  // Fit the fixture's diagram into the visible part of the board whenever the board or what covers it changes
  const board = useRef<BoardApi>(null);
  const shown = previewSession ?? session;
  useEffect(() => {
    const frame = () => {
      const canvas = document.querySelector('.v2-canvas-board canvas'), els = shown.scene().els;
      if (!canvas || !els.length) return false;
      const xs = els.flatMap((e) => [e.x, e.x + e.w]), ys = els.flatMap((e) => [e.y, e.y + e.h]);
      const content = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      const overlays = [...document.querySelectorAll('sic-sidebar, #version-history, #ai-copilot')].map((o) => o.getBoundingClientRect()).filter((r) => r.width && r.height);
      board.current?.frame(frameRect(content, canvas.getBoundingClientRect(), overlays));
      return true;
    };
    let framed = frame();
    const stop = shown.subscribe(() => { if (!framed) framed = frame(); }); // the document arrives from the store after mount
    const later = window.setTimeout(frame, 350); // after the sidebar and panel transitions
    window.addEventListener('resize', frame);
    return () => { stop(); window.clearTimeout(later); window.removeEventListener('resize', frame); };
  }, [shown, ready, sidebarOpen, panel]);
  useEffect(() => { void import('@nx-learning/shared-sections').then(() => { setSidebarOpen(window.innerWidth >= 768); setReady(true); }); }, []);
  useEffect(() => {
    const update = () => setNarrow(window.innerWidth < 1200);
    update(); window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  useEffect(() => { if (narrow && panel) setSidebarOpen(false); }, [narrow, panel]);
  const open = (next: 'ai' | 'history') => { if (narrow) setSidebarOpen(false); setPanel(current => current === next ? null : next); };
  if (!ready) return <p role="status">Loading fixture…</p>;
  return <WorkspaceShell sidebarOpen={sidebarOpen} panelOpen={!!panel}
    onToggleSidebar={() => { if (narrow) setPanel(null); setSidebarOpen(value => !value); }}
    title={<><strong>Kafka fundamentals</strong><span className="v2-subtitle">Fixture · nothing is saved</span></>}
    account={<UserButton appearance={ACCOUNT_APPEARANCE} />}
    actions={<>
      <button type="button" title="History" className="history-toggle" aria-expanded={panel === 'history'} aria-controls="version-history" onClick={() => open('history')}>{historyIcon} <span className="nav-label">History</span></button>
      <button type="button" title="AI" className="copilot-toggle" aria-expanded={panel === 'ai'} aria-controls="ai-copilot" onClick={() => open('ai')}><Icon name="sparkles" /> <span className="nav-label">AI</span></button>
    </>}
    more={<>
      <Button className="save-button" title="Save (shows the unknown-outcome card)" variant="secondary" onClick={() => setUnknown(true)}><Icon name="save" aria-hidden="true" /> <span className="nav-label">Save</span></Button>
      <Button variant="secondary" title="Share is not part of this fixture" disabled><Icon name="share-2" /> <span className="nav-label">Share</span></Button>
    </>}>
    <main className={`editor-workspace${sidebarOpen ? ' has-sidebar' : ''}${panel ? ' has-copilot' : ''}${panel === 'history' ? ' has-history' : ''}`}
      style={{ position: 'relative', flex: 1, minHeight: 0, margin: 0, padding: 0, maxWidth: 'none' }}>
      {panel === 'ai' && <><div className="copilot-backdrop" aria-hidden="true" onClick={() => setPanel(null)} /><aside id="ai-copilot" className="copilot-panel" aria-label="AI Copilot"><header><div><strong>AI Copilot</strong><span>Coming soon</span></div><Icon name="sparkles" aria-hidden="true" /><button type="button" className="copilot-close" aria-label="Close AI Copilot" onClick={() => setPanel(null)}><Icon name="x" aria-hidden="true" /></button></header><div className="copilot-info"><span className="copilot-icon"><Icon name="sparkles" aria-hidden="true" /></span><div><strong>Architecture assistant</strong><p>Guidance and generation will be available in a future release.</p></div></div></aside></>}
      {panel === 'history' && <CanvasHistory key={historyKey} api={API} projectId="fixture" writer edit={{ api: API, sync: SYNC, state: { status: 'idle', unsafe: false }, onRestored: () => undefined, onBusy: () => undefined }} message={null} onMessage={() => undefined}
        onClose={() => { setPreview(null); setPanel(null); }} onPreview={(document) => setPreview(document)} onUnauthorized={() => undefined} onAccessLost={() => undefined} />}
      <Sidebar isOpen={sidebarOpen} activeTab="mine" projects={PROJECTS} selectedId="0" onsidebar-close={() => setSidebarOpen(false)}><span slot="brand" className="v2-wordmark">ARCH<b>LOOM</b></span></Sidebar>
      <div className="project-canvas-wrap v2-tutor-stage" style={{ height: '100%' }}>
        <TutorStyles />
        <TutorFrame fonts={fonts} className="v2-tutor-board v2-canvas-board">
          <Whiteboard key={preview ? 'preview' : 'canvas'} ref={board} session={shown} fonts={fonts} readOnly={!!preview} />
        </TutorFrame>
        {preview && <section className="preview-banner" aria-live="polite"><strong>Viewing a version · Read-only</strong><Button variant="secondary" onClick={backToCurrent}>Back to current</Button></section>}
        {unknown && !preview && <section className="diagram-card v2-board-card" role="alert"><strong>Save outcome unknown</strong><p>We could not confirm whether your last save reached the server. Your draft is kept.</p><Button variant="secondary" onClick={() => setUnknown(false)}>Retry save</Button></section>}
      </div>
    </main>
  </WorkspaceShell>;
}
