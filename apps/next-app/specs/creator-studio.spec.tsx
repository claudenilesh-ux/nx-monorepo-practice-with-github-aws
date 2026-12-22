import { act, fireEvent, render, type RenderResult } from '@testing-library/react';
import { useRef, useState, useSyncExternalStore } from 'react';
import { CanvasSession, KAFKA, SAMPLES, compileLesson, filmOf, scenesOf, serializeAnyCanvasDocument, serializeCanvasDocument, storiesOf, upgradeToFormat2, type AnyCanvasDocument, type CanvasDocument2, type Board, type CanvasDocument, type Compiled } from '@nx-learning/canvas-core';
import type { BoardApi } from '@nx-learning/canvas-web';
import { announcePanel } from '../src/app/ui-v2/workspace-shell';
import CreatorStudio, { ExportDialog, selectionOf, sizeOf, STUDIO_TEXT, type ExportJob } from '../src/app/ui-v2/creator-studio';
import { choose, uicSelect, valueOf } from './uic-select';

// C2b Creator Studio (c2b-studio-ui.spec.md §6): the real CanvasSession and scenesOf; the 2D drawing and the encoder are
// stand-ins (jsdom has no canvas), recording what the Studio asks them to draw and export.
const mockDraw = { film: jest.fn(), page: jest.fn() };
let mockMp4 = true;
let mockRun: jest.Mock;
jest.mock('@nx-learning/canvas-web', () => ({
  motionAllowed: () => false,
  drawFilm: (...args: unknown[]) => mockDraw.film(...args),
  drawPage: (...args: unknown[]) => mockDraw.page(...args),
  canExport: async () => mockMp4,
  webExporter: () => (...args: unknown[]) => mockRun(...args),
  MAX_SIDE: 8192,
}));

type Ok = Extract<Compiled, { ok: true }>;
const split = (b: Board) => { const { steps, ...board } = b; return { header: { board }, steps: steps as unknown[] }; };
const compiled = (key: string, b: Board, y = 0) => compileLesson({ key, ...split(b) }, { x: 0, y }) as Ok;
const docOf = (...cs: Ok[]): CanvasDocument => ({ format: 1, elements: cs.flatMap((c) => c.elements), frames: cs.flatMap((c) => c.frames), lessons: cs.map((c) => c.lesson) });
const CREATIVE = compiled('creative', (SAMPLES as Record<string, Board>).creative), STREAM = compiled('kafka', KAFKA, 3000);
const refuse = (async () => { throw new Error('no network'); }) as unknown as typeof fetch;
const ctx = {} as CanvasRenderingContext2D;
const FONTS = {} as never; // stable, as the workspace's

let session: CanvasSession;
let api: BoardApi;
let inspectors: (HTMLElement | null)[];
let report: (ids: string[]) => void;
const signals = { newStory: jest.fn() };
// As the workspace: the export dialog is rendered above the Studio, so a reload of the board (a new Studio) keeps it (NB3)
function Host({ writable = true, generation = 0 }: { writable?: boolean; generation?: number }) {
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  const board = useRef<BoardApi>(api);
  // the editor header's slots, as the editor gives them (story selector, history, Export)
  const [title, setTitle] = useState<HTMLElement | null>(null), [start, setStart] = useState<HTMLElement | null>(null), [end, setEnd] = useState<HTMLElement | null>(null);
  const [job, setJob] = useState<ExportJob | null>(null);
  return <><header><span ref={setTitle} /><span ref={setStart} /><span ref={setEnd} /></header>
    <CreatorStudio key={generation} session={session} fonts={FONTS} writable={writable} exporting={!!job} onExport={setJob} board={board} line="Saved to this project." onNewStory={signals.newStory} header={{ title, start, end }}
      canvas={({ inspector, onSelection }) => { inspectors.push(inspector); report = onSelection; return <div aria-label="Whiteboard" />; }} />
    {job && <ExportDialog {...job} onClose={() => setJob(null)} />}</>;
}
async function open(doc: AnyCanvasDocument, writable = true): Promise<RenderResult> {
  session = new CanvasSession({ endpoint: '', fetch: refuse });
  session.recover(doc);
  let view!: RenderResult;
  await act(async () => { view = render(<Host writable={writable} />); });
  return view;
}
const time = (view: RenderResult) => view.container.querySelector('.v2-studio-time')!.textContent;
const scenes = (view: RenderResult) => [...view.container.querySelectorAll<HTMLButtonElement>('.v2-studio-scene-list .v2-studio-scene')];
const lastFrame = () => mockDraw.film.mock.calls.at(-1) as [CanvasRenderingContext2D, ReturnType<typeof filmOf>, number, number, number, { captions: boolean; watermark: boolean }];

