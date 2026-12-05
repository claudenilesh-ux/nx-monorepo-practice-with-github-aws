# Unit 09 — Dynamic route segments and literal Git paths: implementation report

Date: 2026-12-05. Status: implemented and verified locally; publication through the STRICT pipeline authorized by the developer the same day. Evidence for the committed head (scope checks, CI, controller workflow, Codex review, correction rounds) is recorded on the pull request. Acceptance open (P6, P7).

## Revisions

| Item | Value |
|---|---|
| Base (`dev`, remote head re-checked) | `02bca5070c7689dacc7d19f51cb6e230e3b04df3` |
| Published specification commit | `32b75c49a3e06900d6e75bb1a800796167cff57d` on `fix/task-policy-dynamic-segments` |
| Specification SHA-256 (at fetch and after implementation) | `f1c767d27d91c3785931c9fd88ac537951d8a4d25231e8b46bf7c776c4e44039` |
| Worktree | isolated `nx-learning-unit09`; the UI V2 worktree was not edited |
| Tools | Node 22.23.2, git 2.52.0 |

The specification header still reads "DRAFT". It was not edited; the approval is the developer's Unit 09 implementation handoff, which also authorizes the `SKILL.md` and `ai-workflow-rules.md` edits.

## Task analysis (before the first edit)

Complexity LOW, engineering risk HIGH, pipeline STRICT. Codex review required. Publication authorization at analysis time: not granted. Task record: `tmp/ai-loop/task.json` (git-ignored), with the paths and protected entries of specification section 9. No escalation.

## Changed files

| File | Change and reason |
|---|---|
| `tools/ai-controller/task-policy.mjs` | Spec 3.1: `safePath` accepts a complete `[identifier]` segment; `gitDiff` runs every Git call with `--literal-pathspecs` |
| `tools/ai-controller/task-policy.test.mjs` | Spec 7: tests U1–U10 appended (128 lines added, none removed) |
| `.claude/skills/ai-review-loop/SKILL.md` | Spec 3.2: literal staging command and staged-name check in the correction step |
| `docs/context/ai-workflow-rules.md` | Spec 3.3: the same rule for manual publication staging |
| `docs/engineering/01-ai-development-pipeline/09-dynamic-route-path-policy.report.md` | This report |
| `docs/engineering/01-ai-development-pipeline/overview.md` | Unit 09 sequence entry |
| `docs/context/progress-tracker.md` | Unit 09 entry |

The specification is part of the branch diff (commit `32b75c4`) and is byte-identical. No application, library, CI, workflow or package file changed.

## Red and green evidence

| Stage | `task-policy.test.mjs` |
|---|---|
| Baseline, unchanged | 12/12 |
| Tests appended, no fix | 14 pass, 8 fail: U2–U9 (matches the specification) |
| `safePath` fix only | 20 pass, 2 fail: U8, U9 (the literal-pathspec change is separately required) |
| Both changes | 22/22 |

## Regression counts

| Command | Baseline on this branch | After |
|---|---|---|
| `node --test tools/ai-controller/task-policy.test.mjs` | 12/12 | 22/22 |
| `node --test tools/ai-controller/*.test.mjs` | 224/224 | 234/234 |
| `node --test tools/ai-controller/*.test.mjs tools/ai-review/*.test.mjs` | 243/243 | 253/253 |
| `node --test tools/ci/select-projects.test.mjs` | 6/6 | 6/6 |

No test skipped, removed or edited. `git diff --check` clean. No Nx project source changed, so no application build or browser check applies.

## Additional probes (disposable repository, real CLI)

| Case | Result |
|---|---|
| Authorized bracketed route, working tree and committed head | `DIFF CONFIRMED: STRICT`, exit 0 |
| Unauthorized sibling `p/page.tsx` changed too | `SCOPE BLOCKED`, only the sibling listed |
| `git --literal-pathspecs add` of the route with a modified sibling | only the route staged |
| Protected bracketed file; protected bracketed directory | blocked |
| Working-tree rename and deletion of a bracketed file | correct status; no sibling text in the patch |
| Real symlink at a bracketed path; real gitlink under a bracketed directory | blocked |
| `GIT_GLOB_PATHSPECS=1` | Git fatal error, exit 1: fails closed |
| 400,000 generated strings, old vs new `safePath` | nothing previously accepted is lost; every newly accepted string differs only by complete bracketed identifier segments (0 violations) |
| 765 tracked files | one newly accepted: `apps/next-app/src/app/editor/[projectId]/page.tsx`, an existing route on `dev` that the old policy rejected |

Adaptive classification code is unchanged; U7 and the existing tests cover it.

## Downstream path consumer audit

Repeated on the branch base (identical to the specification baseline): imports of `task-policy.mjs` (`live-loop.mjs`, `tools/ci/verify.sh`, the skill's commands), uses of `safePath`, `gitDiff`, `checkScope`, `checkDiff`, `validateTask` and `covers`, process calls to Git under `tools/`, and documented Git staging commands. **No consumer beyond specification section 5.** `controller.mjs` keeps its own stricter `safePath`; unchanged.

## Scope verification

Both policies, same task record, against base `02bca50` with the working tree (this report added as intent-to-add so that it is listed):

| Policy | Output | Exit |
|---|---|---|
| Baseline copy `tmp/ai-loop/task-policy.base.mjs` | `DIFF CONFIRMED: STRICT` | 0 |
| Corrected `tools/ai-controller/task-policy.mjs` | `DIFF CONFIRMED: STRICT` | 0 |

The check of the **committed** head (`check tmp/ai-loop/task.json 02bca50 HEAD`, both policies) is required before any push; its result is recorded on the pull request.

## Definition of Done

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| P1 | Existing behaviour preserved | regression counts, existing tests unmodified, differential run | PASS |
| P2 | Valid segments accepted, unsafe forms rejected | U1–U3, differential run | PASS |
| P3 | Scope, protected, rename, symlink and submodule rules hold | U4–U6, probes | PASS |
| P4 | Literal `gitDiff` and literal staging instructions | U8–U10, probes, diffs of 3.2 and 3.3 | PASS |
| P5 | Classification and STRICT verification unchanged | U7, existing tests, classification code untouched | PASS |
| P6 | Both scope checks, CI, controller workflow and Codex review pass on the exact head | at commit time only the working-tree scope checks had run; committed-head checks, `Secret scan`, `Quality checks`, `Archloom CI gate`, `policy-test` and Codex are recorded on the pull request | NOT RUN |
| P7 | Developer acceptance and merge authorization | developer | NOT RUN |

## Limitations and follow-up

- `[...slug]`, `[[...slug]]`, hyphenated parameter names and route groups `(name)` stay unsupported.
- `check <task> <base>` without `<head>` does not list untracked files (existing behaviour).
- Silent exit 0 when the policy script is invoked through a symlinked path: separate follow-up, not fixed here. Always require the printed `DIFF CONFIRMED` line.
- The staging rule is a documented procedure; `gitDiff` and the scope check are the enforced part.
- Blockers: none for local work.

## Publication scope (authorized 2026-12-05)

One commit on `fix/task-policy-dynamic-segments` with the seven files above (the specification is already committed), a committed-head scope check with both policies, a push without force and a draft pull request to `dev`; required checks and one Codex request per revision on the exact head. The bounded correction loop (maximum 3 rounds, 60 minutes, 30 invocations) is authorized for confirmed in-scope findings only. No automatic merge. UI V2 takes the correction only after the manual merge, through a separately authorized normal merge of `dev`, and reruns its own scope gate.
