'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { MAX_SIDE, canExport, drawFilm, drawPage, motionAllowed, webExporter, type BoardApi } from '@nx-learning/canvas-web';
import { drawnFilm, filmOf, sceneIndexAt, scenesOf, storiesOf, type AnyCanvasDocument, type CanvasElement, type CanvasSession, type DrawnLesson, type ExportAsk, type ExportFile, type Film, type Font, type Pen, type SceneInfo } from '@nx-learning/canvas-core';
import { EDIT_TEXT, EditBanner, EditPanel, SceneMenu, useStudioEdit, type PlanEdit } from './studio-edit';
import { announcePanel, useOtherPanel } from './workspace-shell';
import Characters from './characters';
import { Segmented, Select, type UicChange } from './uic';
import './creator-studio.css';

/**
 * C2b Creator Studio (c2b-studio-ui.spec.md, UI-15 V01): one story at a time around the existing canvas. Everything shown
 * is derived from the session's in-memory CanvasDocument (`scenesOf`) on every change; the Studio's own state (story,
 * playhead, view, aspect, open panels) is never saved. Preview and export draw with the engine's `drawFilm`; playback,
 * seeking and export read the document and never write it. Restyling goes through the Whiteboard (one undo entry, autosave).
 */
export const STUDIO_TEXT = {
  emptyTitle: 'No story yet',
  drawingTitle: 'Canvas drawing',
  drawingNote: 'Everything shown at once, cropped to the drawing.',
  drawingLarge: 'This drawing is large, so the picture is made smaller to fit 8192 px.',
  emptyWriter: 'Create a visual story from an idea or a chat answer. It appears here as scenes you can play and restyle.',
  emptyViewer: 'No story has been created in this project yet.',
  pickHint: 'Select an object in Canvas view to restyle it.',
  textHint: 'Double-click text on the canvas to edit it.',
  aspectNote: 'Preview and export shape only. The story itself is not changed.',
  mp4Unavailable: 'MP4 needs a browser that can encode H.264 video. PNG and PDF are available.',
  cancelled: 'Export cancelled. Nothing was downloaded.',
};
type Aspect = '16:9' | '9:16' | '1:1';
const RATIO: Record<Aspect, [number, number]> = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1] };
const ASPECTS = Object.keys(RATIO) as Aspect[];
const RES = 1080, FPS = 30;
const even = (n: number) => Math.round(n / 2) * 2;
/** Export size for a shape: 1080 px on the short side (the chat's default). */
export const sizeOf = (a: Aspect) => { const [x, y] = RATIO[a]; return x >= y ? { width: even((RES * x) / y), height: RES } : { width: RES, height: even((RES * y) / x) }; };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const two = (n: number) => String(n + 1).padStart(2, '0');
/** C2a §7.5: a requested duration is shown beside what the scene really plays (effective = max(derived, requested); 0: never shown). */
const timing = (s: SceneInfo) => s.requestedMs === undefined ? '' : ` · ${s.requestedMs / 1000} s requested, ${s.effective === 0 ? 'not shown' : `plays ${Math.round(s.effective * 10) / 10} s`}`;
/** The shape that suits a story page best (the preview's default). */
const aspectOf = (f?: { w: number; h: number }): Aspect => (!f ? '16:9' : f.w / f.h >= 1.2 ? '16:9' : f.w / f.h <= 0.84 ? '9:16' : '1:1');
// ponytail: one Path2D per distinct icon path for the Studio's lifetime, the same cache the exporter and board keep
const penOf = (fonts: Record<Font, string>): Pen => { const paths = new Map<string, Path2D>(); return { fonts, path: (d) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; } }; };
const refuse = (async () => { throw new Error('The Studio export makes no network call'); }) as unknown as typeof fetch;
const KIND: Record<string, string> = { text: 'Text', rect: 'Box', ellipse: 'Ellipse', diamond: 'Diamond', arrow: 'Arrow', line: 'Line', note: 'Note', table: 'Table', path: 'Picture', draw: 'Drawing', node: 'Component', anim: 'Animation' };

