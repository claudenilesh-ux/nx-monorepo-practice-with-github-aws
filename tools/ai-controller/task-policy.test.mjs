// Deterministic classification fixtures for the Unit 08 adaptive pipeline. Not live evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisText, checkDiff, checkScope, classifyDiff, escalationText, requirements, selectMode} from './task-policy.mjs';

const low = {complexity: 'LOW', risk: 'LOW'};
const patch = (minus, plus) => `@@ -1 +1 @@\n-${minus}\n+${plus}`;
const decide = (semantic, files) => selectMode(semantic, classifyDiff(files)).mode;
const task = (change = {}) => ({objective: 'fixture', branch: 'feature/x', baseRef: 'dev', paths: ['apps/next-app/src/app/projects/', 'docs/'], protected: ['apps/next-app/src/app/editor/'],
  mode: 'FAST_TRACK', spec: 'docs/x.spec.md', review: 'r', ...change});

test('1 progress tracker edit is FAST_TRACK', () => {
  assert.equal(decide(low, [{path: 'docs/context/progress-tracker.md', patch: patch('a', 'b')}]), 'FAST_TRACK');
});

test('2 any executable source change, even a button label, is at least STANDARD', () => {
  // Deliberate limitation (PR #38): no lexical text-only exception for source files.
  const file = 'apps/next-app/src/app/projects/save-button.tsx';
  const cases = [
    ['  <button>Save</button>', '  <button>Save project</button>'], ["  label={'Save'}", "  label={'Save project'}"],
    ['  <button>Save</button>', '  <button onClick={save}>Save</button>'], ['  <p className="x">Save your work</p>', '  <p className="x">Save your diagram</p>'],
    ['  placeholder="Project name"', '  placeholder="Diagram name"'], ["  t('Save changes')", "  t('Save all changes')"], ["  <p>Don't save</p>", "  <p>Don't store</p>"],
    // Codex 4796078480: template interpolation.
    ['  const label = `Save ${count}`;', '  const label = `Save ${removeProject()}`;'], ['  const label = `Save`;', '  const label = `Save ${count}`;'],
    // Codex 4796153947: comparisons.
    ['  const enabled = count > 0 && count < 10;', '  const enabled = count > 100 && count < 10;'], ['  return a>b&&c<d;', '  return a>x&&c<d;'],
    ['  <b>Save</b>', '  <i>Save</i>'], ["  title={'Save'}", '  title={save}'], ["  const t = 'a' + x + 'b';", "  const t = 'a' + y + 'b';"], ["  f('a', 1)", "  f('a', 2)"], ["  'it\\'s'", "  'it\\'s' + x"],
    // Codex 4796250703: apostrophes in JSX text, comments and regexes.
    ["  <span>Don't {count > 0 ? 'items' : 'none'}</span>", "  <span>Don't {count > 100 ? 'items' : 'none'}</span>"], ["  <p>Don't {c > 0} won't</p>", "  <p>Don't {c > 1} won't</p>"],
    ["  f<T>(a) + 1 // see </b>", "  f<T>(a) + 2 // see </b>"], ["  ok = /'/.test(s) && n > 0 // '", "  ok = /'/.test(s) && n > 9 // '"],
    // Codex 4796373569: quoted tags around an identifier.
    ["  const html = '<p>' + count + '</p>';", "  const html = '<p>' + total + '</p>';"],
  ];
  for (const [a, b] of cases) for (const f of [file, 'libs/shared-ui/src/lib/button.jsx', 'apps/angular-app/src/app/app.html'])
    assert.equal(decide(low, [{path: f, patch: patch(a, b)}]), 'STANDARD', `${f}: ${b}`);
  assert.equal(decide(low, [{path: file}]), 'STANDARD');
  assert.equal(checkDiff(task({mode: 'FAST_TRACK'}), [{path: file, patch: patch('  <button>Save</button>', '  <button>Save project</button>')}]).status, 'ESCALATE');
  // Ordinary documentation still qualifies.
  assert.equal(decide(low, [{path: 'docs/guide.md', patch: patch('Save your work', 'Save your diagram')}]), 'FAST_TRACK');
});

