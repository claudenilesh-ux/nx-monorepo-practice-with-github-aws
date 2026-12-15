/** @jest-environment node */
// C3.4 (03-c3-structured-ai-editing.spec.md revision 3, §4.6, §4.7, §5 C3.4, §6.2 R01-R06): settled staging, safe
// revalidation and one logical save, on the real CanvasSession, CanvasStore and DocumentSync with a fake server.
import {
  CanvasSession, canonical, compileLesson, parseCanvasDocument2, parseInstruction, sceneOf, scopeSummary, serializeCanvasDocument2, SAMPLES,
  type Authorised, type Board, type CanvasDocument2, type EditBase, type EditHost, type EditPlan, type Scope,
} from '@nx-learning/canvas-core';
import { BoardApiError, type DocumentSave } from '../src/app/ui-v2/board-api';
import type { LoadedCanvas } from '../src/app/ui-v2/canvas-api';
import { CanvasStore } from '../src/app/ui-v2/canvas-sync';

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
const S = EVC().frames.map((f) => f.id);
const one = (n: number): Scope => ({ scenes: [S[n]] });
const loaded = (revision: number, text: string): LoadedCanvas => ({ schemaVersion: 2, revision, text, document: JSON.parse(text), authority: { state: 'CANVAS', writable: true } } as LoadedCanvas);
const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('');
const deferred = () => { let resolve!: (v: { revision: number }) => void, reject!: (e: unknown) => void; const promise = new Promise<{ revision: number }>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = () => new Promise((r) => setTimeout(r, 0));

type World = Awaited<ReturnType<typeof world>>;
const opened: { dispose(): void }[] = [];
afterEach(() => { for (const o of opened.splice(0)) o.dispose(); }); // no autosave or backoff timer outlives its test
async function world() {
  const puts: DocumentSave[] = [];
  let answer: (r: DocumentSave) => Promise<{ revision: number }> = async (r) => ({ revision: r.expectedRevision + 1 });
  const flags = { project: 'p1', user: 'user_a', writable: true, draft: false, access: true };
  const store = new CanvasStore({
    canvasApi: { save: (_p, request) => { puts.push(request); return answer(request); } },
    boards: { save: async (_p, _d, r) => ({ revision: r.expectedRevision + 1 }) },
    projectId: 'p1', storeKey: KEY, draft: 'draft', canvas: loaded(3, TEXT), chat: { revision: 0, document: null }, writable: true,
    busy: () => false, onChange: () => undefined, onUnauthorized: () => undefined, onAccessLost: () => undefined, onReadOnly: () => undefined, local: null,
  });
  opened.push(store);
  const refuse = (async () => { throw new Error('no tutor'); }) as unknown as typeof fetch;
  const s = new CanvasSession({ endpoint: '/lesson', store, storeKey: KEY, fetch: refuse });
  await s.load();
  const host: EditHost = {
    sync: store.canvas, identity: () => ({ projectId: flags.project, user: flags.user }),
    writable: () => flags.writable, draftPending: () => flags.draft, access: async () => flags.access,
  };
  s.attachEdits(host);
  return { s, store, puts, flags, setAnswer: (f: typeof answer) => { answer = f; } };
}
const auth = (p: EditPlan): Authorised => ({ projectId: p.base.projectId, story: p.base.story, scope: p.scope, ops: [...new Set(p.ops.map((o) => o.op))] });
/** submit: settle, ask the deterministic planner with the captured base, as the Studio will */
async function ask(w: World, instruction: string, scope: Scope): Promise<EditPlan> {
  const r = await w.s.settle();
  if (r.ok === false) throw new Error(`settle ${r.reason}`);
  const base: EditBase = { ...r.base, story: 'cr' }, doc = w.s.doc as CanvasDocument2, sum = scopeSummary(doc, base, scope);
  if (sum.ok === false) throw new Error('summary');
  const res = parseInstruction(instruction, { base, scope, summary: sum.summary });
  if (!('plan' in res)) throw new Error(`refused ${JSON.stringify(res)}`);
  return res.plan;
}
async function staged(w: World, instruction: string, scope: Scope) {
  const plan = await ask(w, instruction, scope), r = await w.s.stageOps(plan, auth(plan));
  if (r.ok === false) throw new Error(`stage ${r.reason}`);
  return r.staged;
}
const inDoubt = (w: World) => (w.store.canvas as unknown as { inDoubt: DocumentSave | null }).inDoubt;
const pending = (w: World) => (w.store.canvas as unknown as { pending: string | null }).pending;
const docText = (w: World) => serializeCanvasDocument2(w.s.doc as CanvasDocument2);

describe('C3.4 settle (§4.6): refused while unsettled; nothing sent by the edit, nothing discarded', () => {
  const nudge = (w: World) => { const els = w.s.scene().els; w.s.edit(els.map((e, i) => (i === 0 ? { ...e, x: e.x + 5 } : e))); }; // a queued local edit

  it('a queued write not confirmed within the timeout: SAVING; its text stays the one being saved', async () => {
    const w = await world(), d = deferred();
    w.setAnswer(() => d.promise);
    nudge(w);
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'SAVING' });
    expect(w.puts).toHaveLength(1); // settle flushed the queue (§4.6) instead of waiting 1.5 s
    expect(w.puts[0].document).toBe(docText(w));
    expect(inDoubt(w)?.document).toBe(docText(w)); // in flight, untouched
  });
  it('a save in flight: SAVING', async () => {
    const w = await world(), d = deferred();
    w.setAnswer(() => d.promise);
    nudge(w); w.s['save'](); w.store.canvas.flushNow();
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'SAVING' });
    expect(w.puts).toHaveLength(1);
  });
  it('a save in doubt (network loss): IN_DOUBT; the in-doubt request is kept for its resend', async () => {
    const w = await world();
    w.setAnswer(async () => { throw new Error('network'); });
    nudge(w);
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'IN_DOUBT' });
    const kept = inDoubt(w);
    expect(kept?.document).toBe(docText(w));
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'IN_DOUBT' });
    expect(inDoubt(w)).toBe(kept); // same operationId, never discarded or replaced
    expect(w.puts).toHaveLength(1); // the error backoff is not bypassed
  });
  it.each([
    ['REVISION_CONFLICT', 'CONFLICT'], ['VALIDATION_ERROR', 'REJECTED'],
  ] as const)('%s open: %s, and nothing more is sent', async (code, reason) => {
    const w = await world();
    w.setAnswer(async () => { throw new BoardApiError(code, code === 'REVISION_CONFLICT' ? 4 : undefined); });
    nudge(w);
    expect(await w.s.settle(30)).toEqual({ ok: false, reason });
    const text = pending(w);
    expect(await w.s.settle(30)).toEqual({ ok: false, reason });
    expect(w.puts).toHaveLength(1);
    expect(pending(w)).toBe(text); // the member's text is kept for the existing recovery
  });
  it('a definitive error (not in doubt): ERROR', async () => {
    const w = await world();
    w.setAnswer(async () => { throw new BoardApiError('UNSUPPORTED_FORMAT'); });
    nudge(w);
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'ERROR' });
  });
  it('a draft offer pending, an answer streaming, a read-only route: refused before anything is flushed', async () => {
    const w = await world();
    nudge(w);
    w.flags.draft = true;
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'DRAFT_PENDING' });
    w.flags.draft = false; (w.s as unknown as { generating: boolean }).generating = true;
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'GENERATING' });
    (w.s as unknown as { generating: boolean }).generating = false; w.flags.writable = false;
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'READ_ONLY' });
    expect(w.puts).toHaveLength(0);
  });
  it('another stage exists: STAGED for planning', async () => {
    const w = await world();
    await staged(w, 'make the heading orange', one(2));
    expect(await w.s.settle(30)).toEqual({ ok: false, reason: 'STAGED' });
  });
});

