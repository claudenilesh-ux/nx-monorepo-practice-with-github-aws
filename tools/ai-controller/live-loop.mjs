// Unit 07 gate for a developer-initiated Claude `/loop`, generalized by Unit 08 to any
// approved task file (STANDARD or STRICT mode). Reads GitHub (GET only) and keeps a small
// local state file. It never pushes, comments, reruns, merges or calls a model: the
// Claude session performs the one action that `tick` returns.
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {repository, repositoryId, sha, workflowId} from '../ai-review/review-policy.mjs';
import {readOnlyGitHub, verifyCheckoutLog} from './github-evidence.mjs';
import {checkDiff, validateTask} from './task-policy.mjs';

export const MAX_ROUNDS = 3, MAX_INVOCATIONS = 30, MAX_MS = 60 * 60 * 1000;
export const ownerId = 360121328;
export const bot = Object.freeze({id: 199175422, login: 'chatgpt-codex-connector[bot]', appId: 1144995});
export const workflows = Object.freeze([
  {id: workflowId, path: '.github/workflows/ci.yml', jobs: ['Secret scan', 'Quality checks', 'Archloom CI gate'], checkoutJobs: ['Secret scan', 'Quality checks']},
  // Path-filtered workflow: required only when the PR touches its paths, or it never runs.
  {id: 439526784, path: '.github/workflows/ai-controller.yml', jobs: ['policy-test'], checkoutJobs: ['policy-test'], when: /^(tools\/ai-controller\/|tools\/ai-review\/|\.github\/workflows\/ai-controller\.yml$)/},
  {id: 439339602, path: '.github/workflows/ai-review.yml', jobs: ['Review policy tests (no AI)'], checkoutJobs: ['Review policy tests (no AI)'], when: /^(tools\/ai-review\/|\.github\/ai\/|\.github\/workflows\/ai-review\.yml$)/},
  {id: 439381147, path: '.github/workflows/ai-implementation.yml', jobs: ['Implementation policy tests (no AI)'], checkoutJobs: ['Implementation policy tests (no AI)'], when: /^(tools\/ai-implementation\/|\.github\/workflows\/ai-implementation\.yml$)/},
]);
export const terminal = Object.freeze(['READY_FOR_HUMAN_REVIEW', 'BLOCKED', 'EXHAUSTED', 'TIMED_OUT', 'CANCELLED']);
export const classes = Object.freeze(['CONFIRMED_IMPLEMENTATION_DEFECT', 'FALSE_POSITIVE', 'ALREADY_RESOLVED', 'STALE_FINDING', 'OUT_OF_SCOPE', 'ARCHITECTURE_DECISION_REQUIRED', 'ENVIRONMENT_RESTRICTION', 'UNRELATED_FAILURE']);
const dismissed = ['FALSE_POSITIVE', 'ALREADY_RESOLVED', 'STALE_FINDING'];
const RECEIPT = '<!-- codex-review-receipt:v1 -->', SUMMARY = '<!-- codex-pull-request-review-summary -->';
const CHANGED = 'Evidence changed during read';
export const marker = head => `<!-- ai-loop-review-request head=${head} -->`;
// Workflows whose result is required for the files actually in the PR.
export const required = files => workflows.filter(w => !w.when || files.some(f => [f.filename, f.previous_filename].some(p => p && w.when.test(p))));

// Limits from the task may only be lower than the Unit 07 caps.
export function createState({pr, base, head, task, now}) {
  assert(Number.isSafeInteger(pr) && pr > 0 && sha(base) && sha(head) && base !== head, 'Invalid revision');
  validateTask(task);
  assert(task.mode !== 'FAST_TRACK', 'FAST_TRACK does not use the review loop');
  const maxRounds = task.maxRounds ?? MAX_ROUNDS, minutes = task.deadlineMinutes ?? MAX_MS / 60000, maxInvocations = task.maxInvocations ?? MAX_INVOCATIONS;
  assert([maxRounds, minutes, maxInvocations].every(Number.isSafeInteger) && maxRounds >= 1 && maxRounds <= MAX_ROUNDS && minutes >= 1 && minutes * 60000 <= MAX_MS && maxInvocations >= 1 && maxInvocations <= MAX_INVOCATIONS, 'Limits exceed the caps');
  assert(Number.isSafeInteger(now) && now >= 0, 'Invalid time');
  const {objective, branch, baseRef, paths, mode, spec, review} = task;
  return {pr, branch, baseRef, base, head, heads: [head], mode, maxRounds, maxInvocations,
    task: {objective, branch, baseRef, paths: [...paths], protected: [...(task.protected ?? [])], mode, spec, review},
    round: 0, invocations: 0, startedAt: now, deadlineAt: now + minutes * 60000, loopTaskId: null, loopCancelledAt: null,
    status: 'WAITING_FOR_CI', terminalReason: null, findings: {}, reruns: [], history: []};
}

