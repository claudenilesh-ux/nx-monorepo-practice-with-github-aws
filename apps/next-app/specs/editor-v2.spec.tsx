import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import { runInThisContext } from 'node:vm';
import Editor from '../src/app/editor/editor';
import { LEGACY_TEXT } from '@nx-learning/canvas-sync';
import { DISABLED, boardKey } from '../src/app/ui-v2/tutor-workspace';
import { CANVAS_TEXT } from '../src/app/ui-v2/canvas-workspace';

// The V2 route renders the same editor with the Magic Canvas (V2.03 unit 04) in place of React Flow; V1 is unchanged
// (editor.spec.tsx). V2.03D R3.11 (OD-1): the V2 route never mounts the unit 04/05 TutorWorkspace any more; with the
// canvas document off (EP-3) a project opens in the read-only legacy view, and the tutor runs only on the canvas route
// (`canvas`), so the tutor and role tests below open that route. The unit 05 board tests that drove TutorWorkspace through
// this route are replaced by the EP-3 invariants at the end (the component stays in the tree until R5 removes it). The canvas engine draws on a 2D canvas jsdom does not have, so its parts are stand-ins here that
// record what the workspace gave them; the engine itself is tested in libs/canvas-*.
const mockGetToken = jest.fn(async () => 'token');
const mockSignOut = jest.fn(async () => undefined);
let mockSignedIn = true;
let mockNoUserId = false;
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: mockSignedIn, userId: mockSignedIn && !mockNoUserId ? 'user' : null, sessionId: mockSignedIn ? 'session' : null, getToken: mockGetToken }), useClerk: () => ({ signOut: mockSignOut }), UserButton: () => null }));
const mockPush = jest.fn(); const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace, push: mockPush }) }));
jest.mock('@nx-learning/shared-sections', () => {
  for (const name of ['sic-editor-navbar', 'sic-sidebar', 'sic-project-dialog', 'uic-empty-state', 'uic-button', 'uic-icon', 'uic-icon-button', 'uic-modal']) {
    if (!customElements.get(name)) customElements.define(name, class extends HTMLElement { projects: unknown[] = []; open = false; });
  }
  return {};
});
let mockGraphMounts = 0;
jest.mock('../src/app/editor/project-canvas', () => {
  const { useEffect } = jest.requireActual('react');
  return { __esModule: true, default: function Canvas() { useEffect(() => { mockGraphMounts++; }, []); return <div aria-label="Project canvas" />; } };
});
type MockTutor = { storeKey: string; store?: { setItem(key: string, value: string): void; getItem(key: string): string | null }; fetch: typeof fetch; exports: boolean };
let mockTutor: MockTutor; let mockBoard: { readOnly: boolean }; let mockChat: { disabled?: string; exports: boolean };
let mockBoardMounts = 0;
const mockStop = jest.fn();
jest.mock('@nx-learning/canvas-web', () => {
  const { useEffect } = jest.requireActual('react');
  const session = { doc: { format: 1, elements: [], frames: [], lessons: [] }, stop: () => mockStop(), rehearse: false, setRehearse: () => undefined, busy: false, subscribe: () => () => undefined, getVersion: () => 0, scene: () => ({ els: [] }), attachEdits: () => undefined, cancelStaged: () => undefined, editLocked: false };
  return {
    useTutor: (options: MockTutor) => { mockTutor = options; return { session, fonts: {} }; },
    TutorStyles: () => null,
    SYSTEM_FONTS: {},
    TutorFrame: ({ className, children }: { className: string; children: React.ReactNode }) => <div className={className}>{children}</div>,
    Whiteboard: (props: typeof mockBoard) => { mockBoard = props; useEffect(() => { mockBoardMounts++; }, []); return <div aria-label="Whiteboard" />; },
    Chat: (props: typeof mockChat) => { mockChat = props; return <section aria-label="Chat with the tutor">{props.disabled}</section>; },
  };
});