/** What the inspector says about the selection: its name, type and scene (derived from the document, never stored). */
export function selectionOf(doc: AnyCanvasDocument, ids: string[]): { name: string; kind: string; scene: string; story?: string } | null {
  const els = ids.flatMap((id) => doc.elements.find((e) => e.id === id) ?? []);
  if (!els.length) return null;
  const e: CanvasElement = els.find((x) => x.type === 'text') ?? els[0], key = e.of?.[0];
  const words = (e.text ?? '').trim().split('\n')[0];
  const name = els.length > 1 ? `${els.length} objects` : words ? (words.length > 40 ? `${words.slice(0, 39)}…` : words) : KIND[e.type] ?? e.type;
  const scenes = key ? scenesOf(doc, key) : [], cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  const s = scenes.find(({ frame: f }) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
  return { name, kind: els.length > 1 ? 'Selection' : KIND[e.type] ?? e.type, scene: s ? `Scene ${two(s.index)} · ${s.title}` : 'Not in a story', story: key };
}

interface Props {
  session: CanvasSession;
  fonts: Record<Font, string>;
  /** Owner/Editor with a writable canvas: the Canvas view and the inspector controls. */
  writable: boolean;
  /** The workspace's export dialog is open (it lives above the Studio so a reload keeps it: NB3). */
  exporting: boolean;
  /** Open the export dialog for this snapshot of a story. */
  onExport: (job: ExportJob) => void;
  board: RefObject<BoardApi | null>;
  /** The existing Whiteboard, given where its properties go and how to report the selection. */
  canvas: (inspect: { inspector: HTMLElement | null; onSelection: (ids: string[]) => void }) => ReactNode;
  header?: { title: HTMLElement | null; start: HTMLElement | null; end: HTMLElement | null; bar?: HTMLElement | null };
  history?: ReactNode;
  /** Save, conflict and access notices of the workspace. */
  notices?: ReactNode;
  /** The board's saved / view-only line. */
  line: string;
  extras?: ReactNode;
  onNewStory?: () => void;
  /** C3.5: asks the tutor for an edit plan (Owner/Editor on a writable canvas only); absent, no AI edit command is shown. */
  planEdit?: PlanEdit;
  /** V3.05: the tutor service, for characters described in words; absent, that box is not shown. */
  tutor?: typeof fetch;
}

export default function CreatorStudio({ session, fonts, writable, exporting, onExport, board, canvas, header, history, notices, line, extras, onNewStory, planEdit, tutor }: Props) {
  const doc = session.doc;
  const stories = useMemo(() => storiesOf(doc), [doc]);
  const counts = useMemo(() => new Map(stories.map((s) => [s.key, scenesOf(doc, s.key).length])), [doc, stories]);
  const sceneCount = (k: string) => { const n = counts.get(k) ?? 0; return `${n} ${n === 1 ? 'scene' : 'scenes'}`; };
  const [picked, setPicked] = useState<string>();
  const key = stories.some((s) => s.key === picked) ? picked : stories.at(-1)?.key; // a removed story falls back to the latest
  const latest = stories.at(-1)?.key;
  const seenLatest = useRef(latest);
  useEffect(() => { if (latest !== seenLatest.current) { seenLatest.current = latest; if (latest) { setPicked(latest); setView((v) => (v === 'characters' ? 'preview' : v)); } } }, [latest]); // a new story lands: show it
  const baseFilm = useMemo(() => (key ? filmOf(doc, key) : undefined), [doc, key]);
  const baseScenes = useMemo(() => (key ? scenesOf(doc, key, baseFilm) : []), [doc, key, baseFilm]);
  const story = stories.find((s) => s.key === key);

  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [still, setStill] = useState(true); // a story at rest shows its whole scene (as on the phone), until play or scrub
  const [view, setView] = useState<'preview' | 'canvas' | 'characters'>('preview');
  const [aspect, setAspect] = useState<Aspect>(() => aspectOf(baseScenes[0]?.frame));
  const [captions, setCaptions] = useState(true);
  const [drawer, setDrawer] = useState<'scenes' | 'inspector' | null>(null);
  // UI-20: the storyboard and the inspector are panels like Projects, AI Chat and History: closed at first, one at a time
  const [boardOpen, setBoardOpen] = useState(false);
  const [inspectorOff, setInspectorOff] = useState(false);
  useOtherPanel(['storyboard', 'inspector'], () => { setBoardOpen(false); setInspectorOff(true); setDrawer(null); });
  const [menu, setMenu] = useState<string | null>(null);
  const exportButton = useRef<HTMLButtonElement>(null);
  const wasExporting = useRef(false);
  // the modal made the header inert while open: focus goes back to Export once it has closed
  useEffect(() => { if (wasExporting.current && !exporting) exportButton.current?.focus(); wasExporting.current = !!exporting; }, [exporting]);
  const [selection, setSelection] = useState<string[]>([]);
  // C3.5: one AI edit state for the Studio; while a stage is open the preview shows its result (After) or the document (Before)
  const edit = useStudioEdit({ session, storyKey: key, scenes: baseScenes, current: baseScenes[sceneIndexAt(baseScenes, t)]?.id, selection, planEdit: writable ? planEdit : undefined });
  const shown = edit.staged && edit.view === 'after' && edit.stage !== 'applying' ? edit.staged.preview : doc;
  const film = useMemo(() => (shown === doc ? baseFilm : key ? filmOf(shown, key) : undefined), [shown, doc, baseFilm, key]);
  const scenes = useMemo(() => (shown === doc ? baseScenes : key ? scenesOf(shown, key, film) : []), [shown, doc, baseScenes, key, film]);
  const root = useRef<HTMLDivElement>(null), layout = useLayout(root);
  useEffect(() => { if (edit.stage === 'none') return; setMenu(null); setView('preview'); }, [edit.stage]); // the preview is what the stage shows
  const [inspectorEl, setInspectorEl] = useState<HTMLElement | null>(null);
  const [sheetEl, setSheetEl] = useState<HTMLElement | null>(null);
  const pen = useMemo(() => penOf(fonts), [fonts]);
  const [fontsReady, setFontsReady] = useState(0);
  // Canvas-only fonts load only when asked (as the Whiteboard does): until then the preview and thumbnails draw fallbacks,
  // so they are drawn again once every family is in, matching the export (S2)
  useEffect(() => {
    let on = true;
    const fs = typeof document === 'undefined' ? undefined : document.fonts;
    if (!fs?.load) return;
    void Promise.all(Object.values(fonts).flatMap((f) => [`400 30px ${f}`, `700 30px ${f}`].map((x) => fs.load(x)))).catch(() => undefined).finally(() => { if (on) setFontsReady((n) => n + 1); });
    return () => { on = false; };
  }, [fonts]);

  const tNow = useRef(t); tNow.current = t;
  const duration = film?.duration ?? 0;
  // A new story starts at 0 in its own shape; any document change stops playback (the film it played is obsolete)
  useEffect(() => { setPlaying(false); setT(0); setStill(true); setAspect(aspectOf(scenes[0]?.frame)); }, [key]);
  useEffect(() => { setPlaying(false); setT((x) => Math.min(x, film?.duration ?? 0)); }, [film]);
  useEffect(() => {
    if (!playing || !film) return;
    let raf = 0;
    const t0 = performance.now() - tNow.current * 1000;
    const tick = () => { const now = (performance.now() - t0) / 1000; if (now >= film.duration) { setT(film.duration); setPlaying(false); return; } setT(now); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, film]);

  const busy = session.busy; // creating a story, Play on canvas or a chat export: the board shows it
  const showCanvas = (view === 'canvas' && writable) || busy;
  const canCharacters = writable || !!doc.characters?.length, showCharacters = view === 'characters' && canCharacters && !showCanvas;
  const current = sceneIndexAt(scenes, t), currentId = scenes[current]?.id; // C2a: a scene is its frame id; index is position only
  const rest = still && !playing ? scenes[current] : undefined, drawn = rest ? Math.max(t, rest.start, rest.end - 0.05) : t;
  const seek = (to: number) => { setPlaying(false); setStill(false); setT(Math.max(0, Math.min(duration, to))); };
  const toggle = () => { if (!film) return; setStill(false); if (playing) setPlaying(false); else { if (t >= duration - 0.05) setT(0); setPlaying(true); } };
  // V3.01 LI-8: the scene switcher crossfades the stage over dur-standard; the board takes one camera tween instead
  const goTo = (s: SceneInfo) => { seek(s.start); setStill(true); const stage = document.querySelector('.v2-studio-stage canvas');
    if (!showCanvas && stage && motionAllowed()) stage.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
    if (showCanvas) board.current?.frame(s.frame); setDrawer((d) => (d === 'scenes' ? null : d)); };
  const chooseStory = (next: string) => { board.current?.select([]); setPicked(next); };
  const onSelection = (ids: string[]) => {
    setSelection(ids);
    if (ids.length) { setInspectorOff(false); setBoardOpen(false); announcePanel('inspector'); } // a selection opens the inspector
    const k = ids.map((id) => doc.elements.find((e) => e.id === id)?.of?.[0]).find(Boolean);
    if (k && k !== key && stories.some((s) => s.key === k)) setPicked(k); // an object of another story: show that story
  };
  const showView = (v: typeof view) => { setView(v); setPlaying(false); if (v === 'characters') { setBoardOpen(false); setDrawer(null); } };
  useEffect(() => { if (showCanvas && scenes[current]) board.current?.frame(scenes[current].frame); }, [showCanvas]);

  const selected = selectionOf(doc, selection);
  const editing = writable && !!story && !!planEdit && edit.format2, // a story in the older format cannot be edited by AI: no box that does nothing
    locked = writable && edit.stage !== 'none';
  const insertAfter = (s: SceneInfo) => {
    edit.setChoice('story');
    const text = `Add a scene after scene ${s.index + 1} titled ""`;
    edit.setInstruction(text);
    setDrawer(null);
    setTimeout(() => { const f = edit.input.current; if (f) { f.focus(); f.setSelectionRange(text.length - 1, text.length - 1); } }, 0);
  };
  const panel = (compact = false) => <EditPanel edit={edit} compact={compact} selectionName={selected?.name} />;
  const summary = selected ? <div className="v2-studio-sel"><b>{selected.name}</b><span>{selected.kind} · {selected.scene}</span></div> : null;
  const inspectorBody = <>
    {locked && <p className="v2-studio-note v2-studio-lock" role="status">{EDIT_TEXT.lock}</p>}
    {!writable ? <p className="v2-studio-note" role="status">View only: you can watch and play stories.</p>
      : !selected ? <><p className="v2-studio-note">{STUDIO_TEXT.pickHint}</p>{!showCanvas && story && <button type="button" className="v2-board-action" onClick={() => showView('canvas')}>Open Canvas view</button>}</>
      : selection.some((id) => doc.elements.find((e) => e.id === id && ['text', 'note', 'rect', 'diamond', 'ellipse'].includes(e.type))) && <p className="v2-studio-note">{STUDIO_TEXT.textHint}</p>}
  </>;
  const storyboard = <ol className="v2-studio-scene-list" aria-label="Scenes">
    {film && scenes.map((s) => <li key={s.id} data-scene={s.id} className={menu === s.id ? 'is-menu' : undefined}>
      <button type="button" className="v2-studio-scene" aria-current={s.id === currentId ? 'true' : undefined} onClick={() => goTo(s)}
        aria-label={`Scene ${two(s.index)}: ${s.title}, ${clock(s.start)} to ${clock(s.end)}${timing(s)}`}>
        <Thumb film={film} index={s.index} pen={pen} redraw={fontsReady} />
        <span><b>{two(s.index)} {s.title}</b><small>{clock(s.start)} – {clock(s.end)}{timing(s)}</small></span>
      </button>
      {editing && edit.format2 && edit.stage === 'none' && <button type="button" className="v2-studio-more" aria-haspopup="menu" aria-expanded={menu === s.id} aria-label={`Scene ${two(s.index)} actions`}
        onClick={() => setMenu((m) => (m === s.id ? null : s.id))}>…</button>}
      {menu === s.id && <SceneMenu edit={edit} scene={s} count={scenes.length} onClose={() => setMenu(null)} onInsert={() => insertAfter(s)} />}
    </li>)}
  </ol>;

  const empty = !story;
  const hasInspector = showCanvas && !!selected && !inspectorOff;
  const toggleBoard = () => {
    if (layout === 'narrow') { if (drawer === 'scenes') setDrawer(null); else { announcePanel('storyboard'); setDrawer('scenes'); } return; }
    if (!boardOpen) { announcePanel('storyboard'); setInspectorOff(true); }
    setBoardOpen(!boardOpen);
  };
  const boardShown = layout === 'narrow' ? drawer === 'scenes' : boardOpen;
  const boardButton = <button type="button" className="v2-rail-btn" title="Storyboard" aria-label="Storyboard" aria-expanded={boardShown} aria-controls="studio-storyboard" onClick={toggleBoard}
    onKeyDown={(event) => { if (event.key === 'Escape' && boardShown) { event.stopPropagation(); toggleBoard(); } }}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="7" height="7" rx="1" /><rect x="14" y="4" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
  </button>;
  // Preview/Canvas and the aspect ratio. With a header bar slot they sit beside the title, so the preview gets the row.
  const views = <>{canCharacters ? <Segmented className="v2-studio-seg" role="group" aria-label="View">
      <button type="button" aria-pressed={!showCanvas && !showCharacters} title="Preview" disabled={busy} onClick={() => showView('preview')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg><span className="nav-label">Preview</span></button>
      {writable && <button type="button" aria-pressed={showCanvas} title="Canvas" onClick={() => showView('canvas')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z M13.5 7l3.5 3.5" /></svg><span className="nav-label">Canvas</span></button>}
      <button type="button" aria-pressed={showCharacters} title="Characters" disabled={busy} onClick={() => showView('characters')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5" /></svg><span className="nav-label">Characters</span></button>
    </Segmented> : <span className="v2-studio-h">Preview</span>}
    {!showCanvas && !showCharacters && !empty && <Segmented className="v2-studio-seg" role="group" aria-label="Aspect ratio" title={STUDIO_TEXT.aspectNote}>
      {ASPECTS.map((a) => <button key={a} type="button" aria-pressed={aspect === a} onClick={() => setAspect(a)}>{a}</button>)}
    </Segmented>}</>;
  return <div ref={root} className={`v2-studio${showCanvas ? ' is-canvas' : ''}${boardOpen ? ' has-board' : ''}${hasInspector ? ' has-inspector' : ''}`}><div className="v2-studio-in">
    {header?.title && stories.length > 0 && !showCharacters && createPortal(<span className="v2-studio-story">
      <Select label="Story" value={key ?? ''} heading={`Stories · ${stories.length}`} disabled={edit.stage !== 'none' || edit.busy.kind === 'planning' || edit.busy.kind === 'settling'} onuic-change={(event: UicChange) => chooseStory(event.detail.value)}>
        {stories.map((s, i) => <option key={s.key} value={s.key} data-meta={sceneCount(s.key)}>{s.title}{stories.filter((o) => o.title === s.title).length > 1 ? ` (${i + 1})` : ''}</option>)}
      </Select>
    </span>, header.title)}
    {header?.start && createPortal(<>{!empty && !showCharacters && boardButton}{history}</>, header.start)}
    {header?.end && !showCharacters && (film || doc.elements.length > 0) && createPortal(<button type="button" className="new-story-toggle v2-studio-export-toggle" title="Export" ref={exportButton} onClick={() => onExport({ session, storyKey: story?.key, title: story?.title ?? STUDIO_TEXT.drawingTitle, fonts, aspect, captions, selection })}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
      <span className="nav-label">Export</span></button>, header.end)}

    <section id="studio-storyboard" className="v2-studio-card v2-studio-scenes" aria-label="Storyboard" hidden={!boardOpen || layout === 'narrow'}
      onKeyDown={(event) => { if (event.key === 'Escape' && !menu) { event.stopPropagation(); setBoardOpen(false); } }}>
      <h2 className="v2-studio-h">Storyboard <span>{film ? `${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'} · ${clock(duration)}` : ''}</span></h2>
      {storyboard}
    </section>

    <section className="v2-studio-card v2-studio-preview" aria-label="Preview">
      {header?.bar ? <>{createPortal(views, header.bar)}{extras}</>
        : <div className="v2-studio-bar">{views}{!header?.start && <>{boardButton}{history}</>}{extras}</div>}
      {notices}
      {writable && <EditBanner edit={edit} before={doc} narrow={layout === 'narrow'} />}
      <div className="v2-studio-canvas" hidden={!showCanvas}>{canvas({ inspector: drawer === 'inspector' ? sheetEl : inspectorEl, onSelection })}</div>
      {showCharacters ? <Characters session={session} writable={writable} exportSlot={header?.end} tutor={tutor} /> : !showCanvas && (empty
        ? <div className="v2-studio-empty"><h2>{STUDIO_TEXT.emptyTitle}</h2><p>{writable ? STUDIO_TEXT.emptyWriter : STUDIO_TEXT.emptyViewer}</p>
            {writable && onNewStory && <button type="button" className="v2-board-action primary" onClick={onNewStory}>New story</button>}</div>
        : film && <Stage film={film} view={edit.staged ? edit.view : undefined} t={drawn} aspect={aspect} captions={captions && !rest} pen={pen} redraw={fontsReady} onKey={(k) => (k === ' ' ? toggle() : seek(t + (k === 'ArrowLeft' ? -1 : 1)))} />)}
      {editing && !showCharacters && <div className="v2-studio-cmdbar">{panel(true)}</div>}
    </section>

    {/* UI-20: no story means nothing to play, so no timeline */}
    {!empty && !showCharacters && <section className="v2-studio-card v2-studio-timeline" aria-label="Timeline">
      <button type="button" className="v2-studio-play" aria-label={playing ? 'Pause' : 'Play'} disabled={!film} onClick={toggle}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">{playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}</svg>
      </button>
      <span className="v2-studio-time" aria-live="off">{clock(t)} / {clock(duration)}</span>
      <div className="v2-studio-track">
        {scenes.filter((s) => s.end > s.start).map((s) => <span key={s.id} className={s.id === currentId ? 'is-current' : undefined} style={{ flexGrow: s.end - s.start }} title={`${two(s.index)} ${s.title}`}>{two(s.index)}</span>)}
        <input type="range" aria-label="Playhead" min={0} max={duration || 1} step={0.05} value={t} disabled={!film} aria-valuetext={`${clock(t)} of ${clock(duration)}`}
          onChange={(event) => seek(Number(event.target.value))}
          onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); seek(t + (event.key === 'ArrowLeft' ? -1 : 1)); } else if (event.key === ' ') { event.preventDefault(); toggle(); } }} />
        <i className="v2-studio-head" style={{ left: `${duration ? (t / duration) * 100 : 0}%` }} aria-hidden="true" />
      </div>
      <button type="button" className="v2-studio-cc" aria-pressed={captions} aria-label="Captions" title="Captions" onClick={() => setCaptions((c) => !c)}>CC</button>
    </section>}

    <section className="v2-studio-card v2-studio-inspector" aria-label="Inspector" hidden={!hasInspector}>
      <div className="v2-studio-insp-row">
        <h2 className="v2-studio-h">Inspector</h2>
        <button type="button" className="v2-studio-x" aria-label="Close inspector" onClick={() => setInspectorOff(true)}>✕</button>
      </div>
      {summary}
      <div className="v2-studio-insp-body">
        {inspectorBody}
        <div ref={setInspectorEl} className={`tutor v2-studio-props${locked ? ' is-locked' : ''}`} />
        <p className="v2-studio-line">{locked ? `${edit.stage === 'applying' ? EDIT_TEXT.applyingHead : EDIT_TEXT.pending} · ` : ''}{line}</p>
      </div>
    </section>

    {/* phones: the inspector is a sheet, offered when something is selected on the canvas */}
    {showCanvas && selected && <div className="v2-studio-drawers">
      <button type="button" className="v2-board-action" onClick={() => { announcePanel('inspector'); setDrawer('inspector'); }}>Inspector</button>
    </div>}
    {drawer && <Sheet title={drawer === 'scenes' ? 'Scenes' : 'Inspector'} onClose={() => setDrawer(null)}>
      {drawer === 'scenes' ? storyboard : <>{summary}{inspectorBody}<div ref={setSheetEl} className={`tutor v2-studio-props${locked ? ' is-locked' : ''}`} /></>}
    </Sheet>}
  </div></div>;
}

/**
 * Where the AI edit command sits (UI-19): the inspector (wide), a command bar under the stage (medium), the Edit sheet
 * (narrow), following the same Studio widths as the CSS container queries. Unmeasured (tests, first paint): wide.
 */
function useLayout(root: RefObject<HTMLElement | null>): 'wide' | 'medium' | 'narrow' {
  const [size, setSize] = useState({ w: 0, short: false });
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setSize({ w: el.clientWidth, short: window.innerHeight <= 560 });
    measure();
    const o = new ResizeObserver(measure); o.observe(el);
    return () => o.disconnect();
  }, []);
  if (!size.w) return 'wide';
  if (size.w < 600 || (size.short && size.w <= 879)) return 'narrow';
  return size.w <= 879 ? 'medium' : 'wide';
}

