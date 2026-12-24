'use client';
import { useEffect, useRef, useState, type ElementType, type FormEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { CHARACTER_CAST, CHARACTER_FEELINGS, CHARACTER_LIMITS, CHARACTER_PARTS, CHARACTER_PLACES, CHARACTER_SWATCHES, applyAsked, askCharacter, characterCode, characterFileName, characterPage, isLayered, madeText, mixCharacters, newCharacterId, placeColour, placeOf, placeTitle, type CanvasSession, type Character, type CharacterAsked, type CharacterIdea, type CharacterLook, type CharacterPlace } from '@nx-learning/canvas-core';
import { shrinkImage } from '@nx-learning/canvas-web';
import { Segmented, Select, type UicChange } from './uic';
import './characters.css';

/**
 * Interactive characters, stage 1 (UI-27 V03): pick one, change her parts, try her with a sound, export her as code. She is
 * saved in the project's canvas document (names of parts and colours), so save, history and access are the canvas's own.
 * Stage 2: she can also be described in words (or a picture, once that is switched on), and changed in words: an AI picks
 * from the same parts, on the tutor service, a limited number of times a month.
 * The drawing and the movement are one plain file, public/characters/archloom-character.js: the export is that same file.
 */
const ENGINE = '/characters/archloom-character.js';
type Actor = HTMLElement & { emotion: string; state: string; play: (sound: File) => Promise<void>; stop: () => void };
const Her = 'archloom-character' as ElementType;
let engine: Promise<void> | undefined;
const loadEngine = () => (engine ??= customElements.get('archloom-character') ? Promise.resolve() : new Promise<void>((ok, no) => {
  const s = document.createElement('script');
  s.src = ENGINE; s.onload = () => ok(); s.onerror = () => { engine = undefined; s.remove(); no(new Error('engine')); };
  document.head.append(s);
}));

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const EDIT_CSS = ':host([data-edit]) :is(#hairF,#feat){pointer-events:auto}:host([data-edit]) :is(#hairB,#hairF,#face,#feat,#body,.hit,[data-v^=extra-],[data-v=pose-sign]){cursor:pointer}.lit{filter:drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 5px #7aa5ff)}';
/** The part under the pointer, read through her open shadow root. */
function partAt(event: Event): CharacterPlace | null {
  for (const n of event.composedPath()) {
    if (!(n instanceof Element) || n.localName === 'archloom-character') return null;
    const place = placeOf(n.id, n.getAttribute('data-v') ?? '');
    if (place) return place;
  }
  return null;
}

const Icon = ({ d }: { d: string }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const UNDO = 'M4 9h10a6 6 0 0 1 0 12h-3M4 9l5-5M4 9l5 5', REDO = 'M20 9H10a6 6 0 0 0 0 12h3M20 9l-5-5M20 9l-5 5';

/** A picture of her with one part changed: drawn once, never moving. */
function Still({ look, box }: { look: CharacterLook; box?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (box) ref.current?.shadowRoot?.querySelector('svg')?.setAttribute('viewBox', box); }, [box]);
  return <span className="v2-ch-still" aria-hidden="true"><Her ref={ref} still="" plain="" look={JSON.stringify(look)} /></span>;
}

/** The browser's colour picker, reported once when it closes: React's onChange would make an undo step for every shade passed. */
function AnyColour({ value, onPick }: { value: string; onPick: (hex: string) => void }) {
  const ref = useRef<HTMLInputElement>(null), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => { const el = ref.current, on = () => el && pick.current(el.value); el?.addEventListener('change', on); return () => el?.removeEventListener('change', on); }, []);
  useEffect(() => { if (ref.current) ref.current.value = value; }, [value]);
  return <label className="v2-ch-any" title="Any colour"><Icon d="M12 5v14M5 12h14" /><input ref={ref} type="color" aria-label="Any colour" defaultValue={value} /></label>;
}

/** A short text saved when it is left or Enter is pressed; emptied, it goes back to what it was. */
function Words({ label, value, max, onSave, hideLabel }: { label: string; value: string; max: number; onSave: (text: string) => void; hideLabel?: boolean }) {
  return <label className="v2-ch-words"><span className={hideLabel ? 'v2-ch-sr' : undefined}>{label}</span>
    <input key={value} defaultValue={value} maxLength={max} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={(e) => { const t = e.currentTarget.value.trim(); if (t && t !== value) onSave(t); else e.currentTarget.value = value; }} /></label>;
}

