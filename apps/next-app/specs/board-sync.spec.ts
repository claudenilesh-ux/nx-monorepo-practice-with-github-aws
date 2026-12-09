import { Session } from '@nx-learning/canvas-core';
import { BoardApi, BoardApiError, type BoardDoc, type DocumentSave } from '../src/app/ui-v2/board-api';
import { AUTOSAVE_MS, BACKOFF_MS, SessionStore, canonical, splitSession, type BoardState } from '../src/app/ui-v2/board-sync';

// V2.03 unit 05 (A1.4-A1.7): U05-D7 autosave, D8 conflict, D9 save failures, D11 personal content, the client half of D2.
type Call = { doc: BoardDoc; projectId: string } & DocumentSave;
const KEY = 'archloom.v2.board:user_a:p1';
let calls: Call[];
let answer: (call: Call) => Promise<{ revision: number }>;
let busy: boolean;
let states: BoardState[];
const signals = { unauthorized: 0, accessLost: 0, uploaded: 0 };
const memory = new Map<string, string>();
const local = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };
const api = { save: (projectId: string, doc: BoardDoc, request: DocumentSave) => { const call = { doc, projectId, ...request }; calls.push(call); return answer(call); } };
const ok = async (call: Call) => ({ revision: call.expectedRevision + 1 });

function make(options: Partial<ConstructorParameters<typeof SessionStore>[0]> = {}) {
  return new SessionStore({
    api, projectId: 'p1', storeKey: KEY, board: { revision: 0, document: null }, chat: { revision: 0, document: null }, writer: true,
    busy: () => busy, onChange: (s) => states.push(s), local,
    onUnauthorized: () => signals.unauthorized++, onAccessLost: () => signals.accessLost++, onUploaded: () => signals.uploaded++,
    ...options,
  });
}
const saved = (text: string, extra: object = {}) => JSON.stringify({ messages: [{ role: 'user', text }], diagrams: [{ key: 'k', row: 0, header: {}, steps: [], previous: [] }], edits: { over: {}, added: [], removed: [], order: [] }, ...extra });
const tick = async (ms: number) => { await jest.advanceTimersByTimeAsync(ms); };
const docs = (doc: BoardDoc) => calls.filter((c) => c.doc === doc);

beforeEach(() => {
  jest.useFakeTimers();
  calls = []; answer = ok; busy = false; states = []; memory.clear();
  Object.assign(signals, { unauthorized: 0, accessLost: 0, uploaded: 0 });
});
afterEach(() => jest.useRealTimers());

describe('A1.4: two documents, memory stays here', () => {
  it('sends lessons and edits to the shared board, the chat to the member\'s own document, memory to this browser only', async () => {
    const store = make();
    store.setItem(KEY, saved('private question'));
    store.setItem(`${KEY}.memory`, '{"prefs":["short"]}');
    await tick(AUTOSAVE_MS);
    const board = JSON.parse(docs('board')[0].document), chat = JSON.parse(docs('chat')[0].document);
    expect(Object.keys(board).sort()).toEqual(['diagrams', 'edits', 'format']);
    expect(Object.keys(chat).sort()).toEqual(['format', 'messages']);
    expect(docs('board')[0].document).not.toContain('private question');
    expect(calls.map((c) => c.document).join()).not.toContain('short');
    expect(memory.get(`${KEY}.memory`)).toBe('{"prefs":["short"]}');
  });
  it('a Viewer never saves the board but keeps their own chat', async () => {
    const store = make({ writer: false });
    store.setItem(KEY, saved('hi'));
    await tick(AUTOSAVE_MS);
    expect(calls.map((c) => c.doc)).toEqual(['chat']);
  });
});

