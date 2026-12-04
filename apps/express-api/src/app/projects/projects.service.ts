import { validateProjectName } from "@nx-learning/project-data";
import { getPrisma } from "../database/prisma";
import type { Prisma } from "../../generated/prisma/client";
import { randomUUID } from "node:crypto";
import { validateProjectAccessGranted } from "@nx-learning/notification-events";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { LIFECYCLE_SCHEMA_VERSION, PROJECT_DELETED, validateProjectDeleted } from "../../../../../libs/diagram-access/src";
import { validateProjectDevelopmentTarget } from "../config/load-local";
import { assertLifecycleIdentity, lifecycleBinding, localCaptureInstalled } from "../config/lifecycle-profile";
import { getRedis } from "../redis/redis-runtime";
import { createSlidingWindowLimiter } from "../redis/sliding-window-limiter";

export class ProjectError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

// Shared recipient-lookup quota: 10 per owner per rolling 60 s across projects and Express instances (Redis).
// Fails closed: Redis disabled, down, timed out or malformed all become 503. Never retried, never counted locally.
async function reserveLookup(ownerId: string) {
  const redis = getRedis();
  const unavailable = () => new ProjectError(503, 'RATE_LIMIT_UNAVAILABLE', 'Rate limiting unavailable');
  if (!redis) throw unavailable();
  let decision;
  try { decision = await createSlidingWindowLimiter(redis, { scope: 'recipient-lookup-v1', limit: 10, windowMs: 60_000 }).check(ownerId); }
  catch { throw unavailable(); }
  // Quarantine after a Redis restart: quota history may be lost, so no fresh admission. Same 503 code, plus the time left.
  if (decision.quarantined) throw new ProjectError(503, 'RATE_LIMIT_UNAVAILABLE', 'Rate limiting unavailable', decision.retryAfterSeconds);
  if (!decision.allowed) throw new ProjectError(429, 'LOOKUP_RATE_LIMITED', 'Too many lookup attempts. Try again later.', decision.retryAfterSeconds);
}

export function projectName(body: unknown): { name: string; slug: string } {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !("name" in body) ||
    typeof body.name !== "string"
  ) {
    throw new ProjectError(400, "VALIDATION_ERROR", "Invalid project name");
  }
  const result = validateProjectName(body.name, []);
  if (result.error || result.name === undefined || result.slug === undefined)
    throw new ProjectError(400, "VALIDATION_ERROR", "Invalid project name");
  return { name: result.name, slug: result.slug };
}

export function collaboratorInput(body: unknown): { email: string; role: 'EDITOR' | 'VIEWER' } {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 2 || !('email' in body) || !('role' in body) ||
      typeof body.email !== 'string' || !body.email.trim() || body.email.trim().length > 254 ||
      (body.role !== 'EDITOR' && body.role !== 'VIEWER')) {
    throw new ProjectError(400, 'VALIDATION_ERROR', 'Invalid collaborator');
  }
  return { email: body.email.trim(), role: body.role };
}

type Recipient = {
  id: string; banned: boolean; locked: boolean; primaryEmailAddressId: string | null;
  emailAddresses: { id: string; emailAddress: string; verification: { status: string } | null }[];
};
export function eligibleRecipient(email: string, users: Recipient[], totalCount: number): string | null {
  if (totalCount !== 1 || users.length !== 1) return null;
  const user = users[0];
  const primary = user.emailAddresses.find(address => address.id === user.primaryEmailAddressId);
  return !user.banned && !user.locked && primary?.verification?.status === 'verified' &&
    primary.emailAddress.toLowerCase() === email.toLowerCase() ? user.id : null;
}

const select = {
  id: true,
  name: true,
  slug: true,
  createdAt: true,
  updatedAt: true,
} as const;
const notFound = () =>
  new ProjectError(404, "PROJECT_NOT_FOUND", "Project not found");

