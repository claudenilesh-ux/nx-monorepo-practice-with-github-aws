import { grantProjectAccess } from './projects.service';
import { getPrisma } from '../database/prisma';

jest.mock('../database/prisma', () => ({ getPrisma: jest.fn() }));
const projectId = '22222222-2222-4222-8222-222222222222';
const grantId = '33333333-3333-4333-8333-333333333333';
const member = { id: grantId, userId: 'recipient', role: 'VIEWER' };
const update = jest.fn().mockResolvedValue({ collaborators: [member] });
const create = jest.fn().mockResolvedValue({});
const transaction = jest.fn(async callback => callback({ project: { update }, projectOutbox: { create } }));
const db = { project: { findFirst: jest.fn().mockResolvedValue({ id: projectId, ownerId: 'owner', collaborators: [] }), update }, $transaction: transaction };

beforeEach(() => { jest.clearAllMocks(); (getPrisma as jest.Mock).mockReturnValue(db); process.env.PROJECT_OUTBOX_ENABLED = 'true'; process.env.ARCHLOOM_DATABASE_PROFILE = 'test'; process.env.RUN_DATABASE_TESTS = '1'; });
afterEach(() => { delete process.env.PROJECT_OUTBOX_ENABLED; delete process.env.ARCHLOOM_DATABASE_PROFILE; delete process.env.RUN_DATABASE_TESTS; });
it('writes a grant and event inside the same transaction', async () => {
  await expect(grantProjectAccess('owner', projectId, { email: 'test@example.invalid', role: 'VIEWER' }, async () => 'recipient')).resolves.toEqual({ ...member, email: 'test@example.invalid' });
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ grantId, payload: expect.objectContaining({ projectId, grantId, recipientUserId: 'recipient', role: 'VIEWER' }) }) }));
});
