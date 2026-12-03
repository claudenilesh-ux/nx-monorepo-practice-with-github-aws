import { createProject, projectName } from './projects.service';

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
