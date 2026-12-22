import { render, screen } from '@testing-library/react';
import { AuthLayout } from '../src/app/_components/auth-layout/auth-layout';
import PersonalHome from '../src/app/ui-v2/personal-home';
import { V2Theme } from '../src/app/ui-v2/theme';

jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

// UI-23 §4 (developer decision 2026-12-22): sign-in and Home stand on the still page ground, nothing animates behind them.
let frames: jest.SpyInstance, context: jest.SpyInstance;
beforeEach(() => {
  frames = jest.spyOn(window, 'requestAnimationFrame');
  context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => jest.restoreAllMocks());

const expectStill = (root: Element) => {
  expect(root.querySelector('[data-ui="v2"][data-look="clear-glass"]')).not.toBeNull();
  expect(root.querySelector('canvas')).toBeNull();
  expect(frames).not.toHaveBeenCalled();
  expect(context.mock.calls.filter(([kind]) => kind !== '2d')).toEqual([]); // covers draw one 2d picture; no WebGL
};

it('sign-in mounts no backdrop canvas and starts no animation loop', async () => {
  const view = render(await AuthLayout({ children: <p>form</p> }));
  expect(screen.getByText('form')).toBeTruthy();
  expectStill(view.container);
});

it('Home mounts no backdrop canvas and starts no animation loop', () => {
  const view = render(<V2Theme initial="dark"><PersonalHome userId="u1" projects={[]} status="loaded" asking={false} onOpen={jest.fn()} onAsk={jest.fn()} onCreate={jest.fn()} onRetry={jest.fn()} /></V2Theme>);
  expect(screen.getByLabelText('Ask anything')).toBeTruthy();
  expectStill(view.container);
});