describe('C3.4 base (§4.6): revision and hash come from one server confirmation', () => {
  it('a save acknowledged while settling: the base is the acknowledged pair, never the old revision with the new text', async () => {
    const w = await world(), d = deferred();
    w.setAnswer(() => d.promise);
    const els = w.s.scene().els; w.s.edit(els.map((e, i) => (i === 0 ? { ...e, x: e.x + 5 } : e)));
    const settling = w.s.settle(2000);
    await flush();
    expect(w.puts).toHaveLength(1);
    d.resolve({ revision: 4 }); // the interleaved acknowledgement
    const r = await settling;
    expect(r).toEqual({ ok: true, base: { projectId: 'p1', revision: 4, documentHash: await sha(w.puts[0].document) } });
    expect(w.store.canvas.savedText).toBe(w.puts[0].document);
  });
  it('the unchanged load: revision 3 with the hash of the loaded text', async () => {
    const w = await world();
    expect(await w.s.settle()).toEqual({ ok: true, base: { projectId: 'p1', revision: 3, documentHash: await sha(TEXT) } });
  });
});

describe('C3.4 apply (§4.6): one history entry, one logical save', () => {
  it('R06 / losses: Apply without the digest is CONFIRMATION_REQUIRED, with no PUT', async () => {
    const w = await world(), st = await staged(w, 'make the heading orange', one(2));
    expect(st.report.losses.length).toBeGreaterThan(0);
    expect(await w.s.applyStaged()).toEqual({ ok: false, reason: 'CONFIRMATION_REQUIRED' });
    expect(await w.s.applyStaged('0'.repeat(64))).toEqual({ ok: false, reason: 'CONFIRMATION_REQUIRED' });
    expect(w.puts).toHaveLength(0);
  });
  it('Apply: its own stage does not block it; one history entry, exactly one PUT, undo and redo byte-exact', async () => {
    const w = await world(), st = await staged(w, 'make the heading orange', one(2)), entries = w.s.history.entries;
    expect(w.s.editLocked).toBe(true);
    expect(await w.s.applyStaged(st.lossDigest)).toEqual({ ok: true, saved: true, revision: 4 });
    const after = serializeCanvasDocument2(st.preview);
    expect(w.puts).toHaveLength(1);
    expect(w.puts[0]).toMatchObject({ expectedRevision: 3, document: after });
    expect(w.s.history.entries).toBe(entries + 1);
    expect(w.store.canvas.view()).toEqual({ ok: true, revision: 4, text: after });
    expect(w.s.stageState).toBe('none');
    expect(w.s.undo()).toBe(true);
    expect(docText(w)).toBe(TEXT);
    expect(w.s.redo()).toBe(true);
    expect(docText(w)).toBe(after);
  });
  it('a timeout: the resend carries the same operationId, revision and text; the server replays the receipt (one logical save)', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] }); // WebCrypto digests finish on the real loop
    const until = async (done: () => boolean) => { for (let i = 0; i < 500 && !done(); i++) await new Promise((r) => setImmediate(r)); };
    try {
      const w = await world(), st = await staged(w, 'make the heading orange', one(2));
      let first = true;
      w.setAnswer(async (r) => { if (first) { first = false; throw new Error('timeout'); } return { revision: r.expectedRevision + 1 }; }); // committed, then replayed
      const applying = w.s.applyStaged(st.lossDigest);
      await until(() => w.puts.length > 0 && w.store.canvas.state.status === 'error');
      expect(w.puts).toHaveLength(1);
      expect(w.s.stageState).toBe('applying');
      expect(w.s.editLocked).toBe(true);
      await jest.advanceTimersByTimeAsync(10_000); // BACKOFF_MS[0]
      expect(await applying).toEqual({ ok: true, saved: true, revision: 4 });
      expect(w.puts).toHaveLength(2);
      expect(w.puts[1]).toEqual(w.puts[0]);
      expect(new Set(w.puts.map((p) => p.operationId)).size).toBe(1);
      expect(w.store.canvas.view()).toMatchObject({ ok: true, revision: 4 });
    } finally { jest.useRealTimers(); }
  });
  it('a 409 goes to the existing conflict state: applied but not saved, with no automatic second save', async () => {
    const w = await world(), st = await staged(w, 'make the heading orange', one(2));
    w.setAnswer(async () => { throw new BoardApiError('REVISION_CONFLICT', 5); });
    expect(await w.s.applyStaged(st.lossDigest)).toEqual({ ok: true, saved: false, reason: 'CONFLICT' }); // applied here, never reported as saved
    expect(w.store.canvas.state.status).toBe('conflict');
    await flush();
    expect(w.puts).toHaveLength(1);
    expect(w.s.stageState).toBe('none');
  });
  it('Apply while an answer streams: NOT_SETTLED, the stage is kept, no PUT', async () => {
    const w = await world(), st = await staged(w, 'make the heading orange', one(2));
    (w.s as unknown as { generating: boolean }).generating = true;
    expect(await w.s.applyStaged(st.lossDigest)).toEqual({ ok: false, reason: 'NOT_SETTLED' });
    expect(w.s.stageState).toBe('staged');
    expect(w.puts).toHaveLength(0);
  });
  it('the board is read-only while staged: a local edit is ignored', async () => {
    const w = await world();
    await staged(w, 'make the heading orange', one(2));
    const before = w.s.doc, els = w.s.scene().els;
    w.s.edit(els.slice(1));
    expect(w.s.doc).toBe(before);
  });
});

