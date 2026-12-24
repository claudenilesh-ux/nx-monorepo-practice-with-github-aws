'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { colourName, type AnyCanvasDocument, type Loss, type Op, type Scope, type SceneInfo } from '@nx-learning/canvas-core';
import { EDIT_TEXT, LOSS_TEXT, holdNotes, lossLabel, lossProperty as prop, objectName as name, two, useStudioEdit as useSharedStudioEdit, type ScopeChoice } from '@nx-learning/canvas-react';

// C3.5 AI scene editing in the Creator Studio (UI-19 V01 r2): the state is the shared hook in canvas-react (also the
// phone Studio's); this file draws the web panel, banner and scene menu, and adds Escape.
export { changeCount, EDIT_TEXT, holdNotes, scopeOf, type PlanEdit, type ScopeChoice } from '@nx-learning/canvas-react';
import { changeCount } from '@nx-learning/canvas-react';
import { Menu, Segmented } from './uic';

/** The Studio's AI edit state, with Escape cancelling a staged preview without collapsing AI Chat. */
export function useStudioEdit(args: Parameters<typeof useSharedStudioEdit>[0]) {
  const edit = useSharedStudioEdit<HTMLTextAreaElement, HTMLDivElement>(args);
  const open = edit.stage === 'staged' || edit.stage === 'stale';
  const cancel = useRef(edit.cancel); cancel.current = edit.cancel;
  useEffect(() => {
    if (!open) return;
    const esc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.composedPath().some((n) => n instanceof HTMLDialogElement && n.open && !n.classList.contains('v2-studio-sheet'))) return;
      event.preventDefault(); event.stopPropagation(); cancel.current();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [open]);
  return edit;
}
export type StudioEdit = ReturnType<typeof useStudioEdit>;

/** The edit command: scope chips, one instruction, Preview edit, and the settling / planning / refused states. */
export function EditPanel({ edit, compact = false, selectionName }: { edit: StudioEdit; compact?: boolean; selectionName?: string }) {
  const { busy, stage, choice } = edit;
  const current = edit.scenes.find((s) => s.id === edit.current);
  const blocked = busy.kind === 'settling' || busy.kind === 'planning' || stage !== 'none';
  if (!edit.format2) return <section className={`v2-studio-ai${compact ? ' is-compact' : ''}`} aria-label={EDIT_TEXT.title}><p className="v2-studio-note">{EDIT_TEXT.format}</p></section>;
  const chip = (c: ScopeChoice, label: string, disabled = false) => <button type="button" className="v2-studio-chip" aria-pressed={choice === c} disabled={disabled || blocked} onClick={() => edit.setChoice(c)}>{label}</button>;
  return <section className={`v2-studio-ai${compact ? ' is-compact' : ''}`} aria-label={EDIT_TEXT.title}>
    {!compact && <h3 className="v2-studio-ai-h"><Spark /> {EDIT_TEXT.title}</h3>}
    <div className="v2-studio-scope" role="group" aria-label="What to edit">
      {chip('selection', `Selection${edit.hasSelection && selectionName ? ` · ${selectionName}` : ''}`, !edit.hasSelection)}
      {chip('scene', current ? `Scene ${two(current.index)}` : 'Scene', !current)}
      {chip('story', 'Whole story')}
    </div>
    {choice === 'story' && <p className="v2-studio-note v2-studio-warn">{EDIT_TEXT.storyWarn}</p>}
    <textarea ref={edit.input} className="v2-studio-cmd" aria-label="Describe the edit" placeholder={EDIT_TEXT.placeholder} maxLength={500} rows={compact ? 1 : 3} value={edit.instruction} disabled={blocked}
      onChange={(event) => { edit.setInstruction(event.target.value); if (busy.kind === 'refused' || busy.kind === 'values' || busy.kind === 'done' || busy.kind === 'undone') edit.dismiss(); }}
      onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void edit.submit(); } }} />
    {busy.kind === 'settling' && <p className="v2-studio-status" role="status"><i className="v2-studio-spin" aria-hidden="true" /> {EDIT_TEXT.settling}</p>}
    {busy.kind === 'planning' && <p className="v2-studio-status" role="status"><i className="v2-studio-spin" aria-hidden="true" /> {EDIT_TEXT.planning} <button type="button" className="v2-board-action" onClick={edit.stop}>Stop</button></p>}
    {busy.kind === 'refused' && <div className="v2-studio-refusal" role="alert"><b>{busy.line[0]}</b> {busy.line[1]}{busy.scenes?.length ? ` Scenes: ${busy.scenes.map((id) => { const s = edit.scenes.find((x) => x.id === id); return s ? two(s.index) : id; }).join(', ')}.` : ''}</div>}
    {busy.kind === 'values' && <div className="v2-studio-refusal is-warn" role="alert">{EDIT_TEXT.values} <button type="button" className="v2-board-action" onClick={edit.askAgain}>Ask again</button></div>}
    <footer className="v2-studio-ai-foot">
      {!compact && <span className="v2-studio-note">{EDIT_TEXT.note}</span>}
      <button type="button" className="v2-board-action v2-studio-ai-go" disabled={blocked || !edit.instruction.trim() || !edit.canPlan} onClick={() => void edit.submit()}>Preview edit</button>
    </footer>
  </section>;
}

