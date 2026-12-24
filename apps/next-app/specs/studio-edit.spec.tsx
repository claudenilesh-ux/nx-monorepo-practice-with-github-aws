import { act, fireEvent, render, type RenderResult } from '@testing-library/react';
import { StrictMode, useRef, useState, useSyncExternalStore } from 'react';
import { runInThisContext } from 'node:vm';
import {
  CanvasSession, compileLesson, parseCanvasDocument2, parseInstruction, serializeCanvasDocument2, SAMPLES,
  type Board, type CanvasDocument2, type EditRequest,
} from '@nx-learning/canvas-core';
import type { BoardApi } from '@nx-learning/canvas-web';
import { BoardApiError, type DocumentSave, type LoadedCanvas } from '@nx-learning/canvas-sync';
import { CanvasStore } from '../src/app/ui-v2/canvas-sync';
import CreatorStudio from '../src/app/ui-v2/creator-studio';
import { changeCount, holdNotes, EDIT_TEXT, type PlanEdit } from '../src/app/ui-v2/studio-edit';
import { uicSelect } from './uic-select';

// C3.5 (03-c3-structured-ai-editing.spec.md rev 3 §5 C3.5, UI-19 V01 r2): the Studio's AI edit command, preview banner,
// loss confirmation and scene menu on the real CanvasSession, CanvasStore and DocumentSync with a fake server. The
// planner is the deterministic grammar (no provider, D-12); drawing is a stand-in (jsdom has no canvas).
const mockDraw = { film: jest.fn(), page: jest.fn() };
jest.mock('@nx-learning/canvas-web', () => ({
  motionAllowed: () => false,
  drawFilm: (...args: unknown[]) => mockDraw.film(...args),
  drawPage: (...args: unknown[]) => mockDraw.page(...args),
  canExport: async () => true,
  webExporter: () => async () => ({ text: '', file: { url: '', name: '', size: 0, kind: 'png', details: [] } }),
}));

// jsdom hides Node's structuredClone, TextEncoder and Web Crypto: the session hashes and clones with them, as browsers do
Object.assign(globalThis, runInThisContext('({ structuredClone, TextEncoder, TextDecoder })'));
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: runInThisContext('crypto') });
const KEY = 'archloom.v2.canvas:user_a:p1';
// EV-C (§6.1): the creative sample with a user paper on S1, a duration on S2, a theme on S3 and user head strokes on S3
const EVC = (): CanvasDocument2 => {
  const { steps, ...board } = SAMPLES.creative as Board, c = compileLesson({ key: 'cr', header: { board }, steps }, { x: 0, y: 0 }, {});
  if (!c.ok) throw new Error('compile');
  const d = structuredClone({ format: 2 as const, elements: c.elements, frames: c.frames, lessons: [c.lesson] }) as CanvasDocument2, [s1, s2, s3] = d.frames;
  d.frames[0] = { ...s1, paper: '#fff7ed', edited: ['paper'] };
  d.frames[1] = { ...s2, durationMs: 6000 };
  d.frames[2] = { ...s3, theme: { accent: '#0f766e' } };
  const head = new Set(['A', 'third', 'of', 'our', 'food']);
  d.elements = d.elements.map((e) => (e.of?.[1] === 'crops' && e.type === 'text' && head.has(e.text ?? '') ? { ...e, stroke: '#7c3aed', edited: ['stroke'] } : e));
  const p = parseCanvasDocument2(d);
  if (!p.ok) throw new Error('EV-C');
  return (p as { document: CanvasDocument2 }).document;
};
const TEXT = serializeCanvasDocument2(EVC());
const loaded = (revision: number, text: string): LoadedCanvas => ({ schemaVersion: 2, revision, text, document: JSON.parse(text), authority: { state: 'CANVAS', writable: true } } as LoadedCanvas);