describe('C3.4 stale (§4.6, §4.7)', () => {
  it('after an epoch change (undo): stale; Apply is STALE with no PUT', async () => {
    const w = await world();
    const els = w.s.scene().els; w.s.checkpoint(); w.s.edit(els.map((e, i) => (i === 0 ? { ...e, x: e.x + 5 } : e)));
    const st = await staged(w, 'make the heading orange', one(2));
    const puts = w.puts.length;
    w.s.undo();
    expect(w.s.stageState).toBe('stale');
    expect(await w.s.applyStaged(st.lossDigest)).toEqual({ ok: false, reason: 'STALE' });
    expect(w.puts).toHaveLength(puts);
  });
  it('after a revision change: stale; Apply is STALE with no PUT', async () => {
    const w = await world(), st = await staged(w, 'make the heading orange', one(2));
    w.store.canvas.rebase(4, TEXT); // the server's revision moved on (same text)
    expect(w.s.stageState).toBe('stale');
    expect(await w.s.applyStaged(st.lossDigest)).toEqual({ ok: false, reason: 'STALE' });
    expect(w.puts).toHaveLength(0);
  });
});

describe('C3.4 revalidate (§4.7 V-a..V-f, R01-R05)', () => {
  // the remote change the member sees after Load latest / a newer load: the document as the server now holds it
  const remote = async (w: World, change: (d: CanvasDocument2) => void) => {
    const d = structuredClone(w.s.doc) as CanvasDocument2;
    change(d);
    w.s.recover(d); // epoch moves on; the session saves it and the server confirms
    w.store.canvas.flushNow();
    await w.store.canvas.quiet(1000);
    expect(w.store.canvas.view().ok).toBe(true);
  };
  it('R03 / V-a: a project switch: IDENTITY_CHANGED and the stage is discarded', async () => {
    const w = await world();
    await staged(w, 'make the heading orange', one(2));
    w.flags.project = 'p2';
    expect(await w.s.revalidate()).toEqual({ ok: false, reason: 'IDENTITY_CHANGED' });
    expect(w.s.stageState).toBe('none');
  });
  it('V-a: another signed-in user, or the story gone (re-keyed): IDENTITY_CHANGED', async () => {
    const w = await world();
    await staged(w, 'make the heading orange', one(2));
    w.flags.user = 'user_b';
    expect(await w.s.revalidate()).toEqual({ ok: false, reason: 'IDENTITY_CHANGED' });
    const v = await world();
    await staged(v, 'make the heading orange', one(2));
    await remote(v, (d) => { d.lessons[0] = { ...d.lessons[0], key: 'ck' }; d.frames = d.frames.map((f) => ({ ...f, lesson: 'ck' })); d.elements = d.elements.map((e) => (e.of ? { ...e, of: ['ck', ...e.of.slice(1)] as typeof e.of } : e)); });
    expect(await v.s.revalidate()).toMatchObject({ ok: false });
    expect(v.s.stageState).toBe('none');
  });
  it('R04 / V-b: downgraded to Viewer: ACCESS_LOST, no PUT', async () => {
    const w = await world();
    await staged(w, 'make the heading orange', one(2));
    w.flags.access = false;
    expect(await w.s.revalidate()).toEqual({ ok: false, reason: 'ACCESS_LOST' });
    expect(w.s.stageState).toBe('none');
    expect(w.puts).toHaveLength(0);
  });
  it('R05 / V-d: a target removed by a history step: TARGET_GONE', async () => {
    const w = await world(), heads = (await staged(w, 'reset this heading to the generated style', one(2))).plan;
    w.s.cancelStaged();
    const target = (heads.ops[0] as { target: { elements: string[] } }).target.elements[0];
    w.s.checkpoint(); w.s.edit(w.s.scene().els.filter((e) => e.id !== target)); // removes it (history entry)
    expect(w.s.undo()).toBe(true);                                             // back: the target exists again
    await staged(w, 'reset this heading to the generated style', one(2));
    expect(w.s.redo()).toBe(true);                                             // the history step removes it
    expect(await w.s.revalidate()).toEqual({ ok: false, reason: 'TARGET_GONE' });
    expect(w.puts.filter((p) => p.document === docText(w)).length).toBeGreaterThan(0); // only the member's own redo was saved
  });
  it('R01 / V-e: "bigger" after a manual size change elsewhere: VALUES_CHANGED (no compounded ×1.25)', async () => {
    const w = await world(), st = await staged(w, 'make the heading bigger', one(1));
    const ids = (st.plan.ops[0] as { target: { elements: string[] } }).target.elements;
    await remote(w, (d) => { d.elements = d.elements.map((e) => (ids.includes(e.id) ? { ...e, size: (e.size ?? 20) + 7, edited: [...new Set([...(e.edited ?? []), 'size' as const])].sort() } : e)); });
    const puts = w.puts.length;
    expect(await w.s.revalidate()).toEqual({ ok: false, reason: 'VALUES_CHANGED' });
    expect(w.s.stageState).toBe('none');
    expect(w.puts).toHaveLength(puts);
  });
  it('R02 / V-f: an unrelated scene changed: a new preview and a new digest; the old confirmation is rejected', async () => {
    const w = await world(), st = await staged(w, 'make the heading orange', one(2));
    await remote(w, (d) => { d.frames[0] = { ...d.frames[0], paper: '#fefce8' }; });
    expect(w.s.stageState).toBe('stale');
    const r = await w.s.revalidate();
    if (r.ok === false) throw new Error(r.reason);
    expect(r.staged.lossDigest).not.toBe(st.lossDigest);
    expect(r.staged.base.revision).toBe(4);
    expect(r.staged.preview.frames[0].paper).toBe('#fefce8'); // built on the current document
    expect(w.s.stageState).toBe('staged');
    const puts = w.puts.length;
    expect(await w.s.applyStaged(st.lossDigest)).toEqual({ ok: false, reason: 'CONFIRMATION_REQUIRED' });
    expect(await w.s.applyStaged(r.staged.lossDigest)).toMatchObject({ ok: true, saved: true });
    expect(w.puts).toHaveLength(puts + 1);
  });
  it('V-f: a stage with no losses still gets a new digest on revalidation', async () => {
    const w = await world(), st = await staged(w, 'hold scene 4 for 8 seconds', one(3));
    expect(st.report.losses).toEqual([]);
    await remote(w, (d) => { d.frames[0] = { ...d.frames[0], paper: '#fefce8' }; });
    const r = await w.s.revalidate();
    expect(r.ok && r.staged.lossDigest !== st.lossDigest).toBe(true);
  });
});

