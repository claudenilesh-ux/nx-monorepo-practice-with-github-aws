import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import type { Edge } from '@xyflow/react';
import Editor from '../src/app/editor/editor';
import { toFlow, type FlowNode, type Snapshot } from '../src/app/editor/diagram-mapper';

// The V2 route renders the same editor. These tests cover only what the V2 arrangement could break.
const mockGetToken = jest.fn(async () => 'token');
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'user', sessionId: 'session', getToken: mockGetToken }), useClerk: () => ({ signOut: jest.fn(async () => undefined) }), UserButton: () => null }));
const mockPush = jest.fn(); const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace, push: mockPush }) }));
jest.mock('@nx-learning/shared-sections', () => {
  for (const name of ['sic-editor-navbar', 'sic-sidebar', 'sic-project-dialog', 'uic-empty-state', 'uic-button', 'uic-icon', 'uic-icon-button', 'uic-modal']) {
    if (!customElements.get(name)) customElements.define(name, class extends HTMLElement { projects: unknown[] = []; open = false; });
  }
  return {};
});
let mockGraph: { appearance?: 'v2'; editable: boolean; onGraph?: (nodes: FlowNode[], edges: Edge[]) => void };
let mockMounts = 0;
jest.mock('../src/app/editor/project-canvas', () => {
  const { useEffect } = jest.requireActual('react');
  return { __esModule: true, default: function Canvas(props: typeof mockGraph & { children?: React.ReactNode }) { mockGraph = props; useEffect(() => { mockMounts++; }, []); return <div aria-label="Project canvas" className="project-canvas" tabIndex={0}>{props.children}</div>; } };
});

