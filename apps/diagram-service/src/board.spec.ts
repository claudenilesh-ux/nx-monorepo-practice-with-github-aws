/**
 * U05-D1 and the service half of U05-D2: the A1.2 validator against boards made by the real canvas-core Session
 * (several lesson styles, animations, learner edits), each nested limit and refusal, and an engine round trip.
 */
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- the board format's authority is canvas-core's Session; this spec proves real boards pass.
import { MOTION, SAMPLES } from '../../../libs/canvas-core/src/lib/samples';
// eslint-disable-next-line @nx/enforce-module-boundaries -- as above.
import { Session } from '../../../libs/canvas-core/src/lib/session';
import {
  BOARD_FORMAT, BOARD_LIMITS, BoardRejected, PROJECT_SCOPE, boardFingerprint, validateBoardRequest, validateConversation, validateSharedBoard,
} from './board';

type Json = Record<string, unknown>;
const LESSONS = [SAMPLES.whiteboard, SAMPLES.mindmap, SAMPLES.versus, MOTION];
const lines = ({ steps, ...header }: { steps: unknown[] }) => [JSON.stringify({ board: header }), ...steps.map((s) => JSON.stringify(s))].join('\n');

/** A real session: four lessons in different styles (animations included), drawn, then a learner edit. */
async function realSession(store = memoryStore()) {
  let next = 0;
  const fetch = (async () => new Response(lines(LESSONS[next++ % LESSONS.length]))) as unknown as typeof globalThis.fetch;
  const session = new Session({ endpoint: '/api/lesson', store, fetch, speak: () => Promise.resolve() });
  for (const question of ['How does a page load?', 'Types of machine learning', 'SQL or NoSQL?', 'Make a video']) {
    await session.createStory({ brief: question }); // C1: a story is created explicitly; chat never draws
  }
  const els = session.scene().els;
  session.edit([...els.slice(1), { ...els[1], id: 'mine1', x: els[1].x + 400 }]);
  await new Promise((done) => setTimeout(done, 450)); // edits are saved once they settle
  return { session, store };
}
function memoryStore() {
  const saved = new Map<string, string>();
  return { saved, getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) };
}
/** What the V2 adapter sends: the shared board and the member's own conversation, each with its format. */
function split(saved: string) {
  const { messages, diagrams, edits } = JSON.parse(saved);
  return { board: { format: BOARD_FORMAT, diagrams, edits }, chat: { format: BOARD_FORMAT, messages } };
}
/** JSONB keeps values, not key order: the stored document comes back with its keys sorted. */
const jsonb = (value: unknown): unknown => Array.isArray(value) ? value.map(jsonb)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, jsonb((value as Json)[k])])) : value;

const reason = (run: () => unknown) => { try { run(); } catch (error) { return error instanceof BoardRejected ? error.reason : 'THREW'; } return 'ACCEPTED'; };
const emptyBoard = () => ({ format: 1, diagrams: [] as unknown[], edits: { over: {} as Json, added: [] as unknown[], removed: [] as unknown[], order: [] as unknown[] } });
const lesson = (key: string, extra: Json = {}) => ({ key, row: 0, header: {}, steps: [{ say: 'x', add: [] }], previous: [], ...extra });
const el = (extra: Json = {}) => ({ id: 'e1', type: 'rect', x: 0, y: 0, w: 10, h: 10, seed: 1, ...extra });

let real: Awaited<ReturnType<typeof realSession>>;
beforeAll(async () => { real = await realSession(); }, 60_000); // each Best fit story is designed first (V3.04): one to four seconds

