import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { fit } from '@nx-learning/canvas-core';
import WorkspaceFixture, { frameRect } from '../src/app/ui-v2/gallery/workspace/workspace-fixture';

// V2.03D R2.1: the gallery workspace shows the unified canvas with fixtures only (no React Flow, no network, nothing kept).
jest.mock('@nx-learning/shared-sections', () => ({}));
jest.mock('@clerk/nextjs', () => ({ UserButton: () => null }));
jest.mock('../src/app/editor/project-canvas', () => { throw new Error('the fixture must not load React Flow'); });
jest.mock('../src/app/editor/version-history', () => { throw new Error('the fixture must not load the V1 history'); });
let mockBoards: { readOnly: boolean; session: unknown }[] = [];
let mockStore: { getItem(key: string): unknown; setItem(key: string, value: string): unknown } | undefined;
jest.mock('@nx-learning/canvas-web', () => {
  const session = { scene: () => ({ els: [] }), subscribe: () => () => undefined };
  return {
    useTutor: (options: { store: typeof mockStore }) => { mockStore = options.store; return { session, fonts: {} }; },
    TutorStyles: () => null,
    TutorFrame: ({ className, children }: { className: string; children: React.ReactNode }) => <div className={className}>{children}</div>,
    Whiteboard: (props: { readOnly: boolean; session: unknown }) => { mockBoards.push(props); return <div aria-label="Whiteboard" data-readonly={String(props.readOnly)} />; },
  };
});

beforeEach(() => { mockBoards = []; localStorage.clear(); global.fetch = jest.fn() as unknown as typeof fetch; });

it('renders the unified canvas with the synthetic document, without network or browser storage', async () => {
  const view = render(<WorkspaceFixture />);
  await waitFor(() => expect(view.getByLabelText('Whiteboard').dataset.readonly).toBe('false'));
  expect(JSON.parse(String(mockStore?.getItem('archloom.gallery.fixture.canvas')))).toMatchObject({ format: 2 });
  expect(mockStore?.getItem('archloom.gallery.fixture.chat')).toBeNull();
  expect(view.container.querySelector('.react-flow, .project-canvas')).toBeNull();
  mockStore?.setItem('archloom.gallery.fixture.chat', 'x');
  expect(mockStore?.getItem('archloom.gallery.fixture.chat')).toBeNull();
  expect(localStorage.length).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
});

