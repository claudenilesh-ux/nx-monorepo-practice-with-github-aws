import { DEFAULT, EMPTY_DOCUMENT, serializeCanvasDocument, type CanvasDocument } from '@nx-learning/canvas-core';
import { BoardApiError, type BoardDoc, type DocumentSave } from '../src/app/ui-v2/board-api';
import { AUTOSAVE_MS, BACKOFF_MS, DocumentSync, type BoardState } from '../src/app/ui-v2/board-sync';
import type { LoadedCanvas } from '../src/app/ui-v2/canvas-api';
import { CanvasStore, draftKey, dropLegacy, readDraft, route, writeDraft } from '../src/app/ui-v2/canvas-sync';

// V2.03C-U5: U5.2 routing, U5.3/U5.8 one canvas document and private chat, G1 autosave, G3 restore coordination, G5.
const KEY = 'archloom.v2.canvas:user_a:p1';
const DRAFT = draftKey('user_a', 'p1');
const rect = (id: string, x = 0) => ({ ...DEFAULT, id, type: 'rect', seed: 1, x, y: 40, w: 80, h: 60 });
const doc = (...ids: string[]): CanvasDocument => ({ ...EMPTY_DOCUMENT, elements: ids.map((id, i) => rect(id, i * 100)) } as CanvasDocument);
const text = (...ids: string[]) => serializeCanvasDocument(doc(...ids));
const EMPTY_TEXT = serializeCanvasDocument(EMPTY_DOCUMENT);
const loaded = (revision: number, t: string, state: LoadedCanvas['authority']['state'] = 'CANVAS'): LoadedCanvas =>
  ({ revision, text: t, document: JSON.parse(t), authority: { state, writable: state === 'CANVAS' || state === 'NEW' } });

