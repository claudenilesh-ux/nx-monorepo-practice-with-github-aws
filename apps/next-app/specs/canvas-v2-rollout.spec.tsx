import { render } from '@testing-library/react';
import Home from '../src/app/(workspace)/page';
import WorkspaceLayout from '../src/app/(workspace)/layout';
import WorkspaceProjectPage from '../src/app/(workspace)/p/[projectId]/page';
import EditorLayout from '../src/app/editor/layout';
import EditorPage from '../src/app/editor/page';
import ProjectPage from '../src/app/editor/[projectId]/page';
import UiV2Layout from '../src/app/ui-v2/layout';
import UiV2EditorPage from '../src/app/ui-v2/editor/page';
import UiV2ProjectPage from '../src/app/ui-v2/editor/[projectId]/page';
import GalleryPage from '../src/app/ui-v2/gallery/page';

// V2.03D R3: the rollout switch, its flag-state truth table, the 307 redirects and the misconfiguration guard.
const mockProtect = jest.fn(async () => undefined);
const mockAuth = jest.fn(async () => ({ userId: 'user_test' }));
jest.mock('@clerk/nextjs/server', () => {
  const auth = () => mockAuth();
  auth.protect = () => mockProtect();
  return { auth };
});
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, // Next answers 307 for a page render
}));
jest.mock('../src/app/ui-v2/theme', () => ({ V2Theme: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('../src/app/ui-v2/gallery/gallery', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/app/editor/editor-route', () => ({ __esModule: true, default: () => <div data-testid="editor-route" /> }));

type Flags = { P: boolean; C: boolean; R: boolean };
function set({ P, C, R }: Flags) {
  process.env.ARCHLOOM_UI_V2_PREVIEW = P ? 'enabled' : '';
  process.env.ARCHLOOM_CANVAS_DOCUMENT = C ? '1' : '';
  process.env.ARCHLOOM_CANVAS_V2_ROLLOUT = R ? 'enabled' : '';
}
const outcome = async (run: () => Promise<unknown>) => { try { await run(); return 'OK'; } catch (e) { return (e as Error).message; } };
const query = Promise.resolve({ tab: 'share', tag: ['a', 'b'] });
const v1 = async (id?: string) => outcome(() => (id ? ProjectPage({ params: Promise.resolve({ projectId: id }), searchParams: query }) : EditorPage({ searchParams: query })));
const none = Promise.resolve({});
const v2 = async () => [await outcome(() => UiV2Layout({ children: null })), await outcome(() => UiV2EditorPage({ searchParams: none })), await outcome(() => UiV2ProjectPage({ params: Promise.resolve({ projectId: 'p1' }), searchParams: none }))];
const V2_OPEN = ['OK', 'REDIRECT /', 'REDIRECT /p/p1']; // the old /ui-v2/editor addresses move to the simple routes
const editorRoute = async () => !!render(await EditorLayout({ children: null })).queryByTestId('editor-route');

const saved = { ...process.env };
let warn: jest.SpyInstance;
beforeEach(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { process.env = { ...saved }; warn.mockRestore(); });

describe('truth table (R3.1)', () => {
  it.each([
    [{ P: false, C: false, R: false }], [{ P: false, C: true, R: false }], [{ P: true, C: false, R: false }], [{ P: true, C: true, R: false }],
  ])('OFF %j: V1 is never redirected and V2 follows the preview flag alone', async (flags) => {
    set(flags);
    expect(await v1()).toBe('OK');
    expect(await v1('p1')).toBe('OK');
    expect(await editorRoute()).toBe(true);
    expect(await v2()).toEqual(flags.P ? V2_OPEN : ['NOT_FOUND', 'NOT_FOUND', 'NOT_FOUND']);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([[{ P: false, C: true, R: true }], [{ P: true, C: true, R: true }]])('ON %j: V1 redirects with the query, V2 opens without the preview flag', async (flags) => {
    set(flags);
    expect(await v1()).toBe('REDIRECT /?tab=share&tag=a&tag=b');
    expect(await v1('3f6d1c3e-1111-4222-8333-444455556666')).toBe('REDIRECT /p/3f6d1c3e-1111-4222-8333-444455556666?tab=share&tag=a&tag=b');
    expect(await editorRoute()).toBe(false); // the workspace is not rendered on the way (R4: /editor without the switch shows Canvas V2)
    expect(await v2()).toEqual(V2_OPEN);
    expect(await outcome(() => GalleryPage())).toBe(flags.P ? 'OK' : 'NOT_FOUND'); // the gallery stays behind the preview flag
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([[{ P: false, C: false, R: true }], [{ P: true, C: false, R: true }]])('ON without ARCHLOOM_CANVAS_DOCUMENT=1 %j is treated as OFF, with one warning', async (flags) => {
    set(flags);
    expect(await v1()).toBe('OK');
    expect(await v1('p1')).toBe('OK');
    expect(await editorRoute()).toBe(true);
    expect(await v2()).toEqual(flags.P ? V2_OPEN : ['NOT_FOUND', 'NOT_FOUND', 'NOT_FOUND']);
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1); // once per server process (see below)
  });

  it('logs the misconfiguration warning once per server process', () => {
    set({ P: false, C: false, R: true });
    jest.isolateModules(() => {
      const { canvasV2Rollout } = jest.requireActual<typeof import('../src/app/ui-v2/preview-gate')>('../src/app/ui-v2/preview-gate');
      expect([canvasV2Rollout(), canvasV2Rollout(), canvasV2Rollout()]).toEqual([false, false, false]);
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('ARCHLOOM_CANVAS_DOCUMENT is not 1');
  });
});

it.each(['Enabled', 'true', '1', 'on', ' enabled'])('only the exact value enabled turns the rollout on (%j is OFF)', async (value) => {
  set({ P: false, C: true, R: false });
  process.env.ARCHLOOM_CANVAS_V2_ROLLOUT = value;
  expect(await v1('p1')).toBe('OK');
  expect(await v2()).toEqual(['NOT_FOUND', 'NOT_FOUND', 'NOT_FOUND']);
});

it('rollback: turning the switch off restores V1 with no redirect', async () => {
  set({ P: false, C: true, R: true });
  expect(await v1('p1')).toBe('REDIRECT /p/p1?tab=share&tag=a&tag=b');
  set({ P: false, C: true, R: false });
  expect(await v1('p1')).toBe('OK');
  expect(await editorRoute()).toBe(true);
});

it('keeps an unusual project id in one path segment and drops nothing from the query', async () => {
  set({ P: false, C: true, R: true });
  expect(await outcome(() => ProjectPage({ params: Promise.resolve({ projectId: 'a/b?c' }), searchParams: Promise.resolve({ q: 'x y&z' }) }))).toBe('REDIRECT /p/a%2Fb%3Fc?q=x+y%26z');
  expect(await outcome(() => EditorPage({ searchParams: Promise.resolve({}) }))).toBe('REDIRECT /');
});

it('authentication stays first: a signed-out request never reaches a V2 route', async () => {
  set({ P: false, C: true, R: true });
  mockProtect.mockRejectedValueOnce(new Error('SIGN_IN'));
  expect(await outcome(() => UiV2EditorPage({ searchParams: none }))).toBe('SIGN_IN');
});

it('the simple routes: / and /p/<id> show the workspace under the rollout, and send people to /editor when it is off', async () => {
  const project = () => outcome(() => WorkspaceProjectPage({ params: Promise.resolve({ projectId: 'a/b' }) }));
  const workspace = async () => { const view = render(await WorkspaceLayout({ children: null })); const on = !!view.queryByTestId('editor-route'); view.unmount(); return on; };
  set({ P: false, C: true, R: true });
  expect([await outcome(async () => Home()), await project(), await workspace()]).toEqual(['OK', 'OK', true]);
  set({ P: true, C: false, R: false });
  expect([await outcome(async () => Home()), await project(), await workspace()]).toEqual(['OK', 'OK', true]);
  set({ P: false, C: true, R: false });
  expect([await outcome(async () => Home()), await project(), await workspace()]).toEqual(['REDIRECT /editor', 'REDIRECT /editor/a%2Fb', false]);
});

it('authentication stays first on the simple routes', async () => {
  set({ P: false, C: true, R: true });
  mockProtect.mockRejectedValueOnce(new Error('SIGN_IN'));
  expect(await outcome(() => WorkspaceLayout({ children: null }))).toBe('SIGN_IN');
});
