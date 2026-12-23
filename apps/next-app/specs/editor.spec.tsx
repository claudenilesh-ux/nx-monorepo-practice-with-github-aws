import { act, fireEvent, render, waitFor } from '@testing-library/react';
import Editor from '../src/app/editor/editor';
let mockUserId = 'first';
let mockSessionId = 'session';
let mockIsLoaded = true;
const mockGetToken = jest.fn(async () => 'token');
const mockSignOut = jest.fn(async (_options: { sessionId: string; redirectUrl: string }) => undefined);
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: mockIsLoaded, isSignedIn: true, userId: mockUserId, sessionId: mockSessionId, getToken: mockGetToken }), useClerk: () => ({ signOut: mockSignOut }), useUser: () => ({ user: null }), UserButton: () => null }));
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace, push: mockPush }) }));
jest.mock('@nx-learning/shared-sections', () => {
  for (const name of ['sic-editor-navbar', 'sic-sidebar', 'sic-project-dialog', 'uic-empty-state', 'uic-button', 'uic-icon']) {
    if (!customElements.get(name)) customElements.define(name, class extends HTMLElement { projects: unknown[] = []; sharedProjects: unknown[] = []; loading = false; });
  }
  return {};
});
// V2.03D R4: the editor is the Canvas V2 workspace on both routes; the canvas itself is tested in editor-v2.spec, so a
// stand-in records the role the workspace opened it with.
jest.mock('../src/app/ui-v2/canvas-workspace', () => ({ __esModule: true, default: ({ role }: { role: string }) => <div aria-label="Project canvas" data-role={role} /> }));
const project = { id: '11111111-1111-4111-8111-111111111111', name: 'First', slug: 'first', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const json = (value: unknown, status = 200) => ({ ok: true, status, json: async () => value }) as Response;
beforeEach(() => { mockUserId = 'first'; mockSessionId = 'session'; mockIsLoaded = true; localStorage.clear(); process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3001'; global.fetch = jest.fn(); });
it('shows a loading state while the session is restoring', async () => {
  mockIsLoaded = false;
  const { getByRole } = render(<Editor projectId={project.id} />);
  expect(getByRole('status').textContent).toMatch(/loading/i);
  await act(async () => undefined);
});
it('opens a project on its chat; Open canvas shows the canvas, which stays mounted', async () => {
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith(`/${project.id}`) ? json({ project: { ...project, accessRole: 'OWNER' } }) : json({ projects: [project] }));
  const { container, findByText, findByLabelText, queryByLabelText } = render(<Editor projectId={project.id} />);
  const canvas = await findByLabelText('Project canvas');
  expect(await findByLabelText('AI Chat')).toBeTruthy();
  expect(container.querySelector('.v2-workspace')?.classList.contains('chat-first')).toBe(true);
  fireEvent.keyDown(document.body, { key: 'Escape' }); // the chat is the page, not a panel to dismiss
  fireEvent.click(await findByText('Open canvas'));
  expect(queryByLabelText('AI Chat')).toBeNull();
  expect(container.querySelector('.v2-workspace')?.classList.contains('chat-first')).toBe(false);
  expect(await findByLabelText('Project canvas')).toBe(canvas);
});
it('toggles the AI Chat without remounting the project canvas', async () => {
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith(`/${project.id}`) ? json({ project: { ...project, accessRole: 'OWNER' } }) : json({ projects: [project] }));
  const { findByText, findByLabelText, queryByLabelText } = render(<Editor projectId={project.id} />);
  const canvas = await findByLabelText('Project canvas');
  fireEvent.click(await findByText('Open canvas'));
  const toggle = await findByText('AI');
  fireEvent.click(toggle);
  expect(await findByLabelText('AI Chat')).toBeTruthy();
  expect(await findByLabelText('Project canvas')).toBe(canvas);
  fireEvent.click(toggle);
  expect(queryByLabelText('AI Chat')).toBeNull();
});
it('offers no AI panel without an open project (the coming-soon placeholder was removed)', async () => {
  jest.mocked(fetch).mockImplementation(async () => json({ projects: [project] }));
  const { queryByText, queryByLabelText } = render(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(queryByText('AI')).toBeNull();
  expect(queryByLabelText('AI Copilot')).toBeNull();
  expect(queryByText('Architecture assistant')).toBeNull();
});
it('loads shared projects on tab entry without placing them in owned projects', async () => {
  const shared = { ...project, accessRole: 'VIEWER' };
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith('/shared') ? json({ projects: [shared] }) : json({ projects: [] }));
  const { container } = render(<Editor />);
  await waitFor(() => expect(container.querySelector('sic-sidebar')).toBeTruthy());
  const sidebar = container.querySelector('sic-sidebar') as HTMLElement & { sharedProjects: unknown[]; projects: unknown[] };
  act(() => sidebar.dispatchEvent(new CustomEvent('tab-change', { detail: { value: 'shared' } })));
  await waitFor(() => expect(sidebar.sharedProjects).toEqual([shared]));
  expect(sidebar.projects).toEqual([]);
});
it('discards a late shared response from a previous identity', async () => {
  let resolveOld!: (response: Response) => void;
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith('/shared') ? mockUserId === 'first' ? new Promise(resolve => { resolveOld = resolve; }) : json({ projects: [] }) : json({ projects: [] }));
  const { container, rerender } = render(<Editor />);
  const sidebar = await waitFor(() => { const node = container.querySelector('sic-sidebar'); if (!node) throw new Error('Sidebar not ready'); return node as HTMLElement & { sharedProjects: unknown[] }; });
  act(() => sidebar.dispatchEvent(new CustomEvent('tab-change', { detail: { value: 'shared' } })));
  await waitFor(() => expect(resolveOld).toBeDefined());
  mockUserId = 'second'; mockSessionId = 'other'; rerender(<Editor />);
  await act(async () => resolveOld(json({ projects: [{ ...project, accessRole: 'EDITOR' }] })));
  await waitFor(() => expect(sidebar.sharedProjects).toEqual([]));
});
it('opens a directly authorized viewer project without relying on the owned list', async () => {
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith(`/${project.id}`) ? json({ project: { ...project, accessRole: 'VIEWER' } }) : json({ projects: [] }));
  const { findByLabelText, queryByText } = render(<Editor projectId={project.id} />);
  expect((await findByLabelText('Project canvas')).getAttribute('data-role')).toBe('VIEWER');
  expect(queryByText('Open canvas')).toBeNull(); // a Viewer cannot ask: the canvas first
  expect(queryByText('Components')).toBeNull();
  expect(queryByText('Connect')).toBeNull();
  expect(queryByText('Share')).toBeNull();
});
it('shows the share action only after owner access is confirmed', async () => {
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith(`/${project.id}`) ? json({ project: { ...project, accessRole: 'OWNER' } }) : json({ projects: [project] }));
  const { findByText } = render(<Editor projectId={project.id} />);
  expect(await findByText('Share')).toBeTruthy();
});
it('keeps the sharing form during same-owner focus revalidation', async () => {
  let finish!: (value: Response) => void;
  let details = 0;
  jest.mocked(fetch).mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith('/collaborators')) return json({ collaborators: [] });
    if (url.endsWith(`/${project.id}`)) return ++details === 1 ? json({ project: { ...project, accessRole: 'OWNER' } }) : new Promise(resolve => { finish = resolve; });
    return json({ projects: [project] });
  });
  const { findByText, getByLabelText, queryByText } = render(<Editor projectId={project.id} />);
  const share = await findByText('Share');
  act(() => share.click());
  const email = await waitFor(() => getByLabelText('Email') as HTMLInputElement);
  fireEvent.change(email, { target: { value: 'draft@example.test' } });
  act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(details).toBe(2));
  expect(queryByText('Grant access')).toBeTruthy();
  expect(email.disabled).toBe(true);
  await act(async () => finish(json({ project: { ...project, accessRole: 'OWNER' } })));
  expect(getByLabelText('Email')).toBe(email);
  expect(email.value).toBe('draft@example.test');
});
it('opens Share from a click that also focuses the window, while access is re-checked', async () => {
  let finish!: (value: Response) => void;
  let details = 0;
  jest.mocked(fetch).mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith('/collaborators')) return json({ collaborators: [] });
    if (url.endsWith(`/${project.id}`)) return ++details === 1 ? json({ project: { ...project, accessRole: 'OWNER' } }) : new Promise(resolve => { finish = resolve; });
    return json({ projects: [project] });
  });
  const { findByText, getByLabelText } = render(<Editor projectId={project.id} />);
  const share = await findByText('Share');
  act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(details).toBe(2));
  expect(share.isConnected).toBe(true);
  act(() => share.click());
  const email = await waitFor(() => getByLabelText('Email') as HTMLInputElement);
  expect(email.disabled).toBe(true);
  await act(async () => finish(json({ project: { ...project, accessRole: 'OWNER' } })));
  await waitFor(() => expect(email.disabled).toBe(false));
});
it('closes the sharing form when owner access is downgraded', async () => {
  let finish!: (value: Response) => void;
  let details = 0;
  jest.mocked(fetch).mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith('/collaborators')) return json({ collaborators: [] });
    if (url.endsWith(`/${project.id}`)) return ++details === 1 ? json({ project: { ...project, accessRole: 'OWNER' } }) : new Promise(resolve => { finish = resolve; });
    return json({ projects: [project] });
  });
  const { findByText, queryByText } = render(<Editor projectId={project.id} />);
  const share = await findByText('Share');
  act(() => share.click());
  await findByText('Grant access');
  act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(details).toBe(2));
  await act(async () => finish(json({ project: { ...project, accessRole: 'VIEWER' } })));
  await waitFor(() => expect(queryByText('Grant access')).toBeNull());
  expect(queryByText('Share')).toBeNull();
});
it('loads server projects without changing legacy storage', async () => {
  const key = 'nx-learning:projects:v1:first';
  const legacy = JSON.stringify([{ id: 'old', name: 'Old', slug: 'old' }]);
  localStorage.setItem(key, legacy);
  jest.mocked(fetch).mockResolvedValue(json({ projects: [project] }));
  const { container, getByText } = render(<Editor />);
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] })?.projects).toHaveLength(1));
  expect(getByText(/local-only/i)).toBeTruthy();
  expect(localStorage.getItem(key)).toBe(legacy);
});
it('ignores late results from a previous identity', async () => {
  let resolveFirst: (value: Response) => void = () => undefined;
  jest.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; })).mockResolvedValueOnce(json({ projects: [] }));
  const { container, rerender } = render(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  mockUserId = 'second'; mockSessionId = 'other'; rerender(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  await act(async () => resolveFirst(json({ projects: [project] })));
  expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] }).projects).toEqual([]);
});
it('prevents duplicate submissions and applies only confirmed create', async () => {
  let resolveCreate: (value: Response) => void = () => undefined;
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [] })).mockImplementationOnce(() => new Promise(resolve => { resolveCreate = resolve; }));
  const { container } = render(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { loading?: boolean }).loading).toBe(false));
  const sidebar = container.querySelector('sic-sidebar');
  const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-create')));
  act(() => { dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'First', slug: 'first' } })); dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'First', slug: 'first' } })); });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([]);
  await act(async () => resolveCreate(json({ project }, 201)));
  await waitFor(() => expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([project]));
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('shows a retry instead of an empty state on load failure', async () => {
  jest.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
  const { findByText, container } = render(<Editor />);
  expect(await findByText('Retry loading projects')).toBeTruthy();
  expect(container.querySelector('uic-empty-state')).toBeNull();
});
it('preserves the form and confirmed data after a conflict', async () => {
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [project] })).mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: { code: 'SLUG_CONFLICT', message: 'duplicate' } }) } as Response);
  const { container } = render(<Editor />);
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] })?.projects).toEqual([project]));
  const sidebar = container.querySelector('sic-sidebar'); const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-create')));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'Other', slug: 'other' } })));
  await waitFor(() => expect(dialog.getAttribute('validationerror')).toMatch(/already exists/));
  expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([project]);
});
it('refreshes after an uncertain mutation without replaying it', async () => {
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [] })).mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce(json({ projects: [project] }));
  const { container } = render(<Editor />);
  await waitFor(() => expect(container.querySelector('uic-empty-state')).not.toBeNull());
  const sidebar = container.querySelector('sic-sidebar'); const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-create')));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'First', slug: 'first' } })));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  await waitFor(() => expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([project]));
  expect(jest.mocked(fetch).mock.calls.map(call => call[1]?.method)).toEqual(['GET', 'POST', 'GET']);
});
it('preserves unreadable legacy data and still loads server projects', async () => {
  const key = 'nx-learning:projects:v1:first'; localStorage.setItem(key, '{broken');
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [project] }));
  const { findByText, container } = render(<Editor />);
  expect(await findByText(/could not be read/i)).toBeTruthy();
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] }).projects).toEqual([project]));
  expect(localStorage.getItem(key)).toBe('{broken');
});
it('renames and deletes only after server confirmation', async () => {
  const renamed = { ...project, name: 'Renamed', slug: 'renamed' };
  let current = project;
  jest.mocked(fetch).mockImplementation(async (input, init) => {
    if (init?.method === 'PATCH') { current = renamed; return json({ project: renamed }); }
    if (init?.method === 'DELETE') return { ok: true, status: 204 } as Response;
    return String(input).endsWith(`/${project.id}`) ? json({ project: { ...current, accessRole: 'OWNER' } }) : json({ projects: [project] });
  });
  const { container } = render(<Editor projectId={project.id} />);
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] })?.projects).toEqual([project]));
  const sidebar = container.querySelector('sic-sidebar'); const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-edit', { detail: { id: project.id } })));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'Renamed', slug: 'renamed' } })));
  await waitFor(() => expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([renamed]));
  await waitFor(() => expect(container.querySelector('.v2-title strong')?.textContent).toBe('Renamed'));
  act(() => sidebar.dispatchEvent(new CustomEvent('project-delete', { detail: { id: project.id } })));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit')));
  await waitFor(() => expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([]));
  expect(container.querySelector('h1')).toBeNull();
});
it('exports validated legacy fields without changing storage', async () => {
  const key = 'nx-learning:projects:v1:first';
  const raw = JSON.stringify([{ id: 'old', name: 'Old', slug: 'old', extra: 'ignored' }]);
  localStorage.setItem(key, raw);
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [] }));
  const create = jest.fn(() => 'blob:backup'); const revoke = jest.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const { findByText } = render(<Editor />);
  const button = await findByText('Export JSON backup');
  act(() => button.click());
  expect(create).toHaveBeenCalledTimes(1);
  expect(revoke).toHaveBeenCalledWith('blob:backup');
  expect(click).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(key)).toBe(raw);
  click.mockRestore();
});
it('ignores a late mutation after a session change', async () => {
  let finish: (value: Response) => void = () => undefined;
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [] })).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(json({ projects: [] }));
  const { container, rerender } = render(<Editor />);
  await waitFor(() => expect(container.querySelector('uic-empty-state')).not.toBeNull());
  const sidebar = container.querySelector('sic-sidebar'); const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-create')));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'First', slug: 'first' } })));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  mockSessionId = 'new-session'; rerender(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  await act(async () => finish(json({ project }, 201)));
  expect((sidebar as HTMLElement & { projects: unknown[] }).projects).toEqual([]);
});

