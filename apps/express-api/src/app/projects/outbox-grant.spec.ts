import { grantProjectAccess } from './projects.service';
import { getPrisma } from '../database/prisma';

jest.mock('../database/prisma', () => ({ getPrisma: jest.fn() }));
jest.mock('../redis/redis-runtime', () => ({ getRedis: () => ({ eval: async () => [1, 9, 0] }) }));
const projectId = '22222222-2222-4222-8222-222222222222';
const grantId = '33333333-3333-4333-8333-333333333333';
const member = { id: grantId, userId: 'recipient', role: 'VIEWER' };
const update = jest.fn().mockResolvedValue({ collaborators: [member] });
const create = jest.fn().mockResolvedValue({});
const queryRaw = jest.fn().mockResolvedValue([{ current_database:'archloom', current_user:'archloom_project_dev' }]);
const transaction = jest.fn(async callback => callback({ project: { update }, projectOutbox: { create }, $queryRaw:queryRaw }));
const db = { project: { findFirst: jest.fn().mockResolvedValue({ id: projectId, ownerId: 'owner', collaborators: [] }), update }, $transaction: transaction };

beforeEach(() => { jest.clearAllMocks(); queryRaw.mockResolvedValue([{current_database:'archloom',current_user:'archloom_project_dev'}]); (getPrisma as jest.Mock).mockReturnValue(db); process.env.PROJECT_OUTBOX_ENABLED = 'true'; process.env.ARCHLOOM_DATABASE_PROFILE = 'test'; process.env.RUN_DATABASE_TESTS = '1'; });
afterEach(() => { delete process.env.PROJECT_OUTBOX_ENABLED; delete process.env.ARCHLOOM_DATABASE_PROFILE; delete process.env.RUN_DATABASE_TESTS; delete process.env.ARCHLOOM_NOTIFICATION_MODE; delete process.env.ARCHLOOM_LOCAL_DELIVERY_BINDING; delete process.env.NOTIFICATION_DELIVERY_MODE; delete process.env.DATABASE_URL; });
it.each(['mock','smtp'])('atomically captures the local %s mode in v2', async mode => {
  delete process.env.RUN_DATABASE_TESTS;
  process.env.ARCHLOOM_DATABASE_PROFILE='local'; process.env.ARCHLOOM_NOTIFICATION_MODE='local-development';
  process.env.ARCHLOOM_LOCAL_DELIVERY_BINDING='1'; process.env.NOTIFICATION_DELIVERY_MODE=mode;
  process.env.DATABASE_URL='postgresql://archloom_project_dev:fixture@127.0.0.1:5432/archloom';
  await grantProjectAccess('owner',projectId,{email:'test@example.invalid',role:'VIEWER'},async()=> 'recipient');
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({environment:'local-development',deliveryMode:mode,payload:expect.objectContaining({schemaVersion:2,deliveryMode:mode})})}));
});
it('writes a grant and event inside the same transaction', async () => {
  await expect(grantProjectAccess('owner', projectId, { email: 'test@example.invalid', role: 'VIEWER' }, async () => 'recipient')).resolves.toEqual({ ...member, email: 'test@example.invalid' });
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ grantId, payload: expect.objectContaining({ projectId, grantId, recipientUserId: 'recipient', role: 'VIEWER' }) }) }));
});
it('binds a local-development grant to its verified database inside the transaction', async () => {
  delete process.env.RUN_DATABASE_TESTS;
  process.env.ARCHLOOM_DATABASE_PROFILE='local';
  process.env.ARCHLOOM_NOTIFICATION_MODE='local-development';
  process.env.DATABASE_URL='postgresql://archloom_project_dev:fixture@127.0.0.1:5432/archloom';
  await grantProjectAccess('owner', projectId, { email:'test@example.invalid', role:'VIEWER' }, async () => 'recipient');
  expect(queryRaw).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({environment:'local-development'})}));
});
it('rejects a mismatched connected project identity before writing the grant', async () => {
  delete process.env.RUN_DATABASE_TESTS;
  process.env.ARCHLOOM_DATABASE_PROFILE='local';
  process.env.ARCHLOOM_NOTIFICATION_MODE='local-development';
  process.env.DATABASE_URL='postgresql://archloom_project_dev:fixture@127.0.0.1:5432/archloom';
  queryRaw.mockResolvedValue([{current_database:'archloom',current_user:'other'}]);
  await expect(grantProjectAccess('owner',projectId,{email:'test@example.invalid',role:'VIEWER'},async()=> 'recipient')).rejects.toThrow('Invalid project database identity');
  expect(update).not.toHaveBeenCalled();expect(create).not.toHaveBeenCalled();
});
