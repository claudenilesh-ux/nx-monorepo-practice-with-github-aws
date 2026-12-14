'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  parseEditPlan, sceneOf, scopeSummary,
  type AnyCanvasDocument, type Authorised, type CanvasDocument2, type CanvasSession, type EditBase, type EditPlan, type EditRequest, type Loss, type Op, type Scope, type SceneInfo, type Staged,
} from '@nx-learning/canvas-core';
import type { EditStoryResult } from '@nx-learning/tutor-api';

/**
 * C3.5 AI scene editing in the Creator Studio (03-c3-structured-ai-editing.spec.md rev 3 §5 C3.5, UI-19 V01 r2). The
 * Studio captures the scope from the user's action, settles the document, asks the planner with exactly the base, the
 * scope, its summary and the typed instruction (I14: never chat history), validates the plan and stages it on the
 * session. Nothing changes until Apply; Apply is one history entry and one save, and "saved" is said only once the
 * server confirmed it. Viewer and MAINTENANCE render none of this (authorisation stays server-side).
 */
export const EDIT_TEXT = {
  title: 'Edit with AI',
  placeholder: 'Describe one change, for example “make this card orange”',
  note: 'Edits this story only: text, colours, fonts, backgrounds, durations and scenes. Separate from AI Chat. Nothing is applied until you choose Apply.',
  storyWarn: 'Whole story: every scene of this story may change. Other stories never do.',
  settling: 'Saving your last change first…',
  planning: 'Planning the edit…',
  notApplied: 'not applied, not saved',
  pending: '● Preview not applied',
  applyingHead: 'Saving AI edit…',
  applying: 'Applying and saving… Do not close this tab.',
  saved: 'Applied and saved as one change.',
  notSaved: 'Your AI edit was not applied to the saved canvas: this canvas was changed elsewhere. Nothing more is saved until you choose.',
  undone: 'Undone. The change before the AI edit is back.',
  stale: 'The canvas changed since this preview. Revalidate checks it against the current canvas and builds a new preview. Nothing is applied until you choose Apply again.',
  values: 'The values this edit was based on changed. Ask again so the edit starts from the current values (a size change is never applied twice).',
  lock: 'Preview shown: the canvas is read-only until you Apply or Cancel.',
  format: 'AI editing works on stories saved in the new canvas format.',
  duration: 'Duration (1–120 s)',
  menuNote: 'Moving and removing open a preview first; nothing changes until you Apply.',
};
type Line = [string, string];
const REFUSAL: Record<string, Line> = {
  OUT_OF_SCOPE: ['That is outside what you selected.', 'Select it, or choose a wider scope such as the scene or Whole story.'],
  EDIT_AMBIGUOUS: ['That could mean more than one thing.', 'Name the object or scene, for example “make the heading orange”.'],
  EDIT_UNSUPPORTED: ['That edit is not supported.', 'Edits change text, colours, fonts, backgrounds, durations (1–120 s) and scenes.'],
  EDIT_CONFLICTING: ['Those changes contradict each other.', 'Ask for one change at a time.'],
  STRUCTURE_UNSUPPORTED: ['Scenes of this story cannot be added, moved or removed.', 'Scene changes work on creative stories with one scene per page.'],
  SHARED_OWNER: ['Scenes of this story cannot be added, moved or removed.', 'An object is drawn in more than one scene.'],
  LOW_CONTRAST: ['That colour would be hard to read.', 'Choose a colour with more contrast.'],
  INVALID_PLAN: ['The edit could not be checked.', 'Nothing was changed. Try again or rephrase it.'],
  SCOPE_WIDENS: ['The edit would change more than you selected.', 'Nothing was changed.'],
  LAST_SCENE: ['A story needs at least one scene.', 'Nothing was changed.'],
  NO_CHANGE: ['That changes nothing.', 'The story already looks like that.'],
  SAVING: ['Your last change is still saving.', 'Try again in a moment.'],
  IN_DOUBT: ['Your last change is still saving.', 'Try again in a moment.'],
  CONFLICT: ['This canvas was changed elsewhere.', 'Load the latest or keep yours first.'],
  REJECTED: ['This canvas cannot be saved right now.', 'Nothing was changed.'],
  ERROR: ['This canvas cannot be saved right now.', 'Nothing was changed.'],
  GENERATING: ['An answer is still being drawn.', 'Wait for it to finish, then ask again.'],
  READ_ONLY: ['This canvas is view only.', 'AI editing is unavailable.'],
  STAGED: ['A preview is already open.', 'Apply or cancel it first.'],
  DRAFT_PENDING: ['You have unsaved changes to resolve first.', 'Continue with them or discard them, then ask again.'],
  STALE: ['The canvas changed while the edit was planned.', 'Ask again.'],
  BASE_MISMATCH: ['The canvas changed while the edit was planned.', 'Ask again.'],
  IDENTITY_CHANGED: ['This story or project changed.', 'The preview was closed. Ask again.'],
  ACCESS_LOST: ['Your access to this project changed.', 'The preview was closed and nothing was saved.'],
  TARGET_GONE: ['Something this edit changes is gone.', 'The preview was closed. Ask again.'],
  NOT_SETTLED: ['Your last change is still saving.', 'Try Apply again in a moment.'],
};
const lineFor = (code: string, message?: string): Line => { const l = REFUSAL[code] ?? ['The edit was not made.', 'Nothing was changed.']; return [l[0], message || l[1]]; };

