# 08 — Report: adaptive development pipeline

Specification: `08-adaptive-development-pipeline.spec.md`. Branch `chore/unit-08-adaptive-development-pipeline`, base `dev` `c943a7dbecb18492ba9cdab31e9214ccfbc3e418`. Status: **local implementation complete; publication and live demonstrations NOT RUN (awaiting scoped approval).**

## Baseline (2026-12-04)
PR #37 merged (`c943a7d`, 04:44Z). No scheduled monitor active (`CronList` empty). 207/207 controller tests and 19/19 review tests pass on the baseline. PR #36 open at `94a141f`, untouched. `dev` and `main` have no branch protection or rulesets; repository public. Codex reviews only on an explicit `@codex review` comment (PR #37 history); CodeRabbit comments automatically and is outside this unit.

## Unit 08's own classification (shown before editing)
Complexity MEDIUM, engineering risk HIGH → **STRICT** (pipeline safety policy, loop scope guard, CI governance). `task-policy.mjs check` on the final diff: `DIFF CONFIRMED: STRICT`; every path inside the task scope.

## Implementation
| File | Responsibility |
|---|---|
| `tools/ai-controller/task-policy.mjs` | Path and content floors, mode decision, requirements per mode, scope check (traversal, protected, renames, symlinks, submodules), TASK ANALYSIS and PIPELINE ESCALATION / SCOPE BLOCKED text, `analyze` and `check` CLI on real git diffs |
| `tools/ai-controller/live-loop.mjs` | Task-file init; branch, base, paths, protected paths, mode, specification, review text and lower limits from the task; per-revision diff re-check; controller workflow required only for its paths |
| `tools/ci/select-projects.mjs`, `verify.sh`, `ci.yml` | Quality checks for Nx-affected projects (with dependents); FULL on anything uncertain; SKIPPED reported, never PASS; full history checkout and PR base for the selector |
| `.claude/skills/ai-review-loop/SKILL.md`, `docs/context/ai-workflow-rules.md` | Task analysis before editing, escalation, per-mode verification; one pointer in the scoping rules |
| tests | `task-policy.test.mjs` (12), 5 new loop tests, `select-projects.test.mjs` (6); `verify.sh` runs the selector and policy tests on every PR |

## Classification evidence
Deterministic fixtures (`task-policy.test.mjs`): tracker edit FAST_TRACK; button text FAST_TRACK, with an `onClick` added STANDARD/escalation; UI functionality STANDARD; ordinary API STANDARD, with a `forbidden` branch STRICT; one-line `role` change STRICT; Prisma migration, Redis limiter, loop policy, agent instructions, CI files, Kafka, auth, security docs and `.env` STRICT; FAST_TRACK task with a `$transaction` diff escalates; out-of-scope, protected, renamed-from-outside, symlink, traversal and `.git` paths BLOCKED; UNKNOWN risk STRICT, unresolved BLOCKED, withheld patch STRICT; docs plus `package.json` STRICT. Loop fixtures: unexpected head stops, round cap stops, missing required check is never success (existing Unit 07 tests), escalation and protected path end the loop BLOCKED.

Real git diffs (`task-policy.mjs check`):
| Range | Task mode | Result |
|---|---|---|
| tracker-only commit `1eda54f` | FAST_TRACK, `docs/` | CONFIRMED FAST_TRACK, exit 0 |
| Feature 13.04 correction `c13ef87` (read only) | STANDARD, `apps/next-app/` | ESCALATE to STRICT (changed lines in `use-diagram.ts` and three specs touch authorization or tokens), exit 3 |
| Unit 08 working diff | FAST_TRACK | ESCALATE to STRICT, exit 3 |
| Unit 08 working diff | STRICT, `docs/` only | SCOPE BLOCKED, exit 1 |
| Unit 08 working diff | STRICT, task scope | CONFIRMED STRICT, exit 0 |
| Unit 08 working diff after the local full build | STRICT, task scope | SCOPE BLOCKED: `apps/next-app/next-env.d.ts` protected (rewritten by `next build`); restored, then CONFIRMED |

