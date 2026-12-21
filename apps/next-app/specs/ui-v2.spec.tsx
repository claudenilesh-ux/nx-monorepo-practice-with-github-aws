import { act, fireEvent, render } from '@testing-library/react';
import { canvasDocument, requireV2Preview } from '../src/app/ui-v2/preview-gate';
import { readTheme } from '../src/app/ui-v2/theme-cookie';
import { V2Theme } from '../src/app/ui-v2/theme';
import Gallery from '../src/app/ui-v2/gallery/gallery';
import { DRAWING_TOOLS } from '../src/app/ui-v2/drawing-toolbar';

const mockProtect = jest.fn(async () => undefined);
const mockNotFound = jest.fn(() => { throw new Error('NOT_FOUND'); });
jest.mock('@clerk/nextjs/server', () => ({ auth: { protect: () => mockProtect() } }));
jest.mock('next/navigation', () => ({ notFound: () => mockNotFound() }));
jest.mock('@nx-learning/shared-sections', () => ({}));
jest.mock('../src/app/editor/editor-route', () => ({ __esModule: true, default: () => null }));

const flag = process.env.ARCHLOOM_UI_V2_PREVIEW;
afterEach(() => { process.env.ARCHLOOM_UI_V2_PREVIEW = flag; jest.clearAllMocks(); });

it.each([undefined, '', 'true', '1', 'Enabled', ' enabled'])('keeps V2 off for the flag value %p', async value => {
  if (value === undefined) delete process.env.ARCHLOOM_UI_V2_PREVIEW;
  else process.env.ARCHLOOM_UI_V2_PREVIEW = value;
  await expect(requireV2Preview()).rejects.toThrow('NOT_FOUND');
  expect(mockProtect).toHaveBeenCalledTimes(1);
});

// V2.03C-U5.0 D2-A: the canvas workspace uses the Diagram Service's own value, so one setting switches both.
it('turns the canvas workspace on only for ARCHLOOM_CANVAS_DOCUMENT=1', () => {
  const saved = process.env.ARCHLOOM_CANVAS_DOCUMENT;
  try {
    for (const value of [undefined, '', '0', 'enabled', 'true', ' 1']) {
      if (value === undefined) delete process.env.ARCHLOOM_CANVAS_DOCUMENT; else process.env.ARCHLOOM_CANVAS_DOCUMENT = value;
      expect(canvasDocument()).toBe(false);
    }
    process.env.ARCHLOOM_CANVAS_DOCUMENT = '1';
    expect(canvasDocument()).toBe(true);
  } finally { if (saved === undefined) delete process.env.ARCHLOOM_CANVAS_DOCUMENT; else process.env.ARCHLOOM_CANVAS_DOCUMENT = saved; }
});

it('allows V2 only for an authenticated request with the exact flag value', async () => {
  process.env.ARCHLOOM_UI_V2_PREVIEW = 'enabled';
  await expect(requireV2Preview()).resolves.toBeUndefined();
  mockProtect.mockRejectedValueOnce(new Error('SIGN_IN'));
  await expect(requireV2Preview()).rejects.toThrow('SIGN_IN');
});

it('falls back to light for a missing or unknown theme', () => {
  expect([undefined, '', 'DARK', 'x', 'light'].map(readTheme)).toEqual(['light', 'light', 'light', 'light', 'light']);
  expect(readTheme('dark')).toBe('dark');
});

it('switches the scoped theme, also when the cookie cannot be written', async () => {
  Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: () => { throw new Error('refused'); } });
  const view = render(<V2Theme initial="light"><Gallery /></V2Theme>);
  await act(async () => undefined);
  const scope = view.container.querySelector('[data-ui="v2"]');
  expect(scope?.getAttribute('data-theme')).toBe('light');
  fireEvent.click(view.container.querySelector('uic-icon-button[label="Dark theme"]') as Element);
  expect(scope?.getAttribute('data-theme')).toBe('dark');
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  // Body portals get the same scope, and V1 gets it back untouched.
  expect([document.body.dataset.ui, document.body.dataset.theme]).toEqual(['v2', 'dark']);
  view.unmount();
  expect(document.body.attributes).toHaveLength(0);
  delete (document as unknown as { cookie?: string }).cookie;
});

it('shows unavailable features only as disabled, labelled demos', async () => {
  const view = render(<V2Theme initial="light"><Gallery /></V2Theme>);
  await act(async () => undefined);
  const demos = [...view.container.querySelectorAll('.v2-demo')];
  expect(demos.length).toBeGreaterThan(0);
  for (const demo of demos) {
    expect(demo.textContent).toContain('DEMO ONLY');
    for (const control of demo.querySelectorAll('button, input, textarea, select')) expect(control.matches(':disabled')).toBe(true);
  }
  const tools = [...view.container.querySelectorAll('[role="toolbar"] uic-icon-button')];
  expect(tools).toHaveLength(DRAWING_TOOLS.length);
  expect(tools.every(tool => tool.hasAttribute('disabled') || (tool as unknown as { disabled?: boolean }).disabled)).toBe(true);
});

it.each([
  ['home page', () => require('../src/app/ui-v2/editor/page').default({ searchParams: Promise.resolve({}) })],
  ['project page', () => require('../src/app/ui-v2/editor/[projectId]/page').default({ params: Promise.resolve({ projectId: 'p1' }), searchParams: Promise.resolve({}) })],
])('gates the V2 editor %s', async (_, render) => {
  delete process.env.ARCHLOOM_UI_V2_PREVIEW;
  await expect(render()).rejects.toThrow('NOT_FOUND');
  expect(mockProtect).toHaveBeenCalled();
});