describe('real engine boards (A1.1-A1.3)', () => {
  it('pass unchanged: several styles, animations, held state and learner edits', () => {
    const { board, chat } = split(real.store.saved.get('tutor') as string);
    expect(board.diagrams.length).toBe(4);
    expect(JSON.stringify(board.diagrams)).toContain('"anim"');
    expect(board.edits.added.length).toBe(1);
    expect(board.edits.removed.length).toBe(1);
    expect(validateSharedBoard(structuredClone(board))).toEqual(board);
    expect(validateConversation(structuredClone(chat))).toEqual(chat);
  });

  it('round-trips: engine, save, JSONB, load gives an equal scene (geometry, IDs, animation metadata)', async () => {
    const { board, chat } = split(real.store.saved.get('tutor') as string);
    const stored = jsonb(validateSharedBoard(board)) as Json;
    const { messages } = jsonb(validateConversation(chat)) as Json;
    const store = memoryStore();
    store.setItem('tutor', JSON.stringify({ messages, diagrams: stored.diagrams, edits: stored.edits }));
    const copy = new Session({ endpoint: '/api/lesson', store });
    await copy.load();
    expect(copy.scene()).toEqual(real.session.scene());
    expect(copy.messages).toEqual(real.session.messages.map(({ image, file, ...m }) => (image ? { ...m, pic: true } : m)));
  });

  // The engine stores each step as the model sent it and draws only its first 4 items, so a stored step can hold more
  // than 4 (the samples have 5). The A1.2 limit bounds what is stored; a step over it is refused, never trimmed.
  it('keeps every real lesson within the A1.2 limits', () => {
    const { board } = split(real.store.saved.get('tutor') as string);
    for (const l of board.diagrams as { steps: { add?: unknown[] }[]; previous: unknown[] }[]) {
      expect(l.steps.length).toBeLessThanOrEqual(BOARD_LIMITS.steps);
      expect(l.previous.length).toBeLessThanOrEqual(BOARD_LIMITS.previous);
      for (const s of l.steps) expect((s.add ?? []).length).toBeLessThanOrEqual(BOARD_LIMITS.add);
    }
  });
});