## Selective CI evidence
| Range | Selector result |
|---|---|
| Unit 07 PR `25f1fad..be786dc` (tooling, docs) | AFFECTED: none |
| Feature 13.04 `6103574` (next-app, docs) | AFFECTED: next-app |
| Feature 13.04 `c13ef87` | AFFECTED: next-app |
| PR #27 range `5f9cfd6..7e5ae31` (CI scripts changed) | FULL |
| `libs/diagram-access` change (`--files`) | diagram-access, diagram-service, next-app, express-api, express-api-e2e |

Local `verify.sh`: affected mode for the Unit 07 range 17 s, exit 0, 22 project checks SKIPPED; full mode 538 s, 46/46 PASS. Selector with an unknown base exits 1, so `verify.sh` runs every project.

## Performance
| Measure | Value | Kind |
|---|---|---|
| Unit 07 PR Quality checks, verify step | 136 s (run 47267457477), whole job ~3 min | historical CI |
| Same verification workload with selector, local | 17 s, 0 project checks | observed local |
| Full local `verify.sh` with Unit 08 changes | 538 s, exit 0, 46/46 checks PASS, selection FULL (no PR base) | observed local |
| Feature 13.04 frontend PR selection | 1 of 7 checked projects | observed selector |

CI-side savings are estimates until a published run is measured. Unit 07's 33 m 42 s is historical reference only.

## Acceptance
| ID | Status | Evidence |
|---|---|---|
| D1 | PASS | PR #37 merged, 207/207 baseline, Unit 07 tests unchanged and passing |
| D2 | PASS | TASK ANALYSIS for Unit 08 produced from the requirements and code before editing |
| D3 | PASS | separate LOW/MEDIUM/HIGH/UNKNOWN fields; tests 3, 5, 11 |
| D4 | PASS | floors cannot be lowered (tests 5–9, 12) |
| D5 | PASS | notification shown in session before the first edit; `analyze` output test |
| D6 | PASS (deterministic) / NOT RUN (live) | fixtures 1–2; live FAST_TRACK is D18 |
| D7 | PASS (deterministic) / NOT RUN (live) | fixtures 3–4 |
| D8 | PASS (deterministic) | fixtures 5–8, Unit 08 self-check |
| D9 | PASS | `check` on real git ranges above |
| D10 | PASS | escalation on Feature 13.04 replay and Unit 08 FAST_TRACK replay; loop escalation test |
| D11 | PASS | SCOPE BLOCKED exit 1; real unintended build artefact caught; loop OUT_OF_SCOPE_DIFF |
| D12 | PASS | one-line `role` fixture STRICT |
| D13 | PASS (local) | selector on real ranges; transitive dependents; FULL on uncertainty |
| D14 | PASS (local) | job names, gate and secret scan unchanged; SKIPPED never PASS; FAST_TRACK keeps CI |
| D15 | PASS (policy) | FAST_TRACK requests no review; Codex here is request-only, so no setting change needed |
| D16 | PASS | 3 rounds, 60 min, 30 invocations remain caps; task can only lower them |
| D17 | PASS (deterministic) | product-branch task fixture reaches READY with only Archloom CI |
| D18 | NOT RUN | needs publication approval |
| D19 | NOT RUN | needs publication approval |
| D20 | PASS (local) / NOT RUN (live) | STRICT classification and safeguards; live STRICT PR needs approval |
| D21 | PARTIAL | local timings; CI timings after publication |
| D22 | PASS | no `apps/`, `libs/` or Feature 13 path in the diff; PR #36 unchanged |
| D23 | PASS | no API key, dependency or paid service added |
| D24 | PASS | no merge, auto-merge or ready action; loop never merges |
| D25 | PASS | 224/224 controller, 19/19 review, 6/6 selector tests; full local `verify.sh` 46/46 |
| D26 | PASS | this report, the specification, overview and tracker |

## Limitations
- Path and content rules are keyword heuristics: they over-classify (for example any UI string containing "token") rather than under-classify, and they are not a security review.
- The loop's PR file list is capped at 99 files (existing `Incomplete list` guard).
- `tools/ai-review` tests run only in the path-filtered `Archloom Codex review` policy job (correction of the earlier local report). Unit 07's loop did not require that job; Unit 08 requires the review and implementation policy jobs whenever a PR touches their paths.
- No branch protection: the Archloom CI gate is not a required status check on `dev` or `main`. Recommended separately: require `Archloom CI gate` on `dev` and `main`.
- Live FAST_TRACK, STANDARD and STRICT demonstrations and CI timing are NOT RUN until publication is approved.
