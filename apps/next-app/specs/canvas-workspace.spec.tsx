import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import { StrictMode } from 'react';
import { runInThisContext } from 'node:vm';
import { compileLesson, DEFAULT, EMPTY_DOCUMENT, SAMPLES, serializeCanvasDocument, serializeCanvasDocument2, upgradeToFormat2, type Board, type CanvasDocument, type CanvasDocument2 } from '@nx-learning/canvas-core';
import { BoardApiError, LEGACY_TEXT, type AccessResult, type DocumentSave, type LegacyApis, type LoadedCanvas, type VersionMeta } from '@nx-learning/canvas-sync';
import { AUTOSAVE_MS } from '../src/app/ui-v2/board-sync';
import { HISTORY_TEXT } from '../src/app/ui-v2/canvas-history';
import { draftKey, readDraft, writeDraft, type Role } from '../src/app/ui-v2/canvas-sync';
import CanvasWorkspace, { CANVAS_TEXT, canvasStoreKey } from '../src/app/ui-v2/canvas-workspace';
import { pruneBoards } from '../src/app/ui-v2/tutor-workspace';
import { announcePanel } from '../src/app/ui-v2/workspace-shell';

// V2.03C-U5: the workspace around the one canvas: G2 routing and load failures, the viewer, G1 drafts and Keep mine,
// G5 role downgrade, G3 history/restore through the U3 API. The engine draws on a 2D canvas jsdom lacks, so the
// canvas-web parts are stand-ins recording what the workspace gave them (as in editor-v2.spec.tsx).
jest.mock('@nx-learning/shared-sections', () => ({}));
jest.mock('../src/app/ui-v2/canvas-tools', () => ({ CanvasTools: () => <div aria-label="Component library" /> }));
type MockTutor = { storeKey: string; store: { setItem(key: string, value: string): void; getItem(key: string): string | null } };
let mockTutor: MockTutor;
let mockBoards: { readOnly: boolean; design?: unknown }[];
let mockChat: { disabled?: string };
const mockStop = jest.fn();
let mockHost: unknown;
const mockRehearse = jest.fn();
let mockLocked = false;
jest.mock('@nx-learning/canvas-web', () => {
  const session = { memory: { prefs: [], notes: [], clean: 0 }, forget: () => undefined, doc: { format: 1, elements: [], frames: [], lessons: [] }, stop: () => mockStop(), rehearse: false, setRehearse: (on: boolean) => mockRehearse(on), busy: false, subscribe: () => () => undefined, getVersion: () => 0, scene: () => ({ els: [] }), attachEdits: (h: unknown) => { mockHost = h; }, cancelStaged: () => undefined, get editLocked() { return mockLocked; } }; // C3.4 seams
  return {
    useTutor: (options: MockTutor) => { mockTutor = options; return { session, fonts: {} }; },
    TutorStyles: () => null,
    SYSTEM_FONTS: {},
    TutorFrame: ({ className, children }: { className: string; children: React.ReactNode }) => <div className={className}>{children}</div>,
    Whiteboard: (props: { readOnly: boolean; authoring?: boolean; session?: { doc?: { elements?: { id: string }[] } } }) => { mockBoards.push(props); return <div aria-label="Whiteboard" data-readonly={String(props.readOnly)} data-ids={props.session?.doc?.elements?.map((e) => e.id).join(',')} />; },
    Chat: (props: typeof mockChat) => { mockChat = props; return <section aria-label="Chat with the tutor" />; },
  };
});
Object.assign(globalThis, runInThisContext('({ Response, Headers, Request })'));

const PROJECT = '11111111-1111-4111-8111-111111111111';
const KEY = canvasStoreKey('user_a', PROJECT);
const DRAFT = draftKey('user_a', PROJECT);
const rect = (id: string) => ({ ...DEFAULT, id, type: 'rect', seed: 1, x: 0, y: 40, w: 80, h: 60 });
const text = (...ids: string[]) => serializeCanvasDocument({ ...EMPTY_DOCUMENT, elements: ids.map(rect) } as CanvasDocument);
const canvasAt = (revision: number, t: string, state: LoadedCanvas['authority']['state'] = 'CANVAS'): LoadedCanvas =>
  ({ schemaVersion: JSON.parse(t).format, revision, text: t, document: JSON.parse(t), authority: { state, writable: state === 'CANVAS' || state === 'NEW' } });
const meta = (n: number, kind: VersionMeta['kind'] = 'CANVAS'): VersionMeta =>
  ({ id: `0000000${n}-0000-4000-8000-000000000000`, versionNumber: n, sourceRevision: n, name: `v${n}`, kind, createdBy: 'user_a', createdAt: '2026-12-01T00:00:00.000Z' });

const memory = new Map<string, string>();
const local = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };
let loads: (() => Promise<LoadedCanvas>)[];
let saves: DocumentSave[];
let saveAnswer: (request: DocumentSave) => Promise<{ revision: number }>;
const api = {
  load: jest.fn(async () => (loads.length > 1 ? loads.shift()! : loads[0])()),
  save: jest.fn(async (_p: string, request: DocumentSave) => { saves.push(request); return saveAnswer(request); }),
  versions: jest.fn(async () => [meta(1), meta(2, 'LEGACY_ARCHITECTURE')]),
  version: jest.fn(async (_p: string, id: string) => ({ ...meta(1), id, document: JSON.parse(text('old')) })),
  createVersion: jest.fn(async () => meta(3)),
  restore: jest.fn(async (_p: string, _v: string, r: { operationId: string; expectedRevision: number }) => ({ revision: r.expectedRevision + 1, removed: [] })),
};
const boards = { load: jest.fn(async () => ({ revision: 0, document: null })), save: jest.fn(async (_p: string, _d: string, r: DocumentSave) => ({ revision: r.expectedRevision + 1 })) };
const signals = { unauthorized: jest.fn(), accessLost: jest.fn() };
// R3.11: the legacy rows behind the read-only view (GET only by construction: these APIs have no write method)
let legacyRows: { diagram: { revision: number; snapshot: Record<string, unknown> }; versions: (VersionMeta & { snapshot: Record<string, unknown> })[]; access: AccessResult };
const uid = (name: string) => `aaaaaaaa-0000-4000-8000-${name.replace(/\D/g, '').padStart(12, '0')}`; // snapshot ids are UUIDs
const ids = (...names: string[]) => names.map(uid).join(',');
const graph = (...names: string[]) => ({ nodes: names.map((name, i) => ({ id: uid(name), componentId: 'aws-ec2', position: { x: i * 300, y: 0 } })), edges: [] });
const legacyApis: LegacyApis = {
  canvas: { load: jest.fn(async () => api.load()) },
  legacy: {
    diagram: jest.fn(async () => legacyRows.diagram),
    versions: jest.fn(async () => legacyRows.versions.map(({ snapshot: _, kind: __, ...m }) => m)),
    version: jest.fn(async (_p: string, id: string) => { const { kind: _, ...v } = legacyRows.versions.find((x) => x.id === id)!; return v; }),
  },
  boards: { load: jest.fn(async () => ({ revision: 0, document: null })) },
  access: jest.fn(async () => legacyRows.access),
};

