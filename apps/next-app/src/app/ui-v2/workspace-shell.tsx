"use client";
import { useEffect, useRef, type FunctionComponent, type ReactNode, type Ref } from 'react';
import { useV2Theme } from './theme';
import './workspace.css';

const IconButton = 'uic-icon-button' as unknown as FunctionComponent<Record<string, unknown>>;

/**
 * For the Clerk `UserButton` in the `account` slot: its 28px trigger gets the V2 control size (44px on mobile).
 * The root provider uses Clerk's dark base theme, so the neutral colour follows the V2 text colour for light mode.
 */
export const ACCOUNT_APPEARANCE = { variables: { colorNeutral: 'var(--text-primary)' }, elements: { userButtonAvatarBox: { width: '32px', height: '32px' }, userButtonTrigger: { justifyContent: 'center', minWidth: 'var(--control-height)', minHeight: 'var(--control-height)' }, userButtonPopoverActionButton: { color: 'var(--text-primary)' } } };

interface Props {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  /** The editor returns focus here when the sidebar closes itself. */
  sidebarToggle?: Ref<HTMLElement>;
  /** History or AI is showing. One panel at a time. */
  panelOpen: boolean;
  onShowCanvas: () => void;
  onShowPanel: () => void;
  title: ReactNode;
  actions: ReactNode;
  account: ReactNode;
  /** The existing workspace element. It stays mounted across every theme, sidebar, panel and view change. */
  children: ReactNode;
}

/** V2 chrome around the existing editor: presentation only, no project, diagram or access logic. */
export default function WorkspaceShell({ sidebarOpen, onToggleSidebar, sidebarToggle, panelOpen, onShowCanvas, onShowPanel, title, actions, account, children }: Props) {
  const { theme, toggle } = useV2Theme();
  const sidebarLabel = sidebarOpen ? 'Close projects sidebar' : 'Open projects sidebar';
  const root = useRef<HTMLDivElement>(null);
  // The mobile panel view hides the canvas and header cards (CSS), so keyboard focus moves into the panel.
  useEffect(() => { if (panelOpen && window.innerWidth < 768) root.current?.querySelector<HTMLElement>('.copilot-close')?.focus(); }, [panelOpen]);
  return <div ref={root} className={`v2-workspace${sidebarOpen ? ' has-sidebar' : ''}${panelOpen ? ' has-panel' : ''}`}>
    <div className="v2-rail">
      <span className="v2-mark" aria-hidden="true">A</span>
      <IconButton className="v2-sidebar-toggle" ref={sidebarToggle} icon={sidebarOpen ? 'panel-left-close' : 'panel-left-open'} label={sidebarLabel} title={sidebarLabel} expanded={String(sidebarOpen)} onClick={onToggleSidebar} />
      {/* Mobile only; CSS hides it on wider screens. */}
      <div className="v2-views" role="group" aria-label="Workspace view">
        <button type="button" aria-pressed={!panelOpen} onClick={onShowCanvas}>Canvas</button>
        <button type="button" aria-pressed={panelOpen} onClick={onShowPanel}>Panel</button>
      </div>
      <IconButton className="v2-theme-toggle" icon={theme === 'dark' ? 'sun' : 'moon'} label="Dark theme" title="Dark theme" pressed={String(theme === 'dark')} onClick={toggle} />
      {account}
    </div>
    <div className="v2-stage">
      <div className="v2-top"><div className="v2-top-row">
        <header className="v2-title">{title}</header>
        <div className="v2-actions">{actions}</div>
      </div></div>
      {children}
    </div>
  </div>;
}
