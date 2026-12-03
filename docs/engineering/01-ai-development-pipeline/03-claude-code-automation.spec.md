# 03 — Claude Code implementation automation

Status: dormant infrastructure; developer authorized setup, not activation. Baseline b2af58b046715aea4715cf39bf3a69e4f0c2edd1. Unit 02 PR #25 final repeat CI was still running at branch creation; this branch is independent and does not modify reviewer files. Integrate after Unit 02 and recheck against the resulting dev.

## Objective
Developer-approved, bounded Claude implementation of an exact approved feature specification; preserve manual publication and merge gates until separately amended. Preferred authentication: official Claude Code subscription OAuth (CLAUDE_CODE_OAUTH_TOKEN), subject to current account entitlement and provider terms. Do not create/store a token or enable API billing in this unit's dormant stage.

## Implemented scope
Credential-free PR policy tests and developer-dispatched main-only preflight. Validate repository/actor/rerun identity, exact feature branch, dev/head/spec IDs, ancestry, approved spec bytes, and current refs. Pilot starts with a spec-only branch. Do not checkout/execute proposed feature code. Hard stop before AI execution, with no secret reference, write token or agent action. No public comment/fork trigger. No product or existing CI changes.

## Proposed activation design (not authorized)
Official Claude Code Action at inspected immutable commit 79726e053e92242dd7646f03bbe761ca2a2a6aa6, subscription OAuth preferred; verify current support and transitive tool pinning before activation. Developer-approved protected main environment and scoped execution, proposed 30-minute timeout and 20 turns. Separate disposable execution from publication: do not provide repository-wide write credentials to model or untrusted build processes. Validate changed paths, reject protected specs/CI/security/dependencies unless separately approved, scan patch for secrets, verify exact base/head before any publication, retain developer approval and no merge authority. If the official action cannot enforce these constraints, use isolated patch generation and a separately approved publisher instead. No token extraction, paid fallback, or automatic correction loops. No full output in public logs.

## Acceptance
D1 independent branch and reviewed specification; D2 policy tests pass; D3 existing CI unchanged and passes; D4 unauthorized, stale, unrelated and spec-change cases rejected; D5 hard-disabled agent execution verified; D6 live preflight and actual OAuth entitlement verified; D7 isolated implementation and protected-path/no-write controls proven; D8 independent CI/review and explicit developer acceptance. D6–D8 not authorized for execution in dormant stage. No claim of working Claude automation until live evidence exists.