/** A scene's finished page, drawn by the engine (`drawPage`), about 152 device pixels wide. */
function Thumb({ film, index, pen, redraw }: { film: Film; index: number; pen: Pen; redraw: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d'), p = film.pages[index];
    if (!c || !ctx || !p) return;
    const scale = 152 / p.w;
    c.width = Math.round(p.w * scale); c.height = Math.round(p.h * scale);
    drawPage(ctx, film, index, scale, { pen, watermark: false });
  }, [film, index, pen, redraw]);
  return <canvas ref={ref} className="v2-studio-thumb" aria-hidden="true" />;
}

/** The preview: the film at time t, fitted whole into the chosen shape (the same `drawFilm` the MP4 export draws). */
function Stage({ film, view, t, aspect, captions, pen, redraw, onKey }: { film: Film; view?: 'before' | 'after'; t: number; aspect: Aspect; captions: boolean; pen: Pen; redraw: number; onKey: (key: string) => void }) {
  const box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // The content box: the stage is padded to keep the frame clear of the cards that float over its top.
    const measure = () => { const cs = getComputedStyle(el), px = (v: string) => parseFloat(v) || 0;
      setSize({ w: el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight), h: el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom) }); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(measure); o.observe(el);
    return () => o.disconnect();
  }, []);
  const [x, y] = RATIO[aspect], pad = 16, fit = Math.min((size.w - 2 * pad) / x, (size.h - 2 * pad) / y), w = Math.max(0, Math.floor(fit * x)), h = Math.max(0, Math.floor(fit * y));
  useLayoutEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx || !w || !h) return;
    const dpr = window.devicePixelRatio || 1, pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    drawFilm(ctx, film, t, pw, ph, { pen, captions, watermark: false });
  }, [film, t, w, h, captions, pen, redraw]);
  return <div ref={box} className="v2-studio-stage" tabIndex={0} aria-label="Story preview. Space plays or pauses; arrow keys move one second."
    onKeyDown={(event) => { if (event.key === ' ' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); onKey(event.key); } }}>
    <canvas ref={ref} role="img" aria-label="Story frame" data-view={view} style={{ width: w, height: h }} />
  </div>;
}

