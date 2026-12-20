import { render } from '@testing-library/react';
import Editor from '../src/app/editor/editor';

jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'user', sessionId: 'session', getToken: jest.fn() }), useClerk: () => ({ signOut: jest.fn() }), useUser: () => ({ user: null }), UserButton: () => null }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }) }));
jest.mock('@nx-learning/shared-sections', () => { throw new Error('component bundle unavailable'); });

it('offers a reload when the editor components fail to load', async () => {
  const { findByRole, getByRole } = render(<Editor />);
  expect((await findByRole('alert')).textContent).toMatch(/unable to load the editor/i);
  expect(getByRole('button', { name: 'Reload' })).toBeTruthy();
});