it('ends only the rejected session and clears protected projects after 401', async () => {
  mockSignOut.mockClear();
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [project] })).mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'test' } }) } as Response);
  const { container } = render(<Editor />);
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] })?.projects).toEqual([project]));
  const sidebar = container.querySelector('sic-sidebar'); const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-create')));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'Second', slug: 'second' } })));
  await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ sessionId: 'session', redirectUrl: '/sign-in' }));
  expect(container.querySelector('sic-sidebar')).toBeNull();
  expect(container.textContent).not.toContain('First');
});

it('keeps the rejected session blocked when sign-out fails', async () => {
  mockSignOut.mockRejectedValueOnce(new Error('unavailable'));
  jest.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'test' } }) } as Response);
  const { findByText, container } = render(<Editor />);
  expect(await findByText(/Unable to sign out/)).toBeTruthy();
  expect(container.querySelector('sic-sidebar')).toBeNull();
});

it('ignores a 401 from an aborted previous identity', async () => {
  mockSignOut.mockClear();
  let rejectFirst: (value: Response) => void = () => undefined;
  jest.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { rejectFirst = resolve; })).mockResolvedValueOnce(json({ projects: [] }));
  const { rerender } = render(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  mockUserId = 'second'; mockSessionId = 'other'; rerender(<Editor />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  await act(async () => rejectFirst({ ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'test' } }) } as Response));
  expect(mockSignOut).not.toHaveBeenCalled();
});

