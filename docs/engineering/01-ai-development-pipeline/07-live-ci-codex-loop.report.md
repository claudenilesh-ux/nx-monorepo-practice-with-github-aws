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

## Limits
- The helper cannot enforce what the session does with an action; the push, comment and correction rules are procedure.
- The loop fires only while the session is open and idle.
- State is a local file trusted by its owner.
- Codex metadata and receipt text are an undocumented format. A change makes the gate wait or block, not pass.
- Lists of 100 or more items block the gate.
