/** @jest-environment jsdom */
import './sic-project-dialog';
import type { SicProjectDialog } from './sic-project-dialog';

it('blocks invalid and duplicate names and emits normalized valid data', async () => {
  const dialog = document.createElement('sic-project-dialog') as SicProjectDialog;
  dialog.projects = [{ id: '1', name: 'Existing', slug: 'existing' }];
  document.body.append(dialog);
  await dialog.updateComplete;
  const input = dialog.shadowRoot?.querySelector('uic-input');
  const save = () => dialog.shadowRoot?.querySelector('uic-button[slot=footer]:last-of-type');
  let result: unknown;
  dialog.addEventListener('project-submit', event => result = (event as CustomEvent).detail);
  input?.dispatchEvent(new CustomEvent('uic-change', { detail: { value: 'Existing' } }));
  await dialog.updateComplete;
  expect(save()?.hasAttribute('disabled')).toBe(true);
  input?.dispatchEvent(new CustomEvent('uic-change', { detail: { value: ' My  Project ' } }));
  await dialog.updateComplete;
  save()?.dispatchEvent(new Event('click'));
  expect(result).toEqual({ name: 'My Project', slug: 'my-project' });
  dialog.remove();
});

it('presents contextual descriptions and preserves the slug preview', async () => {
  const dialog = document.createElement('sic-project-dialog') as SicProjectDialog;
  document.body.append(dialog);
  await dialog.updateComplete;
  expect(dialog.shadowRoot?.querySelector('[slot=description]')?.textContent).toContain('workspace');
  expect(dialog.shadowRoot?.querySelector('.slug')).not.toBeNull();
  dialog.mode = 'delete';
  dialog.project = { id: '1', name: 'Existing', slug: 'existing' };
  await dialog.updateComplete;
  expect(dialog.shadowRoot?.querySelector('[slot=description]')?.textContent).toContain('collaborator access');
  expect(dialog.shadowRoot?.textContent).toContain('Existing');
  dialog.remove();
});

it('disables submission while pending and displays errors', async () => {
  const dialog = document.createElement('sic-project-dialog') as SicProjectDialog;
  dialog.pending = true;
  dialog.storageError = 'Unable to save project.';
  document.body.append(dialog);
  await dialog.updateComplete;
  expect(dialog.shadowRoot?.querySelector('[role=status]')?.textContent).toContain('Saving');
  expect(dialog.shadowRoot?.querySelector('[role=alert]')?.textContent).toContain('Unable to save project.');
  const submit = dialog.shadowRoot?.querySelector('uic-button[slot=footer]:last-of-type');
  expect(submit?.hasAttribute('disabled')).toBe(true);
  let submits = 0;
  dialog.addEventListener('project-submit', () => submits++);
  submit?.dispatchEvent(new Event('click'));
  expect(submits).toBe(0);
  dialog.remove();
});