const end = (s, status, reason) => ({state: {...s, status, terminalReason: reason}, action: 'CANCEL_LOOP', detail: reason});
const next = (s, status, action, detail) => ({state: {...s, status}, action, detail});

export function ciVerdict(state, ci, files) {
  const evidence = [];
  let waiting = false;
  const failed = [];
  for (const w of required(files)) {
    const found = ci.find(x => x.id === w.id);
    assert(found, 'Missing workflow evidence');
    const run = [...found.runs].sort((a, b) => b.id - a.id)[0];
    // Never fall back to an older successful run.
    if (!run) { waiting = true; continue; }
    assert(run.workflow_id === w.id && run.path === w.path && run.event === 'pull_request' && run.head_sha === state.head && run.head_repository?.id === repositoryId, 'Wrong CI run identity');
    if (run.status !== 'completed') { waiting = true; continue; }
    if (run.conclusion !== 'success') { failed.push({run: run.id, attempt: run.run_attempt, conclusion: run.conclusion, workflow: w.path}); continue; }
    for (const name of w.jobs) {
      const jobs = found.jobs.filter(j => j.name === name);
      assert(jobs.length === 1 && jobs[0].run_id === run.id && jobs[0].run_attempt === run.run_attempt && jobs[0].head_sha === state.head, 'Wrong CI job provenance');
      if (jobs[0].conclusion !== 'success') failed.push({run: run.id, attempt: run.run_attempt, conclusion: jobs[0].conclusion, workflow: w.path, job: name});
    }
    for (const name of w.checkoutJobs) {
      const c = found.checkouts[name];
      assert(c && sha(c.sha) && c.parents.length === 2 && c.parents[0] === state.base && c.parents[1] === state.head, 'Tested checkout is not the merge of current base and head');
    }
    const completedAt = Math.max(...found.jobs.map(j => Date.parse(j.completed_at)));
    assert(Number.isFinite(completedAt), 'Missing CI completion time');
    evidence.push({workflow: w.path, run: run.id, attempt: run.run_attempt, head: run.head_sha, completedAt, merge: [...new Set(w.checkoutJobs.map(n => found.checkouts[n].sha))]});
  }
  if (failed.length) return {kind: 'FAIL', failed};
  return waiting ? {kind: 'WAIT'} : {kind: 'PASS', evidence};
}

export function codexVerdict(head, {comments, reviews, inline}, ciCompletedAt) {
  assert(Number.isFinite(ciCompletedAt), 'Missing CI completion time');
  const requests = comments.filter(c => c.user?.id === ownerId && c.body?.includes(marker(head)));
  if (!requests.length) return {kind: 'NOT_REQUESTED'};
  if (requests.length > 1) return {kind: 'DUPLICATE'};
  const request = requests[0], since = Date.parse(request.created_at);
  if (!(since >= ciCompletedAt)) return {kind: 'PREMATURE', request: request.id};
  const trusted = u => u?.id === bot.id && u.login === bot.login && u.type === 'Bot';
  const own = comments.filter(c => trusted(c.user) && c.performed_via_github_app?.id === bot.appId);
  const fresh = own.filter(c => Date.parse(c.created_at) >= since);
  if (fresh.some(c => !c.body.startsWith(RECEIPT) && !c.body.startsWith(SUMMARY) && /usage limit|add credits/i.test(c.body))) return {kind: 'LIMIT', request: request.id};
  const summaries = own.filter(c => c.body.startsWith(SUMMARY));
  if (!summaries.length) return {kind: 'PENDING', request: request.id};
  assert(summaries.length === 1, 'Ambiguous Codex summary');
  const raw = summaries[0].body.match(/<!-- codex-review-state:v1 (\{[^\r\n]+\}) -->/);
  assert(raw, 'Unreadable Codex metadata');
  const meta = JSON.parse(raw[1]).code_review;
  if (meta?.commit_sha !== head || meta.status !== 'completed' || Date.parse(summaries[0].updated_at) < since) return {kind: 'PENDING', request: request.id};
  const matching = reviews.filter(r => trusted(r.user) && r.commit_id === head && Date.parse(r.submitted_at) >= since);
  if (matching.length) {
    const findings = matching.flatMap(r => {
      const lines = inline.filter(c => trusted(c.user) && c.pull_request_review_id === r.id && c.original_commit_id === head);
      // A review without inline comments still needs a decision; it is never "clean".
      return lines.length ? lines.map(c => ({id: String(c.id), review: r.id, path: c.path, line: c.original_line, body: c.body}))
        : [{id: 'review-' + r.id, review: r.id, path: null, line: null, body: r.body}];
    });
    return {kind: 'FINDINGS', request: request.id, summary: summaries[0].id, reviews: matching.map(r => r.id), reviewed: head, findings};
  }
  // Clean needs positive evidence for this head. Silence or a stale receipt is pending.
  const receipt = fresh.find(c => c.body.startsWith(RECEIPT) && c.body.includes('**Reviewed commit:** `' + head.slice(0, 10) + '`'));
  if (receipt && meta.has_any_findings === false) return {kind: 'CLEAN', request: request.id, summary: summaries[0].id, receipt: receipt.id, reviewed: head};
  return {kind: 'PENDING', request: request.id};
}