beforeAll(() => {
  // a 800 x 450 stage, a 2D context and modal dialogs for the stand-ins
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 800; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 450; } });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  URL.createObjectURL = jest.fn(() => 'blob:x');
  URL.revokeObjectURL = jest.fn();
});
beforeEach(() => {
  jest.clearAllMocks();
  mockMp4 = true; inspectors = [];
  api = { addNode: jest.fn(), connect: jest.fn(), keepClear: jest.fn(), select: jest.fn(), frame: jest.fn() };
  mockRun = jest.fn(async () => ({ text: 'ok', file: { url: 'blob:file', name: 'story.mp4', size: 10, kind: 'mp4', details: ['1920 × 1080'] } }));
});
afterEach(() => jest.useRealTimers());

describe('S1 storyboard and story selection', () => {
  it('lists the latest story\'s scenes in film order with derived times; a click seeks to the scene start', async () => {
    const doc = docOf(STREAM, CREATIVE), view = await open(doc), expected = scenesOf(doc, 'creative');
    expect(valueOf(uicSelect('Story'))).toBe('creative');
    expect(scenes(view).map((b) => b.getAttribute('aria-label'))).toEqual(expected.map((s, i) => expect.stringContaining(`Scene 0${i + 1}: ${s.title}`)));
    expect(mockDraw.page).toHaveBeenCalledTimes(expected.length); // one real thumbnail per scene
    await act(async () => { fireEvent.click(scenes(view)[2]); });
    expect(time(view)).toMatch(new RegExp(`^0:${String(Math.floor(expected[2].start)).padStart(2, '0')} /`));
    expect(scenes(view)[2].getAttribute('aria-current')).toBe('true');
    expect(lastFrame()[2]).toBeCloseTo(expected[2].end - 0.05); // at rest a scene shows whole (V3.04, as on the phone)
    expect(view.queryByText(/add scene|delete scene|duplicate|reorder/i)).toBeNull();
  });
  it('switching story shows its scenes from 0 and clears an object selection of the other story', async () => {
    const view = await open(docOf(STREAM, CREATIVE));
    await choose(uicSelect('Story'), 'kafka');
    expect(scenes(view)).toHaveLength(scenesOf(session.doc, 'kafka').length);
    expect(api.select).toHaveBeenCalledWith([]);
    expect(time(view)).toMatch(/^0:00 /);
  });
  it('selecting an object of another story on the canvas shows that story', async () => {
    const view = await open(docOf(STREAM, CREATIVE)), id = STREAM.elements.find((e) => e.type === 'text')!.id;
    await act(async () => { report([id]); });
    expect(valueOf(uicSelect('Story'))).toBe('kafka');
  });
  it('a new story landing is shown; a removed story falls back to the latest, never a stale scene list', async () => {
    const view = await open(docOf(STREAM));
    await act(async () => { session.recover(docOf(STREAM, CREATIVE)); });
    expect(valueOf(uicSelect('Story'))).toBe('creative');
    await choose(uicSelect('Story'), 'kafka');
    await act(async () => { session.recover(docOf(CREATIVE)); });
    expect(valueOf(uicSelect('Story'))).toBe('creative');
    expect(scenes(view)).toHaveLength(scenesOf(session.doc, 'creative').length);
  });
  it('empty state: New story for writers, a plain line for viewers; no timeline or aspect ratio (UI-20)', async () => {
    let view = await open(docOf());
    await act(async () => { fireEvent.click(view.getByText('New story')); });
    expect(signals.newStory).toHaveBeenCalledTimes(1);
    expect(view.queryByRole('region', { name: 'Timeline' })).toBeNull();
    expect(view.queryByLabelText('Play')).toBeNull();
    expect(view.queryByRole('group', { name: 'Aspect ratio' })).toBeNull();
    view.unmount();
    view = await open(docOf(), false);
    expect(view.getByText(STUDIO_TEXT.emptyViewer)).toBeTruthy();
    expect(view.queryByText('New story')).toBeNull();
  });
});

