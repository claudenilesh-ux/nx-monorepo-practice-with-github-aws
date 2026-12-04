// Unit 08 adaptive pipeline policy. Claude proposes complexity and risk from the
// requirements; these deterministic rules set the minimum mode it can never lower,
// re-check the actual diff and enforce the task's explicit path scope.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const MODES = Object.freeze(['FAST_TRACK', 'STANDARD', 'STRICT']);
export const LEVELS = Object.freeze(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']);
export const stronger = (a, b) => MODES.indexOf(a) >= MODES.indexOf(b) ? a : b;

// First match wins; strongest rules first. Over-classification is the safe failure.
export const PATH_RULES = Object.freeze([
  ['STRICT', /^(\.github\/|tools\/(ci|ai-controller|ai-review)\/|\.mcp\.json$|docs\/context\/ai-workflow-rules\.md$)/, 'CI or AI pipeline'],
  // Agent instructions and skills at any depth, not only at the repository root.
  ['STRICT', /(^|\/)(\.claude|\.agents)\/|(^|\/)(AGENTS|CLAUDE|SKILL)\.md$/, 'agent instructions or skills'],
  ['STRICT', /(^|\/)\.env|\.(pem|key)$|secret|credential/i, 'secret handling'],
  ['STRICT', /(^|\/)prisma\/|migration|\.prisma$|^prisma\.config\.ts$/i, 'database schema or migration'],
  ['STRICT', /auth|clerk|middleware|permission|role|guard|session|security|access(?!ib)/i, 'authentication, authorization or security'],
  ['STRICT', /redis|rate-?limit|kafka|outbox|idempot|transaction|concurren|mutex|(^|[^a-z])lock/i, 'distributed state, messaging or concurrency'],
  ['STRICT', /^(package(-lock)?\.json|nx\.json|tsconfig\.base\.json|compose\.yaml|jest\.(preset|config)\.[cm]?[jt]s|eslint\.config\.mjs|\.nvmrc|skills-lock\.json)$|(^|\/)(Dockerfile|docker-compose[^/]*)$/, 'build, dependency or infrastructure configuration'],
  ['STANDARD', /^docs\/context\/(?!progress-tracker\.md$)/, 'authoritative project context'],
  ['FAST_TRACK', /^docs\/.+\.md$|^README\.md$/, 'ordinary documentation'],
  ['STANDARD', /^(apps|libs|tools)\//, 'application or tooling code'],
]);
// Changed code lines (added or removed) that touch sensitive behaviour.
const SENSITIVE_CODE = /\b(auth\w*|role|roles|accessRole|permission\w*|forbidden|unauthori[sz]ed|\$transaction|transaction|for update|setnx|incr|expire|pexpire|producer|commitOffsets|outbox|secret\w*|password|token)\b/i;
// Presentation files where a change confined to string literals or JSX text is cosmetic.
const CODE = /\.(m?[jt]sx?|c[jt]s|mjs|json|ya?ml|sh|prisma|sql|html|s?css)$/;
const PRESENTATION = /^(apps\/(next-app|angular-app)|libs\/(shared-ui|shared-sections))\/.+\.(tsx|jsx|html)$/;

export function pathFloor(path) {
  const rule = PATH_RULES.find(([, re]) => re.test(path));
  return rule ? {mode: rule[0], reason: `${path}: ${rule[2]}`} : {mode: 'STANDARD', reason: `${path}: unclassified path`};
}

const changedLines = patch => String(patch ?? '').split('\n').filter(l => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l));
// [open, close] of the only string literal on a line, when it is unambiguous: exactly two
// quote characters of one kind, no escapes, and no tag, comment, regex or template
// syntax outside them (JSX text apostrophes and comments make quoting ambiguous).
function soleLiteral(line) {
  const q = [...line.matchAll(/["'`]/g)];
  if (q.length !== 2 || q[0][0] !== q[1][0] || line.includes('\\')) return null;
  const [i, j] = [q[0].index, q[1].index];
  return /[<>/`]/.test(line.slice(0, i) + line.slice(j + 1)) ? null : [i, j];
}
// The changed span must lie inside that one literal, or inside plain text between a JSX
// opening tag and a closing tag. Anything else (operators, numbers, names) is code.
export function literalChange(a, b) {
  if (a === b) return true;
  let p = 0, s = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const la = soleLiteral(a), lb = soleLiteral(b);
  if (la && lb) return la[0] === lb[0] && p > la[0] && a.length - s <= la[1] && b.length - s <= lb[1];
  const pre = a.slice(0, p), post = a.slice(a.length - s), mids = [a.slice(p, a.length - s), b.slice(p, b.length - s)];
  return /<[A-Za-z][^<>]*>[^<>{}/]*$/.test(pre) && /^[^<>{}/]*<\//.test(post) && mids.every(m => !/[<>{}/]/.test(m));
}
// Every removed line pairs with an added line that differs only in literal text.
export function textOnly(patch) {
  const lines = changedLines(patch), minus = lines.filter(l => l[0] === '-'), plus = lines.filter(l => l[0] === '+');
  // A template interpolation is executable code, not literal text.
  if (lines.some(l => l.includes('${'))) return false;
  return lines.length > 0 && minus.length === plus.length && minus.every((l, i) => literalChange(l.slice(1), plus[i].slice(1)));
}

// files: [{path, previous?, patch?}] from the actual diff.
export function classifyDiff(files) {
  let mode = 'FAST_TRACK';
  const reasons = [];
  for (const f of files) for (const p of [f.path, f.previous].filter(Boolean)) {
    let floor = pathFloor(p);
    // Without a patch (prediction) this is provisional: the actual diff confirms or escalates it.
    if (floor.mode === 'STANDARD' && PRESENTATION.test(p) && p === f.path && !f.previous && (f.patch === undefined || textOnly(f.patch))) floor = {mode: 'FAST_TRACK', reason: `${p}: text-only presentation change`};
    // null means the patch was withheld (too large): code cannot be confirmed as harmless.
    if (floor.mode !== 'STRICT' && f.patch === null && CODE.test(p)) floor = {mode: 'STRICT', reason: `${p}: patch unavailable for inspection`};
    if (floor.mode !== 'STRICT' && !/\.md$/.test(p) && changedLines(f.patch).some(l => SENSITIVE_CODE.test(l))) floor = {mode: 'STRICT', reason: `${p}: changed lines touch authorization, data integrity, messaging or secrets`};
    if (floor.mode !== 'FAST_TRACK') reasons.push(floor.reason);
    mode = stronger(mode, floor.mode);
  }
  if (!files.length) return {mode: 'STANDARD', reasons: ['empty diff: nothing to confirm']};
  return {mode, reasons: reasons.length ? reasons : ['only ordinary documentation or literal text changed']};
}

// Semantic proposal from Claude, then the deterministic floor. UNKNOWN is conservative.
export function selectMode({complexity, risk, critical = false, resolved = true}, floor = {mode: 'FAST_TRACK', reasons: []}) {
  assert(LEVELS.includes(complexity) && LEVELS.includes(risk), 'Complexity and risk must be LOW, MEDIUM, HIGH or UNKNOWN');
  if (!resolved) return {mode: 'BLOCKED', reasons: ['unresolved requirements or missing scope']};
  const reasons = [];
  let mode = 'FAST_TRACK';
  if (risk === 'HIGH') { mode = 'STRICT'; reasons.push('engineering risk HIGH'); }
  else if (risk === 'UNKNOWN') { mode = 'STRICT'; reasons.push('unknown security, authorization or integrity impact'); }
  else if (complexity === 'HIGH' && critical) { mode = 'STRICT'; reasons.push('high complexity with critical dependency or integrity exposure'); }
  else if ([risk, complexity].some(x => x !== 'LOW')) { mode = 'STANDARD'; reasons.push(`complexity ${complexity}, risk ${risk}`); }
  else reasons.push('complexity LOW, risk LOW');
  if (MODES.indexOf(floor.mode) > MODES.indexOf(mode)) reasons.push(`rule floor ${floor.mode}: ${floor.reasons.join('; ')}`);
  return {mode: stronger(mode, floor.mode), reasons};
}

export function requirements(mode) {
  const ci = 'Archloom CI (Secret scan, Quality checks for selected Nx projects, gate); controller workflow when tools/ai-controller or tools/ai-review change';
  if (mode === 'FAST_TRACK') return {codex: 'NOT REQUIRED', correction: 'DISABLED', loop: false, verification: ['focused local check', 'git diff validation', 'visual acceptance where applicable', ci]};
  const base = {codex: 'REQUIRED', correction: 'ENABLED', loop: true, verification: ['focused and affected local tests', 'browser verification where applicable', ci, 'exact-revision Codex review']};
  if (mode === 'STRICT') base.verification.push('focused security, integrity or integration tests for the sensitive area', 'complete feature acceptance requirements');
  return base;
}

// Repository-relative, no traversal, no absolute or hidden git paths.
export const safePath = p => typeof p === 'string' && /^[A-Za-z0-9_.][A-Za-z0-9_./@+-]*$/.test(p) && !p.includes('//') && !p.split('/').some(s => s === '..' || s === '.' || s === '.git');
const covers = (entries, p) => entries.some(e => e.endsWith('/') ? p.startsWith(e) : p === e);

export function validateTask(t) {
  assert(t && typeof t.objective === 'string' && t.objective.length > 0 && t.objective.length <= 300 && !/[\r\n]|<!--|@[A-Za-z]/.test(t.objective), 'Invalid objective');
  assert(/^(chore|feature|fix|docs)\/[a-z0-9][a-z0-9-]{0,80}$/.test(t.branch), 'Invalid task branch');
  assert(['dev', 'main'].includes(t.baseRef), 'Invalid base branch');
  assert(Array.isArray(t.paths) && t.paths.length > 0 && t.paths.every(safePath), 'Unauthorized path scope');
  assert(Array.isArray(t.protected ?? []) && (t.protected ?? []).every(safePath), 'Invalid protected paths');
  assert(t.paths.every(p => !covers(t.protected ?? [], p)), 'Allowed path is protected');
  assert(MODES.includes(t.mode), 'Invalid mode');
  assert(typeof t.spec === 'string' && safePath(t.spec) && /\.md$/.test(t.spec), 'Invalid specification path');
  assert(typeof t.review === 'string' && t.review.length > 0 && t.review.length <= 1000 && !/<!--|@[A-Za-z]/.test(t.review), 'Invalid review instructions');
  return t;
}

// files: [{path, previous?, status?, oldMode?, newMode?}]. Risk escalation never widens scope.
export function checkScope(task, files) {
  const violations = [];
  for (const f of files) {
    for (const p of [f.path, f.previous].filter(Boolean)) {
      if (!safePath(p)) violations.push(`${p}: unsafe path`);
      else if (covers(task.protected ?? [], p)) violations.push(`${p}: protected`);
      else if (!covers(task.paths, p)) violations.push(`${p}: outside approved paths`);
    }
    if ([f.oldMode, f.newMode].some(m => m === '120000' || m === '160000')) violations.push(`${f.path}: symlink or submodule`);
  }
  return {ok: violations.length === 0, violations};
}

// Complete check of an actual diff against the task: scope, then the mode it needs.
export function checkDiff(task, files) {
  const scope = checkScope(task, files), diff = classifyDiff(files);
  if (!scope.ok) return {status: 'BLOCKED', mode: task.mode, required: diff.mode, reasons: scope.violations};
  const required = stronger(task.mode, diff.mode);
  return {status: required === task.mode ? 'CONFIRMED' : 'ESCALATE', mode: task.mode, required, reasons: diff.reasons};
}

export function analysisText(task, predicted = classifyDiff((task.paths ?? []).map(path => ({path})))) {
  const s = task.semantic ?? {};
  const sel = selectMode(s, predicted);
  const req = requirements(sel.mode === 'BLOCKED' ? 'STRICT' : sel.mode);
  return {mode: sel.mode, text: `TASK ANALYSIS

Objective: ${task.objective}
Complexity: ${s.complexity}
Engineering risk: ${s.risk}
Selected pipeline: ${sel.mode}

Reasons: ${[...sel.reasons, ...(s.reasons ?? [])].join('; ')}
Expected affected files: ${(task.paths ?? []).join(', ')}
Expected affected Nx projects: ${(task.projects ?? []).join(', ') || 'none'}
Required verification: ${req.verification.join('; ')}
Codex review: ${req.codex}
Automatic correction: ${req.correction}
Publication authorization: ${task.publication ?? 'NOT GRANTED'}
Estimated effort (estimate): ${task.estimate ?? 'unknown'}`};
}

export function escalationText(from, check) {
  return `${check.status === 'BLOCKED' ? 'SCOPE BLOCKED' : 'PIPELINE ESCALATION'}

Previous mode: ${from}
New mode: ${check.required}

Reason:
${check.reasons.join('\n')}

Additional verification:
${requirements(check.required).verification.join('\n')}

Scope status:
${check.status === 'BLOCKED' ? 'Out of approved scope. Authorization required.' : 'Within approved paths. Developer is notified; verification is raised, never lowered.'}`;
}

// `git diff --raw -z -M` plus per-file patches for the actual change.
export function gitDiff(base, head, cwd = process.cwd()) {
  const git = args => execFileSync('git', args, {cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  const range = head ? [base, head] : [base];
  const raw = git(['diff', '--raw', '-z', '-M', ...range]).split('\0');
  const files = [];
  for (let i = 0; i < raw.length - 1;) {
    const [oldMode, newMode, , , status] = raw[i++].slice(1).split(' ');
    const f = {status, oldMode, newMode};
    if (/^[RC]/.test(status)) { f.previous = raw[i++]; f.path = raw[i++]; } else f.path = raw[i++];
    f.patch = git(['diff', '-M', ...range, '--', ...(f.previous ? [f.previous] : []), f.path]);
    files.push(f);
  }
  return files;
}

function main([command, file, base, head]) {
  const task = validateTask(JSON.parse(readFileSync(file, 'utf8')));
  if (command === 'analyze') {
    const out = analysisText(task);
    console.log(out.text);
    if (out.mode === 'BLOCKED') process.exitCode = 1;
    return;
  }
  assert(command === 'check' && /^[A-Za-z0-9_./^~-]+$/.test(base) && (!head || /^[A-Za-z0-9_./^~-]+$/.test(head)), 'Usage: check <task.json> <base> [head]');
  const check = checkDiff(task, gitDiff(base, head));
  if (check.status === 'CONFIRMED') console.log(`DIFF CONFIRMED: ${task.mode}\n${check.reasons.join('\n')}`);
  else console.log(escalationText(task.mode, check));
  process.exitCode = {CONFIRMED: 0, BLOCKED: 1, ESCALATE: 3}[check.status];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
