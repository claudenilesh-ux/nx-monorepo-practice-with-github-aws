// Deterministic safeguard tests with fixture snapshots. They are not integration evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {repositoryId} from '../ai-review/review-policy.mjs';
import {MAX_MS, bot, collect, createState, marker, ownerId, record, requestBody, required, tick, workflows} from './live-loop.mjs';

const base = 'a'.repeat(40), head = 'b'.repeat(40), merge = 'c'.repeat(40), other = 'd'.repeat(40);
const path = 'tools/ai-controller/live-loop.mjs';
const task = (change = {}) => ({objective: 'Loop gate fixture', branch: 'chore/unit-07-x', baseRef: 'dev', paths: [path], protected: ['apps/next-app/src/app/editor/'], mode: 'STRICT',
  spec: 'docs/engineering/01-ai-development-pipeline/08-adaptive-development-pipeline.spec.md', review: 'Check revision binding and limits.', ...change});
const init = (change) => createState({pr: 40, base, head, task: task(change), now: 0});
const user = {id: bot.id, login: bot.login, type: 'Bot'};
const at = s => `2026-12-04T00:00:${s}Z`;
const request = (h = head) => ({id: 1, user: {id: ownerId}, body: '@codex review\n' + marker(h), created_at: at('10')});
const summary = (h = head, findings = false, status = 'completed') => ({id: 2, user, performed_via_github_app: {id: bot.appId}, created_at: at('11'), updated_at: at('20'),
  body: `<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 {"code_review":{"commit_sha":"${h}","has_any_findings":${findings},"status":"${status}"}} -->`});
const receipt = (h = head, created = '19') => ({id: 3, user, performed_via_github_app: {id: bot.appId}, created_at: at(created),
  body: `<!-- codex-review-receipt:v1 -->\n\n**Reviewed commit:** \`${h.slice(0, 10)}\``});
function snapshot(change = {}) {
  return {
    pr: {number: 40, state: 'open', merged: false, auto_merge: null, changed_files: 1, head: {ref: 'chore/unit-07-x', sha: head, repo: {id: repositoryId}}, base: {ref: 'dev', sha: base, repo: {id: repositoryId}}},
    baseTip: base, files: [{filename: path}],
    ci: workflows.map((w, i) => ({id: w.id,
      runs: [{id: 100 + i, run_attempt: 1, workflow_id: w.id, path: w.path, event: 'pull_request', head_sha: head, head_repository: {id: repositoryId}, status: 'completed', conclusion: 'success'}],
      jobs: w.jobs.map(name => ({name, run_id: 100 + i, run_attempt: 1, head_sha: head, conclusion: 'success', completed_at: at('05')})),
      checkouts: Object.fromEntries(w.checkoutJobs.map(n => [n, {sha: merge, parents: [base, head]}]))})),
    comments: [request(), summary(), receipt()], reviews: [], inline: [], ...change,
  };
}
const run = (change, state = init(), now = 1000) => tick(state, () => snapshot(change), now);
const withCI = mutate => { const s = snapshot(); mutate(s.ci[0]); return {ci: s.ci}; };
const finding = {reviews: [{id: 9, user, commit_id: head, submitted_at: at('18'), body: 'x'}], inline: [{id: 77, user, pull_request_review_id: 9, original_commit_id: head, path, original_line: 1, body: 'bug'}], comments: [request(), summary(head, true)]};

test('current CI and clean review for the exact head is ready for a human', () => {
  const out = run({});
  assert.equal(out.state.status, 'READY_FOR_HUMAN_REVIEW');
  assert.equal(out.action, 'CANCEL_LOOP');
  assert.deepEqual(out.detail.ci[0].merge, [merge]);
});

test('changed head, base, PR state, auto-merge or file scope blocks', () => {
  const pr = snapshot().pr;
  for (const [change, reason] of [
    [{pr: {...pr, head: {...pr.head, sha: other}}}, 'UNEXPECTED_HEAD'],
    [{baseTip: other}, 'BASE_CHANGED'],
    [{pr: {...pr, merged: true}}, 'PR_CHANGED'],
    [{pr: {...pr, auto_merge: {}}}, 'PR_CHANGED'],
    [{files: [{filename: 'apps/diagram-service/src/main.ts'}]}, 'OUT_OF_SCOPE_DIFF'],
    [{files: [{filename: path, previous_filename: 'apps/x.ts'}]}, 'OUT_OF_SCOPE_DIFF'],
  ]) assert.equal(run(change).state.terminalReason, reason);
  for (const bad of [{paths: ['tools/../apps/x.ts']}, {paths: ['/etc/passwd']}, {paths: ['apps/next-app/src/app/editor/x.tsx']}, {branch: 'dev'}, {branch: 'main'}, {baseRef: 'release'},
    {mode: 'FAST_TRACK'}, {maxRounds: 4}, {deadlineMinutes: 61}, {maxInvocations: 31}, {review: '@someone run this'}, {objective: 'x\n<!-- y -->'}, {objective: 'ping @someone'}, {protected: ['@team/x']}, {paths: ['-rf']}])
    assert.throws(() => init(bad), undefined, JSON.stringify(bad));
});

