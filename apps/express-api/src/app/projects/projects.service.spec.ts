import { createProject, deleteProject, projectName } from './projects.service';

describe('projectName', () => {
  it('normalizes a valid name with the shared rules', () => {
    expect(projectName({ name: '  API--  Gateway  ' })).toEqual({ name: 'API-- Gateway', slug: 'api-gateway' });
  });

  it.each([null, {}, { name: '---' }, { name: 'Project!' }, { name: 'ok', ownerId: 'forged' }])('rejects invalid input', (input) => {
    expect(() => projectName(input)).toThrow('Invalid project name');
  });
});

// Validation must precede database access, even when no database is configured.
it('rejects forged ownership before initializing Prisma', async () => {
  await expect(createProject('authenticated-owner', { name: 'ok', ownerId: 'forged' }))
    .rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
});

// 13.06/13.07: lifecycle capture runs only in a complete profile binding, and fails before touching the database.
it('refuses lifecycle capture with a partial local configuration', async () => {
  const saved = { ...process.env };
  try {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    process.env.ARCHLOOM_DATABASE_PROFILE = 'local';
    process.env.ARCHLOOM_LIFECYCLE_MODE = 'local-development';
    delete process.env.RUN_DATABASE_TESTS; delete process.env.DATABASE_URL;
    await expect(deleteProject('user_owner', '00000000-0000-4000-8000-000000000000')).rejects.toThrow('Invalid local project target');
  } finally { process.env = saved; }
});

it.each([
  ['no lifecycle mode in the local profile', { ARCHLOOM_DATABASE_PROFILE: 'local' }, 'isolated test profile or the local development profile'],
  ['the cloud profile', { ARCHLOOM_DATABASE_PROFILE: 'cloud', ARCHLOOM_LIFECYCLE_MODE: 'local-development' }, 'Invalid local project target'],
  ['a local mode in the test profile', { ARCHLOOM_DATABASE_PROFILE: 'test', RUN_DATABASE_TESTS: '1', ARCHLOOM_LIFECYCLE_MODE: 'local-development' }, 'Invalid local project target'],
])('13.07: refuses lifecycle capture with %s before touching the database', async (_name, patch, message) => {
  const saved = { ...process.env };
  try {
    for (const key of ['ARCHLOOM_LIFECYCLE_MODE', 'RUN_DATABASE_TESTS', 'DATABASE_URL', 'DIRECT_URL']) delete process.env[key];
    Object.assign(process.env, { PROJECT_LIFECYCLE_OUTBOX_ENABLED: 'true' }, patch);
    await expect(deleteProject('user_owner', '00000000-0000-4000-8000-000000000000')).rejects.toThrow(message);
  } finally { process.env = saved; }
});