const PICTURES = process.env.NEXT_PUBLIC_CHARACTER_PICTURES === 'on'; // the tutor service refuses them too, unless it is switched on there
/** Words (and a picture) to the AI. onDone returns what to say under the box. */
function Ask({ tutor, label, hint, button, from, pictures, onDone }: { tutor: typeof fetch; label: string; hint: string; button: string; from?: Omit<Character, 'id'>; pictures?: boolean; onDone: (asked: CharacterAsked, sent?: Omit<Character, 'id'>) => string }) {
  const [words, setWords] = useState(''), [picture, setPicture] = useState<string>();
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const done = useRef(onDone), running = useRef<AbortController>(undefined);
  done.current = onDone;
  useEffect(() => () => running.current?.abort(), []);
  const ask = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || (!words.trim() && !picture)) return;
    const mine = running.current = new AbortController();
    setBusy(true); setNote({ text: picture ? 'Looking at the picture…' : 'Choosing her parts…' });
    try {
      const got = await askCharacter(tutor, { words, picture, from }, mine.signal);
      if (mine.signal.aborted) return;
      if ('error' in got) setNote({ bad: true, text: got.error });
      else { const text = done.current(got, from); setNote({ text }); setWords(''); setPicture(undefined); }
    } catch { /* stopped: this screen was left */ }
    finally { if (!mine.signal.aborted) setBusy(false); }
  };
  const add = async (file?: File) => { if (file) try { setPicture(await shrinkImage(file, 1024)); setNote(null); } catch { setNote({ bad: true, text: 'That picture could not be opened.' }); } };
  return <form className="v2-ch-ask" onSubmit={(e) => void ask(e)}>
    <div>
      {pictures && <label className="v2-ch-icon v2-ch-file" title="Add a picture"><Icon d="M12 5v14M5 12h14" /><input type="file" accept="image/*" aria-label="Add a picture" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void add(f); }} /></label>}
      {picture && <button type="button" className="v2-ch-pic" aria-label="Remove the picture" title="Remove the picture" disabled={busy} onClick={() => setPicture(undefined)}><img src={picture} alt="" /></button>}
      <input aria-label={label} placeholder={hint} value={words} maxLength={500} readOnly={busy} onChange={(e) => setWords(e.target.value)} />
      <button type="submit" className="v2-board-action primary" disabled={busy || (!words.trim() && !picture)}>{busy ? 'Working…' : button}</button>
    </div>
    <p role={note?.bad ? 'alert' : 'status'} className={note?.bad ? 'is-bad' : undefined}>{note?.text}</p>
  </form>;
}