export type ScopeChoice = 'selection' | 'scene' | 'story';
export type PlanEdit = (request: EditRequest, signal: AbortSignal) => Promise<EditStoryResult>;
type Busy = { kind: 'idle' } | { kind: 'settling' } | { kind: 'planning'; abort: AbortController } | { kind: 'refused'; line: Line; scenes?: string[] }
  | { kind: 'values' } | { kind: 'done'; saved: boolean; summary: string; doc: AnyCanvasDocument } | { kind: 'undone' };
const two = (n: number) => String(n + 1).padStart(2, '0');

/** The scope the user's action authorises (I6: never taken from the plan). Null: nothing to edit there. */
export function scopeOf(doc: CanvasDocument2, key: string, choice: ScopeChoice, selection: string[], current?: string): Scope | null {
  if (choice === 'story') return { story: true };
  const frames = doc.frames.filter((f) => f.lesson === key);
  if (choice === 'scene') return current && frames.some((f) => f.id === current) ? { scenes: [current] } : null;
  // the story's own elements, and a member's own drawing (no owner) on one of its scenes; never another story's
  const els = selection.flatMap((id) => doc.elements.find((e) => e.id === id && (e.of ? e.of[0] === key : !!sceneOf(e, frames))) ?? []);
  const scenes = [...new Set(els.flatMap((e) => sceneOf(e, frames) ?? []))];
  return els.length && scenes.length ? { scenes, elements: els.map((e) => e.id) } : null;
}

/**
 * Changes in a stage as the member counts them: one per object and property (a heading's words changed together are
 * one), one per scene property, one per narration or story-theme op; a structural plan counts its ops (moving the
 * other scenes along is not a change of theirs). Bookkeeping (`made`, redraw seeds, `edited`) is never counted.
 */
export function changeCount(before: AnyCanvasDocument, s: Staged): number {
  const ops = s.plan.ops;
  if (ops.some((o) => ['insertScene', 'removeScene', 'moveScene'].includes(o.op))) return ops.length;
  const skip = new Set(['made', 'seed', 'edited']), out = new Set<string>();
  const add = (tag: string, a?: object, b?: object) => {
    if (!a || !b) { out.add(`${tag}|*`); return; }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!skip.has(k) && JSON.stringify((a as Record<string, unknown>)[k]) !== JSON.stringify((b as Record<string, unknown>)[k])) out.add(`${tag}|${k}`);
  };
  for (const id of s.report.changed.elements) {
    const a = before.elements.find((e) => e.id === id), b = s.preview.elements.find((e) => e.id === id), of = (a ?? b)?.of;
    add(of ? `${of[0]}:${of[1]}` : id, a, b);
  }
  for (const id of s.report.changed.scenes) add(id, before.frames.find((f) => f.id === id), s.preview.frames.find((f) => f.id === id));
  for (const [i, o] of ops.entries()) if (o.op === 'setNarration' || o.op === 'setStoryTheme') out.add(`op|${i}`);
  return Math.max(out.size, ops.length ? 1 : 0);
}

