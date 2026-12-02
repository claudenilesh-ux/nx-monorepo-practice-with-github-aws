import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { resolveNotificationAccess } from './access-client';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const identity = { eventId: '1a9d7565-345f-41aa-8d02-452243fd1c00', projectId: '2a9d7565-345f-41aa-8d02-452243fd1c00', grantId: '3a9d7565-345f-41aa-8d02-452243fd1c00', recipientUserId: 'user_1' };
it('rejects a response with mismatched identity', async () => {
  const server = createServer((_req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ status: 'INVALID', ...identity, grantId: 'different', reason: 'GRANT_REVOKED' })); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('address');
    expect(await resolveNotificationAccess(identity, { url: `http://127.0.0.1:${address.port}/resolve`, key: pair.privateKey, keyId: 'one' })).toEqual({ status: 'TEMPORARY_FAILURE' });
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});

it('fails closed when the endpoint exceeds the five-second deadline', async () => {
  const server = createServer(() => undefined);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('address');
    expect(await resolveNotificationAccess(identity, { url: `http://127.0.0.1:${address.port}/resolve`, key: pair.privateKey, keyId: 'one' })).toEqual({ status: 'TEMPORARY_FAILURE' });
  } finally { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}, 12000);
