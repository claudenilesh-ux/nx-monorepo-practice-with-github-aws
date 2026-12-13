import { act, fireEvent, render, type RenderResult } from '@testing-library/react';
import { StrictMode } from 'react';
import { runInThisContext } from 'node:vm';
import { DEFAULT, EMPTY_DOCUMENT, serializeCanvasDocument, type CanvasDocument } from '@nx-learning/canvas-core';
import { BoardApiError, type DocumentSave } from '../src/app/ui-v2/board-api';
import { AUTOSAVE_MS } from '../src/app/ui-v2/board-sync';
import type { LoadedCanvas, VersionMeta } from '../src/app/ui-v2/canvas-api';
import { HISTORY_TEXT } from '../src/app/ui-v2/canvas-history';
import { draftKey, readDraft, writeDraft, type Role } from '../src/app/ui-v2/canvas-sync';
import CanvasWorkspace, { CANVAS_TEXT, canvasStoreKey } from '../src/app/ui-v2/canvas-workspace';
import { pruneBoards } from '../src/app/ui-v2/tutor-workspace';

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
const mockRehearse = jest.fn();
jest.mock('@nx-learning/canvas-web', () => {
  const session = { doc: { format: 1, elements: [], frames: [], lessons: [] }, stop: () => mockStop(), rehearse: false, setRehearse: (on: boolean) => mockRehearse(on), busy: false, subscribe: () => () => undefined, getVersion: () => 0, scene: () => ({ els: [] }) };
  return {
    useTutor: (options: MockTutor) => { mockTutor = options; return { session, fonts: {} }; },
    TutorStyles: () => null,
    TutorFrame: ({ className, children }: { className: string; children: React.ReactNode }) => <div className={className}>{children}</div>,
    Whiteboard: (props: { readOnly: boolean }) => { mockBoards.push(props); return <div aria-label="Whiteboard" data-readonly={String(props.readOnly)} />; },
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
  ({ revision, text: t, document: JSON.parse(t), authority: { state, writable: state === 'CANVAS' || state === 'NEW' } });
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
const legacy = jest.fn((readOnly: boolean) => <div aria-label="Legacy workspace" data-readonly={String(readOnly)} />);

function props(role: Role = 'OWNER', enabled = true) {
  return { enabled, userId: 'user_a', projectId: PROJECT, role, getToken: async () => 'token', panel: document.body, canvasApi: api, boards,
    onUnauthorized: signals.unauthorized, onAccessLost: signals.accessLost, legacy, local };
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
});
afterEach(() => jest.useRealTimers());

describe('G2 routing and load failures', () => {
  it('flag off: today\'s workspace, unchanged; the canvas API is never called', async () => {
    const view = await open('OWNER', false);
    expect(view.getByLabelText('Legacy workspace').dataset.readonly).toBe('false');
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    expect(api.load).not.toHaveBeenCalled();
  });
  it('a failed load is an error with Retry: never an empty writable canvas, never the legacy writer', async () => {
    loads = [async () => { throw new BoardApiError('UNAVAILABLE'); }, async () => canvasAt(3, text('a'))];
    const view = await open();
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.loadError);
    expect(view.queryByLabelText('Whiteboard')).toBeNull();
    expect(legacy).not.toHaveBeenCalled();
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
    expect(legacy).not.toHaveBeenCalled();
  });
  it('a document from a newer schema asks for an update, not an empty canvas', async () => {
    loads = [async () => { throw new BoardApiError('UNSUPPORTED_FORMAT'); }];
    const view = await open();
    expect(view.getByRole('alert').textContent).toContain(CANVAS_TEXT.unsupported);
  });
  it('LEGACY opens today\'s workspace writable; FROZEN without a document opens it read only', async () => {
    loads = [async () => canvasAt(0, text(), 'LEGACY')];
    let view = await open();
    expect(view.getByLabelText('Legacy workspace').dataset.readonly).toBe('false');
    view.unmount();
    loads = [async () => canvasAt(0, text(), 'FROZEN')];
    view = await open();
    expect(view.getByLabelText('Legacy workspace').dataset.readonly).toBe('true');
    expect(view.getByText(CANVAS_TEXT.frozen)).toBeTruthy();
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