describe('U05-D7 autosave', () => {
  it('1,500 ms trailing, never while the tutor draws, nothing when back to the saved state', async () => {
    const store = make({ board: { revision: 2, document: { format: 1, diagrams: [], edits: { over: {}, added: [], removed: [], order: [] } } } });
    store.setItem(KEY, saved('a'));
    await tick(AUTOSAVE_MS - 1);
    store.setItem(KEY, saved('b')); // only the chat changed: the board keeps its own 1,500 ms from 'a'
    await tick(AUTOSAVE_MS - 1);
    expect(docs('chat')).toEqual([]);
    expect(docs('board').map((c) => c.expectedRevision)).toEqual([2]);
    store.setItem(KEY, saved('c', { edits: { over: {}, added: [], removed: ['x'], order: [] } }));
    busy = true;
    await tick(10 * AUTOSAVE_MS);
    expect(calls.length).toBe(1);
    busy = false;
    await tick(AUTOSAVE_MS);
    expect(docs('board').map((c) => c.expectedRevision)).toEqual([2, 3]);
    expect(docs('chat').map((c) => JSON.parse(c.document).messages[0].text)).toEqual(['c']);
    expect(store.state).toEqual({ status: 'saved', unsafe: false });
    // the same content again: nothing to send
    store.setItem(KEY, saved('c', { edits: { over: {}, added: [], removed: ['x'], order: [] } }));
    await tick(10 * AUTOSAVE_MS);
    expect(calls.length).toBe(3);
  });

  it('one save in flight, the newest queued and sent after it, in order', async () => {
    let release!: () => void;
    answer = (call) => call.doc === 'chat' && call.expectedRevision === 0 ? new Promise((done) => { release = () => done({ revision: 1 }); }) : ok(call);
    const store = make();
    store.setItem(KEY, saved('one'));
    await tick(AUTOSAVE_MS);
    store.setItem(KEY, saved('two'));
    store.setItem(KEY, saved('three'));
    await tick(10 * AUTOSAVE_MS);
    expect(docs('chat').length).toBe(1);
    release();
    await tick(AUTOSAVE_MS);
    expect(docs('chat').map((c) => [c.expectedRevision, JSON.parse(c.document).messages[0].text])).toEqual([[0, 'one'], [1, 'three']]);
    expect(store.state.unsafe).toBe(false);
  });

  it('A1.5/A1.7: an unknown outcome is resent unchanged (same operation) with backoff 10 s, 30 s, 60 s, then the newest', async () => {
    answer = async () => { throw new BoardApiError('UNAVAILABLE'); };
    const store = make({ writer: false });
    store.setItem(KEY, saved('one'));
    await tick(AUTOSAVE_MS);
    expect(store.state).toEqual({ status: 'error', unsafe: true });
    store.setItem(KEY, saved('two'));
    for (const wait of BACKOFF_MS) { await tick(wait - 1); const before = calls.length; await tick(1); expect(calls.length).toBe(before + 1); }
    await tick(BACKOFF_MS.at(-1) as number);
    expect(new Set(calls.map((c) => c.operationId)).size).toBe(1);
    expect(calls.every((c) => JSON.parse(c.document).messages[0].text === 'one')).toBe(true);
    answer = ok;
    await tick(BACKOFF_MS.at(-1) as number);
    await tick(AUTOSAVE_MS);
    expect(calls.slice(-2).map((c) => [c.expectedRevision, JSON.parse(c.document).messages[0].text])).toEqual([[0, 'one'], [1, 'two']]);
    expect(store.state).toEqual({ status: 'saved', unsafe: false });
  });

  it('sends nothing after dispose (project switch or sign-out), not even a queued retry', async () => {
    answer = async () => { throw new BoardApiError('UNAVAILABLE'); };
    const store = make();
    store.setItem(KEY, saved('one'));
    await tick(AUTOSAVE_MS);
    const sent = calls.length;
    store.dispose();
    store.setItem(KEY, saved('two'));
    await tick(10 * BACKOFF_MS.at(-1)!);
    expect(calls.length).toBe(sent);
  });
});

describe('V2.03C-U5 F10: a project already on the canvas, opened with the flag off', () => {
  it('the legacy board API reads 409 LEGACY_READ_ONLY as a definitive READ_ONLY, not an unknown outcome', async () => {
    const normal = global.fetch;
    global.fetch = jest.fn(async () => ({ status: 409, json: async () => ({ error: { code: 'LEGACY_READ_ONLY', message: 'This project is edited on the canvas now' } }) })) as unknown as typeof fetch;
    try {
      const error = await new BoardApi('http://127.0.0.1:1', async () => 'token').save('p1', 'board', { operationId: 'o', expectedRevision: 0, document: '{}' }).catch((e) => e);
      expect(error).toBeInstanceOf(BoardApiError);
      expect([error.code, error.reason]).toEqual(['READ_ONLY', 'LEGACY']);
    } finally { global.fetch = normal; }
  });

  it('stops saving and reports read only once; never retries the refused board', async () => {
    const readOnly: (string | undefined)[] = [];
    answer = async (call) => { if (call.doc === 'board') throw new BoardApiError('READ_ONLY', undefined, 'LEGACY'); return ok(call); };
    const store = make({ onReadOnly: (state) => readOnly.push(state) });
    store.setItem(KEY, saved('one'));
    await tick(AUTOSAVE_MS);
    const sent = docs('board').length;
    await tick(10 * (BACKOFF_MS.at(-1) as number));
    expect(docs('board').length).toBe(sent);
    expect(readOnly).toEqual(['LEGACY']);
    expect(signals.accessLost).toBe(0);
  });
});