type Call = { doc: 'canvas' | BoardDoc } & DocumentSave;
let calls: Call[];
let answer: (call: Call) => Promise<{ revision: number }>;
let states: BoardState[];
const signals = { unauthorized: 0, accessLost: 0, readOnly: [] as (string | undefined)[] };
const memory = new Map<string, string>();
const local = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };
const ok = async (call: Call) => ({ revision: call.expectedRevision + 1 });
const tick = async (ms: number) => { await jest.advanceTimersByTimeAsync(ms); };
const deferred = () => { let resolve!: (v: { revision: number }) => void, reject!: (e: unknown) => void; const promise = new Promise<{ revision: number }>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function store(options: Partial<ConstructorParameters<typeof CanvasStore>[0]> = {}) {
  return new CanvasStore({
    canvasApi: { save: (_p, request) => { const call = { doc: 'canvas' as const, ...request }; calls.push(call); return answer(call); } },
    boards: { save: (_p, d, request) => { const call = { doc: d, ...request }; calls.push(call); return answer(call); } },
    projectId: 'p1', storeKey: KEY, draft: DRAFT, canvas: loaded(3, text('a')), chat: { revision: 0, document: null }, writable: true,
    busy: () => false, onChange: (s) => states.push(s), local,
    onUnauthorized: () => signals.unauthorized++, onAccessLost: () => signals.accessLost++, onReadOnly: (s) => signals.readOnly.push(s),
    ...options,
  });
}
const canvasCalls = () => calls.filter((c) => c.doc === 'canvas');

beforeEach(() => {
  jest.useFakeTimers();
  calls = []; answer = ok; states = []; memory.clear();
  Object.assign(signals, { unauthorized: 0, accessLost: 0, readOnly: [] });
});
afterEach(() => jest.useRealTimers());

describe('U5.2 authority routing (G2)', () => {
  const at = (state: LoadedCanvas['authority']['state'], revision = 1) => ({ revision, authority: { state, writable: state === 'NEW' || state === 'CANVAS' } });
  it.each([
    ['flag off', false, at('CANVAS'), 'OWNER', { kind: 'legacy', readOnly: false }],
    ['LEGACY keeps today\'s workspace', true, at('LEGACY', 0), 'EDITOR', { kind: 'legacy', readOnly: false }],
    ['NEW, writer', true, at('NEW', 0), 'EDITOR', { kind: 'canvas', writable: true, state: 'NEW' }],
    ['CANVAS, writer', true, at('CANVAS'), 'OWNER', { kind: 'canvas', writable: true, state: 'CANVAS' }],
    ['CANVAS, Viewer', true, at('CANVAS'), 'VIEWER', { kind: 'canvas', writable: false, state: 'CANVAS' }],
    ['FROZEN with a document: read only', true, at('FROZEN'), 'OWNER', { kind: 'canvas', writable: false, state: 'FROZEN' }],
    ['MAINTENANCE with a document: read only', true, at('MAINTENANCE'), 'OWNER', { kind: 'canvas', writable: false, state: 'MAINTENANCE' }],
    ['FROZEN, no document: legacy, read only', true, at('FROZEN', 0), 'OWNER', { kind: 'legacy', readOnly: true }],
    ['MAINTENANCE, no document: legacy, read only', true, at('MAINTENANCE', 0), 'EDITOR', { kind: 'legacy', readOnly: true }],
  ] as const)('%s', (_name, enabled, load, role, expected) => {
    expect(route(enabled, load, role)).toEqual(expected);
  });
  it('a server that claims FROZEN is writable is still read only', () => {
    expect(route(true, { revision: 1, authority: { state: 'FROZEN', writable: true } }, 'OWNER')).toMatchObject({ writable: false });
  });
});

describe('U5.3/U5.8 one canvas document; chat and memory stay apart', () => {
  it('reads the loaded document, the member\'s chat and local memory under the session keys', () => {
    memory.set(`${KEY}.memory`, '{"prefs":[]}');
    const s = store({ chat: { revision: 2, document: { format: 1, messages: [{ role: 'user', text: 'mine' }] } } });
    expect(s.getItem(`${KEY}.canvas`)).toBe(text('a'));
    expect(JSON.parse(s.getItem(`${KEY}.chat`) ?? '')).toEqual({ messages: [{ role: 'user', text: 'mine' }] });
    expect(s.getItem(`${KEY}.memory`)).toBe('{"prefs":[]}');
  });
  it('opening a NEW project sends nothing; the first edit is one PUT /canvas against revision 0', async () => {
    const s = store({ canvas: loaded(0, EMPTY_TEXT, 'NEW') });
    s.setItem(`${KEY}.canvas`, EMPTY_TEXT);
    await tick(10 * AUTOSAVE_MS);
    expect(calls).toEqual([]);
    s.setItem(`${KEY}.canvas`, text('x'));
    await tick(AUTOSAVE_MS);
    expect(canvasCalls().map((c) => [c.expectedRevision, c.document])).toEqual([[0, text('x')]]);
  });
  it('the canvas save carries no chat text; chat goes to /board/chat; memory never leaves the browser', async () => {
    const s = store();
    s.setItem(`${KEY}.chat`, JSON.stringify({ messages: [{ role: 'user', text: 'private question' }] }));
    s.setItem(`${KEY}.memory`, '{"prefs":["short"]}');
    s.setItem(`${KEY}.canvas`, text('a', 'b'));
    await tick(AUTOSAVE_MS);
    expect(calls.map((c) => c.doc).sort()).toEqual(['canvas', 'chat']);
    expect(canvasCalls()[0].document).not.toContain('private question');
    expect(JSON.parse(calls.find((c) => c.doc === 'chat')!.document)).toEqual({ format: 1, messages: [{ role: 'user', text: 'private question' }] });
    expect(calls.map((c) => c.document).join()).not.toContain('short');
  });
  it('a read-only canvas (Viewer or closed authority) never saves the canvas, but the member keeps their chat', async () => {
    const s = store({ writable: false });
    s.setItem(`${KEY}.canvas`, text('a', 'b'));
    s.setItem(`${KEY}.chat`, JSON.stringify({ messages: [] }));
    await tick(AUTOSAVE_MS);
    expect(calls.map((c) => c.doc)).toEqual(['chat']);
    expect(memory.has(DRAFT)).toBe(false);
  });
});

describe('G1 autosave', () => {
  it('trailing debounce, one save in flight, an older acknowledgment never marks newer edits saved', async () => {
    const first = deferred();
    answer = (call) => (canvasCalls().length === 1 ? first.promise : ok(call));
    const s = store();
    s.setItem(`${KEY}.canvas`, text('a', 'b'));
    await tick(AUTOSAVE_MS - 1);
    expect(canvasCalls()).toEqual([]);
    await tick(1);
    s.setItem(`${KEY}.canvas`, text('a', 'b', 'c')); // edited while the first save is in flight
    await tick(10 * AUTOSAVE_MS);
    expect(canvasCalls().length).toBe(1);
    first.resolve({ revision: 4 });
    await tick(0);
    expect(s.canvas.state).toEqual({ status: 'saving', unsafe: true });
    await tick(AUTOSAVE_MS);
    expect(canvasCalls().map((c) => [c.expectedRevision, c.document])).toEqual([[3, text('a', 'b')], [4, text('a', 'b', 'c')]]);
    expect(s.canvas.state).toEqual({ status: 'saved', unsafe: false });
  });
  it('an unknown outcome is resent unchanged (same operation ID) before anything newer, with backoff', async () => {
    let n = 0;
    answer = async (call) => { if (++n === 1) throw new Error('network'); return ok(call); };
    const s = store();
    s.setItem(`${KEY}.canvas`, text('b'));
    await tick(AUTOSAVE_MS);
    expect(s.canvas.state.status).toBe('error');
    s.setItem(`${KEY}.canvas`, text('c'));
    await tick(BACKOFF_MS[0]);
    const [a, b] = canvasCalls();
    expect([b.operationId, b.document, b.expectedRevision]).toEqual([a.operationId, text('b'), 3]);
    await tick(AUTOSAVE_MS);
    expect(canvasCalls()[2]).toMatchObject({ expectedRevision: 4, document: text('c') });
  });
  it('a conflict keeps the draft, sends nothing more on its own, and Keep mine saves against the current revision', async () => {
    answer = async (call) => { if (canvasCalls().length === 1) throw new BoardApiError('REVISION_CONFLICT', 9); return ok(call); };
    const s = store();
    s.setItem(`${KEY}.canvas`, text('mine'));
    await tick(AUTOSAVE_MS);
    expect(s.canvas.state.status).toBe('conflict');
    s.setItem(`${KEY}.canvas`, text('mine', 'more'));
    await tick(20 * AUTOSAVE_MS);
    expect(canvasCalls().length).toBe(1); // never overwrites the newer server revision by itself
    expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: text('mine', 'more') });
    s.canvas.keepMine();
    await tick(0);
    expect(canvasCalls()[1]).toMatchObject({ expectedRevision: 9, document: text('mine', 'more') });
    expect(readDraft(DRAFT, local)).toBeNull();
  });
  it('a refused document is never resent and stays as a draft; a later change is tried again', async () => {
    answer = async (call) => { if (call.document === text('bad')) throw new BoardApiError('VALIDATION_ERROR', undefined, 'DANGLING_REFERENCE at elements[0]'); return ok(call); };
    const s = store();
    s.setItem(`${KEY}.canvas`, text('bad'));
    await tick(AUTOSAVE_MS);
    expect(s.canvas.state).toEqual({ status: 'rejected', unsafe: true, reason: 'DANGLING_REFERENCE at elements[0]' });
    await tick(20 * AUTOSAVE_MS);
    expect(canvasCalls().length).toBe(1);
    expect(readDraft(DRAFT, local)?.text).toBe(text('bad'));
    s.setItem(`${KEY}.canvas`, text('good'));
    await tick(AUTOSAVE_MS);
    expect(canvasCalls().map((c) => c.document)).toEqual([text('bad'), text('good')]);
  });
  it('network failures keep the draft until the server confirms it', async () => {
    answer = async () => { throw new Error('offline'); };
    const s = store();
    s.setItem(`${KEY}.canvas`, text('offline'));
    await tick(AUTOSAVE_MS + BACKOFF_MS[0] + BACKOFF_MS[1]);
    expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: text('offline') });
    answer = ok;
    await tick(BACKOFF_MS[2]);
    expect(s.canvas.state).toEqual({ status: 'saved', unsafe: false });
    expect(memory.has(DRAFT)).toBe(false);
  });
  it('back to what the server holds: nothing sent and the draft goes', async () => {
    const s = store();
    s.setItem(`${KEY}.canvas`, text('x'));
    expect(memory.has(DRAFT)).toBe(true);
    s.setItem(`${KEY}.canvas`, text('a'));
    await tick(10 * AUTOSAVE_MS);
    expect(calls).toEqual([]);
    expect(memory.has(DRAFT)).toBe(false);
  });
  it('resuming a draft starts from it and saves it against the loaded revision', async () => {
    const s = store({ resume: text('draft') });
    expect(s.getItem(`${KEY}.canvas`)).toBe(text('draft'));
    await tick(AUTOSAVE_MS);
    expect(canvasCalls()).toEqual([expect.objectContaining({ expectedRevision: 3, document: text('draft') })]);
  });
  it('draft storage: per user and project, malformed values are ignored', () => {
    expect(draftKey('user_a', 'p1')).not.toBe(draftKey('user_b', 'p1'));
    memory.set(DRAFT, '{"base":-1,"text":"x"}');
    expect(readDraft(DRAFT, local)).toBeNull();
    writeDraft(DRAFT, { base: 2, text: 't' }, local);
    expect(readDraft(DRAFT, local)).toEqual({ base: 2, text: 't' });
  });
});

