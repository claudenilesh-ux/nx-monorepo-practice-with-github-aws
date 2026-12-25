// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { cleanPic, compose, pathRuns, type PicPart } from '../../../libs/canvas-core/src';
import { faults, segments, withEmoji } from './ai/emoji';
import { drawIcons } from './ai/studio';

const draw = (...parts: object[]) => cleanPic(withEmoji(compose(parts)));
const spread = (pic: PicPart[]) => { const q = pic.flatMap((p) => pathRuns(p.d).flat()), x = q.map((a) => a[0]), y = q.map((a) => a[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; };

test('a named picture becomes shapes of the asked size at the asked place', () => {
  const pic = draw({ s: 'emoji', of: '🐝', w: 60, at: 'center' })!;
  expect(pic.length).toBeGreaterThan(4);
  expect(new Set(pic.map((p) => p.fill)).size).toBeGreaterThan(3);
  const [x0, x1, y0, y1] = spread(pic);
  expect(Math.max(x1 - x0, y1 - y0)).toBeGreaterThan(55);
  expect(Math.max(x1 - x0, y1 - y0)).toBeLessThan(62);
  expect(Math.abs((x0 + x1) / 2 - 50)).toBeLessThan(2);
  expect(cleanPic(JSON.parse(JSON.stringify(pic)))).toEqual(pic); // a saved picture stays as it was
});

test('all its shapes move as one thing, and it is not counted as many movers', () => {
  const pic = draw({ s: 'circle', w: 96, fill: '#d9efff', at: 'center' }, { s: 'emoji', of: '🐝', w: 40, at: 'top-right', move: 'spin' }, { s: 'emoji', of: '🍯', w: 40, at: 'bottom-left', move: 'swing' })!, moves = pic.slice(1).map((p) => p.move);
  expect(moves.every(Boolean)).toBe(true);
  expect(new Set(moves.map((m) => `${m!.v} ${m!.at} ${m!.o}`)).size).toBe(2);
  expect(moves.at(-1)!.v).toBe('bob'); // a hinge needs a shape of its own
});

test('an unknown picture, or one that no longer fits, is left out whole', () => {
  const ground = { s: 'circle', w: 90, fill: '#d9efff', at: 'center' };
  for (const of of ['nope', '', 7, undefined, '../../package']) expect(withEmoji(compose([ground, { s: 'emoji', of, w: 40, at: 'center' }]))).toHaveLength(1);
  const many = withEmoji(compose([ground, ...Array.from({ length: 12 }, () => ({ s: 'emoji', of: '🐝', w: 20, at: 'center' }))]));
  expect(many.length).toBeLessThanOrEqual(40);
  expect((many.length - 1) % withEmoji(compose([{ s: 'emoji', of: '🐝', w: 20, at: 'center' }])).length).toBe(0);
});

test('path data: arcs, short forms and joined flags become lines and curves', () => {
  expect(segments('M0 0h10v5H2z')).toEqual([['M', 0, 0], ['L', 10, 0], ['L', 10, 5], ['L', 2, 5], ['Z']]);
  const half = segments('M0 0a5 5 0 0110 0')!;
  expect(half.map((s) => s[0])).toEqual(['M', 'C', 'C']);
  expect(half.at(-1)!.slice(-2)).toEqual([10, 0]);
  expect((half[1].slice(-2) as number[]).map((v) => Math.round(v))).toEqual([5, -5]);
  expect(segments('M0 0X3')).toBeUndefined();
});

// what the live AI drew on 2026-12-23: a honey pot standing on a drawn jar
const sky = { id: 'sky', s: 'circle', w: 96, fill: '#fffde7', at: 'center' };
const POT_ON_JAR = [sky, { id: 'jar', s: 'rect', w: 46, h: 58, r: 12, fill: '#e0f7fa', at: 'center' }, { id: 'honey', s: 'rect', w: 40, h: 48, r: 8, fill: '#ffb300', at: 'in:jar bottom', move: 'fill' }, { id: 'dipper', s: 'emoji', of: '🍯', w: 36, at: 'top' }];
const POT = [sky, { id: 'table', s: 'ellipse', w: 70, h: 10, fill: '#e6c58f', at: 'bottom' }, { id: 'pot', s: 'emoji', of: '🍯', w: 60, at: 'center' }, { id: 'honey', s: 'drop', w: 7, h: 11, fill: '#ffb02e', at: 'top', move: 'bob' }];

test('badly arranged parts are named, good ones are not', () => {
  const e = (of: string, w: number, at: string, x: object = {}) => ({ s: 'emoji', of, w, at, ...x });
  expect(faults(POT_ON_JAR)).toEqual([expect.stringContaining('same thing twice')]);
  expect(faults(POT)).toEqual([]);
  expect(faults([sky, e('🌻', 44, 'bottom-left'), e('🐝', 36, 'top-right', { move: 'bob' })])).toEqual([]);
  expect(faults([sky, e('💻', 62, 'center'), e('🔒', 26, 'bottom-right')])).toEqual([]);
  expect(faults([sky, e('🚶', 50, 'center'), e('🚧', 50, 'center')])).toEqual([expect.stringContaining('cover each other')]);
  expect(faults([sky, e('🐝', 20, 'center')])).toEqual([expect.stringContaining('too small')]);
  expect(faults([sky, e('🐝', 80, 'top-left')])).toEqual([expect.stringContaining('off the edge')]);
  expect(faults([sky, e('nope', 50, 'center')])).toEqual([expect.stringContaining('not available')]);
  for (const junk of [undefined, 'x', [null, 3]]) expect(faults(junk)).toEqual([]);
});

test('a badly arranged picture is drawn once more, told why, and the better one is kept', async () => {
  const real = globalThis.fetch, asked: string[] = [];
  const ai = { key: 'k', base: 'http://x', model: 'm', provider: 'x', tokens: 'max_tokens' } as const, card = [{ id: 'c', title: 'Honey', idea: 'a honey jar filling up' }];
  const answer = (...tries: object[][]) => { asked.length = 0; globalThis.fetch = (async (_: unknown, init: { body: string }) => { asked.push(JSON.parse(init.body).messages[1].content); return Response.json({ choices: [{ message: { content: JSON.stringify({ id: 'c', plan: 'p', parts: tries[asked.length - 1] }) } }] }); }) as typeof fetch; };
  try {
    answer(POT_ON_JAR, POT);
    const good = (await drawIcons(ai, 'Bees', card, new AbortController().signal)).get('c');
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain('same thing twice');
    expect(good).toEqual(draw(...POT));
    answer(POT_ON_JAR, [sky, { s: 'emoji', of: '🍯', w: 20, at: 'center' }]);
    expect((await drawIcons(ai, 'Bees', card, new AbortController().signal)).get('c')).toEqual(draw(...POT_ON_JAR)); // the second try was worse
  } finally { globalThis.fetch = real; }
});
