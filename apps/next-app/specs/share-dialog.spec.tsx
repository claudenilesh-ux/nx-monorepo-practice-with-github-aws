import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShareDialog from '../src/app/editor/share-dialog';
import { ProjectsApiError } from '../src/app/editor/projects-api';

it('shows a retry message without reporting success when lookup is limited', async () => {
  const api = { collaborators: jest.fn().mockResolvedValue([]), grant: jest.fn().mockRejectedValue(new ProjectsApiError('LOOKUP_RATE_LIMITED')), changeRole: jest.fn(), revoke: jest.fn() };
  render(<ShareDialog projectId="project" projectName="Project" api={api} onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={() => undefined} />);
  await waitFor(() => expect(api.collaborators).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'person@example.com' } });
  fireEvent.click(screen.getByText('Grant access'));
  expect((await screen.findByRole('alert')).textContent).toContain('Too many lookup attempts. Please wait a minute and try again.');
  expect(screen.queryByText('Access updated.')).toBeNull();
});

it('defaults to viewer and grants only on explicit submission', async () => {
  const api = { collaborators: jest.fn().mockResolvedValue([]), grant: jest.fn().mockResolvedValue({}), changeRole: jest.fn(), revoke: jest.fn() };
  render(<ShareDialog projectId="project" projectName="Project" api={api} onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={() => undefined} />);
  await waitFor(() => expect(api.collaborators).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'person@example.com' } });
  expect((screen.getByLabelText('Role') as HTMLSelectElement).value).toBe('VIEWER');
  expect(api.grant).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Grant access'));
  await waitFor(() => expect(api.grant).toHaveBeenCalledWith('project', 'person@example.com', 'VIEWER', expect.any(AbortSignal)));
});

it('requests access revalidation when owner permission is lost', async () => {
  const api = { collaborators: jest.fn().mockRejectedValue(new ProjectsApiError('FORBIDDEN')), grant: jest.fn(), changeRole: jest.fn(), revoke: jest.fn() };
  const onAccessLost = jest.fn();
  render(<ShareDialog projectId="project" projectName="Project" api={api} onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={onAccessLost} />);
  await waitFor(() => expect(onAccessLost).toHaveBeenCalled());
});

it('blocks grants while access is being revalidated', async () => {
  const api = { collaborators: jest.fn().mockResolvedValue([]), grant: jest.fn(), changeRole: jest.fn(), revoke: jest.fn() };
  const { container } = render(<ShareDialog projectId="project" projectName="Project" api={api} suspended onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={() => undefined} />);
  await waitFor(() => expect(api.collaborators).toHaveBeenCalled());
  expect((screen.getByText('Grant access') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(container.querySelector('form') as HTMLFormElement);
  expect(api.grant).not.toHaveBeenCalled();
});

it('requires confirmation before removing a collaborator', async () => {
  const member = { id: 'member', userId: 'recipient', role: 'VIEWER' as const, email: null };
  const api = { collaborators: jest.fn().mockResolvedValue([member]), grant: jest.fn(), changeRole: jest.fn(), revoke: jest.fn().mockResolvedValue(undefined) };
  render(<ShareDialog projectId="project" projectName="Project" api={api} onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={() => undefined} />);
  fireEvent.click(await screen.findByLabelText('Remove collaborator'));
  expect(api.revoke).not.toHaveBeenCalled();
  expect(screen.getByText('Confirm remove').getAttribute('variant')).toBe('destructive');
  expect(screen.getByText('Cancel').getAttribute('variant')).toBe('secondary');
  fireEvent.click(screen.getByText('Confirm remove'));
  await waitFor(() => expect(api.revoke).toHaveBeenCalledWith('project', 'member', expect.any(AbortSignal)));
  expect(screen.getByText('Identity unavailable')).toBeTruthy();
});

it('shows the owner and collaborator count after loading', async () => {
  const member = { id: 'member', userId: 'recipient', role: 'VIEWER' as const, email: 'person@example.com' };
  const api = { collaborators: jest.fn().mockResolvedValue([member]), grant: jest.fn(), changeRole: jest.fn(), revoke: jest.fn() };
  render(<ShareDialog projectId="project" projectName="Project" api={api} onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={() => undefined} />);
  expect(await screen.findByText('2 total')).toBeTruthy();
});

it('copies the project URL without granting access and reports success or failure', async () => {
  const writeText = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const api = { collaborators: jest.fn().mockResolvedValue([]), grant: jest.fn(), changeRole: jest.fn(), revoke: jest.fn() };
  render(<ShareDialog projectId="project" projectName="Project" api={api} onClose={() => undefined} onUnauthorized={() => undefined} onAccessLost={() => undefined} />);
  fireEvent.click(screen.getByText('Copy link'));
  expect(await screen.findByText('Link copied.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/editor/project`);
  expect(api.grant).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Copy link'));
  expect(await screen.findByText('Unable to copy link.')).toBeTruthy();
});