/** A bottom sheet (mobile scenes and inspector, tablet inspector). A non-modal <dialog>, so the editor's Escape keeps the AI panel. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { const back = document.activeElement as HTMLElement | null; close.current?.focus(); return () => back?.focus?.(); }, []);
  return <dialog open className="v2-studio-sheet" aria-label={title} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
    <header><h2 className="v2-studio-h">{title}</h2><button ref={close} type="button" className="v2-board-action" aria-label={`Close ${title}`} onClick={onClose}>Close</button></header>
    {children}
  </dialog>;
}

type Run = { kind: 'idle' } | { kind: 'running'; share: number } | { kind: 'done'; file: ExportFile } | { kind: 'cancelled' } | { kind: 'error'; message: string };

/**
 * Export: an immutable snapshot of the chosen story (the document object as it is now: the session replaces it on every
 * change, never mutates it) drawn by the existing `webExporter`. Nothing is written to the document and no network call is
 * made (no voice: silent, reading-pace timing, as the preview).
 */
/** What the export dialog is opened with: fixed when it opens (the story it was opened for, the preview's aspect and captions). */
export type ExportJob = { session: CanvasSession; storyKey?: string; title: string; fonts: Record<Font, string>; aspect: Aspect; captions: boolean; selection: string[] };
/** V3.03 D1: what is exported: the story, or content drawn on the canvas (all of it, or what was selected when the dialog opened). */
type What = 'story' | 'canvas' | 'selection';

