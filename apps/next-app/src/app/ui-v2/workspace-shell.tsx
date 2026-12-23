"use client";
import { createElement, useEffect, useRef, useState, type CSSProperties, type FunctionComponent, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react';
import { ArchloomMark } from './archloom-mark';
import SettingsDialog from './settings-dialog';
import './workspace.css';

const settingsIcon = createElement('uic-icon', { name: 'settings', 'aria-hidden': true });
const IconButton = 'uic-icon-button' as unknown as FunctionComponent<Record<string, unknown>>;

/**
 * For the Clerk `UserButton` in the `account` slot: its 28px trigger gets the V2 control size (44px on mobile).
 * The root provider uses Clerk's dark base theme, so the neutral colour follows the V2 text colour for light mode.
 */
export const ACCOUNT_APPEARANCE = { variables: { colorNeutral: 'var(--text-primary)' }, elements: { userButtonAvatarBox: { width: '32px', height: '32px' }, userButtonTrigger: { justifyContent: 'center', minWidth: 'var(--control-height)', minHeight: 'var(--control-height)' }, userButtonPopoverActionButton: { color: 'var(--text-primary)' } } };

interface Props {
  /** Leads Home: the rail's mark and house button. atHome marks the house as the current page. */
  onHome?: () => void;
  homeHref?: string;
  atHome?: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  /** The editor returns focus here when the sidebar closes itself. */
  sidebarToggle?: Ref<HTMLElement>;
  /** History or AI is showing. One panel at a time. */
  panelOpen: boolean;
  /** The chat fills the stage: a project just opened, its canvas not shown yet. */
  chatFirst?: boolean;
  title: ReactNode;
  /** View controls beside the title (the Studio's Preview/Canvas and aspect switches), so they need no row of their own. */
  tools?: ReactNode;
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

/** UI-20: the open panel's width, dragged or keyed on its edge; kept per browser. */
const WIDTH_KEY = 'archloom:panel-width', MIN_WIDTH = 300, MAX_WIDTH = 720, CANVAS_MIN = 480, STEP = 16;
const readWidth = () => { try { const n = Number(localStorage.getItem(WIDTH_KEY)); return n >= MIN_WIDTH && n <= MAX_WIDTH ? n : null; } catch { return null; } };

function PanelResize({ width, onWidth, stage }: { width: number | null; onWidth: (w: number | null) => void; stage: () => HTMLElement | null }) {
  const max = () => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, (stage()?.clientWidth ?? MAX_WIDTH + CANVAS_MIN) - CANVAS_MIN));
  const current = () => width ?? (stage()?.querySelector<HTMLElement>('.copilot-panel')?.offsetWidth || MIN_WIDTH);
  const set = (w: number, keep = false) => { const n = Math.round(Math.min(max(), Math.max(MIN_WIDTH, w))); onWidth(n); if (keep) try { localStorage.setItem(WIDTH_KEY, String(n)); } catch { /* private mode: the width lasts this visit */ } };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = stage()?.getBoundingClientRect(), gap = parseFloat(getComputedStyle(event.currentTarget).getPropertyValue('--shell-gap')) || 10;
    if (box) set(event.clientX - box.left - gap * 1.5, event.type === 'pointerup');
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const to = event.key === 'ArrowLeft' ? current() - STEP : event.key === 'ArrowRight' ? current() + STEP : event.key === 'Home' ? MIN_WIDTH : event.key === 'End' ? max() : null;
    if (to === null) return;
    event.preventDefault(); set(to, true);
  };
  return <div className="v2-panel-resize" role="separator" aria-orientation="vertical" aria-label="Resize panel" title="Drag to resize. Double-click to reset."
    tabIndex={0} aria-valuemin={MIN_WIDTH} aria-valuemax={MAX_WIDTH} aria-valuenow={Math.round(current())}
    onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); }}
    onPointerMove={drag} onPointerUp={drag} onKeyDown={key}
    onDoubleClick={() => { onWidth(null); try { localStorage.removeItem(WIDTH_KEY); } catch { /* nothing kept */ } }} />;
}

/** V2 chrome around the existing editor: presentation only, no project, diagram or access logic. */
export default function WorkspaceShell({ onHome, homeHref = '/', atHome = false, sidebarOpen, onToggleSidebar, sidebarToggle, panelOpen, chatFirst = false, title, tools, actions, more, account, children }: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  // one selected rail item at a time: Home only while no panel is open over it (developer, 2026-12-21)
  const homeCurrent = atHome && !sidebarOpen && !panelOpen;
  const sidebarLabel = sidebarOpen ? 'Close projects sidebar' : 'Open projects sidebar';
  const [moreOpen, setMoreOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => setWidth(readWidth()), []);
  // The mobile panel view hides the canvas and header cards (CSS), so keyboard focus moves into the panel.
  useEffect(() => { if (panelOpen && !chatFirst && window.innerWidth < 768) root.current?.querySelector<HTMLElement>('.copilot-close')?.focus(); }, [panelOpen, chatFirst]);
  return <div ref={root} className={`v2-workspace${sidebarOpen ? ' has-sidebar' : ''}${panelOpen ? ' has-panel' : ''}${chatFirst ? ' chat-first' : ''}`} style={width ? { '--panel-width': `${width}px` } as CSSProperties : undefined}>
    {/* UI-20: the rail holds every panel and action; panels open one at a time beside it */}
    <nav className="v2-rail" aria-label="Workspace">
      {/* the mark and the house both lead Home ("/"); the mark is hidden on phones, the house stays */}
      {onHome ? <a className="v2-mark-link" href={homeHref} aria-label="Home" title="Home" onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onHome(); }}><ArchloomMark className="v2-mark" size={36} /></a> : <ArchloomMark className="v2-mark" size={36} />}
      {onHome && <IconButton className={`v2-home-toggle${homeCurrent ? ' is-current' : ''}`} icon="house" label={homeCurrent ? 'Home, current page' : 'Home'} title="Home" onClick={onHome} />}
      <IconButton className="v2-sidebar-toggle" ref={sidebarToggle} icon="folder" label={sidebarLabel} title="Projects" expanded={String(sidebarOpen)} onClick={onToggleSidebar} />
      <div className="v2-rail-group">{actions}</div>
      {more && <div className={`v2-rail-more${moreOpen ? ' is-open' : ''}`}>
        {/* Phones only (CSS); on wider screens the items always show. */}
        <button type="button" className="v2-rail-more-toggle" aria-label="More actions" title="More" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </button>
        <div className="v2-rail-group v2-rail-more-items" onClick={() => setMoreOpen(false)}>{more}
          {/* phones: Settings sits here, so the bottom bar keeps full-size targets at 360 px */}
          <button type="button" className="v2-rail-btn v2-settings-in-more" title="Settings" onClick={() => setSettingsOpen(true)}>{settingsIcon}<span className="nav-label">Settings</span></button></div>
      </div>}
      <IconButton className="v2-settings-toggle" icon="settings" label="Settings" title="Settings" expanded={String(settingsOpen)} onClick={() => setSettingsOpen(true)} />
      {account}
    </nav>
    <div ref={stage} className="v2-stage">
      <div className="v2-top"><div className="v2-top-row">
        <header className="v2-title">{title}</header>
        {tools}
      </div></div>
      {children}
      {panelOpen && !chatFirst && <PanelResize width={width} onWidth={setWidth} stage={() => stage.current} />}
    </div>
    <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
  </div>;
}