it('lists the fixture versions in the canvas History and previews one read only', async () => {
  const view = render(<WorkspaceFixture />);
  await waitFor(() => expect(view.getByLabelText('Whiteboard')).toBeTruthy());
  fireEvent.click(view.getByTitle('History'));
  await waitFor(() => expect(view.getByText('Before consumers')).toBeTruthy());
  expect(view.getByLabelText('Version history').classList.contains('v2-canvas-history')).toBe(true);
  await act(async () => { fireEvent.click(view.getByText('Before consumers')); });
  await waitFor(() => expect(view.getByLabelText('Whiteboard').dataset.readonly).toBe('true'));
  expect(view.getByText('Viewing a version · Read-only')).toBeTruthy();
  const preview = mockBoards.at(-1)?.session;
  expect(preview).not.toBe(mockBoards[0].session);
  fireEvent.click(view.getByText('Back to current'));
  await waitFor(() => expect(view.getByLabelText('Whiteboard').dataset.readonly).toBe('false'));
  expect(fetch).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

async function openVersion(view: ReturnType<typeof render>) {
  await act(async () => { fireEvent.click(view.getByText('Before consumers')); });
  await waitFor(() => expect(view.getByLabelText('Whiteboard').dataset.readonly).toBe('true'));
}
const versionButton = (view: ReturnType<typeof render>) => view.getByText('Before consumers').closest('button') as HTMLButtonElement;

it('Back to current clears the selected version, and the same version opens again on the first click', async () => {
  const view = render(<WorkspaceFixture />);
  await waitFor(() => expect(view.getByLabelText('Whiteboard')).toBeTruthy());
  fireEvent.click(view.getByTitle('History'));
  await waitFor(() => expect(view.getByText('Before consumers')).toBeTruthy());
  await openVersion(view);
  expect(versionButton(view).getAttribute('aria-current')).toBe('true');
  fireEvent.click(view.getByText('Back to current'));
  await waitFor(() => expect(view.getByLabelText('Whiteboard').dataset.readonly).toBe('false'));
  await waitFor(() => expect(view.getByText('Before consumers')).toBeTruthy());
  expect(versionButton(view).getAttribute('aria-current')).toBeNull();
  await openVersion(view); // one click, not two
  expect(view.getByText('Viewing a version · Read-only')).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

it.each([
  ['its close button', (view: ReturnType<typeof render>) => fireEvent.click(view.getByLabelText('Close history'))],
  ['the History toggle', (view: ReturnType<typeof render>) => fireEvent.click(view.getByTitle('History'))],
  ['the AI toggle', (view: ReturnType<typeof render>) => fireEvent.click(view.getByTitle('AI'))],
])('closing History by %s clears the preview and restores the editable board', async (_how, close) => {
  const view = render(<WorkspaceFixture />);
  await waitFor(() => expect(view.getByLabelText('Whiteboard')).toBeTruthy());
  fireEvent.click(view.getByTitle('History'));
  await waitFor(() => expect(view.getByText('Before consumers')).toBeTruthy());
  await openVersion(view);
  act(() => close(view));
  await waitFor(() => expect(view.getByLabelText('Whiteboard').dataset.readonly).toBe('false'));
  expect(view.queryByText('Viewing a version · Read-only')).toBeNull();
  expect(mockBoards.at(-1)?.session).toBe(mockBoards[0].session);
  fireEvent.click(view.getByTitle(view.queryByLabelText('Version history') ? 'AI' : 'History'));
  await waitFor(() => expect(view.getByText('Before consumers')).toBeTruthy());
  expect(versionButton(view).getAttribute('aria-current')).toBeNull();
});

describe('frameRect', () => {
  const content = { x: 160, y: 330, w: 330, h: 180 }; // Backend to PostgreSQL
  const onScreen = (board: { left: number; right: number; top: number; bottom: number }, r: ReturnType<typeof frameRect>) => {
    const w = board.right - board.left, h = board.bottom - board.top, cam = fit(r, w, h);
    const x = (wx: number) => board.left + w / 2 + (wx - cam.x) * cam.z, y = (wy: number) => board.top + h / 2 + (wy - cam.y) * cam.z;
    return { left: x(content.x), right: x(content.x + content.w), top: y(content.y), bottom: y(content.y + content.h) };
  };
  it.each([
    ['768 px with History open on the right', { left: 0, right: 768, top: 56, bottom: 1024 }, [{ left: 408, right: 768, top: 56, bottom: 1024 }], 0, 408],
    ['768 px with the sidebar open on the left', { left: 0, right: 768, top: 56, bottom: 1024 }, [{ left: 0, right: 260, top: 56, bottom: 1024 }], 260, 768],
    ['390 px with nothing over the board', { left: 0, right: 390, top: 56, bottom: 844 }, [], 0, 390],
    ['390 px with a panel over the whole board (board not on display)', { left: 0, right: 390, top: 56, bottom: 844 }, [{ left: 0, right: 390, top: 56, bottom: 844 }], 0, 390],
  ])('keeps both nodes inside the visible board at %s', (_at, board, overlays, from, to) => {
    const seen = onScreen(board, frameRect(content, board, overlays));
    expect(seen.left).toBeGreaterThanOrEqual(from);
    expect(seen.right).toBeLessThanOrEqual(to);
    expect(seen.top).toBeGreaterThanOrEqual(board.top);
    expect(seen.bottom).toBeLessThanOrEqual(board.bottom);
  });
});
