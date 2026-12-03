# 02 — Codex Independent Review
Baseline: b2af58b046715aea4715cf39bf3a69e4f0c2edd1; branch: infra/codex-independent-review. Developer authorized infrastructure setup; live activation and merge require separate approval.

## Scope
Trusted default-branch developer-dispatched advisory static review of same-repository non-draft PRs targeting dev. Exact head and approved spec revision supplied by developer; verify ancestry and bounded diff. Trusted main checkout only; PR content is evidence, never executed. Read-only GitHub permissions, pinned official Codex Action and CLI, drop-sudo plus read-only sandbox, isolated hosted runner, 30-minute timeout. No write, merge, correction or deployment authority. No automatic PR-triggered AI execution initially. PR events run credential-free policy tests only. No API key or spending authorization configured. Environment and explicit activation variable required before live run; developer must configure environment protection and scoped API key separately. No raw output publication step; public Actions logs may contain model output, so review only already-public sanitized inputs and never pass secrets as review evidence.

## Acceptance
D1 pinned action and sandbox verified; D2 credential-free policy tests pass; D3 CI unchanged and passes; D4 unauthorized/fork/stale/oversized inputs rejected (live negative tests pending); D5 structured output validated and tied to revision; D6 live representative review with real findings verified, including prompt injection and no-write tests; D7 developer approval remains mandatory. D6 requires separate account/budget activation and default-branch availability. Do not mark live automation accepted before evidence.

## Exclusions
Automatic comments, automatic corrections, native integration activation, branch rulesets, secrets, paid API execution, changes to existing CI/product code, and merge. Future orchestration must consume validated sanitized findings only. Trusted main may lag dev; review evidence includes actual dev base SHA and diff; reviewer must disclose missing base context. No CI test results inferred from model output.

## Revision-bound CI gate (approved hardening)
Before model invocation, require the latest PR CI run for the exact head and current dev base, all three expected successful jobs from the same run attempt, immutable accepted CI workflow/script blobs, unchanged approved spec bytes and valid synthetic merge parent pair. Reject missing/stale/failed/ambiguous evidence. Recheck after model output. Actual base policy snapshots are evidence, not executable code. Credential-free unit controls do not substitute for live preflight and model acceptance.