test('3 isolated UI functionality is STANDARD', () => {
  assert.equal(decide({complexity: 'MEDIUM', risk: 'MEDIUM'}, [{path: 'apps/next-app/src/app/projects/filter.tsx', patch: patch('  const x = 1;', '  const x = items.filter(Boolean);')}]), 'STANDARD');
});

test('4 ordinary API work is STANDARD; sensitive API behaviour is STRICT', () => {
  const file = 'apps/express-api/src/app/projects/projects.controller.ts';
  assert.equal(decide({complexity: 'MEDIUM', risk: 'LOW'}, [{path: file, patch: patch('  return list;', '  return list.slice(0, 50);')}]), 'STANDARD');
  assert.equal(decide({complexity: 'MEDIUM', risk: 'LOW'}, [{path: file, patch: patch('  return list;', "  if (!member) throw forbidden('FORBIDDEN');")}]), 'STRICT');
});

test('5 a one-line authorization change cannot use FAST_TRACK', () => {
  const files = [{path: 'apps/express-api/src/app/projects/projects.service.ts', patch: patch("  if (m.role === 'OWNER') return true;", "  if (m.role !== 'VIEWER') return true;")}];
  assert.equal(decide(low, files), 'STRICT');
  assert.equal(checkDiff(task({paths: ['apps/']}), files).required, 'STRICT');
});

test('6-8 migrations, distributed limiter and correction-loop policy are STRICT by path', () => {
  for (const path of ['apps/express-api/prisma/migrations/20261204_x/migration.sql', 'apps/express-api/prisma/schema.prisma', 'libs/project-data/src/redis-rate-limiter.ts',
    'tools/ai-controller/live-loop.mjs', '.claude/skills/ai-review-loop/SKILL.md', 'AGENTS.md',
    // Codex finding 4796078484: instruction files and skills at any depth.
    'apps/next-app/AGENTS.md', 'docs/x/CLAUDE.md', 'apps/next-app/.claude/settings.json', '.agents/skills/prisma-cli/SKILL.md', 'apps/next-app/.agents/skills/x/references/y.md', 'docs/skills/x/SKILL.md', 'docs/context/ai-workflow-rules.md', '.github/workflows/ci.yml', 'tools/ci/verify.sh',
    'apps/notification-service/src/kafka/consumer.ts', 'apps/express-api/src/auth/clerk.ts', 'docs/context/feature-specs/12-security-review.md', 'apps/next-app/.env.example'])
    assert.equal(decide(low, [{path, patch: patch('a', 'b')}]), 'STRICT', path);
});

test('9 an initially low-risk task escalates on a high-risk actual diff and never downgrades', () => {
  const t = task({paths: ['apps/next-app/src/app/projects/']});
  const files = [{path: 'apps/next-app/src/app/projects/save.ts', patch: patch('  await save(d);', '  await prisma.$transaction([save(d)]);')}];
  const out = checkDiff(t, files);
  assert.deepEqual([out.status, out.required], ['ESCALATE', 'STRICT']);
  const text = escalationText('FAST_TRACK', out);
  for (const s of ['PIPELINE ESCALATION', 'Previous mode: FAST_TRACK', 'New mode: STRICT', 'security, integrity or integration tests']) assert.ok(text.includes(s), s);
  // A stronger approved mode stays: docs-only diff under a STRICT task is still STRICT.
  assert.equal(checkDiff(task({mode: 'STRICT'}), [{path: 'docs/a.md', patch: patch('a', 'b')}]).required, 'STRICT');
});

test('10 changes outside approved or into protected paths are BLOCKED', () => {
  for (const f of [{path: 'apps/express-api/src/main.ts'}, {path: 'apps/next-app/src/app/editor/editor.tsx'}, {path: 'apps/next-app/src/app/projects/a.ts', previous: 'apps/express-api/a.ts', status: 'R100'},
    {path: 'apps/next-app/src/app/projects/link', oldMode: '000000', newMode: '120000'}, {path: 'apps/next-app/src/app/projects/../editor/x.ts'}, {path: '.git/config'}])
    assert.equal(checkDiff(task(), [f]).status, 'BLOCKED', JSON.stringify(f));
  assert.equal(checkScope(task(), [{path: 'docs/a.md', status: 'D'}]).ok, true);
  assert.equal(checkScope(task(), [{path: 'README.md', status: 'D'}]).ok, false);
});