function props(role: Role = 'OWNER', enabled = true) {
  return { enabled, userId: 'user_a', projectId: PROJECT, role, getToken: async () => 'token', panel: document.body, canvasApi: api, boards,
    onUnauthorized: signals.unauthorized, onAccessLost: signals.accessLost, legacyApis, local };
}
async function open(role: Role = 'OWNER', enabled = true): Promise<RenderResult> {
  let view!: RenderResult;
  await act(async () => { view = render(<CanvasWorkspace {...props(role, enabled)} />); });
  return view;
}
const board = (view: RenderResult) => view.getAllByLabelText('Whiteboard')[0];
const click = (view: RenderResult, label: string) => act(async () => { fireEvent.click(view.getByText(label)); });
const edit = (t: string) => act(async () => { mockTutor.store.setItem(`${KEY}.canvas`, t); });
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.clearAllMocks();
  memory.clear(); mockBoards = []; saves = [];
  loads = [async () => canvasAt(3, text('a'))];
  saveAnswer = async (r) => ({ revision: r.expectedRevision + 1 });
  mockLocked = false;
  legacyRows = { diagram: { revision: 0, snapshot: { nodes: [], edges: [] } }, versions: [], access: { ok: true, role: 'OWNER' } };
});
afterEach(() => jest.useRealTimers());

describe('G2 routing and load failures', () => {
  it('a failed load is an error with Retry: never an empty writable canvas, never the legacy writer', async () => {
    loads = [async () => { throw new BoardApiError('UNAVAILABLE'); }, async () => canvasAt(3, text('a'))];
    const view = await open();
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.loadError);
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    expect(legacyApis.legacy.diagram).not.toHaveBeenCalled();
    await click(view, 'Retry load');
    expect(board(view).dataset.readonly).toBe('false');
  });
  it.each([
    ['UNAUTHORIZED', 'unauthorized'], ['FORBIDDEN', 'accessLost'], ['PROJECT_NOT_FOUND', 'accessLost'],
  ] as const)('%s on load: reported, nothing opened', async (code, signal) => {
    loads = [async () => { throw new BoardApiError(code); }];
    const view = await open();
    expect(signals[signal]).toHaveBeenCalledTimes(1);
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    expect(legacyApis.legacy.diagram).not.toHaveBeenCalled();
  });
  it('a document from a newer schema asks for an update, not an empty canvas', async () => {
    loads = [async () => { throw new BoardApiError('UNSUPPORTED_FORMAT'); }];
    const view = await open();
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.unsupported);
  });
  it('FROZEN and MAINTENANCE with a document: the canvas, read only; nothing is saved', async () => {
    for (const [state, line] of [['FROZEN', CANVAS_TEXT.frozen], ['MAINTENANCE', CANVAS_TEXT.maintenance]] as const) {
      loads = [async () => canvasAt(4, text('m'), state)];
      const view = await open();
      expect(board(view).dataset.readonly).toBe('true');
      expect(view.getByText(line)).toBeTruthy();
      expect(mockChat.disabled).toBe(CANVAS_TEXT.chatReadOnly);
      view.unmount();
    }
  });
});

describe('U5.1 one canvas, viewer', () => {
  it('opens under StrictMode (dev double mount): the load is not dropped, and history lists versions', async () => {
    let view!: RenderResult;
    await act(async () => { view = render(<StrictMode><CanvasWorkspace {...props()} /></StrictMode>); });
    expect(board(view).dataset.readonly).toBe('false');
    await click(view, 'History');
    expect(view.getByText('v1')).toBeTruthy();
  });
  it('a writer gets one Whiteboard and the project\'s document; C1 Q4: the creator Studio by default, components only with the internal authoring flag', async () => {
    const view = await open('EDITOR');
    expect(view.getAllByLabelText('Whiteboard')).toHaveLength(1);
    expect(board(view).dataset.readonly).toBe('false');
    expect(mockBoards[0].design).toBeUndefined(); // creator Studio: no architecture authoring
    expect((mockBoards[0] as { authoring?: boolean }).authoring).toBe(true); // developer, 2026-12-15: editors draw (shapes, arrows, text, pen); Viewers stay read only
    expect(view.queryByLabelText('Component library')).toBeNull();
    view.unmount();
    let internal!: RenderResult;
    await act(async () => { internal = render(<CanvasWorkspace {...props('EDITOR')} authoring />); });
    expect(mockBoards.at(-1)?.design).toMatchObject({ unified: true });
    expect(internal.getByLabelText('Component library')).toBeTruthy();
    expect(mockTutor.storeKey).toBe(KEY);
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('a'));
    expect(view.getByText(CANVAS_TEXT.saved)).toBeTruthy();
  });
  it('a Viewer sees the canvas read only, no tools, the tutor cannot draw, and edits are never sent', async () => {
    jest.useFakeTimers();
    const view = await open('VIEWER');
    expect(board(view).dataset.readonly).toBe('true');
    expect(view.queryByLabelText('Component library')).toBeNull();
    expect(mockChat.disabled).toBe(CANVAS_TEXT.chatReadOnly);
    expect(view.getByText(CANVAS_TEXT.viewer)).toBeTruthy();
    await edit(text('a', 'b'));
    await tick(10 * AUTOSAVE_MS);
    expect(api.save).not.toHaveBeenCalled();
    expect(readDraft(DRAFT, local)).toBeNull();
  });
});

