import { getAccessibleProject, listSharedProjects, collaboratorInput, eligibleRecipient, grantProjectAccess, changeProjectAccess, revokeProjectAccess, listProjectCollaborators } from './projects.service';

import { getRedis } from '../redis/redis-runtime';
import { RedisCommandError } from '../redis/redis-client';

const findFirst = jest.fn();
const findMany = jest.fn();
const update = jest.fn();
const updateMember = jest.fn();
const deleteMany = jest.fn();
jest.mock('../database/prisma', () => ({
  getPrisma: () => ({ project: { findFirst, update }, projectCollaborator: { findMany, update: updateMember, deleteMany } }),
}));

jest.mock('../redis/redis-runtime', () => ({ getRedis: jest.fn() }));
beforeEach(() => { jest.resetAllMocks(); (getRedis as jest.Mock).mockReturnValue({ eval: async () => [1, 9, 0] }); });

it('rejects invalid grant input before identity lookup', async () => {
  const lookup = jest.fn();
  await expect(grantProjectAccess('owner', 'project', { email: '', role: 'VIEWER' }, lookup)).rejects.toMatchObject({ status: 400 });
  expect(findFirst).not.toHaveBeenCalled();
  expect(lookup).not.toHaveBeenCalled();
});

const evalFn = jest.fn();
const getRedisMock = getRedis as jest.Mock;
const body = { email: 'test@example.com', role: 'VIEWER' };