export default function Characters({ session, writable, exportSlot, tutor }: { session: CanvasSession; writable: boolean; /** the header's Export place */ exportSlot?: HTMLElement | null; /** absent: no AI, everything else works */ tutor?: typeof fetch }) {
  const [engineState, setEngineState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const load = () => { setEngineState('loading'); loadEngine().then(() => setEngineState('ready'), () => setEngineState('failed')); };
  useEffect(load, []);
  const all = session.characters, can = writable && !session.editLocked;
  const [picked, setPicked] = useState<string>();
  const c = all.find((x) => x.id === picked) ?? all.at(-1);
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);

  const add = ({ name, bg, look }: CharacterIdea) => {
    const id = newCharacterId();
    if (session.setCharacters([...all, { id, name, bg, look }])) { setPicked(id); setAdding(false); }
  };
  const change = (next: Character) => session.setCharacters(all.map((x) => (x.id === next.id ? next : x)));

  if (engineState !== 'ready') return <div className="v2-ch v2-ch-empty" role="status">{engineState === 'loading' ? <p>Loading characters…</p>
    : <><p>Characters could not be loaded. Check your connection and try again.</p><button type="button" className="v2-board-action" onClick={load}>Try again</button></>}</div>;
  if (!c || (adding && can)) return can ? <Ideas tutor={tutor} onUse={add} onCancel={c && (() => setAdding(false))} undo={!c && session.canUndoCharacters ? () => session.undo() : undefined} />
    : <div className="v2-ch v2-ch-empty"><p>No characters have been made in this project yet.</p></div>;
  return <>
    {exportSlot && createPortal(<button ref={exportButton} type="button" className="new-story-toggle v2-studio-export-toggle" title="Export character" onClick={() => setExporting(true)}>
      <Icon d="M12 4v11M7 10l5 5 5-5M5 20h14" /><span className="nav-label">Export</span></button>, exportSlot)}
    <Editor key={c.id} tutor={tutor} c={c} can={can} change={change} bar={<>
      {all.length > 1 && <Select label="Character" value={c.id} heading={`Characters · ${all.length}`} onuic-change={(e: UicChange) => setPicked(e.detail.value)}>{all.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}
      {can && <><button type="button" className="v2-board-action" disabled={all.length >= CHARACTER_LIMITS.count} onClick={() => setAdding(true)}>New character</button>
        <button type="button" className="v2-ch-icon" aria-label="Undo" title="Undo" disabled={!session.canUndoCharacters} onClick={() => session.undo()}><Icon d={UNDO} /></button>
        <button type="button" className="v2-ch-icon" aria-label="Redo" title="Redo" disabled={!session.canRedoCharacters} onClick={() => session.redo()}><Icon d={REDO} /></button>
        <button type="button" className="v2-ch-icon" aria-label={`Delete ${c.name}`} title="Delete (Undo brings her back)" onClick={() => session.setCharacters(all.filter((x) => x.id !== c.id))}><Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></button></>}
    </>} />
    {exporting && <CharacterExport c={c} onClose={() => { setExporting(false); exportButton.current?.focus(); }} />}
  </>;
}

/** Three to choose from, already moving. "Show three more" mixes the parts; it asks no AI. */
function Ideas({ tutor, onUse, onCancel, undo }: { tutor?: typeof fetch; onUse: (idea: CharacterIdea) => void; onCancel?: () => void; undo?: () => void }) {
  const [three, setThree] = useState<readonly CharacterIdea[]>(CHARACTER_CAST);
  const [made, setMade] = useState<CharacterIdea>();
  return <div className="v2-ch v2-ch-ideas"><div>
    <h2>{tutor ? 'Describe a character, or pick one' : 'Pick a character'}</h2>
    <p>They already move, react and speak. You can change every part afterwards.</p>
    {tutor && <Ask tutor={tutor} label="Describe a character" hint="A doctor with a grey bun and round glasses" button="Create" pictures={PICTURES}
      onDone={(asked) => { setMade(asked.character); return madeText(asked); }} />}
    <ul>{(made ? [made, ...three.slice(0, 2)] : three).map((i) => <li key={i.name + i.say} className={i === made ? 'is-made' : undefined}>
      <div className="v2-ch-card" style={{ background: i.bg }}><Her plain="" look={JSON.stringify(i.look)} /></div>
      <h3>{i.name}</h3><p>{i.say}</p>
      <button type="button" className="v2-board-action primary" onClick={() => onUse(i)}>Use {i.name}</button>
    </li>)}</ul>
    <div className="v2-board-actions"><button type="button" className="v2-board-action" onClick={() => setThree(mixCharacters())}>Show three more</button>
      {onCancel && <button type="button" className="v2-board-action" onClick={onCancel}>Cancel</button>}
      {undo && <button type="button" className="v2-board-action" onClick={undo}>Undo delete</button>}</div>
  </div></div>;
}

function Editor({ tutor, c, can, change, bar }: { tutor?: typeof fetch; c: Character; can: boolean; change: (next: Character) => void; bar: ReactNode }) {
  const her = useRef<Actor>(null);
  const [test, setTest] = useState(false);
  const editing = can && !test;
  const [open, setPart] = useState<CharacterPlace | null>(null);
  const part = editing ? open : null;
  const [over, setOver] = useState<CharacterPlace | null>(null);
  const glow = editing ? over ?? part : null;
  const part$ = useRef<Partial<Record<CharacterPlace, HTMLButtonElement | null>>>({});

  useEffect(() => { const root = her.current?.shadowRoot; if (root && !root.querySelector('#edit-css')) root.append(Object.assign(document.createElement('style'), { id: 'edit-css', textContent: EDIT_CSS })); }, []);
  useEffect(() => {
    const root = her.current?.shadowRoot, q = glow && CHARACTER_PLACES[glow].glow;
    root?.querySelectorAll('.lit').forEach((e) => e.classList.remove('lit'));
    if (q) root?.querySelectorAll(q).forEach((e) => e.classList.add('lit'));
  }, [glow, c.look]);
  // her own clicks: a part to change while editing; while testing the engine reacts. The headset's "listening" waits for the microphone (stage 3)
  useEffect(() => {
    const el = her.current;
    const poke = (event: Event) => { if (editing || (event as CustomEvent<{ part: string }>).detail.part === 'ears') event.preventDefault(); if (editing) setPart(({ face: 'eyes', hat: 'hat', ears: 'ears' } as const)[(event as CustomEvent<{ part: 'face' | 'hat' | 'ears' }>).detail.part]); };
    el?.addEventListener('poke', poke);
    return () => el?.removeEventListener('poke', poke);
  }, [editing]);
  const close = () => { const back = part && part$.current[part]; setPart(null); back?.focus(); };

  return <div className="v2-ch" onKeyDown={(e) => { if (e.key === 'Escape' && part) { e.stopPropagation(); close(); } }}>
    <div className="v2-ch-bar">
      {can ? <Words label="Name" hideLabel value={c.name} max={CHARACTER_LIMITS.name} onSave={(name) => change({ ...c, name })} /> : <strong>{c.name}</strong>}
      {bar}
      {can && <Segmented className="v2-studio-seg" role="group" aria-label="Edit or test">
        <button type="button" aria-pressed={!test} onClick={() => { her.current?.stop(); setTest(false); }}>Edit</button>
        <button type="button" aria-pressed={test} onClick={() => setTest(true)}>Test</button></Segmented>}
    </div>
    <div className={`v2-ch-well${c.bg === 'none' ? ' is-none' : ''}${part ? ' has-part' : ''}`} style={c.bg === 'none' ? undefined : { background: c.bg }}
      onClick={(e: MouseEvent) => { if (editing && e.target === e.currentTarget) setPart('back'); }}>
      <Her ref={her} plain="" data-edit={editing ? '' : undefined} look={JSON.stringify(c.look)}
        onPointerMove={(e: PointerEvent) => { if (editing) setOver(partAt(e.nativeEvent)); }} onPointerLeave={() => setOver(null)}
        onClick={(e: MouseEvent) => { const p = editing && partAt(e.nativeEvent); if (p) setPart(p); }} />
      {!part && <p className="v2-ch-hint">{editing ? (over ? placeTitle(over, c.look) : 'Click any part of her to change it') : `Move over her, or tap her face${c.look.hat === 'flower' ? ' or flower' : ''}`}</p>}
    </div>
    {editing ? <div className="v2-ch-row" role="group" aria-label="Parts">{(Object.keys(CHARACTER_PLACES) as CharacterPlace[]).map((p) => <button key={p} ref={(e) => { part$.current[p] = e; }} type="button" className="v2-ch-pill" aria-pressed={part === p} onClick={() => setPart(part === p ? null : p)}>{placeTitle(p, c.look)}</button>)}</div>
      : <Try her={her} />}
    {editing && tutor && <Ask tutor={tutor} label={`Change ${c.name} in words`} hint="Give her short red hair and hoops" button="Change" from={{ name: c.name, bg: c.bg, look: c.look }}
      onDone={(asked, was = c) => {
        const { next, text } = applyAsked(c, was, asked);
        if (next) change(next);
        return text;
      }} />}
    {part && <section className="v2-ch-part" aria-label={placeTitle(part, c.look)}><header><h2>{placeTitle(part, c.look)}</h2><button type="button" className="v2-studio-x" aria-label="Close" onClick={close}>✕</button></header>
      <PartOptions part={part} c={c} change={change} /></section>}
  </div>;
}

function PartOptions({ part, c, change }: { part: CharacterPlace; c: Character; change: (next: Character) => void }) {
  const p = CHARACTER_PLACES[part], colour = placeColour(part, c.look), now = colour === 'bg' ? c.bg : colour && c.look[colour];
  const set = (look: Partial<CharacterLook>) => change({ ...c, look: { ...c.look, ...look } });
  const paint = (hex: string) => { if (colour === 'bg') change({ ...c, bg: hex }); else if (colour) set({ [colour]: hex }); };
  return <>
    {part === 'pose' && c.look.pose === 'sign' && <Words label="Words on the sign" value={c.look.sign} max={CHARACTER_LIMITS.sign} onSave={(sign) => set({ sign })} />}
    {part !== 'back' && !(part === 'print' && isLayered(c.look)) && <div className="v2-ch-kinds" role="group" aria-label={p.title}>
      {Object.entries(CHARACTER_PARTS[part]).map(([k, name]) => <button key={k} type="button" aria-pressed={c.look[part] === k} onClick={() => set({ [part]: k } as Partial<CharacterLook>)}>
        <Still look={{ ...c.look, [part]: k } as CharacterLook} box={p.box} />{name}</button>)}</div>}
    {colour && now && <div className="v2-ch-colours" role="group" aria-label={p.label ?? 'Colour'}><span>{p.label ?? 'Colour'}</span>
      {CHARACTER_SWATCHES[colour].map((hex, i) => <button key={hex} type="button" aria-pressed={now === hex} aria-label={hex === 'none' ? 'No background' : `Colour ${i + 1}`} title={hex === 'none' ? 'No background' : undefined}
        className={hex === 'none' ? 'is-none' : undefined} style={hex === 'none' ? undefined : { background: hex }} onClick={() => paint(hex)} />)}
      <AnyColour value={now === 'none' ? '#ffffff' : now} onPick={paint} /></div>}
  </>;
}

/** Feelings and a sound file. The file is read in this browser only: it is not uploaded and not saved. */
function Try({ her }: { her: RefObject<Actor | null> }) {
  const [feeling, setFeeling] = useState('neutral');
  const [sound, setSound] = useState<{ name: string } | { error: string } | null>(null);
  const run = useRef(0);
  useEffect(() => {
    const el = her.current; if (!el) return;
    const seen = new MutationObserver(() => setFeeling(el.emotion)); seen.observe(el, { attributes: true, attributeFilter: ['emotion'] });
    return () => { seen.disconnect(); run.current++; el.stop(); el.emotion = 'neutral'; };
  }, [her]);
  const play = async (file: File) => {
    const el = her.current, mine = ++run.current; if (!el) return;
    setSound({ name: file.name });
    try { await el.play(file); if (mine === run.current) setSound(null); }
    catch { if (mine === run.current) { el.stop(); setSound({ error: 'That file could not be read. Try MP3, WAV or M4A.' }); } }
  };
  const stop = () => { run.current++; her.current?.stop(); setSound(null); };
  return <div className="v2-ch-row"><div role="group" aria-label="Feelings">{CHARACTER_FEELINGS.map((f) => <button key={f} type="button" className="v2-ch-pill" aria-pressed={feeling === f} onClick={() => { if (her.current) her.current.emotion = f; }}>{cap(f)}</button>)}</div>
    {sound && 'name' in sound ? <button type="button" className="v2-board-action" onClick={stop}>Stop {sound.name.length > 24 ? `${sound.name.slice(0, 23)}…` : sound.name}</button>
      : <label className="v2-board-action v2-ch-file">Use a sound file<input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void play(f); }} /></label>}
    {sound && 'error' in sound && <p role="alert">{sound.error}</p>}
  </div>;
}