describe('validateSharedBoard', () => {
  it('refuses each nested limit with its reason, and accepts exactly the limit', () => {
    const cases: [string, (b: ReturnType<typeof emptyBoard>) => void][] = [
      ['TOO_MANY_LESSONS', (b) => { b.diagrams = Array.from({ length: BOARD_LIMITS.lessons + 1 }, (_, i) => lesson(`k${i}`)); }],
      ['TOO_MANY_STEPS', (b) => { b.diagrams = [lesson('k', { steps: Array(BOARD_LIMITS.steps + 1).fill({ say: 'x' }) })]; }],
      ['TOO_MANY_ITEMS', (b) => { b.diagrams = [lesson('k', { steps: [{ add: Array(BOARD_LIMITS.add + 1).fill({ type: 'box' }) }] })]; }],
      ['TOO_MANY_ITEMS', (b) => { b.diagrams = [lesson('k', { previous: Array(BOARD_LIMITS.previous + 1).fill({ type: 'box' }) })]; }],
      ['DUPLICATE_LESSON', (b) => { b.diagrams = [lesson('k'), lesson('k')]; }],
      ['TOO_LONG', (b) => { b.diagrams = [lesson('k', { steps: [{ say: 'a'.repeat(BOARD_LIMITS.say + 1) }] })]; }],
      ['TOO_LONG', (b) => { b.diagrams = [lesson('k', { header: { board: { title: 'a'.repeat(BOARD_LIMITS.string + 1) } } })]; }],
      ['TOO_MANY_EDITS', (b) => { b.edits.added = Array(BOARD_LIMITS.added + 1).fill(el()); }],
      ['TOO_MANY_EDITS', (b) => { b.edits.removed = Array(BOARD_LIMITS.entries + 1).fill('a'); }],
      ['TOO_MANY_EDITS', (b) => { b.edits.order = Array(BOARD_LIMITS.entries + 1).fill('a'); }],
      ['TOO_MANY_EDITS', (b) => { b.edits.over = Object.fromEntries(Array.from({ length: BOARD_LIMITS.entries + 1 }, (_, i) => [`e${i}`, el({ id: `e${i}` })])); }],
      ['TOO_MANY_POINTS', (b) => { b.edits.added = [el({ type: 'draw', points: Array(BOARD_LIMITS.points + 1).fill([0, 0]) })]; }],
      ['TOO_MANY_KEYS', (b) => { b.diagrams = [lesson('k', { header: Object.fromEntries(Array.from({ length: BOARD_LIMITS.keys + 1 }, (_, i) => [`k${i}`, 1])) })]; }],
      ['NUMBER_OUT_OF_RANGE', (b) => { b.edits.added = [el({ x: BOARD_LIMITS.number + 1 })]; }],
      ['INVALID_FIELD', (b) => { b.edits.added = [el({ x: 'far' })]; }],
      ['INVALID_FIELD', (b) => { b.edits.removed = [7]; }],
      ['TOO_LONG', (b) => { b.edits.removed = ['x'.repeat(BOARD_LIMITS.id + 1)]; }],
      ['TOO_LONG', (b) => { b.diagrams = [lesson('k'.repeat(BOARD_LIMITS.key + 1))]; }],
    ];
    for (const [expected, change] of cases) {
      const board = emptyBoard();
      change(board);
      expect([expected, reason(() => validateSharedBoard(board))]).toEqual([expected, expected]);
    }
    const full = emptyBoard();
    full.diagrams = Array.from({ length: BOARD_LIMITS.lessons }, (_, i) => lesson(`k${i}`, i ? {} : {
      steps: Array(BOARD_LIMITS.steps).fill({ say: 'a'.repeat(BOARD_LIMITS.say), add: Array(BOARD_LIMITS.add).fill({ type: 'box' }) }),
      previous: Array(BOARD_LIMITS.previous).fill({ type: 'box' }),
    }));
    full.edits.added = [el({ type: 'draw', points: Array(BOARD_LIMITS.points).fill([BOARD_LIMITS.number, -BOARD_LIMITS.number]) })];
    expect(reason(() => validateSharedBoard(full))).toBe('ACCEPTED');
  });

  it('refuses unknown keys and formats, chat in the shared board, unsafe URLs, control characters and depth', () => {
    const deep: Json = {};
    let at = deep;
    for (let i = 0; i < BOARD_LIMITS.depth; i++) { at.next = {}; at = at.next as Json; }
    const cases: [string, unknown][] = [
      ['UNSUPPORTED_FORMAT', { ...emptyBoard(), format: 2 }],
      ['INVALID_FIELD', (({ format, ...rest }) => rest)(emptyBoard())],
      ['UNKNOWN_FIELD', { ...emptyBoard(), messages: [] }],
      ['UNKNOWN_FIELD', { ...emptyBoard(), edits: { ...emptyBoard().edits, more: [] } }],
      ['UNKNOWN_FIELD', { ...emptyBoard(), diagrams: [lesson('k', { html: '<b>' })] }],
      ['UNKNOWN_FIELD', { ...emptyBoard(), edits: { ...emptyBoard().edits, added: [el({ onclick: 'x' })] } }],
      ['UNKNOWN_FIELD', { ...emptyBoard(), diagrams: [lesson('k', { steps: [{ add: [{ 'bad-key': 1 }] }] })] }],
      ['INVALID_FIELD', { ...emptyBoard(), edits: { ...emptyBoard().edits, added: [el({ type: 'iframe' })] } }],
      ['UNSAFE_URL', { ...emptyBoard(), diagrams: [lesson('k', { steps: [{ add: [{ type: 'image', src: ' JaVaScRiPt:alert(1)' }] }] })] }],
      ['UNSAFE_URL', { ...emptyBoard(), diagrams: [lesson('k', { steps: [{ add: [{ type: 'image', src: 'vbscript:x' }] }] })] }],
      ['UNSAFE_URL', { ...emptyBoard(), diagrams: [lesson('k', { steps: [{ say: 'see data:image/png;base64,AAAA' }] })] }],
      ['UNSAFE_URL', { ...emptyBoard(), edits: { ...emptyBoard().edits, over: { 'data:text/html,x': el() } } }],
      ['CONTROL_CHARACTER', { ...emptyBoard(), diagrams: [lesson('k', { steps: [{ say: 'a\u0000b' }] })] }],
      ['CONTROL_CHARACTER', { ...emptyBoard(), edits: { ...emptyBoard().edits, added: [el({ type: 'text', text: 'a\rb' })] } }],
      ['INVALID_FIELD', { ...emptyBoard(), edits: { ...emptyBoard().edits, added: [el({ type: 'text', text: '\udc00 alone' })] } }],
      ['TOO_DEEP', { ...emptyBoard(), diagrams: [lesson('k', { header: deep })] }],
      ['UNKNOWN_FIELD', JSON.parse('{"format":1,"diagrams":[],"edits":{"over":{},"added":[],"removed":[],"order":[]},"__proto__":{}}')],
    ];
    for (const [expected, board] of cases) expect([expected, reason(() => validateSharedBoard(board))]).toEqual([expected, expected]);
    const prose = { ...emptyBoard(), diagrams: [lesson('k', { steps: [{ say: 'JavaScript: closures\n\tInput data: 3 points' }] })] };
    expect(reason(() => validateSharedBoard(prose))).toBe('ACCEPTED');
  });
});