let session: CanvasSession, store: CanvasStore, puts: DocumentSave[], requests: unknown[], report: (ids: string[]) => void, conflicts = 0, bump = () => undefined as void;
const opened: { dispose(): void }[] = [];
// the deterministic planner, as tutor-service runs it, behind the same signature as editStory
const planEdit: PlanEdit = async (request) => {
  requests.push(JSON.parse(JSON.stringify(request)));
  const answer = parseInstruction(request.instruction, request as EditRequest);
  return { ok: true, answer: 'plan' in answer ? { plan: answer.plan } : { refusal: answer.refusal } };
};

function Host({ writable = true, title }: { writable?: boolean; title?: HTMLElement }) {
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  const [, setSaves] = useState(0); bump = () => setSaves((n) => n + 1); // the page re-renders on its store's save state (canvas-workspace onChange)
  const board = useRef<BoardApi>({ addNode: jest.fn(), connect: jest.fn(), keepClear: jest.fn(), select: jest.fn(), frame: jest.fn() } as unknown as BoardApi);
  return <CreatorStudio session={session} fonts={{} as never} writable={writable} exporting={false} onExport={() => undefined} board={board} line="Saved to this project." planEdit={planEdit} header={title ? { title, start: null, end: null } : undefined}
    canvas={({ onSelection }) => { report = onSelection; return <div aria-label="Whiteboard" />; }} />;
}
async function open(writable = true, title?: HTMLElement): Promise<RenderResult> {
  puts = []; requests = [];
  store = new CanvasStore({
    canvasApi: { save: async (_p, request) => { puts.push(request); if (conflicts > 0) { conflicts--; throw new BoardApiError('REVISION_CONFLICT', 9); } return { revision: request.expectedRevision + 1 }; } },
    boards: { save: async (_p, _d, r) => ({ revision: r.expectedRevision + 1 }) },
    projectId: 'p1', storeKey: KEY, draft: 'draft', canvas: loaded(3, TEXT), chat: { revision: 0, document: null }, writable: true,
    busy: () => false, onChange: () => bump(), onUnauthorized: () => undefined, onAccessLost: () => undefined, onReadOnly: () => undefined, local: null,
  });
  opened.push(store);
  session = new CanvasSession({ endpoint: '/lesson', store, storeKey: KEY, fetch: (async () => { throw new Error('no tutor'); }) as unknown as typeof fetch });
  await session.load();
  session.attachEdits({ sync: store.canvas, identity: () => ({ projectId: 'p1', user: 'user_a' }), writable: () => writable, draftPending: () => false, access: async () => writable });
  let view!: RenderResult;
  await act(async () => { view = render(<StrictMode><Host writable={writable} title={title} /></StrictMode>); }); // StrictMode, as next dev renders it
  return view;
}
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); });
const type = async (view: RenderResult, text: string) => {
  await act(async () => { fireEvent.change(view.getByLabelText('Describe the edit'), { target: { value: text } }); });
  await act(async () => { fireEvent.click(view.getByText('Preview edit')); });
  await settle();
};
const banner = (view: RenderResult) => view.getByRole('region', { name: 'AI edit preview' });
const chip = (view: RenderResult, name: RegExp) => view.getAllByRole('button', { name }).find((b) => b.classList.contains('v2-studio-chip')) as HTMLButtonElement;
const seek = (view: RenderResult, n: number) => act(async () => { fireEvent.click(view.container.querySelectorAll('.v2-studio-scene-list .v2-studio-scene')[n]); });

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 800; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 450; } });
  HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
});
beforeEach(() => jest.clearAllMocks());
afterEach(() => { for (const o of opened.splice(0)) o.dispose(); });

