// V2.03 unit 03: the tutor-service's token is a separate identity from the Diagram Service's, and WRITE only.
import { generateKeyPairSync, sign } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signDiagramToken, signTutorToken, verifyDiagramToken, verifyTutorToken } from '../../../libs/diagram-access/src';

const own = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys = { active: own.publicKey };
const now = 1_700_000_000;
const write = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' as const };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const body = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

describe('tutor service tokens', () => {
  it('signs a request-bound WRITE token under its own identity', () => {
    const token = signTutorToken(write, own.privateKey, 'active', now);
    expect(verifyTutorToken(token, keys, now)).toEqual(write);
    expect(body(token)).toMatchObject({ iss: 'archloom-tutor-service', sub: 'tutor-service', aud: 'archloom-project-service', scope: 'tutor:resolve', iat: now, exp: now + 60 });
  });

  it('never signs or accepts READ', () => {
    expect(() => signTutorToken({ ...write, action: 'READ' }, own.privateKey, 'active', now)).toThrow('Invalid access request');
    const claims = { iss: 'archloom-tutor-service', aud: 'archloom-project-service', sub: 'tutor-service', scope: 'tutor:resolve', jti: '345f7565-345f-41aa-8d02-452243fd1c00', iat: now, exp: now + 60, ...write, action: 'READ' };
    const input = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'active' })}.${encode(claims)}`;
    expect(verifyTutorToken(`${input}.${sign('RSA-SHA256', Buffer.from(input), own.privateKey).toString('base64url')}`, keys, now)).toBeNull();
  });

  it('a diagram token is refused on the tutor path and a tutor token on the diagram path', () => {
    expect(verifyTutorToken(signDiagramToken(write, own.privateKey, 'active', now), keys, now)).toBeNull();
    expect(verifyDiagramToken(signTutorToken(write, own.privateKey, 'active', now), keys, now)).toBeNull();
  });

  it('keeps the shared rules: expiry, unknown key, wrong key', () => {
    const token = signTutorToken(write, own.privateKey, 'active', now);
    expect(verifyTutorToken(token, keys, now + 71)).toBeNull();
    expect(verifyTutorToken(token, { other: own.publicKey }, now)).toBeNull();
    expect(verifyTutorToken(token, { active: generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey }, now)).toBeNull();
  });
});
