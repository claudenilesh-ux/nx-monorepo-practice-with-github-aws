import { act, fireEvent, render, waitFor } from '@testing-library/react';
import WorkspaceFixture from '../src/app/ui-v2/gallery/workspace/workspace-fixture';

// V2.03D R2.1: the gallery workspace shows the unified canvas with fixtures only (no React Flow, no network, nothing kept).
jest.mock('@nx-learning/shared-sections', () => ({}));
jest.mock('@clerk/nextjs', () => ({ UserButton: () => null }));
jest.mock('../src/app/editor/project-canvas', () => { throw new Error('the fixture must not load React Flow'); });
jest.mock('../src/app/editor/version-history', () => { throw new Error('the fixture must not load the V1 history'); });
let mockBoards: { readOnly: boolean; session: unknown }[] = [];
let mockStore: { getItem(key: string): unknown; setItem(key: string, value: string): unknown } | undefined;
jest.mock('@nx-learning/canvas-web', () => {
  const session = {};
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