const project = { id: '11111111-1111-4111-8111-111111111111', name: 'First', slug: 'first', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const other = { ...project, id: '22222222-2222-4222-8222-222222222222', name: 'Second', slug: 'second' };
const diagramUrl = `http://localhost:3913/api/projects/${project.id}/diagram`;
const graph: Snapshot = { nodes: [{ id: '00000000-0000-4000-8000-000000000001', componentId: 'aws-ec2', position: { x: 1, y: 2 } }], edges: [] };
const json = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value }) as Response;
let role: string | null = 'OWNER';
const env = { ...process.env };
beforeEach(() => {
  jest.clearAllMocks(); role = 'OWNER'; mockMounts = 0; localStorage.clear();
  Object.assign(process.env, { NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3913', NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' });
  global.fetch = jest.fn(async (input, init) => {
    const url = String(input);
    if (url === diagramUrl) return json({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    if (init?.method === 'POST') return json({ project: other }, 201);
    if (init?.method === 'DELETE') return json({}, 204);
    if (!url.endsWith(project.id)) return json({ projects: [project] });
    return role ? json({ project: { ...project, accessRole: role } }) : json({ error: { code: 'PROJECT_NOT_FOUND' } }, 404);
  }) as typeof fetch;
});
afterEach(() => { process.env = { ...env }; });

async function open(ui?: 'v2') {
  const view = render(<Editor projectId={project.id} ui={ui} />);
  await waitFor(() => expect(view.queryByText('History')).toBeTruthy());
  return view;
}
const emit = (view: RenderResult, tag: string, name: string, detail?: object) => act(async () => { view.container.querySelector(tag)?.dispatchEvent(new CustomEvent(name, { detail })); });
const modal = (view: RenderResult) => view.container.querySelector('uic-modal') as HTMLElement & { open: boolean };
const edit = () => act(() => { const flow = toFlow(graph); mockGraph.onGraph?.(flow.nodes, flow.edges); });
const requests = () => jest.mocked(fetch).mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url)}`).sort();

it('arranges the same controls in the V2 shell and sends the same requests as V1', async () => {
  const v1 = await open();
  expect(v1.container.querySelector('.v2-workspace')).toBeNull();
  expect(v1.container.querySelector('[slot="brand"]')).toBeNull();
  expect(v1.container.querySelector('sic-editor-navbar')).toBeTruthy();
  expect(mockGraph.appearance).toBeUndefined();
  const before = requests();
  v1.unmount(); jest.mocked(fetch).mockClear();

  const v2 = await open('v2');
  expect(v2.container.querySelector('sic-editor-navbar')).toBeNull();
  expect(v2.container.querySelector('sic-sidebar [slot="brand"]')?.textContent).toBe('ARCHLOOM');
  for (const label of ['Save', 'History', 'Share', 'AI']) expect(v2.getByText(label).className).toBe('nav-label');
  expect(v2.container.querySelector('.v2-title strong')?.textContent).toBe('First');
  expect(mockGraph.appearance).toBe('v2');
  expect(requests()).toEqual(before);
});

it.each([['EDITOR', true], ['VIEWER', false]])('keeps the V1 role rules for %s', async (value, writer) => {
  role = value;
  const view = await open('v2');
  expect(!!view.queryByText('Save')).toBe(writer);
  expect(view.queryByText('Share')).toBeNull();
  expect(mockGraph.editable).toBe(writer);
});

it('keeps the canvas mounted across theme, sidebar, panel and view changes', async () => {
  const view = await open('v2');
  await waitFor(() => expect(mockGraph.onGraph).toBeTruthy());
  const mounts = mockMounts;
  for (const label of ['AI', 'AI', 'History']) await act(async () => { fireEvent.click(view.getByText(label)); });
  await act(async () => { fireEvent.click(view.getByText('Canvas')); });
  expect(view.container.querySelector('#version-history')).toBeNull();
  await act(async () => { fireEvent.click(view.getByText('Panel')); });
  expect(view.container.querySelector('#ai-copilot')).toBeTruthy();
  await act(async () => { fireEvent.click(view.container.querySelector('.v2-theme-toggle') as Element); });
  await act(async () => { fireEvent.click(view.container.querySelector('.v2-sidebar-toggle') as Element); });
  expect(mockMounts).toBe(mounts);
});

it.each([[1024, false], [1440, true]])('opens the V2 projects drawer at %ipx only when docked; V1 is unchanged', async (width, docked) => {
  const original = window.innerWidth; window.innerWidth = width;
  const drawer = (view: RenderResult) => view.container.querySelector('.editor-workspace')?.classList.contains('has-sidebar');
  const v2 = await open('v2');
  await waitFor(() => expect(drawer(v2)).toBe(docked));
  v2.unmount();
  const v1 = await open();
  await waitFor(() => expect(drawer(v1)).toBe(true));
  window.innerWidth = original;
});

it('stays under /ui-v2/editor and keeps the unsaved-draft guard', async () => {
  const view = await open('v2');
  await waitFor(() => expect(mockGraph.onGraph).toBeTruthy());
  edit();
  await emit(view, 'sic-sidebar', 'project-select', { id: other.id });
  expect(mockPush).not.toHaveBeenCalled();
  expect(modal(view).open).toBe(true);
  await act(async () => { fireEvent.click(view.getByText('Leave and discard')); });
  expect(mockPush).toHaveBeenCalledWith(`/ui-v2/editor/${other.id}`);
});

it('returns to the V2 home after creating, deleting and a denied project', async () => {
  const view = await open('v2');
  await emit(view, 'sic-sidebar', 'project-create');
  await emit(view, 'sic-project-dialog', 'project-submit', { name: 'Second', slug: 'second' });
  expect(mockPush).toHaveBeenCalledWith(`/ui-v2/editor/${other.id}`);
  await emit(view, 'sic-sidebar', 'project-delete', { id: project.id });
  await emit(view, 'sic-project-dialog', 'project-submit', { name: 'First', slug: 'first' });
  expect(mockReplace).toHaveBeenCalledWith('/ui-v2/editor');
  view.unmount(); mockReplace.mockClear(); role = null;
  const denied = render(<Editor projectId={project.id} ui="v2" />);
  fireEvent.click(await denied.findByText('Back to Editor'));
  expect(mockReplace).toHaveBeenCalledWith('/ui-v2/editor');
});