describe('S2/S8 preview, playback and immutability', () => {
  it('draws the film at t with the preview options; captions toggle; aspect fits the stage', async () => {
    const view = await open(docOf(CREATIVE));
    const [, film, t] = lastFrame();
    let [, , , w, h, o] = lastFrame();
    expect(film).toEqual(filmOf(session.doc, 'creative'));
    expect(t).toBeCloseTo(scenesOf(session.doc, 'creative')[0].end - 0.05); // not the empty first moment of the film (V3.04)
    expect([o.captions, o.watermark]).toEqual([false, false]); // a still has no sentence being said
    expect(w / h).toBeCloseTo(16 / 9, 1); // a 900 x 680 scene page previews 16:9 by default
    await act(async () => { fireEvent.click(view.getByLabelText('Captions')); fireEvent.click(view.getByText('9:16')); });
    [, , , w, h, o] = lastFrame();
    expect(o.captions).toBe(false);
    expect(w / h).toBeCloseTo(9 / 16, 1);
  });
  it('play advances on the clock, pause stops; keyboard seeks ±1 s; a document change stops playback', async () => {
    jest.useFakeTimers();
    const view = await open(docOf(CREATIVE));
    await act(async () => { fireEvent.click(view.getByLabelText('Play')); });
    await act(async () => { jest.advanceTimersByTime(2100); });
    expect(time(view)).toMatch(/^0:02 /);
    await act(async () => { fireEvent.click(view.getByLabelText('Pause')); });
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(time(view)).toMatch(/^0:02 /);
    await act(async () => { fireEvent.keyDown(view.getByLabelText('Playhead'), { key: 'ArrowRight' }); });
    expect(time(view)).toMatch(/^0:03 /);
    await act(async () => { fireEvent.click(view.getByLabelText('Play')); });
    await act(async () => { session.recover(docOf(CREATIVE)); }); // the document is replaced (an edit, a restore)
    expect(view.getByLabelText('Play')).toBeTruthy();
  });
  it('preview, scrubbing, story switches and selection never change or save the document', async () => {
    jest.useFakeTimers();
    const view = await open(docOf(STREAM, CREATIVE)), before = session.doc, text = serializeAnyCanvasDocument(before), versions = session.getVersion();
    await act(async () => { fireEvent.click(view.getByLabelText('Play')); jest.advanceTimersByTime(1500); });
    await act(async () => { fireEvent.change(view.getByLabelText('Playhead'), { target: { value: '7' } }); fireEvent.click(scenes(view)[1]); });
    await choose(uicSelect('Story'), 'kafka'); await act(async () => { fireEvent.click(view.getByText('1:1')); });
    expect(session.doc).toBe(before);
    expect(serializeAnyCanvasDocument(session.doc)).toBe(text);
    expect(session.getVersion()).toBe(versions);
    expect(session.history.canUndo).toBeFalsy();
  });
});

