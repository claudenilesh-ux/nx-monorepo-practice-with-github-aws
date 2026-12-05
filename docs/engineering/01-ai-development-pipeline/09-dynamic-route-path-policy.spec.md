# Unit 09 — Dynamic route segments and literal Git paths in the task path policy

Status: DRAFT for technical review and developer approval. Not implemented.
Baseline: `dev` at `02bca5070c7689dacc7d19f51cb6e230e3b04df3` (remote head on 2026-12-05). Re-resolve the remote head when creating the branch; if `tools/ai-controller/`, `.claude/skills/ai-review-loop/` or `docs/context/ai-workflow-rules.md` changed since this revision, re-check this specification first.
Branch: `fix/task-policy-dynamic-segments` from the latest `dev`. Pull request target: `dev`. Separate from any UI V2 branch.
Mode: STRICT. Complexity LOW, engineering risk HIGH: this is the publication scope boundary.

## 1. Problem

1. `safePath` (`tools/ai-controller/task-policy.mjs:81`) rejects `[` and `]`. Next.js requires them for dynamic route folders, so a file such as `apps/next-app/src/app/ui-v2/editor/[projectId]/page.tsx` is reported `SCOPE BLOCKED: unsafe path`.
2. `gitDiff` (same file, line 166) passes file names to `git diff ... -- <path>`. Git reads pathspecs as globs by default, so `[projectId]` also matches a sibling folder named with any one of those characters, for example `p/`. The same applies to `git add`. Allowing brackets without literal pathspecs would let a command for one authorized file read or stage an unauthorized one.

Both must be fixed in the same change.

## 2. Requirements

| ID | Requirement |
|---|---|
| R1 | A path segment that is exactly a bracketed identifier, `[A-Za-z_][A-Za-z0-9_]*` between one `[` and one `]`, is accepted |
| R2 | Every previously accepted path stays accepted, and no other new form is accepted |
| R3 | Malformed or partial brackets, catch-all and optional catch-all segments, wildcard and magic syntax, traversal, absolute paths, `.git` segments, empty segments and other characters stay rejected |
| R4 | Explicit authorized-path matching, protected paths, rename checks, symlink and submodule restrictions are unchanged and literal |
| R5 | Every pathspec used by `gitDiff` is literal; the documented staging command is literal |
| R6 | Adaptive classification and STRICT verification are unchanged |

No manual bypass, no wildcard support, no unrestricted path expansion, no new dependency.

## 3. Exact change

### 3.1 `tools/ai-controller/task-policy.mjs`

```diff
 // Repository-relative, no traversal, no absolute or hidden git paths.
-export const safePath = p => typeof p === 'string' && /^[A-Za-z0-9_.][A-Za-z0-9_./@+-]*$/.test(p) && !p.includes('//') && !p.split('/').some(s => s === '..' || s === '.' || s === '.git');
+const plainPath = p => /^[A-Za-z0-9_.][A-Za-z0-9_./@+-]*$/.test(p) && !p.includes('//') && !p.split('/').some(s => s === '..' || s === '.' || s === '.git');
+// A complete Next.js dynamic segment such as [projectId]. Catch-all, optional and partial brackets stay unsafe.
+const DYNAMIC_SEGMENT = /^\[[A-Za-z_][A-Za-z0-9_]*\]$/;
+export const safePath = p => typeof p === 'string' && plainPath(p.split('/').map(s => DYNAMIC_SEGMENT.test(s) ? '_' : s).join('/'));
 const covers = (entries, p) => entries.some(e => e.endsWith('/') ? p.startsWith(e) : p === e);
```

```diff
 export function gitDiff(base, head, cwd = process.cwd()) {
-  const git = args => execFileSync('git', args, {cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
+  // Literal pathspecs: a file name such as [projectId] must never be read as a glob.
+  const git = args => execFileSync('git', ['--literal-pathspecs', ...args], {cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
```

