"use client";
import { useEffect, useState, type ComponentProps, type FunctionComponent } from 'react';
import { UserButton } from '@clerk/nextjs';
import ProjectCanvas from '../../../editor/project-canvas';
import VersionHistory, { historyIcon } from '../../../editor/version-history';
import type { Snapshot } from '../../../editor/diagram-mapper';
import '../../../editor/diagram-persistence.css';
import WorkspaceShell, { ACCOUNT_APPEARANCE } from '../../workspace-shell';

/**
 * The V2 shell around the real canvas, sidebar and history panel, with fixtures only: no project or diagram API
 * call and nothing saved. It exists to review layout and styles before the shell is wired into the editor.
 */
const el = (tag: string) => tag as unknown as FunctionComponent<Record<string, unknown>>;
const Sidebar = el('sic-sidebar');
const Button = el('uic-button');
const Icon = el('uic-icon');

const PROJECTS = ['Kafka fundamentals', 'RAG architecture'].map((name, index) => ({ id: String(index), name, slug: String(index), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }));
const SNAPSHOT: Snapshot = {
  nodes: [{ id: 'a', componentId: 'backend', position: { x: 160, y: 330 } }, { id: 'b', componentId: 'postgresql', position: { x: 330, y: 430 } }],
  edges: [{ id: 'e', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }],
};
const VERSIONS = [[2, 'Before consumers', 14], [1, 'First draft', 6]].map(([versionNumber, name, sourceRevision]) => ({ id: `v${versionNumber}`, versionNumber: versionNumber as number, name: name as string, sourceRevision: sourceRevision as number, createdBy: 'fixture', createdAt: '2026-01-01T00:00:00.000Z' }));

export default function WorkspaceFixture() {
  const [ready, setReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [panel, setPanel] = useState<'ai' | 'history' | null>(null);
  const [unknown, setUnknown] = useState(false);
  const [preview, setPreview] = useState<(typeof VERSIONS)[number] | null>(null);
  useEffect(() => { void import('@nx-learning/shared-sections').then(() => { setSidebarOpen(window.innerWidth >= 768); setReady(true); }); }, []);
  useEffect(() => {
    const update = () => setNarrow(window.innerWidth < 1200);
    update(); window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  useEffect(() => { if (narrow && panel) setSidebarOpen(false); }, [narrow, panel]);
  const open = (next: 'ai' | 'history') => { if (narrow) setSidebarOpen(false); setPanel(current => current === next ? null : next); };
  const diagram = {
    history: { phase: 'ready', versions: VERSIONS }, preview: preview && { versionId: preview.id }, historyOutcome: null, historyOperation: null,
    canPreview: true, canRestore: true, canMutateHistory: true, dismissOutcome: () => undefined, loadHistory: async () => undefined,
    openPreview: async (id: string) => setPreview(VERSIONS.find(version => version.id === id) ?? null), closePreview: () => setPreview(null),
  } as unknown as ComponentProps<typeof VersionHistory>['diagram'];
  if (!ready) return <p role="status">Loading fixture…</p>;
  return <WorkspaceShell sidebarOpen={sidebarOpen} panelOpen={!!panel}
    onToggleSidebar={() => { if (narrow) setPanel(null); setSidebarOpen(value => !value); }}
    onShowCanvas={() => setPanel(null)} onShowPanel={() => { if (!panel) open('ai'); }}
    title={<><strong>Kafka fundamentals</strong><span className="v2-subtitle">Fixture · nothing is saved</span></>}
    account={<UserButton appearance={ACCOUNT_APPEARANCE} />}
    actions={<div className="workspace-actions">
      <Button className="save-button" title="Save (shows the unknown-outcome card)" variant="secondary" onClick={() => setUnknown(true)}><Icon name="save" aria-hidden="true" /> <span className="nav-label">Save</span></Button>
      <button type="button" title="History" className="history-toggle" aria-expanded={panel === 'history'} aria-controls="version-history" onClick={() => open('history')}>{historyIcon} <span className="nav-label">History</span></button>
      <Button variant="secondary" title="Share is not part of this fixture" disabled><Icon name="share-2" /> <span className="nav-label">Share</span></Button>
      <button type="button" title="AI" className="copilot-toggle" aria-expanded={panel === 'ai'} aria-controls="ai-copilot" onClick={() => open('ai')}><Icon name="sparkles" /> <span className="nav-label">AI</span></button>
    </div>}>
    <main className={`editor-workspace${sidebarOpen ? ' has-sidebar' : ''}${panel ? ' has-copilot' : ''}${panel === 'history' ? ' has-history' : ''}`}
      style={{ position: 'relative', flex: 1, minHeight: 0, margin: 0, padding: 0, maxWidth: 'none' }}>
      {panel === 'ai' && <><div className="copilot-backdrop" aria-hidden="true" onClick={() => setPanel(null)} /><aside id="ai-copilot" className="copilot-panel" aria-label="AI Copilot"><header><div><strong>AI Copilot</strong><span>Coming soon</span></div><Icon name="sparkles" aria-hidden="true" /><button type="button" className="copilot-close" aria-label="Close AI Copilot" onClick={() => setPanel(null)}><Icon name="x" aria-hidden="true" /></button></header><div className="copilot-info"><span className="copilot-icon"><Icon name="sparkles" aria-hidden="true" /></span><div><strong>Architecture assistant</strong><p>Guidance and generation will be available in a future release.</p></div></div></aside></>}
      {panel === 'history' && <VersionHistory diagram={diagram} writer onClose={() => setPanel(null)} onCreate={() => undefined} onRestore={() => undefined} />}
      <Sidebar isOpen={sidebarOpen} activeTab="mine" projects={PROJECTS} selectedId="0" onsidebar-close={() => setSidebarOpen(false)}><span slot="brand" className="v2-wordmark">ARCH<b>LOOM</b></span></Sidebar>
      <div style={{ height: '100%' }}>
        <ProjectCanvas appearance="v2" snapshot={SNAPSHOT} sidebarOpen={sidebarOpen} copilotOpen={!!panel} blocked={panel === 'ai' && narrow} editable={!preview}>
          {preview && <section className="preview-banner" aria-live="polite"><strong>Viewing version V{preview.versionNumber} · Read-only</strong><Button variant="secondary" onClick={() => setPreview(null)}>Back to current</Button></section>}
          {unknown && !preview && <section className="diagram-card" role="alert"><strong>Save outcome unknown</strong><p>We could not confirm whether your last save reached the server. Your draft is kept.</p><Button variant="secondary" onClick={() => setUnknown(false)}>Retry save</Button></section>}
        </ProjectCanvas>
      </div>
    </main>
  </WorkspaceShell>;
}
