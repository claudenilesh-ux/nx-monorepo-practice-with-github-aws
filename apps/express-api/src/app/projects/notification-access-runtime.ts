import { createPublicKey } from 'node:crypto';
import { clerkClient } from '@clerk/express';
import { getPrisma } from '../database/prisma';
import { notificationAccessRouter } from './notification-access';
import { resolveAccess } from './notification-resolution';

/** JSON object of key ID to RSA public-key PEM. Empty yields no keys, so every service call is rejected. */
export function parseServicePublicKeys(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.entries(parsed).some(([id, key]) => !/^[A-Za-z0-9_-]{1,64}$/.test(id) || typeof key !== 'string')) throw new Error('Invalid service key configuration');
  const keys = parsed as Record<string, string>;
  for (const value of Object.values(keys)) {
    if (!/^-----BEGIN PUBLIC KEY-----/.test(value)) throw new Error('Invalid service public key');
    const key = createPublicKey(value);
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('Invalid service public key');
  }
  return keys;
}

export function internalNotificationRouter() {
  const keys = parseServicePublicKeys(process.env.NOTIFICATION_SERVICE_PUBLIC_KEYS);
  return notificationAccessRouter({ keys, resolve: identity => resolveAccess(identity, {
    project: id => getPrisma().project.findUnique({ where: { id }, select: { name: true } }),
    member: (projectId, userId) => getPrisma().projectCollaborator.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { id: true, role: true } }),
    lookup: async userId => {
      const result = await clerkClient.users.getUserList({ userId: [userId], limit: 2 });
      if (result.totalCount !== result.data.length) throw new Error('Incomplete identity result');
      if (result.data.length !== 1) return null;
      const user = result.data[0];
      const address = user.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
      return user.id === userId && !user.banned && !user.locked && address?.verification?.status === 'verified' ? address.emailAddress : null;
    },
  }) });
}