describe('C3.4 review (Codex PR 66)', () => {
  const remote = async (w: World, change: (d: CanvasDocument2) => void) => {
    const d = structuredClone(w.s.doc) as CanvasDocument2;
    change(d);
    w.s.recover(d);
    w.store.canvas.flushNow();
    await w.store.canvas.quiet(1000);
  };
  const stage = async (w: World, ops: EditPlan['ops'], scope: Scope) => {
    const r = await w.s.settle();
    if (r.ok === false) throw new Error(r.reason);
    const plan: EditPlan = { v: 1, base: { ...r.base, story: 'cr' }, scope, ops, summary: 'test' }, s = await w.s.stageOps(plan, auth(plan));
    if (s.ok === false) throw new Error(`stage ${s.reason}`);
    return s.staged;
  };
  it('V-e: a target already at its value is a precondition too: changed elsewhere, VALUES_CHANGED', async () => {
    const w = await world();
    await stage(w, [{ op: 'setDuration', scene: S[1], durationMs: 6000 }, { op: 'setDuration', scene: S[0], durationMs: 7000 }], { scenes: [S[0], S[1]] });
    await remote(w, (d) => { d.frames[1] = { ...d.frames[1], durationMs: 9000 }; });
    expect(await w.s.revalidate()).toEqual({ ok: false, reason: 'VALUES_CHANGED' });
  });
  it('an inserted scene revalidates after an unrelated change (its new frame is not a precondition)', async () => {
    const w = await world();
    await stage(w, [{ op: 'insertScene', after: S[2], step: { say: 'Pollen hitches a ride.', scene: { kicker: 'Next', head: 'Then pollen travels' } } }], { story: true });
    await remote(w, (d) => { d.frames[0] = { ...d.frames[0], paper: '#fefce8' }; });
    const r = await w.s.revalidate();
    expect(r.ok).toBe(true);
    expect(w.s.stageState).toBe('staged');
  });
  it('no story is created while a stage is open or its save is in flight', async () => {
    const w = await world(), messages = () => (w.s as unknown as { messages: unknown[] }).messages.length, before = messages();
    const st = await staged(w, 'make the heading orange', one(2));
    await w.s.createStory({ brief: 'bees' } as never);
    expect(messages()).toBe(before);
    const gate = deferred();
    w.setAnswer(() => gate.promise);
    const applying = w.s.applyStaged(st.lossDigest);
    for (let i = 0; i < 50 && w.s.stageState !== 'applying'; i++) await flush();
    expect(w.s.stageState).toBe('applying');
    await w.s.createStory({ brief: 'bees' } as never);
    expect(messages()).toBe(before);
    gate.resolve({ revision: 4 });
    await applying;
  });
});

