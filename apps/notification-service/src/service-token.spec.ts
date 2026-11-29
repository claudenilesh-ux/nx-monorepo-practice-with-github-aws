import { generateKeyPairSync } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken, verifyServiceToken } from '../../../libs/notification-events/src/service-token';

describe('service tokens', () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = 1_700_000_000;
  it('accepts a signed token and overlapping keys', () => {
    const token = signServiceToken(keys.privateKey, 'active', now);
    expect(verifyServiceToken(token, { active: keys.publicKey, old: other.publicKey }, now)).toBe(true);
  });
  it('rejects expiration, unknown keys and wrong signatures', () => {
    const token = signServiceToken(keys.privateKey, 'active', now);
    expect(verifyServiceToken(token, { active: keys.publicKey }, now + 71)).toBe(false);
    expect(verifyServiceToken(token, { old: keys.publicKey }, now)).toBe(false);
    expect(verifyServiceToken(token, { active: other.publicKey }, now)).toBe(false);
  });
});

describe('claim restrictions', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = 1_700_000_000;
  const header = { alg: 'RS256', typ: 'JWT', kid: 'active' };
  const claims = { iss: 'archloom-notification-service', aud: 'archloom-project-service', sub: 'notification-service', scope: 'notification:resolve', jti: '345f7565-345f-41aa-8d02-452243fd1c00', iat: now, exp: now + 60 };
  function token(h: object, c: object) {
    const { sign } = require('node:crypto') as typeof import('node:crypto');
    const input = [h, c].map(v => Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
    return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
  }
  it.each([
    ['algorithm', { ...header, alg: 'HS256' }, claims],
    ['issuer', header, { ...claims, iss: 'wrong' }],
    ['audience', header, { ...claims, aud: 'wrong' }],
    ['subject', header, { ...claims, sub: 'wrong' }],
    ['scope', header, { ...claims, scope: 'other' }],
    ['lifetime', header, { ...claims, exp: now + 61 }],
    ['future issue time', header, { ...claims, iat: now + 11, exp: now + 60 }],
    ['missing jti', header, { ...claims, jti: undefined }],
  ])('rejects invalid %s', (_name, h, c) => expect(verifyServiceToken(token(h, c), { active: publicKey }, now)).toBe(false));
});