it('shows a verified project from its workspace route', async () => {
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith(`/${project.id}`) ? json({ project: { ...project, accessRole: 'OWNER' } }) : json({ projects: [project] }));
  const { container } = render(<Editor projectId={project.id} />);
  await waitFor(() => expect(container.querySelector('#ai-copilot strong')?.textContent).toBe('First')); // the chat-first header names the project
});

it('shows a generic unavailable state for an unknown route after loading', async () => {
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith('/invalid') ? { ok: false, status: 400, json: async () => ({ error: { code: 'VALIDATION_ERROR' } }) } as Response : json({ projects: [project] }));
  const { container, findByText } = render(<Editor projectId="invalid" />);
  const back = await findByText('Back to Editor');
  expect(await findByText("You don't have access to this workspace.")).toBeTruthy();
  expect(container.querySelector('sic-sidebar')).toBeNull();
  expect(container.querySelector('sic-editor-navbar')).toBeNull();
  fireEvent.click(back);
  expect(mockReplace).toHaveBeenCalledWith('/editor');
  expect(container.querySelector('[aria-label="Project canvas"]')).toBeNull();
  expect(container.textContent).not.toContain('First');
});

it('removes the workspace after access is revoked on revalidation', async () => {
  let detailCount = 0;
  jest.mocked(fetch).mockImplementation(async input => String(input).endsWith(`/${project.id}`) ? ++detailCount === 1 ? json({ project: { ...project, accessRole: 'OWNER' } }) : { ok: false, status: 404, json: async () => ({ error: { code: 'PROJECT_NOT_FOUND' } }) } as Response : json({ projects: [project] }));
  const { findByLabelText, findByText, container } = render(<Editor projectId={project.id} />);
  await findByLabelText('Project canvas');
  act(() => window.dispatchEvent(new Event('focus')));
  await findByText("You don't have access to this workspace.");
  expect(container.querySelector('[aria-label="Project canvas"]')).toBeNull();
  expect(container.querySelector('sic-sidebar')).toBeNull();
  expect(container.textContent).not.toContain('First');
});

