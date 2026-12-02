import { generateKeyPairSync, createHmac, sign } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signDiagramToken, validateAccessRequest, verifyDiagramToken, permits } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken, verifyServiceToken } from '../../../libs/notification-events/src/service-token';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const own = pair();
const other = pair();
const keys = { active: own.publicKey };
const now = 1_700_000_000;
const request = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'READ' as const };
const header = { alg: 'RS256', typ: 'JWT', kid: 'active' };
const claims = { iss: 'archloom-diagram-service', aud: 'archloom-project-service', sub: 'diagram-service', scope: 'diagram:resolve', jti: '345f7565-345f-41aa-8d02-452243fd1c00', iat: now, exp: now + 60, ...request };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function forge(h: object, c: object, key = own.privateKey) {
  const input = `${encode(h)}.${encode(c)}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), key).toString('base64url')}`;
}

describe('diagram service tokens', () => {
  it('signs a request-bound token with a 60 second lifetime and unique id', () => {
    const token = signDiagramToken(request, own.privateKey, 'active', now);
    expect(verifyDiagramToken(token, keys, now)).toEqual(request);
    const body = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    expect(body).toMatchObject({ iss: 'archloom-diagram-service', sub: 'diagram-service', aud: 'archloom-project-service', scope: 'diagram:resolve', iat: now, exp: now + 60 });
    const again = JSON.parse(Buffer.from(signDiagramToken(request, own.privateKey, 'active', now).split('.')[1], 'base64url').toString());
    expect(again.jti).not.toBe(body.jti);
  });

  it('accepts the unaltered hand-built token, so each rejection below is caused by its one change', () => {
    expect(verifyDiagramToken(forge(header, claims), keys, now)).toEqual(request);
  });

  it.each([
    ['issuer', { iss: 'archloom-notification-service' }],
    ['audience', { aud: 'archloom-diagram-service' }],
    ['array audience', { aud: ['archloom-project-service'] }],
    ['subject', { sub: 'notification-service' }],
    ['scope', { scope: 'notification:resolve' }],
    ['missing jti', { jti: undefined }],
    ['lifetime over 60 s', { exp: now + 61 }],
    ['non-positive lifetime', { exp: now }],
    ['expired', { iat: now - 70, exp: now - 10 }],
    ['issued in the future', { iat: now + 11, exp: now + 60 }],
    ['non-integer time', { exp: String(now + 60) }],
    ['missing user binding', { userId: undefined }],
    ['unbounded user', { userId: `user_${'a'.repeat(65)}` }],
    ['bad project binding', { projectId: 'project' }],
    ['unknown action', { action: 'DELETE' }],
  ])('rejects wrong %s', (_name, change) => {
    expect(verifyDiagramToken(forge(header, { ...claims, ...change }), keys, now)).toBeNull();
  });

  it('rejects wrong key, unknown or inherited key id, other algorithms, type and tampering', () => {
    expect(verifyDiagramToken(forge(header, claims, other.privateKey), keys, now)).toBeNull();
    expect(verifyDiagramToken(forge({ ...header, kid: 'missing' }, claims), keys, now)).toBeNull();
    expect(verifyDiagramToken(forge({ ...header, kid: 'constructor' }, claims), keys, now)).toBeNull();
    expect(verifyDiagramToken(forge({ alg: 'RS256', typ: 'JWT' }, claims), keys, now)).toBeNull();
    expect(verifyDiagramToken(forge({ ...header, alg: 'RS512' }, claims), keys, now)).toBeNull();
    expect(verifyDiagramToken(forge({ ...header, typ: 'at+jwt' }, claims), keys, now)).toBeNull();
    expect(verifyDiagramToken(`${encode({ ...header, alg: 'none' })}.${encode(claims)}.AAAA`, keys, now)).toBeNull();
    const hs = `${encode({ ...header, alg: 'HS256' })}.${encode(claims)}`;
    const secret = own.publicKey.export({ type: 'spki', format: 'pem' });
    expect(verifyDiagramToken(`${hs}.${createHmac('sha256', secret).update(hs).digest('base64url')}`, keys, now)).toBeNull();
    const [h, , s] = forge(header, claims).split('.');
    expect(verifyDiagramToken(`${h}.${encode({ ...claims, action: 'WRITE' })}.${s}`, keys, now)).toBeNull();
    for (const junk of ['', 'a.b.c', 'x'.repeat(5000)]) expect(verifyDiagramToken(junk, keys, now)).toBeNull();
  });

  it('refuses keys under 2048 bits for signing and verification', () => {
    const weak = generateKeyPairSync('rsa', { modulusLength: 1024 });
    expect(() => signDiagramToken(request, weak.privateKey, 'active', now)).toThrow('Invalid service key');
    expect(verifyDiagramToken(forge(header, claims, weak.privateKey), { active: weak.publicKey }, now)).toBeNull();
  });

  it('cannot be substituted with Notification Service tokens in either direction, even under a shared key', () => {
    expect(verifyDiagramToken(signServiceToken(own.privateKey, 'active', now), keys, now)).toBeNull();
    expect(verifyServiceToken(signDiagramToken(request, own.privateKey, 'active', now), keys, now)).toBe(false);
  });

  it('validates exact request fields and applies the role policy', () => {
    expect(validateAccessRequest(request)).toEqual(request);
    for (const bad of [null, [], {}, { ...request, role: 'OWNER' }, { ...request, userId: 'owner' }, { ...request, action: 'read' }, { userId: request.userId, projectId: request.projectId }])
      expect(() => validateAccessRequest(bad)).toThrow();
    expect(['OWNER', 'EDITOR', 'VIEWER', 'ADMIN', undefined].map((role) => [permits(role, 'READ'), permits(role, 'WRITE')]))
      .toEqual([[true, true], [true, true], [true, false], [false, false], [false, false]]);
  });

  it.each([undefined, null, '', 'read', 'write', 'DELETE', 'ADMIN', ['READ'], {}])('permits no role the unsupported action %p', (action) => {
    for (const role of ['OWNER', 'EDITOR', 'VIEWER', 'ADMIN', undefined]) expect(permits(role, action)).toBe(false);
  });
});