describe('C3.5 D5.1 the edit command (UI-19)', () => {
  it('idle: scope chips default to the current scene; Selection needs a selection; Whole story warns', async () => {
    const view = await open();
    expect(view.getByRole('region', { name: EDIT_TEXT.title })).toBeTruthy();
    expect(chip(view, /^Selection/).disabled).toBe(true);
    expect(chip(view, /^Scene 01$/).getAttribute('aria-pressed')).toBe('true');
    await act(async () => { fireEvent.click(chip(view, /^Whole story$/)); });
    expect(view.getByText(EDIT_TEXT.storyWarn)).toBeTruthy();
    expect((view.getByText('Preview edit') as HTMLButtonElement).disabled).toBe(true); // nothing typed yet
  });

  it('D5.3 Preview edit sends exactly base, scope, summary and instruction (no chat); the preview is not applied or saved', async () => {
    const view = await open();
    await seek(view, 1);
    await type(view, 'make the heading orange');
    expect(requests).toHaveLength(1);
    expect(Object.keys(requests[0] as object).sort()).toEqual(['base', 'instruction', 'scope', 'summary']);
    expect(JSON.stringify(requests[0])).not.toMatch(/messages|history|notes|prefs/);
    expect((requests[0] as { scope: unknown }).scope).toEqual({ scenes: [session.doc.frames[1].id] });
    const b = banner(view);
    expect(b.textContent).toContain('Preview');
    expect(b.textContent).toContain(EDIT_TEXT.notApplied);
    expect(b.textContent).toMatch(/Scene 02 · \d+ changes?/);
    expect(session.stageState).toBe('staged');
    expect(session.editLocked).toBe(true);
    expect(view.getByText(EDIT_TEXT.lock)).toBeTruthy();
    expect(view.container.querySelector('.v2-studio-line')?.textContent).toContain(EDIT_TEXT.pending);
    expect(puts).toHaveLength(0);
    // the stage draws the staged result (After) and the document (Before)
    const film = () => (mockDraw.film.mock.calls.at(-1) as unknown[])[1] as { pages: unknown[] };
    const after = film();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Before' })); });
    expect(film()).not.toBe(after);
  });

  it('Apply: one save, "Applied · saved" only once the server confirmed it; Undo brings the change before back', async () => {
    const view = await open();
    await seek(view, 1);
    await type(view, 'make the heading orange');
    const before = TEXT;
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Apply' })); });
    await settle();
    expect(puts).toHaveLength(1);
    expect(banner(view).textContent).toContain('Applied · saved');
    expect(view.getByText(new RegExp(EDIT_TEXT.saved))).toBeTruthy();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Undo' })); });
    expect(serializeCanvasDocument2(session.doc as CanvasDocument2)).toBe(before);
    expect(view.getByText(EDIT_TEXT.undone)).toBeTruthy();
  });

  it('losses: counted per change (a heading\'s five words are one), Apply disabled until the confirmation is ticked', async () => {
    const view = await open();
    await seek(view, 2);
    await type(view, 'make the heading orange');
    const b = banner(view);
    expect(b.textContent).toContain('1 replaces your own change');
    expect(b.textContent).toContain('This replaces one of your own changes');
    expect(b.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(b.querySelector('tbody')?.textContent).toContain('“A third of our food');
    expect(b.querySelector('.v2-studio-also')).toBeNull(); // the scene holding the heading is not a second change
    const apply = view.getByRole('button', { name: 'Apply' }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    await act(async () => { fireEvent.click(view.getByRole('checkbox')); });
    expect(apply.disabled).toBe(false);
    await act(async () => { fireEvent.click(apply); });
    await settle();
    expect(puts).toHaveLength(1);
  });

  it('an apply refused by a conflict says Not saved, and becomes Applied · saved only once Keep mine is confirmed by the server', async () => {
    const view = await open();
    conflicts = 1;
    await seek(view, 1);
    await type(view, 'make the heading orange');
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Apply' })); });
    await settle();
    expect(banner(view).textContent).toContain('Not saved');
    expect(view.getByText(EDIT_TEXT.notSaved)).toBeTruthy();
    await act(async () => { store.canvas.keepMine(); });
    await settle();
    expect(puts).toHaveLength(2);
    expect(banner(view).textContent).toContain('Applied · saved');
    expect(view.queryByText(EDIT_TEXT.notSaved)).toBeNull();
  });

  it('a refusal is an alert with what to do; nothing is staged', async () => {
    const view = await open();
    await type(view, 'make everything sparkle');
    expect(view.getByRole('alert').textContent).toBeTruthy();
    expect(session.stageState).toBe('none');
  });

  it('Escape and Cancel close the preview with nothing written or sent; focus returns to the instruction', async () => {
    const view = await open();
    await seek(view, 1);
    await type(view, 'make the heading orange');
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }); });
    expect(session.stageState).toBe('none');
    await type(view, 'make the heading orange');
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Cancel/ })); });
    await settle();
    expect(session.stageState).toBe('none');
    expect(document.activeElement).toBe(view.getByLabelText('Describe the edit'));
    expect(puts).toHaveLength(0);
  });

  it('stale: a newer revision keeps the preview, hides Apply and offers Revalidate', async () => {
    const view = await open();
    await seek(view, 1);
    await type(view, 'make the heading orange');
    await act(async () => { store.canvas.rebase(4, TEXT); });
    expect(session.stageState).toBe('stale');
    // the banner reads the stage state on its next render
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Before' })); });
    expect(view.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(view.getByRole('button', { name: 'Revalidate' })).toBeTruthy();
  });
});

