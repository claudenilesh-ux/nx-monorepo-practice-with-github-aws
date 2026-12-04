/* 13.07 R9: deletion capture cannot be silently switched off once the local lifecycle migration is installed. */
import { deleteProject } from './projects.service';

const installed = { value: false };
const calls: string[] = [];
const tx = {
  $queryRaw: jest.fn(async (query: TemplateStringsArray) => {
    const sql = query.join('?');
    if (sql.includes('pg_constraint')) { calls.push('catalog'); return [{ installed: installed.value }]; }
    calls.push('identity'); return [{ current_database: 'archloom', current_user: 'archloom_project_dev' }];
  }),
  project: { delete: jest.fn(async () => { calls.push('delete'); return {}; }) },
  projectLifecycleOutbox: { create: jest.fn(async () => { calls.push('outbox'); return {}; }) },
};
const plainDelete = jest.fn(async () => { calls.push('plain-delete'); return {}; });
jest.mock('../database/prisma', () => ({ getPrisma: () => ({ $transaction: (run: (t: typeof tx) => Promise<unknown>) => run(tx), project: { delete: plainDelete } }) }));

const id = '00000000-0000-4000-8000-000000000000';
const saved = { ...process.env };
beforeEach(() => { calls.length = 0; installed.value = false; jest.clearAllMocks(); process.env = { ...saved }; for (const key of ['PROJECT_LIFECYCLE_OUTBOX_ENABLED', 'ARCHLOOM_LIFECYCLE_MODE', 'RUN_DATABASE_TESTS', 'DIRECT_URL']) delete process.env[key]; });
afterAll(() => { process.env = saved; });

it('deletes as before in the local profile while the lifecycle migration is not installed', async () => {
  process.env.ARCHLOOM_DATABASE_PROFILE = 'local';
  await deleteProject('user_owner', id);
  expect(calls).toEqual(['catalog', 'delete']);
});
it('refuses an uncaptured local deletion once the lifecycle migration is installed, deleting nothing', async () => {
  process.env.ARCHLOOM_DATABASE_PROFILE = 'local';
  installed.value = true;
  await expect(deleteProject('user_owner', id)).rejects.toMatchObject({ status: 503, code: 'LIFECYCLE_CAPTURE_REQUIRED' });
  expect(calls).toEqual(['catalog']);
});
it('treats an unset profile like the local default', async () => {
  delete process.env.ARCHLOOM_DATABASE_PROFILE;
  installed.value = true;
  await expect(deleteProject('user_owner', id)).rejects.toMatchObject({ code: 'LIFECYCLE_CAPTURE_REQUIRED' });
});
it('leaves the cloud and isolated test profiles unchanged', async () => {
  for (const profile of ['cloud', 'test']) { process.env.ARCHLOOM_DATABASE_PROFILE = profile; await deleteProject('user_owner', id); }
  expect(calls).toEqual(['plain-delete', 'plain-delete']);
});
it('captures with the local binding on the proven development identity', async () => {
  Object.assign(process.env, { ARCHLOOM_DATABASE_PROFILE: 'local', ARCHLOOM_LIFECYCLE_MODE: 'local-development', PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true', DATABASE_URL: 'postgresql://archloom_project_dev:x@127.0.0.1:5432/archloom' });
  await deleteProject('user_owner', id);
  expect(calls).toEqual(['identity', 'delete', 'outbox']);
  expect(tx.projectLifecycleOutbox.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ environment: 'local-development', projectId: id }) }));
});
it('rolls back when the live identity is not the development role', async () => {
  Object.assign(process.env, { ARCHLOOM_DATABASE_PROFILE: 'local', ARCHLOOM_LIFECYCLE_MODE: 'local-development', PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true', DATABASE_URL: 'postgresql://archloom_project_dev:x@127.0.0.1:5432/archloom' });
  tx.$queryRaw.mockImplementationOnce(async () => [{ current_database: 'archloom', current_user: 'archloom_local' }]);
  await expect(deleteProject('user_owner', id)).rejects.toThrow('Invalid project database identity');
  expect(tx.project.delete).not.toHaveBeenCalled();
});