export async function listProjects(ownerId: string) {
  return getPrisma().project.findMany({
    where: { ownerId },
    select,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}
export async function listSharedProjects(userId: string) {
  const memberships = await getPrisma().projectCollaborator.findMany({
    where: { userId, project: { ownerId: { not: userId } } },
    select: { role: true, project: { select } },
    orderBy: [{ project: { createdAt: 'desc' } }, { project: { id: 'desc' } }],
  });
  return memberships.map(({ project, role }) => ({ ...project, accessRole: role }));
}
export async function getAccessibleProject(userId: string, id: string, db: Pick<Prisma.TransactionClient, 'project'> = getPrisma()) {
  const found = await db.project.findFirst({
    where: { id, OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] },
    select: { ...select, ownerId: true, collaborators: { where: { userId }, select: { role: true } } },
  });
  if (!found) throw notFound();
  const { ownerId, collaborators, ...project } = found;
  const role = ownerId === userId ? 'OWNER' : collaborators[0]?.role;
  if (role !== 'OWNER' && role !== 'EDITOR' && role !== 'VIEWER') throw notFound();
  return { ...project, accessRole: role };
}
async function requireProjectOwner(userId: string, id: string) {
  const project = await getAccessibleProject(userId, id);
  if (project.accessRole !== 'OWNER') throw new ProjectError(403, 'FORBIDDEN', 'Owner access required');
}
export async function listProjectCollaborators(userId: string, id: string, lookup: (ids: string[]) => Promise<Map<string, string>>) {
  await requireProjectOwner(userId, id);
  const memberships = await getPrisma().projectCollaborator.findMany({
    where: { projectId: id, project: { ownerId: userId } },
    select: { id: true, userId: true, role: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  let identities = new Map<string, string>();
  try { if (memberships.length) identities = await lookup(memberships.map(member => member.userId)); }
  catch { /* Membership remains manageable if identity lookup fails. */ }
  return memberships.map(member => ({ ...member, email: identities.get(member.userId) ?? null }));
}
export async function grantProjectAccess(userId: string, id: string, body: unknown, lookup: (email: string) => Promise<string | null>) {
  const { email, role } = collaboratorInput(body);
  await requireProjectOwner(userId, id);
  await reserveLookup(userId);
  let recipient: string | null;
  try { recipient = await lookup(email); }
  catch { throw new ProjectError(503, 'IDENTITY_UNAVAILABLE', 'Identity provider unavailable'); }
  if (!recipient) throw new ProjectError(422, 'RECIPIENT_UNAVAILABLE', 'Eligible account not found');
  if (recipient === userId) throw new ProjectError(409, 'MEMBERSHIP_CONFLICT', 'Access already exists');
  try {
    const prisma = getPrisma();
    const enabled = process.env.PROJECT_OUTBOX_ENABLED === 'true';
    const localNotifications = process.env.ARCHLOOM_NOTIFICATION_MODE === 'local-development';
    const deliveryMode = localNotifications && process.env.ARCHLOOM_LOCAL_DELIVERY_BINDING === '1' ? (process.env.NOTIFICATION_DELIVERY_MODE || 'mock') : undefined;
    if (deliveryMode !== undefined && deliveryMode !== 'mock' && deliveryMode !== 'smtp') throw new Error('Invalid local delivery mode');
    if (enabled && localNotifications) validateProjectDevelopmentTarget(process.env);
    else if (enabled && (process.env.ARCHLOOM_DATABASE_PROFILE !== 'test' || process.env.RUN_DATABASE_TESTS !== '1'))
      throw new Error('Project outbox capture requires the isolated test profile');
    const grant = (project: typeof prisma.project) => project.update({
      where: { id, ownerId: userId },
      data: { collaborators: { create: { userId: recipient, role } } },
      select: { collaborators: { where: { userId: recipient }, select: { id: true, userId: true, role: true } } },
    });
    const result = enabled ? await prisma.$transaction(async tx => {
      if (localNotifications) {
        const identity = await tx.$queryRaw<Array<{current_database:string;current_user:string}>>`SELECT current_database(), current_user`;
        if (identity.length !== 1 || identity[0].current_database !== 'archloom' || identity[0].current_user !== 'archloom_project_dev') throw new Error('Invalid project database identity');
      }
      const created = await grant(tx.project as typeof prisma.project);
      const member = created.collaborators[0];
      const occurredAt = new Date();
      const event = validateProjectAccessGranted({
        eventId: randomUUID(), eventType: 'PROJECT_ACCESS_GRANTED', ...(deliveryMode ? {schemaVersion: 2, deliveryMode} : {schemaVersion: 1}),
        projectId: id, grantId: member.id, recipientUserId: member.userId, role: member.role,
        occurredAt: occurredAt.toISOString(),
      }, id);
      try {
        await tx.projectOutbox.create({ data: { eventId: event.eventId, grantId: event.grantId, payload: event, occurredAt, environment: localNotifications ? 'local-development' : 'isolated-test', deliveryMode }, select: { eventId:true } });
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') throw new Error('OUTBOX_INSERT_FAILED');
        throw error;
      }
      return created;
    }) : await grant(prisma.project);
    return { ...result.collaborators[0], email };
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002')
      throw new ProjectError(409, 'MEMBERSHIP_CONFLICT', 'Access already exists');
    throw error;
  }
}
export async function changeProjectAccess(userId: string, id: string, collaboratorId: string, body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || !('role' in body) || (body.role !== 'EDITOR' && body.role !== 'VIEWER'))
    throw new ProjectError(400, 'VALIDATION_ERROR', 'Invalid collaborator role');
  await requireProjectOwner(userId, id);
  try {
    return await getPrisma().projectCollaborator.update({
      where: { id: collaboratorId, projectId: id, project: { ownerId: userId } }, data: { role: body.role },
      select: { id: true, userId: true, role: true },
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025')
      throw new ProjectError(404, 'COLLABORATOR_NOT_FOUND', 'Collaborator not found');
    throw error;
  }
}
export async function revokeProjectAccess(userId: string, id: string, collaboratorId: string) {
  await requireProjectOwner(userId, id);
  const result = await getPrisma().projectCollaborator.deleteMany({
    where: { id: collaboratorId, projectId: id, project: { ownerId: userId } },
  });
  if (!result.count) throw new ProjectError(404, 'COLLABORATOR_NOT_FOUND', 'Collaborator not found');
}
export async function createProject(ownerId: string, body: unknown) {
  // Reject malformed or forged input before initializing the database client.
  const value = projectName(body);
  return getPrisma().project.create({
    data: { ownerId, ...value },
    select,
  });
}
export async function renameProject(
  ownerId: string,
  id: string,
  body: unknown,
) {
  const value = projectName(body);
  const current = await getPrisma().project.findFirst({
    where: { id, ownerId },
    select,
  });
  if (!current) throw notFound();
  if (current.name === value.name) return current;
  return getPrisma().project.update({
    where: { id, ownerId },
    data: value,
    select,
  });
}
/**
 * Feature 13.06 R8 / 13.07 R9. With PROJECT_LIFECYCLE_OUTBOX_ENABLED=true (isolated test profile, or the local development
 * profile with ARCHLOOM_LIFECYCLE_MODE=local-development) the owner-scoped deletion and its PROJECT_DELETED event commit
 * in one transaction on the proven live identity, or neither does: success means deleted and durably recorded, not
 * cleaned up. Kafka is never called here. Without capture, a local database whose lifecycle migration is installed
 * refuses deletion (503) instead of orphaning stored diagrams; otherwise the existing behaviour is unchanged.
 */
export async function deleteProject(ownerId: string, id: string) {
  if (process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED !== 'true') {
    if ((process.env.ARCHLOOM_DATABASE_PROFILE || 'local') !== 'local') {
      await getPrisma().project.delete({ where: { id, ownerId } });
      return;
    }
    await getPrisma().$transaction(async tx => {
      if (await localCaptureInstalled(tx)) throw new ProjectError(503, 'LIFECYCLE_CAPTURE_REQUIRED', 'Project deletion is temporarily unavailable');
      await tx.project.delete({ where: { id, ownerId } });
    });
    return;
  }
  const binding = lifecycleBinding(process.env);
  await getPrisma().$transaction(async tx => {
    await assertLifecycleIdentity(tx, binding);
    // Collaborators cascade as before; P2025 (not found or not the owner) rolls back and stays a 404.
    await tx.project.delete({ where: { id, ownerId } });
    const occurredAt = new Date();
    const event = validateProjectDeleted({ eventId: randomUUID(), eventType: PROJECT_DELETED, schemaVersion: LIFECYCLE_SCHEMA_VERSION, projectId: id.toLowerCase(), occurredAt: occurredAt.toISOString() }, id.toLowerCase());
    try {
      await tx.projectLifecycleOutbox.create({ data: { eventId: event.eventId, projectId: event.projectId, eventType: event.eventType, environment: binding.environment, payload: { ...event }, occurredAt }, select: { eventId: true } });
    } catch {
      // Never reported as a slug conflict or success: the deletion is rolled back with it.
      throw new Error('LIFECYCLE_OUTBOX_INSERT_FAILED');
    }
  });
}