/**
 * NB3 (developer decision 2026-12-13): the dialog is rendered by the workspace, above the canvas loader. A downgrade to
 * Viewer (Viewers may export) or a newer canvas reloads the board but keeps a running export; closing the workspace (access
 * revoked: the editor shows the access card) unmounts it, which aborts the run and releases its file.
 */
export function ExportDialog({ session, storyKey, title, fonts, aspect: initial, captions: withCaptions, selection, onClose }: ExportJob & { onClose: () => void }) {
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion); // the story can be removed while open
  const ref = useRef<HTMLDialogElement>(null);
  const run = useMemo(() => webExporter(fonts, '', refuse), [fonts]);
  const [what, setWhat] = useState<What>(selection.length ? 'selection' : storyKey ? 'story' : 'canvas');
  const drawn = what !== 'story', ids = what === 'selection' ? selection : undefined, name = drawn ? STUDIO_TEXT.drawingTitle : title;
  const [kind, setKind] = useState<'mp4' | 'png' | 'pdf'>(drawn ? 'png' : 'mp4');
  const [aspect, setAspect] = useState<Aspect>(initial);
  const [captions, setCaptions] = useState(withCaptions);
  const [watermark, setWatermark] = useState(true);
  const [mp4, setMp4] = useState<boolean | null>(null);
  const [state, setState] = useState<Run>({ kind: 'idle' });
  const abort = useRef<AbortController | null>(null), url = useRef<string | null>(null);
  const size = sizeOf(aspect);
  useEffect(() => { const d = ref.current; if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); } }, []);
  useEffect(() => { let on = true; setMp4(null); void Promise.resolve(canExport(size.width, size.height)).then((ok) => { if (on) setMp4(!!ok); }, () => { if (on) setMp4(false); }); return () => { on = false; }; }, [size.width, size.height]);
  useEffect(() => { if ((mp4 === false || drawn) && kind === 'mp4') setKind('png'); }, [mp4, kind, drawn]); // a drawing has no timeline: no MP4
  const forget = () => { if (url.current) URL.revokeObjectURL(url.current); url.current = null; };
  const finish = () => { abort.current?.abort(); forget(); onClose(); };
  useEffect(() => () => { abort.current?.abort(); forget(); }, []);
  // a finished file belongs to the options it was made with: change one and Export comes back (a PDF asked for never downloads the PNG)
  useEffect(() => { setState((s) => { if (s.kind !== 'done') return s; forget(); return { kind: 'idle' }; }); }, [kind, aspect, captions, watermark, what]);

  const start = async () => {
    forget();
    const doc = session.doc, key = storyKey; // the snapshot: later edits or story switches make new documents, not this one
    const source: DrawnLesson = drawn ? { title: name, film: () => drawnFilm(doc, name, ids) as Film } : { title, film: (speech) => filmOf(doc, key as string, speech) as Film };
    const ask: ExportAsk = { kind, ...size, fps: FPS, quality: 'high', captions: kind === 'mp4' && captions, watermark, ratio: RATIO[aspect], res: RES };
    const controller = (abort.current = new AbortController());
    setState({ kind: 'running', share: 0 });
    try {
      const { file } = await run(source, ask, (share) => { if (!controller.signal.aborted) setState({ kind: 'running', share }); }, controller.signal);
      if (controller.signal.aborted || abort.current !== controller) { URL.revokeObjectURL(file.url); return; } // cancelled or replaced: nothing is offered
      forget(); url.current = file.url;
      setState({ kind: 'done', file });
    } catch (error) {
      if (abort.current !== controller) return; // a later run owns the dialog's state
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) setState({ kind: 'cancelled' });
      else setState({ kind: 'error', message: error instanceof Error ? error.message : 'The export failed.' });
    }
  };
  const cancel = () => { abort.current?.abort(); setState({ kind: 'cancelled' }); };
  const running = state.kind === 'running';
  // undefined once the story, or everything selected, is removed
  const film = useMemo(() => (drawn ? drawnFilm(session.doc, name, ids) : storyKey ? filmOf(session.doc, storyKey) : undefined), [session.doc, storyKey, drawn, name, ids]);
  const large = drawn && !!film && Math.max(film.pages[0].w, film.pages[0].h) * 2 > MAX_SIDE;
  const frames = Math.ceil((film?.duration ?? 0) * FPS);
  const seg = <T extends string>(label: string, value: T, options: [T, string][], pick: (v: T) => void) => <div className="v2-studio-field"><span>{label}</span>
    <Segmented className="v2-studio-seg" role="group" aria-label={label}>{options.map(([v, text]) => <button key={v} type="button" aria-pressed={value === v} disabled={running} onClick={() => pick(v)}>{text}</button>)}</Segmented></div>;
  const onOff = (label: string, on: boolean, set: (v: boolean) => void, disabled = false) => <div className="v2-studio-field"><span>{label}</span>
    <Segmented className="v2-studio-seg" role="group" aria-label={label}>{([[true, 'On'], [false, 'Off']] as const).map(([v, text]) => <button key={text} type="button" aria-pressed={on === v} disabled={running || disabled} onClick={() => set(v)}>{text}</button>)}</Segmented></div>;

  return <dialog ref={ref} className="v2-studio-export" aria-labelledby="studio-export-title" onCancel={(event) => { event.preventDefault(); finish(); }}>
    <h2 id="studio-export-title">{drawn ? 'Export drawing' : 'Export story'}</h2>
    <p className="v2-studio-note">{drawn ? (what === 'selection' ? `${selection.length} selected ${selection.length === 1 ? 'object' : 'objects'}` : 'The whole canvas') : title}</p>
    {(storyKey || selection.length > 0) && seg('Export', what, [...(storyKey ? [['story', 'Story'] as [What, string]] : []), ['canvas', 'Whole canvas'], ...(selection.length ? [['selection', 'Selection'] as [What, string]] : [])], setWhat)}
    {seg('Format', kind, [...(mp4 && !drawn ? [['mp4', 'MP4'] as ['mp4', string]] : []), ['png', 'PNG'], ['pdf', 'PDF']], setKind)}
    {mp4 === false && !drawn && <p className="v2-studio-note" role="status">{STUDIO_TEXT.mp4Unavailable}</p>}
    {drawn ? <p className="v2-studio-note">{STUDIO_TEXT.drawingNote}{large ? ` ${STUDIO_TEXT.drawingLarge}` : ''}</p> : <>
      {seg('Aspect', aspect, ASPECTS.map((a) => [a, a]), setAspect)}
      <p className="v2-studio-note">{kind === 'mp4' ? `${size.width} × ${size.height}, ${FPS} fps, no voice. ` : 'Each scene as a finished page. '}{STUDIO_TEXT.aspectNote}</p>
      {onOff('Captions', captions, setCaptions, kind !== 'mp4')}</>}
    {onOff('Watermark', watermark, setWatermark)}
    <div className="v2-studio-progress" role="status" aria-live="polite">
      {state.kind === 'running' && <><span>{kind === 'mp4' ? `Exporting · frame ${Math.min(frames, Math.round(state.share * frames))} of ${frames}` : 'Exporting…'}</span><progress max={1} value={state.share} /></>}
      {state.kind === 'done' && <span>Your {state.file.kind.toUpperCase()} is ready: {state.file.details.join(' · ')}</span>}
      {state.kind === 'cancelled' && <span>{STUDIO_TEXT.cancelled}</span>}
      {state.kind === 'error' && <span role="alert">Export failed: {state.message}</span>}
    </div>
    <div className="v2-board-actions">
      {running ? <button type="button" className="v2-board-action" onClick={cancel}>Cancel</button> : <button type="button" className="v2-board-action" onClick={finish}>Close</button>}
      {state.kind === 'done'
        ? <a className="v2-board-action primary" href={state.file.url} download={state.file.name}>Download</a>
        : <button type="button" className="v2-board-action primary" disabled={running || !film || mp4 === null && kind === 'mp4'} onClick={() => void start()}>{running ? 'Exporting…' : 'Export'}</button>}
    </div>
  </dialog>;
}