describe('shared Redis lookup limiter', () => {
  beforeEach(() => { getRedisMock.mockReturnValue({ eval: evalFn }); evalFn.mockResolvedValue([1, 9, 0]); });

  it('reserves one owner-scoped slot (no project ID) after authorization and before the identity lookup', async () => {
    findFirst.mockResolvedValue({ ownerId: 'owner_1', collaborators: [] });
    const order: string[] = [];
    evalFn.mockImplementation(async () => { order.push('redis'); return [1, 9, 0]; });
    const lookup = jest.fn(async () => { order.push('lookup'); return null; });
    await expect(grantProjectAccess('owner_1', 'project-a', body, lookup)).rejects.toMatchObject({ status: 422 });
    await expect(grantProjectAccess('owner_1', 'project-b', body, lookup)).rejects.toMatchObject({ status: 422 });
    expect(order).toEqual(['redis', 'lookup', 'redis', 'lookup']);
    expect(evalFn.mock.calls.map(call => call[1])).toEqual(Array(2).fill(['archloom:ratelimit:recipient-lookup-v1:owner_1', 'archloom:ratelimit-gate:recipient-lookup-v1']));
    expect(evalFn.mock.calls[0][2].slice(0, 2)).toEqual(['10', '60000']);
  });

  it('returns 429 with Retry-After and skips the identity lookup and PostgreSQL write when rejected', async () => {
    findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
    evalFn.mockResolvedValue([0, 0, 12500]);
    const lookup = jest.fn();
    await expect(grantProjectAccess('owner', 'project', body, lookup)).rejects.toMatchObject({ status: 429, code: 'LOOKUP_RATE_LIMITED', retryAfter: 13 });
    expect(lookup).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('answers a post-restart quarantine with 503 RATE_LIMIT_UNAVAILABLE plus the remaining seconds, no lookup or write', async () => {
    findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
    evalFn.mockResolvedValue([2, 0, 41200]);
    const lookup = jest.fn();
    await expect(grantProjectAccess('owner', 'project', body, lookup)).rejects.toMatchObject({ status: 503, code: 'RATE_LIMIT_UNAVAILABLE', retryAfter: 42 });
    expect(lookup).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(evalFn).toHaveBeenCalledTimes(1);
  });

  it('does not touch Redis for validation or authorization failures', async () => {
    findFirst.mockResolvedValue(null);
    await expect(grantProjectAccess('owner', 'project', { email: '', role: 'VIEWER' }, jest.fn())).rejects.toMatchObject({ status: 400 });
    await expect(grantProjectAccess('stranger', 'project', body, jest.fn())).rejects.toMatchObject({ status: 404 });
    expect(evalFn).not.toHaveBeenCalled();
  });

  it.each([
    ['unavailable', () => evalFn.mockRejectedValue(new RedisCommandError('unavailable'))],
    ['timeout', () => evalFn.mockRejectedValue(new RedisCommandError('timeout'))],
    ['malformed reply', () => evalFn.mockResolvedValue('nope')],
    ['Redis OOM rejection', () => evalFn.mockRejectedValue(new RedisCommandError('error'))],
    ['Redis not configured', () => getRedisMock.mockReturnValue(undefined)],
  ])('fails closed with 503 on %s, without lookup, mutation or retry', async (_name, arrange) => {
    findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
    arrange();
    const lookup = jest.fn();
    await expect(grantProjectAccess('owner', 'project', body, lookup)).rejects.toMatchObject({ status: 503, code: 'RATE_LIMIT_UNAVAILABLE', message: 'Rate limiting unavailable' });
    expect(lookup).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(evalFn.mock.calls.length).toBeLessThanOrEqual(1);
  });
});

it('rejects self grants, missing recipients and provider failures without mutation', async () => {
  findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
  await expect(grantProjectAccess('owner', 'project', body, async () => 'owner')).rejects.toMatchObject({ status: 409 });
  await expect(grantProjectAccess('owner', 'project', body, async () => null)).rejects.toMatchObject({ status: 422 });
  await expect(grantProjectAccess('owner', 'project', body, async () => { throw new Error('private provider detail'); })).rejects.toMatchObject({ status: 503, message: 'Identity provider unavailable' });
  expect(update).not.toHaveBeenCalled();
});

it('resolves owner and collaborator access from the database and hides unrelated projects', async () => {
  const metadata = { id: 'project', name: 'Project', slug: 'project', createdAt: new Date(), updatedAt: new Date() };
  findFirst.mockResolvedValueOnce({ ...metadata, ownerId: 'owner', collaborators: [] });
  expect(await getAccessibleProject('owner', 'project')).toEqual({ ...metadata, accessRole: 'OWNER' });
  findFirst.mockResolvedValueOnce({ ...metadata, ownerId: 'owner', collaborators: [{ role: 'VIEWER' }] });
  expect(await getAccessibleProject('viewer', 'project')).toEqual({ ...metadata, accessRole: 'VIEWER' });
  findFirst.mockResolvedValueOnce(null);
  await expect(getAccessibleProject('stranger', 'project')).rejects.toMatchObject({ status: 404 });
});

it('scopes role changes and removals to project and owner', async () => {
  findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
  updateMember.mockResolvedValue({ id: 'member', userId: 'recipient', role: 'EDITOR' });
  deleteMany.mockResolvedValue({ count: 1 });
  expect(await changeProjectAccess('owner', 'project', 'member', { role: 'EDITOR' })).toEqual({ id: 'member', userId: 'recipient', role: 'EDITOR' });
  await revokeProjectAccess('owner', 'project', 'member');
  const where = { id: 'member', projectId: 'project', project: { ownerId: 'owner' } };
  expect(updateMember).toHaveBeenCalledWith({ where, data: { role: 'EDITOR' }, select: { id: true, userId: true, role: true } });
  expect(deleteMany).toHaveBeenCalledWith({ where });
  deleteMany.mockResolvedValueOnce({ count: 0 });
  await expect(revokeProjectAccess('owner', 'project', 'other')).rejects.toMatchObject({ status: 404 });
});

it('keeps membership manageable when identity lookup is unavailable', async () => {
  findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
  findMany.mockResolvedValue([{ id: 'member', userId: 'recipient', role: 'VIEWER' }]);
  const lookup = jest.fn().mockRejectedValue(new Error('provider failed'));
  expect(await listProjectCollaborators('owner', 'project', lookup)).toEqual([{ id: 'member', userId: 'recipient', role: 'VIEWER', email: null }]);
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { projectId: 'project', project: { ownerId: 'owner' } } }));
});

