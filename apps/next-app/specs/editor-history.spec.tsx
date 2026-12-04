/* Feature 13.06: History in the persistence editor (approved V1 exception, existing controls). */
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import type { Edge } from '@xyflow/react';
import Editor from '../src/app/editor/editor';
import type { FlowNode, Snapshot } from '../src/app/editor/diagram-mapper';

jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'user', sessionId: 'session', getToken: async () => 'token' }), useClerk: () => ({ signOut: jest.fn(async () => undefined) }), UserButton: () => null }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }) }));
jest.mock('@nx-learning/shared-sections', () => {
  for (const name of ['sic-editor-navbar', 'sic-sidebar', 'sic-project-dialog', 'uic-empty-state', 'uic-button', 'uic-icon', 'uic-modal', 'uic-input']) {
    if (!customElements.get(name)) customElements.define(name, class extends HTMLElement { projects: unknown[] = []; open = false; });
  }
  return {};
});
let mockGraph: { snapshot?: Snapshot; onGraph?: (nodes: FlowNode[], edges: Edge[]) => void; editable: boolean };
jest.mock('../src/app/editor/project-canvas', () => ({ __esModule: true, default: (props: typeof mockGraph & { children?: React.ReactNode }) => { mockGraph = props; return <div aria-label="Project canvas" className="project-canvas" tabIndex={0}>{props.children}</div>; } }));

const project = { id: '11111111-1111-4111-8111-111111111111', name: 'First', slug: 'first', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const base = `http://localhost:3913/api/projects/${project.id}/diagram`;
const node = (n: number) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, componentId: 'aws-ec2', position: { x: n, y: n } });
const live: Snapshot = { nodes: [node(1)], edges: [] };
const old: Snapshot = { nodes: [node(2)], edges: [] };
const v1 = { id: '99999999-9999-4999-8999-999999999991', versionNumber: 1, sourceRevision: 1, name: 'Baseline', createdBy: 'user_a', createdAt: '2026-12-04T10:00:00.000Z' };
const json = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value }) as Response;
let role = 'OWNER'; let versions = [v1]; let revision = 1;
const sent = (method: string, suffix: string) => jest.mocked(fetch).mock.calls.filter(([url, init]) => String(url) === base + suffix && (init?.method ?? 'GET') === method);
const env = { ...process.env };
beforeEach(() => {
  jest.clearAllMocks(); role = 'OWNER'; versions = [v1]; revision = 1;
  Object.assign(process.env, { NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3913', NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' });
  global.fetch = jest.fn(async (input, init) => {
    const url = String(input); const method = init?.method ?? 'GET';
    if (url === base) return json({ schemaVersion: 1, revision, snapshot: revision > 1 ? old : live, updatedAt: project.createdAt });
    if (url === `${base}/versions` && method === 'GET') return json({ versions });
    if (url === `${base}/versions/${v1.id}`) return json({ ...v1, schemaVersion: 1, snapshot: old });
    if (url === `${base}/versions` && method === 'POST') { const body = JSON.parse(String(init?.body)); return json({ ...v1, id: '99999999-9999-4999-8999-999999999992', versionNumber: 2, name: body.name }, 201); }
    if (url === `${base}/versions/${v1.id}/restore`) { const body = JSON.parse(String(init?.body)); revision = body.expectedRevision + 1; return json({ operationId: body.operationId, revision, updatedAt: project.createdAt }); }
    return url.endsWith(project.id) ? json({ project: { ...project, accessRole: role } }) : json({ projects: [project] });
  }) as typeof fetch;
});
afterEach(() => { process.env = { ...env }; });

const footer = (view: RenderResult, label: string) => [...view.container.querySelectorAll('uic-button')].find(item => item.textContent?.trim() === label) as HTMLElement;
async function openHistory() {
  const view = render(<Editor projectId={project.id} />);
  await waitFor(() => expect(view.queryByTitle('History')).toBeTruthy());
  fireEvent.click(view.getByTitle('History'));
  await waitFor(() => expect(view.queryByText('Baseline')).toBeTruthy());
  return view;
}