/** The Studio's AI edit state: one per Studio, shared by the inspector panel, the tablet bar and the phone sheet. */
export function useStudioEdit({ session, storyKey, scenes, current, selection, planEdit }: {
  session: CanvasSession; storyKey?: string; scenes: SceneInfo[]; current?: string; selection: string[]; planEdit?: PlanEdit;
}) {
  const [busy, setBusy] = useState<Busy>({ kind: 'idle' });
  const [instruction, setInstruction] = useState('');
  const [picked, setPicked] = useState<ScopeChoice | null>(null);
  const [confirmed, setConfirmed] = useState<string>();
  const [view, setView] = useState<'after' | 'before'>('after');
  const input = useRef<HTMLTextAreaElement>(null);
  const banner = useRef<HTMLDivElement>(null);
  const doc = session.doc, format2 = doc.format === 2, staged = session.staged, stage = session.stageState ?? 'none';
  const hasSelection = format2 && !!storyKey && !!scopeOf(doc as CanvasDocument2, storyKey, 'selection', selection);
  const choice: ScopeChoice = picked === 'selection' && !hasSelection ? 'scene' : picked ?? (hasSelection ? 'selection' : 'scene');
  const digest = staged?.lossDigest;
  useEffect(() => { setConfirmed(undefined); setView('after'); if (digest) banner.current?.focus(); }, [digest]); // a new stage: a new confirmation
  const set = setBusy; // a late answer after unmount is a no-op in React 18+ (a ref guard breaks under StrictMode's remount)
  // another story selected: a pending plan or preview belongs to the story it was asked for, so it ends (Apply never lands on a story not shown)
  const shownStory = useRef(storyKey);
  useEffect(() => {
    if (shownStory.current === storyKey) return;
    shownStory.current = storyKey;
    if (session.stageState === 'applying') return; // its save outcome is already on its way
    if (busy.kind === 'planning') busy.abort.abort();
    session.cancelStaged();
    setBusy({ kind: 'idle' });
  }, [storyKey]);

  /** settle → base and summary for a scope (the same base the session captured) */
  const prepare = async (scope: Scope) => {
    if (!storyKey || session.doc.format !== 2) return { ok: false as const, line: [EDIT_TEXT.format, 'Nothing was changed.'] as Line };
    set({ kind: 'settling' });
    const r = await session.settle();
    if (r.ok === false) return { ok: false as const, line: lineFor(r.reason) };
    const base: EditBase = { ...r.base, story: storyKey }, sum = scopeSummary(session.doc as CanvasDocument2, base, scope);
    if (sum.ok === false) { session.cancelStaged(); return { ok: false as const, line: lineFor(sum.reason === 'SUMMARY_TOO_LARGE' ? 'EDIT_UNSUPPORTED' : 'TARGET_GONE') }; }
    return { ok: true as const, base, summary: sum.summary };
  };
  const stage_ = async (raw: unknown, req: { base: EditBase; scope: Scope; summary: EditRequest['summary'] }) => {
    const parsed = parseEditPlan(raw, req);
    if (parsed.ok === false) { session.cancelStaged(); return set({ kind: 'refused', line: lineFor(parsed.reason === 'OUT_OF_SCOPE' || parsed.reason === 'STRUCTURE_UNSUPPORTED' ? parsed.reason : 'INVALID_PLAN') }); }
    const plan: EditPlan = parsed.plan;
    const authorised: Authorised = { projectId: req.base.projectId, story: req.base.story, scope: req.scope, ops: [...new Set(plan.ops.map((o) => o.op))] };
    const r = await session.stageOps(plan, authorised);
    if (r.ok === false) return set({ kind: 'refused', line: lineFor(r.reason) });
    set({ kind: 'idle' });
  };

  const submit = async () => {
    const text = instruction.trim();
    if (!text || !planEdit || !storyKey || busy.kind === 'settling' || busy.kind === 'planning' || stage !== 'none' || session.doc.format !== 2) return;
    const scope = scopeOf(session.doc as CanvasDocument2, storyKey, choice, selection, current);
    if (!scope) return set({ kind: 'refused', line: ['Nothing to edit there.', 'Select an object or a scene first.'] });
    const p = await prepare(scope);
    if (p.ok === false) return set({ kind: 'refused', line: p.line });
    const abort = new AbortController();
    set({ kind: 'planning', abort });
    // I14: exactly these four keys
    const request: EditRequest = { base: p.base, scope, summary: p.summary, instruction: text };
    let res: EditStoryResult;
    try { res = await planEdit(request, abort.signal); } catch { res = { ok: false, status: 0, message: '' }; }
    if (abort.signal.aborted) return; // Stop: already back to idle
    if (res.ok === false) { session.cancelStaged(); return set({ kind: 'refused', line: ['The edit could not be planned.', res.message || 'Check your connection and try again.'] }); }
    if ('refusal' in res.answer) { session.cancelStaged(); const { code, message, scenes: at } = res.answer.refusal; return set({ kind: 'refused', line: lineFor(code, message), scenes: at }); }
    await stage_(res.answer.plan, { base: p.base, scope, summary: p.summary });
  };
  const stop = () => { if (busy.kind === 'planning') busy.abort.abort(); session.cancelStaged(); set({ kind: 'idle' }); };

  /** A scene menu action: the user's own plan (no planner call), validated and staged exactly like an AI plan. */
  const local = async (op: Op, scope: Scope, summary: string) => {
    if (stage !== 'none' || busy.kind === 'settling' || busy.kind === 'planning') return;
    const p = await prepare(scope);
    if (p.ok === false) return set({ kind: 'refused', line: p.line });
    await stage_({ v: 1, base: p.base, scope, ops: [op], summary }, { base: p.base, scope, summary: p.summary });
  };

  const focus = () => setTimeout(() => input.current?.focus(), 0); // once the field is enabled again
  const cancel = () => { session.cancelStaged(); set({ kind: 'idle' }); focus(); };
  const apply = async () => {
    const s = session.staged;
    if (!s) return;
    const summary = s.plan.summary;
    const r = await session.applyStaged(s.report.losses.length ? confirmed : undefined);
    if (r.ok === false) { if (r.reason === 'NOT_SETTLED') set({ kind: 'refused', line: lineFor('NOT_SETTLED') }); return; } // STALE shows as stale; a confirmation is required by the disabled Apply
    set({ kind: 'done', saved: r.saved, summary, doc: session.doc }); // Undo stays the AI edit's only while it is the latest change
    if (r.saved) setInstruction('');
  };
  const revalidate = async () => {
    const r = await session.revalidate();
    if (r.ok === false) { if (r.reason === 'VALUES_CHANGED') set({ kind: 'values' }); else if (r.reason !== 'NOT_SETTLED' && r.reason !== 'NOTHING_STAGED') set({ kind: 'refused', line: lineFor(r.reason) }); }
  };
  const canUndo = busy.kind === 'done' && busy.doc === session.doc; // a later change (or a keyboard undo) takes the AI Undo away
  const undo = () => { if (canUndo && session.undo()) set({ kind: 'undone' }); };
  const askAgain = () => { set({ kind: 'idle' }); focus(); };
  const dismiss = () => set({ kind: 'idle' });

  // Escape cancels a staged preview without collapsing AI Chat: caught before the editor's document listener
  const open = stage === 'staged' || stage === 'stale';
  useEffect(() => {
    if (!open) return;
    const esc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.composedPath().some((n) => n instanceof HTMLDialogElement && n.open && !n.classList.contains('v2-studio-sheet'))) return;
      event.preventDefault(); event.stopPropagation(); cancel();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [open]);

  return { busy, instruction, setInstruction, choice, setChoice: setPicked, hasSelection, staged, stage, confirmed, setConfirmed, view, setView, input, banner,
    format2, submit, stop, local, cancel, apply, revalidate, undo, canUndo, askAgain, dismiss, scenes, current, canPlan: !!planEdit };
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

// one line of an owner's words: a heading's words differ a little in size for emphasis; its kicker is far smaller
const near = (a?: number, b?: number) => !a || !b || (a / b > 0.6 && b / a > 0.6);
/** What the member calls an object: its owner's words (a heading drawn word by word reads as one), else its kind. */
const name = (doc: AnyCanvasDocument, scenes: SceneInfo[], id: string, key?: string) => {
  const e = doc.elements.find((x) => x.id === id);
  if (e) {
    const of = e.of, words = of && e.type === 'text' ? doc.elements.filter((x) => x.of?.[0] === of[0] && x.of[1] === of[1] && x.type === 'text' && near(x.size, e.size)).map((x) => (x.text ?? '').trim()).join(' ') : (e.text ?? '').trim();
    const t = words.split('\n')[0];
    return t ? `“${t.length > 32 ? `${t.slice(0, 31)}…` : t}”` : e.type === 'rect' ? 'Box' : e.type;
  }
  const s = scenes.find((x) => x.id === id) ?? doc.frames.find((f) => f.id === id);
  if (s) { const i = scenes.findIndex((x) => x.id === id); return i >= 0 ? `Scene ${two(i)} ${scenes[i].title}` : `A removed scene`; }
  return id === key ? 'Whole story' : id;
};
const COLOUR = /^#[0-9a-f]{6}$/i;
const value = (v: unknown): ReactNode => v === null || v === undefined ? 'removed'
  : typeof v === 'string' && COLOUR.test(v) ? <><i className="v2-studio-dot" style={{ background: v }} aria-hidden="true" />{v}</>
  : typeof v === 'number' ? String(v) : typeof v === 'string' ? (v.length > 40 ? `${v.slice(0, 39)}…` : v) : 'custom';
const prop = (l: Loss) => l.property ?? ({ duration: 'durationMs', retiredScene: 'scene', retiredElement: 'object', text: 'text' } as Record<string, string>)[l.kind] ?? l.kind;
const fmt = (l: Loss, v: unknown) => (prop(l) === 'durationMs' && typeof v === 'number' ? `${v / 1000} s` : value(v));

/** The preview banner over the stage: Preview → Applying → Applied · saved, Stale + Revalidate, the loss list and its confirmation. */
export function EditBanner({ edit, before, narrow }: { edit: StudioEdit; before: AnyCanvasDocument; narrow: boolean }) {
  const { staged: s, stage, busy } = edit;
  const done = busy.kind === 'done' || busy.kind === 'undone';
  if (!s && !done && stage !== 'applying') return null;
  const n = s ? changeCount(before, s) : 0, losses = s?.report.losses ?? [];
  // one row per change the member made: an owner's elements changed together (a heading's words) are one change
  const ownerOf = (id: string) => { const e = before.elements.find((x) => x.id === id); return e?.of ? `${e.of[0]}:${e.of[1]}` : id; };
  const rows = [...new Map(losses.map((l) => [`${ownerOf(l.target)}|${prop(l)}|${JSON.stringify(l.old)}|${JSON.stringify(l.proposed)}`, l])).values()], k = rows.length;
  const scopeText = s ? ('story' in s.authorised.scope ? 'Whole story' : s.authorised.scope.elements ? `Selection (${s.authorised.scope.scenes.map((id) => { const x = edit.scenes.find((y) => y.id === id); return x ? `scene ${two(x.index)}` : 'scene'; }).join(', ')})` : s.authorised.scope.scenes.map((id) => { const x = edit.scenes.find((y) => y.id === id); return x ? `Scene ${two(x.index)}` : 'Scene'; }).join(', ')) : '';
  const needsTick = losses.length > 0 && edit.confirmed !== s?.lossDigest;
  // the changes that replace nothing of the member's own, named on one line (UI-19 correction 2)
  const lost = new Set(losses.map((l) => l.target));
  const also = s ? [...new Set([...s.report.changed.elements, ...s.report.changed.scenes.filter((id) => JSON.stringify(before.frames.find((f) => f.id === id)) !== JSON.stringify(s.preview.frames.find((f) => f.id === id)))].filter((id) => !lost.has(id)).map((id) => name(before, edit.scenes, id, s.plan.base.story)))] : [];
  const stale = stage === 'stale';
  return <div ref={edit.banner} tabIndex={-1} className={`v2-studio-banner is-${stage === 'applying' ? 'applying' : done ? (busy.kind === 'done' && !busy.saved ? 'unsaved' : 'saved') : 'preview'}`} role="region" aria-label="AI edit preview">
    <div className="v2-studio-banner-h">
      {stage === 'applying' ? <span className="v2-studio-tag is-applying">Applying</span>
        : done ? <span className={`v2-studio-tag ${busy.kind === 'done' && !busy.saved ? 'is-unsaved' : 'is-saved'}`}>{busy.kind === 'done' && !busy.saved ? 'Not saved' : busy.kind === 'undone' ? 'Undone' : 'Applied · saved'}</span>
        : <span className="v2-studio-tag">Preview</span>}
      {s && <span className="v2-studio-what"><b>{s.plan.summary}</b><small>{scopeText} · {n} {n === 1 ? 'change' : 'changes'}{k ? ` · ${k} ${k === 1 ? 'replaces your own change' : 'replace your own changes'}` : ''}{stage !== 'applying' && <b className="v2-studio-unsaved"> · {EDIT_TEXT.notApplied}</b>}</small></span>}
      {done && busy.kind === 'done' && <span className="v2-studio-what"><b>{busy.summary}</b></span>}
      {s && stage !== 'applying' && <>
        <div className="v2-studio-seg" role="group" aria-label="Compare">
          <button type="button" aria-pressed={edit.view === 'before'} onClick={() => edit.setView('before')}>Before</button>
          <button type="button" aria-pressed={edit.view === 'after'} onClick={() => edit.setView('after')}>After</button>
        </div>
        <span className="v2-studio-acts">
          <button type="button" className="v2-board-action" onClick={edit.cancel}>Cancel <kbd>Esc</kbd></button>
          {stale ? <button type="button" className="v2-board-action" onClick={() => void edit.revalidate()}>Revalidate</button>
            : <button type="button" className="v2-board-action primary" disabled={needsTick} aria-disabled={needsTick} onClick={() => void edit.apply()}>Apply</button>}
        </span>
      </>}
      {done && <button type="button" className="v2-board-action" onClick={edit.dismiss} aria-label="Close">Close</button>}
    </div>
    {stage === 'applying' && <p className="v2-studio-status" role="status"><i className="v2-studio-spin" aria-hidden="true" /> {EDIT_TEXT.applying}</p>}
    {busy.kind === 'done' && (busy.saved
      ? <p className="v2-studio-status is-saved" role="status">✓ {EDIT_TEXT.saved} {edit.canUndo && <button type="button" className="v2-board-action" onClick={edit.undo}>Undo</button>}</p>
      : <p className="v2-studio-status is-unsaved" role="alert">{EDIT_TEXT.notSaved}</p>)}
    {busy.kind === 'undone' && <p className="v2-studio-status" role="status">{EDIT_TEXT.undone}</p>}
    {s && stale && <p className="v2-studio-stale" role="status"><b>The canvas changed since this preview.</b> {EDIT_TEXT.stale.replace('The canvas changed since this preview. ', '')}</p>}
    {s && losses.length > 0 && stage !== 'applying' && <div className="v2-studio-losses">
      <details open={!narrow}>
        <summary>⚠ This replaces {k} of your own {k === 1 ? 'change' : 'changes'} <span className="v2-studio-toggle">Details</span></summary>
        <table>
          <thead><tr><th scope="col">Object</th><th scope="col">Property</th><th scope="col">Yours → New</th></tr></thead>
          <tbody>{rows.map((l, i) => <tr key={i}><td>{name(before, edit.scenes, l.target, s.plan.base.story)}</td><td>{prop(l)}</td><td>{fmt(l, l.old)} → {l.proposed === undefined && (l.kind === 'retiredScene' || l.kind === 'retiredElement') ? 'removed' : fmt(l, l.proposed)}</td></tr>)}</tbody>
        </table>
      </details>
      {also.length > 0 && <p className="v2-studio-also">Also changes: {also.slice(0, 4).join(', ')}{also.length > 4 ? ` and ${also.length - 4} more` : ''}.</p>}
      {!stale && <label className="v2-studio-confirm"><input type="checkbox" checked={edit.confirmed === s.lossDigest} onChange={(event) => edit.setConfirmed(event.target.checked ? s.lossDigest : undefined)} />
        I understand my {k === 1 ? '1 change above' : `${k} changes above`} will be replaced. Undo brings {k === 1 ? 'it' : 'them'} back.</label>}
    </div>}
  </div>;
}

/** The scene action menu (… on a storyboard card): duration, move, remove (a preview first), insert (the AI command). */
export function SceneMenu({ edit, scene, count, onClose, onInsert }: { edit: StudioEdit; scene: SceneInfo; count: number; onClose: () => void; onInsert: () => void }) {
  const [seconds, setSeconds] = useState(scene.requestedMs ? String(scene.requestedMs / 1000) : '');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const s = Number(seconds), valid = Number.isFinite(s) && s >= 1 && s <= 120;
  const go = (op: Op, scope: Scope, summary: string) => { onClose(); void edit.local(op, scope, summary); };
  const at = two(scene.index), next = edit.scenes[scene.index + 1], prev = edit.scenes[scene.index - 1];
  const items = () => [...(document.querySelectorAll<HTMLElement>('.v2-studio-menu [role="menuitem"]'))];
  return <div className="v2-studio-menu" role="menu" aria-label={`Scene ${at} actions`}
    onKeyDown={(event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { const list = items(), i = list.indexOf(document.activeElement as HTMLElement); if (i >= 0) { event.preventDefault(); list[(i + (event.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus(); } }
    }}>
    <form className="v2-studio-mi" onSubmit={(event) => { event.preventDefault(); if (valid) go({ op: 'setDuration', scene: scene.id, durationMs: Math.round(s * 1000) }, { scenes: [scene.id] }, `Hold scene ${at} for ${s} s`); }}>
      <label>{EDIT_TEXT.duration} <input ref={first} type="number" inputMode="decimal" min={1} max={120} step={0.5} value={seconds} aria-invalid={seconds !== '' && !valid} onChange={(event) => setSeconds(event.target.value)} /></label>
      <button type="submit" className="v2-board-action" disabled={!valid}>Set</button>
    </form>
    {scene.requestedMs !== undefined && <button type="button" role="menuitem" className="v2-studio-mi" onClick={() => go({ op: 'setDuration', scene: scene.id, durationMs: null }, { scenes: [scene.id] }, `Automatic duration for scene ${at}`)}>Automatic duration</button>}
    <hr />
    <button type="button" role="menuitem" className="v2-studio-mi" onClick={() => { onClose(); onInsert(); }}>Insert scene after…</button>
    <button type="button" role="menuitem" className="v2-studio-mi" disabled={!prev} onClick={() => prev && go({ op: 'moveScene', scene: scene.id, before: prev.id }, { story: true }, `Move scene ${at} up`)}>Move up</button>
    <button type="button" role="menuitem" className="v2-studio-mi" disabled={!next} onClick={() => next && go({ op: 'moveScene', scene: scene.id, before: edit.scenes[scene.index + 2]?.id ?? null }, { story: true }, `Move scene ${at} down`)}>Move down</button>
    <hr />
    <button type="button" role="menuitem" className="v2-studio-mi is-danger" disabled={count <= 1} onClick={() => go({ op: 'removeScene', scene: scene.id }, { story: true }, `Remove scene ${at}`)}>Remove scene…</button>
    <p className="v2-studio-note">{EDIT_TEXT.menuNote}</p>
  </div>;
}

const Spark = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /></svg>;
