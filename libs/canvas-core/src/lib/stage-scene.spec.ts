// V3.06 stage 2: places and people in a clip story.
import { clipPlan } from './clip';
import { compileLesson } from './compile';
import { parseAnyCanvasDocument } from './document';
import { cleanScene } from './reel';
import { KINDS } from './creatures';
import { LAND_NAMES } from './lands';
import { CAST_GUIDE, STAGE_GUIDE, castOf, cleanAsk, cleanStage, drawStage, stageFocus, stageOf, standing, wantsAnimals } from './stage-scene';
import { PLACE_NAMES, PROP_NAMES } from './staging';
import { filmOf, type Film } from './timeline';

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
  for (const n of [...PLACE_NAMES, ...LAND_NAMES, ...PROP_NAMES]) expect(STAGE_GUIDE).toContain(n);
  for (const n of KINDS) expect(CAST_GUIDE).toContain(n);
  for (const q of ['How do camels survive?', 'Why do cats purr', 'a bedtime story about sharing', 'How does a robot vacuum work', 'why geese fly in a V']) expect(wantsAnimals(q)).toBe(true);
  for (const q of ['How is a parcel delivered?', 'What is a load balancer', 'dogma in history', 'Concatenate two strings']) expect(wantsAnimals(q)).toBe(false);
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

// V3.07: animals and robots
test('an animal is the same one in every scene, and comes back from a saved story as it was', () => {
  const doc = story([{ stage: { place: 'desert', who: [{ as: 'Rumi', act: 'walk' }] } }, { stage: { place: 'home', who: [{ as: 'rumi' }, { as: 'Bo', holds: 'cup' }] } }], [{ as: 'Rumi', is: 'Camel', feet: 4 }, { as: 'Bo', is: 'bear', feet: 2, outfit: 'jumper', colour: '#5B3B2C' }]), [a, b] = stages(doc), back = parseAnyCanvasDocument(JSON.parse(JSON.stringify(doc)));
  expect(a.who[0]).toMatchObject({ four: true, is: { kind: 'camel' } }); expect(b.who[0].is).toEqual(a.who[0].is);
  expect(b.who[1]).toMatchObject({ act: 'hold', holds: 'cup', is: { kind: 'bear', coat: '#5b3b2c', outfit: 'jumper' } }); expect(b.who[1].four).toBeUndefined();
  if (!back.ok) throw new Error(JSON.stringify(back)); expect(stages(back.document)).toEqual([a, b]);
});

test('an animal we cannot draw is left out: never another animal, never a person in its place', () => {
  const cast = [{ as: 'Pip', is: 'penguin' }, { as: 'Mia', is: 'woman', look: 'woman' }], who = castOf(cast, 7);
  expect(who('Pip')).toBeUndefined(); expect(who('Mia')?.is).toBeUndefined(); expect(who('Mia')?.build).toBe('woman');
  expect(stages(story([{ stage: { place: 'snow', who: [{ as: 'Pip' }, { as: 'Mia' }] } }], cast))[0].who).toHaveLength(1);
  expect(who('the camel')?.is?.kind).toBe('camel'); expect(who('kitten')?.is?.kind).toBe('cat'); expect(who('Mr Fox')?.is).toBeUndefined(); expect(who('constructor')?.is).toBeUndefined();
  expect(cleanStage({ kind: 'stage', place: 'snow', who: [{ is: { kind: 'penguin' } }, { is: { kind: 'fox', coat: 'red', evil: '<svg>' }, four: true }] }).who).toEqual([expect.objectContaining({ four: true, is: expect.objectContaining({ kind: 'fox', coat: '#d9622b' }) })]);
});

test('paws on the ground hold nothing: it stands beside them', () => {
  expect(stageOf({ who: [{ as: 'dog', act: 'hold', mood: 'calm', holds: 'books' }] }, { seed: 1, dice: 1, pic: false, cast: castOf(undefined, 1) })).toMatchObject({ who: [{ act: 'stand' }], props: ['books'] });
});

