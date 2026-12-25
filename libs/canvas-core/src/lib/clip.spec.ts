// V3.06 stage 1: a Creative story as one clip (S1, S3, S4, S7, S8 of 01-story-clips.spec.md).
import { cleanPic, startBoard } from './board';
import { CanvasSession } from './canvas-session';
import { PHRASE_WORDS, clipPalette, clipPlan, contrastOf, layersAt, phrasesOf, deeper, inkOn } from './clip';
import { ARRANGEMENTS, layFor } from './clip-scene';
import { compileLesson, scriptOf } from './compile';
import { EMPTY_DOCUMENT, parseAnyCanvasDocument } from './document';
import { fromShot } from './elements';
import { SAMPLES } from './samples';
import { filmOf, type Film } from './timeline';

const { steps, ...board } = SAMPLES.creative;
const docOf = (clip?: number, add: (o: Record<string, unknown>, n: number) => Record<string, unknown> = (o) => o, shape: 'portrait' | 'landscape' | undefined = 'portrait') => {
  let n = 0;
  const c = compileLesson({ key: 'k', header: { board: { ...board, ...(clip !== undefined && { clip }) } }, steps: steps.map((s) => ({ ...s, add: s.add.map((i) => (i.type === 'scene' ? add({ ...i }, n++) : i)) })), shape });
  if (!c.ok) throw new Error('not compiled');
  return { format: 1 as const, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
};
const filmed = (...a: Parameters<typeof docOf>) => filmOf(docOf(...a) as never, 'k') as Film;
const PIC = [{ s: 'circle', x: 50, y: 50, r: 40, fill: '#ff8800' }, { s: 'rect', x: 30, y: 30, w: 30, h: 30, fill: '#2244aa' }];

test('a story without a clip number plays as before', () => {
  const f = filmed();
  expect(f.clip).toBeUndefined();
  expect(f.pages.map((p) => p.glow)).toEqual(['#7048e8', '#74c0fc', '#7048e8', '#74c0fc', '#7048e8']);
});

test('neighbouring scenes never share an arrangement', () => {
  const same: unknown[] = [];
  for (let seed = 0; seed < 300; seed++) for (let n = 1; n < 12; n++) if (layFor(seed, n) % ARRANGEMENTS === layFor(seed, n - 1) % ARRANGEMENTS) same.push([seed, n]);
  expect(same).toEqual([]);
});

test('every palette is readable: words and accent on the page and on the ground', () => {
  const bad: unknown[] = [];
  for (let seed = 0; seed < 360; seed++) for (const night of [false, true]) {
    const { paper, glow } = clipPalette(seed, night);
    for (const back of [paper, deeper(paper, 0.13)]) if (contrastOf(glow, back) < 4.4 || contrastOf(inkOn(paper), back) < 7) bad.push([seed, night]);
  }
  expect(bad).toEqual([]);
});

test('captions: at most 7 words, every word said once, in time order', () => {
  const text = 'Before 2017, models read one word at a time, and by the ninth word the first word keeps only about a fifth of its memory.';
  const p = phrasesOf({ text, start: 2, end: 12 });
  expect(p.flatMap((x) => x.words).join(' ')).toBe(text);
  expect(Math.max(...p.map((x) => x.words.length))).toBeLessThanOrEqual(PHRASE_WORDS);
  expect(p[0].start).toBe(2); expect(p.at(-1)?.end).toBeCloseTo(12);
  p.slice(1).forEach((x, i) => expect(x.start).toBeCloseTo(p[i].end));
});

test('the closing line is on the page, not also a caption', () => {
  expect(clipPlan(filmed(7)).phrases.some((p) => p.words.join(' ').includes('protect your plate'))).toBe(false);
});

test('the camera never jumps: small steps between frames, no gap at a join', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const f = filmed(seed, (o) => ({ ...o, widget: undefined, anim: undefined, pic: PIC })), joins = new Set(clipPlan(f).scenes.slice(1).map((s) => s.join));
    expect(joins.size).toBeGreaterThan(1);
    let was = new Map<unknown, number>(), jumps = 0, bare = 0;
    for (let t = 0; t < f.duration; t += 1 / 60) {
      const layers = layersAt(f, t);
      if (!layers.some((l) => l.alpha === 1 && l.hole === undefined)) bare++; // the frame is always covered
      for (const l of layers) { const old = was.get(l.scene); if (old && Math.abs(l.z / old - 1) > 0.13) jumps++; }
      was = new Map(layers.map((l) => [l.scene, l.z]));
    }
    expect({ jumps, bare }).toEqual({ jumps: 0, bare: 0 });
  }
});

