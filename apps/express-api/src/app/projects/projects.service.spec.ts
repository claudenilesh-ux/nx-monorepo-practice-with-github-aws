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

// 13.06: lifecycle capture never runs outside the isolated test profile, and fails before touching the database.
it('refuses lifecycle capture outside the isolated test profile', async () => {
  const saved = { ...process.env };
  try {
    process.env.PROJECT_LIFECYCLE_OUTBOX_ENABLED = 'true';
    process.env.ARCHLOOM_DATABASE_PROFILE = 'local';
    delete process.env.RUN_DATABASE_TESTS;
    await expect(deleteProject('user_owner', '00000000-0000-4000-8000-000000000000')).rejects.toThrow('isolated test profile');
  } finally { process.env = saved; }
});