const COLOUR = /^#[0-9a-f]{6}$/i;
const value = (v: unknown): ReactNode => v === null || v === undefined ? 'removed'
  : typeof v === 'string' && COLOUR.test(v) ? <><i className="v2-studio-dot" style={{ background: v }} aria-hidden="true" />{colourName(v)}</>
  : typeof v === 'number' ? String(v) : typeof v === 'string' ? (v.length > 40 ? `${v.slice(0, 39)}…` : v) : 'custom';
const fmt = (l: Loss, v: unknown) => (prop(l) === 'durationMs' && typeof v === 'number' ? `${v / 1000} s` : value(v));

/** The preview banner over the stage: Preview → Applying → Applied · saved, Stale + Revalidate, the loss list and its confirmation. */
export function EditBanner({ edit, before, narrow }: { edit: StudioEdit; before: AnyCanvasDocument; narrow: boolean }) {
  const { staged: s, stage, busy } = edit;
  const done = busy.kind === 'done' || busy.kind === 'undone';
  if (!s && !done && stage !== 'applying') return null;
  const n = s ? changeCount(before, s) : 0, losses = s?.report.losses ?? [];
  // one row per change the member made: an owner's elements changed together (a heading's words) are one change
  const ownerOf = (id: string) => { const e = before.elements.find((x) => x.id === id); return e?.of ? `${e.of[0]}:${e.of[1]}` : id; };
  const rows = [...new Map(losses.map((l) => [`${ownerOf(l.target)}|${prop(l)}|${JSON.stringify(l.old)}|${JSON.stringify(l.proposed)}`, l])).values()], k = rows.filter((l) => l.kind !== 'text').length; // §4.5: only a member's own change asks to confirm
  const scopeText = s ? ('story' in s.authorised.scope ? 'Whole story' : s.authorised.scope.elements ? `Selection (${s.authorised.scope.scenes.map((id) => { const x = edit.scenes.find((y) => y.id === id); return x ? `scene ${two(x.index)}` : 'scene'; }).join(', ')})` : s.authorised.scope.scenes.map((id) => { const x = edit.scenes.find((y) => y.id === id); return x ? `Scene ${two(x.index)}` : 'Scene'; }).join(', ')) : '';
  const needsTick = k > 0 && edit.confirmed !== s?.lossDigest;
  // the changes that replace nothing of the member's own, named on one line (UI-19 correction 2)
  const lost = new Set(losses.map((l) => l.target));
  const also = s ? [...new Set([...s.report.changed.elements, ...s.report.changed.scenes.filter((id) => JSON.stringify(before.frames.find((f) => f.id === id)) !== JSON.stringify(s.preview.frames.find((f) => f.id === id)))].filter((id) => !lost.has(id)).map((id) => name(before, edit.scenes, id, s.plan.base.story)))] : [];
  const stale = stage === 'stale';
  return <div ref={edit.banner} tabIndex={-1} className={`v2-studio-banner is-${stage === 'applying' ? 'applying' : done ? (busy.kind === 'done' && !edit.saved ? 'unsaved' : 'saved') : 'preview'}`} role="region" aria-label="AI edit preview">
    <div className="v2-studio-banner-h">
      {stage === 'applying' ? <span className="v2-studio-tag is-applying">Applying</span>
        : done ? <span className={`v2-studio-tag ${busy.kind === 'done' && !edit.saved ? 'is-unsaved' : 'is-saved'}`}>{busy.kind === 'done' && !edit.saved ? 'Not saved' : busy.kind === 'undone' ? 'Undone' : 'Applied · saved'}</span>
        : <span className="v2-studio-tag">Preview</span>}
      {s && <span className="v2-studio-what"><b>{s.plan.summary}</b><small>{scopeText} · {n} {n === 1 ? 'change' : 'changes'}{k ? ` · ${LOSS_TEXT.count(k)}` : ''}{stage !== 'applying' && <b className="v2-studio-unsaved"> · {EDIT_TEXT.notApplied}</b>}</small>
        {holdNotes(s).map((t) => <small key={t} role="note">{t}</small>)}</span>}
      {done && busy.kind === 'done' && <span className="v2-studio-what"><b>{busy.summary}</b></span>}
      {s && stage !== 'applying' && <>
        <Segmented className="v2-studio-seg" role="group" aria-label="Compare">
          <button type="button" aria-pressed={edit.view === 'before'} onClick={() => edit.setView('before')}>Before</button>
          <button type="button" aria-pressed={edit.view === 'after'} onClick={() => edit.setView('after')}>After</button>
        </Segmented>
        <span className="v2-studio-acts">
          <button type="button" className="v2-board-action" onClick={edit.cancel}>Cancel <kbd>Esc</kbd></button>
          {stale ? <button type="button" className="v2-board-action" onClick={() => void edit.revalidate()}>Revalidate</button>
            : <button type="button" className="v2-board-action primary" disabled={needsTick} aria-disabled={needsTick} onClick={() => void edit.apply()}>Apply</button>}
        </span>
      </>}
      {done && <button type="button" className="v2-board-action" onClick={edit.dismiss} aria-label="Close">Close</button>}
    </div>
    {stage === 'applying' && <p className="v2-studio-status" role="status"><i className="v2-studio-spin" aria-hidden="true" /> {EDIT_TEXT.applying}</p>}
    {busy.kind === 'done' && (edit.saved
      ? <p className="v2-studio-status is-saved" role="status">✓ {EDIT_TEXT.saved} {edit.canUndo && <button type="button" className="v2-board-action" onClick={edit.undo}>Undo</button>}</p>
      : <p className="v2-studio-status is-unsaved" role="alert">{EDIT_TEXT.notSaved}</p>)}
    {busy.kind === 'undone' && <p className="v2-studio-status" role="status">{EDIT_TEXT.undone}</p>}
    {s && stale && <p className="v2-studio-stale" role="status"><b>The canvas changed since this preview.</b> {EDIT_TEXT.stale.replace('The canvas changed since this preview. ', '')}</p>}
    {s && losses.length > 0 && stage !== 'applying' && <div className="v2-studio-losses">
      <details open={!narrow}>
        <summary>{k ? `⚠ ${LOSS_TEXT.head(k)}` : LOSS_TEXT.words} <span className="v2-studio-toggle">Details</span></summary>
        <table>
          <thead><tr><th scope="col">Object</th><th scope="col">Property</th><th scope="col">{k ? 'Yours → New' : 'Now → New'}</th></tr></thead>
          <tbody>{rows.map((l, i) => <tr key={i}><td>{name(before, edit.scenes, l.target, s.plan.base.story)}</td><td>{lossLabel(l)}</td><td>{fmt(l, l.old)} → {l.proposed === undefined && (l.kind === 'retiredScene' || l.kind === 'retiredElement') ? 'removed' : fmt(l, l.proposed)}</td></tr>)}</tbody>
        </table>
      </details>
      {also.length > 0 && <p className="v2-studio-also">Also changes: {also.slice(0, 4).join(', ')}{also.length > 4 ? ` and ${also.length - 4} more` : ''}.</p>}
      {!stale && k > 0 && <label className="v2-studio-confirm"><input type="checkbox" checked={edit.confirmed === s.lossDigest} onChange={(event) => edit.setConfirmed(event.target.checked ? s.lossDigest : undefined)} />
        {LOSS_TEXT.confirm(k)}</label>}
    </div>}
  </div>;
}

