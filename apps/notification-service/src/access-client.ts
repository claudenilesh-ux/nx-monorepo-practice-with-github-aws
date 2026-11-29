import { KeyObject } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signServiceToken } from '../../../libs/notification-events/src/service-token';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { validateProjectAccessGranted } from '../../../libs/notification-events/src';

type Identity = { eventId: string; projectId: string; grantId: string; recipientUserId: string };
type Options = { url: string; key: string | Buffer | KeyObject; keyId: string };
type Outcome = { status: 'TEMPORARY_FAILURE' | 'AUTH_OR_CONFIG_FAILURE' } | ({ status: 'INVALID'; reason: string } & Identity) | ({ status: 'VALID'; role: 'EDITOR' | 'VIEWER'; projectName: string; email: string } & Identity);

export async function resolveNotificationAccess(identity: Identity, options: Options): Promise<Outcome> {
  const started = Date.now();
  let url: URL, token: string;
  try {
    url = new URL(options.url);
    if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error('Invalid endpoint');
    validateProjectAccessGranted({ ...identity, eventType: 'PROJECT_ACCESS_GRANTED', schemaVersion: 1, role: 'VIEWER', occurredAt: new Date().toISOString() }, identity.projectId);
    token = signServiceToken(options.key, options.keyId);
  } catch { return { status: 'AUTH_OR_CONFIG_FAILURE' }; }
  const remaining = 5000 - (Date.now() - started);
  if (remaining <= 0) return { status: 'TEMPORARY_FAILURE' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), remaining);
  try {
    const response = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(identity), redirect: 'error', signal: controller.signal });
    if ([400, 401, 403].includes(response.status)) return { status: 'AUTH_OR_CONFIG_FAILURE' };
    if (response.status !== 200 || !response.body) return { status: 'TEMPORARY_FAILURE' };
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let length = 0;
    while (true) {
      const part = await reader.read(); if (part.done) break;
      length += part.value.length; if (length > 8192) { await reader.cancel(); return { status: 'TEMPORARY_FAILURE' }; }
      chunks.push(part.value);
    }
    const result: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Invalid response');
    const data = result as Record<string, unknown>;
    if (!Object.entries(identity).every(([key, value]) => data[key] === value)) throw new Error('Identity mismatch');
    if (data.status === 'INVALID' && Object.keys(data).length === 6 && ['PROJECT_DELETED', 'GRANT_REVOKED', 'GRANT_REPLACED', 'RECIPIENT_INELIGIBLE'].includes(data.reason as string)) return data as Outcome;
    if (data.status === 'VALID' && Object.keys(data).length === 8 && (data.role === 'EDITOR' || data.role === 'VIEWER') && typeof data.projectName === 'string' && data.projectName.length > 0 && data.projectName.length <= 100 && typeof data.email === 'string' && data.email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(data.email)) return data as Outcome;
    throw new Error('Invalid response');
  } catch { return { status: 'TEMPORARY_FAILURE' }; }
  finally { clearTimeout(timeout); }
}
