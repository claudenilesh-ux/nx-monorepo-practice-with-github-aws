# 08 — Specification: adaptive development pipeline

Approval: developer, 2026-12-04, consolidated Unit 08 instruction given in the Claude Code session, plus the scoped publication approval and the final conservative-correction approval. This file records those instructions. Baseline: `dev` `c943a7dbecb18492ba9cdab31e9214ccfbc3e418` (PR #37 merged).

## Objective
Verification proportional to engineering risk. Every task is classified before editing, the actual diff is re-checked before publication, and the existing Unit 07 loop serves any approved task. Reuses Unit 07; no new platform, service, dependency or AI API.

## Classification
- Claude judges **complexity** (effort) and **engineering risk** (cost of a wrong change) separately: LOW, MEDIUM, HIGH, UNKNOWN. No percentages or weighted scores.
- `tools/ai-controller/task-policy.mjs` sets a deterministic floor that the semantic judgement cannot lower:
  - STRICT by path: `.github/`, `tools/ci|ai-controller|ai-review/`, `.claude/`, `AGENTS.md`, `CLAUDE.md`, `ai-workflow-rules.md`; secrets and `.env`; Prisma schema and migrations; auth, Clerk, middleware, role, permission, session, security and access paths; Redis, rate limiting, Kafka, outbox, idempotency, transactions, locks; root build, dependency and infrastructure configuration.
  - STRICT by content: changed (added or removed) code lines touching roles, permissions, authorization errors, transactions, Redis counters, producers or offsets, secrets, passwords or tokens; code whose patch is withheld.
  - STANDARD: application and tooling code, authoritative `docs/context` files, unclassified paths.
  - FAST_TRACK: ordinary `docs/**/*.md` and `README.md` only. Deliberate limitation: no text-only exception for source files; any executable JavaScript, TypeScript, JSX or HTML change is at least STANDARD (lexical text detection failed four Codex reviews on PR #38).
- Decision: risk HIGH or UNKNOWN → STRICT; complexity HIGH with critical dependencies → STRICT; any MEDIUM, HIGH or UNKNOWN → at least STANDARD; LOW/LOW → FAST_TRACK; unresolved requirements → BLOCKED. Final mode is the stronger of judgement and floor.

## Modes
| | FAST_TRACK | STANDARD | STRICT |
|---|---|---|---|
| Local | focused check, diff check, visual where applicable | focused and affected tests, browser where applicable | STANDARD plus security, integrity or integration tests; full feature acceptance |
| CI | mandatory | mandatory | mandatory |
| Codex | not requested | one request per revision, exact-revision bound | same |
| Loop and correction | none | Unit 07 loop, max 3 rounds | same |
| Merge | human | human | human |

## Notification and escalation
Before the first edit Claude shows the TASK ANALYSIS block (`task-policy.mjs analyze`). Before every push `task-policy.mjs check <task> <base>` compares the actual diff with the task: exit 0 confirmed, 3 PIPELINE ESCALATION (verification raised, developer notified), 1 SCOPE BLOCKED (authorization required). The loop repeats this check on every revision's PR diff and ends BLOCKED on either. Modes are never lowered without evidence and developer approval. Risk escalation is not permission escalation.

## Loop generalization
`live-loop.mjs init <task.json> <pr> <base> <head>`. The task sets objective, branch (`chore|feature|fix|docs/…`), base (`dev` or `main`), explicit allowed paths (files or `dir/`), protected paths, mode (STANDARD or STRICT), specification, review instructions, and optionally lower round, deadline and invocation limits. Paths are repository-relative with no traversal, `.git` or absolute forms; renames check both names; symlinks and submodules are blocked locally. The path-filtered controller, review-policy and implementation-policy workflows are required exactly when the PR touches their paths. Unit 07 caps (3 rounds, 60 minutes, 30 invocations, one monitor, one request per revision, exact-revision evidence, no merge) are unchanged. A branch pattern never authorizes publication.

## Selective CI
`Quality checks` runs `tools/ci/select-projects.mjs <PR base> HEAD`: projects reported by `nx show projects --affected` (with dependents) for the merge checkout. An empty change list, any changed file that is neither inert (documentation, Markdown, controller and review tooling, Claude skills, `ai-*` workflows) nor inside an Nx project, an Nx disagreement or any error runs every project. Skipped projects are reported as SKIPPED, never PASS. Job names, the secret scan and the fail-closed gate are unchanged. No path filters on required checks, no remote cache.

## Publication scope
Repository `claudenilesh-ux/nx-monorepo-practice-with-github-aws`, branch `chore/unit-08-adaptive-development-pipeline`, base `dev`. Allowed paths: `tools/ai-controller/{task-policy,live-loop}{,.test}.mjs`, `tools/ci/{verify.sh,select-projects.mjs,select-projects.test.mjs}`, `.github/workflows/ci.yml`, `.claude/skills/ai-review-loop/SKILL.md`, `docs/context/ai-workflow-rules.md`, `docs/context/progress-tracker.md`, `docs/engineering/01-ai-development-pipeline/{08-adaptive-development-pipeline.spec.md,08-adaptive-development-pipeline.report.md,overview.md}`. Publication needs separate scoped developer approval; Unit 07 authorization does not extend to it.

## Exclusions
Feature 13 and PR #36, application code, databases, dependencies, repository settings and branch protection, Codex repository settings, paid services, merge and auto-merge.

## Definition of Done
D1–D26 as listed in the Unit 08 instruction; status per item in `08-adaptive-development-pipeline.report.md`.
