export const PROJECT_ACCESS_GRANTED_TOPIC = 'archloom.project-access-granted.v1';

type ProjectAccessGrantedBase = {
  eventId: string;
  eventType: 'PROJECT_ACCESS_GRANTED';
  projectId: string;
  grantId: string;
  recipientUserId: string;
  role: 'EDITOR' | 'VIEWER';
  occurredAt: string;
};
export type ProjectAccessGranted = ProjectAccessGrantedBase & ({schemaVersion: 1} | {schemaVersion: 2; deliveryMode: 'mock' | 'smtp'});

export function validateProjectAccessGranted(value: unknown, key: string, now = Date.now()): ProjectAccessGranted {
  const fail = (): never => { throw new Error('INVALID_PROJECT_ACCESS_EVENT'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  const event = value as Record<string, unknown>;
  const fields = ['eventId', 'eventType', 'schemaVersion', 'projectId', 'grantId', 'recipientUserId', 'role', 'occurredAt'];
  if (event.schemaVersion === 2) fields.push('deliveryMode');
  if (Object.keys(event).length !== fields.length || !fields.every(field => Object.prototype.hasOwnProperty.call(event, field))) return fail();
  const uuid = (item: unknown) => typeof item === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item);
  if (!uuid(event.eventId) || !uuid(event.projectId) || !uuid(event.grantId) || key !== event.projectId ||
      event.eventType !== 'PROJECT_ACCESS_GRANTED' || (event.schemaVersion !== 1 && event.schemaVersion !== 2) ||
      (event.schemaVersion === 2 && event.deliveryMode !== 'mock' && event.deliveryMode !== 'smtp') ||
      typeof event.recipientUserId !== 'string' || !event.recipientUserId.trim() || event.recipientUserId.length > 256 ||
      (event.role !== 'EDITOR' && event.role !== 'VIEWER') || typeof event.occurredAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(event.occurredAt)) return fail();
  const timestamp = Date.parse(event.occurredAt);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 19) !== event.occurredAt.slice(0, 19) || timestamp > now + 60_000 ||
      Buffer.byteLength(JSON.stringify(event), 'utf8') > 16 * 1024) return fail();
  return event as ProjectAccessGranted;
}