describe('C3.4 cancel and late answers: zero PUTs', () => {
  it('Cancel while planning: the late plan is dropped', async () => {
    const w = await world(), plan = await ask(w, 'make the heading orange', one(2));
    w.s.cancelStaged();
    expect(await w.s.stageOps(plan, auth(plan))).toEqual({ ok: false, reason: 'NOT_PLANNING' });
    expect(w.s.stageState).toBe('none');
    expect(w.puts).toHaveLength(0);
  });
  it('a local change while planning: the answer is stale and dropped', async () => {
    const w = await world(), plan = await ask(w, 'make the heading orange', one(2));
    w.s.edit(w.s.scene().els.map((e, i) => (i === 0 ? { ...e, x: e.x + 5 } : e)));
    expect(await w.s.stageOps(plan, auth(plan))).toEqual({ ok: false, reason: 'STALE' });
  });
  it('a plan for another base is refused (BASE_MISMATCH)', async () => {
    const w = await world(), plan = await ask(w, 'make the heading orange', one(2));
    const other = { ...plan, base: { ...plan.base, revision: 2 } };
    expect(await w.s.stageOps(other, auth(other))).toEqual({ ok: false, reason: 'BASE_MISMATCH' });
  });
  it('Cancel a staged preview: nothing written, nothing sent', async () => {
    const w = await world();
    await staged(w, 'make the heading orange', one(2));
    w.s.cancelStaged();
    expect(w.s.stageState).toBe('none');
    expect(docText(w)).toBe(TEXT);
    await flush();
    expect(w.puts).toHaveLength(0);
    expect(JSON.stringify(canonical(w.s.doc))).toBe(JSON.stringify(canonical(JSON.parse(TEXT))));
  });
});