describe('G2/G5 the server or the role closes the canvas', () => {
  it('READ_ONLY (FROZEN mid-session): stops, keeps the draft, reports the state, sends nothing more', async () => {
    answer = async () => { throw new BoardApiError('READ_ONLY', undefined, 'FROZEN'); };
    const s = store();
    s.setItem(`${KEY}.canvas`, text('late'));
    await tick(AUTOSAVE_MS);
    s.setItem(`${KEY}.canvas`, text('later'));
    await tick(20 * AUTOSAVE_MS);
    expect(signals.readOnly).toEqual(['FROZEN']);
    expect(canvasCalls().length).toBe(1);
    expect(readDraft(DRAFT, local)?.text).toBe(text('late'));
  });
  it('403 and 404 stop the document for good; 401 asks for sign-in', async () => {
    answer = async (call) => { throw new BoardApiError(call.doc === 'canvas' ? 'FORBIDDEN' : 'UNAUTHORIZED'); };
    const s = store();
    s.setItem(`${KEY}.canvas`, text('b'));
    s.setItem(`${KEY}.chat`, JSON.stringify({ messages: [] }));
    await tick(AUTOSAVE_MS);
    expect(signals).toMatchObject({ accessLost: 1, unauthorized: 1 });
    s.setItem(`${KEY}.canvas`, text('c'));
    await tick(20 * AUTOSAVE_MS);
    expect(canvasCalls().length).toBe(1);
  });
  it('stopWrites (role downgrade): nothing more is sent, even a pending edit; the draft stays', async () => {
    const s = store();
    s.setItem(`${KEY}.canvas`, text('pending'));
    s.stopWrites();
    await tick(20 * AUTOSAVE_MS);
    expect(canvasCalls()).toEqual([]);
    expect(readDraft(DRAFT, local)?.text).toBe(text('pending'));
  });
});

