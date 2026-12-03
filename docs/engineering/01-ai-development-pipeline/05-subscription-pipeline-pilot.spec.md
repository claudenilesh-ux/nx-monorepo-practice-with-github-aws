# 05 — Subscription-based AI pipeline pilot (engineering exercise, not Feature 13)

Status: prepared for developer confirmation of exact revision and local implementation. Baseline f3eb8b8fa280863d29ec1b4864ad90d6dc6a1256. Branch feature/ai-pipeline-pilot. Objective: demonstrate local Claude Max implementation → independently hosted CI → manually requested native Codex GitHub review → human acceptance. No hosted AI execution, API keys, extra usage, automatic review, automatic correction, deployment or merge.

## Scope and contract
Add regression tests ONLY to tools/ai-review/validate-review.test.mjs for the existing validateReview contract. Do not change validator implementation. Cover valid FAIL with a required finding; reject a negative line number; reject a traversal path containing a '..' segment; reject more than 40 findings; reject summary containing a NUL control character. Use synthetic values and node:test, no dependencies. Each test must independently exercise the specified condition. Existing tests unchanged. If a test exposes a real defect, report it and stop affected scope rather than modify protected validator. Expected existing five plus five new tests = ten in this file; nine separate preflight policy tests remain unchanged.

Prepared AGENTS.md review-only addition is part of pilot setup, not an implementation target. During Claude implementation only test file and matching report may change. Do not edit Feature 13, product tracker, apps, libs, CI, schemas, credentials, dependencies, other docs or review instructions. Engineering report is the pilot-specific tracker; no product tracker change. No UI, DB, Kafka, Redis, browser, real email or production work.

## Local execution and handoff
Use authenticated local Claude Max in a separate clean worktree from exact published spec commit. Do not switch, stash or reset current Feature 13 work. Read six context documents and AGENTS.md. Run node --test tools/ai-review/*.test.mjs and git diff --check; record exact outcomes and scoped diff. Do not commit/push until developer authorizes the exact implementation and report. No API fallback or extra paid usage. Report status, files, commands, results and limitations in sibling 05-subscription-pipeline-pilot.report.md.

## Acceptance gates
D1 exact spec and branch, local changes preserved.
D2 five independent regression cases and existing tests all pass (19 review policy tests total).
D3 diff only approved paths; no product/CI/credential changes.
D4 after developer publication approval, PR targets dev, exact head and base independently verified, full Archloom CI and review-policy workflow successful; no live hosted jobs.
D5 only after D4, developer manually requests native Codex review on PR using @codex review, explicitly identifying exact head/spec and review rules. Native review is advisory, may publish public findings, and does not enforce custom structured-output/preflight gates. Verify review actually covers current revision; stale or missing evidence is NOT RUN/BLOCKED.
D6 ChatGPT independently checks actual diff, CI, Codex findings and report. Required findings must be fixed and retested on same PR with authorized publication. Human accepts separately; no merge unless explicitly approved. Pilot may remain unmerged.