it('denies collaborator management before looking up a recipient', async () => {
  const lookup = jest.fn();
  findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [{ role: 'EDITOR' }] });
  await expect(grantProjectAccess('editor', 'project', { email: 'test@example.com', role: 'VIEWER' }, lookup)).rejects.toMatchObject({ status: 403 });
  expect(lookup).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it.each(['EDITOR', 'VIEWER'])('denies %s management actions before database writes', async role => {
  findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [{ role }] });
  await expect(changeProjectAccess('collaborator', 'project', 'member', { role: 'EDITOR' })).rejects.toMatchObject({ status: 403 });
  await expect(revokeProjectAccess('collaborator', 'project', 'member')).rejects.toMatchObject({ status: 403 });
  await expect(listProjectCollaborators('collaborator', 'project', jest.fn())).rejects.toMatchObject({ status: 403 });
  expect(updateMember).not.toHaveBeenCalled();
  expect(deleteMany).not.toHaveBeenCalled();
  expect(findMany).not.toHaveBeenCalled();
});

it('hides inaccessible projects before looking up identities', async () => {
  const lookup = jest.fn();
  findFirst.mockResolvedValue(null);
  await expect(grantProjectAccess('unrelated', 'project', { email: 'person@example.com', role: 'VIEWER' }, lookup)).rejects.toMatchObject({ status: 404 });
  expect(lookup).not.toHaveBeenCalled();
});

it('fails closed for unknown membership roles and rejects extra role-change fields', async () => {
  findFirst.mockResolvedValueOnce({ ownerId: 'owner', collaborators: [{ role: 'UNKNOWN' }] });
  await expect(getAccessibleProject('collaborator', 'project')).rejects.toMatchObject({ status: 404 });
  await expect(changeProjectAccess('owner', 'project', 'member', { role: 'EDITOR', userId: 'forged' })).rejects.toMatchObject({ status: 400 });
  expect(updateMember).not.toHaveBeenCalled();
});

it('grants through an owner-scoped mutation and maps duplicate memberships to conflict', async () => {
  const lookup = jest.fn().mockResolvedValue('recipient');
  findFirst.mockResolvedValue({ ownerId: 'owner', collaborators: [] });
  update.mockResolvedValueOnce({ collaborators: [{ id: 'membership', userId: 'recipient', role: 'VIEWER' }] });
  const body = { email: 'test@example.com', role: 'VIEWER' };
  expect(await grantProjectAccess('owner', 'project', body, lookup)).toEqual({ id: 'membership', userId: 'recipient', role: 'VIEWER', email: 'test@example.com' });
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'project', ownerId: 'owner' } }));
  update.mockRejectedValueOnce({ code: 'P2002' });
  await expect(grantProjectAccess('owner', 'project', body, lookup)).rejects.toMatchObject({ status: 409 });
});

it('accepts only one active user with an exactly matching verified primary email', () => {
  const user = { id: 'user', banned: false, locked: false, primaryEmailAddressId: 'email', emailAddresses: [{ id: 'email', emailAddress: 'Person@example.com', verification: { status: 'verified' } }] };
  expect(eligibleRecipient('person@example.com', [user], 1)).toBe('user');
  expect(eligibleRecipient('person@example.com', [user], 2)).toBeNull();
  expect(eligibleRecipient('person@example.com', [{ ...user, locked: true }], 1)).toBeNull();
  expect(eligibleRecipient('person@example.com', [{ ...user, emailAddresses: [{ ...user.emailAddresses[0], verification: { status: 'unverified' } }] }], 1)).toBeNull();
  expect(eligibleRecipient('person@example.com', [{ ...user, emailAddresses: [{ ...user.emailAddresses[0], emailAddress: 'other@example.com' }] }], 1)).toBeNull();
});

it('lists only the session user’s non-owned memberships', async () => {
  findMany.mockResolvedValue([]);
  await expect(listSharedProjects('viewer')).resolves.toEqual([]);
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'viewer', project: { ownerId: { not: 'viewer' } } } }));
});

it('accepts only a bounded email and explicit collaborator role', () => {
  expect(collaboratorInput({ email: '  Person@example.com ', role: 'VIEWER' })).toEqual({ email: 'Person@example.com', role: 'VIEWER' });
  for (const value of [{ email: 'x', role: 'OWNER' }, { email: 'x', role: 'EDITOR', userId: 'spoof' }, { email: 'x'.repeat(255), role: 'EDITOR' }, { email: '', role: 'VIEWER' }]) {
    expect(() => collaboratorInput(value)).toThrow();
  }
});