it('offers History between Save and Share, and nothing of it without persistence', async () => {
  const view = await openHistory();
  const history = view.getByTitle('History');
  expect(view.getByText('Save').compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(history.compareDocumentPosition(view.getByText('Share')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(history.getAttribute('aria-expanded')).toBe('true');
  expect(view.getByText('1 of 50 versions')).toBeTruthy();
  view.unmount();
  jest.mocked(fetch).mockClear();
  delete process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE;
  const plain = render(<Editor projectId={project.id} />);
  expect(await plain.findByText('Share')).toBeTruthy();
  expect(plain.queryByTitle('History')).toBeNull();
  expect(jest.mocked(fetch).mock.calls.every(([url]) => !String(url).includes('/diagram'))).toBe(true);
});
it('shows the empty state', async () => {
  versions = [];
  const view = render(<Editor projectId={project.id} />);
  await waitFor(() => expect(view.queryByTitle('History')).toBeTruthy());
  fireEvent.click(view.getByTitle('History'));
  expect(await view.findByText('No saved versions')).toBeTruthy();
});
it('gives a Viewer history and preview but no mutations', async () => {
  role = 'VIEWER';
  const view = await openHistory();
  expect(view.queryByText('Create version')).toBeNull();
  expect(view.queryByText('Restore')).toBeNull();
  expect(view.getByText(/Only owners and editors can create or restore/)).toBeTruthy();
  fireEvent.click(view.getByText('Baseline'));
  expect(await view.findByText('Viewing version V1 · Read-only')).toBeTruthy();
  expect(view.queryByText('Restore version')).toBeNull();
});
it('previews read-only without touching the live draft, then returns to it', async () => {
  const view = await openHistory();
  fireEvent.click(view.getByText('Baseline'));
  expect(await view.findByText('Viewing version V1 · Read-only')).toBeTruthy();
  expect(mockGraph).toMatchObject({ editable: false, snapshot: old });
  expect(mockGraph.onGraph).toBeUndefined();
  fireEvent.click(view.getByText('Back to current'));
  expect(view.queryByText(/Viewing version/)).toBeNull();
  expect(mockGraph).toMatchObject({ editable: true, snapshot: live });
  expect(sent('PUT', '')).toHaveLength(0);
});
it('restores only after a confirmation that says what happens', async () => {
  const view = await openHistory();
  fireEvent.click(view.getByText('Baseline'));
  await view.findByText('Viewing version V1 · Read-only');
  fireEvent.click(footer(view, 'Restore version'));
  expect(view.getByText('The current diagram will be replaced with version V1 (Baseline). Existing versions are preserved, including the one you restore.')).toBeTruthy();
  expect(sent('POST', `/versions/${v1.id}/restore`)).toHaveLength(0);
  fireEvent.click([...view.container.querySelectorAll('.history-dialog uic-button')].find(item => item.textContent === 'Restore version') as HTMLElement);
  await waitFor(() => expect(view.queryByText('Version restored')).toBeTruthy());
  expect(JSON.parse(String(sent('POST', `/versions/${v1.id}/restore`)[0][1]?.body))).toEqual({ operationId: expect.any(String), expectedRevision: 1 });
  await waitFor(() => expect(mockGraph).toMatchObject({ editable: true, snapshot: old }));
  expect(view.queryByText(/Viewing version/)).toBeNull();
});
it('creates a named version of the confirmed revision', async () => {
  const view = await openHistory();
  fireEvent.click(footer(view, 'Create version'));
  expect(view.getByText(/Saves revision 1 as a named, read-only version/)).toBeTruthy();
  const submit = () => [...view.container.querySelectorAll('.history-dialog uic-button')].find(item => item.textContent === 'Create version') as HTMLElement;
  expect(submit().hasAttribute('disabled')).toBe(true);
  act(() => { view.container.querySelector('uic-input')?.dispatchEvent(new CustomEvent('uic-change', { detail: { value: '  Release 1 ' } })); });
  expect(submit().hasAttribute('disabled')).toBe(false);
  fireEvent.click(submit());
  await waitFor(() => expect(view.queryByText('Version created')).toBeTruthy());
  expect(JSON.parse(String(sent('POST', '/versions')[0][1]?.body))).toEqual({ operationId: expect.any(String), expectedRevision: 1, name: 'Release 1' });
});
it('returns focus to the control that opened a history confirmation when it closes', async () => {
  const view = await openHistory();
  const opener = footer(view, 'Create version');
  opener.tabIndex = 0; opener.focus();
  fireEvent.click(opener);
  const modal = view.container.querySelector('.history-dialog') as HTMLElement;
  modal.tabIndex = -1; modal.focus();
  act(() => { modal.dispatchEvent(new CustomEvent('uic-close')); });
  await waitFor(() => expect(view.container.querySelector('.history-dialog')).toBeNull());
  expect(document.activeElement).toBe(opener);
});
it('13.07: protects an unresolved restore from browser Back and keeps it retryable after Stay here', async () => {
  const nav = Object.assign(new EventTarget(), { traverseTo: jest.fn() });
  Object.defineProperty(window, 'navigation', { configurable: true, value: nav });
  try {
    const normal = global.fetch;
    global.fetch = jest.fn(async (input, init) => String(input).endsWith('/restore') ? json({ error: { code: 'DIAGRAM_UNAVAILABLE', message: 'x' } }, 503) : normal(input, init)) as typeof fetch;
    const view = await openHistory();
    fireEvent.click(view.getByText('Baseline'));
    await view.findByText('Viewing version V1 · Read-only');
    fireEvent.click(footer(view, 'Restore version'));
    fireEvent.click([...view.container.querySelectorAll('.history-dialog uic-button')].find(item => item.textContent === 'Restore version') as HTMLElement);
    await waitFor(() => expect(sent('POST', `/versions/${v1.id}/restore`)).toHaveLength(1));
    await waitFor(() => expect(view.queryByText(/Retry restore/)).toBeTruthy());
    const back = Object.assign(new Event('navigate', { cancelable: true }), { navigationType: 'traverse', destination: { key: 'back', url: 'http://localhost/editor' } });
    act(() => { nav.dispatchEvent(back); });
    expect(back.defaultPrevented).toBe(true);
    const discard = view.container.querySelector('.discard-dialog') as HTMLElement & { open: boolean };
    expect(discard.open).toBe(true);
    fireEvent.click(view.getByText('Stay here'));
    expect(nav.traverseTo).not.toHaveBeenCalled();
    expect(view.queryByText(/Retry restore/)).toBeTruthy();
  } finally { delete (window as { navigation?: unknown }).navigation; }
});