test('11 unknown sensitive impact is conservative; unresolved requirements block', () => {
  assert.equal(selectMode({complexity: 'LOW', risk: 'UNKNOWN'}).mode, 'STRICT');
  assert.equal(selectMode({complexity: 'UNKNOWN', risk: 'LOW'}).mode, 'STANDARD');
  assert.equal(selectMode({complexity: 'HIGH', risk: 'LOW'}).mode, 'STANDARD');
  assert.equal(selectMode({complexity: 'HIGH', risk: 'LOW', critical: true}).mode, 'STRICT');
  assert.equal(selectMode({...low, resolved: false}).mode, 'BLOCKED');
  assert.throws(() => selectMode({complexity: 'LOW', risk: 'NONE'}));
  assert.equal(decide(low, [{path: 'apps/next-app/src/app/projects/big.ts', patch: null}]), 'STRICT');
  assert.equal(decide(low, [{path: 'scripts/unknown.py', patch: patch('a', 'b')}]), 'STANDARD');
});

test('12 mixed documentation and executable configuration takes the strongest mode', () => {
  assert.equal(decide(low, [{path: 'docs/a.md', patch: patch('a', 'b')}, {path: 'package.json', patch: patch('a', 'b')}]), 'STRICT');
  assert.equal(decide(low, [{path: 'README.md', patch: patch('a', 'b')}, {path: 'apps/next-app/src/x.ts', patch: patch('a', 'b')}]), 'STANDARD');
});

test('mode requirements keep mandatory CI and only skip Codex for FAST_TRACK', () => {
  for (const m of ['FAST_TRACK', 'STANDARD', 'STRICT']) assert.ok(requirements(m).verification.some(v => v.startsWith('Archloom CI')), m);
  assert.deepEqual([requirements('FAST_TRACK').codex, requirements('FAST_TRACK').loop], ['NOT REQUIRED', false]);
  assert.deepEqual([requirements('STANDARD').codex, requirements('STRICT').codex], ['REQUIRED', 'REQUIRED']);
});

test('the developer notification has every required field before editing', () => {
  const {mode, text} = analysisText({...task({paths: ['docs/context/progress-tracker.md']}), semantic: low, projects: [], estimate: '5–10 min'});
  assert.equal(mode, 'FAST_TRACK');
  for (const f of ['TASK ANALYSIS', 'Objective:', 'Complexity: LOW', 'Engineering risk: LOW', 'Selected pipeline: FAST_TRACK', 'Reasons:', 'Expected affected files:', 'Expected affected Nx projects: none',
    'Required verification:', 'Codex review: NOT REQUIRED', 'Automatic correction: DISABLED', 'Publication authorization: NOT GRANTED', 'Estimated effort (estimate): 5–10 min'])
    assert.ok(text.includes(f), f);
  assert.equal(analysisText({...task({paths: ['tools/ai-controller/live-loop.mjs']}), semantic: low}).mode, 'STRICT');
});

// Unit 09: ordinary dynamic route segments and literal Git path handling.
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {gitDiff, safePath, validateTask} from './task-policy.mjs';

const editor = 'apps/next-app/src/app/ui-v2/editor/';
const segment = editor + '[projectId]/';
const route = segment + 'page.tsx';
const sibling = editor + 'p/page.tsx'; // matched by the glob reading of [projectId]
const routeTask = change => task({mode: 'STRICT', paths: [route], protected: [], ...change});

test('U1 previously accepted paths stay accepted', () => {
  for (const p of ['apps/next-app/src/app/projects/', 'docs/a.md', '.github/workflows/ci.yml', '.env.example', 'libs/a/b-c_d+e@f.ts', 'app/@slot/page.tsx', 'README.md'])
    assert.equal(safePath(p), true, p);
});

