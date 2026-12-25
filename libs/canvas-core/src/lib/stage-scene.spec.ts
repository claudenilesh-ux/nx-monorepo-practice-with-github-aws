// V3.06 stage 2: places and people in a clip story.
import { compileLesson } from './compile';
import { parseAnyCanvasDocument } from './document';
import { cleanScene } from './reel';
import { STAGE_GUIDE, castOf, cleanAsk, cleanStage, stageOf, standing } from './stage-scene';
import { PLACE_NAMES, PROP_NAMES } from './staging';

const story = (scenes: Record<string, unknown>[], cast?: unknown) => {
  const c = compileLesson({ key: 'k', header: { board: { style: 'creative', title: 'T', clip: 525898, ...(cast ? { cast } : {}) } }, steps: scenes.map((s, n) => ({ say: 'One short line. Then another one.', add: [{ id: `s${n}`, type: 'scene', at: 0, head: `Head ${n}`, ...s }] })), shape: 'portrait' });
  if (!c.ok) throw new Error('not compiled');
  return { format: 1 as const, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
};
const stages = (doc: { elements: unknown[] }) => (doc.elements as { anim?: { kind: string } }[]).flatMap((e) => (e.anim?.kind === 'stage' ? [cleanStage(e.anim)] : []));

test('what the AI writes is checked: unknown names go, a stage with nothing on it is no stage', () => {
  expect(cleanAsk({ place: 'moonbase', who: [{ as: 'Mia', act: 'explode', mood: 'odd', holds: 'car' }], props: ['cart', 'cart', 'gun', 'tree', 'bench'] })).toEqual({ who: [{ as: 'Mia', act: 'stand', mood: 'calm' }], props: ['cart', 'tree'] });
  // seen live: a suitcase to hold was lost, and a car stood in the airport
  expect(cleanAsk({ place: 'airport', who: [{ as: 'Leo', act: 'wave', mood: 'happy', holds: 'suitcase' }], props: ['car'] })).toEqual({ place: 'airport', who: [{ as: 'Leo', act: 'wave', mood: 'happy' }], props: ['suitcase'] });
  expect(cleanAsk({ place: 'street', props: ['car'] })?.props).toEqual(['car']);
  for (const v of [undefined, 'home', {}, { place: 'moonbase' }, { place: 'map', stops: ['One'] }, { who: 7, props: 'x' }]) expect(v && (v as { who?: unknown }).who ? cleanAsk(v)?.place : cleanAsk(v)).toBeUndefined();
});

test('a person is the same in every scene, and stories do not share a set', () => {
  const [a, b] = stages(story([{ stage: { place: 'home', who: [{ as: 'Mia' }] } }, { stage: { place: 'street', who: [{ as: 'mia', act: 'walk' }] } }], [{ as: 'Mia', look: 'woman', hair: 'bun', wear: 'dress' }]));
  expect(a.who[0]).toMatchObject({ build: 'woman', hair: 'bun', wear: 'dress' });
  expect({ ...b.who[0], act: a.who[0].act }).toEqual(a.who[0]);
  const looks = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => JSON.stringify(castOf(undefined, seed)('Mia'))));
  expect(looks.size).toBeGreaterThan(6);
});

test('a stage is saved and read back as it was', () => {
  const doc = story([{ stage: { place: 'shop', signs: ['MILK'], who: [{ as: 'Sam', holds: 'parcel' }], props: ['cart'], night: true } }, { stage: { place: 'map', stops: ['Shop', 'Depot', 'Home'] } }]), back = parseAnyCanvasDocument(JSON.parse(JSON.stringify(doc)));
  if (!back.ok) throw new Error(JSON.stringify(back));
  expect(stages(back.document)).toEqual(stages(doc)); expect(stages(doc)).toHaveLength(2);
});

test('code, lists and diagrams are never hidden behind a stage', () => {
  const stage = { place: 'home', who: [{ as: 'Mia' }] };
  expect(stages(story([{ stage, widget: { kind: 'code', title: 'a.ts', lines: ['const a = 1'] } }]))).toHaveLength(0);
  expect(stages(story([{ stage, widget: { kind: 'number', value: '40' } }]))).toHaveLength(1);
});

test('the guide names every place and prop; the drawing beside a person leaves room for one', () => {
  for (const n of [...PLACE_NAMES, ...PROP_NAMES]) expect(STAGE_GUIDE).toContain(n);
  expect(stageOf({ who: [{ as: 'A', act: 'stand', mood: 'calm' }, { as: 'B', act: 'stand', mood: 'calm' }] }, { seed: 1, dice: 1, pic: true, cast: castOf(undefined, 1) }).who).toHaveLength(1);
});

test('nobody stands in front of the lamp at home, where its shade would sit on their head', () => {
  const page = { x: 0, y: 0, w: 1080, h: 1920 }, near: number[] = [];
  for (let seed = 0; seed < 200; seed++) {
    const a = stageOf({ place: 'home', who: [{ as: 'Mia', act: 'stand', mood: 'calm' }] }, { seed, dice: seed * 7, pic: false, cast: castOf(undefined, seed) }), at = standing(a, page);
    if (at.some((d) => Math.abs(d) < 165)) near.push(seed);
  }
  expect(near).toEqual([]);
});

test('a number card sent without its kind is still a number; a home has one lamp', () => {
  expect(cleanScene({ head: 'Roasting', widget: { value: 400, label: 'degrees' } }, () => [])?.widget).toEqual({ kind: 'number', value: '400', label: 'degrees' });
  expect(cleanAsk({ place: 'home', props: ['lamp', 'plant'] })?.props).toEqual(['plant']);
});
