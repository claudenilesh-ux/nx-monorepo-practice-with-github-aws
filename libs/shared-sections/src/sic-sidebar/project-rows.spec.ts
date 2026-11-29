/** @jest-environment jsdom */
import './sic-sidebar';
import type { SicSidebar } from './sic-sidebar';

it('renders shared roles without owner actions and forwards selection', async () => {
  const sidebar = document.createElement('sic-sidebar') as SicSidebar;
  sidebar.sharedProjects = [{ id: 'shared', name: 'Shared', slug: 'shared', accessRole: 'VIEWER' }];
  document.body.append(sidebar);
  await sidebar.updateComplete;
  const row = sidebar.shadowRoot?.querySelector('uic-list-item[secondary="Viewer"]') as HTMLElement & { updateComplete: Promise<unknown>; shadowRoot: ShadowRoot };
  expect(row).toBeTruthy();
  await row.updateComplete;
  expect(row.shadowRoot.querySelectorAll('uic-icon-button')).toHaveLength(0);
  let selected = '';
  sidebar.addEventListener('project-select', event => selected = (event as CustomEvent<{ id: string }>).detail.id);
  row.dispatchEvent(new CustomEvent('uic-select', { bubbles: true, composed: true }));
  expect(selected).toBe('shared');
  sidebar.remove();
});

it('distinguishes shared loading, failure and empty states', async () => {
  const sidebar = document.createElement('sic-sidebar') as SicSidebar;
  document.body.append(sidebar);
  sidebar.sharedLoading = true;
  await sidebar.updateComplete;
  expect(sidebar.shadowRoot?.textContent).toContain('Loading shared projects');
  sidebar.sharedLoading = false; sidebar.sharedLoadError = true;
  await sidebar.updateComplete;
  let retries = 0;
  sidebar.addEventListener('shared-retry', () => retries++);
  (sidebar.shadowRoot?.querySelector('[slot="panel-shared"] uic-button') as HTMLElement).click();
  expect(retries).toBe(1);
  sidebar.sharedLoadError = false;
  await sidebar.updateComplete;
  expect(sidebar.shadowRoot?.querySelector('[slot="panel-shared"]')?.textContent).toContain('No projects have been shared with you yet.');
  sidebar.remove();
});

it('renders project rows and forwards actions without selecting', async () => {
  const sidebar = document.createElement('sic-sidebar') as SicSidebar;
  sidebar.projects = [{ id: 'one', name: 'Project One', slug: 'project-one' }];
  sidebar.selectedId = 'one';
  document.body.append(sidebar);
  await sidebar.updateComplete;
  const row = sidebar.shadowRoot?.querySelector('uic-list-item');
  expect(row).not.toBeNull();
  expect(row?.hasAttribute('secondary')).toBe(false);
  let selected = 0;
  let edited = '';
  sidebar.addEventListener('project-select', () => selected++);
  sidebar.addEventListener('project-edit', (event) => edited = (event as CustomEvent<{id: string}>).detail.id);
  row?.dispatchEvent(new CustomEvent('uic-edit', { bubbles: true, composed: true }));
  expect(edited).toBe('one');
  expect(selected).toBe(0);
  sidebar.remove();
});

it('keeps the create action available after selecting among many projects', async () => {
  const sidebar = document.createElement('sic-sidebar') as SicSidebar;
  sidebar.isOpen = true;
  sidebar.projects = Array.from({ length: 30 }, (_, index) => ({ id: String(index), name: `Project ${index}`, slug: `project-${index}` }));
  sidebar.selectedId = '0';
  document.body.append(sidebar);
  await sidebar.updateComplete;
  const button = sidebar.shadowRoot?.querySelector<HTMLElement>('footer uic-button');
  let creates = 0;
  sidebar.addEventListener('project-create', () => creates++);
  expect(button?.hasAttribute('disabled')).toBe(false);
  button?.click();
  expect(creates).toBe(1);
  sidebar.remove();
});