test('U2 a complete bracketed identifier segment is accepted', () => {
  for (const p of [route, segment, 'app/[id]/page.tsx', 'a/[_x]/[y2]/z.ts', '[id]/page.tsx', 'a/[id]']) assert.equal(safePath(p), true, p);
  validateTask(routeTask({paths: [route, segment], protected: ['app/[id]/']}));
});

test('U3 malformed, partial, catch-all, wildcard, traversal and unsafe forms stay rejected', () => {
  const bad = ['a/[]/b', 'a/[/b', 'a/]/b', 'a/[id/b', 'a/id]/b', 'a/[[id]]/b', 'a/[id]]/b', 'a/[a][b]/b', 'a/x[id]/b', 'a/[id]x/b', 'a/[id].tsx',
    'a/[...slug]/b', 'a/[[...slug]]/b', 'a/[a-z]/b', 'a/[!a]/b', 'a/[^a]/b', 'a/[1]/b', 'a/[[:alpha:]]/b', 'a/[id,x]/b',
    '../[id]', 'a/[id]/../b', 'a/./[id]', 'a/[..]/b', 'a/[.]/b', '/a/[id]', '/[id]', 'a//[id]', '[id]//b', '.git/[id]', 'a/[id]/.git/config', 'a/[.git]/b',
    'a/*/b', 'a/[id]/*', 'a/**', 'a/?/b', 'a/{x}/b', ':(glob)a/[id]', ':!a/[id]', ':/[id]', '-[id]', 'a\\[id]', 'a/\\[id\\]', 'a/[id] /b', 'a/[ id]/b', 'a/[id]\n', 'a/[id]\0', 'a/[ïd]/b'];
  for (const p of bad) {
    assert.equal(safePath(p), false, JSON.stringify(p));
    assert.throws(() => validateTask(routeTask({paths: [p]})), /Unauthorized path scope/, JSON.stringify(p));
    assert.throws(() => validateTask(routeTask({protected: [p]})), /Invalid protected paths/, JSON.stringify(p));
    assert.equal(checkScope(routeTask(), [{path: p}]).ok, false, JSON.stringify(p));
  }
  for (const p of ['', null, undefined, 7, ['a/[id]']]) assert.equal(safePath(p), false, String(p));
});

test('U4 authorization of a bracketed path is literal and explicit', () => {
  assert.equal(checkScope(routeTask(), [{path: route}]).ok, true);
  assert.deepEqual(checkScope(routeTask(), [{path: sibling}]).violations, [`${sibling}: outside approved paths`]);
  assert.equal(checkScope(routeTask({paths: [sibling]}), [{path: route}]).ok, false);
  assert.equal(checkScope(routeTask({paths: [segment]}), [{path: route}]).ok, true);
  assert.equal(checkScope(routeTask({paths: [segment]}), [{path: sibling}]).ok, false);
});

test('U5 protected bracketed files and directories stay protected', () => {
  for (const entry of [route, segment]) {
    const t = routeTask({paths: [editor], protected: [entry]});
    validateTask(t);
    assert.deepEqual(checkScope(t, [{path: route}]).violations, [`${route}: protected`]);
    assert.equal(checkScope(t, [{path: sibling}]).ok, true);
    assert.equal(checkDiff(t, [{path: sibling, previous: route}]).status, 'BLOCKED');
  }
  assert.throws(() => validateTask(routeTask({protected: [segment]})), /Allowed path is protected/);
  assert.throws(() => validateTask(routeTask({protected: [route]})), /Allowed path is protected/);
});

test('U6 renames, symlinks and submodules stay restricted for bracketed paths', () => {
  assert.equal(checkScope(routeTask(), [{path: route, previous: 'apps/express-api/a.ts'}]).ok, false);
  assert.equal(checkScope(routeTask(), [{path: 'apps/express-api/[id]/a.ts', previous: route}]).ok, false);
  for (const mode of [{newMode: '120000'}, {oldMode: '120000'}, {newMode: '160000'}, {oldMode: '160000'}])
    assert.deepEqual(checkScope(routeTask(), [{path: route, ...mode}]).violations, [`${route}: symlink or submodule`]);
});

