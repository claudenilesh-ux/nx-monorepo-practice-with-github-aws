'use client';
import type { DetailedHTMLProps, HTMLAttributes } from 'react';
import { MAX_VERSIONS, type VersionMetadata } from './diagram-api';
import type { HistoryOutcome, useDiagram } from './use-diagram';
import './version-history.css';

/* Feature 13.06, approved V1 exception: reuses the Copilot panel footprint (UI-04 V03, UI-07 V03) and existing UIC controls. */
type ElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
const Button = 'uic-button' as React.ElementType<ElementProps & { variant?: string; disabled?: boolean }>;
const Icon = 'uic-icon' as React.ElementType<ElementProps & { name?: string; size?: string }>;
type Diagram = ReturnType<typeof useDiagram>;

export const historyIcon = <svg className="history-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>;

/** Failures stay until dismissed; successes are transient feedback in the navbar. */
export const outcomeText: Record<HistoryOutcome, string> = {
  created: 'Version created',
  restored: 'Version restored',
  'restored-newer': 'Version restored. A newer change is now current.',
  limit: `Version limit reached. A project keeps at most ${MAX_VERSIONS} versions.`,
  'not-saved': 'Save the diagram before creating a version.',
  'version-missing': 'This version is no longer available.',
  refused: 'The request was refused. Check your access and try again.',
  reused: 'This request was already used. History has been refreshed.',
};
export const transientOutcome = (outcome: HistoryOutcome | null) => outcome === 'created' || outcome === 'restored' || outcome === 'restored-newer';
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function VersionHistory({ diagram, writer, onClose, onCreate, onRestore }: {
  diagram: Diagram; writer: boolean; onClose: () => void; onCreate: () => void; onRestore: (version: VersionMetadata) => void;
}) {
  const { history, preview, historyOutcome: outcome } = diagram;
  const full = history.versions.length >= MAX_VERSIONS;
  return <aside id="version-history" className="copilot-panel history-panel" aria-label="Version history"
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
    <header>
      <div><strong>History</strong><span>{history.phase === 'ready' || history.versions.length ? `${history.versions.length} of ${MAX_VERSIONS} versions` : 'Saved versions'}</span></div>
      <button type="button" className="copilot-close" aria-label="Close history" onClick={onClose}><Icon name="x" aria-hidden="true" /></button>
    </header>
    <div className="history-body">
      {writer
        ? <Button className="history-create" variant="secondary" disabled={!diagram.canMutateHistory || full} onClick={onCreate}><Icon name="plus" size="sm" aria-hidden="true" /> Create version</Button>
        : <p className="history-note">You can view and preview versions. Only owners and editors can create or restore them.</p>}
      {writer && full && <p className="history-note" role="status">Version limit reached. Existing versions are kept; none are removed automatically.</p>}
      {writer && !full && !diagram.canMutateHistory && !preview && !diagram.historyOperation && <p className="history-note">Save your changes before creating a version.</p>}
      {outcome && !transientOutcome(outcome) && <p className="history-alert" role="alert">{outcomeText[outcome]} <button type="button" onClick={diagram.dismissOutcome}>Dismiss</button></p>}
      {history.phase === 'loading' && !history.versions.length ? <p role="status" className="history-note">Loading versions…</p>
        : history.phase === 'error' ? <p className="history-alert" role="alert">Unable to load versions. <button type="button" onClick={() => void diagram.loadHistory()}>Retry</button></p>
          : history.phase === 'ready' && !history.versions.length ? <div className="history-empty"><strong>No saved versions</strong><p>{writer ? 'Create a version to keep a named checkpoint of this diagram.' : 'Versions created by owners and editors appear here.'}</p></div>
            : <ul className="history-list">{history.versions.map(version => {
              const open = preview?.versionId === version.id;
              return <li key={version.id} className={open ? 'is-open' : undefined}>
                <button type="button" aria-current={open ? 'true' : undefined} disabled={!open && !diagram.canPreview} onClick={() => open ? diagram.closePreview() : void diagram.openPreview(version.id)}>
                  <span className="history-number">V{version.versionNumber}</span>
                  <span className="history-meta"><strong title={version.name}>{version.name}</strong><span>{when(version.createdAt)} · revision {version.sourceRevision}</span></span>
                </button>
                {writer && <Button variant="secondary" disabled={!diagram.canRestore} onClick={() => onRestore(version)}>Restore</Button>}
              </li>;
            })}</ul>}
    </div>
  </aside>;
}
