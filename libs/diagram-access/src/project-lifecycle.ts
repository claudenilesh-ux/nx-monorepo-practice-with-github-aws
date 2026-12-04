/**
 * Feature 13.06 R7: PROJECT_DELETED lifecycle event, produced by the Project Service outbox and consumed by the Diagram
 * Service. Server-only. Carries no graph, user identity, name, email, token or credential.
 */
import { createHash } from 'node:crypto';

export const PROJECT_DELETED = 'PROJECT_DELETED';
export const LIFECYCLE_SCHEMA_VERSION = 1;
export const MAX_LIFECYCLE_EVENT_BYTES = 16 * 1024;
/** Business topology (B5). Provisioned explicitly; isolated tests use disposable archloom-test-* topics instead. */
export const PROJECT_DELETED_TOPIC = 'archloom.project-deleted.v1';
export const DELETION_CONSUMER_GROUP = 'archloom-diagram-deletion-v1';

export interface ProjectDeleted {
  eventId: string;
  eventType: typeof PROJECT_DELETED;
  schemaVersion: typeof LIFECYCLE_SCHEMA_VERSION;
  projectId: string;
  occurredAt: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEYS = ['eventId', 'eventType', 'schemaVersion', 'projectId', 'occurredAt'];

/** UTC RFC 3339 with milliseconds, exactly as Date#toISOString writes it, so one instant has one spelling. */
const isUtcTimestamp = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

/** Exact fields, types and version; canonical lowercase UUIDs. `key` must equal projectId. Throws on anything else. */
export function validateProjectDeleted(value: unknown, key: string): ProjectDeleted {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid lifecycle event');
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== KEYS.length || !KEYS.every((k) => Object.prototype.hasOwnProperty.call(v, k)) ||
      typeof v.eventId !== 'string' || !UUID.test(v.eventId) || v.eventType !== PROJECT_DELETED || v.schemaVersion !== LIFECYCLE_SCHEMA_VERSION ||
      typeof v.projectId !== 'string' || !UUID.test(v.projectId) || key !== v.projectId || !isUtcTimestamp(v.occurredAt)) throw new Error('Invalid lifecycle event');
  return { eventId: v.eventId, eventType: PROJECT_DELETED, schemaVersion: LIFECYCLE_SCHEMA_VERSION, projectId: v.projectId, occurredAt: v.occurredAt };
}

/** Canonical serialization: fixed key order. The producer publishes exactly this; the fingerprint is its SHA-256. */
export const serializeProjectDeleted = (event: ProjectDeleted): string =>
  JSON.stringify({ eventId: event.eventId, eventType: event.eventType, schemaVersion: event.schemaVersion, projectId: event.projectId, occurredAt: event.occurredAt });

export const lifecycleFingerprint = (event: ProjectDeleted): string => createHash('sha256').update(serializeProjectDeleted(event)).digest('hex');