test('U7 classification of bracketed paths is unchanged', () => {
  const t = routeTask({mode: 'STANDARD'});
  assert.equal(checkDiff(t, [{path: route, patch: patch('a', 'b')}]).status, 'CONFIRMED');
  assert.equal(checkDiff(t, [{path: route, patch: patch('a', 'const role = x;')}]).required, 'STRICT');
  assert.equal(checkDiff(t, [{path: route, patch: null}]).required, 'STRICT');
  assert.equal(classifyDiff([{path: 'apps/next-app/src/app/[roleId]/page.tsx', patch: patch('a', 'b')}]).mode, 'STRICT');
});

// Temporary repository holding a bracketed file and the sibling its glob reading would match.
function repository(run) {
  const cwd = mkdtempSync(join(tmpdir(), 'policy-literal-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {cwd, encoding: 'utf8'});
  const write = (p, text) => { mkdirSync(join(cwd, dirname(p)), {recursive: true}); writeFileSync(join(cwd, p), text); };
  const commit = () => { git('add', '-A'); git('commit', '-qm', 'fixture'); return git('rev-parse', 'HEAD').trim(); };
  try {
    git('init', '-q');
    write(route, 'ROUTE_BASE\nkeep one\nkeep two\nkeep three\n');
    write(sibling, 'SIBLING_BASE\n');
    run({cwd, git, write, commit, base: commit()});
  } finally { rmSync(cwd, {recursive: true, force: true}); }
}
const byPath = files => Object.fromEntries(files.map(f => [f.path, f]));
const own = (files, p, marker, foreign) => { assert.ok(byPath(files)[p].patch.includes(marker), `${p} lacks ${marker}`); assert.ok(!byPath(files)[p].patch.includes(foreign), `${p} includes ${foreign}`); };

test('U8 gitDiff reads bracketed paths literally, committed and working tree', () => repository(({cwd, write, commit, base}) => {
  write(route, 'ROUTE_NEW\nkeep one\nkeep two\nkeep three\n');
  write(sibling, 'SIBLING_NEW\n');
  const check = files => {
    assert.deepEqual(files.map(f => f.path).sort(), [route, sibling].sort());
    own(files, route, 'ROUTE_NEW', 'SIBLING_NEW');
    own(files, sibling, 'SIBLING_NEW', 'ROUTE_NEW');
    assert.deepEqual(checkDiff(routeTask(), files).reasons, [`${sibling}: outside approved paths`]);
  };
  check(gitDiff(base, undefined, cwd));
  check(gitDiff(base, commit(), cwd));
}));

test('U9 gitDiff stays literal for a renamed and for a deleted bracketed file', () => {
  repository(({cwd, git, write, commit, base}) => {
    const moved = segment + 'view.tsx';
    git('--literal-pathspecs', 'mv', route, moved);
    write(sibling, 'SIBLING_NEW\n');
    const files = gitDiff(base, commit(), cwd);
    assert.equal(byPath(files)[moved].previous, route);
    assert.ok(!byPath(files)[moved].patch.includes('SIBLING'));
  });
  repository(({cwd, write, commit, base}) => {
    rmSync(join(cwd, route));
    write(sibling, 'SIBLING_NEW\n');
    own(gitDiff(base, commit(), cwd), route, '-ROUTE_BASE', 'SIBLING');
  });
});

test('U10 the documented literal staging command stages only the named file', () => repository(({git, write}) => {
  write(route, 'ROUTE_NEW\n');
  write(sibling, 'SIBLING_NEW\n');
  const staged = () => git('diff', '--cached', '--name-only').split('\n').filter(Boolean).sort();
  git('add', '--', route);
  assert.deepEqual(staged(), [route, sibling].sort(), 'control: the default pathspec is a glob');
  git('reset', '-q');
  git('--literal-pathspecs', 'add', '--', route);
  assert.deepEqual(staged(), [route]);
}));
