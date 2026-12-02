import { AccessIdentity } from './notification-access';

type Dependencies = {
  project: (id: string) => Promise<{ name: string } | null>;
  member: (projectId: string, userId: string) => Promise<{ id: string; role: 'EDITOR' | 'VIEWER' } | null>;
  lookup: (userId: string) => Promise<string | null>;
};
export async function resolveAccess(identity: AccessIdentity, dependencies: Dependencies) {
  const invalid = (reason: string) => ({ status: 'INVALID', ...identity, reason });
  const project = await dependencies.project(identity.projectId);
  if (!project) return invalid('PROJECT_DELETED');
  const member = await dependencies.member(identity.projectId, identity.recipientUserId);
  if (!member) return invalid('GRANT_REVOKED');
  if (member.id !== identity.grantId) return invalid('GRANT_REPLACED');
  const email = await dependencies.lookup(identity.recipientUserId);
  if (!email) return invalid('RECIPIENT_INELIGIBLE');
  return { status: 'VALID', ...identity, role: member.role, projectName: project.name, email };
}