describe('S4/S6 inspector and roles', () => {
  it('the board\'s properties go to the inspector; the selection is named with its kind and scene', async () => {
    const view = await open(docOf(CREATIVE));
    expect(inspectors.at(-1)).toBe(view.container.querySelector('.v2-studio-inspector .v2-studio-props'));
    const head = scenesOf(session.doc, 'creative')[1], f = head.frame, el = session.doc.elements.find((e) => e.type === 'text' && e.x + e.w / 2 > f.x && e.x + e.w / 2 < f.x + f.w && e.y + e.h / 2 > f.y && e.y + e.h / 2 < f.y + f.h)!;
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Canvas' })); }); // UI-20: the inspector shows with a canvas selection
    await act(async () => { report([el.id]); });
    expect(view.container.querySelector('.v2-studio-sel')!.textContent).toContain(`Text · Scene 02 · ${head.title}`);
    expect(view.getByRole('region', { name: 'Inspector' })).toBeTruthy();
    await act(async () => { fireEvent.click(view.getAllByText('Inspector').at(-1)!); });
    expect(inspectors.at(-1)).toBe(view.container.querySelector('.v2-studio-sheet .v2-studio-props'));
    await act(async () => { fireEvent.keyDown(view.getByRole('dialog', { name: 'Inspector' }), { key: 'Escape' }); });
    expect(view.queryByRole('dialog', { name: 'Inspector' })).toBeNull();
  });
  it('selectionOf: several objects, manual content, unknown ids', () => {
    const doc = docOf(CREATIVE), [a, b] = doc.elements;
    expect(selectionOf(doc, [a.id, b.id])!.name).toBe('2 objects');
    expect(selectionOf(doc, ['missing'])).toBeNull();
    const mine = { ...a, id: 'manual', of: undefined, x: -5000, text: undefined, type: 'rect' as const };
    expect(selectionOf({ ...doc, elements: [...doc.elements, mine] }, ['manual'])).toMatchObject({ name: 'Box', kind: 'Box', scene: 'Not in a story' });
  });
  it('a Viewer previews and exports: no Canvas view, the view-only notice, Export enabled', async () => {
    const view = await open(docOf(CREATIVE), false);
    expect(view.queryByText('Canvas')).toBeNull();
    expect(view.getByText('View only: you can watch and play stories.')).toBeTruthy();
    expect((view.getByLabelText('Play') as HTMLButtonElement).disabled).toBe(false);
    expect((view.getByTitle('Export') as HTMLButtonElement).disabled).toBe(false);
  });
  it('writers switch to the restricted Canvas view, which frames the current scene', async () => {
    const view = await open(docOf(CREATIVE));
    await act(async () => { fireEvent.click(view.getByText('Canvas')); });
    expect(view.container.querySelector('.v2-studio-canvas')!.hasAttribute('hidden')).toBe(false);
    expect(api.frame).toHaveBeenCalledWith(scenesOf(session.doc, 'creative')[0].frame);
  });
});