describe('G1 drafts and conflicts', () => {
  it('autosave: one PUT /canvas after the debounce, against the loaded revision', async () => {
    jest.useFakeTimers();
    await open();
    await edit(text('a', 'b'));
    expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: text('a', 'b') });
    await tick(AUTOSAVE_MS);
    expect(saves).toMatchObject([{ expectedRevision: 3, document: text('a', 'b') }]);
    expect(readDraft(DRAFT, local)).toBeNull();
  });
  it('a stored draft is offered, never sent by itself; a draft older than the server says so', async () => {
    jest.useFakeTimers();
    writeDraft(DRAFT, { base: 2, text: text('mine') }, local);
    const view = await open();
    expect(view.getByRole('dialog').textContent).toContain(CANVAS_TEXT.draftNewer);
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    await tick(10 * AUTOSAVE_MS);
    expect(api.save).not.toHaveBeenCalled();
    await click(view, 'Continue with my changes');
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('mine'));
    await tick(AUTOSAVE_MS);
    expect(saves).toMatchObject([{ expectedRevision: 3, document: text('mine') }]);
  });
  it('discarding a draft asks first; Keep them returns to the offer', async () => {
    writeDraft(DRAFT, { base: 3, text: text('mine') }, local);
    const view = await open();
    expect(view.getByRole('dialog').textContent).not.toContain(CANVAS_TEXT.draftNewer);
    await click(view, 'Discard');
    expect(view.getByRole('alertdialog')).toBeTruthy();
    await click(view, 'Keep them');
    expect(readDraft(DRAFT, local)).not.toBeNull();
    await click(view, 'Discard');
    await act(async () => { fireEvent.click(view.getAllByText('Discard').at(-1)!); });
    expect(readDraft(DRAFT, local)).toBeNull();
    expect(board(view).dataset.readonly).toBe('false');
  });
  it('a draft equal to the server or not a canvas is dropped, not offered', async () => {
    memory.set(DRAFT, JSON.stringify({ base: 3, text: '{"format":99}' }));
    const view = await open();
    expect(view.queryByRole('dialog')).toBeNull();
    expect(memory.has(DRAFT)).toBe(false);
  });
  it('conflict: nothing overwrites the newer server revision until Keep mine is confirmed', async () => {
    jest.useFakeTimers();
    saveAnswer = async () => { throw new BoardApiError('REVISION_CONFLICT', 9); };
    const view = await open();
    await edit(text('a', 'mine'));
    await tick(AUTOSAVE_MS);
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.conflict);
    await click(view, 'Keep mine');
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.keepMineDetail);
    await tick(10 * AUTOSAVE_MS);
    expect(saves).toHaveLength(1);
    await click(view, 'Cancel');
    await click(view, 'Keep mine');
    saveAnswer = async (r) => ({ revision: r.expectedRevision + 1 });
    await click(view, 'Replace');
    await tick(0);
    expect(saves[1]).toMatchObject({ expectedRevision: 9, document: text('a', 'mine') });
  });
});

describe('G5 role and access', () => {
  it('C3.4 V-b: revalidation asks the server for the current role; a downgrade not yet in the prop is ACCESS_LOST (Codex PR 66)', async () => {
    let now: Role | null = 'VIEWER';
    await act(async () => { render(<CanvasWorkspace {...props('EDITOR')} currentRole={async () => now} />); });
    const host = mockHost as { access(): Promise<boolean> };
    expect(await host.access()).toBe(false); // the server says Viewer, the cached prop still says Editor
    now = 'EDITOR';
    expect(await host.access()).toBe(true);
    now = null; // the detail could not be read: fail closed
    expect(await host.access()).toBe(false);
  });
  it('a downgrade to Viewer stops autosave and the tutor at once, keeps the draft, and reopens read only', async () => {
    jest.useFakeTimers();
    const view = await open('EDITOR');
    await edit(text('a', 'b'));
    await act(async () => { view.rerender(<CanvasWorkspace {...props('VIEWER')} />); });
    expect(mockStop).toHaveBeenCalled();
    await tick(10 * AUTOSAVE_MS);
    expect(api.save).not.toHaveBeenCalled();
    expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: text('a', 'b') });
    expect(board(view).dataset.readonly).toBe('true');
  });
  it('C3: a newer canvas on focus never drops an open AI preview; it loads once the preview is closed', async () => {
    loads = [async () => canvasAt(3, text('a')), async () => canvasAt(5, text('new'))];
    await open();
    mockLocked = true;
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(api.load).toHaveBeenCalledTimes(1);
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('a'));
    mockLocked = false;
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('new')));
  });
  it('C3: a freshness answer that arrives after a preview opened does not reload (Codex PR 67 round 4)', async () => {
    let late!: (c: LoadedCanvas) => void;
    loads = [async () => canvasAt(3, text('a')), () => new Promise((resolve) => { late = resolve; })];
    await open();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    mockLocked = true; // the preview opens while the freshness request is in flight
    await act(async () => { late(canvasAt(5, text('new'))); });
    expect(api.load).toHaveBeenCalledTimes(2);
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('a'));
    mockLocked = false;
  });
  it('an answer to an older load is ignored', async () => {
    let late!: (c: LoadedCanvas) => void;
    loads = [() => new Promise((resolve) => { late = resolve; }), async () => canvasAt(5, text('new'), 'FROZEN')];
    const view = await open('EDITOR');
    await act(async () => { view.rerender(<CanvasWorkspace {...props('OWNER')} />); });
    await act(async () => { late(canvasAt(3, text('old'))); });
    expect(board(view).dataset.readonly).toBe('true');
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('new'));
  });
  it('403 on save: access lost, nothing more sent', async () => {
    jest.useFakeTimers();
    saveAnswer = async () => { throw new BoardApiError('FORBIDDEN'); };
    const view = await open();
    await edit(text('a', 'b'));
    await tick(AUTOSAVE_MS);
    expect(signals.accessLost).toHaveBeenCalledTimes(1);
    expect(view.getByText(CANVAS_TEXT.accessLost)).toBeTruthy();
    await edit(text('a', 'c'));
    await tick(10 * AUTOSAVE_MS);
    expect(saves).toHaveLength(1);
  });
});