describe('C3.4 review 2 (Codex PR 66 head e78316f): revalidation keeps footer and learner-element targets', () => {
  const remote = async (w: World, change: (d: CanvasDocument2) => void) => {
    const d = structuredClone(w.s.doc) as CanvasDocument2;
    change(d);
    w.s.recover(d);
    w.store.canvas.flushNow();
    await w.store.canvas.quiet(1000);
  };
  const stage = async (w: World, ops: EditPlan['ops'], scope: Scope) => {
    const r = await w.s.settle();
    if (r.ok === false) throw new Error(r.reason);
    const plan: EditPlan = { v: 1, base: { ...r.base, story: 'cr' }, scope, ops, summary: 'test' }, s = await w.s.stageOps(plan, auth(plan));
    if (s.ok === false) throw new Error(`stage ${s.reason}`);
  };
  it('a staged footer text edit revalidates after an unrelated change', async () => {
    const w = await world();
    await stage(w, [{ op: 'setText', item: 'footer', field: 'text', text: 'Thank a bee today' }], { story: true });
    await remote(w, (d) => { d.frames[0] = { ...d.frames[0], paper: '#fefce8' }; });
    expect((await w.s.revalidate()).ok).toBe(true);
  });
  it('a staged style edit on a selected learner element revalidates after an unrelated change', async () => {
    const w = await world();
    await remote(w, (d) => { const f = d.frames[1], src = d.elements.find((e) => e.type === 'rect') as CanvasDocument2['elements'][number]; const mine = { ...src, id: 'learner-box', x: f.x + 20, y: f.y + 20, w: 40, h: 40 } as Record<string, unknown>; delete mine.of; delete mine.edited; d.elements.push(mine as never); });
    await stage(w, [{ op: 'setStyle', target: { elements: ['learner-box'] }, style: { stroke: '#d62828' } }], { scenes: [S[1]], elements: ['learner-box'] });
    await remote(w, (d) => { d.frames[0] = { ...d.frames[0], paper: '#fefce8' }; });
    expect((await w.s.revalidate()).ok).toBe(true);
  });
  it('a scene-target style edit in a selection scope keeps its preview when an unselected element of that scene changes (Codex PR 66 delta)', async () => {
    const w = await world();
    const doc = w.s.doc as CanvasDocument2, frames = doc.frames.filter((f) => f.lesson === 'cr');
    const [picked, other] = doc.elements.filter((e) => e.of?.[0] === 'cr' && !e.of[2] && sceneOf(e, frames) === S[1]).map((e) => e.id);
    await stage(w, [{ op: 'setStyle', target: { scene: S[1] }, style: { stroke: '#d62828' } }], { scenes: [S[1]], elements: [picked] });
    await remote(w, (d) => { const i = d.elements.findIndex((e) => e.id === other); d.elements[i] = { ...d.elements[i], stroke: '#2563eb' } as never; });
    expect((await w.s.revalidate()).ok).toBe(true);
  });
});

