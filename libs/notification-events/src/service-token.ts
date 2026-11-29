import { KeyObject, createPublicKey, randomUUID, sign, verify } from 'node:crypto';

const issuer = 'archloom-notification-service';
const audience = 'archloom-project-service';
const subject = 'notification-service';
const scope = 'notification:resolve';
type Key = string | Buffer | KeyObject;
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signServiceToken(key: Key, kid: string, now = Math.floor(Date.now() / 1000)): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(kid)) throw new Error('Invalid key ID');
  const publicKey = createPublicKey(key);
  if (publicKey.asymmetricKeyType !== 'rsa' || (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('Invalid signing key');
  const input = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode({ iss: issuer, aud: audience, sub: subject, scope, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), key).toString('base64url')}`;
}

export function verifyServiceToken(token: string, keys: Record<string, Key>, now = Math.floor(Date.now() / 1000)): boolean {
  try {
    if (token.length > 8192) return false;
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (!header || header.alg !== 'RS256' || header.typ !== 'JWT' || typeof header.kid !== 'string' || !Object.prototype.hasOwnProperty.call(keys, header.kid)) return false;
    const configured = keys[header.kid];
    const key = configured instanceof KeyObject && configured.type === 'public' ? configured : createPublicKey(configured);
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 || !verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))) return false;
    return claims && claims.iss === issuer && claims.aud === audience && claims.sub === subject && claims.scope === scope &&
      typeof claims.jti === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claims.jti) &&
      Number.isSafeInteger(claims.iat) && Number.isSafeInteger(claims.exp) && claims.exp > claims.iat && claims.exp - claims.iat <= 60 && claims.iat <= now + 10 && claims.exp > now - 10;
  } catch { return false; }
}