describe('G3 version history', () => {
  it('restore is committed by the U3 restore API against the current revision, then the canvas is loaded again', async () => {
    loads = [async () => canvasAt(3, text('a')), async () => canvasAt(4, text('old'))];
    const view = await open();
    await click(view, 'History');
    await act(async () => { fireEvent.click(view.getAllByText('Restore')[0]); });
    expect(api.restore).toHaveBeenCalledWith(PROJECT, meta(1).id, { operationId: expect.any(String), expectedRevision: 3 });
    expect(api.save).not.toHaveBeenCalled(); // never an autosave of the old document
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('old'));
    expect(view.container.textContent).toContain(HISTORY_TEXT.restored);
  });
  it('after a restore the chat continues from its saved revision and keeps its messages (browser: chat PUT 409)', async () => {
    jest.useFakeTimers();
    loads = [async () => canvasAt(3, text('a')), async () => canvasAt(4, text('old'))];
    const view = await open();
    const chat = (n: number) => JSON.stringify({ messages: Array.from({ length: n }, (_, i) => ({ role: 'user', text: `q${i}` })) });
    await act(async () => { mockTutor.store.setItem(`${KEY}.chat`, chat(1)); });
    await tick(AUTOSAVE_MS);
    expect(boards.save).toHaveBeenLastCalledWith(PROJECT, 'chat', expect.objectContaining({ expectedRevision: 0 }));
    await click(view, 'History');
    await act(async () => { fireEvent.click(view.getAllByText('Restore')[0]); });
    expect(mockTutor.store.getItem(`${KEY}.chat`)).toBe(chat(1));
    await act(async () => { mockTutor.store.setItem(`${KEY}.chat`, chat(2)); });
    await tick(AUTOSAVE_MS);
    expect(boards.save).toHaveBeenLastCalledWith(PROJECT, 'chat', expect.objectContaining({ expectedRevision: 1 }));
  });
  it('an architecture-only (legacy) version asks first; Cancel restores nothing', async () => {
    const view = await open();
    await click(view, 'History');
    await act(async () => { fireEvent.click(view.getAllByText('Restore')[1]); });
    expect(view.getByRole('alertdialog').textContent).toContain(HISTORY_TEXT.legacyDetail);
    expect(view.getByText(new RegExp(HISTORY_TEXT.legacyLabel))).toBeTruthy();
    await click(view, 'Cancel');
    expect(api.restore).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(view.getAllByText('Restore')[1]); });
    await click(view, 'Restore architecture');
    expect(api.restore).toHaveBeenCalledWith(PROJECT, meta(2).id, expect.objectContaining({ expectedRevision: 3 }));
  });
  it('unsaved changes block create and restore', async () => {
    jest.useFakeTimers();
    const view = await open();
    await edit(text('a', 'b'));
    await click(view, 'History');
    expect(view.getByText(HISTORY_TEXT.unsafe)).toBeTruthy();
    expect(view.getAllByText('Restore')[0].hasAttribute('disabled')).toBe(true);
  });
  it('a refused restore (conflict) releases autosave and loads the latest canvas', async () => {
    api.restore.mockRejectedValueOnce(new BoardApiError('REVISION_CONFLICT', 7));
    loads = [async () => canvasAt(3, text('a')), async () => canvasAt(7, text('theirs'))];
    const view = await open();
    await click(view, 'History');
    await act(async () => { fireEvent.click(view.getAllByText('Restore')[0]); });
    expect(view.getByRole('alert').textContent).toContain(HISTORY_TEXT.conflict);
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text('theirs'));
  });
  it('a Viewer can list and preview versions read only, but not create or restore', async () => {
    const view = await open('VIEWER');
    await click(view, 'History');
    expect(view.queryByText('Restore')).toBeNull();
    expect(view.queryByText(/Create version/)).toBeNull();
    await act(async () => { fireEvent.click(view.getByText('v1')); });
    expect(view.getByText(/Preview\. Close it in History/)).toBeTruthy();
    expect(mockBoards.at(-1)?.readOnly).toBe(true);
  });
  it('another panel closing History also closes its version preview (Codex PR 69)', async () => {
    const view = await open('VIEWER');
    await click(view, 'History');
    await act(async () => { fireEvent.click(view.getByText('v1')); });
    expect(view.getByText(/Preview\. Close it in History/)).toBeTruthy();
    await act(async () => { announcePanel('chat'); });
    expect(view.queryByText(/Preview\. Close it in History/)).toBeNull();
  });
});

describe('V2.03C-U5 polish', () => {
  it('F7: a development build offers a writer the Rehearse switch; it turns on the session\'s rehearsal (rehearse: true on tutor requests)', async () => {
    const view = await open('EDITOR');
    await act(async () => { fireEvent.click(view.getByLabelText('Rehearse')); });
    expect(mockRehearse).toHaveBeenCalledWith(true);
  });
  it('F7: no Rehearse switch for a Viewer', async () => {
    expect((await open('VIEWER')).queryByLabelText('Rehearse')).toBeNull();
  });
  it('F7: no Rehearse switch in a production build', async () => {
    const env = process.env as Record<string, string | undefined>, was = env.NODE_ENV;
    env.NODE_ENV = 'production';
    try { expect((await open('OWNER')).queryByLabelText('Rehearse')).toBeNull(); } finally { env.NODE_ENV = was; }
  });
  it('browser privacy: another account\'s canvas memory and drafts are removed when the canvas opens, and all of them on sign-out', async () => {
    const theirs = [`${canvasStoreKey('user_b', PROJECT)}.memory`, draftKey('user_b', PROJECT)], mine = [`${KEY}.memory`, DRAFT];
    for (const key of [...theirs, ...mine, 'unrelated']) localStorage.setItem(key, '{}');
    await open();
    expect([...theirs, ...mine, 'unrelated'].map((key) => localStorage.getItem(key) !== null)).toEqual([false, false, true, true, true]);
    pruneBoards(); // sign-out (editor.tsx)
    expect([...mine, 'unrelated'].map((key) => localStorage.getItem(key) !== null)).toEqual([false, false, true]);
    localStorage.clear();
  });
});

