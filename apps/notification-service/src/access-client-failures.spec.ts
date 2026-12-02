import { createServer, ServerResponse } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { resolveNotificationAccess } from './access-client';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const input = { eventId: '1a9d7565-345f-41aa-8d02-452243fd1c00', projectId: '2a9d7565-345f-41aa-8d02-452243fd1c00', grantId: '3a9d7565-345f-41aa-8d02-452243fd1c00', recipientUserId: 'user_1' };
async function check(handler: (response: ServerResponse) => void) {
  const server = createServer((_request, response) => handler(response));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('missing address');
    return await resolveNotificationAccess(input, { url: `http://127.0.0.1:${address.port}/resolve`, key: privateKey, keyId: 'current' });
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}
it.each([
  ['malformed JSON', (r: ServerResponse) => r.end('{'), 'TEMPORARY_FAILURE'],
  ['oversized response', (r: ServerResponse) => r.end('x'.repeat(8193)), 'TEMPORARY_FAILURE'],
  ['redirect', (r: ServerResponse) => { r.statusCode = 302; r.setHeader('location', '/elsewhere'); r.end(); }, 'TEMPORARY_FAILURE'],
  ['service outage', (r: ServerResponse) => { r.statusCode = 503; r.end(); }, 'TEMPORARY_FAILURE'],
  ['access denied', (r: ServerResponse) => { r.statusCode = 403; r.end(); }, 'AUTH_OR_CONFIG_FAILURE'],
  ['unexpected fields', (r: ServerResponse) => r.end(JSON.stringify({ status:'INVALID', ...input, reason:'GRANT_REVOKED', email:'forbidden@example.invalid' })), 'TEMPORARY_FAILURE'],
])('fails closed on %s', async (_name, handler, expected) => {
  expect(await check(handler)).toEqual({ status: expected });
});
it('rejects non-loopback plain HTTP before connecting', async () => {
  expect(await resolveNotificationAccess(input, { url: 'http://example.invalid/resolve', key: privateKey, keyId: 'current' })).toEqual({ status: 'AUTH_OR_CONFIG_FAILURE' });
});