describe('C3.5 scene menu', () => {
  it('duration takes 1–120 s; Set opens a preview of setDuration, nothing changes until Apply', async () => {
    const view = await open();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Storyboard' })); }); // UI-20: the storyboard starts closed
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Scene 02 actions' })); });
    const field = view.getByLabelText(/Duration/) as HTMLInputElement, set = view.getByRole('button', { name: 'Set' }) as HTMLButtonElement;
    for (const bad of ['0', '121']) { await act(async () => { fireEvent.change(field, { target: { value: bad } }); }); expect(set.disabled).toBe(true); }
    await act(async () => { fireEvent.change(field, { target: { value: '8' } }); });
    await act(async () => { fireEvent.click(set); });
    await settle();
    expect(session.stageState).toBe('staged');
    expect(session.staged?.plan.ops).toEqual([{ op: 'setDuration', scene: session.doc.frames[1].id, durationMs: 8000 }]);
    expect(session.doc.frames[1].durationMs).toBe(6000); // not applied
    expect(requests).toHaveLength(0); // the member's own plan: no planner call
  });
  it('opens in the top layer, so the scrolling list cannot cut it off; closes on a press outside, not inside', async () => {
    const showPopover = jest.fn();
    Object.assign(HTMLElement.prototype, { showPopover }); // jsdom has none
    try {
      const view = await open();
      await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Storyboard' })); });
      const dots = view.getByRole('button', { name: 'Scene 01 actions' });
      await act(async () => { fireEvent.click(dots); });
      expect(view.getByRole('menu').getAttribute('popover')).toBe('manual');
      expect(showPopover).toHaveBeenCalled();
      await act(async () => { fireEvent.pointerDown(view.getByRole('menuitem', { name: 'Move down' })); fireEvent.pointerDown(dots); });
      expect(view.queryByRole('menu')).toBeTruthy();
      await act(async () => { fireEvent.pointerDown(document.body); });
      expect(view.queryByRole('menu')).toBeNull();
    } finally { delete (HTMLElement.prototype as Partial<HTMLElement>).showPopover; }
  });
  it('Move down stages a whole-story moveScene preview', async () => {
    const view = await open();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Storyboard' })); }); // UI-20: the storyboard starts closed
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Scene 01 actions' })); });
    await act(async () => { fireEvent.click(view.getByRole('menuitem', { name: 'Move down' })); });
    await settle();
    expect(session.staged?.plan.ops[0]).toMatchObject({ op: 'moveScene', scene: session.doc.frames[0].id });
    expect(banner(view).textContent).toContain('Whole story · 1 change');
  });
});