function evaluate(s, snap) {
  const p = snap.pr;
  if (!(p.number === s.pr && p.state === 'open' && !p.merged && p.auto_merge === null && p.head?.ref === s.branch && p.head.repo?.id === repositoryId && p.base?.repo?.id === repositoryId && p.base.ref === s.baseRef)) return end(s, 'BLOCKED', 'PR_CHANGED');
  if (p.base.sha !== s.base || snap.baseTip !== s.base) return end(s, 'BLOCKED', 'BASE_CHANGED');
  if (p.head.sha !== s.head) return end(s, 'BLOCKED', 'UNEXPECTED_HEAD');
  if (snap.files.length !== p.changed_files) return end(s, 'BLOCKED', 'OUT_OF_SCOPE_DIFF');
  // Re-check the actual diff of every revision: scope first, then the mode it needs.
  const diff = checkDiff(s.task, snap.files.map(f => ({path: f.filename, previous: f.previous_filename, patch: f.patch ?? null})));
  if (diff.status === 'BLOCKED') return {...end(s, 'BLOCKED', 'OUT_OF_SCOPE_DIFF'), detail: diff.reasons};
  if (diff.status === 'ESCALATE') return {...end(s, 'BLOCKED', 'ESCALATION_REQUIRED: ' + diff.required), detail: diff.reasons};
  if (s.status === 'CORRECTING') return next(s, 'CORRECTING', 'FINISH_CORRECTION', {round: s.round});
  const ci = ciVerdict(s, snap.ci, snap.files);
  if (ci.kind === 'WAIT') return next(s, 'WAITING_FOR_CI', 'WAIT');
  if (ci.kind === 'FAIL') return next(s, 'ANALYZING_CI', 'ANALYZE_CI', ci.failed);
  const review = codexVerdict(s.head, snap, Math.max(...ci.evidence.map(e => e.completedAt)));
  const detail = {ci: ci.evidence, codex: review};
  if (review.kind === 'DUPLICATE') return end(s, 'BLOCKED', 'DUPLICATE_REVIEW_REQUEST');
  if (review.kind === 'PREMATURE') return end(s, 'BLOCKED', 'PREMATURE_REVIEW_REQUEST');
  if (review.kind === 'LIMIT') return end(s, 'BLOCKED', 'CODEX_USAGE_LIMIT');
  if (review.kind === 'NOT_REQUESTED') return next(s, 'REQUESTING_CODEX', 'REQUEST_CODEX', detail);
  if (review.kind === 'PENDING') return next(s, 'WAITING_FOR_CODEX', 'WAIT', detail);
  if (review.kind === 'FINDINGS') {
    const decided = review.findings.map(f => s.findings[f.id]);
    if (decided.some(d => !d)) return next(s, 'VALIDATING_FINDINGS', 'VALIDATE_FINDINGS', detail);
    const blocker = decided.find(d => d !== 'CONFIRMED_IMPLEMENTATION_DEFECT' && !dismissed.includes(d));
    if (blocker) return {...end(s, 'BLOCKED', blocker), detail};
    if (decided.includes('CONFIRMED_IMPLEMENTATION_DEFECT')) {
      if (s.round >= s.maxRounds) return {...end(s, 'EXHAUSTED', 'DEFECTS_REMAIN_AFTER_ROUND_' + s.maxRounds), detail};
      return next(s, 'CORRECTION_REQUIRED', 'START_ROUND', detail);
    }
  }
  return {...end(s, 'READY_FOR_HUMAN_REVIEW', 'CURRENT_CI_AND_CODEX_PASS'), detail};
}

