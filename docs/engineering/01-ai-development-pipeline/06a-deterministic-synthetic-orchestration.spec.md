# 06A — Deterministic end-to-end synthetic orchestration

## Objective
Compose the accepted controller, evidence-validation, persistent-state, signed-authorization and synthetic-execution components into a bounded and auditable synthetic orchestration workflow.

## Baseline
Integration branch `dev`, approved baseline `51ad50e18e3212543926382ebdc47c0b78923232`. Implementation branch `infra/synthetic-pipeline-acceptance`.

## Approved boundaries
Synthetic workloads only. No actual Claude or Codex invocation. No paid API usage or fallback. No automatic publication or merge. No production database migration. No changes to Feature 13. No new dependencies. No weakening of previously accepted security checks.

## Architecture
Reuse the deterministic controller, GitHub evidence validator, ControllerStore, subscription handoff adapter, SignedSyntheticCoordinator, signed synthetic lifecycle and Docker verification harness. The orchestration layer must not introduce a competing state machine or claim that separate persistent stores provide one atomic transaction.

Distinguish: (1) structured fixture evidence, (2) independently validated GitHub evidence, (3) signed synthetic authorization, (4) actual synthetic execution evidence, (5) developer acceptance.

## Acceptance requirements
- A1 Happy path: initialize the controller with an exact synthetic revision and approved path allowlist; validate fixture CI evidence with the existing contract; process a structured PASS review; reach READY_FOR_ACCEPTANCE without executing an agent, publishing or merging.
- A2 Correction path: a structured FAIL review with an actionable in-scope finding produces CORRECTION_REQUIRED; require a valid revision-bound signed synthetic grant; use the signed coordinator and fixed synthetic lifecycle to verify one authorized correction execution. Success alone must not authorize publication.
- A3 Evidence identity: bind evidence to exact PR, head, base, merge, specification revision, CI run and attempt; reject stale or mismatched evidence.
- A4 Persistence: reuse existing SQLite stores; verify restart and reload for supported states; no migration, no unverified state copying between independent stores.
- A5 Handoff safety: reuse subscription handoff descriptors; every execution, publication, merge and API fallback flag stays disabled.
- A6 Runtime composition: exercise the accepted Docker harness through deterministic guarded transport fixtures; verify success and confirmed cleanup; fixture results are not actual Docker evidence. Real Docker orchestration acceptance is deferred to 06C.
- A7 Failure handling: reject invalid signatures, incorrect revision bindings, missing authorization, unsafe paths, failed CI and incomplete review. Timeout and uncertain execution fail closed through the existing quarantine mechanism.
- A8 Approval boundary: successful synthetic execution is not developer acceptance; READY_FOR_ACCEPTANCE never triggers merge or publication.
- A9 Audit evidence: report component and evidence source for every observed transition; expose no credentials, private keys, environment values or raw sensitive logs.
- A10 Regression preservation: retain the existing 160 controller tests; add focused orchestration integration tests; run the complete controller suite and full GitHub CI before acceptance.

## State and evidence classes
These classes qualify A4, A6 and A9 for this unit. A result in one class must never be reported as another.

- Durable: controller state committed to one of the two existing SQLite stores and reloadable after restart. ControllerStore holds initialization and CI outcomes. SignedSyntheticCoordinator holds CORRECTION_REQUIRED and the signed lease lifecycle.
- Transient: values that exist only in the returned result. This includes READY_FOR_ACCEPTANCE, a BLOCKED outcome produced by the review, handoff descriptors and the orchestrator audit list. Durable review acceptance state is outside 06A.
- Fixture only: CI evidence, review content and Docker runtime results. None of them is independently validated GitHub evidence, a real review or actual Docker evidence.

## Deferred to later units
Multiple signed correction generations; production controller/store migration; atomic cross-store coordination; distributed execution ownership; host-crash and orphan reconciliation; actual local Docker pipeline acceptance; live subscription authorization and provider billing verification.

## Definition of done
All applicable A1–A10 checks pass with evidence. Existing regression tests remain intact. Independent source review and exact hosted CI verification succeed. Developer acceptance and merge require separate approval.

## Amendment — review corrections and completion (2026-12-03)
Independent review of the published revision `0cbe43b8592b6852f72621c31bf9df1a9875d9b1` found two defects. Both are requirements of this unit from now on. The text above is kept as the reviewed record.

- G1 Cross-PR authorization: the caller PR and the signed grant PR must match before Docker preflight or lifecycle execution.
- G2 Invocation-specific evidence: a matching persisted nonce is not proof that the current invocation acquired the lease. Reservation, observed process start, finish, quarantine and uncertainty are attributed to the invocation that performed them; a rejected invocation claims nothing of another invocation.

A6 is extended by 06C: the Docker source is explicit, and actual local Docker evidence is reported only when the orchestrator itself builds the accepted local transport. "Actual local Docker pipeline acceptance" therefore leaves the deferred list. The remaining deferrals, 06B, 06C, 06D and the full requirement text are in `06-synthetic-pipeline-completion.spec.md`.
