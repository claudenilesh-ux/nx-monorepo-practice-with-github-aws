import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import { startTransition, use, useState } from 'react';
import type { Edge } from '@xyflow/react';
import Editor from '../src/app/editor/editor';
import { toFlow, type FlowNode, type Snapshot } from '../src/app/editor/diagram-mapper';

const mockGetToken = jest.fn(async () => 'token');
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'user', sessionId: 'session', getToken: mockGetToken }), useClerk: () => ({ signOut: jest.fn(async () => undefined) }), UserButton: () => null }));
const mockPush = jest.fn(); const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace, push: mockPush }) }));
jest.mock('@nx-learning/shared-sections', () => {
  for (const name of ['sic-editor-navbar', 'sic-sidebar', 'sic-project-dialog', 'uic-empty-state', 'uic-button', 'uic-icon', 'uic-modal']) {
    if (!customElements.get(name)) customElements.define(name, class extends HTMLElement { projects: unknown[] = []; open = false; });
  }
  return {};
});
let mockGraph: { snapshot?: Snapshot; onGraph?: (nodes: FlowNode[], edges: Edge[]) => void; editable: boolean };
jest.mock('../src/app/editor/project-canvas', () => ({ __esModule: true, default: (props: typeof mockGraph & { children?: React.ReactNode }) => { mockGraph = props; return <div aria-label="Project canvas" className="project-canvas" tabIndex={0}>{props.children}</div>; } }));

