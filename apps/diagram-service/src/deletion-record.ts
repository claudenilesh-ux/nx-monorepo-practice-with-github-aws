import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { MAX_LIFECYCLE_EVENT_BYTES, ProjectDeleted, lifecycleFingerprint, validateProjectDeleted } from '../../../libs/diagram-access/src';

export type SourceRecord = { topic: string; partition: number; offset: string; key: Buffer | null; value: Buffer | null };
export type ClassifiedDeletion =
  | { kind: 'invalid'; reason: 'INVALID_EVENT'; payloadHash: string }
  | { kind: 'valid'; event: ProjectDeleted; fingerprint: string; payloadHash: string };

export const payloadHash = (value: Buffer | null) => createHash('sha256').update(value ?? Buffer.alloc(0)).digest('hex');

/** Bytes, key and contract are checked before anything can mutate. The raw payload never leaves this function. */
export function classifyDeletion(value: Buffer | null, key: Buffer | null): ClassifiedDeletion {
  const hash = payloadHash(value);
  try {
    if (!value || !key || value.length > MAX_LIFECYCLE_EVENT_BYTES || key.length > 64) throw new Error('invalid');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const event = validateProjectDeleted(JSON.parse(decoder.decode(value)), decoder.decode(key));
    return { kind: 'valid', event, fingerprint: lifecycleFingerprint(event), payloadHash: hash };
  } catch {
    return { kind: 'invalid', reason: 'INVALID_EVENT', payloadHash: hash };
  }
}

/** A deterministic UUID for one source coordinate, so a replayed record finds its own earlier quarantine. */
export function coordinateId(source: Pick<SourceRecord, 'topic' | 'partition' | 'offset'>): string {
  const hex = createHash('sha256').update(JSON.stringify(['deletion-quarantine', source.topic, source.partition, source.offset])).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function nextOffset(offset: string): string {
  if (!/^\d{1,20}$/.test(offset)) throw new Error('INVALID_OFFSET');
  return (BigInt(offset) + BigInt(1)).toString();
}