it('navigates to the selected project and replaces the route after deleting it', async () => {
  mockPush.mockClear(); mockReplace.mockClear();
  jest.mocked(fetch).mockImplementation(async (input, init) => init?.method === 'DELETE' ? { ok: true, status: 204 } as Response : String(input).endsWith(`/${project.id}`) ? json({ project: { ...project, accessRole: 'OWNER' } }) : json({ projects: [project] }));
  const { container } = render(<Editor projectId={project.id} />);
  await waitFor(() => expect((container.querySelector('sic-sidebar') as HTMLElement & { projects: unknown[] })?.projects).toEqual([project]));
  const sidebar = container.querySelector('sic-sidebar'); const dialog = container.querySelector('sic-project-dialog');
  if (!sidebar || !dialog) throw new Error('Editor components missing');
  act(() => sidebar.dispatchEvent(new CustomEvent('project-select', { detail: { id: project.id } })));
  expect(mockPush).toHaveBeenCalledWith(`/editor/${project.id}`);
  act(() => sidebar.dispatchEvent(new CustomEvent('project-delete', { detail: { id: project.id } })));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit')));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/editor'));
});

it('shows the home workspace and retains the create action', async () => {
  jest.mocked(fetch).mockResolvedValueOnce(json({ projects: [] }));
  const { container, findByText } = render(<Editor />);
  await findByText('Create Project');
  const empty = container.querySelector('uic-empty-state');
  expect(empty?.getAttribute('heading')).toBe('Your stories');
  expect(empty?.getAttribute('description')).toBe('Create or select a project to get started.');
  expect(container.querySelector('.editor-home-surface')).not.toBeNull();
  expect(container.textContent).toContain('Archloom');
});
