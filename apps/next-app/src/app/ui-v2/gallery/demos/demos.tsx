"use client";
import { cleanPart, DEMO_SAMPLES, type AnswerPart } from '@nx-learning/canvas-core';
import { Parts, SYSTEM_FONTS, TutorFrame, TutorStyles } from '@nx-learning/canvas-web';
import { useV2Theme } from '../../theme';

/** AC.04 (UI-29): step cards as recorded from real runs; the first is the learner's sliding window. */
const NUMS = ['2', '1', '5', '1', '3', '2'], win = (say: string, tiles: string[], on?: number[]) => ({ say, tiles, views: [{ kind: 'row', items: NUMS, on, marks: [] }] });
const pair = (say: string, now: number, stack: string[]) => ({ say, tiles: [], views: [{ kind: 'row', items: ['(', '[', ']', ')'], marks: now < 0 ? [] : [['now', now]] }, { kind: 'row', stack: true, label: 'Stack', items: stack, marks: [] }] });
const STEP_SAMPLES = [
  { key: 'window', q: 'Visualize this code', card: { title: 'Biggest sum of 3 numbers in a row', tiles: ['Window sum', 'Best so far'], frames: [
    win('Find 3 numbers next to each other with the biggest sum.', ['0', 'none yet']), win('Add the first 3 numbers. The sum is 8.', ['8', '8'], [0, 2]), win('2 leaves and 1 joins. 8 − 2 + 1 = 7. The best stays 8.', ['7', '8'], [1, 3]),
    win('1 leaves and 3 joins. 7 − 1 + 3 = 9, a new best.', ['9', '9'], [2, 4]), win('5 leaves and 2 joins. 9 − 5 + 2 = 6. The best stays 9.', ['6', '9'], [3, 5]), win('Done. The biggest sum is 9.', ['9', '9'], [2, 4])] } },
  { key: 'stack', q: 'Do the brackets match?', card: { title: 'Do the brackets match?', tiles: [], frames: [pair('Read them one by one.', -1, []), pair('Keep (.', 0, ['(']), pair('Keep [.', 1, ['(', '[']), pair('] closes [.', 2, ['(']), pair(') closes (.', 3, []), pair('The answer is true.', -1, [])] } },
  { key: 'grid', q: 'How many ways are there?', card: { title: 'Ways to the last square', note: 'ARCHLOOM wrote this code.', tiles: ['Ways'], frames: [
    { say: 'Go right or down.', tiles: ['1'], views: [{ kind: 'grid', rows: [['1', '1', '1'], ['1', '', '']] }] }, { say: '1 from above and 1 from the left make 2.', tiles: ['2'], views: [{ kind: 'grid', rows: [['1', '1', '1'], ['1', '2', '']], at: [1, 1], from: [[0, 1], [1, 0]] }] },
    { say: '1 from above and 2 from the left make 3.', tiles: ['3'], views: [{ kind: 'grid', rows: [['1', '1', '1'], ['1', '2', '3']], at: [1, 2], from: [[0, 2], [1, 1]] }] }] } },
  { key: 'map', q: 'Count the words', card: { title: 'Count each word', tiles: [], frames: [{ say: 'Start with nothing counted.', tiles: [], views: [{ kind: 'row', items: ['banana', 'cherry', 'banana'], marks: [] }, { kind: 'map', label: 'Counts', pairs: [] }] },
    { say: 'banana is seen 1 time.', tiles: [], views: [{ kind: 'row', items: ['banana', 'cherry', 'banana'], marks: [['now', 0]] }, { kind: 'map', label: 'Counts', pairs: [['banana', '1']], at: 'banana' }] }] } },
];

/** AC.03 stage 1 (UI-26): the hand-written example demos as chat answers, through the same check and card as a real answer. No API call, no AI. */
const answer = (say: string, demo: unknown) => [cleanPart({ p: say }), cleanPart({ demo })].filter((p): p is AnswerPart => !!p);

export default function Demos() {
  const { theme, toggle } = useV2Theme();
  return <main style={{ position: 'relative', maxWidth: 760, margin: '0 auto', padding: '20px 16px 48px' }}>
    <TutorStyles />
    <TutorFrame fonts={SYSTEM_FONTS}><div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20, width: '100%' }}>
      <button type="button" style={{ justifySelf: 'end' }} onClick={toggle}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
      {DEMO_SAMPLES.map((s) => <article key={s.key} id={s.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <div className="tutor-msg from-user" style={{ justifySelf: 'end' }}><p>{s.q}</p></div>
        <Parts parts={answer(s.say, s.demo)} />
      </article>)}
      {STEP_SAMPLES.map((s) => <article key={s.key} id={s.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <div className="tutor-msg from-user" style={{ justifySelf: 'end' }}><p>{s.q}</p></div>
        <Parts parts={[cleanPart({ steps: s.card })].filter((p): p is AnswerPart => !!p)} />
      </article>)}
    </div></TutorFrame>
  </main>;
}
