import { useEffect, useRef, useState } from 'react';
import {
  colourName, parseEditPlan, sceneOf, scenesOf, scopeSummary,
  type AnyCanvasDocument, type Authorised, type CanvasDocument2, type CanvasSession, type EditBase, type EditPlan, type EditRequest, type Loss, type Op, type Scope, type SceneInfo, type Staged,
} from '@nx-learning/canvas-core';

/**
 * C3.5 AI scene editing state, shared by the web Creator Studio and the phone Studio (UI-21). The Studio captures the
 * scope from the user's action, settles the document, asks the planner with exactly the base, the scope, its summary
 * and the typed instruction (I14: never chat history), validates the plan and stages it on the session. Nothing changes
 * until Apply; Apply is one history entry and one save, and "saved" is said only once the server confirmed it.
 * Platform free: each app draws its own panel, banner and scene menu from this state.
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
export type Line = [string, string];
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
/** The customisation warning, worded for one replaced change or several (web and phone). */
export const LOSS_TEXT = {
  head: (k: number) => (k === 1 ? 'This replaces one of your own changes' : `This replaces ${k} of your own changes`),
  confirm: (k: number) => (k === 1 ? 'I understand my change above will be replaced. Undo brings it back.' : `I understand my ${k} changes above will be replaced. Undo brings them back.`),
  words: 'The words this changes',
  count: (k: number) => (k === 1 ? '1 replaces your own change' : `${k} replace your own changes`),
};
export const lineFor = (code: string, message?: string): Line => { const l = REFUSAL[code] ?? ['The edit was not made.', 'Nothing was changed.']; return [l[0], message || l[1]]; };

export type ScopeChoice = 'selection' | 'scene' | 'story';
/** The planner's answer (tutor-api's EditStoryResult, structurally: canvas libs do not import the tutor client). */
export type PlanResult = { ok: false; status: number; message: string } | { ok: true; answer: { plan: unknown } | { refusal: { code: string; message?: string; scenes?: string[] } } };
export type PlanEdit = (request: EditRequest, signal: AbortSignal) => Promise<PlanResult>;
export type Focusable = { focus(): void };
export type Busy = { kind: 'idle' } | { kind: 'settling' } | { kind: 'planning'; abort: AbortController } | { kind: 'refused'; line: Line; scenes?: string[] }
  | { kind: 'values' } | { kind: 'done'; saved: boolean; summary: string; doc: AnyCanvasDocument } | { kind: 'undone' };
export const two = (n: number) => String(n + 1).padStart(2, '0');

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
/** What a preview changes less than its words suggest, said in the banner: a duration is a floor (C3 contract), so one
 * shorter than the scene's drawing changes nothing; a new background shows only softly under a scene's colour wash. */
export function holdNotes(s: Staged): string[] {
  const scenes = scenesOf(s.preview, s.plan.base.story), secs = (x: number) => `${Math.round(x * 10) / 10} s`;
  return s.plan.ops.flatMap((o) => {
    if (o.op === 'setSceneSurface' && o.surface.paper && !o.surface.wash) {
      const x = scenes.find((y) => y.id === o.scene);
      return x?.frame.wash ? [`Scene ${two(x.index)} has a colour wash over its background, so the new colour shows softly. To change that too, ask to "make the wash ${colourName(o.surface.paper)}".`] : [];
    }
    const x = o.op === 'setDuration' && o.durationMs !== null ? scenes.find((y) => y.id === o.scene) : undefined;
    return x && o.op === 'setDuration' && o.durationMs !== null && x.effective * 1000 > o.durationMs + 1
      ? [`Scene ${two(x.index)} needs ${secs(x.effective)} to play, so it stays ${secs(x.effective)}. A duration can only hold a scene longer.`] : [];
  });
}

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
export function useStudioEdit<I extends Focusable = Focusable, B extends Focusable = Focusable>({ session, storyKey, scenes, current, selection, planEdit }: {
  session: CanvasSession; storyKey?: string; scenes: SceneInfo[]; current?: string; selection: string[]; planEdit?: PlanEdit;
}) {
  const [busy, setBusy] = useState<Busy>({ kind: 'idle' });
  const [instruction, setInstruction] = useState('');
  const [picked, setPicked] = useState<ScopeChoice | null>(null);
  const [confirmed, setConfirmed] = useState<string>();
  const [view, setView] = useState<'after' | 'before'>('after');
  const input = useRef<I>(null);
  const banner = useRef<B>(null);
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
    let res: PlanResult;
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
  // an apply the server did not confirm (offline, 409) becomes saved once the server acknowledges this very document (Keep mine, a resend)
  const saved = busy.kind === 'done' && (busy.saved || session.savedAs(busy.doc));
  const canUndo = busy.kind === 'done' && busy.doc === session.doc; // a later change (or a keyboard undo) takes the AI Undo away
  const undo = () => { if (canUndo && session.undo()) set({ kind: 'undone' }); };
  const askAgain = () => { set({ kind: 'idle' }); focus(); };
  const dismiss = () => set({ kind: 'idle' });

  return { busy, saved, instruction, setInstruction, choice, setChoice: setPicked, hasSelection, staged, stage, confirmed, setConfirmed, view, setView, input, banner,
    format2, submit, stop, local, cancel, apply, revalidate, undo, canUndo, askAgain, dismiss, scenes, current, canPlan: !!planEdit };
}
export type StudioEdit = ReturnType<typeof useStudioEdit>;