describe('S5 export', () => {
  const exportOpen = async (view: RenderResult) => { await act(async () => { fireEvent.click(view.getByTitle('Export')); }); };
  it('exports an immutable snapshot of the chosen story with the chosen options; Download is offered; closing revokes the file', async () => {
    const view = await open(docOf(STREAM, CREATIVE)), before = session.doc;
    await exportOpen(view);
    await act(async () => { fireEvent.click(view.getAllByText('9:16').at(-1)!); });
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    const [source, ask] = mockRun.mock.calls[0];
    expect(ask).toMatchObject({ kind: 'mp4', ...sizeOf('9:16'), fps: 30, captions: true, watermark: true, ratio: [9, 16] });
    expect(ask.voice).toBeUndefined();
    await act(async () => { session.recover(docOf(STREAM)); }); // the story is gone from the live document
    expect(source.film().duration).toBe(filmOf(before, 'creative')!.duration); // the export still draws its snapshot
    expect(view.getByText('Download').getAttribute('href')).toBe('blob:file');
    await act(async () => { fireEvent.click(view.getByText('Close')); });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
  });
  it('a finished file is withdrawn when an option changes: choosing PDF after a PNG offers Export, not the PNG', async () => {
    const view = await open(docOf(CREATIVE));
    await exportOpen(view);
    await act(async () => { fireEvent.click(view.getByText('PNG')); });
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    expect(view.getByText('Download')).toBeTruthy();
    await act(async () => { fireEvent.click(view.getByText('PDF')); });
    expect(view.queryByText('Download')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    expect(mockRun.mock.calls.at(-1)?.[1]).toMatchObject({ kind: 'pdf' });
  });
  it('Cancel aborts: nothing is offered and the document is unchanged', async () => {
    const view = await open(docOf(CREATIVE)), before = session.doc;
    mockRun = jest.fn((_s, _a, _p, signal: AbortSignal) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(new DOMException('Export stopped.', 'AbortError')))));
    await exportOpen(view);
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    expect(view.getByText(/Exporting · frame 0 of/)).toBeTruthy();
    await act(async () => { fireEvent.click(view.getByText('Cancel')); });
    expect(view.getByText(STUDIO_TEXT.cancelled)).toBeTruthy();
    expect(view.queryByText('Download')).toBeNull();
    expect(session.doc).toBe(before);
  });
  it('MP4 is not offered when the browser cannot encode it; PNG is chosen and the reason shown', async () => {
    mockMp4 = false;
    const view = await open(docOf(CREATIVE));
    await exportOpen(view);
    expect(view.getByText(STUDIO_TEXT.mp4Unavailable)).toBeTruthy();
    expect(view.queryByText('MP4')).toBeNull();
    expect(view.getByText('PNG').getAttribute('aria-pressed')).toBe('true');
  });
  it('a provider or encoder failure is shown as an error, with nothing to download', async () => {
    mockRun = jest.fn(async () => { throw new Error('this browser cannot make a 1920 × 1080 video.'); });
    const view = await open(docOf(CREATIVE));
    await exportOpen(view);
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    expect(view.getByRole('alert').textContent).toContain('cannot make');
    expect(view.queryByText('Download')).toBeNull();
  });
  it('NB3: a downgrade to Viewer reloads the board but keeps a running export; closing the workspace aborts it', async () => {
    session = new CanvasSession({ endpoint: '', fetch: refuse }); session.recover(docOf(CREATIVE));
    let signal!: AbortSignal;
    mockRun = jest.fn((_s, _a, _p, s: AbortSignal) => { signal = s; return new Promise(() => undefined); });
    let view!: RenderResult;
    await act(async () => { view = render(<Host />); });
    await act(async () => { fireEvent.click(view.getByTitle('Export')); });
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    await act(async () => { view.rerender(<Host writable={false} generation={1} />); }); // the role effect reloads: a new Studio
    expect(signal.aborted).toBe(false);
    expect(view.getByText('Cancel')).toBeTruthy(); // still running, still cancellable
    await act(async () => { view.unmount(); }); // access revoked: the editor replaces the workspace with the access card
    expect(signal.aborted).toBe(true);
  });
  it('the dialog keeps the story it was opened for: a new story landing does not change it; a removed story cannot be exported', async () => {
    const view = await open(docOf(STREAM, CREATIVE)), title = storiesOf(session.doc).at(-1)!.title;
    await exportOpen(view);
    await act(async () => { session.recover(docOf(STREAM, CREATIVE, compiled('later', KAFKA, 6000))); }); // a newer story lands while the dialog is open
    expect(view.container.querySelector('.v2-studio-export .v2-studio-note')!.textContent).toBe(title);
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    expect(mockRun.mock.calls[0][0].film().duration).toBe(filmOf(session.doc, 'creative')!.duration);
    await act(async () => { fireEvent.click(view.getByText('Close')); });
    await exportOpen(view);
    await act(async () => { session.recover(docOf(STREAM)); }); // the dialog's story is removed
    expect((view.getByText('Export', { selector: 'button.primary' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('Cancel then Export again: the first run ending late neither reports nor keeps a file', async () => {
    let failFirst!: () => void;
    mockRun = jest.fn()
      .mockImplementationOnce(() => new Promise((_ok, no) => { failFirst = () => no(new DOMException('Export stopped.', 'AbortError')); }))
      .mockImplementationOnce(() => new Promise(() => undefined));
    const view = await open(docOf(CREATIVE));
    await exportOpen(view);
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    await act(async () => { fireEvent.click(view.getByText('Cancel')); });
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    await act(async () => { failFirst(); });
    expect(view.queryByText(STUDIO_TEXT.cancelled)).toBeNull();
    expect(view.getByText('Cancel')).toBeTruthy(); // the second run is still running and can be cancelled
  });
  it('NB3: a Viewer keeps playback and local export (Space on the playhead plays)', async () => {
    const view = await open(docOf(CREATIVE), false);
    expect((view.getByTitle('Export') as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { fireEvent.keyDown(view.getByLabelText('Playhead'), { key: ' ' }); });
    expect(view.getByLabelText('Pause')).toBeTruthy();
  });
});

// C2a.4 (contract §3, §7.5): on a format-2 document a scene is its frame id (index is position only), and a requested
// duration is shown beside what the scene plays. Preview and export read the same film (filmOf) of the same document.
describe('C2a.4 format-2 scenes', () => {
  const two = (doc: CanvasDocument, durationMs?: number): CanvasDocument2 => {
    const u = upgradeToFormat2(doc);
    if (!u.ok) throw new Error('fixture');
    const d = u.document as CanvasDocument2;
    return durationMs === undefined ? d : { ...d, frames: d.frames.map((f, i) => (f.lesson === 'creative' && i === d.frames.findIndex((x) => x.lesson === 'creative') ? { ...f, durationMs } : f)) };
  };
  it('storyboard entries are keyed by Frame.id and say the requested and effective duration', async () => {
    const doc = two(docOf(CREATIVE), 60_000), view = await open(doc), expected = scenesOf(doc, 'creative');
    expect(session.doc.format).toBe(2);
    const items = [...view.container.querySelectorAll<HTMLElement>('.v2-studio-scene-list li')];
    expect(items.map((li) => li.dataset.scene)).toEqual(expected.map((s) => s.id));
    expect(expected.map((s) => s.id)).toEqual(doc.frames.filter((f) => f.lesson === 'creative').map((f) => f.id));
    expect(scenes(view)[0].getAttribute('aria-label')).toContain('60 s requested, plays 60 s');
    expect(scenes(view)[1].getAttribute('aria-label')).not.toContain('requested');
    expect(expected[0].effective).toBeGreaterThanOrEqual(60);
  });
  it('without durations, format 2 plays exactly the film of its format-1 original (preview = export source)', async () => {
    const one = docOf(CREATIVE), doc = two(one), f1 = filmOf(one, 'creative')!, f2 = filmOf(doc, 'creative')!;
    expect(f2.duration).toBe(f1.duration);
    expect(f2.shots.map((s) => [s.at, s.rect])).toEqual(f1.shots.map((s) => [s.at, s.rect]));
    const view = await open(doc);
    expect(time(view)).toContain(`/ ${Math.floor(f1.duration / 60)}:`);
    expect(serializeAnyCanvasDocument(session.doc)).toBe(serializeAnyCanvasDocument(doc)); // opening never changes the document
  });
});

describe('UI-20 focus layout', () => {
  it('starts with the storyboard and inspector closed; they open one at a time and close for another panel', async () => {
    const view = await open(docOf(CREATIVE));
    const board = () => view.queryByRole('region', { name: 'Storyboard' });
    const inspector = () => view.queryByRole('region', { name: 'Inspector' });
    expect(board()).toBeNull();
    expect(inspector()).toBeNull();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Storyboard' })); });
    expect(board()).toBeTruthy();
    expect(view.getByRole('button', { name: 'Storyboard' }).getAttribute('aria-expanded')).toBe('true');
    // a canvas selection opens the inspector and closes the storyboard
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Canvas' })); });
    const el = session.doc.elements.find((e) => e.type === 'text')!;
    await act(async () => { report([el.id]); });
    expect(inspector()).toBeTruthy();
    expect(board()).toBeNull();
    // the storyboard again: the inspector closes, the selection stays
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Storyboard' })); });
    expect(board()).toBeTruthy();
    expect(inspector()).toBeNull();
    // another panel (AI Chat) opens: the storyboard closes
    await act(async () => { announcePanel('chat'); });
    expect(board()).toBeNull();
  });
  it('Escape on the Storyboard rail button closes the storyboard it just opened (Codex PR 69)', async () => {
    const view = await open(docOf(CREATIVE));
    const button = view.getByRole('button', { name: 'Storyboard' });
    await act(async () => { fireEvent.click(button); });
    expect(view.queryByRole('region', { name: 'Storyboard' })).toBeTruthy();
    await act(async () => { fireEvent.keyDown(button, { key: 'Escape' }); });
    expect(view.queryByRole('region', { name: 'Storyboard' })).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});

// V3.03 D1: content drawn by hand, in a story or not, downloads as PNG or PDF
describe('V3.03 D1 drawn content export', () => {
  const box = (id: string, x: number) => ({ id, type: 'rect', x, y: 0, w: 100, h: 60, seed: 1, stroke: '#1e1e1e', fill: 'transparent', width: 2, dash: 'solid', rough: 1, round: true, opacity: 100 });
  const drawing = (): CanvasDocument => ({ format: 1, elements: [box('a', 0), box('b', 300)] as never, frames: [], lessons: [] });
  const exportOpen = async (view: RenderResult) => { await act(async () => { fireEvent.click(view.getByTitle('Export')); }); };
  it('a board with no story exports the whole canvas as PNG or PDF, never MP4', async () => {
    const view = await open(drawing());
    expect((view.getByTitle('Export') as HTMLButtonElement).disabled).toBe(false);
    await exportOpen(view);
    expect(view.getByText('Export drawing')).toBeTruthy();
    expect(view.queryByText('MP4')).toBeNull();
    expect(view.queryByText('Story')).toBeNull();
    await act(async () => { fireEvent.click(view.getByText('PDF')); });
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    const [source, ask] = mockRun.mock.calls[0];
    expect(ask).toMatchObject({ kind: 'pdf', captions: false });
    const film = source.film();
    expect(film.els.map((e: { id: string }) => e.id)).toEqual(['a', 'b']);
    expect(film.pages).toHaveLength(1);
  });
  it('an empty board has nothing to export', async () => {
    const view = await open({ format: 1, elements: [], frames: [], lessons: [] });
    expect((view.getByTitle('Export') as HTMLButtonElement).disabled).toBe(true);
  });
  it('a selection exports only what was selected; Story stays one choice away', async () => {
    const view = await open(docOf(CREATIVE));
    const id = session.doc.elements[0].id;
    await act(async () => { report([id]); });
    await exportOpen(view);
    expect(view.getByText('1 selected object')).toBeTruthy();
    await act(async () => { fireEvent.click(view.getByText('Export', { selector: 'button.primary' })); });
    expect(mockRun.mock.calls[0][1]).toMatchObject({ kind: 'png' });
    expect(mockRun.mock.calls[0][0].film().els.map((e: { id: string }) => e.id)).toEqual([id]);
    await act(async () => { fireEvent.click(view.getByText('Story')); });
    expect(view.getByText('Export story')).toBeTruthy();
    expect(view.getByText('MP4')).toBeTruthy();
  });
});