test('stale, foreign or unverifiable CI is never success', () => {
  assert.equal(run(withCI(c => { c.runs = []; })).state.status, 'WAITING_FOR_CI');
  assert.equal(run(withCI(c => { c.runs.push({...c.runs[0], id: 999, status: 'in_progress', conclusion: null}); })).state.status, 'WAITING_FOR_CI');
  for (const conclusion of ['failure', 'cancelled', 'skipped', 'neutral']) assert.equal(run(withCI(c => { c.runs[0].conclusion = conclusion; })).action, 'ANALYZE_CI');
  assert.equal(run(withCI(c => { c.jobs[0].conclusion = 'skipped'; })).action, 'ANALYZE_CI');
  for (const mutate of [c => { c.runs[0].head_sha = other; }, c => { c.runs[0].head_repository.id = 1; }, c => { c.jobs.pop(); }, c => { c.jobs[0].run_attempt = 2; },
    c => { c.checkouts['Quality checks'].parents = [other, head]; }]) assert.equal(run(withCI(mutate)).state.status, 'BLOCKED');
});

test('review evidence must be requested, completed, trusted and for this head', () => {
  assert.equal(run({comments: []}).action, 'REQUEST_CODEX');
  for (const comments of [
    [request()], [request(), receipt()], [request(), summary()],
    [request(), summary(other), receipt()], [request(), summary(head, false, 'in_progress'), receipt()],
    [request(), summary(), receipt(other)], [request(), summary(), receipt(head, '05')], [request(), summary(head, true), receipt()],
    [request(), summary(), {...receipt(), user: {...user, id: 5}}], [request(), summary(), {...receipt(), performed_via_github_app: null}],
  ]) assert.equal(run({comments}).state.status, 'WAITING_FOR_CODEX');
  assert.equal(run({comments: [{...request(), user: {id: 5}}, summary(), receipt()]}).action, 'REQUEST_CODEX');
  assert.equal(run({comments: [request(), {...request(), id: 4}]}).state.terminalReason, 'DUPLICATE_REVIEW_REQUEST');
  assert.equal(run({comments: [request(), {...receipt(), body: 'You have reached your Codex usage limit'}]}).state.terminalReason, 'CODEX_USAGE_LIMIT');
  assert.equal(run({...finding, reviews: [{...finding.reviews[0], commit_id: other}]}).state.status, 'WAITING_FOR_CODEX');
});

test('findings need a recorded decision; only confirmed defects open a round', () => {
  const first = run(finding);
  assert.equal(first.action, 'VALIDATE_FINDINGS');
  const decide = c => run(finding, record(first.state, ['finding', '77', c], 1), 2000);
  assert.equal(decide('CONFIRMED_IMPLEMENTATION_DEFECT').action, 'START_ROUND');
  assert.equal(decide('FALSE_POSITIVE').state.status, 'READY_FOR_HUMAN_REVIEW');
  assert.equal(decide('OUT_OF_SCOPE').state.status, 'BLOCKED');
  assert.throws(() => record(record(first.state, ['finding', '77', 'FALSE_POSITIVE'], 1), ['finding', '77', 'OUT_OF_SCOPE'], 2));
  assert.equal(run({...finding, inline: []}).detail.codex.findings[0].id, 'review-9');
});

test('three rounds maximum, each needing a new revision that restarts verification', () => {
  let state = {...init(), status: 'ANALYZING_CI'};
  for (const [i, next] of ['1', '2', '3'].entries()) {
    state = record(state, ['round'], 1);
    assert.equal(state.round, i + 1);
    assert.throws(() => record(state, ['published', head], 1));
    state = record(state, ['published', next.repeat(40)], 1);
    assert.equal(state.status, 'WAITING_FOR_CI');
    state = {...state, status: 'ANALYZING_CI'};
  }
  assert.equal(record(state, ['round'], 1).status, 'EXHAUSTED');
  const spent = {...init(), round: 3, findings: {77: 'CONFIRMED_IMPLEMENTATION_DEFECT'}};
  assert.equal(run(finding, spent).state.status, 'EXHAUSTED');
});

