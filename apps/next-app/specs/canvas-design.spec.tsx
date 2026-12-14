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

function setup(withDesign: boolean, unified = false) {
  const s = session(), api = createRef<BoardApi>();
  const view = render(<Whiteboard session={s} fonts={fonts} design={withDesign ? { ...design, unified } : undefined} ref={api} />);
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

describe('V2.03C-U5 polish', () => {
  it('F5: click placements step 24px down-right from the view centre and wrap after five; drag-place is unchanged', async () => {
    const b = setup(true);
    for (let i = 0; i < 6; i++) await act(async () => { b.api.current?.addNode('aws-lambda'); });
    await b.drop('postgresql', [240, 0]);
    // 24 screen px at zoom 0.8 is 30 world units
    expect(b.nodes().map((e) => [e.x + e.w / 2, e.y + e.h / 2])).toEqual([[450, 340], [480, 370], [510, 400], [540, 430], [570, 460], [450, 340], [750, 340]]);
  });

  it('R5: with nothing selected the arrow keys pan the view 20px (V1 parity); with a selection they do not', async () => {
    const b = setup(true, true);
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await b.key(k); // view content moves right 40, down 20
    await act(async () => { b.api.current?.addNode('aws-lambda'); }); // placed at the view centre
    // 40 and 20 screen px at zoom 0.8 are 50 and 25 world units
    expect(b.nodes().map((e) => [e.x + e.w / 2, e.y + e.h / 2])).toEqual([[400, 315]]);
    await b.drag(screen(400, 315), screen(400, 315)); // select it
    await b.key('ArrowLeft');
    await act(async () => { b.api.current?.addNode('aws-lambda'); });
    expect(b.nodes()[1].x + b.nodes()[1].w / 2).toBe(430); // second cascade step from the same centre: no pan happened
  });

  it('F6: on the unified canvas a picked drawing tool does not open the properties card; a drawn (selected) shape does', async () => {
    const b = setup(true, true);
    await b.tool('Show tools'); await b.tool('Rectangle');
    expect(b.view.queryByLabelText('Shape properties')).toBeNull();
    await b.drag([0, 0], [80, 60]);
    expect(b.els().map((e) => e.type)).toEqual(['rect']);
    expect(b.view.getByLabelText('Shape properties')).toBeTruthy();
  });

  it('F6: a panel over the selected node pans the view so the node is left of it; a panel elsewhere changes nothing', async () => {
    const b = setup(true);
    await act(async () => { b.api.current?.addNode('aws-lambda'); }); // selected; jsdom: the 0 x 0 canvas sits at client (0, 0)
    await act(async () => { b.api.current?.keepClear({ left: 0, right: 300, top: 200, bottom: 400 }); });
    await b.drop('postgresql', [0, 0]);
    expect(centre(b.nodes()[1])).toEqual([0, 0]); // not moved
    await act(async () => { b.api.current?.keepClear({ left: 0, right: 300, top: -100, bottom: 100 }); });
    // a drop at client (0, 0) lands at the new view centre: the node's right edge plus a 16px gap now ends at the panel's left edge
    await b.drop('postgresql', [0, 0]);
    const [a, , c] = b.nodes();
    expect((a.x + a.w - (c.x + c.w / 2)) * 0.8 + 16).toBeCloseTo(0);
  });

  it('F7: the Rehearse switch path: a story made with rehearse on is asked with rehearse: true (C1: stories only via Create visual story)', async () => {
    const bodies: Record<string, unknown>[] = [];
    const s = new Session({ endpoint: '/api/lesson', fetch: (async (_url: string, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body))); throw new Error('no AI in this test'); }) as unknown as typeof fetch });
    s.setRehearse(true);
    await s.createStory({ brief: 'What is a queue?' });
    expect(bodies[0]).toEqual({ purpose: 'story', question: 'What is a queue?', rehearse: true });
  });
});
