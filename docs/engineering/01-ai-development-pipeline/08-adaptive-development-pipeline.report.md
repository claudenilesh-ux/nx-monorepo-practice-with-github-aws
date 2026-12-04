# 08 — Report: adaptive development pipeline

Specification: `08-adaptive-development-pipeline.spec.md`. PR #38, branch `chore/unit-08-adaptive-development-pipeline`, base `dev` `c943a7dbecb18492ba9cdab31e9214ccfbc3e418`. The final revision's own CI and review identifiers are recorded on the PR, because a commit cannot contain its own results.

**Status: live STRICT execution verified; FAST_TRACK and STANDARD live demonstrations pending (after merge, from the merged `dev`). Not fully accepted.**

## Baseline (2026-12-04)
PR #37 merged (`c943a7d`). No scheduled monitor active. 207/207 controller and 19/19 review tests passed before Unit 08. PR #36 open at `94a141f`, untouched. `dev` and `main` have no branch protection or rulesets. Codex reviews only on an explicit `@codex review` comment; CodeRabbit comments automatically and is outside this unit.

## Implementation
| File | Responsibility |
|---|---|
| `tools/ai-controller/task-policy.mjs` | Path and content floors, mode decision, requirements per mode, scope check (traversal, protected, renames, symlinks, submodules), TASK ANALYSIS and PIPELINE ESCALATION / SCOPE BLOCKED output, `analyze` and `check` CLI on real git diffs |
| `tools/ai-controller/live-loop.mjs` | Task-file init; branch, base, paths, protected paths, mode, specification, review text and lower limits from the task; per-revision diff re-check; path-filtered controller, review-policy and implementation-policy workflows required exactly when touched |
| `tools/ci/select-projects.mjs`, `verify.sh`, `ci.yml` | Quality checks for Nx-affected projects (with dependents); FULL on anything uncertain, including an empty change list; SKIPPED reported, never PASS; selector and policy tests run on every PR |
| `.claude/skills/ai-review-loop/SKILL.md`, `docs/context/ai-workflow-rules.md` | Task analysis before editing, escalation, per-mode verification |

## Conservative text-only policy (final correction)
The first implementation let a frontend source change confined to string literals or JSX text use FAST_TRACK. Codex found four successive bypasses of that lexical detection: template interpolation, comparison operators read as tags, apostrophes in JSX text read as quotes, and quoted tag strings (`'<p>' + count + '</p>'`). The developer-approved final correction removed the exception. FAST_TRACK is now limited to ordinary `docs/**/*.md` and `README.md`; every executable source change is at least STANDARD. No parser or dependency was added. A button-label change therefore uses STANDARD (one Codex review) until harmlessness can be established reliably.

## Classification evidence
Deterministic fixtures (`task-policy.test.mjs`, 12 tests): tracker edit FAST_TRACK; all 21 source-change cases from the four Codex findings and earlier text cases STANDARD in `.tsx`, `.jsx` and `.html`; UI functionality and ordinary API STANDARD, API with a `forbidden` branch STRICT; one-line `role` change STRICT; Prisma migration, Redis limiter, loop policy, agent instructions and skills at any depth, CI files, Kafka, auth, security docs and `.env` STRICT; a STANDARD diff under a FAST_TRACK task escalates; out-of-scope, protected, renamed-from-outside, symlink, traversal and `.git` paths BLOCKED; UNKNOWN risk STRICT, unresolved BLOCKED, withheld patch STRICT; docs plus `package.json` STRICT.

Real git diffs (`task-policy.mjs check`): tracker-only commit `1eda54f` CONFIRMED FAST_TRACK; Feature 13.04 correction `c13ef87` (read only) under a STANDARD task ESCALATE to STRICT (authorization lines); Unit 08 diff under a FAST_TRACK task ESCALATE, under a `docs/`-only task SCOPE BLOCKED, under its task CONFIRMED STRICT. A local full build rewrote `apps/next-app/next-env.d.ts`; `check` returned SCOPE BLOCKED (protected) before any commit, and the file was restored.

## Live STRICT evidence (automatic loop)
| Revision | Archloom CI (merge checkout) | Controller workflow | Codex request → review | Findings |
|---|---|---|---|---|
| `5f2c814` | 47277456715 (`ef2e81d`) | 47277456780 | 06:01:23 → 06:03:39 | 4796078480, 4796078484 — fixed in round 1 |
| `00609f4` | 47278798406 (`f3cb0c4`) | 47278798518 | 06:11:21 → 06:14:27 | 4796153947 — fixed in round 2 |
| `d9f9e04` | 47280269127 (`8a5a528`) | 47280269098 | 06:23:20 → 06:25:37 | 4796250703 — fixed in round 3 |
| `7e8ffb7` | 47281825330 (`e491f72`) | 47281825333 | 06:35:21 → 06:37:52 | 4796373569 — round cap reached |