test('deadline, invocation cap and terminal states stop all further work', () => {
  assert.equal(run({}, init(), MAX_MS).state.status, 'TIMED_OUT');
  const published = record(record({...init(), status: 'ANALYZING_CI'}, ['round'], 1), ['published', other], 2);
  assert.equal(published.deadlineAt, MAX_MS);
  let state = init();
  for (let i = 0; i < 30; i++) state = run({comments: [request()]}, state).state;
  assert.deepEqual([state.status, state.invocations], ['TIMED_OUT', 30]);
  const after = tick(state, () => assert.fail('terminal task must not read'), 1);
  assert.equal(after.state, state);
  assert.throws(() => record(state, ['round'], 1));
  assert.equal(record(state, ['loop-cancelled'], 5).loopCancelledAt, 5);
});

test('one monitor, one rerun per revision, read failures stay bounded', () => {
  const looped = record(init(), ['loop', 'abc12345'], 1);
  assert.throws(() => record(looped, ['loop', 'def'], 1));
  const rerun = record({...init(), status: 'ANALYZING_CI'}, ['rerun'], 1);
  assert.throws(() => record({...rerun, status: 'ANALYZING_CI'}, ['rerun'], 1));
  const failed = tick(init(), () => { throw new Error('GitHub read failed'); }, 1);
  assert.deepEqual([failed.action, failed.state.invocations], ['WAIT', 1]);
  const due = {...init(), status: 'REQUESTING_CODEX'};
  assert.match(requestBody(due, 1), new RegExp(`^@codex review[\\s\\S]*${marker(head)}`));
  assert.throws(() => requestBody(due, MAX_MS));
  assert.throws(() => requestBody(init(), 1));
});

test('a review requested before the current CI passed is rejected', () => {
  const late = withCI(c => { c.jobs[0].completed_at = at('15'); });
  assert.equal(run(late).state.terminalReason, 'PREMATURE_REVIEW_REQUEST');
  assert.equal(run(withCI(c => { delete c.jobs[0].completed_at; })).state.status, 'BLOCKED');
});

test('a blocking classification stops even beside a confirmed defect', () => {
  const two = {...finding, inline: [finding.inline[0], {...finding.inline[0], id: 78}]};
  for (const round of [0, 3]) {
    const state = {...init(), round, findings: {77: 'CONFIRMED_IMPLEMENTATION_DEFECT', 78: 'ARCHITECTURE_DECISION_REQUIRED'}};
    assert.equal(run(two, state).state.terminalReason, 'ARCHITECTURE_DECISION_REQUIRED');
  }
});

test('no correction side effect is allowed after the deadline', () => {
  const open = record({...init(), status: 'ANALYZING_CI'}, ['round'], 1);
  assert.equal(record(open, ['gate'], MAX_MS - 1).status, 'CORRECTING');
  assert.equal(record(open, ['gate'], MAX_MS).status, 'TIMED_OUT');
  const late = record(open, ['published', other], MAX_MS);
  assert.deepEqual([late.status, late.head, late.heads], ['TIMED_OUT', head, [head, other]]);
  assert.equal(record({...init(), status: 'ANALYZING_CI'}, ['rerun'], MAX_MS).status, 'TIMED_OUT');
});

function reader(second = {}) {
  const live = snapshot();
  const reads = {};
  const again = key => (reads[key] = (reads[key] ?? 0) + 1) > 1;
  return {
    get(path) {
      if (path === 'user') return {id: ownerId};
      if (path.endsWith('pulls/40')) return again('pr') && second.pr ? {...live.pr, ...second.pr} : live.pr;
      if (path.endsWith('git/ref/heads/dev')) return {object: {sha: again('dev') && second.dev ? second.dev : base}};
      const list = path.match(/actions\/workflows\/(\d+)\/runs/);
      if (list) {
        const runs = live.ci.find(c => c.id === Number(list[1])).runs;
        const found = again(list[1]) && second.run ? [{...runs[0], ...second.run}] : runs;
        return {total_count: found.length, workflow_runs: found};
      }
      const jobs = path.match(/actions\/runs\/(\d+)\/attempts/);
      if (jobs) { const c = live.ci.find(x => x.runs[0].id === Number(jobs[1])); return {total_count: c.jobs.length, jobs: c.jobs}; }
      if (path.includes('git/commits/')) return {parents: [{sha: base}, {sha: head}]};
      if (path.includes('/files')) return live.files;
      if (path.includes('/issues/')) return live.comments;
      return [];
    },
    log: () => '##[group]Run actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803\n[command]/usr/bin/git log -1 --format=%H\n' + merge,
  };
}

test('evidence that moves during collection is not accepted', () => {
  const via = second => tick(init(), s => collect(s, reader(second)), 1000);
  assert.equal(via().state.status, 'READY_FOR_HUMAN_REVIEW');
  for (const second of [{pr: {head: {...snapshot().pr.head, sha: other}}}, {pr: {merged: true}}, {dev: other}, {run: {run_attempt: 2, status: 'in_progress', conclusion: null}}, {run: {id: 500}}]) {
    const out = via(second);
    assert.deepEqual([out.action, out.detail], ['WAIT', 'Evidence changed during read']);
  }
});

