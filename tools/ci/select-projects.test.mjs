import test from 'node:test';
import assert from 'node:assert/strict';
import {select} from './select-projects.mjs';

const roots = {'next-app': 'apps/next-app', 'shared-ui': 'libs/shared-ui', 'express-api': 'apps/express-api'};

test('documentation and controller-only changes select no project', () => {
  const out = select({changed: ['docs/context/progress-tracker.md', 'README.md', 'tools/ai-controller/live-loop.mjs', '.claude/skills/x/SKILL.md'], roots, affected: []});
  assert.deepEqual(out, {full: false, projects: [], reasons: [out.reasons[0]]});
});

test('project changes select what Nx reports, including dependents', () => {
  const out = select({changed: ['libs/shared-ui/src/button.tsx'], roots, affected: ['shared-ui', 'next-app']});
  assert.equal(out.full, false);
  assert.deepEqual(out.projects, ['next-app', 'shared-ui']);
});

test('root configuration, lockfile, CI scripts and unknown paths select every project', () => {
  for (const f of ['package.json', 'package-lock.json', 'nx.json', 'tsconfig.base.json', 'tools/ci/verify.sh', '.github/workflows/ci.yml', 'tools/dev-archloom.cjs', 'apps/stray.ts', 'docs'])
    assert.deepEqual(select({changed: [f], roots, affected: []}), {full: true, projects: ['express-api', 'next-app', 'shared-ui'], reasons: [`${f}: outside every Nx project`]});
});

test('Nx omitting an owning project selects every project', () => {
  assert.equal(select({changed: ['apps/express-api/src/main.ts'], roots, affected: ['next-app']}).full, true);
});

test('a root-level project cannot silently own every path', () => {
  assert.equal(select({changed: ['package.json'], roots: {...roots, root: '.'}, affected: ['root']}).full, true);
});

test('an empty change list, a rename out of a project or a deleted project file never yields an unverified empty scope', () => {
  assert.equal(select({changed: [], roots, affected: []}).full, true);
  // --no-renames lists both names: the old name outside every project forces a full run.
  assert.equal(select({changed: ['tools/old.ts', 'apps/next-app/src/new.ts'], roots, affected: ['next-app']}).full, true);
  assert.deepEqual(select({changed: ['apps/next-app/src/gone.ts'], roots, affected: ['next-app']}).projects, ['next-app']);
  assert.equal(select({changed: ['apps/next-app/src/gone.ts'], roots, affected: []}).full, true);
  assert.equal(select({changed: ['"docs/caf\\303\\251.md"'], roots, affected: []}).full, true);
});