test('the view changes at least every 5 seconds while a drawing is on screen', () => {
  const f = filmed(3, (o) => ({ ...o, widget: undefined, anim: undefined, pic: PIC }));
  for (const s of clipPlan(f).scenes) { const foot = s.els.filter((e) => (e as { of?: string[] }).of?.[1] === 'footer').map((e) => f.born.get(e.id) as number).slice(0, 1), at = [...s.keys.map((k) => k.at), ...(foot.length ? foot : [s.end])]; /* then the closing line is held to the end, to be read */ at.slice(1).forEach((x, i) => expect(x - at[i]).toBeLessThanOrEqual(5)); }
});

test('a drawing is saved in the document, comes back from it, and a scene still waiting for one shows a moving diagram', () => {
  const doc = docOf(9, (o, n) => (n === 1 ? { ...o, widget: undefined, anim: undefined, pic: PIC } : n === 2 ? { ...o, widget: undefined, anim: undefined, idea: 'an apple' } : o));
  expect(doc.lessons[0].pictures).toEqual(['carry']);
  const back = scriptOf(doc as never, 'k');
  const again = compileLesson({ ...back!, key: 'k', shape: 'portrait' });
  expect(again.ok && again.elements.length).toBe(doc.elements.length);
  expect(filmOf(doc as never, 'k')!.els.filter((e) => (e as { of?: string[] }).of?.[1] === 'crops').some((e) => e.type === 'anim')).toBe(true);
});

test('a scene with an idea keeps its drawing when it is saved, and an item written without its list is still a scene', () => {
  const doc = docOf(9, (o) => ({ ...o, widget: undefined, anim: undefined, idea: 'an apple', pic: PIC }));
  expect(doc.lessons[0].pictures).toHaveLength(5);
  expect(parseAnyCanvasDocument({ ...EMPTY_DOCUMENT, ...doc })).toMatchObject({ ok: true }); // it was refused (INVALID_SEMANTICS), so no AI drawing ever reached the story
  const page = startBoard({ board: { style: 'creative', title: 't', clip: 5 } });
  expect(page.add({ say: 'One.', add: { id: 'a', type: 'scene', at: 0, head: 'One' } })).toBe(true);
  expect(page.shots).toHaveLength(1);
});

test('a picture checked twice (by the server, then the app) stays the same: a red route is not filled in', () => {
  const once = cleanPic([...PIC, { s: 'line', pts: [[20, 80], [35, 30], [80, 20]], curve: true, color: '#ef4444' }])!;
  expect(once.at(-1)).toEqual({ d: expect.any(String), color: '#ef4444' });
  expect(cleanPic(once)).toEqual(once);
});

test('every scene of a new story gets the drawing the AI sent, the last one too, where the first object comes back', async () => {
  const ids = ['a', 'b', 'c', 'd'], lines = [{ board: { style: 'creative', title: 't' } }, ...ids.map((id, n) => { const i = { id, type: 'scene', at: 0, head: `Scene ${id}`, idea: `thing ${id}` }; return { say: `Scene ${id} is here.`, add: n === 3 ? i : [i] }; })].map((x) => JSON.stringify(x)).join('\n');
  const s = new CanvasSession({ endpoint: 'http://x/lesson', fetch: (async (url: string, init: { body: string }) => String(url).endsWith('/lesson') ? new Response(lines)
    : new Response(JSON.stringify({ pics: Object.fromEntries((JSON.parse(init.body).cards as { id: string }[]).map((c) => [c.id, cleanPic(PIC)])) }))) as never });
  s.recover({ ...EMPTY_DOCUMENT, format: 2 } as never);
  await s.createStory({ brief: 'four things', style: 'creative' as never });
  for (let n = 0; n < 40 && (s.doc.lessons[0]?.pictures.length ?? 0) < 4; n++) await new Promise((r) => setTimeout(r, 50));
  expect([...s.doc.lessons[0].pictures].sort()).toEqual(ids);
  expect(s.messages.filter((m) => m.role === 'note')).toEqual([]);
}, 30_000);

test('broken scenes still make a whole story', () => {
  const page = startBoard({ board: { style: 'creative', title: 't', clip: 5 } });
  for (const add of [[{ id: 'a', type: 'box', at: 0, title: 'Client App' }], [{ id: 'b', type: 'scene', at: 0, head: 'No picture', idea: 'x', pic: [{ s: 'nonsense' }], lay: -4, again: 'nobody' }], [{ id: 'c', type: 'stat', at: 0, value: '2B', label: 'users' }]]) expect(page.add({ say: 'Something is said here.', add })).toBe(true);
  expect(page.shots).toHaveLength(3);
  page.shots.forEach((s) => expect(fromShot(s).length).toBeGreaterThan(1));
});