describe('validateConversation', () => {
  const chat = (messages: unknown[]) => ({ format: 1, messages });
  it('refuses attachments, unknown fields, roles, long text and the shared board', () => {
    const cases: [string, unknown][] = [
      ['TOO_MANY_MESSAGES', chat(Array(BOARD_LIMITS.messages + 1).fill({ role: 'user', text: 'hi' }))],
      ['TOO_LONG', chat([{ role: 'tutor', text: 'a'.repeat(BOARD_LIMITS.text + 1) }])],
      ['MESSAGE_ATTACHMENT', chat([{ role: 'user', text: 'hi', image: 'x' }])],
      ['MESSAGE_ATTACHMENT', chat([{ role: 'tutor', text: 'hi', file: { name: 'a.mp4' } }])],
      ['UNKNOWN_FIELD', chat([{ role: 'user', text: 'hi', html: '<b>' }])],
      ['INVALID_FIELD', chat([{ role: 'admin', text: 'hi' }])],
      ['UNSAFE_URL', chat([{ role: 'user', text: 'javascript:alert(1)' }])],
      ['CONTROL_CHARACTER', chat([{ role: 'user', text: 'a\u0007b' }])],
      ['INVALID_FIELD', chat([{ role: 'tutor', text: 'Dev \ud83e\uddd1\u200d\ud83d' }])], // half of "🧑‍💻" (2026-12-08 live run)
      ['UNKNOWN_FIELD', { ...chat([]), diagrams: [] }],
      ['UNSUPPORTED_FORMAT', { ...chat([]), format: 0 }],
    ];
    for (const [expected, value] of cases) expect([expected, reason(() => validateConversation(value))]).toEqual([expected, expected]);
    expect(reason(() => validateConversation(chat(Array(BOARD_LIMITS.messages).fill({ role: 'user', text: 'a'.repeat(BOARD_LIMITS.text) }))))).toBe('ACCEPTED');
    expect(reason(() => validateConversation(chat([{ role: 'tutor', text: 'Dev \ud83e\uddd1\u200d\ud83d\udcbb ok' }])))).toBe('ACCEPTED'); // a whole emoji is fine
  });
});

describe('validateBoardRequest', () => {
  const request = () => ({ operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, document: emptyBoard() });
  it('accepts the approved envelope only', () => {
    expect(reason(() => validateBoardRequest(request(), validateSharedBoard))).toBe('ACCEPTED');
    for (const bad of [
      { ...request(), extra: 1 }, { ...request(), operationId: randomUUID().toUpperCase() }, { ...request(), operationId: 'x' },
      { ...request(), expectedRevision: -1 }, { ...request(), expectedRevision: 1.5 }, { ...request(), schemaVersion: 2 }, null, [],
    ]) expect(reason(() => validateBoardRequest(bad, validateSharedBoard))).toBe('INVALID_REQUEST');
  });
  it('fingerprints equal requests equally, and apart by actor, scope, revision and content', () => {
    const a = request();
    const fp = (actor: string, scope: string, body: unknown) => boardFingerprint(actor, 'p', scope, validateBoardRequest(body, validateSharedBoard));
    const same = fp('user_a', PROJECT_SCOPE, structuredClone(a));
    expect(fp('user_a', PROJECT_SCOPE, a)).toBe(same);
    expect(fp('user_b', PROJECT_SCOPE, a)).not.toBe(same);
    expect(fp('user_a', 'user_a', a)).not.toBe(same);
    expect(fp('user_a', PROJECT_SCOPE, { ...a, expectedRevision: 1 })).not.toBe(same);
    expect(fp('user_a', PROJECT_SCOPE, { ...a, document: { ...a.document, diagrams: [lesson('k')] } })).not.toBe(same);
  });
});
