import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import WorkspaceShell from '../src/app/ui-v2/workspace-shell';
import { V2Theme } from '../src/app/ui-v2/theme';

it('keeps the workspace mounted across theme, sidebar and panel changes, and only reports intent', () => {
  const mounted = jest.fn(), unmounted = jest.fn();
  function Canvas() { useEffect(() => { mounted(); return unmounted; }, []); return <main>canvas</main>; }
  const handlers = { onToggleSidebar: jest.fn(), onShowCanvas: jest.fn(), onShowPanel: jest.fn() };
  const shell = (sidebarOpen: boolean, panelOpen: boolean) => <V2Theme initial="light">
    <WorkspaceShell {...handlers} sidebarOpen={sidebarOpen} panelOpen={panelOpen} title="Title" actions={<button type="button">Save</button>} account="account"><Canvas /></WorkspaceShell>
  </V2Theme>;
  const view = render(shell(true, false));
  const part = (selector: string) => view.container.querySelector(selector) as Element;

  fireEvent.click(part('.v2-theme-toggle'));
  expect(part('[data-ui="v2"]').getAttribute('data-theme')).toBe('dark');
  fireEvent.click(part('.v2-sidebar-toggle'));
  fireEvent.click(screen.getByText('Panel'));
  fireEvent.click(screen.getByText('Canvas'));
  expect(Object.values(handlers).map(handler => handler.mock.calls.length)).toEqual([1, 1, 1]);
  expect(part('.v2-sidebar-toggle').getAttribute('label')).toBe('Close projects sidebar');

  view.rerender(shell(false, true));
  expect(part('.v2-sidebar-toggle').getAttribute('label')).toBe('Open projects sidebar');
  expect(screen.getByText('Panel').getAttribute('aria-pressed')).toBe('true');
  expect(part('.v2-workspace').className).toBe('v2-workspace has-panel');
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
});