// jsdom has no Fetch classes; the tutor client builds Headers and Response, so these come from Node itself.
Object.assign(globalThis, runInThisContext('({ Response, Headers, Request })'));

const project = { id: '11111111-1111-4111-8111-111111111111', name: 'First', slug: 'first', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const other = { ...project, id: '22222222-2222-4222-8222-222222222222', name: 'Second', slug: 'second' };
const diagramUrl = `http://localhost:3913/api/projects/${project.id}/diagram`;
const tutorUrl = `http://localhost:3004/api/v1/projects/${project.id}/tutor`;
const boardUrl = `http://localhost:3913/api/projects/${project.id}/board`;
const chatUrl = `${boardUrl}/chat`;
const canvasUrl = `http://localhost:3913/api/projects/${project.id}/canvas`;
const EMPTY_CANVAS = { format: 1, elements: [], frames: [], lessons: [] };
// R3.11: the canvas authority; EP-3 and the legacy view read it, the canvas route opens on it
const LEGACY_PIN = { schemaVersion: 1, revision: 0, document: EMPTY_CANVAS, updatedAt: null, authority: { state: 'LEGACY', writable: false } };
const ON_CANVAS = { schemaVersion: 1, revision: 3, document: EMPTY_CANVAS, updatedAt: '2026-12-07T10:00:00.000Z', authority: { state: 'CANVAS', writable: true } };
let canvasReply: () => Response;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
let role: string | null = 'OWNER';
let tutorReply: Response;
// Unit 05: the project's board and the member's chat (diagram persistence is on in this file). Empty unless a test says otherwise.
const EMPTY = { schemaVersion: 1, revision: 0, document: null, updatedAt: null };
let boardReply: (init?: RequestInit) => Response;
let chatReply: (init?: RequestInit) => Response;
const env = { ...process.env };
beforeEach(() => {
  jest.clearAllMocks(); mockTutor = undefined as unknown as MockTutor; role = 'OWNER'; mockSignedIn = true; mockNoUserId = false; mockGraphMounts = 0; mockBoardMounts = 0; localStorage.clear();
  tutorReply = json({ ok: true });
  boardReply = () => json(EMPTY); chatReply = () => json(EMPTY); canvasReply = () => json(LEGACY_PIN);
  Object.assign(process.env, { NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3913', NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x', NEXT_PUBLIC_TUTOR_API_URL: 'http://localhost:3004' });
  global.fetch = jest.fn(async (input, init) => {
    const url = String(input);
    if (url.startsWith(tutorUrl)) return tutorReply;
    if (url === diagramUrl) return json({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    if (url === `${diagramUrl}/versions`) return json({ versions: [] });
    if (url === canvasUrl) return canvasReply();
    if (url === boardUrl) return boardReply(init);
    if (url === chatUrl) return chatReply(init);
    if (init?.method === 'POST') return json({ project: other }, 201);
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    if (!url.endsWith(project.id)) return json({ projects: [project] });
    return role ? json({ project: { ...project, accessRole: role } }) : json({ error: { code: 'PROJECT_NOT_FOUND' } }, 404);
  }) as typeof fetch;
});
afterEach(() => { process.env = { ...env }; });

// R3.11: with the canvas document on, these tests open a project on the canvas (the writer route); a LEGACY pin is the read-only view
async function open(ui?: 'v2', canvas = false) {
  if (canvas) canvasReply = () => json(ON_CANVAS);
  const view = render(<Editor projectId={project.id} ui={ui} canvas={canvas} />);
  await waitFor(() => expect(ui ? view.queryByLabelText('Whiteboard') : view.queryByText('History')).toBeTruthy(), { timeout: 5000 }); // first render is slow under load
  return view;
}
const emit = (view: RenderResult, tag: string, name: string, detail?: object) => act(async () => { view.container.querySelector(tag)?.dispatchEvent(new CustomEvent(name, { detail })); });
const requests = () => jest.mocked(fetch).mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url)}`).sort();
const openPanel = (view: RenderResult) => act(async () => { fireEvent.click(view.getByText('AI')); });

it('shows the canvas in the V2 shell, not React Flow, reading only (R3.11 EP-3: the read-only legacy view); V1 keeps React Flow', async () => {
  const v1 = await open();
  expect(v1.queryByLabelText('Project canvas')).toBeTruthy();
  expect(v1.queryByLabelText('Whiteboard')).toBeNull();
  const before = requests();
  expect(before).toContain(`GET ${diagramUrl}`);
  v1.unmount(); jest.mocked(fetch).mockClear(); mockGraphMounts = 0;

  const v2 = await open('v2');
  expect(v2.container.querySelector('sic-editor-navbar')).toBeNull();
  expect(v2.container.querySelector('sic-sidebar [slot="brand"]')?.textContent).toBe('ARCHLOOM');
  expect(v2.container.querySelector('.v2-title strong')?.textContent).toBe('First');
  for (const label of ['Share', 'AI']) expect(v2.getByText(label).className).toBe('nav-label');
  expect(v2.queryByText('Save')).toBeNull(); // W2, B3: nothing to save
  expect(mockGraphMounts).toBe(0);
  expect(v2.getAllByText(LEGACY_TEXT.empty).length).toBeGreaterThan(0); // an empty LEGACY pin (N2)
  expect(mockTutor).toBeUndefined(); // no tutor session, no SessionStore
  expect(requests().every((r) => r.startsWith('GET '))).toBe(true);
  expect(requests()).not.toContain(`GET ${chatUrl}`);
  expect(before).toContain(`GET ${diagramUrl}`);
});

it('R2.2: the V2 route never mounts React Flow, also while the user ID is not known yet', async () => {
  mockNoUserId = true;
  const view = render(<Editor projectId={project.id} ui="v2" />);
  await waitFor(() => expect(view.getByText('Loading editor…')).toBeTruthy());
  expect(view.queryByLabelText('Project canvas')).toBeNull();
  mockNoUserId = false;
  view.rerender(<Editor projectId={project.id} ui="v2" />);
  await waitFor(() => expect(view.queryByLabelText('Whiteboard')).toBeTruthy(), { timeout: 5000 });
  expect(view.queryByLabelText('Project canvas')).toBeNull();
  expect(mockGraphMounts).toBe(0);
});

it('places the AI Chat in the AI panel and sends tutor requests to tutor-service with the session token', async () => {
  const view = await open('v2', true);
  expect(view.queryByLabelText('Chat with the tutor')).toBeNull();
  await openPanel(view);
  const panel = view.container.querySelector('#ai-copilot');
  expect(panel?.getAttribute('aria-label')).toBe('AI Chat'); // C1: the panel is the private AI Chat
  expect(panel?.querySelector('[aria-label="Chat with the tutor"]')).toBeTruthy();
  expect(mockChat).toMatchObject({ exports: true, disabled: undefined });
  await mockTutor.fetch('/api/lesson', { method: 'POST', body: '{"question":"q"}', headers: { 'content-type': 'application/json' } });
  const [url, init] = jest.mocked(fetch).mock.calls.at(-1) ?? [];
  expect(url).toBe(`${tutorUrl}/lesson`);
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');
  expect(init?.body).toBe('{"question":"q"}');
});

it('review 3 NB2: Escape inside an open dialog closes only the dialog; elsewhere it closes the AI Chat panel', async () => {
  const view = await open('v2');
  await openPanel(view);
  const dialog = document.createElement('dialog'), field = document.createElement('input');
  dialog.setAttribute('open', ''); dialog.append(field); document.body.append(dialog); // as the portaled story dialog: outside the panel's React tree
  await act(async () => { fireEvent.keyDown(field, { key: 'Escape' }); });
  expect(view.container.querySelector('#ai-copilot')).toBeTruthy(); // the story dialog's Escape never reaches the panel
  dialog.removeAttribute('open');
  await act(async () => { fireEvent.keyDown(field, { key: 'Escape' }); });
  expect(view.container.querySelector('#ai-copilot')).toBeNull();
  dialog.remove();
});

it('review 3 NB2: Escape from a field slotted into a shadow-root dialog (Share, uic-modal) keeps the AI Chat panel', async () => {
  const view = await open('v2');
  await openPanel(view);
  const host = document.createElement('div'), field = document.createElement('input'), dialog = document.createElement('dialog');
  dialog.setAttribute('open', ''); dialog.append(document.createElement('slot'));
  host.attachShadow({ mode: 'open' }).append(dialog); host.append(field); document.body.append(host);
  await act(async () => { fireEvent.keyDown(field, { key: 'Escape' }); });
  expect(view.container.querySelector('#ai-copilot')).toBeTruthy();
  host.remove();
});

it('keeps the board mounted across theme, sidebar, panel and view changes', async () => {
  const view = await open('v2');
  const mounts = mockBoardMounts;
  for (const label of ['AI', 'AI']) await act(async () => { fireEvent.click(view.getByText(label)); });
  expect(view.container.querySelector('#ai-copilot')).toBeNull();
  // UI-20: one panel at a time, at every width: the projects drawer closes AI Chat and AI Chat closes the drawer
  await act(async () => { fireEvent.click(view.getByText('AI')); });
  expect(view.container.querySelector('#ai-copilot')).toBeTruthy();
  await act(async () => { fireEvent.click(view.container.querySelector('.v2-sidebar-toggle') as Element); });
  expect(view.container.querySelector('#ai-copilot')).toBeNull();
  expect(view.container.querySelector('.editor-workspace')?.classList.contains('has-sidebar')).toBe(true);
  await act(async () => { fireEvent.click(view.getByText('AI')); });
  expect(view.container.querySelector('.editor-workspace')?.classList.contains('has-sidebar')).toBe(false);
  await act(async () => { fireEvent.click(view.container.querySelector('.v2-theme-toggle') as Element); });
  await act(async () => { fireEvent.click(view.container.querySelector('.v2-sidebar-toggle') as Element); });
  expect(mockBoardMounts).toBe(mounts);
});

it.each([['OWNER', true], ['EDITOR', true], ['VIEWER', false]])('applies the %s role to the board and the tutor', async (value, writer) => {
  role = value;
  const view = await open('v2', true);
  await openPanel(view);
  expect(mockBoard.readOnly).toBe(!writer);
  expect(mockChat.disabled).toBe(writer ? undefined : CANVAS_TEXT.chatReadOnly);
  expect(view.queryByText(writer ? CANVAS_TEXT.saved : CANVAS_TEXT.viewer)).toBeTruthy();
  expect(!!view.queryByText('Share')).toBe(value === 'OWNER');
});

it('turns the board read-only when access drops to Viewer, without a reload', async () => {
  const view = await open('v2', true);
  expect(mockBoard.readOnly).toBe(false);
  role = 'VIEWER';
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  await waitFor(() => expect(mockBoard.readOnly).toBe(true));
  expect(mockStop).toHaveBeenCalled();
  expect(view.queryByText(CANVAS_TEXT.viewer)).toBeTruthy();
});

it('says the tutor is not running when the stack has no tutor-service', async () => {
  process.env.NEXT_PUBLIC_TUTOR_API_URL = '';
  const view = await open('v2', true);
  await openPanel(view);
  expect(mockChat.disabled).toBe(DISABLED.offline);
  expect(mockBoard.readOnly).toBe(false); // the board still works
});

it('re-checks access on a tutor 403 and signs out on a tutor 401', async () => {
  await open('v2', true);
  const details = () => jest.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith(project.id)).length;
  const checked = details();
  tutorReply = json({ error: { code: 'FORBIDDEN', message: 'x' } }, 403);
  const refused = await act(() => mockTutor.fetch('/api/lesson', { method: 'POST', body: '{}' }));
  expect(await refused.json()).toEqual({ error: 'You no longer have edit access to this project.' });
  await waitFor(() => expect(details()).toBeGreaterThan(checked));
  tutorReply = json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, 401);
  await act(async () => { await mockTutor.fetch('/api/answer', { method: 'POST', body: '{}' }); });
  await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
});

it("keeps only the signed-in user's boards in this browser and removes them all on sign-out", async () => {
  localStorage.setItem(boardKey('someone-else', project.id), '{}');
  localStorage.setItem(`${boardKey('someone-else', project.id)}.memory`, '{}');
  localStorage.setItem(boardKey('user', other.id), '{}');
  localStorage.setItem('unrelated', 'kept');
  const view = await open('v2', true);
  expect(localStorage.getItem(boardKey('someone-else', project.id))).toBeNull();
  expect(localStorage.getItem(`${boardKey('someone-else', project.id)}.memory`)).toBeNull();
  expect(localStorage.getItem(boardKey('user', other.id))).toBe('{}');
  view.unmount();
  mockSignedIn = false;
  render(<Editor projectId={project.id} ui="v2" canvas />);
  await waitFor(() => expect(localStorage.getItem(boardKey('user', other.id))).toBeNull());
  expect(localStorage.getItem('unrelated')).toBe('kept');
});

// UI-20: with a project open the V2 drawer starts closed at every width
it.each([[1024, false], [1440, false]])('opens the V2 projects drawer at %ipx: %s; V1 is unchanged', async (width, docked) => {
  const original = window.innerWidth; window.innerWidth = width;
  const drawer = (view: RenderResult) => view.container.querySelector('.editor-workspace')?.classList.contains('has-sidebar');
  const v2 = await open('v2');
  await waitFor(() => expect(drawer(v2)).toBe(docked));
  v2.unmount();
  const v1 = await open();
  await waitFor(() => expect(drawer(v1)).toBe(true));
  window.innerWidth = original;
});

it('stays under /ui-v2/editor when switching projects', async () => {
  const view = await open('v2');
  await emit(view, 'sic-sidebar', 'project-select', { id: other.id });
  expect(mockPush).toHaveBeenCalledWith(`/ui-v2/editor/${other.id}`); // no unsaved-diagram guard: V2 has no React Flow draft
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

// ---- V2.03D R3.11 EP-3 (OD-1, C1): the unit 04/05 TutorWorkspace is never mounted on the V2 route ----
// Replaces the unit 05 board tests that drove TutorWorkspace through this route (U05-D7..D12, A1.2, A1.6): that path is
// unreachable since R3.11; their canvas-route equivalents are in canvas-workspace.spec.tsx (G1-G5) and board-sync.spec.ts.
it('EP-3: no tutor, no board or chat write, and a local unit 04 board is left untouched', async () => {
  localStorage.setItem(boardKey('user', project.id), '{"messages":[]}');
  const view = await open('v2');
  expect(mockTutor).toBeUndefined();
  expect(view.queryByLabelText('Chat with the tutor')).toBeNull();
  expect(requests().filter((r) => !r.startsWith('GET '))).toEqual([]);
  expect(localStorage.getItem(boardKey('user', project.id))).toBe('{"messages":[]}');
  expect(mockBoard.readOnly).toBe(true);
});

it('EP-3: a project on the canvas, or a canvas route the service does not mount, is the unavailable state', async () => {
  for (const reply of [() => json(ON_CANVAS), () => new Response('Cannot GET', { status: 404 })]) {
    canvasReply = reply;
    const view = render(<Editor projectId={project.id} ui="v2" />);
    expect(await view.findByText(CANVAS_TEXT.loadError)).toBeTruthy();
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    view.unmount();
  }
  expect(requests().filter((r) => !r.startsWith('GET '))).toEqual([]);
});

it('without diagram persistence nothing can be proven: the unavailable state, no tutor', async () => {
  process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE = '';
  const view = render(<Editor projectId={project.id} ui="v2" />);
  expect(await view.findByText(CANVAS_TEXT.loadError)).toBeTruthy();
  expect(mockTutor).toBeUndefined();
});
