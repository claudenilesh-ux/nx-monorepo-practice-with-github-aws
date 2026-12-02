import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';
// Compiled CommonJS uses the shared library's emitted relative path.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { ProjectAccessGranted, validateProjectAccessGranted } from '../../../libs/notification-events/src/index';

export type ClassifiedRecord =
  | { kind: 'invalid'; reason: string; payloadHash: string }
  | { kind: 'valid'; event: ProjectAccessGranted; fingerprint: string; expiresAt: Date; status: 'PENDING' | 'CANCELLED'; reason: 'EXPIRED' | null };

export function nextOffset(offset: string): string {
  if (!/^\d+$/.test(offset)) throw new Error('INVALID_OFFSET');
  return (BigInt(offset) + BigInt(1)).toString();
}

export function classifyRecord(value: Buffer | null, key: Buffer | null, now = Date.now()): ClassifiedRecord {
  const payloadHash = createHash('sha256').update(value ?? Buffer.alloc(0)).digest('hex');
  try {
    if (!value || !key || value.length > 16384 || key.length > 256) throw new Error('invalid');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const event = validateProjectAccessGranted(JSON.parse(decoder.decode(value)), decoder.decode(key), now);
    const canonical = JSON.stringify([event.eventId, event.eventType, event.schemaVersion, event.projectId, event.grantId, event.recipientUserId, event.role, event.occurredAt, ...(event.schemaVersion === 2 ? [event.deliveryMode] : [])]);
    const fingerprint = createHash('sha256').update(canonical).digest('hex');
    const expiresAt = new Date(Date.parse(event.occurredAt) + 3600000);
    const expired = expiresAt.getTime() <= now;
    return { kind: 'valid', event, fingerprint, expiresAt, status: expired ? 'CANCELLED' : 'PENDING', reason: expired ? 'EXPIRED' : null };
  } catch {
    return { kind: 'invalid', reason: 'INVALID_EVENT', payloadHash };
  }
}