/** The scene action menu (… on a storyboard card): duration, move, remove (a preview first), insert (the AI command). */
export function SceneMenu({ edit, scene, count, onClose, onInsert }: { edit: StudioEdit; scene: SceneInfo; count: number; onClose: () => void; onInsert: () => void }) {
  const [seconds, setSeconds] = useState(scene.requestedMs ? String(scene.requestedMs / 1000) : '');
  const first = useRef<HTMLInputElement>(null), menu = useRef<HTMLElement>(null);
  const trigger = () => menu.current?.closest('li')?.querySelector<HTMLElement>('.v2-studio-more');
  // The scene list scrolls, so it would cut the menu off: the menu opens in the browser's top layer, by its … button and inside the window
  useLayoutEffect(() => {
    const el = menu.current, button = trigger();
    if (!el || !button) return;
    const place = () => {
      const r = button.getBoundingClientRect(), fit = (at: number, size: number, room: number) => `${Math.max(8, Math.min(at, room - size - 8))}px`;
      el.style.setProperty('--menu-top', fit(r.bottom + 4, el.offsetHeight, window.innerHeight));
      el.style.setProperty('--menu-left', fit(r.right - el.offsetWidth, el.offsetWidth, window.innerWidth));
    };
    // by selector, not by node: on phones the list is also in the hidden panel, so this menu is there twice
    const outside = (event: PointerEvent) => { if (!(event.target as Element).closest('.v2-studio-menu, .v2-studio-more[aria-expanded="true"]')) onClose(); };
    el.showPopover?.(); // absent in jsdom
    place();
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place); // its size settles once it has drawn its items
    size?.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside);
    return () => { size?.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('pointerdown', outside); };
  }, []);
  // next frame: the field cannot take focus until the menu element has drawn its slot
  useEffect(() => { const later = requestAnimationFrame(() => first.current?.focus()); return () => cancelAnimationFrame(later); }, []);
  const s = Number(seconds), valid = Number.isFinite(s) && s >= 1 && s <= 120;
  const go = (op: Op, scope: Scope, summary: string) => { onClose(); void edit.local(op, scope, summary); };
  const at = two(scene.index), next = edit.scenes[scene.index + 1], prev = edit.scenes[scene.index - 1];
  return <Menu ref={menu} popover="manual" className="v2-studio-menu" role="menu" aria-label={`Scene ${at} actions`} onuic-close={() => { trigger()?.focus(); onClose(); }}>
    <form className="v2-studio-menu-form" onSubmit={(event) => { event.preventDefault(); if (valid) go({ op: 'setDuration', scene: scene.id, durationMs: Math.round(s * 1000) }, { scenes: [scene.id] }, `Hold scene ${at} for ${s} s`); }}>
      <label>{EDIT_TEXT.duration} <input ref={first} type="number" inputMode="decimal" min={1} max={120} step={0.5} value={seconds} aria-invalid={seconds !== '' && !valid} onChange={(event) => setSeconds(event.target.value)} /></label>
      <button type="submit" className="v2-board-action" disabled={!valid}>Set</button>
    </form>
    {scene.requestedMs !== undefined && <button type="button" role="menuitem" onClick={() => go({ op: 'setDuration', scene: scene.id, durationMs: null }, { scenes: [scene.id] }, `Automatic duration for scene ${at}`)}>Automatic duration</button>}
    <hr />
    <button type="button" role="menuitem" onClick={() => { onClose(); onInsert(); }}>Insert scene after…</button>
    <button type="button" role="menuitem" disabled={!prev} onClick={() => prev && go({ op: 'moveScene', scene: scene.id, before: prev.id }, { story: true }, `Move scene ${at} up`)}>Move up</button>
    <button type="button" role="menuitem" disabled={!next} onClick={() => next && go({ op: 'moveScene', scene: scene.id, before: edit.scenes[scene.index + 2]?.id ?? null }, { story: true }, `Move scene ${at} down`)}>Move down</button>
    <hr />
    <button type="button" role="menuitem" data-variant="danger" disabled={count <= 1} onClick={() => go({ op: 'removeScene', scene: scene.id }, { story: true }, `Remove scene ${at}`)}>Remove scene…</button>
    <p className="v2-studio-note">{EDIT_TEXT.menuNote}</p>
  </Menu>;
}

const Spark = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /></svg>;
