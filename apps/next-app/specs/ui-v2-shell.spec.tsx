import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import WorkspaceShell, { announcePanel, useOtherPanel } from '../src/app/ui-v2/workspace-shell';
import { V2Theme } from '../src/app/ui-v2/theme';

it('keeps the workspace mounted across theme, sidebar and panel changes, and only reports intent', () => {
  const mounted = jest.fn(), unmounted = jest.fn();
  function Canvas() { useEffect(() => { mounted(); return unmounted; }, []); return <main>canvas</main>; }
  const handlers = { onToggleSidebar: jest.fn() };
  const shell = (sidebarOpen: boolean, panelOpen: boolean) => <V2Theme initial="light">
    <WorkspaceShell {...handlers} sidebarOpen={sidebarOpen} panelOpen={panelOpen} title="Title" actions={<button type="button">History</button>} more={<button type="button">Share</button>} account="account"><Canvas /></WorkspaceShell>
  </V2Theme>;
  const view = render(shell(true, false));
  const part = (selector: string) => view.container.querySelector(selector) as Element;

  fireEvent.click(part('.v2-settings-toggle'));
  expect(part('uic-modal.st-modal').hasAttribute('open')).toBe(true);
  fireEvent.click(view.getByText('Dark'));
  expect(part('[data-ui="v2"]').getAttribute('data-theme')).toBe('dark');
  fireEvent.click(part('.v2-sidebar-toggle'));
  expect(handlers.onToggleSidebar).toHaveBeenCalledTimes(1);
  expect(part('.v2-sidebar-toggle').getAttribute('label')).toBe('Close projects sidebar');

  view.rerender(shell(false, true));
  expect(part('.v2-sidebar-toggle').getAttribute('label')).toBe('Open projects sidebar');
  expect(part('.v2-workspace').className).toBe('v2-workspace has-panel');
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
});

it('UI-20: puts every action in the rail and opens More on phones', () => {
  const view = render(<V2Theme initial="light"><WorkspaceShell onToggleSidebar={jest.fn()} sidebarOpen={false} panelOpen={false} title="Title"
    actions={<button type="button">History</button>} more={<button type="button">Share</button>} account="account"><main /></WorkspaceShell></V2Theme>);
  const rail = view.getByRole('navigation', { name: 'Workspace' });
  expect(rail.textContent).toContain('History');
  expect(rail.textContent).toContain('Share');
  expect(view.container.querySelector('.v2-top')!.textContent).toBe('Title');
  const more = view.getByRole('button', { name: 'More actions' });
  fireEvent.click(more);
  expect(more.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByText('Share'));
  expect(more.getAttribute('aria-expanded')).toBe('false');
});

it('UI-20: one panel at a time, across the editor and the Studio', () => {
  const closeMine = jest.fn(), closeTheirs = jest.fn();
  function Both() { useOtherPanel(['projects', 'chat'], closeMine); useOtherPanel(['storyboard'], closeTheirs); return null; }
  render(<Both />);
  act(() => announcePanel('storyboard'));
  expect(closeMine).toHaveBeenCalledTimes(1);
  expect(closeTheirs).not.toHaveBeenCalled();
  act(() => announcePanel('chat'));
  expect(closeTheirs).toHaveBeenCalledTimes(1);
  expect(closeMine).toHaveBeenCalledTimes(1);
});

it('UI-20: the open panel resizes from its edge with the keyboard, keeps the width and resets on double-click', () => {
  localStorage.removeItem('archloom:panel-width');
  const shell = (panelOpen: boolean) => <V2Theme initial="light"><WorkspaceShell onToggleSidebar={jest.fn()} sidebarOpen={false} panelOpen={panelOpen} title="Title"
    actions={<button type="button">AI</button>} account="account"><main /></WorkspaceShell></V2Theme>;
  const view = render(shell(false));
  expect(view.queryByRole('separator')).toBeNull(); // no panel, no edge
  view.rerender(shell(true));
  Object.defineProperty(view.container.querySelector('.v2-stage') as HTMLElement, 'clientWidth', { value: 1400 });
  const edge = view.getByRole('separator', { name: 'Resize panel' });
  const root = view.container.querySelector('.v2-workspace') as HTMLElement;
  fireEvent.keyDown(edge, { key: 'ArrowRight' });
  expect(root.style.getPropertyValue('--panel-width')).toBe('316px');
  fireEvent.keyDown(edge, { key: 'End' });
  expect(edge.getAttribute('aria-valuenow')).toBe('720'); // capped, the canvas keeps its room
  fireEvent.keyDown(edge, { key: 'Home' });
  expect(root.style.getPropertyValue('--panel-width')).toBe('300px');
  expect(localStorage.getItem('archloom:panel-width')).toBe('300');
  view.unmount();
  const again = render(shell(true));
  expect((again.container.querySelector('.v2-workspace') as HTMLElement).style.getPropertyValue('--panel-width')).toBe('300px');
  fireEvent.doubleClick(again.getByRole('separator'));
  expect((again.container.querySelector('.v2-workspace') as HTMLElement).style.getPropertyValue('--panel-width')).toBe('');
  expect(localStorage.getItem('archloom:panel-width')).toBeNull();
});

it('UI-23: the rail mark and the house lead Home; the house shows Home as the current page there', () => {
  const onHome = jest.fn();
  const shell = (atHome: boolean, sidebarOpen = false, panelOpen = false) => <V2Theme initial="light"><WorkspaceShell onHome={onHome} atHome={atHome} onToggleSidebar={jest.fn()} sidebarOpen={sidebarOpen} panelOpen={panelOpen} title="Title"
    actions={<button type="button">History</button>} account="account"><main /></WorkspaceShell></V2Theme>;
  const view = render(shell(false));
  const mark = view.getByRole('link', { name: 'Home' });
  expect(mark.getAttribute('href')).toBe('/');
  fireEvent.click(mark);
  const house = view.container.querySelector('uic-icon-button.v2-home-toggle')!;
  expect(house.getAttribute('label')).toBe('Home');
  fireEvent.click(house);
  expect(onHome).toHaveBeenCalledTimes(2);
  view.rerender(shell(true));
  expect(house.classList.contains('is-current')).toBe(true);
  expect(house.getAttribute('label')).toBe('Home, current page');
  // exactly one selected rail item: Home on "/" with nothing open, else the open panel's item
  const selected = () => [house.classList.contains('is-current') && 'home', view.container.querySelector('.v2-workspace.has-sidebar .v2-sidebar-toggle') && 'projects', view.container.querySelector('.v2-workspace.has-panel') && 'panel'].filter(Boolean);
  expect(selected()).toEqual(['home']);
  view.rerender(shell(true, true));
  expect(selected()).toEqual(['projects']);
  view.rerender(shell(true, false, true));
  expect(selected()).toEqual(['panel']);
  view.rerender(shell(false, true));
  expect(selected()).toEqual(['projects']);
  view.rerender(shell(false));
  expect(selected()).toEqual([]);
});
