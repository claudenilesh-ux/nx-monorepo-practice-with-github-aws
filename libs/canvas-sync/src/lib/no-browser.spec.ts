import { CanvasStore, SessionStore, readDraft, writeDraft, type Local } from '../index';

// Amendment 2: the shared stores never reach for browser storage; with none injected they keep nothing (Node has no localStorage).
const loaded = { revision: 0, document: null };
const common = { projectId: 'p', storeKey: 's', chat: loaded, busy: () => false, onChange: () => undefined, onUnauthorized: () => undefined, onAccessLost: () => undefined };

describe('canvas-sync without a host storage', () => {
  it('has no localStorage global here', () => expect(typeof (globalThis as { localStorage?: unknown }).localStorage).toBe('undefined'));

  it('drafts read and write nothing with no storage', () => {
    expect(() => writeDraft('k', { base: 1, text: 'x' }, null)).not.toThrow();
    expect(readDraft('k', null)).toBeNull();
  });

  it('CanvasStore memory keys use only the injected storage', () => {
    const canvas = { schemaVersion: 2 as const, revision: 0, document: {} as never, text: '{}', authority: { state: 'NEW' as const, writable: true } };
    const options = { ...common, canvasApi: { save: jest.fn() }, boards: { save: jest.fn() }, draft: 'd', canvas, writable: true, onReadOnly: () => undefined };
    const bare = new CanvasStore(options);
    bare.setItem('s.memory', 'm');
    expect(bare.getItem('s.memory')).toBeNull();
    bare.dispose();
    const map = new Map<string, string>();
    const local: Local = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
    const kept = new CanvasStore({ ...options, local });
    kept.setItem('s.memory', 'm');
    expect(kept.getItem('s.memory')).toBe('m');
    kept.dispose();
  });

  it('SessionStore memory is not kept without storage', () => {
    const store = new SessionStore({ ...common, api: { save: jest.fn() }, board: loaded, writer: true });
    store.setItem('s.memory', 'm');
    expect(store.getItem('s.memory')).toBeNull();
    store.dispose();
  });
});
