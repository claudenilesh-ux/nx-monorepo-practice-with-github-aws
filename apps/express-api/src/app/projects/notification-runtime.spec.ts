import express from 'express';
import { createServer } from 'node:http';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken } from '../../../../../libs/notification-events/src/service-token';
// Loaded at file level (after the hoisted jest.mock calls) so the TypeScript transform and module graph load are not counted against the
// 5 s test timeout, which CPU starvation exceeded when the full suite ran next to builds (12B.06 G2). The module reads its env lazily.
import { internalNotificationRouter } from './notification-access-runtime';

const lookup = jest.fn();
const project = jest.fn();
const member = jest.fn();
jest.mock('@clerk/express', () => ({ clerkClient: { users: { getUserList: (...args: unknown[]) => lookup(...args) } } }));
jest.mock('../database/prisma', () => ({ getPrisma: () => ({ project: { findUnique: project }, projectCollaborator: { findUnique: member } }) }));

it('classifies current Clerk eligibility and provider failures safely', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const previous = process.env.NOTIFICATION_SERVICE_PUBLIC_KEYS;
  process.env.NOTIFICATION_SERVICE_PUBLIC_KEYS = JSON.stringify({ synthetic: pair.publicKey.export({ type:'spki', format:'pem' }) });
  const identity = { eventId:randomUUID(), projectId:randomUUID(), grantId:randomUUID(), recipientUserId:'user_synthetic' };
  project.mockResolvedValue({ name:'Current project' });
  member.mockResolvedValue({ id:identity.grantId, role:'VIEWER' });
  const user = { id:identity.recipientUserId, banned:false, locked:false, primaryEmailAddressId:'primary', emailAddresses:[{ id:'primary', emailAddress:'verified@example.invalid', verification:{ status:'verified' } }] };
  const server = createServer(express().use(internalNotificationRouter()));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('missing address');
    const send = () => fetch(`http://127.0.0.1:${address.port}/resolve`, { method:'POST', headers:{ authorization:`Bearer ${signServiceToken(pair.privateKey, 'synthetic')}`, 'content-type':'application/json' }, body:JSON.stringify(identity) });
    for (const ineligible of [{ ...user, banned:true }, { ...user, locked:true }, { ...user, primaryEmailAddressId:null }, { ...user, emailAddresses:[{ ...user.emailAddresses[0], verification:{ status:'unverified' } }] }]) {
      lookup.mockResolvedValueOnce({ totalCount:1, data:[ineligible] });
      const response = await send();
      expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ status:'INVALID', ...identity, reason:'RECIPIENT_INELIGIBLE' });
    }
    lookup.mockResolvedValueOnce({ totalCount:0, data:[] });
    expect(await (await send()).json()).toMatchObject({ status:'INVALID', reason:'RECIPIENT_INELIGIBLE' });
    lookup.mockRejectedValueOnce(new Error('private provider failure'));
    const unavailable = await send(); expect(unavailable.status).toBe(503); expect(await unavailable.text()).not.toContain('private');
    project.mockRejectedValueOnce(new Error('private database failure'));
    const failed = await send(); expect(failed.status).toBe(503); expect(await failed.text()).not.toContain('private');
  } finally {
    if (previous === undefined) delete process.env.NOTIFICATION_SERVICE_PUBLIC_KEYS; else process.env.NOTIFICATION_SERVICE_PUBLIC_KEYS = previous;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