test('every animal fits the page, alone, in pairs and beside a person', () => {
  const out: string[] = [];
  for (const page of [{ x: 0, y: 0, w: 1080, h: 1920 }, { x: 0, y: 0, w: 1920, h: 1080 }, { x: 0, y: 0, w: 1080, h: 1080 }]) for (const kind of KINDS) for (const feet of [2, 4]) for (const others of [[], ['Mia'], [kind]]) {
    const cast = castOf([{ as: 'A', is: kind, feet }], 3), a = stageOf({ place: 'woods', who: ['A', ...others.map((o) => (o === kind ? 'A' : o))].map((as) => ({ as, act: 'stand' as const, mood: 'calm' as const })) }, { seed: 3, dice: 40, pic: false, cast }), f = stageFocus(a, page);
    if (!f || f.y < page.h * 0.12 || (!others.length && (f.x < 0 || f.x + f.w > page.w))) out.push(`${page.w}x${page.h} ${kind} ${feet} ${others}: ${JSON.stringify(f)}`);
  }
  expect(out).toEqual([]);
});

test('a tree beside an animal stays put, and clear of its head', () => {
  const page = { x: 0, y: 0, w: 1080, h: 1920 }, treeAt = (kind: string, sec: number) => {
    const a = stageOf({ place: 'desert', who: [{ as: 'A', act: 'walk', mood: 'calm' }], props: ['tree'] }, { seed: 3, dice: 40, pic: false, cast: castOf([{ as: 'A', is: kind, feet: 4 }], 3) }), at: number[][] = [];
    const c = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : k === 'still' ? undefined : k === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : k === 'measureText' ? () => ({ width: 40 }) : (...v: number[]) => { if (k === 'translate') at.push(v); }), set: (o, k: string, v) => { o[k] = v; return true; } });
    drawStage(c as never, { fonts: { sans: 's' }, path: (d: string) => d } as never, a, page, sec);
    const enter = at.findLastIndex((v) => v[1] === -90); return { page: 540 + (at[enter][0] + at[enter + 1][0]) * ((1920 * 0.44) / 620), world: at[enter + 1][0], f: stageFocus(a, page) };
  };
  for (const kind of ['camel', 'dog', 'giraffe', 'elephant']) { const end = treeAt(kind, 99); expect(treeAt(kind, 1).world).toBeCloseTo(end.world, 3); expect(end.page).toBeGreaterThan((end.f?.x ?? 0) + (end.f?.w ?? 0) + 60); }
});

// a fingerprint of every drawing call, taken from dev c904a87 before animals came: stories about people draw exactly as they did
test('a story about people is drawn as before', () => {
  let h = 2166136261; const add = (s: string) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; }, f = (v: unknown) => (typeof v === 'number' ? v.toFixed(3) : typeof v === 'string' ? v : '');
  const c = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : k === 'still' ? undefined : k === 'createLinearGradient' ? (...a: unknown[]) => { add(k + a.map(f)); return { addColorStop: (...b: unknown[]) => add('s' + b.map(f)) }; } : k === 'measureText' ? () => ({ width: 40 }) : (...a: unknown[]) => add(k + a.map(f))), set: (o, k: string, v) => { add(k + f(v)); o[k] = v; return true; } });
  const p = { build: 'woman', hair: 'bun', wear: 'dress', skin: 2, tint: 317, mood: 'happy' };
  for (const place of [...PLACE_NAMES, 'phone']) for (const act of ['walk', 'hold']) drawStage(c as never, { fonts: { sans: 's' }, path: (d: string) => d } as never, cleanStage({ kind: 'stage', place, seed: 525898, dice: 161, night: act === 'hold', signs: ['MILK'], who: [{ ...p, act, ...(act === 'hold' && { holds: 'cup' }) }, { ...p, act: 'stand', build: 'man', hair: 'crop', wear: 'tee' }], props: ['cart'] }), { x: 0, y: 0, w: 1080, h: 1920 }, 2.2);
  expect(h).toBe(2956002671);
});

test('an animal or robot that points at something keeps it in the picture', () => {
  const near = (act: string) => { const doc = story([{ stage: { place: 'home', who: [{ as: 'Pip', act }], props: ['floorplan'] } }], [{ as: 'Pip', is: 'robot' }]); return Math.max(...clipPlan(filmOf(doc, doc.lessons[0].key) as Film).scenes[0].keys.map((k) => k.z)); };
  expect(near('point')).toBeLessThan(1.2);
  expect(near('stand')).toBeGreaterThan(1.2);
});