// C2a.4 (contract §9.5, A-17.2): the server decides the format; drafts follow it. A format-1 canvas keeps today's v2
// drafts; a format-2 canvas writes v3, offers a v2 draft upgraded with its base kept, and sends a stale upgraded draft
// against its own base so the conflict recovery decides. A draft another format cannot open is kept, never deleted.
describe('C2a.4 dual-format drafts', () => {
  const V3 = draftKey('user_a', PROJECT, 2);
  const text2 = (...ids: string[]) => { const u = upgradeToFormat2(JSON.parse(text(...ids))); if (!u.ok) throw new Error('fixture'); return serializeCanvasDocument2(u.document as CanvasDocument2); };
  /** U5: an item named page1 in a multi-page lesson: format 1 opens it, the upgrade is refused (UPGRADE_AMBIGUOUS) */
  const ambiguousText = () => {
    const { steps, ...header } = JSON.parse(JSON.stringify(SAMPLES.spotlight)) as Board;
    (steps[0] as { add: { id: string }[] }).add[0].id = 'page1';
    const c = compileLesson({ key: 'l2', header: { board: header }, steps });
    if (!c.ok) throw new Error('fixture');
    return serializeCanvasDocument({ format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  };
  it('W = 2: a v2 draft is offered upgraded (base kept); its save is format 2; v2 and v3 are removed once saved', async () => {
    jest.useFakeTimers();
    loads = [async () => canvasAt(3, text2('a'))];
    writeDraft(DRAFT, { base: 3, text: text('mine') }, local);
    const view = await open();
    expect(view.getByRole('dialog').textContent).not.toContain(CANVAS_TEXT.draftConflict);
    await click(view, 'Continue with my changes');
    expect(mockTutor.store.getItem(`${KEY}.canvas`)).toBe(text2('mine'));
    expect(readDraft(DRAFT, local)).not.toBeNull(); // the v2 draft stays until its content is saved
    await edit(text2('mine', 'b'));
    expect(readDraft(V3, local)).toEqual({ base: 3, text: text2('mine', 'b'), upgraded: true, from: text('mine'), fromBase: 3 });
    await tick(AUTOSAVE_MS);
    expect(saves).toMatchObject([{ expectedRevision: 3, document: text2('mine', 'b') }]);
    expect(saves[0].document.startsWith('{"format":2,')).toBe(true);
    expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([null, null]);
    await edit(text2('mine', 'b', 'c')); // STRICT review N1: after the first save a draft is an ordinary format-2 draft
    expect(readDraft(V3, local)?.upgraded).toBeUndefined();
    expect(readDraft(V3, local)?.from).toBeUndefined();
  });
  it('W = 2: a stale upgraded draft is saved against its base: REVISION_CONFLICT, conflict recovery, nothing overwritten or lost', async () => {
    jest.useFakeTimers();
    loads = [async () => canvasAt(3, text2('a'))];
    saveAnswer = async (r) => { if (r.expectedRevision !== 3) throw new BoardApiError('REVISION_CONFLICT', 3); return { revision: 4 }; };
    writeDraft(DRAFT, { base: 2, text: text('mine') }, local);
    const view = await open();
    expect(view.getByRole('dialog').textContent).toContain(CANVAS_TEXT.draftConflict);
    await click(view, 'Continue with my changes');
    await tick(AUTOSAVE_MS);
    expect(saves).toMatchObject([{ expectedRevision: 2, document: text2('mine') }]);
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.conflict);
    expect(readDraft(DRAFT, local)).toEqual({ base: 2, text: text('mine') });
    expect(readDraft(V3, local)).toEqual({ base: 2, text: text2('mine'), upgraded: true, from: text('mine'), fromBase: 2 });
    await click(view, 'Keep mine');
    await click(view, 'Replace');
    await tick(0);
    expect(saves[1]).toMatchObject({ expectedRevision: 3, document: text2('mine') });
    expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([null, null]);
  });
  it('W = 2: a v3 draft is offered first; a stale one keeps the U5 rule (D5); discarding an upgraded one removes its v2 origin', async () => {
    loads = [async () => canvasAt(3, text2('a'))];
    writeDraft(V3, { base: 2, text: text2('mine') }, local);
    writeDraft(DRAFT, { base: 1, text: text('older') }, local);
    let view = await open();
    expect(view.getByRole('dialog').textContent).toContain(CANVAS_TEXT.draftNewer);
    view.unmount();
    writeDraft(V3, { base: 3, text: text2('mine'), upgraded: true, from: text('older'), fromBase: 1 }, local);
    view = await open();
    await click(view, 'Discard');
    await act(async () => { fireEvent.click(view.getAllByText('Discard').at(-1)!); });
    expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([null, null]);
  });
  it('STRICT review NB2: an upgraded v3 draft equal to the server canvas is removed; a newer v2 draft stays', async () => {
    loads = [async () => canvasAt(3, text2('a'))];
    const newer = { base: 3, text: text('newer') };
    writeDraft(V3, { base: 3, text: text2('a'), upgraded: true, from: text('older') }, local);
    writeDraft(DRAFT, newer, local);
    const view = await open();
    expect(view.queryByRole('dialog')).toBeNull(); // v3 was the server's content; the newer v2 draft is offered next time
    expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([newer, null]);
  });
  it('STRICT review N2: a v2 draft written after the upgrade (rollback edits) is never removed by the older upgraded draft', async () => {
    jest.useFakeTimers();
    loads = [async () => canvasAt(3, text2('a'))];
    const newer = { base: 3, text: text('newer') };
    writeDraft(V3, { base: 3, text: text2('mine'), upgraded: true, from: text('older') }, local);
    writeDraft(DRAFT, newer, local);
    let view = await open();
    await click(view, 'Discard');
    await act(async () => { fireEvent.click(view.getAllByText('Discard').at(-1)!); });
    expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([newer, null]); // discarded only what was offered
    view.unmount();
    writeDraft(V3, { base: 3, text: text2('mine'), upgraded: true, from: text('older') }, local);
    view = await open();
    await click(view, 'Continue with my changes');
    await edit(text2('mine', 'b'));
    await tick(AUTOSAVE_MS);
    expect(saves).toMatchObject([{ expectedRevision: 3, document: text2('mine', 'b') }]);
    expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([newer, null]); // saved: the newer v2 draft stays
  });
  // PR #59 integration review IR-1: a v2 draft is the upgraded draft's origin only while both its text and its own base
  // still match; a newer v2 draft with the same text against another base (rollback edits) is different unsaved work.
  describe('IR-1: the v2 origin is identified by its text and its base', () => {
    const origin = { base: 3, text: text('mine') }, sameTextNewerBase = { base: 4, text: text('mine') };
    it('save: the unchanged origin is removed; a same-text v2 draft written against another base after the offer stays', async () => {
      jest.useFakeTimers();
      loads = [async () => canvasAt(3, text2('a'))];
      writeDraft(DRAFT, origin, local);
      let view = await open();
      await click(view, 'Continue with my changes');
      await edit(text2('mine', 'b'));
      expect(readDraft(V3, local)).toEqual({ base: 3, text: text2('mine', 'b'), upgraded: true, from: text('mine'), fromBase: 3 });
      writeDraft(DRAFT, sameTextNewerBase, local); // another tab, W = 1, after the upgrade
      await tick(AUTOSAVE_MS);
      expect(saves).toHaveLength(1);
      expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([sameTextNewerBase, null]);
      view.unmount(); memory.clear(); saves = [];
      writeDraft(DRAFT, origin, local);
      view = await open();
      await click(view, 'Continue with my changes');
      await edit(text2('mine', 'b'));
      await tick(AUTOSAVE_MS);
      expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([null, null]);
    });
    it('Discard of an upgraded v2 offer (DR-1): the unchanged origin is removed; a same-text newer-base or changed v2 draft stays', async () => {
      loads = [async () => canvasAt(3, text2('a'))];
      for (const later of [null, sameTextNewerBase, { base: 3, text: text('changed') }]) {
        memory.clear();
        writeDraft(DRAFT, origin, local);
        const view = await open();
        expect(view.getByRole('dialog')).toBeTruthy();
        if (later) writeDraft(DRAFT, later, local);
        await click(view, 'Discard');
        await act(async () => { fireEvent.click(view.getAllByText('Discard').at(-1)!); });
        expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([later, null]);
        view.unmount();
      }
    });
    it('a v3 draft equal to the server (DR-2): its unchanged origin is removed; a same-text newer-base v2 draft stays', async () => {
      loads = [async () => canvasAt(3, text2('a'))];
      for (const [v2, expected] of [[{ base: 1, text: text('older') }, null], [{ base: 2, text: text('older') }, { base: 2, text: text('older') }]] as const) {
        memory.clear();
        writeDraft(V3, { base: 3, text: text2('a'), upgraded: true, from: text('older'), fromBase: 1 }, local);
        writeDraft(DRAFT, v2, local);
        const view = await open();
        expect(view.queryByRole('dialog')).toBeNull();
        expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([expected, null]);
        view.unmount();
      }
    });
    it('reload of an upgraded v3 draft: save and Discard remove only the origin with the recorded base', async () => {
      jest.useFakeTimers();
      loads = [async () => canvasAt(3, text2('a'))];
      const upgraded = { base: 3, text: text2('mine'), upgraded: true as const, from: text('older'), fromBase: 1 };
      for (const [v2, expected] of [[{ base: 1, text: text('older') }, null], [{ base: 2, text: text('older') }, { base: 2, text: text('older') }]] as const) {
        for (const action of ['save', 'discard'] as const) {
          memory.clear(); saves = [];
          writeDraft(V3, upgraded, local);
          writeDraft(DRAFT, v2, local);
          const view = await open();
          if (action === 'save') {
            await click(view, 'Continue with my changes');
            await edit(text2('mine', 'b'));
            await tick(AUTOSAVE_MS);
            expect(saves).toHaveLength(1);
          } else {
            await click(view, 'Discard');
            await act(async () => { fireEvent.click(view.getAllByText('Discard').at(-1)!); });
          }
          expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([expected, null]);
          view.unmount();
        }
      }
    });
    it('a v3 draft written before IR-1 (no fromBase) stays recoverable and never removes a v2 draft', async () => {
      jest.useFakeTimers();
      loads = [async () => canvasAt(3, text2('a'))];
      const v2 = { base: 1, text: text('older') };
      const before = { base: 3, text: text2('mine'), upgraded: true as const, from: text('older') };
      writeDraft(V3, before, local); writeDraft(DRAFT, v2, local);
      let view = await open();
      expect(view.getByRole('dialog')).toBeTruthy(); // still offered
      await click(view, 'Continue with my changes');
      await edit(text2('mine', 'b'));
      await tick(AUTOSAVE_MS);
      expect(saves).toMatchObject([{ expectedRevision: 3, document: text2('mine', 'b') }]);
      expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([v2, null]);
      view.unmount(); memory.clear();
      writeDraft(V3, before, local); writeDraft(DRAFT, v2, local);
      view = await open();
      await click(view, 'Discard');
      await act(async () => { fireEvent.click(view.getAllByText('Discard').at(-1)!); });
      expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([v2, null]);
      view.unmount(); memory.clear();
      writeDraft(V3, { ...before, text: text2('a') }, local); writeDraft(DRAFT, v2, local);
      view = await open();
      expect([readDraft(DRAFT, local), readDraft(V3, local)]).toEqual([v2, null]);
    });
  });
  it('W = 2: a v2 draft that cannot be upgraded (U5 ambiguous) is kept and reported, never offered or deleted', async () => {
    loads = [async () => canvasAt(3, text2('a'))];
    const kept = { base: 3, text: ambiguousText() };
    writeDraft(DRAFT, kept, local);
    const view = await open();
    expect(view.queryByRole('dialog')).toBeNull();
    expect(view.getByText(CANVAS_TEXT.draftKept)).toBeTruthy();
    expect(readDraft(DRAFT, local)).toEqual(kept);
  });
  it('W = 1 (rollback): format 1 is edited as before under v2; a v3 draft is kept and reported, never offered or deleted', async () => {
    jest.useFakeTimers();
    writeDraft(V3, { base: 7, text: text2('newer') }, local);
    const view = await open();
    expect(view.queryByRole('dialog')).toBeNull();
    expect(view.getByText(CANVAS_TEXT.draftKept)).toBeTruthy();
    await edit(text('a', 'b'));
    expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: text('a', 'b') });
    await tick(AUTOSAVE_MS);
    expect(saves).toMatchObject([{ expectedRevision: 3, document: text('a', 'b') }]);
    expect(readDraft(V3, local)).toEqual({ base: 7, text: text2('newer') });
  });
  it('read only (Viewer, MAINTENANCE R > W): no draft of either format is read, offered or removed', async () => {
    for (const [role, canvas] of [['VIEWER', canvasAt(3, text2('a'))], ['OWNER', canvasAt(3, text2('a'), 'MAINTENANCE')]] as const) {
      writeDraft(DRAFT, { base: 3, text: text('mine') }, local);
      writeDraft(V3, { base: 3, text: text2('mine') }, local);
      loads = [async () => canvas];
      const view = await open(role);
      expect(view.queryByRole('dialog')).toBeNull();
      expect(board(view).dataset.readonly).toBe('true');
      expect([readDraft(DRAFT, local), readDraft(V3, local)].every(Boolean)).toBe(true);
      view.unmount();
    }
  });
  it('a format-2 draft is isolated per user and project, and another account\'s v3 draft leaves this browser', async () => {
    const theirs = draftKey('user_b', PROJECT, 2), other = draftKey('user_a', '99999999-9999-4999-8999-999999999999', 2);
    for (const key of [theirs, other, V3]) localStorage.setItem(key, '{}');
    await open();
    expect([theirs, other, V3].map((key) => localStorage.getItem(key) !== null)).toEqual([false, true, true]);
    localStorage.clear();
  });
});