describe('U05-D8 conflict', () => {
  it('stops autosave; Keep mine saves against the reported revision and conflicts again if it moved on', async () => {
    let current = 4;
    answer = async (call) => { if (call.doc === 'board' && call.expectedRevision !== current) throw new BoardApiError('REVISION_CONFLICT', current); return { revision: call.expectedRevision + 1 }; };
    const store = make({ board: { revision: 2, document: { format: 1, diagrams: [], edits: {} } } });
    store.setItem(KEY, saved('mine'));
    await tick(AUTOSAVE_MS);
    expect(store.state.status).toBe('conflict');
    store.setItem(KEY, saved('more'));
    await tick(10 * AUTOSAVE_MS);
    expect(docs('board').length).toBe(1);
    current = 5; // someone saved again meanwhile
    store.keepMine();
    await tick(0);
    expect(docs('board').map((c) => c.expectedRevision)).toEqual([2, 4]);
    expect(store.state.status).toBe('conflict');
    store.keepMine();
    await tick(0);
    expect(docs('board').map((c) => c.expectedRevision)).toEqual([2, 4, 5]);
    expect(store.state).toEqual({ status: 'saved', unsafe: false });
  });
});

describe('U05-D9 save failures', () => {
  it.each([['FORBIDDEN', 'accessLost'], ['PROJECT_NOT_FOUND', 'accessLost'], ['UNAUTHORIZED', 'unauthorized']] as const)('%s stops saving and is never retried', async (code, signal) => {
    answer = async () => { throw new BoardApiError(code); };
    const store = make({ writer: false });
    store.setItem(KEY, saved('one'));
    await tick(AUTOSAVE_MS);
    store.setItem(KEY, saved('two'));
    await tick(10 * BACKOFF_MS.at(-1)!);
    expect(calls.length).toBe(1);
    expect(signals[signal]).toBe(1);
    expect(store.state).toEqual({ status: 'error', unsafe: true });
  });
  it.each([['PAYLOAD_TOO_LARGE', 'TOO_LARGE'], ['VALIDATION_ERROR', 'TOO_MANY_STEPS']] as const)('%s stops for that content only', async (code, reason) => {
    answer = async (call) => { if (JSON.parse(call.document).messages[0].text === 'big') throw new BoardApiError(code, undefined, reason); return ok(call); };
    const store = make({ writer: false });
    store.setItem(KEY, saved('big'));
    await tick(AUTOSAVE_MS);
    expect(store.state).toEqual({ status: 'rejected', unsafe: true, reason });
    store.setItem(KEY, saved('big'));
    await tick(10 * AUTOSAVE_MS);
    expect(calls.length).toBe(1);
    store.setItem(KEY, saved('smaller'));
    await tick(AUTOSAVE_MS);
    expect(calls.length).toBe(2);
    expect(store.state).toEqual({ status: 'saved', unsafe: false });
  });
});

describe('A1.6 upload of a unit 04 browser board', () => {
  it('saves both documents and reports the upload only after the server confirmed both', async () => {
    let fail = true;
    answer = async (call) => { if (call.doc === 'board' && fail) throw new BoardApiError('UNAVAILABLE'); return ok(call); };
    make({ upload: saved('old') });
    await tick(AUTOSAVE_MS);
    expect(docs('chat').length).toBe(1);
    expect(signals.uploaded).toBe(0);
    fail = false;
    await tick(BACKOFF_MS[0]);
    expect(signals.uploaded).toBe(1);
  });
  it('a refused upload is never reported', async () => {
    answer = async (call) => { if (call.doc === 'board') throw new BoardApiError('VALIDATION_ERROR', undefined, 'TOO_MANY_LESSONS'); return ok(call); };
    make({ upload: saved('old') });
    await tick(10 * AUTOSAVE_MS);
    expect(signals.uploaded).toBe(0);
  });
});

describe('U05-D2 client round trip with the real engine', () => {
  it('server documents load into the session unchanged, and an unchanged session sends nothing', async () => {
    jest.useRealTimers();
    const board = { format: 1, diagrams: [{ key: 'k1', row: 0, header: { board: { style: 'whiteboard', title: 'Kafka' } }, steps: [{ say: 'The producer writes.', add: [{ id: 'producer', type: 'box', at: 0, title: 'Producer' }] }], previous: [] }], edits: { over: {}, added: [], removed: [], order: [] } };
    const chat = { format: 1, messages: [{ role: 'user', text: 'What is Kafka?' }, { role: 'tutor', text: 'Here it is.', lesson: 'k1' }] };
    const store = make({ board: { revision: 3, document: JSON.parse(canonical(board)) }, chat: { revision: 1, document: JSON.parse(canonical(chat)) } });
    const session = new Session({ endpoint: '/api/lesson', store, storeKey: KEY });
    await session.load();
    expect(session.messages).toEqual(chat.messages);
    expect(session.scene().pages.map((p) => p.title)).toEqual(['Kafka']);
    session.forget(); // saves board and chat exactly as loaded (memory changes only)
    expect(splitSession(JSON.stringify({ messages: session.messages, diagrams: board.diagrams, edits: board.edits }))).toEqual({ board: canonical(board), chat: canonical(chat) });
    await new Promise((done) => setTimeout(done, AUTOSAVE_MS + 50));
    expect(calls).toEqual([]);
    expect(store.state.unsafe).toBe(false);
  });
});