describe('G3 restore coordination', () => {
  const sync = (send: (r: DocumentSave) => Promise<{ revision: number }>) => new DocumentSync({
    send, revision: 3, saved: text('a'), writer: true, busy: () => false, onChange: () => undefined, onUnauthorized: () => undefined, onAccessLost: () => undefined,
  });
  it('hold waits for the save in flight; nothing is sent while held; rebase continues from the restored revision', async () => {
    const flight = deferred(); const sent: DocumentSave[] = [];
    const s = sync((r) => { sent.push(r); return sent.length === 1 ? flight.promise : Promise.resolve({ revision: r.expectedRevision + 1 }); });
    s.put(text('b'));
    await tick(AUTOSAVE_MS);
    let held = false;
    const holding = s.hold().then(() => { held = true; });
    await tick(0);
    expect(held).toBe(false);
    flight.resolve({ revision: 4 });
    await holding;
    expect(s.revision).toBe(4);
    s.put(text('during restore'));
    await tick(20 * AUTOSAVE_MS);
    expect(sent.length).toBe(1);
    s.rebase(5, text('restored'));
    expect([s.revision, s.savedText, s.state]).toEqual([5, text('restored'), { status: 'saved', unsafe: false }]);
    s.put(text('restored', 'next'));
    await tick(AUTOSAVE_MS);
    expect(sent[1]).toMatchObject({ expectedRevision: 5, document: text('restored', 'next') });
  });
  it('a late answer to a save sent before a restore is ignored (stale response)', async () => {
    const flight = deferred();
    const s = sync(() => flight.promise);
    s.put(text('old'));
    await tick(AUTOSAVE_MS);
    s.rebase(7, text('restored'));
    flight.resolve({ revision: 4 });
    await tick(0);
    expect([s.revision, s.savedText, s.state.status]).toEqual([7, text('restored'), 'saved']);
  });
  it('release after a refused restore resumes the pending save', async () => {
    const sent: DocumentSave[] = [];
    const s = sync(async (r) => { sent.push(r); return { revision: r.expectedRevision + 1 }; });
    await s.hold();
    s.put(text('kept'));
    await tick(10 * AUTOSAVE_MS);
    expect(sent).toEqual([]);
    s.release();
    await tick(AUTOSAVE_MS);
    expect(sent.map((r) => r.document)).toEqual([text('kept')]);
  });
});

