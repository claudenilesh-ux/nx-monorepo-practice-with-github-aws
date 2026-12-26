/** @jest-environment node */
import { diagramOrigin } from '../src/app/editor/diagram-origin';

// The persistence guard moved out of the V1 diagram client (V2.03D R4); its cases are unchanged.
const origin = 'http://localhost:3913';
const env = { ...process.env };
afterEach(() => { process.env = { ...env }; });

describe('diagramOrigin', () => {
  const enable = (patch: Record<string, string | undefined> = {}) => Object.assign(process.env, { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'isolated-test', NEXT_PUBLIC_DIAGRAM_API_URL: origin, NEXT_PUBLIC_API_URL: 'http://localhost:3911', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' }, patch);
  it('is off by default and on only for the complete isolated configuration', () => {
    delete process.env.NEXT_PUBLIC_DIAGRAM_PERSISTENCE;
    expect(diagramOrigin()).toBeNull();
    enable(); expect(diagramOrigin()).toBe(origin);
  });
  it.each([
    ['another switch value', { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'true' }],
    ['a live Clerk key', { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_x' }],
    ['the development Project Service', { NEXT_PUBLIC_API_URL: 'http://localhost:3001' }],
    ['the development Diagram Service', { NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3003' }],
    ['a remote host', { NEXT_PUBLIC_DIAGRAM_API_URL: 'https://diagrams.example.com' }],
    ['a path', { NEXT_PUBLIC_DIAGRAM_API_URL: `${origin}/x` }],
    ['no origin', { NEXT_PUBLIC_DIAGRAM_API_URL: '' }],
    ['one origin for both services', { NEXT_PUBLIC_API_URL: origin }],
  ])('stays off with %s', (_name, patch) => { enable(patch); expect(diagramOrigin()).toBeNull(); });
  // The public release: one https origin for every service, production Clerk keys.
  const live = { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'live', NEXT_PUBLIC_DIAGRAM_API_URL: 'https://app.example.com', NEXT_PUBLIC_API_URL: 'https://app.example.com', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_x' };
  it('is on for the complete live configuration', () => { enable(live); expect(diagramOrigin()).toBe('https://app.example.com'); });
  it.each([
    ['a development Clerk key', { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' }],
    ['plain http', { NEXT_PUBLIC_DIAGRAM_API_URL: 'http://app.example.com', NEXT_PUBLIC_API_URL: 'http://app.example.com' }],
    ['a loopback address', { NEXT_PUBLIC_DIAGRAM_API_URL: 'https://localhost', NEXT_PUBLIC_API_URL: 'https://localhost' }],
    ['two origins', { NEXT_PUBLIC_API_URL: 'https://api.example.com' }],
  ])('live stays off with %s', (_name, patch) => { enable({ ...live, ...patch }); expect(diagramOrigin()).toBeNull(); });
  it('trial is the live configuration with development Clerk keys, and nothing else', () => {
    const trial = { ...live, NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'trial', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x' };
    enable(trial); expect(diagramOrigin()).toBe('https://app.example.com');
    enable({ ...trial, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_x' }); expect(diagramOrigin()).toBeNull();
    enable({ ...trial, NEXT_PUBLIC_API_URL: 'https://api.example.com' }); expect(diagramOrigin()).toBeNull();
  });
  // 13.07 R8: the ordinary local-development profile, bound to exactly the development pair.
  const local = { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'local-development', NEXT_PUBLIC_DIAGRAM_API_URL: 'http://localhost:3003', NEXT_PUBLIC_API_URL: 'http://localhost:3001' };
  it('is on for the complete local development configuration', () => { enable(local); expect(diagramOrigin()).toBe('http://localhost:3003'); });
  it.each([
    ['an isolated Diagram port', { NEXT_PUBLIC_DIAGRAM_API_URL: origin }],
    ['an isolated Project port', { NEXT_PUBLIC_API_URL: 'http://localhost:3911' }],
    ['a live Clerk key', { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_x' }],
    ['https or a remote host', { NEXT_PUBLIC_DIAGRAM_API_URL: 'https://localhost:3003' }],
    ['a cloud Project Service', { NEXT_PUBLIC_API_URL: 'https://api.example.com' }],
    ['another spelling', { NEXT_PUBLIC_DIAGRAM_PERSISTENCE: 'local' }],
  ])('local profile stays off with %s', (_name, patch) => { enable({ ...local, ...patch }); expect(diagramOrigin()).toBeNull(); });
});

