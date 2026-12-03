# 07 — Report: live CI and Codex correction loop

Specification: `07-live-ci-codex-loop.spec.md`. Branch `chore/unit-07-ai-workflow-activation`, base `dev` `25f1fad7277b4a25eac8411d59e92730715d3fb6`. Run, review and revision identifiers are recorded in the PR, because a commit cannot contain its own results. This report does not claim acceptance.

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

## Limits
- The helper cannot enforce what the session does with an action; the push, comment and correction rules are procedure.
- The loop fires only while the session is open and idle.
- State is a local file trusted by its owner.
- Codex metadata and receipt text are an undocumented format. A change makes the gate wait or block, not pass.
- Lists of 100 or more items block the gate.
