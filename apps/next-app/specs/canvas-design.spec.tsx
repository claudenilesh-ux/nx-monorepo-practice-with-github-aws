import { createRef } from 'react';
import { act, createEvent, fireEvent, render } from '@testing-library/react';
import { COMPONENTS, Session, ports, type El } from '@nx-learning/canvas-core';
import { NODE_MIME, Whiteboard, type BoardApi } from '@nx-learning/canvas-web';

// V2.03C P1: the Whiteboard's design mode (architecture nodes) and that lesson boards are unchanged without it.
// jsdom has no 2D canvas and no layout: drawing goes to a context that accepts everything, the canvas is 0 x 0, so a
// screen point (sx, sy) is the world point (450 + sx / 0.8, 340 + sy / 0.8) of the starting camera.
const anything: unknown = new Proxy(function () { /* any canvas call */ }, { get: (_t, key) => (key === 'width' ? 0 : key === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything });
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => anything) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  (globalThis as { Path2D?: unknown }).Path2D = class { /* jsdom has none */ };
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
});

const fonts = { hand: 'x', sans: 'x', code: 'x', codebold: 'x', serif: 'x', italic: 'x', rounded: 'x', marker: 'x', display: 'x' };
const session = () => new Session({ endpoint: '/api/lesson', fetch: (async () => { throw new Error('no AI in this test'); }) as unknown as typeof fetch });
let n = 0;
const design = { components: COMPONENTS, id: () => `abcdef00-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}` };
const screen = (wx: number, wy: number) => [(wx - 450) * 0.8, (wy - 340) * 0.8] as const;
const centre = (e: El) => screen(e.x + e.w / 2, e.y + e.h / 2);

function setup(withDesign: boolean) {
  const s = session(), api = createRef<BoardApi>();
  const view = render(<Whiteboard session={s} fonts={fonts} design={withDesign ? design : undefined} ref={api} />);
  const canvas = view.container.querySelector('canvas') as HTMLCanvasElement;
  const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', [x, y]: readonly [number, number]) => {
    const ev = createEvent[type](canvas);
    for (const [k, v] of Object.entries({ pointerId: 1, button: 0, clientX: x, clientY: y, offsetX: x, offsetY: y })) Object.defineProperty(ev, k, { value: v });
    fireEvent(canvas, ev);
  };
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => act(async () => { pointer('pointerDown', from); pointer('pointerMove', to); pointer('pointerUp', to); });
  const drop = async (component: string, [x, y]: readonly [number, number]) => act(async () => {
    const data = { types: [NODE_MIME], getData: (t: string) => (t === NODE_MIME ? component : '') };
    fireEvent.dragOver(canvas, { dataTransfer: data });
    const ev = createEvent.drop(canvas, { dataTransfer: data });
    Object.defineProperty(ev, 'clientX', { value: x }); Object.defineProperty(ev, 'clientY', { value: y }); // jsdom has no DragEvent
    fireEvent(canvas, ev);
  });
  const key = async (k: string, mod = false) => act(async () => { fireEvent.keyDown(document.body, { key: k, ctrlKey: mod }); });
  const tool = async (label: string) => act(async () => { fireEvent.click(view.getByLabelText(label)); });
  const els = () => s.scene().els, nodes = () => els().filter((e) => e.type === 'node'), arrows = () => els().filter((e) => e.type === 'arrow');
  return { s, api, view, drag, drop, key, tool, els, nodes, arrows };
}
const toolNames = (b: ReturnType<typeof setup>) => [...b.view.getByRole('toolbar', { name: 'Drawing tools' }).querySelectorAll('button[aria-pressed]')].map((x) => x.getAttribute('aria-label'));

it('N9 without design: the lesson toolbar, no node tool, no drop', async () => {
  const b = setup(false);
  await b.tool('Show tools');
  expect(toolNames(b)).toEqual(['Keep tool after drawing', 'Hand (pan)', 'Select', 'Rectangle', 'Diamond', 'Ellipse', 'Arrow', 'Line', 'Pen', 'Text', 'Table', 'Sticky note', 'Eraser']);
  await b.key('c');
  expect(b.view.getByLabelText('Select').getAttribute('aria-pressed')).toBe('true');
  await b.drop('aws-s3', [0, 0]);
  expect(b.els()).toEqual([]);
});

it('N6 N10 design: add, connect, reject, move, delete, undo', async () => {
  const b = setup(true);
  await b.tool('Show tools');
  expect(toolNames(b)).toEqual(['Keep tool after drawing', 'Hand (pan)', 'Select', 'Component', 'Arrow', 'Eraser']);

  // keyboard add (the library's activate) lands in the view centre; drag and drop lands where dropped
  await act(async () => { b.api.current?.addNode('aws-lambda'); });
  await b.drop('postgresql', [240, 0]);
  await b.drop('not-in-catalog', [0, 240]);
  const [a, p] = b.nodes();
  expect(b.nodes().map((e) => [e.component, e.x + e.w / 2, e.y + e.h / 2, e.w, e.h])).toEqual([['aws-lambda', 450, 340, 112, 72], ['postgresql', 750, 340, 112, 72]]);
  expect(b.view.queryByLabelText('Shape properties')).toBeNull(); // a node has no style card
  // the node tool places the last chosen component
  await b.tool('Component'); await b.drag([0, 240], [0, 240]);
  expect(b.nodes().map((e) => e.component)).toEqual(['aws-lambda', 'postgresql', 'postgresql']);

  // connect: arrow from node to node, snapped to the ports
  await b.tool('Arrow'); await b.drag(centre(a), centre(p));
  expect(b.arrows()).toHaveLength(1);
  const c = b.arrows()[0];
  expect([c.start, c.end, c.points?.map(([x, y]) => [c.x + x, c.y + y])]).toEqual([a.id, p.id, [ports(a).out, ports(p).in]]);
  // a duplicate and a self-loop are refused with V1's words; nothing is added
  for (const [from, to] of [[centre(a), centre(p)], [centre(a), [centre(a)[0] + 20, centre(a)[1]] as const]]) {
    await b.tool('Arrow'); await b.drag(from, to);
    expect(b.arrows()).toHaveLength(1);
    expect(b.view.getByRole('status').textContent).toBe('Choose different nodes without an existing connection.');
  }
  // the reverse direction is allowed
  await b.tool('Arrow'); await b.drag(centre(p), centre(a));
  expect(b.arrows().map((e) => [e.start, e.end])).toEqual([[a.id, p.id], [p.id, a.id]]);

  // moving a node keeps its connections on its ports
  await b.tool('Select'); await b.drag(centre(p), [centre(p)[0] + 80, centre(p)[1] + 40]);
  const moved = b.nodes()[1], first = b.arrows()[0];
  expect([moved.x - p.x, moved.y - p.y]).toEqual([100, 50]);
  expect(first.points?.map(([x, y]) => [first.x + x, first.y + y])).toEqual([ports(a).out, ports(moved).in]);

  // Delete takes the node and its connections; undo brings both back
  await b.drag(centre(a), centre(a)); await b.key('Delete');
  expect([b.nodes().length, b.arrows().length]).toEqual([2, 0]);
  await b.key('z', true);
  expect([b.nodes().length, b.arrows().length]).toEqual([3, 2]);
  expect(b.view.queryByText(/Tutor is drawing/)).toBeNull();
});