Three real automatic correction rounds; terminal state EXHAUSTED (`DEFECTS_REMAIN_AFTER_ROUND_3`); 24 monitoring invocations, including one duplicate `tick` in invocation 5 that consumed a count without affecting a limit; 45.6 minutes; four reviewed revisions; five real Codex findings, all confirmed; one review request per revision; monitor cancelled and `CronList` empty. The loop was not restarted and its counters were not reset. Finding 4796373569 was addressed by one separately authorized human-directed final correction (not round 4). Its CI and Codex evidence for the exact final revision is recorded on PR #38.

## Performance
| Measure | Value | Kind |
|---|---|---|
| CI per revision | 3m05s, 3m36s, 3m01s, 3m52s; queue under 5 s | observed live |
| Quality verify step | 135, 162, 134, 173 s, selection FULL (this PR changes CI files) | observed live |
| Unit 07 Quality verify step | 136 s, FULL | historical |
| Codex request → review | 2m16s, 3m06s, 2m17s, 2m31s | observed live |
| Local `verify.sh`, Unit 07 range | 17 s affected (0 projects) vs 538 s full | observed local, different workloads |
| Feature 13.04 frontend commits | selector picks next-app only | observed selector |

Selective Nx verification is demonstrated locally. No live CI performance improvement is established yet: every live run of this PR was correctly FULL.

## Acceptance
| ID | Status | Evidence |
|---|---|---|
| D1 | PASS | PR #37 merged; Unit 07 tests unchanged and passing |
| D2 | PASS | TASK ANALYSIS for Unit 08 shown before editing |
| D3 | PASS | separate LOW/MEDIUM/HIGH/UNKNOWN fields; fixtures 3, 5, 11 |
| D4 | PASS | floors cannot be lowered (fixtures 2, 5–9, 12) |
| D5 | PASS | notification shown before the first edit; `analyze` fixture |
| D6 | PASS (fixture, real diff) / pending (live) | tracker FAST_TRACK; live demonstration after merge |
| D7 | PASS (fixture) / pending (live) | fixtures 2–4; live demonstration after merge |
| D8 | PASS (live) | PR #38 STRICT: CI, Codex, three rounds, exact revisions |
| D9 | PASS (live) | loop re-checked each revision's diff; `check` before every push |
| D10 | PASS (fixture, real diff) | Feature 13.04 replay escalation; loop escalation fixture |
| D11 | PASS (real) | protected `next-env.d.ts` change blocked |
| D12 | PASS | one-line `role` fixture STRICT |
| D13 | PASS (local) | real ranges, dependents, FULL on uncertainty; live affected run pending |
| D14 | PASS (live) | secret scan, Quality checks and gate on every revision |
| D15 | PASS (policy) / pending (live) | FAST_TRACK requests no review; live after merge |
| D16 | PASS (live) | 3 rounds, 24/30 invocations, 45.6/60 min, cancellation verified |
| D17 | PASS (fixture) | product-branch task reaches READY with only Archloom CI |
| D18 | PENDING | after merge, from the merged `dev` |
| D19 | PENDING | after merge; deferred until a genuine approved task exists |
| D20 | PASS (live) | Unit 08 itself ran STRICT; escalation safeguards by fixture |
| D21 | PARTIAL | live STRICT timings; FAST_TRACK and STANDARD timings pending |
| D22 | PASS | no `apps/`, `libs/` or Feature 13 path changed; PR #36 unchanged |
| D23 | PASS | subscription authentication only; no API key, credit or paid service |
| D24 | PASS | draft PR, no merge or auto-merge |
| D25 | PASS | 224/224 controller, 19/19 review, 6/6 selector tests; full local `verify.sh` 46/46 on the initial revision |
| D26 | PASS | this report, the specification, overview and tracker |

## Limitations
- Path and content rules are keyword heuristics that over-classify; they are not a security review. Source changes never qualify for FAST_TRACK (deliberate).
- No branch protection: `Archloom CI gate` is not a required status check on `dev` or `main`. Recommended separately.
- `ci.yml` runs only for PRs targeting `dev` or `main`, so stacked demonstration PRs cannot be validated; demonstrations follow the merge.
- The loop's PR file list is capped at 99 files (existing guard).