A path without brackets is not altered by the substitution, so existing behaviour is preserved by construction. If `GIT_GLOB_PATHSPECS` or `GIT_ICASE_PATHSPECS` is set in the environment, Git refuses to combine it with `--literal-pathspecs` and `gitDiff` throws, which fails closed (observed with git 2.52.0).

### 3.2 `.claude/skills/ai-review-loop/SKILL.md`, "Correct", step 4

Replace the opening sentence `Stage explicit paths only; read `git diff --cached`.` with:

> Stage explicit paths only, with `git --literal-pathspecs add -- <paths>` (a name such as `[projectId]` is otherwise a glob); read `git diff --cached` and check that `git diff --cached --name-only` lists only approved paths.

The rest of the step is unchanged.

### 3.3 `docs/context/ai-workflow-rules.md`, "Publication safety"

Add after the first sentence of the paragraph:

> Stage files with `git --literal-pathspecs add -- <paths>` and compare `git diff --cached --name-only` with the approved list.

## 4. Affected files

| File | Change |
|---|---|
| `tools/ai-controller/task-policy.mjs` | Section 3.1 |
| `tools/ai-controller/task-policy.test.mjs` | Append the tests in section 7 (imports may be merged into the header) |
| `.claude/skills/ai-review-loop/SKILL.md` | Section 3.2 |
| `docs/context/ai-workflow-rules.md` | Section 3.3 |
| `docs/engineering/01-ai-development-pipeline/09-dynamic-route-path-policy.spec.md` | This specification, published before implementation and not edited by the implementer |
| `docs/engineering/01-ai-development-pipeline/09-dynamic-route-path-policy.report.md` | New implementation report |
| `docs/engineering/01-ai-development-pipeline/overview.md` | One sequence entry for Unit 09 |
| `docs/context/progress-tracker.md` | Unit 09 row |

Nothing else. In particular no change to `controller.mjs`, `live-loop.mjs`, `tools/ci/`, `tools/ai-review/`, `tools/ai-implementation/`, `.github/`, `apps/`, `libs/` or package files.

## 5. Downstream path consumers (traced on the baseline revision)

| Consumer | Path handling | Action |
|---|---|---|
| `task-policy.mjs:84-95` `validateTask`: `paths`, `protected`, `spec` | `safePath` (lines 88, 89, 92); allowed/protected overlap via `covers` (line 90) | Covered by 3.1; `spec` still requires `.md` |
| `task-policy.mjs:82` `covers` | Exact string, or `startsWith` for entries ending `/` | Literal; unchanged |
| `task-policy.mjs:98-109` `checkScope`: `path`, `previous`, modes `120000`/`160000` | `safePath`, `covers` | Literal; unchanged |
| `task-policy.mjs:14-55` `PATH_RULES`, `pathFloor`, `classifyDiff` | Fixed regular expressions tested against the path; the path never becomes a pattern | Unchanged; test U7 |
| `task-policy.mjs:160` `git diff --raw -z -M <range>` | No pathspec; NUL-separated names | Unchanged apart from the shared literal flag |
| `task-policy.mjs:166` `git diff -M <range> -- <previous> <path>` | **Pathspec, glob by default** | Fixed by 3.1; tests U8, U9 |
| `task-policy.mjs:172-185` `main`: `<base>`, `<head>` | Revision arguments with their own character check; brackets rejected | Unchanged |
| `.claude/skills/ai-review-loop/SKILL.md:46` staging in the correction loop | **Agent-run `git add`, glob by default** | Fixed by 3.2; test U10 |
| Manual publication staging (`ai-workflow-rules.md`, "Publication safety") | **Operator or agent `git add`, glob by default** | Fixed by 3.3 |
| `live-loop.mjs:35`, `:121` `validateTask`, `checkDiff` on GitHub API file names | In-memory, literal; no Git or shell call on the names | Unchanged |
| `live-loop.mjs` `required()` workflow selection | Fixed regular expressions on file names | Unchanged |
| `tools/ci/verify.sh:38` | Runs the policy tests | Unchanged |
| `tools/ci/select-projects.mjs:29` `git diff --name-only --no-renames` | No pathspec; names matched by regex and `startsWith` | Unchanged |
| `tools/ai-review/preflight.mjs:35-47` `rev-parse`/`show` `<rev>:<path>`, `diff <base> <merge>` | Tree lookup, not a pathspec; diff has no pathspec | Unchanged |
| `tools/ai-implementation/preflight.mjs:13-15` `show <rev>:<path>`, `diff --name-status -z` | Tree lookup; diff has no pathspec | Unchanged |
| `.github/workflows/ci.yml:105` `git diff --exit-code -- package-lock.json package.json` | Fixed literal names | Unchanged |
| `controller.mjs:15,22,77` separate `safePath` for the synthetic correction controller; not imported by `live-loop.mjs` | Still rejects brackets, the stricter outcome | Out of scope; unchanged |
| Specification-path expressions in `review-policy.mjs:9`, `implementation-policy.mjs:10`, `github-evidence.mjs:53` | Specification files only | Out of scope; unchanged |

