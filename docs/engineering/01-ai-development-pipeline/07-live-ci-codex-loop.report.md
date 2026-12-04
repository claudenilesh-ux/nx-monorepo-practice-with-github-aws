# 07 — Report: live CI and Codex correction loop

Specification: `07-live-ci-codex-loop.spec.md`. Branch `chore/unit-07-ai-workflow-activation`, base `dev` `25f1fad7277b4a25eac8411d59e92730715d3fb6`. Run, review and revision identifiers are recorded in the PR, because a commit cannot contain its own results.

## Acceptance (developer, 2026-12-04)
**Unit 07: ACCEPTED — restricted practical activation.** Merge is a separate developer decision and has not been made.

Accepted result: two real automatic correction rounds, six real Codex findings addressed, 18 monitoring invocations, 33 minutes 42 seconds execution time, native scheduled task cancelled, 207 local tests passed in the reported execution, Feature 13 preserved.

| Actual live evidence | Deterministic tests only (not exercised live) |
|---|---|
| native `/loop` firing and cancellation | deadline and invocation-cap timeouts, including a collection that crosses the deadline |
| six successful CI runs on three heads | stale, foreign or unverifiable CI; changed head, base, PR state, auto-merge or file scope |
| three native Codex reviews, one request per head | premature, duplicate, stale or untrusted review evidence; usage-limit stop |
| six findings retrieved by the loop | blocking classification stop; evidence that moves during collection |
| two corrections published and reverified | exhaustion after round 3; one rerun per revision (no CI failure or rerun occurred) |

Remaining limitations:
- The native loop was initiated by Claude under developer authorization.
- The helper is restricted to approved `chore/*` branches and tooling/documentation paths. Generalization to product features is not approved.
- `dev` and `main` have no branch protection (re-checked 2026-12-04).
- GitHub partial-rerun behavior was not independently established.
- No paid API fallback was observed. No invoice was independently verified.
- The limits listed at the end of this report still apply.

After the loop ended, the developer marked PR #37 ready for review (2026-12-04T03:47:42Z). This finalization is a separately authorized documentation commit, not correction round 3: the loop was not restarted and its state and counters were not changed. CI and review evidence for the finalization revision is separate from the loop's evidence.

## Capability verification (2026-12-04, before publication)
| Capability | Documentation | Observed | State |
|---|---|---|---|
| Claude subscription | — | Claude Code 2.1.334; `claude auth status`: `claude.ai`, first party, Max; no `ANTHROPIC_*` variable; cached account state: extra usage disabled, credits cannot pay | Supported |
| `/loop` | https://code.claude.com/docs/en/scheduled-tasks | Session exposes `/loop`, CronCreate, CronList, CronDelete; live firing recorded in the PR | See PR |
| Codex subscription | https://learn.chatgpt.com/docs/pricing | `codex-cli` 0.146.0 logged in with ChatGPT; app-server `account/read`: Plus; `account/rateLimits/read`: no credits, balance 0, no reset credits | Supported |
| Native GitHub review | https://learn.chatgpt.com/docs/third-party/github | Earlier completed reviews on PR #28 and #36 by `chatgpt-codex-connector[bot]` with full-SHA metadata `codex-review-state:v1` | Supported |
| GitHub | https://docs.github.com/en/billing/concepts/product-billing/github-actions | Admin on a public repository (standard runners free); no rulesets, branch protection, secrets, variables, environments, hooks or deployments; auto-merge disabled | Supported |

`dev` and `main` have no branch protection; the publication limits here are procedural. CodeRabbit is installed and skips PRs that target `dev`.

## Change
- `tools/ai-controller/live-loop.mjs`: read-only collector (reuses the Unit 04B GET-only transport and checkout-log verification), pure gate, bounded state in git-ignored `tmp/ai-loop/state.json`.
- `tools/ai-controller/live-loop.test.mjs`: deterministic safeguard tests with fixtures.
- `.claude/skills/ai-review-loop/SKILL.md`: monitoring procedure and activation steps.
- Placed under `tools/ai-controller` so the existing controller workflow runs the tests; no workflow change.

## Local verification before first publication
| Check | Result |
|---|---|
| `node --test tools/ai-controller/*.test.mjs` | 202 pass, 0 fail (194 existing, 8 new) |
| Collector against real PR #35 runs 47125850417 and 47125850506 (read-only) | CI PASS; logged checkout `63c68743…` is a merge of the recorded base and head |

## Live history
Round 0, PR #37, head `631686b5c42350add14792b1af6058f6a5adb5f9`: native `/loop` job `a39e467d` (CronCreate, every 2 minutes) fired in the developer session. CI run 47190331699 (Archloom CI) and 47190331430 (controller) attempt 1 succeeded on merge `58e9017a852a774db89f79ce47637330f8fb767d`. Review request comment 7390592465; native Codex review 6177522640 on the same head returned four findings, retrieved by the loop. Each was reproduced against that head and classed `CONFIRMED_IMPLEMENTATION_DEFECT`.

Round 1 corrections:
| Finding | Root cause | Correction |
|---|---|---|
| 4790705405 (P1) | collector never re-read revision and runs | PR, base and latest runs are read again after collection; any movement discards the snapshot |
| 4790705418 (P2) | request time not compared with CI | a request older than the current CI completion blocks |
| 4790705429 (P2) | `published` ignored the deadline | `round`, `gate`, `published` and `rerun` time out at the deadline; `gate` guards the push |
| 4790705444 (P2) | confirmed defect checked before blockers | blocking classes stop first |

