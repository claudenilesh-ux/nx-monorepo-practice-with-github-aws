import { act, fireEvent, render } from '@testing-library/react';
import { Session } from '@nx-learning/canvas-core';
import { Chat, Whiteboard } from '@nx-learning/canvas-web';

// V2.03 unit 04: the real canvas-web board and chat as the V2 workspace configures them. jsdom has no 2D canvas, so
// drawing calls go to a context that accepts everything; what is checked is which edits reach the session.
const anything: unknown = new Proxy(function () { /* any canvas call */ }, { get: (_t, key) => (key === 'width' ? 0 : key === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything });
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => anything) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.scrollTo = () => undefined;
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
});

const fonts = { hand: 'x', sans: 'x', code: 'x', codebold: 'x', serif: 'x', italic: 'x', rounded: 'x', marker: 'x', display: 'x' };
const noFetch = (async () => { throw new Error('no AI in this test'); }) as unknown as typeof fetch;
const session = () => new Session({ endpoint: '/api/lesson', fetch: (async () => { throw new Error('no AI in this test'); }) as unknown as typeof fetch });

it.each([[false, 1], [true, 0]])('readOnly %s: tools and edits reach the session %i times', async (readOnly, edits) => {
  const s = session(); const edit = jest.spyOn(s, 'edit');
  const view = render(<Whiteboard session={s} fonts={fonts} readOnly={readOnly} />);
  await act(async () => { fireEvent.click(view.getByLabelText('Show tools')); });
  expect(!!view.queryByRole('toolbar', { name: 'Drawing tools' })).toBe(!readOnly);
  expect(!!view.queryByLabelText('Undo')).toBe(!readOnly);
  expect(view.getByLabelText('Zoom in')).toBeTruthy(); // looking around stays
  await act(async () => { fireEvent.doubleClick(view.container.querySelector('canvas') as HTMLCanvasElement, { clientX: 50, clientY: 50 }); });
  expect(edit).toHaveBeenCalledTimes(edits); // a double-click starts a text on a writable board only
  expect(view.queryByText(/Tutor is drawing/)).toBeNull();
});

it('chat: a disabled reason replaces the composer and keeps the history; no export hint when exports are off', async () => {
  const s = session();
  await act(async () => { await s.ask('export as mp4'); });
  const view = render(<Chat session={s} transcribeUrl="/api/transcribe" fetch={noFetch} exports={false} disabled="Viewers can't ask the tutor." />);
  expect(view.getByText('Export is not available yet.')).toBeTruthy();
  expect(view.getByRole('status').textContent).toBe("Viewers can't ask the tutor.");
  expect(view.queryByLabelText('Message')).toBeNull();
  expect(view.getByLabelText('Copy')).toBeTruthy(); // history stays copyable, but nothing asks again
  expect(view.queryByLabelText('Retry')).toBeNull();
  expect(view.queryByLabelText('Edit')).toBeNull();
  view.unmount();
  const empty = render(<Chat session={session()} transcribeUrl="/api/transcribe" fetch={noFetch} exports={false} />);
  expect(empty.getByLabelText('Message')).toBeTruthy();
  expect(empty.container.textContent).not.toMatch(/export as MP4/);
});