The implementer repeats this search on the actual branch base and stops for review if a new path consumer exists.

## 6. Protected-path and authorization rules

- A bracketed file is authorized only by its exact name or by an explicitly listed parent directory ending `/`.
- Authorizing `[projectId]/page.tsx` never authorizes a sibling such as `p/page.tsx`.
- A protected bracketed file or directory blocks the file, including as the `previous` side of a rename.
- A task whose allowed path is covered by a protected entry is rejected.
- Symlink and submodule modes stay blocked.

## 7. Regression tests

Append to `tools/ai-controller/task-policy.test.mjs`:

```js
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
```

| Test | Covers |
|---|---|
| U1 | Existing accepted paths (R2) |
| U2 | Valid dynamic segments (R1) |
| U3 | Rejected forms in `safePath`, `validateTask`, `checkScope` (R3) |
| U4 | Explicit, literal authorization (R4) |
| U5 | Protected files and directories (R4) |
| U6 | Renames, symlinks, submodules (R4) |
| U7 | Classification (R6) |
| U8 | Literal `gitDiff`, working tree and committed head (R5) |
| U9 | Literal `gitDiff`, rename and deletion (R5) |
| U10 | Literal staging command, with a control showing the default glob (R5) |

Tests use temporary repositories under the OS temp directory and remove them.

## 8. Existing-controller regression requirements

| Check | Baseline on `02bca50` | Required after the change |
|---|---|---|
| `node --test tools/ai-controller/task-policy.test.mjs` | 12/12 | 22/22; the 12 existing tests unmodified |
| `node --test tools/ai-controller/*.test.mjs` | 224/224 | 234/234 |
| `node --test tools/ai-controller/*.test.mjs tools/ai-review/*.test.mjs` | 243/243 | 253/253 |
| `node --test tools/ci/select-projects.test.mjs` | 6/6 (checked with the change applied to a copy) | 6/6 |

- No existing test is edited, skipped or weakened.
- Red evidence: with only the tests added, U2–U9 fail. U1 and U10 pass by design (U1 guards existing behaviour; U10 checks the Git procedure). U3's rejected forms are already rejected today; it fails before the fix only because its fixture task contains a bracketed path.
- Required on the pull request: `Secret scan`, `Quality checks`, `Archloom CI gate` and the controller workflow `policy-test`, then exact-revision Codex review. The review-policy and implementation-policy workflows are not triggered by these paths.

Pre-review prototype: section 3.1 and the section 7 tests were applied to a disposable export of the baseline revision outside the repository (Node 22.23.2, git 2.52.0). Results: 14 passed and 8 failed (U2–U9) before the policy change; 22/22, controller 234/234 and selector 6/6 after it. This validates the specification and is not implementation evidence.