// one line of an owner's words: a heading's words differ a little in size for emphasis; its kicker is far smaller
const near = (a?: number, b?: number) => !a || !b || (a / b > 0.6 && b / a > 0.6);
/** What the member calls an object: its owner's words (a heading drawn word by word reads as one), else its kind. */
export const objectName = (doc: AnyCanvasDocument, scenes: SceneInfo[], id: string, key?: string) => {
  const e = doc.elements.find((x) => x.id === id);
  if (e) {
    const of = e.of, words = of && e.type === 'text' ? doc.elements.filter((x) => x.of?.[0] === of[0] && x.of[1] === of[1] && x.type === 'text' && near(x.size, e.size)).map((x) => (x.text ?? '').trim()).join(' ') : (e.text ?? '').trim();
    const t = words.split('\n')[0];
    if (t) return `“${t.length > 32 ? `${t.slice(0, 31)}…` : t}”`;
    // a shape by the words it carries: "DNS lookup card", "ask arrow" (self-test round 2: it read "Box" and "arrow")
    const kind = e.type === 'arrow' || e.type === 'line' ? 'arrow' : e.type === 'rect' ? 'card' : e.type;
    const named = of && doc.elements.find((x) => x.type === 'text' && x.of?.[0] === of[0] && x.of[1] === of[1] && (x.text ?? '').trim())?.text?.trim().split('\n')[0];
    return named ? `${named} ${kind}` : kind[0].toUpperCase() + kind.slice(1);
  }
  const s = scenes.find((x) => x.id === id) ?? doc.frames.find((f) => f.id === id);
  if (s) { const i = scenes.findIndex((x) => x.id === id); return i >= 0 ? `Scene ${two(i)} ${scenes[i].title}` : `A removed scene`; }
  return id === key ? 'Whole story' : id;
};
export const lossProperty = (l: Loss) => l.property ?? ({ duration: 'durationMs', retiredScene: 'scene', retiredElement: 'object', text: 'text' } as Record<string, string>)[l.kind] ?? l.kind;
const PROPERTY_LABEL: Record<string, string> = { durationMs: 'duration', stroke: 'colour', fill: 'fill', width: 'line width', dash: 'line style', rough: 'sketchiness', round: 'corners', opacity: 'opacity', size: 'text size', font: 'font', bold: 'bold', paper: 'background', glow: 'glow', wash: 'wash', theme: 'look' };
/** The changed property in words, for the loss list (lossProperty stays the key). */
export const lossLabel = (l: Loss) => PROPERTY_LABEL[lossProperty(l)] ?? lossProperty(l);
/** The hook's state, for a panel drawn apart from the component that holds it. */
export type StudioEditState<I extends Focusable = Focusable> = ReturnType<typeof useStudioEdit<I>>;