// V2.03D R3.11 (spec 03-r3-11-legacy-read-only.spec.md §5.3-§5.8, UI-24): the read-only legacy view on the V2 route.
describe('R3.11 read-only legacy view', () => {
  const V = (n: number, ...ids: string[]) => ({ ...meta(n, 'LEGACY_ARCHITECTURE'), snapshot: graph(...ids) });
  const seeded = () => {
    const keys = { [draftKey('user_a', PROJECT)]: '{"base":1,"text":"a"}', [draftKey('user_a', PROJECT, 2)]: '{"base":1,"text":"a3"}', [`${KEY}.memory`]: 'mem-a',
      [draftKey('user_b', PROJECT)]: '{"base":2,"text":"b"}', [`${canvasStoreKey('user_b', PROJECT)}.memory`]: 'mem-b', unrelated: 'x' };
    for (const [k, v] of Object.entries(keys)) memory.set(k, v);
    return JSON.stringify([...memory.entries()].sort());
  };
  async function openWith(enabled: boolean, extra: Record<string, unknown> = {}) {
    let view!: RenderResult;
    const start = document.createElement('div'); document.body.appendChild(start);
    await act(async () => { view = render(<CanvasWorkspace {...props('OWNER', enabled)} header={{ title: null, start, end: null }} {...extra} />); });
    return { view, start };
  }
  const notWritten = () => {
    expect(api.save).not.toHaveBeenCalled(); expect(boards.save).not.toHaveBeenCalled();
    expect(api.createVersion).not.toHaveBeenCalled(); expect(api.restore).not.toHaveBeenCalled();
  };

  it.each([true, false])('genuine legacy (canvas document %s): read only for the Owner, N1, no tutor, no write, every local key kept', async (enabled) => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 10, snapshot: graph('n1', 'n2', 'n3') };
    const before = seeded();
    mockTutor = undefined as unknown as MockTutor;
    const { view } = await openWith(enabled);
    expect(board(view).dataset.readonly).toBe('true');
    expect(board(view).dataset.ids).toBe(ids('n1', 'n2', 'n3'));
    expect(view.getAllByText(LEGACY_TEXT.legacy).length).toBeGreaterThan(0);
    expect(mockTutor).toBeUndefined(); // no useTutor, so no SessionStore, no chat sync, no prune
    expect(JSON.stringify([...memory.entries()].sort())).toBe(before);
    notWritten();
  });
  it('§5.1: authority is read before chat; a legacy open makes zero chat requests and opens with chat unavailable', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 10, snapshot: graph('n1') };
    boards.load.mockImplementation(async () => { throw new BoardApiError('UNAVAILABLE'); });
    const { view } = await openWith(true);
    expect(board(view).dataset.ids).toBe(ids('n1'));
    expect(boards.load).not.toHaveBeenCalled();
    expect((legacyApis.boards.load as jest.Mock).mock.calls.every(([, kind]) => kind !== 'chat')).toBe(true);
    boards.load.mockImplementation(async () => ({ revision: 0, document: null }));
  });

  it('§5.1: CANVAS still loads chat after the canvas, and a chat outage there is the load error with Retry', async () => {
    const order: string[] = [];
    api.load.mockImplementationOnce(async () => { order.push('canvas'); return canvasAt(3, text('a')); });
    boards.load.mockImplementationOnce(async () => { order.push('chat'); return { revision: 0, document: null }; });
    const view = await open();
    expect(order).toEqual(['canvas', 'chat']);
    expect(boards.load).toHaveBeenCalledWith(PROJECT, 'chat');
    expect(board(view).dataset.readonly).toBe('false');
    view.unmount();
    boards.load.mockImplementationOnce(async () => { throw new BoardApiError('UNAVAILABLE'); });
    const failed = await open();
    expect(failed.getByText('Retry load')).toBeTruthy();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('EP-3: a CANVAS project without legacy rows (C2a) and a migrated one with retained rows (C2b) are unavailable, never N2 or old content', async () => {
    for (const diagram of [{ revision: 0, snapshot: { nodes: [], edges: [] } }, { revision: 7, snapshot: graph('old') }]) {
      loads = [async () => canvasAt(3, text('a'), 'CANVAS')];
      legacyRows.diagram = diagram;
      const { view } = await openWith(false);
      expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.loadError);
      expect(view.queryByLabelText('Whiteboard')).toBeNull();
      expect(view.queryByText(LEGACY_TEXT.empty)).toBeNull();
      view.unmount();
    }
    loads = [async () => { throw new BoardApiError('UNAVAILABLE'); }]; // /canvas not mounted
    legacyRows.diagram = { revision: 7, snapshot: graph('old') };
    const { view } = await openWith(false);
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.loadError);
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    notWritten();
  });
  it('empty LEGACY pin: N2; FROZEN without a document: N3; both read only', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    let { view } = await openWith(true);
    expect(view.getAllByText(LEGACY_TEXT.empty).length).toBeGreaterThan(0);
    expect(board(view).dataset.readonly).toBe('true');
    view.unmount();
    // History: zero versions is "No saved versions"; a failed list is the History error, never zero
    let opened = await openWith(true);
    await act(async () => { fireEvent.click(opened.start.querySelector('button')!); });
    expect(opened.view.getByText('No saved versions')).toBeTruthy();
    opened.view.unmount();
    const list = legacyApis.legacy.versions as jest.Mock, listed = list.getMockImplementation();
    list.mockImplementation(async () => { throw new BoardApiError('UNAVAILABLE'); }); // the list stays down, also for the History-open recheck
    opened = await openWith(true);
    await act(async () => { fireEvent.click(opened.start.querySelector('button')!); });
    expect(opened.view.queryByText('No saved versions')).toBeNull();
    expect(opened.view.getByLabelText('Version history').textContent).toMatch(/try again|Retry/i);
    opened.view.unmount();
    list.mockImplementation(listed);
    loads = [async () => canvasAt(0, text(), 'FROZEN')];
    ({ view } = await openWith(true));
    expect(view.getAllByText(CANVAS_TEXT.frozen).length).toBeGreaterThan(0);
  });
  it('History: legacy versions with Preview, V1 then V2 then current; no Create or Restore', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 3, snapshot: graph('n1', 'n2', 'n3') };
    legacyRows.versions = [V(1, 'n1'), V(2, 'n1', 'n2')];
    const { view, start } = await openWith(true);
    await act(async () => { fireEvent.click(start.querySelector('button')!); });
    const panel = view.getByLabelText('Version history');
    expect(panel.textContent).toContain(HISTORY_TEXT.legacyLabel);
    expect(panel.textContent).toContain(LEGACY_TEXT.historyFooter);
    expect(view.queryByText('Restore')).toBeNull(); expect(view.queryByText('Create version')).toBeNull();
    const previews = () => view.getAllByText(/^(Preview|Close preview)$/);
    await act(async () => { fireEvent.click(previews()[1]); }); // newest first: V1 is the second row
    expect(board(view).dataset.ids).toBe(ids('n1'));
    await act(async () => { fireEvent.click(previews()[0]); });
    expect(board(view).dataset.ids).toBe(ids('n1', 'n2'));
    await act(async () => { fireEvent.click(view.getByText('Close preview')); });
    expect(board(view).dataset.ids).toBe(ids('n1', 'n2', 'n3'));
    notWritten();
  });
  it('phone web: Preview collapses History; Back to current returns', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    try {
      loads = [async () => canvasAt(0, text(), 'LEGACY')];
      legacyRows.diagram = { revision: 3, snapshot: graph('n1', 'n2') };
      legacyRows.versions = [V(1, 'n1')];
      const { view, start } = await openWith(true);
      await act(async () => { fireEvent.click(start.querySelector('button')!); });
      await act(async () => { fireEvent.click(view.getByText('Preview')); });
      expect(view.getByText(LEGACY_TEXT.preview)).toBeTruthy();
      expect(view.getByLabelText('Version history').closest('[hidden]')).not.toBeNull();
      expect(board(view).dataset.ids).toBe(ids('n1'));
      await act(async () => { fireEvent.click(view.getByText('Back to current')); });
      expect(board(view).dataset.ids).toBe(ids('n1', 'n2'));
      // the drawer would cover the board again on a phone, with its row still reading Close preview
      expect(view.queryByLabelText('Version history')).toBeNull();
      expect(view.queryByText(LEGACY_TEXT.preview)).toBeNull();
    } finally { window.matchMedia = real; }
  });
  it('a version failure degrades only History; access UNAVAILABLE or lost shows nothing', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 3, snapshot: graph('n1') };
    legacyRows.versions = [V(1, 'n1')];
    (legacyApis.legacy.version as jest.Mock).mockRejectedValueOnce(new BoardApiError('VERSION_NOT_FOUND'));
    const first = await openWith(true);
    let view = first.view;
    const start = first.start;
    expect(board(view).dataset.ids).toBe(ids('n1'));
    await act(async () => { fireEvent.click(start.querySelector('button')!); });
    expect(view.getByLabelText('Version history').textContent).toContain(LEGACY_TEXT.versionsError);
    view.unmount();
    legacyRows.access = { ok: false, error: 'UNAVAILABLE' };
    ({ view } = await openWith(true));
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.loadError);
    view.unmount();
    legacyRows.access = { ok: false, error: 'FORBIDDEN' };
    ({ view } = await openWith(true));
    expect(signals.accessLost).toHaveBeenCalled();
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
  });
  // E9 (pass 3): out-of-order rechecks and project switches on the legacy view itself, not the regular canvas loader
  const later = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };
  const focus = () => act(async () => { window.dispatchEvent(new Event('focus')); });
  it('E9: two overlapping focus rechecks, the older answering last: its stale access loss is dropped, only the newest applies', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 3, snapshot: graph('n1') };
    const { view } = await openWith(true);
    expect(board(view).dataset.ids).toBe(ids('n1'));
    const older = later<AccessResult>();
    (legacyApis.access as jest.Mock).mockImplementationOnce(() => older.promise);
    await focus(); // recheck 1 waits on its access check
    await focus(); // recheck 2 answers at once: same
    await act(async () => { older.resolve({ ok: false, error: 'FORBIDDEN' }); });
    expect(signals.accessLost).not.toHaveBeenCalled();
    expect(board(view).dataset.ids).toBe(ids('n1'));
    expect(view.queryByRole('alert')).toBeNull();
  });
  it('E9: an older recheck that saw a change does not reload once a newer recheck answered same', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 3, snapshot: graph('n1') };
    const { view } = await openWith(true);
    const older = later<AccessResult>();
    (legacyApis.access as jest.Mock).mockImplementationOnce(() => older.promise);
    legacyRows.diagram = { revision: 4, snapshot: graph('n1', 'n2') }; // recheck 1 reads the moved rows
    await focus();
    legacyRows.diagram = { revision: 3, snapshot: graph('n1') }; // recheck 2 reads them back where the view is
    await focus();
    const reads = (legacyApis.legacy.diagram as jest.Mock).mock.calls.length;
    await act(async () => { older.resolve({ ok: true, role: 'OWNER' }); });
    expect((legacyApis.legacy.diagram as jest.Mock).mock.calls.length).toBe(reads); // no reload from the stale answer
    expect(board(view).dataset.ids).toBe(ids('n1'));
  });
  it.each([true, false])('E9: a project switched during the legacy load never shows the earlier project (canvas document %s)', async (enabled) => {
    const OTHER = '22222222-2222-4222-8222-222222222222';
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    const first = later<{ revision: number; snapshot: Record<string, unknown> }>();
    (legacyApis.legacy.diagram as jest.Mock).mockImplementation(async (p: string) => (p === PROJECT ? first.promise : { revision: 2, snapshot: graph('m2') }));
    const { view, start } = await openWith(enabled);
    expect(view.queryByLabelText('Whiteboard')).toBeNull(); // the first project is still loading
    const next = { ...props('OWNER', enabled), projectId: OTHER, header: { title: null, start, end: null } };
    // the app remounts per project (editor key); EP-3 also gets a same-instance projectId change
    await act(async () => { view.rerender(enabled ? <CanvasWorkspace key={OTHER} {...next} /> : <CanvasWorkspace {...next} />); });
    expect(board(view).dataset.ids).toBe(ids('m2'));
    await act(async () => { first.resolve({ revision: 9, snapshot: graph('n1') }); });
    expect(board(view).dataset.ids).toBe(ids('m2'));
    expect(view.getAllByLabelText('Whiteboard')).toHaveLength(1);
    (legacyApis.legacy.diagram as jest.Mock).mockImplementation(async () => legacyRows.diagram);
  });
  it('a converter refusal is the cannot-be-shown card, never an empty board', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    legacyRows.diagram = { revision: 1, snapshot: { nodes: [{ id: uid('x9'), componentId: 'mainframe', position: { x: 0, y: 0 } }], edges: [] } };
    const { view } = await openWith(true);
    expect(view.getByRole('alert').textContent).toContain("can't be shown");
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
  });
});