describe('C3.4 review 3 (Codex PR 66 head 954b437)', () => {
  const remote = async (w: World, change: (d: CanvasDocument2) => void) => {
    const d = structuredClone(w.s.doc) as CanvasDocument2;
    change(d);
    w.s.recover(d);
    w.store.canvas.flushNow();
    await w.store.canvas.quiet(1000);
  };
  it('a heading colour preview survives an unrelated duration change in the same scene (only written frame keys are preconditions)', async () => {
    const w = await world();
    await staged(w, 'make the heading red', one(1));
    await remote(w, (d) => { d.frames[1] = { ...d.frames[1], durationMs: 9000 }; });
    const r = await w.s.revalidate();
    expect(r.ok).toBe(true);
  });
  it('a duration preview is still dropped when that duration changed elsewhere', async () => {
    const w = await world();
    await staged(w, 'hold this scene for 8 seconds', one(1));
    await remote(w, (d) => { d.frames[1] = { ...d.frames[1], durationMs: 9000 }; });
    expect((await w.s.revalidate()).ok).toBe(false);
  });
  it('a staged scene removal is dropped when that scene changed elsewhere (round 4: retired frames are preconditions)', async () => {
    const w = await world(), r = await w.s.settle();
    if (r.ok === false) throw new Error(r.reason);
    const plan: EditPlan = { v: 1, base: { ...r.base, story: 'cr' }, scope: { story: true }, ops: [{ op: 'removeScene', scene: S[1] }], summary: 'remove' }, st = await w.s.stageOps(plan, auth(plan));
    if (st.ok === false) throw new Error(st.reason);
    await remote(w, (d) => { d.frames[1] = { ...d.frames[1], durationMs: 9000 }; });
    const v = await w.s.revalidate();
    expect(v.ok).toBe(false);
    expect((v as { reason: string }).reason).toBe('VALUES_CHANGED');
  });
  it('a story requested while Apply waits for its save acknowledgement starts nothing (the createStory lock)', async () => {
    const w = await world(), d = deferred();
    await staged(w, 'make the heading red', one(1));
    w.setAnswer(() => d.promise);
    const applying = w.s.applyStaged(w.s.staged?.lossDigest);
    for (let i = 0; i < 10 && !w.puts.length; i++) await flush();
    expect([w.puts.length, w.s.editLocked]).toEqual([1, true]); // the save is in flight: Apply holds the lock
    const messages = w.s.messages.length, text = docText(w);
    await w.s.createStory({ brief: 'bees and flowers', style: 'creative' } as never);
    expect([w.s.busy, w.s.messages.length, docText(w)]).toEqual([false, messages, text]);
    d.resolve({ revision: 4 });
    expect((await applying).ok).toBe(true);
    expect(w.puts).toHaveLength(1);
  });
  it('a staged background reset is dropped when the scene theme beneath it changed (round 5: reset reads the theme)', async () => {
    const w = await world(), r = await w.s.settle();
    if (r.ok === false) throw new Error(r.reason);
    const plan: EditPlan = { v: 1, base: { ...r.base, story: 'cr' }, scope: one(0), ops: [{ op: 'resetToGenerated', target: { scene: S[0] }, keys: ['paper'] }], summary: 'reset' }, st = await w.s.stageOps(plan, auth(plan));
    if (st.ok === false) throw new Error(st.reason);
    await remote(w, (d) => { d.frames[0] = { ...d.frames[0], theme: { accent: '#0f766e' } }; });
    const v = await w.s.revalidate();
    expect((v as { reason?: string }).reason).toBe('VALUES_CHANGED');
  });
  it('a staged background reset survives an unrelated heading style change in that scene (round 6: frame-only reads)', async () => {
    const w = await world(), r = await w.s.settle();
    if (r.ok === false) throw new Error(r.reason);
    const plan: EditPlan = { v: 1, base: { ...r.base, story: 'cr' }, scope: one(0), ops: [{ op: 'resetToGenerated', target: { scene: S[0] }, keys: ['paper'] }], summary: 'reset' }, st = await w.s.stageOps(plan, auth(plan));
    if (st.ok === false) throw new Error(st.reason);
    await remote(w, (d) => { d.elements = d.elements.map((e) => (e.of?.[1] === 'hook' && e.type === 'text' ? { ...e, bold: true, edited: [...new Set([...(e.edited ?? []), 'bold' as const])].sort() } : e)); });
    expect((await w.s.revalidate()).ok).toBe(true);
  });
  it('a heading colour preview survives a bold change to the same heading (round 7: element dependencies only)', async () => {
    const w = await world();
    await staged(w, 'make the heading red', one(1));
    const heads = new Set(w.s.staged?.report.changed.elements);
    await remote(w, (d) => { d.elements = d.elements.map((e) => (heads.has(e.id) ? { ...e, bold: true, edited: [...new Set([...(e.edited ?? []), 'bold' as const])].sort() } : e)); });
    expect((await w.s.revalidate()).ok).toBe(true);
  });
  it('a heading colour preview is dropped when that heading was recoloured elsewhere', async () => {
    const w = await world();
    await staged(w, 'make the heading red', one(1));
    const heads = new Set(w.s.staged?.report.changed.elements);
    await remote(w, (d) => { d.elements = d.elements.map((e) => (heads.has(e.id) ? { ...e, stroke: '#1d4ed8', edited: [...new Set([...(e.edited ?? []), 'stroke' as const])].sort() } : e)); });
    expect((await w.s.revalidate() as { reason?: string }).reason).toBe('VALUES_CHANGED');
  });
  it('a recolour preview is dropped when the same colour came back as an override elsewhere (round 8: override flags read)', async () => {
    const w = await world();
    await staged(w, 'make the heading red', one(1));
    const heads = new Set(w.s.staged?.report.changed.elements);
    await remote(w, (d) => { d.elements = d.elements.map((e) => (heads.has(e.id) ? { ...e, edited: [...new Set([...(e.edited ?? []), 'stroke' as const])].sort() } : e)); });
    expect((await w.s.revalidate() as { reason?: string }).reason).toBe('VALUES_CHANGED');
  });
  it('a staged scene removal is dropped when an override was added elsewhere at the same value (round 9)', async () => {
    const w = await world(), r = await w.s.settle();
    if (r.ok === false) throw new Error(r.reason);
    const plan: EditPlan = { v: 1, base: { ...r.base, story: 'cr' }, scope: { story: true }, ops: [{ op: 'removeScene', scene: S[1] }], summary: 'remove' }, st = await w.s.stageOps(plan, auth(plan));
    if (st.ok === false) throw new Error(st.reason);
    await remote(w, (d) => { d.frames[1] = { ...d.frames[1], edited: ['paper'] }; });
    expect((await w.s.revalidate() as { reason?: string }).reason).toBe('VALUES_CHANGED');
  });
  it('a story that finishes while an AI edit is open never lands', async () => {
    const w = await world();
    await staged(w, 'make the heading red', one(1));
    const before = docText(w), reply = { role: 'tutor' as const, text: 'done' };
    const landed = (w.s as unknown as { land(d: unknown, r: unknown, c: boolean): boolean }).land({ header: {}, steps: [] }, reply, true);
    expect(landed).toBe(false);
    expect(docText(w)).toBe(before);
    expect(w.s.stageState).toBe('staged');
  });
});