const project = { id: '11111111-1111-4111-8111-111111111111', name: 'First', slug: 'first', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const other = { ...project, id: '22222222-2222-4222-8222-222222222222', name: 'Second', slug: 'second' };
const third = '33333333-3333-4333-8333-333333333333';
const diagramUrl = `http://localhost:3913/api/projects/${project.id}/diagram`;
const graph: Snapshot = { nodes: [{ id: '00000000-0000-4000-8000-000000000001', componentId: 'aws-ec2', position: { x: 1, y: 2 } }], edges: [] };
const json = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value }) as Response;
let role = 'OWNER';
let put: (body: { operationId: string; expectedRevision: number }) => Response;
const calls = (method: string) => jest.mocked(fetch).mock.calls.filter(([url, init]) => String(url) === diagramUrl && init?.method === method);
const env = { ...process.env };
beforeEach(() => {
  jest.clearAllMocks(); role = 'OWNER'; localStorage.clear();
  Object.assign(process.env, { NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3913', NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' });
  put = body => json({ operationId: body.operationId, revision: body.expectedRevision + 1, updatedAt: project.createdAt });
  global.fetch = jest.fn(async (input, init) => {
    const url = String(input);
    if (url === diagramUrl) return init?.method === 'PUT' ? put(JSON.parse(String(init.body))) : json({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    if (init?.method === 'POST') return json({ project: other }, 201);
    return url.endsWith(project.id) ? json({ project: { ...project, accessRole: role } }) : json({ projects: [project] });
  }) as typeof fetch;
});
afterEach(() => { process.env = { ...env }; });

const edit = (snapshot = graph) => act(() => { const flow = toFlow(snapshot); mockGraph.onGraph?.(flow.nodes, flow.edges); });
const button = (view: RenderResult, label: string) => view.getByText(label).closest('uic-button') as HTMLElement & { disabled?: boolean };
const isDisabled = (element: HTMLElement) => element.hasAttribute('disabled');
async function open() {
  const view = render(<Editor projectId={project.id} />);
  await waitFor(() => expect(view.queryByText('Save')).toBeTruthy());
  await waitFor(() => expect(view.queryByText('Loading diagram…')).toBeNull());
  return view;
}
const modal = (view: RenderResult) => view.container.querySelector('uic-modal') as HTMLElement & { open: boolean };
const select = (view: RenderResult, id: string) => act(() => view.container.querySelector('sic-sidebar')?.dispatchEvent(new CustomEvent('project-select', { detail: { id } })));

it('keeps ordinary development temporary without Save or diagram requests', async () => {
  delete process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE;
  const view = render(<Editor projectId={project.id} />);
  expect(await view.findByText('Share')).toBeTruthy();
  expect(mockGraph).toMatchObject({ editable: true });
  expect(mockGraph.snapshot).toBeUndefined();
  expect(view.queryByText('Save')).toBeNull();
  expect(view.container.querySelector('.nav-label, .persistent-navbar')).toBeNull(); // Ordinary navbar markup is unchanged.
  expect(modal(view)).toBeNull();
  expect(jest.mocked(fetch).mock.calls.every(([url]) => !String(url).includes('/diagram'))).toBe(true);
});
it('places Save before Share and enables it only for changes, then confirms the save', async () => {
  const view = await open();
  expect(view.getByText('Save').compareDocumentPosition(view.getByText('Share')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(isDisabled(button(view, 'Save'))).toBe(true);
  expect(view.queryByText(/unsaved/i)?.closest('[slot=description]') ?? null).not.toBeNull(); // Only the closed confirmation mentions it.
  edit();
  expect(isDisabled(button(view, 'Save'))).toBe(false);
  expect(button(view, 'Save').getAttribute('variant')).toBe('secondary'); // AI stays the only primary navbar action.
  fireEvent.click(view.getByText('Save'));
  expect(view.getByText('Saving…')).toBeTruthy();
  await view.findByText('Saved');
  expect(calls('PUT')).toHaveLength(1);
  expect(JSON.parse(String(calls('PUT')[0][1]?.body))).toMatchObject({ expectedRevision: 0, schemaVersion: 1, snapshot: graph });
  expect(mockGetToken).toHaveBeenCalledWith({ skipCache: true });
});
it('gives viewers the stored graph without Save', async () => {
  role = 'VIEWER';
  const view = render(<Editor projectId={project.id} />);
  await waitFor(() => expect(calls('GET')).toHaveLength(1));
  await waitFor(() => expect(view.queryByText('Loading diagram…')).toBeNull());
  expect(view.queryByText('Save')).toBeNull();
  expect(view.queryByText('Share')).toBeNull();
  expect(mockGraph.editable).toBe(false);
});
it('shows Save to an editor without Share', async () => {
  role = 'EDITOR';
  const view = await open();
  expect(view.queryByText('Share')).toBeNull();
  expect(mockGraph.editable).toBe(true);
});
it('confirms before project selection discards changes', async () => {
  const view = await open();
  edit();
  select(view, other.id);
  expect(mockPush).not.toHaveBeenCalled();
  expect(modal(view).open).toBe(true);
  fireEvent.click(view.getByText('Stay here'));
  expect(modal(view).open).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
  select(view, other.id);
  fireEvent.click(view.getByText('Leave and discard'));
  expect(mockPush).toHaveBeenCalledWith(`/editor/${other.id}`);
});
it('navigates without a question when nothing would be lost', async () => {
  const view = await open();
  select(view, other.id);
  expect(mockPush).toHaveBeenCalledWith(`/editor/${other.id}`);
});
it('asks before deleting the open project and before following a created one', async () => {
  const view = await open();
  const sidebar = view.container.querySelector('sic-sidebar'); const dialog = view.container.querySelector('sic-project-dialog') as HTMLElement & { open: boolean };
  edit();
  act(() => sidebar?.dispatchEvent(new CustomEvent('project-delete', { detail: { id: project.id } })));
  expect(dialog.open).toBe(false); expect(modal(view).open).toBe(true);
  fireEvent.click(view.getByText('Stay here'));
  act(() => sidebar?.dispatchEvent(new CustomEvent('project-create')));
  act(() => dialog.dispatchEvent(new CustomEvent('project-submit', { detail: { name: 'Second', slug: 'second' } })));
  await waitFor(() => expect(modal(view).open).toBe(true));
  expect(mockPush).not.toHaveBeenCalled();
  fireEvent.click(view.getByText('Leave and discard'));
  expect(mockPush).toHaveBeenCalledWith(`/editor/${other.id}`);
});
it('keeps the draft after a conflict until a confirmed reload succeeds', async () => {
  const view = await open();
  edit();
  put = () => json({ error: { code: 'REVISION_CONFLICT', message: 'x', currentRevision: 3 } }, 409);
  fireEvent.click(view.getByText('Save'));
  await view.findByText('Diagram changed on server');
  expect(isDisabled(button(view, 'Save'))).toBe(true);
  fireEvent.click(view.getByText('Reload latest'));
  fireEvent.click(view.getByText('Cancel'));
  expect(calls('GET')).toHaveLength(1);
  fireEvent.click(view.getByText('Reload latest'));
  fireEvent.click(view.getByText('Discard and reload'));
  await waitFor(() => expect(view.queryByText('Diagram changed on server')).toBeNull());
  expect(calls('GET')).toHaveLength(2);
  expect(mockGraph.snapshot).toEqual({ nodes: [], edges: [] });
});
it('retries an uncertain save with the identical body', async () => {
  const view = await open();
  edit();
  put = () => json({ error: { code: 'DIAGRAM_UNAVAILABLE', message: 'x' } }, 503);
  fireEvent.click(view.getByText('Save'));
  await view.findByText('Save outcome unknown');
  put = body => json({ operationId: body.operationId, revision: 1, updatedAt: project.createdAt });
  fireEvent.click(view.getByText('Retry save'));
  await view.findByText('Saved');
  expect(calls('PUT')[1][1]?.body).toBe(calls('PUT')[0][1]?.body);
});
it.each([
  [400, { code: 'VALIDATION_ERROR' }],
  [403, { code: 'FORBIDDEN', message: '' }],
  [409, { code: 'REVISION_CONFLICT', message: 'x' }],
])('keeps the submitted operation after a malformed %i rejection', async (status, error) => {
  const view = await open();
  edit();
  put = () => json({ error }, status);
  fireEvent.click(view.getByText('Save'));
  await view.findByText('Save outcome unknown');
  put = body => json({ operationId: body.operationId, revision: 1, updatedAt: project.createdAt });
  fireEvent.click(view.getByText('Retry save'));
  await view.findByText('Saved');
  expect(calls('PUT')[1][1]?.body).toBe(calls('PUT')[0][1]?.body);
});
const notFound = () => json({ error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } }, 404);
const denial = "You don't have access to this workspace.";
const detailCalls = () => jest.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith(project.id)).length;
it.each(['GET', 'PUT'])('shows the access-denied screen after a not-found %s, also while the project check still allows it', async method => {
  const normal = global.fetch;
  if (method === 'GET') global.fetch = jest.fn(async (input, init) => String(input) === diagramUrl ? notFound() : normal(input, init)) as typeof fetch;
  put = notFound;
  const view = render(<Editor projectId={project.id} />);
  if (method === 'PUT') {
    await waitFor(() => expect(view.queryByText('Save')).toBeTruthy());
    await waitFor(() => expect(view.queryByText('Loading diagram…')).toBeNull());
    edit(); fireEvent.click(view.getByText('Save'));
  }
  expect(await view.findByText(denial)).toBeTruthy();
  await waitFor(() => expect(detailCalls()).toBe(2)); // Project access is checked again.
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(view.getByText(denial)).toBeTruthy();
  expect(view.queryByText('Unable to load diagram.')).toBeNull();
  expect(view.queryByText('Retry load')).toBeNull();
  expect(view.queryByLabelText('Project canvas')).toBeNull();
  expect(calls('GET')).toHaveLength(1);
  fireEvent.click(view.getByText('Back to Editor'));
  expect(mockReplace).toHaveBeenCalledWith('/editor');
});
it('shows a load failure with a retry and no editable canvas', async () => {
  const normal = global.fetch;
  global.fetch = jest.fn(async (input, init) => String(input) === diagramUrl ? json({}, 500) : normal(input, init)) as typeof fetch;
  const view = render(<Editor projectId={project.id} />);
  await view.findByText('Unable to load diagram.');
  expect(mockGraph.editable).toBe(false);
  expect(isDisabled(button(view, 'Save'))).toBe(true);
  global.fetch = normal;
  fireEvent.click(view.getByText('Retry load'));
  await waitFor(() => expect(mockGraph.editable).toBe(true));
  expect(view.queryByText('Unable to load diagram.')).toBeNull();
});
it('explains a graph the service would refuse and keeps it', async () => {
  const view = await open();
  edit({ nodes: Array.from({ length: 501 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, componentId: 'aws-ec2', position: { x: i, y: 0 } })), edges: [] });
  expect(view.getByText('Diagram cannot be saved')).toBeTruthy();
  expect(isDisabled(button(view, 'Save'))).toBe(true);
  expect(calls('PUT')).toHaveLength(0);
});

describe('autosave (13.05)', () => {
  afterEach(() => { jest.useRealTimers(); mockPush.mockReset(); });
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  async function dirty() {
    const view = await open();
    jest.useFakeTimers();
    edit();
    return view;
  }
  const press = (view: RenderResult, label: string) => act(() => { fireEvent.click(view.getByText(label)); });
  const deleteCurrent = (view: RenderResult) => act(() => { view.container.querySelector('sic-sidebar')?.dispatchEvent(new CustomEvent('project-delete', { detail: { id: project.id } })); });
  const dialog = (view: RenderResult) => view.container.querySelector('sic-project-dialog') as HTMLElement & { open: boolean };

  it('saves after the quiet interval and says so for three seconds', async () => {
    const view = await dirty();
    await pass(1499); expect(calls('PUT')).toHaveLength(0);
    await pass(1);
    expect(calls('PUT')).toHaveLength(1);
    expect(view.getByText('Saved automatically').closest('[role=status]')).toBeTruthy();
    await pass(3000);
    expect(view.queryByText('Saved automatically')).toBeNull();
  });
  it('waits while leaving is being confirmed and resumes after Stay here', async () => {
    const view = await dirty();
    select(view, other.id);
    expect(modal(view).open).toBe(true);
    await pass(60_000); expect(calls('PUT')).toHaveLength(0);
    await press(view, 'Stay here');
    await pass(1499); expect(calls('PUT')).toHaveLength(0);
    await pass(1); expect(calls('PUT')).toHaveLength(1);
  });
  it('never saves a draft the user confirmed leaving, however long the navigation takes', async () => {
    const view = await dirty();
    select(view, other.id);
    await press(view, 'Leave and discard');
    expect(mockPush).toHaveBeenCalledWith(`/editor/${other.id}`);
    await pass(60_000);
    expect(calls('PUT')).toHaveLength(0);
  });
  const later: Snapshot = { nodes: [{ ...graph.nodes[0], position: { x: 50, y: 60 } }], edges: [] };
  async function departed() {
    const view = await dirty();
    select(view, other.id);
    await press(view, 'Leave and discard');
    return view;
  }
  it('sends nothing for edits or Save made while a confirmed departure is still navigating', async () => {
    const view = await departed();
    edit(later);
    await pass(60_000);
    expect(mockGraph.editable).toBe(false);
    expect(isDisabled(button(view, 'Save'))).toBe(true);
    await press(view, 'Save');
    await pass(60_000);
    expect(calls('PUT')).toHaveLength(0);
  });
  /** The router as it behaves while a page is slow: the next workspace is rendered, but not committed, until it arrives. */
  const never = new Promise<void>(() => undefined);
  function Page({ id }: { id: string }) { if (id !== project.id) use(never); return null; }
  function SlowRouter() {
    const [id, setId] = useState(project.id);
    mockPush.mockImplementation((path: string) => startTransition(() => setId(path.split('/')[2])));
    return <><Editor projectId={id} /><Page id={id} /></>;
  }
  async function slow() {
    const view = render(<SlowRouter />);
    await waitFor(() => expect(calls('GET')).toHaveLength(1));
    await waitFor(() => expect(view.queryByText('Loading diagram…')).toBeNull());
    jest.useFakeTimers();
    return view;
  }
  const choose = (view: RenderResult, id: string) => act(async () => { view.container.querySelector('sic-sidebar')?.dispatchEvent(new CustomEvent('project-select', { detail: { id } })); });
  const canvasEdit = (snapshot: Snapshot) => act(async () => { const flow = toFlow(snapshot); mockGraph.onGraph?.(flow.nodes, flow.edges); });
  /** Returning before the navigation completes: the stored diagram, editable, and autosave from it. */
  async function returned(view: RenderResult) {
    await choose(view, project.id); await pass(0);
    expect(calls('GET')).toHaveLength(2);
    expect(view.queryByText('Loading diagram…')).toBeNull();
    expect(view.queryByText('Checking project access…')).toBeNull();
    expect(mockGraph).toMatchObject({ editable: true, snapshot: { nodes: [], edges: [] } });
    expect(calls('PUT')).toHaveLength(0);
    await canvasEdit(later); await pass(1500);
    expect(calls('PUT')).toHaveLength(1);
    expect(JSON.parse(String(calls('PUT')[0][1]?.body)).snapshot).toEqual(later);
  }
  it('takes no edits and no Save while a clean navigation is still loading, and restores the workspace on return', async () => {
    const view = await slow();
    await choose(view, other.id);
    expect(mockPush).toHaveBeenCalledWith(`/editor/${other.id}`);
    expect(modal(view).open).toBe(false);
    expect(mockGraph.editable).toBe(false);
    await canvasEdit(graph); // A canvas callback that arrives anyway.
    expect(isDisabled(button(view, 'Save'))).toBe(true);
    await act(async () => { fireEvent.click(view.getByText('Save')); });
    await pass(60_000);
    expect(calls('PUT')).toHaveLength(0);
    await returned(view);
  });
  it('takes no edits during a confirmed navigation and never revives the discarded draft on return', async () => {
    const view = await slow();
    edit(); select(view, other.id);
    await act(async () => { fireEvent.click(view.getByText('Leave and discard')); });
    expect(mockGraph.editable).toBe(false);
    expect(isDisabled(button(view, 'Save'))).toBe(true);
    await canvasEdit(later); await pass(60_000);
    expect(calls('PUT')).toHaveLength(0);
    await returned(view);
  });
  it('follows a superseding navigation without asking again and sends nothing', async () => {
    const view = await slow();
    edit(); select(view, other.id);
    await act(async () => { fireEvent.click(view.getByText('Leave and discard')); });
    await choose(view, third);
    expect(modal(view).open).toBe(false);
    expect(mockPush).toHaveBeenLastCalledWith(`/editor/${third}`);
    await pass(60_000);
    expect(calls('PUT')).toHaveLength(0);
    await returned(view);
  });
  it('restores the workspace after its access was checked again during the navigation', async () => {
    const view = await slow();
    await choose(view, other.id);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await pass(0);
    await returned(view);
  });
  it.each([['FORBIDDEN', 403], ['ACCESS_UNAVAILABLE', 503]])('checks the workspace on screen again when its first load answers %s during a navigation, and recovers on return', async (code, status) => {
    const normal = global.fetch;
    let answer!: (response: Response) => void;
    global.fetch = jest.fn((input, init) => String(input) === diagramUrl && init?.method === 'GET' && !answer
      ? new Promise<Response>(resolve => { answer = resolve; }) : normal(input, init)) as typeof fetch;
    const view = render(<SlowRouter />);
    await waitFor(() => expect(calls('GET')).toHaveLength(1));
    jest.useFakeTimers();
    await choose(view, other.id);
    const details = (id: string) => jest.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith(`/projects/${id}`)).length;
    const before = details(project.id);
    await act(async () => { answer(json({ error: { code, message: 'x' } }, status)); });
    await pass(0);
    expect(details(other.id)).toBe(0); // The next page's access is not checked from here.
    expect(details(project.id)).toBe(before + 1);
    expect(view.queryByText('Checking project access…')).toBeNull();
    await returned(view);
  });
  it('stays given up when the role changes during the navigation, until the workspace is opened again', async () => {
    role = 'VIEWER';
    const view = render(<SlowRouter />);
    await waitFor(() => expect(calls('GET')).toHaveLength(1));
    await waitFor(() => expect(view.queryByText('Loading diagram…')).toBeNull());
    jest.useFakeTimers();
    await choose(view, other.id);
    role = 'EDITOR';
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await pass(0);
    expect(view.getByText('Save')).toBeTruthy();
    expect(view.queryByText('Loading diagram…')).toBeNull(); // The new role's diagram arrives while the navigation is pending.
    expect(mockGraph.editable).toBe(false);
    await canvasEdit(later); await pass(60_000);
    expect(isDisabled(button(view, 'Save'))).toBe(true);
    expect(calls('PUT')).toHaveLength(0);
    await choose(view, project.id); await pass(0);
    expect(view.queryByText('Loading diagram…')).toBeNull();
    expect(mockGraph.editable).toBe(true);
    await canvasEdit(later); await pass(1500);
    expect(calls('PUT')).toHaveLength(1);
  });
  it('offers no Retry load once the workspace is given up', async () => {
    const normal = global.fetch;
    global.fetch = jest.fn(async (input, init) => String(input) === diagramUrl ? json({}, 500) : normal(input, init)) as typeof fetch;
    const view = render(<Editor projectId={project.id} />);
    await view.findByText('Unable to load diagram.');
    expect(isDisabled(button(view, 'Retry load'))).toBe(false);
    select(view, other.id);
    expect(isDisabled(button(view, 'Retry load'))).toBe(true);
  });
  it('offers no Retry save once the workspace is given up', async () => {
    const view = await open();
    edit();
    put = () => json({ error: { code: 'DIAGRAM_UNAVAILABLE', message: 'x' } }, 503);
    fireEvent.click(view.getByText('Save'));
    await view.findByText('Save outcome unknown');
    select(view, other.id);
    fireEvent.click(view.getByText('Leave and discard'));
    expect(isDisabled(button(view, 'Retry save'))).toBe(true);
    fireEvent.click(view.getByText('Retry save'));
    expect(calls('PUT')).toHaveLength(1);
  });
  it('never saves into another project when the workspace changes during the debounce', async () => {
    const view = await dirty();
    await pass(1000);
    view.rerender(<Editor projectId={other.id} />);
    await pass(60_000);
    view.rerender(<Editor projectId={project.id} />);
    await pass(60_000);
    expect(jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
  });
  it('does not save while deletion of the open project is being confirmed, and resumes when it is cancelled', async () => {
    const view = await dirty();
    await deleteCurrent(view);
    await press(view, 'Leave and discard');
    expect(dialog(view).open).toBe(true);
    await pass(60_000); expect(calls('PUT')).toHaveLength(0);
    await act(async () => { dialog(view).dispatchEvent(new CustomEvent('project-cancel')); });
    expect(dialog(view).open).toBe(false);
    await pass(1500); expect(calls('PUT')).toHaveLength(1);
  });
});
