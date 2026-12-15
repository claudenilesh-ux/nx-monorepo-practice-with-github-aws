"use client";
import { useEffect, useRef, useState, type FunctionComponent, type ReactNode, type Ref } from 'react';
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
  title: ReactNode;
  /** UI-20: the panel buttons (Storyboard, History, AI Chat), icons in the rail. */
  actions: ReactNode;
  /** UI-20: the other actions (Share, New story, Export, Save): in the rail on wider screens, behind More on phones. */
  more?: ReactNode;
  account: ReactNode;
  /** The existing workspace element. It stays mounted across every theme, sidebar, panel and view change. */
  children: ReactNode;
}

/** UI-20: the panels that share the one panel place. The editor owns projects, chat and history; the Studio the rest. */
export type PanelName = 'projects' | 'chat' | 'history' | 'studio-history' | 'storyboard' | 'inspector';
const PANEL_EVENT = 'archloom:panel';
/** Say a panel is opening, so whichever other panel is open closes. */
export const announcePanel = (name: PanelName) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<PanelName>(PANEL_EVENT, { detail: name })); };
/** Close `mine` when a panel that is not one of them opens. */
export function useOtherPanel(mine: PanelName[], close: () => void) {
  const latest = useRef(close); latest.current = close;
  const key = mine.join();
  useEffect(() => {
    const own = key.split(',');
    const on = (event: Event) => { if (!own.includes((event as CustomEvent<PanelName>).detail)) latest.current(); };
    window.addEventListener(PANEL_EVENT, on);
    return () => window.removeEventListener(PANEL_EVENT, on);
  }, [key]);
}

/** V2 chrome around the existing editor: presentation only, no project, diagram or access logic. */
export default function WorkspaceShell({ sidebarOpen, onToggleSidebar, sidebarToggle, panelOpen, title, actions, more, account, children }: Props) {
  const { theme, toggle } = useV2Theme();
  const sidebarLabel = sidebarOpen ? 'Close projects sidebar' : 'Open projects sidebar';
  const [moreOpen, setMoreOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The mobile panel view hides the canvas and header cards (CSS), so keyboard focus moves into the panel.
  useEffect(() => { if (panelOpen && window.innerWidth < 768) root.current?.querySelector<HTMLElement>('.copilot-close')?.focus(); }, [panelOpen]);
  return <div ref={root} className={`v2-workspace${sidebarOpen ? ' has-sidebar' : ''}${panelOpen ? ' has-panel' : ''}`}>
    {/* UI-20: the rail holds every panel and action; panels open one at a time beside it */}
    <nav className="v2-rail" aria-label="Workspace">
      <span className="v2-mark" aria-hidden="true">A</span>
      <IconButton className="v2-sidebar-toggle" ref={sidebarToggle} icon="folder" label={sidebarLabel} title="Projects" expanded={String(sidebarOpen)} onClick={onToggleSidebar} />
      <div className="v2-rail-group">{actions}</div>
      {more && <div className={`v2-rail-more${moreOpen ? ' is-open' : ''}`}>
        {/* Phones only (CSS); on wider screens the items always show. */}
        <button type="button" className="v2-rail-more-toggle" aria-label="More actions" title="More" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </button>
        <div className="v2-rail-group v2-rail-more-items" onClick={() => setMoreOpen(false)}>{more}</div>
      </div>}
      <IconButton className="v2-theme-toggle" icon={theme === 'dark' ? 'sun' : 'moon'} label="Dark theme" title="Dark theme" pressed={String(theme === 'dark')} onClick={toggle} />
      {account}
    </nav>
    <div className="v2-stage">
      <div className="v2-top"><div className="v2-top-row">
        <header className="v2-title">{title}</header>
      </div></div>
      {children}
    </div>
  </div>;
}