function CharacterExport({ c, onClose }: { c: Character; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), text = useRef<HTMLTextAreaElement>(null);
  const [source, setSource] = useState<string | null>(null), [note, setNote] = useState('');
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  useEffect(() => { let on = true; fetch(ENGINE).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then((t) => { if (on) setSource(t); }, () => { if (on) setNote('The code could not be prepared. Close this and try again.'); }); return () => { on = false; }; }, []);
  const code = source === null ? '' : characterCode(c, source);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setNote('Copied. Paste it where she should appear.'); }
    catch { text.current?.select(); setNote('Copying was blocked. The code is selected: press Ctrl+C or Cmd+C.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([characterPage(c, source ?? '')], { type: 'text/html' })), a = document.createElement('a');
    a.href = url; a.download = characterFileName(c); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return <dialog ref={ref} className="v2-studio-export v2-ch-export" aria-labelledby="ch-export-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <h2 id="ch-export-title">Export {c.name}</h2>
    <p className="v2-studio-note">SVG code for your website. Paste it into any page: it needs no other files and makes no network requests. It carries a small “Made with ARCHLOOM” mark.</p>
    <textarea ref={text} readOnly rows={8} spellCheck={false} aria-label="Code" value={code || 'Preparing…'} />
    <p className="v2-studio-note" role="status">{note || (code && `${Math.round(new Blob([code]).size / 1024)} KB`)}</p>
    <div className="v2-board-actions"><button type="button" className="v2-board-action" onClick={onClose}>Close</button>
      <button type="button" className="v2-board-action" disabled={!code} onClick={download}>Download page</button>
      <button type="button" className="v2-board-action primary" disabled={!code} onClick={() => void copy()}>Copy code</button></div>
  </dialog>;
}