## 9. Task file

Kept outside the commit (for example `tmp/ai-loop/task.json`):

```json
{
  "objective": "Allow complete dynamic route segments in the task path policy and read Git paths literally",
  "branch": "fix/task-policy-dynamic-segments",
  "baseRef": "dev",
  "paths": [
    "tools/ai-controller/task-policy.mjs",
    "tools/ai-controller/task-policy.test.mjs",
    "docs/engineering/01-ai-development-pipeline/09-dynamic-route-path-policy.spec.md",
    "docs/engineering/01-ai-development-pipeline/09-dynamic-route-path-policy.report.md",
    "docs/engineering/01-ai-development-pipeline/overview.md",
    ".claude/skills/ai-review-loop/SKILL.md",
    "docs/context/ai-workflow-rules.md",
    "docs/context/progress-tracker.md"
  ],
  "protected": [
    "tools/ai-controller/controller.mjs",
    "tools/ai-controller/live-loop.mjs",
    "tools/ai-review/",
    "tools/ai-implementation/",
    "tools/ci/",
    ".github/",
    "apps/",
    "libs/",
    "package.json",
    "package-lock.json"
  ],
  "mode": "STRICT",
  "spec": "docs/engineering/01-ai-development-pipeline/09-dynamic-route-path-policy.spec.md",
  "review": "Verify only complete bracketed identifier segments are newly accepted, every gitDiff pathspec is literal, scope, protected, symlink, submodule and classification rules are unchanged, the new tests fail without the fix, and no other file or behaviour changed.",
  "semantic": {
    "complexity": "LOW",
    "risk": "HIGH"
  },
  "projects": [],
  "publication": "NOT GRANTED"
}
```

The baseline policy validates this task and confirms its path list. Because the change modifies the gate itself, also run the scope check with the **base** revision of the policy, which the paths of this unit allow (none contains a bracket):

```sh
git show origin/dev:tools/ai-controller/task-policy.mjs > tmp/ai-loop/task-policy.base.mjs
node tmp/ai-loop/task-policy.base.mjs check tmp/ai-loop/task.json origin/dev HEAD
node tools/ai-controller/task-policy.mjs check tmp/ai-loop/task.json origin/dev HEAD
```

Both must print `DIFF CONFIRMED: STRICT`; exit status 0 without that line is not a pass. Keep the base copy in an ignored directory of the checkout, not under a symlinked path: invoked through one (for example macOS `$TMPDIR`), the script prints nothing and exits 0.

## 10. Definition of Done

| ID | Requirement | Evidence |
|---|---|---|
| P1 | Existing behaviour preserved | Section 8 counts, existing tests unmodified |
| P2 | Valid segments accepted, unsafe forms rejected | U1–U3 |
| P3 | Scope, protected, rename, symlink and submodule rules hold | U4–U6 |
| P4 | Literal `gitDiff` and literal staging instructions | U8–U10, diff of 3.2 and 3.3 |
| P5 | Classification and STRICT verification unchanged | U7, existing tests |
| P6 | Both scope checks, CI, controller workflow and Codex review pass on the exact head | PR evidence |
| P7 | Developer acceptance and merge authorization | Developer |

## 11. Limitations and follow-up

- `[...slug]`, `[[...slug]]`, hyphenated parameter names and route groups `(name)` stay unsupported. Add them only when a real route needs one.
- `task-policy.mjs check <task> <base>` without `<head>` does not list untracked files. This is existing behaviour and unchanged; the publication check runs against the committed head.
- The silent exit 0 through a symlinked script path (section 9) is existing behaviour of the entry-point check in `task-policy.mjs`. It is recorded as a separate follow-up and not changed in this unit.
- After merge, a branch that contains a bracketed route takes this fix by merging the new `dev` (separately authorized) and reruns its scope check. No manual exception is used meanwhile.
