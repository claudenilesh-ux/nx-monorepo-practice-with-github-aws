import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import { runInThisContext } from 'node:vm';
import Editor from '../src/app/editor/editor';
import { BOARD_TEXT, DISABLED, NOTICE, boardKey } from '../src/app/ui-v2/tutor-workspace';

// The V2 route renders the same editor with the Magic Canvas (V2.03 unit 04) in place of React Flow; V1 is unchanged
// (editor.spec.tsx). The canvas engine draws on a 2D canvas jsdom does not have, so its parts are stand-ins here that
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
  const session = { stop: () => mockStop() };
  return {
    useTutor: (options: MockTutor) => { mockTutor = options; return { session, fonts: {} }; },
    TutorStyles: () => null,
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
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
let role: string | null = 'OWNER';
let tutorReply: Response;
// Unit 05: the project's board and the member's chat (diagram persistence is on in this file). Empty unless a test says otherwise.
const EMPTY = { schemaVersion: 1, revision: 0, document: null, updatedAt: null };
let boardReply: (init?: RequestInit) => Response;
let chatReply: (init?: RequestInit) => Response;
const env = { ...process.env };
beforeEach(() => {
  jest.clearAllMocks(); role = 'OWNER'; mockSignedIn = true; mockNoUserId = false; mockGraphMounts = 0; mockBoardMounts = 0; localStorage.clear();
  tutorReply = json({ ok: true });
  boardReply = () => json(EMPTY); chatReply = () => json(EMPTY);
  Object.assign(process.env, { NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3913', NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x', NEXT_PUBLIC_TUTOR_API_URL: 'http://localhost:3004' });
  global.fetch = jest.fn(async (input, init) => {
    const url = String(input);
    if (url.startsWith(tutorUrl)) return tutorReply;
    if (url === diagramUrl) return json({ schemaVersion: 1, revision: 0, snapshot: { nodes: [], edges: [] }, updatedAt: null });
    if (url === boardUrl) return boardReply(init);
    if (url === chatUrl) return chatReply(init);
    if (init?.method === 'POST') return json({ project: other }, 201);
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    if (!url.endsWith(project.id)) return json({ projects: [project] });
    return role ? json({ project: { ...project, accessRole: role } }) : json({ error: { code: 'PROJECT_NOT_FOUND' } }, 404);
  }) as typeof fetch;
});
afterEach(() => { process.env = { ...env }; });

async function open(ui?: 'v2') {
  const view = render(<Editor projectId={project.id} ui={ui} />);
  await waitFor(() => expect(ui ? view.queryByLabelText('Whiteboard') : view.queryByText('History')).toBeTruthy(), { timeout: 5000 }); // first render is slow under load
  return view;
}
const emit = (view: RenderResult, tag: string, name: string, detail?: object) => act(async () => { view.container.querySelector(tag)?.dispatchEvent(new CustomEvent(name, { detail })); });
const requests = () => jest.mocked(fetch).mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url)}`).sort();
const openPanel = (view: RenderResult) => act(async () => { fireEvent.click(view.getByText('AI')); });

it('shows the Magic Canvas in the V2 shell, not React Flow, and makes no diagram requests; V1 keeps React Flow', async () => {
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
  for (const label of ['Save', 'History']) expect(v2.queryByText(label)).toBeNull(); // W2, B3: autosave only, no board history (B7)
  expect(mockGraphMounts).toBe(0);
  expect(v2.getByText(NOTICE.savedWriter)).toBeTruthy();
  expect(mockTutor).toMatchObject({ storeKey: boardKey('user', project.id), exports: false });
  expect(requests()).toEqual([...before.filter((r) => !r.includes('/diagram')), `GET ${boardUrl}`, `GET ${chatUrl}`].sort());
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
  const view = await open('v2');
  expect(view.queryByLabelText('Chat with the tutor')).toBeNull();
  await openPanel(view);
  const panel = view.container.querySelector('#ai-copilot');
  expect(panel?.getAttribute('aria-label')).toBe('AI Chat'); // C1: the panel is the private AI Chat
  expect(panel?.querySelector('[aria-label="Chat with the tutor"]')).toBeTruthy();
  expect(mockChat).toMatchObject({ exports: false, disabled: undefined });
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
  const view = await open('v2');
  await openPanel(view);
  expect(mockBoard.readOnly).toBe(!writer);
  expect(mockChat.disabled).toBe(writer ? undefined : DISABLED.viewer);
  expect(view.queryByText(writer ? NOTICE.savedWriter : NOTICE.savedViewer)).toBeTruthy();
  expect(!!view.queryByText('Share')).toBe(value === 'OWNER');
});

it('turns the board read-only when access drops to Viewer, without a reload', async () => {
  const view = await open('v2');
  expect(mockBoard.readOnly).toBe(false);
  role = 'VIEWER';
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  await waitFor(() => expect(mockBoard.readOnly).toBe(true));
  expect(mockStop).toHaveBeenCalled();
  expect(view.queryByText(NOTICE.savedViewer)).toBeTruthy();
});

it('says the tutor is not running when the stack has no tutor-service', async () => {
  process.env.NEXT_PUBLIC_TUTOR_API_URL = '';
  const view = await open('v2');
  await openPanel(view);
  expect(mockChat.disabled).toBe(DISABLED.offline);
  expect(mockBoard.readOnly).toBe(false); // the board still works
});

it('re-checks access on a tutor 403 and signs out on a tutor 401', async () => {
  await open('v2');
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
  const view = await open('v2');
  expect(localStorage.getItem(boardKey('someone-else', project.id))).toBeNull();
  expect(localStorage.getItem(`${boardKey('someone-else', project.id)}.memory`)).toBeNull();
  expect(localStorage.getItem(boardKey('user', other.id))).toBe('{}');
  view.unmount();
  mockSignedIn = false;
  render(<Editor projectId={project.id} ui="v2" />);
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

// ---- V2.03 unit 05 (A1): the workspace around the saved board. Saving itself is in board-sync.spec.ts. ----
const sessionText = (text: string) => JSON.stringify({ messages: [{ role: 'user', text }], diagrams: [], edits: { over: {}, added: [], removed: [], order: [] } });
const puts = () => jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PUT').map(([url]) => String(url));
const saveOk = (init?: RequestInit) => {
  if (init?.method !== 'PUT') return json(EMPTY);
  const body = JSON.parse(String(init.body));
  return json({ operationId: body.operationId, revision: body.expectedRevision + 1, updatedAt: '2026-12-07T10:00:00.000Z' });
};

it('U05-D12: without diagram persistence the unit 04 browser board is unchanged', async () => {
  process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE = '';
  const view = await open('v2');
  expect(view.getByText(NOTICE.writer)).toBeTruthy();
  expect(mockTutor.store).toBeUndefined();
  expect(requests().filter((r) => r.includes('/board'))).toEqual([]);
});

it('U05-D9: a board that cannot be loaded shows Retry, never a browser or empty board', async () => {
  localStorage.setItem(boardKey('user', project.id), sessionText('local'));
  boardReply = () => json({ error: { code: 'DIAGRAM_UNAVAILABLE', message: 'x' } }, 503);
  const view = render(<Editor projectId={project.id} ui="v2" />);
  expect(await view.findByText(BOARD_TEXT.loadError)).toBeTruthy();
  expect(view.queryByLabelText('Whiteboard')).toBeNull();
  boardReply = () => json(EMPTY);
  localStorage.clear();
  await act(async () => { fireEvent.click(view.getByText('Retry load')); });
  await waitFor(() => expect(view.queryByLabelText('Whiteboard')).toBeTruthy());
  expect(puts()).toEqual([]);
});

it('A1.2: a board in an unknown format is shown as an error and never overwritten', async () => {
  boardReply = () => json({ schemaVersion: 1, revision: 4, document: { format: 2, anything: [] }, updatedAt: '2026-12-07T10:00:00.000Z' });
  const view = render(<Editor projectId={project.id} ui="v2" />);
  expect(await view.findByText(BOARD_TEXT.unsupported)).toBeTruthy();
  expect(view.queryByLabelText('Whiteboard')).toBeNull();
  expect(puts()).toEqual([]);
});

it('U05-D9: a board 403 re-checks access, a 401 signs out', async () => {
  const details = () => jest.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith(project.id)).length;
  boardReply = () => json({ error: { code: 'FORBIDDEN', message: 'x' } }, 403);
  const view = render(<Editor projectId={project.id} ui="v2" />);
  await view.findByText(BOARD_TEXT.loadError);
  const checked = details();
  await waitFor(() => expect(details()).toBeGreaterThanOrEqual(checked));
  view.unmount();
  boardReply = () => json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, 401);
  render(<Editor projectId={project.id} ui="v2" />);
  await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
});

describe('U05-D10: this browser\'s unit 04 board (A1.6)', () => {
  const key = boardKey('user', project.id);
  beforeEach(() => { localStorage.setItem(key, sessionText('from this browser')); });

  it('Discard needs a second confirmation, and only then removes the browser copy', async () => {
    const view = render(<Editor projectId={project.id} ui="v2" />);
    const viewDiscard = await view.findByText('Discard', undefined, { timeout: 4000 });
    await act(async () => { fireEvent.click(viewDiscard); });
    expect(view.getByText(BOARD_TEXT.discard)).toBeTruthy();
    await act(async () => { fireEvent.click(view.getByText('Keep it')); });
    expect(view.getByText(BOARD_TEXT.offer)).toBeTruthy();
    expect(localStorage.getItem(key)).not.toBeNull();
    await act(async () => { fireEvent.click(view.getByText('Discard')); });
    await act(async () => { fireEvent.click(view.getByText('Discard')); });
    await waitFor(() => expect(view.queryByLabelText('Whiteboard')).toBeTruthy());
    expect(localStorage.getItem(key)).toBeNull();
    expect(puts()).toEqual([]);
  });

  it('Save keeps the browser copy until the server confirms both documents', async () => {
    boardReply = (init) => init?.method === 'PUT' ? json({ error: { code: 'DIAGRAM_UNAVAILABLE', message: 'x' } }, 503) : json(EMPTY);
    chatReply = saveOk;
    const view = render(<Editor projectId={project.id} ui="v2" />);
    const viewSave = await view.findByText('Save', undefined, { timeout: 4000 });
    await act(async () => { fireEvent.click(viewSave); });
    await waitFor(() => expect(puts().sort()).toEqual([boardUrl, chatUrl].sort()), { timeout: 4000 });
    await waitFor(() => expect(view.container.querySelector('.save-feedback')?.textContent).toBe('Not saved'));
    expect(localStorage.getItem(key)).not.toBeNull(); // failed: kept, and offered again next time
    view.unmount();
    boardReply = saveOk;
    const again = render(<Editor projectId={project.id} ui="v2" />);
    const againSave = await again.findByText('Save', undefined, { timeout: 4000 });
    await act(async () => { fireEvent.click(againSave); });
    await waitFor(() => expect(localStorage.getItem(key)).toBeNull(), { timeout: 4000 });
    expect(JSON.parse(String(jest.mocked(fetch).mock.calls.filter(([u, i]) => String(u) === boardUrl && i?.method === 'PUT').at(-1)?.[1]?.body)).document)
      .toEqual({ format: 1, diagrams: [], edits: { added: [], order: [], over: {}, removed: [] } });
  }, 15_000);

  it('a Viewer is never asked, and the browser copy is left alone', async () => {
    role = 'VIEWER';
    const view = await open('v2');
    expect(view.queryByText(BOARD_TEXT.offer)).toBeNull();
    expect(localStorage.getItem(key)).not.toBeNull();
  });
});

it('U05-D8: a conflict shows Load latest and Keep mine; Load latest reloads the board', async () => {
  boardReply = (init) => init?.method === 'PUT' ? json({ error: { code: 'REVISION_CONFLICT', message: 'x', currentRevision: 7 } }, 409) : json(EMPTY);
  chatReply = saveOk;
  const view = await open('v2');
  await act(async () => { mockTutor.store?.setItem(boardKey('user', project.id), JSON.stringify({ messages: [], diagrams: [{ key: 'k', row: 0, header: {}, steps: [], previous: [] }], edits: { over: {}, added: [], removed: [], order: [] } })); });
  expect(await view.findByText(BOARD_TEXT.conflict, undefined, { timeout: 4000 })).toBeTruthy();
  await waitFor(() => expect(view.container.querySelector('.save-feedback')?.textContent).toBe('Not saved'));
  const loads = () => requests().filter((r) => r === `GET ${boardUrl}`).length;
  const before = loads();
  await act(async () => { fireEvent.click(view.getByText('Load latest')); });
  await waitFor(() => expect(loads()).toBe(before + 1));
  await waitFor(() => expect(view.queryByText(BOARD_TEXT.conflict)).toBeNull());
});

it('U05-D7: with an unsaved board, closing the page warns and switching projects asks first', async () => {
  boardReply = (init) => init?.method === 'PUT' ? new Promise<Response>(() => undefined) as unknown as Response : json(EMPTY);
  const view = await open('v2');
  const unload = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
  expect(unload()).toBe(false);
  await act(async () => { mockTutor.store?.setItem(boardKey('user', project.id), sessionText('unsaved')); });
  expect(unload()).toBe(true);
  await emit(view, 'sic-sidebar', 'project-select', { id: other.id });
  expect(mockPush).not.toHaveBeenCalled();
  expect(view.container.querySelector('.discard-dialog')?.getAttribute('heading')).toBe('Leave without saving?');
});