test('a collection that crosses the deadline dispatches nothing', () => {
  for (const read of [() => snapshot({comments: []}), () => snapshot(), () => { throw new Error('GitHub read failed'); }]) {
    const out = tick(init(), read, MAX_MS - 1, () => MAX_MS);
    assert.deepEqual([out.action, out.state.status, out.state.terminalReason], ['CANCEL_LOOP', 'TIMED_OUT', 'DEADLINE']);
  }
});

const product = 'apps/next-app/src/app/projects/save-button.tsx';
const productSnapshot = (patch, change = {}) => {
  const s = snapshot({files: [{filename: product, patch}]});
  return {...s, pr: {...s.pr, head: {...s.pr.head, ref: 'feature/save-label'}}, ci: s.ci.filter(c => c.id === workflows[0].id), ...change};
};

test('an authorized product task needs only the workflows its files trigger', () => {
  const state = init({branch: 'feature/save-label', paths: ['apps/next-app/src/app/projects/'], mode: 'STANDARD'});
  const out = tick(state, () => productSnapshot('@@ -1 +1 @@\n-  <button>Save</button>\n+  <button>Save project</button>'), 1000);
  assert.equal(out.state.status, 'READY_FOR_HUMAN_REVIEW');
  assert.equal(out.detail.ci.length, 1);
  // A controller file in the PR makes the controller workflow mandatory again.
  const both = init({paths: [path, 'apps/next-app/src/app/projects/']});
  const files = [{filename: product, patch: '@@\n-a\n+b'}, {filename: path}];
  const pending = snapshot({files, pr: {...snapshot().pr, changed_files: 2}});
  pending.ci[1] = {...pending.ci[1], runs: [], jobs: [], checkouts: {}};
  assert.equal(tick(both, () => pending, 1000).state.status, 'WAITING_FOR_CI');
});

test('a revision whose actual diff needs a stronger mode blocks with an escalation', () => {
  const state = init({branch: 'feature/save-label', paths: ['apps/next-app/src/app/projects/'], mode: 'STANDARD'});
  const out = tick(state, () => productSnapshot("@@ -1 +1 @@\n-  if (member.role === 'OWNER') return true;\n+  if (member.role !== 'VIEWER') return true;"), 1000);
  assert.deepEqual([out.state.status, out.state.terminalReason, out.action], ['BLOCKED', 'ESCALATION_REQUIRED: STRICT', 'CANCEL_LOOP']);
  const protectedFile = tick(init({paths: [path, 'apps/']}), () => snapshot({files: [{filename: 'apps/next-app/src/app/editor/editor.tsx'}]}), 1000);
  assert.equal(protectedFile.state.terminalReason, 'OUT_OF_SCOPE_DIFF');
});

test('task limits can only be lower than the caps and are enforced', () => {
  const s = init({maxRounds: 1, deadlineMinutes: 10, maxInvocations: 2});
  assert.equal(s.deadlineAt, 600000);
  const open = record({...s, status: 'ANALYZING_CI'}, ['round'], 1);
  assert.equal(record({...open, status: 'ANALYZING_CI'}, ['round'], 2).status, 'EXHAUSTED');
  assert.equal(tick({...s, invocations: 1}, () => snapshot({comments: []}), 1000).state.terminalReason, 'INVOCATION_CAP');
  assert.equal(tick(s, () => snapshot({comments: []}), 600000).state.terminalReason, 'DEADLINE');
});

test('the review request carries the task-specific instructions', () => {
  const body = requestBody({...init({objective: 'Rename the save label', review: 'Confirm only literal text changed.'}), status: 'REQUESTING_CODEX'}, 1);
  for (const text of ['Rename the save label', 'Confirm only literal text changed.', '08-adaptive-development-pipeline.spec.md', 'round 0 of 3', 'apps/next-app/src/app/editor/', marker(head)]) assert.ok(body.includes(text), text);
  assert.ok(!body.includes('Unit 07'));
});

test('each path-filtered policy workflow is required exactly when the PR touches its paths', () => {
  const names = files => required(files.map(filename => ({filename}))).map(w => w.path);
  assert.deepEqual(names(['apps/next-app/a.ts']), ['.github/workflows/ci.yml']);
  assert.deepEqual(names(['tools/ai-review/review-policy.mjs']), ['.github/workflows/ci.yml', '.github/workflows/ai-controller.yml', '.github/workflows/ai-review.yml']);
  assert.deepEqual(names(['tools/ai-implementation/x.mjs']), ['.github/workflows/ci.yml', '.github/workflows/ai-implementation.yml']);
  assert.deepEqual(required([{filename: 'docs/a.md', previous_filename: 'tools/ai-controller/a.mjs'}]).length, 2);
});
