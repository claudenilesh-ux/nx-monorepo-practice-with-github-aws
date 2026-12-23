import express from 'express';
import { generateKeyPairSync } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, signDiagramToken, signTutorToken } from '../../../../../libs/diagram-access/src';
import { characterMeter } from './character-meter';
import { diagramAccessRouter } from './diagram-access';
import { tutorPublicKeys } from './tutor-access';
import { ProjectError } from './projects.service';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { verifyTutorToken } from '../../../../../libs/diagram-access/src';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const tutor = pair();
const diagram = pair();
const request: AccessRequest = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' };
const resolveRole = jest.fn<Promise<string>, [string, string]>();
let server: ReturnType<express.Express['listen']>;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use('/internal/v1/tutor-access', diagramAccessRouter({ keys: { tutor: tutor.publicKey }, verify: verifyTutorToken, resolveRole }));
  server = await new Promise((ready) => { const listener = app.listen(0, '127.0.0.1', () => ready(listener)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/v1/tutor-access`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => resolveRole.mockReset().mockResolvedValue('EDITOR'));

const token = (bound: AccessRequest = request) => signTutorToken(bound, tutor.privateKey, 'tutor');
const post = (body: unknown, bearer: string | null = token(), path = '/resolve') =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('internal tutor access endpoint', () => {
  it.each([['OWNER', 200], ['EDITOR', 200], ['VIEWER', 403], ['ADMIN', 403]])('%s -> %i', async (role, status) => {
    resolveRole.mockResolvedValue(role);
    const response = await post(request);
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(status === 200 ? { ...request, role, allowed: true } : { ...request, allowed: false });
  });

  it('an outsider or unknown project is 404 PROJECT_NOT_FOUND', async () => {
    resolveRole.mockRejectedValue(new ProjectError(404, 'PROJECT_NOT_FOUND', 'Project not found'));
    const response = await post(request);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found' } });
  });

  it('refuses diagram tokens, wrong keys and no token before any lookup', async () => {
    for (const bearer of [null, 'garbage', signDiagramToken(request, tutor.privateKey, 'tutor'), signTutorToken(request, diagram.privateKey, 'tutor'), signTutorToken(request, tutor.privateKey, 'unknown')])
      expect((await post(request, bearer)).status).toBe(401);
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it('a body that differs from the token is 401; oversized is 413', async () => {
    expect((await post({ ...request, projectId: '445f7565-345f-41aa-8d02-452243fd1c00' })).status).toBe(401);
    expect((await post({ ...request, pad: 'x'.repeat(2000) })).status).toBe(413);
    expect(resolveRole).not.toHaveBeenCalled();
  });

  it('counts AI characters only for the user and project of the token, and admits nothing uncounted', async () => {
    const seen: unknown[] = [];
    let down = false;
    const app = express();
    app.use('/t', diagramAccessRouter({ keys: { tutor: tutor.publicKey }, verify: verifyTutorToken, resolveRole, character: characterMeter(() => (down ? undefined : { eval: async (_s: string, keys: string[], args: string[]) => { seen.push([keys, args]); return 29; } }) as never, () => new Date('2026-12-23T10:00:00Z')) }));
    const l = await new Promise<ReturnType<express.Express['listen']>>((ready) => { const x = app.listen(0, '127.0.0.1', () => ready(x)); });
    const ask = (body: object, bearer = token()) => fetch(`http://127.0.0.1:${(l.address() as AddressInfo).port}/t/character`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` }, body: JSON.stringify(body) });
    const kept = await ask({ ...request, step: 'reserve', kind: 'new' });
    expect(await kept.json()).toEqual({ allowed: true, left: 29, month: '2026-12', resets: '2027-01-01' });
    expect(seen).toEqual([[['archloom:characters:new:2026-12:user_abc123'], ['30', String(40 * 24 * 3600)]]]);
    expect((await ask({ ...request, userId: 'user_other', step: 'reserve', kind: 'new' })).status).toBe(401);
    expect((await ask({ ...request, step: 'reserve', kind: 'new' }, signDiagramToken(request, tutor.privateKey, 'tutor'))).status).toBe(401);
    for (const bad of [{ step: 'reserve', kind: 'free' }, { step: 'refund', kind: 'new', month: '*' }, { step: 'missing', types: ['her own words'] }, {}]) expect((await ask({ ...request, ...bad })).status).toBe(400);
    expect(seen).toHaveLength(1);
    down = true;
    expect((await ask({ ...request, step: 'reserve', kind: 'new' })).status).toBe(503);
    l.closeAllConnections(); l.close();
    expect((await post({ ...request, step: 'reserve', kind: 'new' }, token(), '/character')).status).toBe(404); // the Diagram Service's mount has none
  });

  it('has no existence route', async () => {
    expect((await post({ projectId: request.projectId }, token(), '/exists')).status).toBe(404);
  });

  it('only answers loopback callers', async () => {
    const app = express();
    app.use('/t', diagramAccessRouter({ keys: { tutor: tutor.publicKey }, verify: verifyTutorToken, resolveRole }));
    const other = await new Promise<ReturnType<express.Express['listen']>>((ready) => { const l = app.listen(0, '0.0.0.0', () => ready(l)); });
    const lan = Object.values(require('node:os').networkInterfaces()).flat().find((i: { family: string; internal: boolean } | undefined) => i?.family === 'IPv4' && !i.internal) as { address: string } | undefined;
    if (lan) expect((await fetch(`http://${lan.address}:${(other.address() as AddressInfo).port}/t/resolve`, { method: 'POST', headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' }, body: JSON.stringify(request) })).status).toBe(403);
    other.close();
  });
});

describe('tutor service keys', () => {
  const json = (keys: Record<string, string>) => JSON.stringify(keys);
  it('accepts its own key; empty means none', () => {
    expect(tutorPublicKeys({ TUTOR_SERVICE_PUBLIC_KEYS: json({ tutor: tutor.publicKey }) })).toEqual({ tutor: tutor.publicKey });
    expect(tutorPublicKeys({})).toEqual({});
  });
  it('refuses a key shared with the Diagram or Notification Service', () => {
    expect(() => tutorPublicKeys({ TUTOR_SERVICE_PUBLIC_KEYS: json({ tutor: diagram.publicKey }), DIAGRAM_SERVICE_PUBLIC_KEYS: json({ d: diagram.publicKey }) })).toThrow('must differ');
    expect(() => tutorPublicKeys({ TUTOR_SERVICE_PUBLIC_KEYS: json({ tutor: diagram.publicKey }), NOTIFICATION_SERVICE_PUBLIC_KEYS: json({ n: diagram.publicKey }) })).toThrow('must differ');
  });
  it('refuses reserved key IDs', () => {
    for (const id of ['isolated-test-1', 'local-development-1'])
      expect(() => tutorPublicKeys({ TUTOR_SERVICE_PUBLIC_KEYS: json({ [id]: tutor.publicKey }) })).toThrow('reserved key IDs');
  });
});
