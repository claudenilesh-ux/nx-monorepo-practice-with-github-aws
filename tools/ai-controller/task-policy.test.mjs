// Deterministic classification fixtures for the Unit 08 adaptive pipeline. Not live evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisText, checkDiff, checkScope, classifyDiff, escalationText, requirements, selectMode, textOnly} from './task-policy.mjs';

const low = {complexity: 'LOW', risk: 'LOW'};
const patch = (minus, plus) => `@@ -1 +1 @@\n-${minus}\n+${plus}`;
const decide = (semantic, files) => selectMode(semantic, classifyDiff(files)).mode;
const task = (change = {}) => ({objective: 'fixture', branch: 'feature/x', baseRef: 'dev', paths: ['apps/next-app/src/app/projects/', 'docs/'], protected: ['apps/next-app/src/app/editor/'],
  mode: 'FAST_TRACK', spec: 'docs/x.spec.md', review: 'r', ...change});

test('1 progress tracker edit is FAST_TRACK', () => {
  assert.equal(decide(low, [{path: 'docs/context/progress-tracker.md', patch: patch('a', 'b')}]), 'FAST_TRACK');
});

test('2 isolated button text change is FAST_TRACK only while the diff is literal text', () => {
  const file = 'apps/next-app/src/app/projects/save-button.tsx';
  assert.equal(decide(low, [{path: file, patch: patch('  <button>Save</button>', '  <button>Save project</button>')}]), 'FAST_TRACK');
  assert.equal(decide(low, [{path: file, patch: patch("  label={'Save'}", "  label={'Save project'}")}]), 'FAST_TRACK');
  assert.equal(decide(low, [{path: file, patch: patch('  <button>Save</button>', '  <button onClick={save}>Save</button>')}]), 'STANDARD');
  assert.equal(textOnly('@@\n-a\n+b\n+c'), false);
  // Codex finding 4796078480: an interpolated expression is executable, not text.
  assert.equal(decide(low, [{path: file, patch: patch('  const label = `Save ${count}`;', '  const label = `Save ${removeProject()}`;')}]), 'STANDARD');
  assert.equal(decide(low, [{path: file, patch: patch('  const label = `Save`;', '  const label = `Save ${count}`;')}]), 'STANDARD');
  // Codex finding 4796153947: code between comparison operators is not JSX text.
  for (const [a, b] of [['  const enabled = count > 0 && count < 10;', '  const enabled = count > 100 && count < 10;'], ['  return a>b&&c<d;', '  return a>x&&c<d;'],
    ['  <b>Save</b>', '  <i>Save</i>'], ["  title={'Save'}", '  title={save}'], ["  const t = 'a' + x + 'b';", "  const t = 'a' + y + 'b';"], ["  f('a', 1)", "  f('a', 2)"], ["  'it\\'s'", "  'it\\'s' + x"]])
    assert.equal(decide(low, [{path: file, patch: patch(a, b)}]), 'STANDARD', b);
  // Codex finding 4796250703: apostrophes in JSX text, comments and regexes make quoting ambiguous.
  for (const [a, b] of [["  <span>Don't {count > 0 ? 'items' : 'none'}</span>", "  <span>Don't {count > 100 ? 'items' : 'none'}</span>"],
    ["  <p>Don't {c > 0} won't</p>", "  <p>Don't {c > 1} won't</p>"], ["  f<T>(a) + 1 // see </b>", "  f<T>(a) + 2 // see </b>"],
    ["  ok = /'/.test(s) && n > 0 // '", "  ok = /'/.test(s) && n > 9 // '"]])
    assert.equal(decide(low, [{path: file, patch: patch(a, b)}]), 'STANDARD', b);
  assert.equal(decide(low, [{path: file, patch: patch("  <p>Don't save</p>", "  <p>Don't store</p>")}]), 'FAST_TRACK');
  for (const [a, b] of [['  <p className="x">Save your work</p>', '  <p className="x">Save your diagram</p>'], ['  <span>Delete</span>', '  <span>Remove</span>'],
    ['  placeholder="Project name"', '  placeholder="Diagram name"'], ["  t('Save changes')", "  t('Save all changes')"]])
    assert.equal(decide(low, [{path: file, patch: patch(a, b)}]), 'FAST_TRACK', b);
  // Predicted from the path alone it is provisional; the actual diff decides.
  assert.equal(decide(low, [{path: file}]), 'FAST_TRACK');
  assert.equal(checkDiff(task({mode: 'FAST_TRACK'}), [{path: file, patch: patch('  <button>Save</button>', '  <button onClick={save}>Save</button>')}]).status, 'ESCALATE');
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