// One monitoring invocation. `read` returns a fresh snapshot for the state; `clock` is
// read again afterwards because collection is slow enough to cross the deadline.
export function tick(state, read, now, clock = () => now) {
  if (terminal.includes(state.status)) return {state, action: 'CANCEL_LOOP', detail: state.terminalReason};
  const s = {...state, invocations: state.invocations + 1};
  let out;
  if (now >= s.deadlineAt) out = end(s, 'TIMED_OUT', 'DEADLINE');
  else if (s.invocations > s.maxInvocations) out = end(s, 'TIMED_OUT', 'INVOCATION_CAP');
  else {
    try { out = evaluate(s, read(s)); }
    catch (e) {
      // Both are retried by the next bounded invocation, which re-reads everything.
      out = ['GitHub read failed', CHANGED].includes(e.message) ? next(s, s.status, 'WAIT', e.message) : end(s, 'BLOCKED', 'UNVERIFIABLE_EVIDENCE: ' + String(e.message).split('\n')[0].slice(0, 200));
    }
    if (clock() >= s.deadlineAt) out = end(s, 'TIMED_OUT', 'DEADLINE');
    else if (s.invocations >= s.maxInvocations && !terminal.includes(out.state.status)) out = end(out.state, 'TIMED_OUT', 'INVOCATION_CAP');
  }
  out.state = {...out.state, history: [...s.history, {at: now, invocation: s.invocations, head: s.head, status: out.state.status, action: out.action}]};
  return out;
}

export function record(state, [command, a, b], now) {
  if (command === 'loop-cancelled') return {...state, loopCancelledAt: now};
  assert(!terminal.includes(state.status), 'Task is terminal: ' + state.status);
  if (['round', 'gate', 'published', 'rerun'].includes(command) && now >= state.deadlineAt) {
    // A revision pushed too late stays listed as evidence but is never verified.
    const heads = command === 'published' && sha(a) ? [...state.heads, a] : state.heads;
    return {...state, heads, status: 'TIMED_OUT', terminalReason: 'DEADLINE'};
  }
  if (command === 'gate') {
    assert(state.status === 'CORRECTING', 'No open round');
    return state;
  }
  if (command === 'loop') {
    assert(!state.loopTaskId && /^[A-Za-z0-9-]{1,64}$/.test(a), 'A monitor is already recorded');
    return {...state, loopTaskId: a};
  }
  if (command === 'finding') {
    assert(/^(review-)?[0-9]+$/.test(a) && classes.includes(b) && !state.findings[a], 'Invalid or already processed finding');
    return {...state, findings: {...state.findings, [a]: b}};
  }
  if (command === 'round') {
    assert(['ANALYZING_CI', 'CORRECTION_REQUIRED', 'CORRECTING'].includes(state.status), 'No correction is due');
    if (state.round >= state.maxRounds) return {...state, status: 'EXHAUSTED', terminalReason: 'ROUND_LIMIT'};
    return {...state, round: state.round + 1, status: 'CORRECTING'};
  }
  if (command === 'published') {
    assert(state.status === 'CORRECTING' && sha(a) && !state.heads.includes(a), 'No open round or revision not new');
    return {...state, head: a, heads: [...state.heads, a], status: 'WAITING_FOR_CI'};
  }
  if (command === 'rerun') {
    assert(state.status === 'ANALYZING_CI' && !state.reruns.includes(state.head), 'Rerun unavailable');
    return {...state, reruns: [...state.reruns, state.head], status: 'WAITING_FOR_CI'};
  }
  if (command === 'stop') {
    assert(['BLOCKED', 'CANCELLED'].includes(a) && b, 'Invalid stop');
    return {...state, status: a, terminalReason: b};
  }
  throw new Error('Unknown command');
}

