import express from 'express';
import { AddressInfo } from 'node:net';
import { projectsRouter } from './projects.routes';

jest.mock('@clerk/express', () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getAuth: (req: express.Request) => ({ isAuthenticated: req.get('Authorization') === 'Bearer valid', userId: 'test-user' }),
  clerkClient: { users: { getUserList: jest.fn() } },
}));
jest.mock('./projects.service', () => ({
  ...jest.requireActual('./projects.service'),
  listProjects: async () => [],
  listSharedProjects: async () => [{ id: 'shared', accessRole: 'VIEWER' }],
  getAccessibleProject: async (_userId: string, id: string) => ({ id, accessRole: 'EDITOR' }),
  listProjectCollaborators: async () => [],
  grantProjectAccess: async (_user: string, _project: string, body: { limited?: boolean; unavailable?: boolean }) => {
    if (body.limited) throw new (jest.requireActual('./projects.service').ProjectError)(429, 'LOOKUP_RATE_LIMITED', 'Too many lookup attempts.', 23);
    if ((body as { quarantine?: boolean }).quarantine) throw new (jest.requireActual('./projects.service').ProjectError)(503, 'RATE_LIMIT_UNAVAILABLE', 'Rate limiting unavailable', 41);
    if ((body as { unavailable?: boolean }).unavailable) throw new (jest.requireActual('./projects.service').ProjectError)(503, 'RATE_LIMIT_UNAVAILABLE', 'Rate limiting unavailable');
    return { id: 'membership', role: 'VIEWER', userId: 'recipient', email: null };
  },
  changeProjectAccess: async () => ({ id: 'membership', role: 'EDITOR', userId: 'recipient' }),
  revokeProjectAccess: async () => undefined,
}));

describe('project HTTP boundary (mocked Clerk)', () => {
  let base: string;
  let server: ReturnType<express.Express['listen']>;
  beforeAll(async () => {
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`;
    process.env.CLERK_SECRET_KEY = 'sk_test_example';
    const app = express();
    app.use('/api/projects', projectsRouter());
    server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/projects`;
  });
  afterAll(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
  it('rejects malformed publishable keys before startup', () => {
    const original = process.env.CLERK_PUBLISHABLE_KEY;
    process.env.CLERK_PUBLISHABLE_KEY = 'pk_test_example';
    try { expect(() => projectsRouter()).toThrow('Invalid Clerk configuration'); }
    finally { process.env.CLERK_PUBLISHABLE_KEY = original; }
  });
  it('allows only configured CORS origin and unauthenticated preflight', async () => {
    const allowed = await fetch(base, { method: 'OPTIONS', headers: { Origin: 'http://localhost:3000' } });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    const denied = await fetch(base, { method: 'OPTIONS', headers: { Origin: 'http://other.example' } });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('rejects missing, cookie-only, malformed and invalid authentication', async () => {
    for (const headers of [{}, { Cookie: '__session=valid' }, { Authorization: 'invalid' }, { Authorization: 'Bearer invalid' }]) {
      const response = await fetch(base, { headers });
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });
  it('validates JSON and IDs and lists projects for a mocked session', async () => {
    const headers = { Authorization: 'Bearer valid', 'Content-Type': 'application/json' };
    expect(await (await fetch(base, { headers })).json()).toEqual({ projects: [] });
    expect((await fetch(base, { method: 'POST', headers, body: '{' })).status).toBe(400);
    expect((await fetch(`${base}/bad`, { method: 'PATCH', headers, body: '{}' })).status).toBe(400);
    expect((await fetch(base, { method: 'POST', headers, body: JSON.stringify({ name: 'ok', ownerId: 'forged' }) })).status).toBe(400);
    expect((await fetch(base, { method: 'POST', headers, body: JSON.stringify({ name: 'x'.repeat(17000) }) })).status).toBe(413);
  });
  it('requires authentication and validates IDs for shared and detail routes', async () => {
    const headers = { Authorization: 'Bearer valid' };
    expect((await fetch(`${base}/shared`)).status).toBe(401);
    expect(await (await fetch(`${base}/shared`, { headers })).json()).toEqual({ projects: [{ id: 'shared', accessRole: 'VIEWER' }] });
    expect((await fetch(`${base}/bad`, { headers })).status).toBe(400);
    const id = '11111111-1111-1111-1111-111111111111';
    expect(await (await fetch(`${base}/${id}`, { headers })).json()).toEqual({ project: { id, accessRole: 'EDITOR' } });
  });
  it('protects collaborator routes and validates both UUIDs', async () => {
    const headers = { Authorization: 'Bearer valid', 'Content-Type': 'application/json' };
    const id = '11111111-1111-1111-1111-111111111111';
    const member = '22222222-2222-2222-2222-222222222222';
    const path = `${base}/${id}/collaborators`;
    expect((await fetch(path)).status).toBe(401);
    expect((await fetch(`${path}/bad`, { method: 'PATCH', headers, body: '{}' })).status).toBe(400);
    expect((await fetch(path, { headers })).status).toBe(200);
    expect((await fetch(path, { method: 'POST', headers, body: '{}' })).status).toBe(201);
    const limited = await fetch(path, { method: 'POST', headers, body: '{"limited":true}' });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('23');
    const closed = await fetch(path, { method: 'POST', headers, body: '{"unavailable":true}' });
    expect(closed.status).toBe(503);
    expect(closed.headers.get('retry-after')).toBeNull();
    expect(await closed.json()).toEqual({ error: { code: 'RATE_LIMIT_UNAVAILABLE', message: 'Rate limiting unavailable' } });
    const quarantined = await fetch(path, { method: 'POST', headers, body: '{"quarantine":true}' });
    expect(quarantined.status).toBe(503);
    expect(quarantined.headers.get('retry-after')).toBe('41');
    expect((await quarantined.json()).error.code).toBe('RATE_LIMIT_UNAVAILABLE');
    expect((await fetch(`${path}/${member}`, { method: 'PATCH', headers, body: '{}' })).status).toBe(200);
    expect((await fetch(`${path}/${member}`, { method: 'DELETE', headers })).status).toBe(204);
  });
});