Local verification of round 1: 206 controller tests pass (4 new regression tests), `git diff --check` clean; corrected collector re-read the round 0 evidence from GitHub with the same CI PASS and four findings.

Round 1 head `7ce35e6275acd7f4204edc86986ce99ef1a1abed`: CI runs 47192721872 and 47192721870 attempt 1 succeeded on merge `b93abb35d498d06338fef3ca353d2e08fdef2bf6`. Request comment 7390898748; Codex review 6177720378 returned two findings, both classed `CONFIRMED_IMPLEMENTATION_DEFECT`.

Round 2 corrections:
| Finding | Root cause | Correction |
|---|---|---|
| 4790861450 (P2), reproduced | the clock was read only before collection | the clock is read again after collection; expiry times out. `request-body` also refuses after the deadline |
| 4790861438 (P2) | the skill used a partial rerun while the gate needs every job in the latest attempt | the skill reruns the whole run. Codex's statement about GitHub's job list for partial reruns is not documented and was not verified; no rerun occurred |

## Loop evidence (terminal: READY_FOR_HUMAN_REVIEW, recorded before acceptance)

Activation 2026-12-03T19:55:36Z, last invocation 20:28:42Z, monitor cancelled 20:29:18Z (deadline 20:55:36Z). Native `/loop` job `a39e467d`, every 2 minutes; 18 of 30 invocations (the first run at activation, the rest fired by the scheduler); 2 of 3 correction rounds; no CI rerun. The session invoked `/loop` itself under the developer's Unit 07 instruction; the developer did not type the command.

| Round | Head | CI runs (attempt 1, success) | Tested merge | Codex request | Codex result on that head |
|---|---|---|---|---|---|
| 0 | `631686b5c42350add14792b1af6058f6a5adb5f9` | 47190331699, 47190331430 | `58e9017a852a774db89f79ce47637330f8fb767d` | 7390592465 | review 6177522640: 4 findings |
| 1 | `7ce35e6275acd7f4204edc86986ce99ef1a1abed` | 47192721872, 47192721870 | `b93abb35d498d06338fef3ca353d2e08fdef2bf6` | 7390898748 | review 6177720378: 2 findings |
| 2 | `eebcede6b5df596b2cc87e4a29f01f731cc2793e` | 47194738302, 47194737778 | `43ae4cdfdc66c8f0d197c06863589e31b255a8c8` | 7391199662 | clean receipt 7391257686 |

Findings 4790705405, 4790705418, 4790705429, 4790705444 (corrected in `7ce35e6`) and 4790861450, 4790861438 (corrected in `eebcede`) were each classed CONFIRMED_IMPLEMENTATION_DEFECT. 4790861438: the skill/gate dependency is confirmed in source; the review's claim about GitHub's job list after a partial rerun is undocumented and unverified. Review threads are left unresolved for the developer.

| DoD | Status | Evidence |
|---|---|---|
| D1 baseline and instructions | PASS | `dev` `25f1fad`, worktrees recorded before changes |
| D2 Claude subscription | PASS | `claude.ai` Max login, no API variables, cached account state shows extra usage disabled |
| D3 native `/loop` | PASS | job `a39e467d` fired repeatedly in the session |
| D4 Codex entitlement | PASS | ChatGPT Plus; three native reviews completed |
| D5 permissions and billing | PASS | public repository, standard runners; zero Codex credits. The separate code-review allowance is not exposed |
| D6 scoped publication | PASS | 7 authorized files, one draft PR, normal pushes |
| D7 real CI | PASS | six runs above |
| D8 independent Codex review | PASS | native GitHub review |
| D9 exact revision | PASS | full head SHA in Codex metadata; logged CI checkout is a merge of base and head |
| D10 stale evidence rejected | PASS | each new head required new CI and a new request; negative cases are deterministic tests |
| D11 automatic retrieval | PASS | findings read by the loop, none copied by hand |
| D12 real correction | PASS | two rounds from Codex findings |
| D13 republished and reverified | PASS | round 2 head: CI success and clean review |
| D14 three-round cap | PASS | deterministic test; live run used 2 |
| D15 bounded monitoring | PASS | cancelled, scheduler list empty; timeout paths are deterministic tests |
| D16 no duplicate requests | PASS | exactly one request per head |
| D17 preservation | PASS | all seven original worktrees identical before and after (HEAD, status, diff and untracked hashes); PR #36 head unchanged; no Feature 13 path in this diff |
| D18 no paid fallback | PASS | no API key or paid runner; Codex credits 0 before and after; Claude extra usage disabled. No invoice was inspected |
| D19 no unattended platform | PASS | session-only scheduler |
| D20 unmerged | PASS | at loop end: open draft, auto-merge off |
| D21 activation instructions | PASS | `.claude/skills/ai-review-loop/SKILL.md` |
| D22 tracker | PASS | published pipeline entry; final result committed in the finalization after the loop ended |

Local: `node --test tools/ai-controller/*.test.mjs` 207/207 at the final head.

**Reuse limit:** the helper accepts only `chore/*` branches and paths under `tools/ai-controller`, `docs/engineering`, the skill and the tracker, and its review request names Unit 07. Using it for a product feature needs an approved change.

**Next:** developer decides on merge.

## Limits
- The helper cannot enforce what the session does with an action; the push, comment and correction rules are procedure.
- The loop fires only while the session is open and idle.
- State is a local file trusted by its owner.
- Codex metadata and receipt text are an undocumented format. A change makes the gate wait or block, not pass.
- Lists of 100 or more items block the gate.
