import { TextDecoder } from 'node:util';
import { useSyncExternalStore } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { Session } from '@nx-learning/canvas-core';
import { Chat, Whiteboard } from '@nx-learning/canvas-web';

// V2.03 unit 04: the real canvas-web board and chat as the V2 workspace configures them. jsdom has no 2D canvas, so
// drawing calls go to a context that accepts everything; what is checked is which edits reach the session.
const anything: unknown = new Proxy(function () { /* any canvas call */ }, { get: (_t, key) => (key === 'width' ? 0 : key === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything });
beforeAll(() => {
  Object.assign(globalThis, { TextDecoder }); // jsdom has none; the Session reads a streamed answer with it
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

// AC.02: the list follows a new answer to its question, and stays where the reader put it until the next question
it('chat: a new answer is followed until the reader scrolls, and followed again on the next question', async () => {
  const answer = (async () => ({ ok: true, status: 200, headers: { get: () => 'application/x-ndjson' }, body: { getReader: () => {
    const lines = ['{"h":"One"}', '{"p":"Two."}', '{"p":"Three."}'];
    return { read: async () => { await new Promise((r) => setTimeout(r, 5)); const line = lines.shift(); return line ? { done: false, value: Buffer.from(`${line}\n`) } : { done: true, value: undefined }; }, cancel: async () => undefined, releaseLock: () => undefined };
  } } })) as unknown as typeof fetch;
  const s = new Session({ endpoint: '/lesson', answer: '/answer', fetch: answer, speak: () => undefined });
  const Live = () => { useSyncExternalStore(s.subscribe, s.getVersion, s.getVersion); return <Chat session={s} transcribeUrl="/t" fetch={noFetch} exports={false} />; };
  const view = render(<Live />), scroll = jest.spyOn(HTMLElement.prototype, 'scrollTo');
  const list = view.container.querySelector('.tutor-messages') as HTMLElement;
  try {
    await act(async () => { await s.ask('First?'); });
    expect(view.getByText('Three.')).toBeTruthy();
    expect(scroll).toHaveBeenCalled();
    await act(async () => { const asking = s.ask('Second?'); await new Promise((r) => setTimeout(r, 0)); fireEvent.wheel(list); scroll.mockClear(); await asking; });
    expect(view.getAllByText('Three.')).toHaveLength(2);
    expect(scroll).not.toHaveBeenCalled();
    await act(async () => { await s.ask('Third?'); });
    expect(scroll).toHaveBeenCalled();
  } finally { scroll.mockRestore(); }
});
