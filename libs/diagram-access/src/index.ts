/**
 * Diagram Service <-> Project Service authorization contract (Feature 13.02). Server-only.
 * Separate identity from the Notification Service: own issuer, subject, scope and key pair.
 */
import { KeyObject, createPrivateKey, createPublicKey, randomUUID, sign, verify } from 'node:crypto';

export const RESOLVE_PATH = '/internal/v1/diagram-access/resolve';
/** 13.06 A5: authoritative existence of a project, independent of any user's permission. Own scope; a resolve token never opens it. */
export const EXISTS_PATH = '/internal/v1/diagram-access/exists';

export type DiagramAction = 'READ' | 'WRITE';
export type ProjectRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type AccessRequest = { userId: string; projectId: string; action: DiagramAction };
export type ExistenceRequest = { projectId: string };
type Key = string | Buffer | KeyObject;

const audience = 'archloom-project-service';
/** Who signs a token and what it may ask. Each calling service has its own identity and key pair. */
type Identity = { iss: string; sub: string; scope: string };
const diagram: Identity = { iss: 'archloom-diagram-service', sub: 'diagram-service', scope: 'diagram:resolve' };
const diagramExists: Identity = { ...diagram, scope: 'diagram:exists' };
/** V2.03 unit 03: the tutor-service asks one question only, whether a user may WRITE a project (G1). */
const tutor: Identity = { iss: 'archloom-tutor-service', sub: 'tutor-service', scope: 'tutor:resolve' };
export const TUTOR_RESOLVE_PATH = '/internal/v1/tutor-access/resolve';
/** V3.05 stage 2: counts a person's AI characters for the month. The same token; asked only after that user's WRITE check. */
export const TUTOR_CHARACTER_PATH = '/internal/v1/tutor-access/character';

export const isProjectId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const isUserId = (value: unknown): value is string => typeof value === 'string' && /^user_[A-Za-z0-9]{1,64}$/.test(value);
export const isKeyId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

/** Reserved for isolated tests: the Diagram Service needs such a key for isolated persistence, and the Project Service accepts one only in its isolated test profile. */
export const isIsolatedKeyId = (value: string): boolean => value.startsWith('isolated-test-');
/** 13.07: reserved for the ordinary local-development profile; never valid in the isolated test profile or on a cloud target. */
export const isLocalDevelopmentKeyId = (value: string): boolean => value.startsWith('local-development-');

export function validateAccessRequest(value: unknown): AccessRequest {
  const v = value as AccessRequest;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3 ||
      !isUserId(v.userId) || !isProjectId(v.projectId) || (v.action !== 'READ' && v.action !== 'WRITE')) throw new Error('Invalid access request');
  return { userId: v.userId, projectId: v.projectId, action: v.action };
}

export function validateExistenceRequest(value: unknown): ExistenceRequest {
  const v = value as ExistenceRequest;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1 || !isProjectId(v.projectId)) throw new Error('Invalid existence request');
  return { projectId: v.projectId };
}

/** OWNER and EDITOR read and write, VIEWER reads; any other role or action is denied, whatever the types claim. */
export function permits(role: unknown, action: unknown): role is ProjectRole {
  if (role === 'OWNER' || role === 'EDITOR') return action === 'READ' || action === 'WRITE';
  return role === 'VIEWER' && action === 'READ';
}

function strongRsa(key: KeyObject): KeyObject {
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('Invalid service key');
  return key;
}
export const signingKey = (key: Key) => strongRsa(key instanceof KeyObject ? key : createPrivateKey(key));
export const verificationKey = (key: Key) => strongRsa(key instanceof KeyObject && key.type === 'public' ? key : createPublicKey(key));

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A 60 second RS256 token bound to exactly one user, project and action. */
export function signDiagramToken(request: AccessRequest, key: Key, kid: string, now = Math.floor(Date.now() / 1000)): string {
  return signClaims(diagram, validateAccessRequest(request), key, kid, now);
}
/** The same 60 second token, bound to one project's existence question only. */
export function signExistenceToken(request: ExistenceRequest, key: Key, kid: string, now = Math.floor(Date.now() / 1000)): string {
  return signClaims(diagramExists, validateExistenceRequest(request), key, kid, now);
}
/** The tutor-service's token: the same 60 second RS256 rules, its own identity, and only ever the WRITE action. */
export function signTutorToken(request: AccessRequest, key: Key, kid: string, now = Math.floor(Date.now() / 1000)): string {
  return signClaims(tutor, writeOnly(validateAccessRequest(request)), key, kid, now);
}
const writeOnly = (request: AccessRequest): AccessRequest => { if (request.action !== 'WRITE') throw new Error('Invalid access request'); return request; };
function signClaims(id: Identity, bound: object, key: Key, kid: string, now: number): string {
  if (!isKeyId(kid)) throw new Error('Invalid key ID');
  const claims = { iss: id.iss, aud: audience, sub: id.sub, scope: id.scope, jti: randomUUID(), iat: now, exp: now + 60, ...bound };
  const input = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode(claims)}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), signingKey(key)).toString('base64url')}`;
}

/** Returns the request the token is bound to, or null. Ten seconds of clock tolerance, as for notification tokens. */
export function verifyDiagramToken(token: string, keys: Record<string, Key>, now = Math.floor(Date.now() / 1000)): AccessRequest | null {
  const c = verifyClaims(token, keys, diagram, now);
  try { return c && validateAccessRequest({ userId: c.userId, projectId: c.projectId, action: c.action }); } catch { return null; }
}
export function verifyTutorToken(token: string, keys: Record<string, Key>, now = Math.floor(Date.now() / 1000)): AccessRequest | null {
  const c = verifyClaims(token, keys, tutor, now);
  try { return c && writeOnly(validateAccessRequest({ userId: c.userId, projectId: c.projectId, action: c.action })); } catch { return null; }
}
export function verifyExistenceToken(token: string, keys: Record<string, Key>, now = Math.floor(Date.now() / 1000)): ExistenceRequest | null {
  const c = verifyClaims(token, keys, diagramExists, now);
  try { return c && validateExistenceRequest({ projectId: c.projectId }); } catch { return null; }
}
function verifyClaims(token: string, keys: Record<string, Key>, id: Identity, now: number): Record<string, unknown> | null {
  try {
    if (token.length > 4096) return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    if (!header || header.alg !== 'RS256' || header.typ !== 'JWT' || !isKeyId(header.kid) || !Object.prototype.hasOwnProperty.call(keys, header.kid)) return null;
    if (!verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), verificationKey(keys[header.kid]), Buffer.from(parts[2], 'base64url'))) return null;
    const c = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (!c || c.iss !== id.iss || c.aud !== audience || c.sub !== id.sub || c.scope !== id.scope ||
        typeof c.jti !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(c.jti) ||
        !Number.isSafeInteger(c.iat) || !Number.isSafeInteger(c.exp) || c.exp <= c.iat || c.exp - c.iat > 60 || c.iat > now + 10 || c.exp <= now - 10) return null;
    return c;
  } catch { return null; }
}
export * from './project-lifecycle';