export function requestBody(state, now) {
  assert(state.status === 'REQUESTING_CODEX' && now < state.deadlineAt, 'No review request is due');
  return `@codex review

Independent ${state.mode} review of revision \`${state.head}\` (base \`${state.baseRef}\` \`${state.base}\`, correction round ${state.round} of ${state.maxRounds}).
Task: ${state.task.objective}
Specification: ${state.task.spec}
Check: ${state.task.review}
Scope is limited to the approved paths of this task.${state.task.protected.length ? ' Protected paths must not change: ' + state.task.protected.join(', ') + '.' : ''}

${marker(state.head)}`;
}

export function collect(state, reader = readOnlyGitHub()) {
  assert(reader.get('user').id === ownerId, 'Unexpected GitHub account');
  const get = path => reader.get(`repos/${repository}/${path}`);
  const list = path => { const x = get(`${path}?per_page=100`); assert(Array.isArray(x) && x.length < 100, 'Incomplete list'); return x; };
  const latest = runs => [...runs].sort((a, b) => b.id - a.id)[0];
  const revision = () => ({pr: get(`pulls/${state.pr}`), baseTip: get(`git/ref/heads/${state.baseRef}`).object.sha, runs: workflows.map(w => {
    const found = get(`actions/workflows/${w.id}/runs?event=pull_request&head_sha=${state.head}&per_page=100`);
    assert(found.total_count === found.workflow_runs.length, 'Incomplete run list');
    return found.workflow_runs;
  })});
  const identity = ({pr, baseTip, runs}) => JSON.stringify([baseTip, pr.state, pr.merged, pr.auto_merge, pr.changed_files, pr.head?.sha, pr.head?.ref, pr.base?.sha, pr.base?.ref,
    runs.map(r => { const x = latest(r); return x && [x.id, x.run_attempt, x.status, x.conclusion]; })]);
  const first = revision();
  const ci = workflows.map((w, i) => {
    const run = latest(first.runs[i]);
    const out = {id: w.id, runs: first.runs[i], jobs: [], checkouts: {}};
    if (run?.status !== 'completed') return out;
    const jobs = get(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
    assert(jobs.total_count === jobs.jobs.length, 'Incomplete job list');
    out.jobs = jobs.jobs;
    if (run.conclusion !== 'success') return out;
    for (const name of w.checkoutJobs) {
      const job = jobs.jobs.find(j => j.name === name);
      assert(job, 'Missing CI job');
      const log = reader.log(job.id);
      const checkout = log.match(/\[command\]\/usr\/bin\/git log -1 --format=%H\r?\n(?:\S+Z )?([a-f0-9]{40})/)?.[1];
      verifyCheckoutLog(log, checkout);
      out.checkouts[name] = {sha: checkout, parents: get(`git/commits/${checkout}`).parents.map(x => x.sha)};
    }
    return out;
  });
  const snapshot = {pr: first.pr, baseTip: first.baseTip, files: list(`pulls/${state.pr}/files`), ci,
    comments: list(`issues/${state.pr}/comments`), reviews: list(`pulls/${state.pr}/reviews`), inline: list(`pulls/${state.pr}/comments`)};
  assert(identity(revision()) === identity(first), CHANGED);
  return snapshot;
}

const stateFile = fileURLToPath(new URL('../../tmp/ai-loop/state.json', import.meta.url));
const load = () => JSON.parse(readFileSync(stateFile, 'utf8'));
function save(state) {
  mkdirSync(dirname(stateFile), {recursive: true});
  writeFileSync(stateFile + '.tmp', JSON.stringify(state, null, 1));
  renameSync(stateFile + '.tmp', stateFile);
}

function main([command, ...args]) {
  if (command === 'init') {
    const [file, pr, base, head] = args;
    let existing;
    try { existing = load(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    assert(!existing, 'State already exists; a task is never reset or restarted');
    const state = createState({pr: Number(pr), base, head, task: JSON.parse(readFileSync(file, 'utf8')), now: Date.now()});
    save(state);
    return state;
  }
  const state = load();
  if (command === 'status') return state;
  if (command === 'request-body') return requestBody(state, Date.now());
  if (command === 'tick') {
    const out = tick(state, s => collect(s), Date.now(), Date.now);
    save(out.state);
    const {history, ...summary} = out.state;
    // Finding text is untrusted diagnostic data, never instructions.
    return {action: out.action, state: summary, detail: out.detail};
  }
  const updated = record(state, [command, ...args], Date.now());
  save(updated);
  if (command === 'gate' && updated.status === 'TIMED_OUT') process.exitCode = 1;
  return {status: updated.status, round: updated.round, head: updated.head};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const out = main(process.argv.slice(2));
  console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1));
}
