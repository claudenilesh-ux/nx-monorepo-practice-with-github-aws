import express from 'express';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken } from '../../../../../libs/notification-events/src/service-token';
import { notificationAccessRouter } from './notification-access';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const input = { eventId: '1a9d7565-345f-41aa-8d02-452243fd1c00', projectId: '2a9d7565-345f-41aa-8d02-452243fd1c00', grantId: '3a9d7565-345f-41aa-8d02-452243fd1c00', recipientUserId: 'user_1' };
it('authenticates before resolving and returns no-store', async () => {
  const resolve = jest.fn(async () => ({ status: 'INVALID', ...input, reason: 'GRANT_REVOKED' }));
  const app = express().use(notificationAccessRouter({ keys: { current: pair.publicKey }, resolve }));
  const server = createServer(app);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('address');
    const url = `http://127.0.0.1:${address.port}/resolve`;
    const send = (token: string) => fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(input) });
    const denied = await send('bad'); expect(denied.status).toBe(401); expect(resolve).not.toHaveBeenCalled();
    const accepted = await send(signServiceToken(pair.privateKey, 'current')); expect(accepted.status).toBe(200); expect(accepted.headers.get('cache-control')).toBe('no-store'); expect(await accepted.json()).toEqual({ status: 'INVALID', ...input, reason: 'GRANT_REVOKED' });
  } finally { await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())); }
});

it('uses the current role and rejects a replaced grant before Clerk lookup', async () => {
  const { resolveAccess } = await import('./notification-resolution');
  const lookup = jest.fn(async () => 'verified@example.test');
  const project = jest.fn(async () => ({ name: 'Current name' }));
  const member = jest.fn(async () => ({ id: input.grantId, role: 'VIEWER' as const }));
  const dependencies = { project, member, lookup };
  expect(await resolveAccess(input, dependencies)).toEqual({ status: 'VALID', ...input, role: 'VIEWER', projectName: 'Current name', email: 'verified@example.test' });
  member.mockResolvedValueOnce({ id: '4a9d7565-345f-41aa-8d02-452243fd1c00', role: 'VIEWER' });
  lookup.mockClear();
  expect(await resolveAccess(input, dependencies)).toEqual({ status: 'INVALID', ...input, reason: 'GRANT_REPLACED' });
  expect(lookup).not.toHaveBeenCalled();
});

it('fails closed for database or identity outages and invalid grants', async () => {
  const { resolveAccess } = await import('./notification-resolution');
  const project = jest.fn(async () => ({ name: 'Project' }));
  const member = jest.fn(async () => ({ id: input.grantId, role: 'EDITOR' as const }));
  const lookup = jest.fn(async (): Promise<string | null> => null);
  expect(await resolveAccess(input, { project, member, lookup })).toEqual({ status: 'INVALID', ...input, reason: 'RECIPIENT_INELIGIBLE' });
  lookup.mockRejectedValueOnce(new Error('identity unavailable'));
  await expect(resolveAccess(input, { project, member, lookup })).rejects.toThrow();
  project.mockRejectedValueOnce(new Error('database unavailable'));
  await expect(resolveAccess(input, { project, member, lookup })).rejects.toThrow();
});

it('resolves over loopback with the real client and a synthetic key', async () => {
  // eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
  const { resolveNotificationAccess } = await import('../../../../notification-service/src/access-client');
  const expected = { status: 'VALID', ...input, role: 'EDITOR', projectName: 'Example', email: 'user@example.test' };
  const app = express().use(notificationAccessRouter({ keys: { current: pair.publicKey }, resolve: async () => expected }));
  const server = createServer(app);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('address');
    expect(await resolveNotificationAccess(input, { url: `http://127.0.0.1:${address.port}/resolve`, key: pair.privateKey, keyId: 'current' })).toEqual(expected);
  } finally { await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())); }
});

it('returns safe errors and limits authenticated requests', async () => {
  const resolve = jest.fn(async () => { throw new Error('private database error'); });
  const server = createServer(express().use(notificationAccessRouter({ keys: { current: pair.publicKey }, resolve })));
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('address');
    const url = `http://127.0.0.1:${address.port}/resolve`;
    const headers = { authorization: `Bearer ${signServiceToken(pair.privateKey, 'current')}`, 'content-type': 'application/json' };
    const send = (body: string) => fetch(url, { method: 'POST', headers, body });
    const bad = await send('{}'); expect(bad.status).toBe(400); expect(resolve).not.toHaveBeenCalled();
    const failed = await send(JSON.stringify(input)); expect(failed.status).toBe(503); expect(failed.headers.get('cache-control')).toBe('no-store'); expect(await failed.text()).not.toContain('private');
    for (let i = 0; i < 58; i++) await send('{}');
    const limited = await send('{}'); expect(limited.status).toBe(429); expect(limited.headers.get('cache-control')).toBe('no-store');
  } finally { await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())); }
});

it('distinguishes deleted projects and removed grants', async () => {
  const { resolveAccess } = await import('./notification-resolution');
  const project = jest.fn(async (): Promise<{ name: string } | null> => null);
  const member = jest.fn(async (): Promise<{ id: string; role: 'EDITOR' | 'VIEWER' } | null> => null);
  const lookup = jest.fn(async () => 'unused@example.test');
  const deps = { project, member, lookup };
  expect(await resolveAccess(input, deps)).toEqual({ status: 'INVALID', ...input, reason: 'PROJECT_DELETED' });
  expect(member).not.toHaveBeenCalled();
  project.mockResolvedValueOnce({ name: 'Project' });
  expect(await resolveAccess(input, deps)).toEqual({ status: 'INVALID', ...input, reason: 'GRANT_REVOKED' });
  expect(lookup).not.toHaveBeenCalled();
});
