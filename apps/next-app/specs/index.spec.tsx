import Home from '../src/app/(workspace)/page';
import { redirect } from 'next/navigation';

jest.mock('@clerk/nextjs/server', () => ({ auth: jest.fn() }));
jest.mock('next/navigation', () => ({ redirect: jest.fn() }));

// The home route is the projects workspace; signed-out visitors are stopped by the (workspace) layout's auth.protect().
const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; jest.mocked(redirect).mockClear(); });

it('shows the workspace at / with Canvas V2 on', () => {
  process.env.ARCHLOOM_UI_V2_PREVIEW = 'enabled';
  expect(Home()).toBeNull();
  expect(redirect).not.toHaveBeenCalled();
});

it('sends visitors to /editor with Canvas V2 off', () => {
  process.env.ARCHLOOM_UI_V2_PREVIEW = '';
  process.env.ARCHLOOM_CANVAS_V2_ROLLOUT = '';
  Home();
  expect(redirect).toHaveBeenCalledWith('/editor');
});