describe('IR-1 legacy draft identity (contract §9.5)', () => {
  beforeEach(() => memory.clear());
  it('removes the v2 draft only when its text and its own base both match the recorded source', () => {
    for (const [stored, source, removed] of [
      [{ base: 3, text: 't' }, { from: 't', fromBase: 3 }, true],
      [{ base: 4, text: 't' }, { from: 't', fromBase: 3 }, false], // same text, another base: newer unsaved work
      [{ base: 3, text: 'u' }, { from: 't', fromBase: 3 }, false],
      [{ base: 3, text: 't' }, { from: 't' }, false],              // source without its base (v3 written before IR-1)
      [{ base: 3, text: 't' }, undefined, false],
    ] as const) {
      writeDraft(DRAFT, stored, local);
      dropLegacy(DRAFT, source, local);
      expect(readDraft(DRAFT, local)).toEqual(removed ? null : stored);
    }
  });
  it('reads fromBase only as a non-negative integer and keeps the draft otherwise intact', () => {
    memory.set(DRAFT, JSON.stringify({ base: 3, text: 't', upgraded: true, from: 'o', fromBase: 1 }));
    expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: 't', upgraded: true, from: 'o', fromBase: 1 });
    for (const fromBase of [-1, 1.5, '1', null]) {
      memory.set(DRAFT, JSON.stringify({ base: 3, text: 't', upgraded: true, from: 'o', fromBase }));
      expect(readDraft(DRAFT, local)).toEqual({ base: 3, text: 't', upgraded: true, from: 'o' });
    }
  });
});