describe('C3.5 the story stays put while an edit is open (Codex PR 67)', () => {
  it('the Story selector is locked from Preview until Cancel, so Apply never lands on a story not shown', async () => {
    const title = document.body.appendChild(document.createElement('div'));
    const view = await open(true, title);
    const story = () => uicSelect('Story', title);
    expect(story().hasAttribute('disabled')).toBe(false);
    await seek(view, 1);
    await type(view, 'make the heading orange');
    expect(session.stageState).toBe('staged');
    expect(story().hasAttribute('disabled')).toBe(true);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Cancel/ })); });
    expect(story().hasAttribute('disabled')).toBe(false);
    title.remove();
  });
});

describe('C3.5 Codex PR 67 round 4', () => {
  it('the AI Undo goes away once a later change is the latest (it never undoes something else)', async () => {
    const view = await open();
    await seek(view, 1);
    await type(view, 'make the heading orange');
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Apply' })); });
    await settle();
    expect(view.getByRole('button', { name: 'Undo' })).toBeTruthy();
    await act(async () => { const els = session.scene().els; session.edit(els.map((e, i) => (i === 0 ? { ...e, x: e.x + 5 } : e))); });
    expect(view.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
  it('a member-drawn element on a scene of the story is a Selection target', async () => {
    const view = await open();
    const d = structuredClone(session.doc) as CanvasDocument2, f = d.frames[1], src = d.elements.find((e) => e.type === 'rect') as CanvasDocument2['elements'][number];
    const mine = { ...src, id: 'learner-box', x: f.x + 20, y: f.y + 20, w: 40, h: 40 } as Record<string, unknown>;
    delete mine.of; delete mine.edited;
    d.elements.push(mine as never);
    await act(async () => { session.recover(d); });
    await act(async () => { report(['learner-box']); });
    expect(chip(view, /^Selection/).disabled).toBe(false);
    expect(chip(view, /^Selection/).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('C3.5 Viewer stays read only', () => {
  it('no Edit with AI, no scene menu, no banner', async () => {
    const view = await open(false);
    expect(view.queryByRole('region', { name: EDIT_TEXT.title })).toBeNull();
    expect(view.queryByRole('button', { name: /actions$/ })).toBeNull();
    expect(view.queryByRole('region', { name: 'AI edit preview' })).toBeNull();
  });
});

describe('C3.5 changeCount', () => {
  it('a heading recoloured word by word is one change', async () => {
    await open();
    report([]);
    const r = await session.settle();
    if (r.ok === false) throw new Error(r.reason);
    const s = session.doc as CanvasDocument2, ids = s.elements.filter((e) => e.of?.[1] === 'crops' && e.type === 'text').map((e) => e.id);
    const plan = { v: 1 as const, base: { ...r.base, story: 'cr' }, scope: { scenes: [s.frames[2].id] }, ops: [{ op: 'setStyle' as const, target: { elements: ids }, style: { stroke: '#ea580c' } }], summary: 'x' };
    const st = await session.stageOps(plan, { projectId: 'p1', story: 'cr', scope: plan.scope, ops: ['setStyle'] });
    if (st.ok === false) throw new Error(st.reason);
    expect(changeCount(s, st.staged)).toBe(1);
  });
});

describe('self-test: a duration shorter than the scene plays', () => {
  it('stays a plan (a floor), and the preview says the scene keeps its length', async () => {
    const view = await open();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Storyboard' })); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Scene 02 actions' })); });
    await act(async () => { fireEvent.change(view.getByLabelText(/Duration/), { target: { value: '1' } }); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Set' })); });
    await settle();
    const st = session.staged;
    if (!st) throw new Error('not staged');
    expect(holdNotes(st)).toHaveLength(1);
    expect(view.getByRole('note').textContent).toMatch(/^Scene 02 needs [\d.]+ s to play, so it stays [\d.]+ s\. A duration can only hold a scene longer\.$/);
  });
});
