import { cleanPic, compose, pathRuns, type PicPart } from '../../../libs/canvas-core/src';
import { segments, withEmoji } from './ai/emoji';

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
