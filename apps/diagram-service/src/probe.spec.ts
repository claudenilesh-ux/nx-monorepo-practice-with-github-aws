import { identityProbe } from './probe';

const expected = { database: 'archloom_diagrams', role: 'archloom_diagrams_dev' };

describe('identity probe', () => {
  it('passes when the live connection matches', async () => {
    await expect(identityProbe(async () => [{ db: 'archloom_diagrams', role: 'archloom_diagrams_dev' }], expected)()).resolves.toBeUndefined();
  });
  it.each([
    [[{ db: 'archloom', role: 'archloom_diagrams_dev' }]],
    [[{ db: 'archloom_diagrams', role: 'archloom_local' }]],
    [[]],
  ])('rejects a different identity %#', async (rows) => {
    await expect(identityProbe(async () => rows, expected)()).rejects.toThrow('Unexpected database identity');
  });
});
