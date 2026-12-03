# 06 — Synthetic pipeline completion (06A corrections, 06B, 06C, 06D)

## Objective
Finish a bounded, auditable synthetic AI development pipeline that composes the accepted engineering components:

approved synthetic specification → implementation handoff → validated CI evidence → structured review → signed correction authorization → bounded synthetic execution → fresh revision verification → acceptance-ready result.

The pipeline fails closed when evidence, authorization, execution, recovery or cleanup is uncertain. This unit does not activate autonomous AI agents.

## Approval and baseline
The developer approved the requirements below as the implementation contract in the consolidated handoff of 2026-12-03, together with scoped implementation, local verification, commit and push to the existing PR #35 branch. Merge needs separate approval.

Integration branch `dev` at `51ad50e18e3212543926382ebdc47c0b78923232`. Implementation branch `infra/synthetic-pipeline-acceptance`, previously published at `0cbe43b8592b6852f72621c31bf9df1a9875d9b1`. One PR (#35); no separate PRs for 06B, 06C or 06D.

This document consolidates the unit. `06a-deterministic-synthetic-orchestration.spec.md` remains the record of A1–A10.

## Boundaries
Synthetic workloads only. No AI invocation by the pipeline, no unattended Claude or Codex execution, no paid API or API fallback, no provider credential change, no automatic merge, no merge into `dev` or `main`, no deployment, no cloud change, no image pull, no destructive Git operation, no production database migration, no change to Feature 13, the Unit 05 worktree, CI security requirements, GitHub permissions, secrets or activation variables.

Not in scope: a production agent platform, distributed controller, new microservice, new database infrastructure, production sandbox, unrestricted command runner, provider authentication or billing system, new CI platform. Limitations already accepted for the synthetic scope are retained. Reuse the accepted reducer, GitHub evidence validator, ControllerStore, subscription handoff adapter, signed coordinator, signed lifecycle, Docker isolation policy and guarded harness. No competing state machine.

## Requirements

### G1 — Cross-PR authorization
The orchestrator reads and rechecks evidence for the caller's PR while the signed lifecycle reserves by `grant.pr`. The caller PR and the signed grant PR must match before Docker preflight or lifecycle execution. Existing signature, revision, repository, scope, expiry, CI and review validation is preserved.

Regression: two synthetic units; a valid signed grant for PR B submitted for PR A is rejected before Docker preflight; neither unit acquires a lease or consumes the grant; the matched grant succeeds.

### G2 — Invocation-specific evidence
A matching persisted nonce does not prove that the current invocation acquired the lease. Attribution is explicit for: reservation rejected, reservation acquired, process start actually observed, execution finished, execution quarantined, execution uncertain, existing lease belonging to another invocation. A rejected invocation never claims another invocation's authorization, execution or completion. Process start is not inferred from the persisted lease status. Lifecycle interface changes are minimal and backward compatible.

Regression: concurrent submissions of one grant; concurrent valid and invalid signatures on one nonce; rejection before process start; failure after reservation before observed start; failure after observed start; exactly one reservation and nonce consumption; no duplicate execution; accurate attribution for every invocation.

### 06A — Orchestration
A1–A10 of the 06A specification stay in force. Additionally: a PASS review reaches an informational READY_FOR_ACCEPTANCE; a FAIL review requires explicit signed correction authorization; exact revision and evidence binding; protected-path validation; zero additional API budget; durable state distinguished from transient results; fixture evidence distinguished from independently verified and actual runtime evidence; a successful synthetic execution authorizes neither publication nor merge. The 172 tests of the previous revision remain and pass.

### 06B — Failure and recovery
- B1 Evidence: failed or incomplete CI; stale head, base, merge or specification; changed CI run or attempt; mismatched review identity; incomplete, blocking or out-of-scope review.
- B2 Authorization: missing or invalid signature; expired grant; wrong repository or PR; wrong state version; wrong review digest; unauthorized paths; replayed grant; nonzero additional API budget.
- B3 Concurrency: concurrent correction requests; duplicate grant submission; competing lease reservations; stale state-version updates. At most one invocation acquires the lease within the accepted coordinator model.
- B4 Timeout and uncertainty: fixed workload timeout; process startup failure; uncertain termination; failed persistence during execution; failed quarantine persistence. Uncertain execution is never a success.
- B5 Restart and recovery: state reloads after reopening the database; interruption around reservation, startup, running and finished; explicit recovery and quarantine only; no automatic reclaim, no signal to a stored PID. Where the two stores cannot be reconciled safely, fail closed and report that manual reconciliation is required. A transient review-derived BLOCKED is not described as durable.
- B6 Correction limits and revision changes: the reducer's three-round maximum and bounded execution window; revision advancement through the reducer contract, clearing stale CI and review. Reducer-level multi-round verification is reported separately from the signed coordinator's single reservation. No new schema and no multi-generation coordinator.
- B7 Publication and acceptance safety: unauthorized publication, unsafe paths, missing developer acceptance and stale evidence cannot produce an accepted or published decision. The orchestrator performs no repository publication.

### 06C — Actual local synthetic runtime
Accepted Unit 05E harness, reviewed local image `node@sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50`, identity verified against the runtime policy, no pull and no replacement image. A fresh guarded transport per execution. Fixed policy workloads only.
- C1 Isolation probe: exact image identity, ownership label, complete prestart inspection, network isolation, nonroot, read-only root, dropped capabilities, resource limits, seccomp and NoNewPrivs, expected marker and exit code, confirmed cleanup.
- C2 Intentional timeout: bounded execution, exact-ID termination, observed exit, OOM distinction, confirmed cleanup.
- C3 Composition: actual probe evidence connected to the orchestration flow, bound to the synthetic unit and invocation; the grant-authorized execution identified; an independent Docker preflight never presented as grant-authorized; the fixed signed process lifecycle not replaced by a command runner.
- C4 Runtime failure: verification failure prevents the dependent execution; uncertain cleanup prevents a successful outcome; quarantine or manual reconciliation is preserved. Deterministic fault injection where the real failure is unsafe; isolation never weakened.
- C5 Preservation: no synthetic container remains; existing application containers, volumes, networks and images unchanged; Feature 13 and Unit 05 worktrees unchanged.

Checks that need an unavailable daemon are reported BLOCKED, never fabricated.

### 06D — Final acceptance audit
Reconcile Units 01–06. The report distinguishes implemented infrastructure, independently verified hosted CI, actual local synthetic execution, fixture-only evidence, durable and transient state, manual subscription pilot evidence, and deferred live activation prerequisites. One acceptance matrix covers E01–E16 and names the evidence class of each: pure reducer tests, persistent coordinator tests, integrated orchestration tests, actual local process execution, actual local Docker execution, hosted CI. A capability tested only in a separate component is not claimed for the complete pipeline.

E01 successful implementation flow; E02 failed CI; E03 actionable review finding; E04 corrected synthetic revision and fresh evidence; E05 three-round correction limit; E06 execution timeout; E07 invalid signature; E08 replayed authorization; E09 concurrent execution requests; E10 stale GitHub evidence; E11 unauthorized file modification; E12 controller restart; E13 uncertain container cleanup; E14 missing developer approval; E15 paid API or live execution requested; E16 auditable complete synthetic workflow.

## State and evidence classes
- Durable: committed to ControllerStore (initialization, CI outcome) or SignedSyntheticCoordinator (CORRECTION_REQUIRED, signed lease lifecycle, quarantine) and reloadable after restart.
- Transient: present only in a returned result: READY_FOR_ACCEPTANCE, review-derived BLOCKED, handoff descriptors, orchestrator audit list, invocation attribution, Docker preflight record.
- Fixture only: CI responses, review content, and the Docker daemon when `dockerFixture` is used.
- Actual local process: the fixed Node child of the signed lifecycle.
- Actual local Docker: the fixed probe or timeout container on the reviewed local daemon, when `localDocker` is used or the harness is run directly.
- Hosted CI: GitHub Actions results for an exact published revision.

## Implementation decisions
1. G1 is a guard in `runSyntheticCorrection`, placed after the missing-authorization check and before the Docker preflight; outcome `AUTHORIZATION_PR_MISMATCH`.
2. G2 uses the existing `owner` column and `reserveSigned` parameter. Each orchestrator call generates an invocation ID and passes it as lease owner. `runSignedSyntheticLifecycle` gains an optional `owner` and reports an `invocation` record (reserved, start observed, exit observed, outcome) on its return value and on every error it throws. No schema change.
3. The orchestrator attributes from that record and cross-checks the persisted lease owner. `status` and `leaseStatus` remain the persisted unit state; `invocation` and `leaseOwnership` describe the call.
4. Results carry `durability` (class and store).
5. Docker source is explicit: `dockerFixture` (fixture) or `localDocker:{binary,socket}` (actual). With `localDocker` the orchestrator builds the accepted `localDockerTransport` itself, so a caller cannot label an arbitrary function as actual evidence. The preflight record is marked `grantAuthorized:false` and bound to PR, head and invocation; the signed process is reported as `authorizedExecution`.
6. Store disagreement is reported by throwing `MANUAL_RECONCILIATION_REQUIRED`; nothing is re-initialized, copied or deleted.
7. The actual Docker scenarios run from a script kept outside Git, as in Unit 05. Hosted runners have no reviewed image, and tests that skip are not acceptable in the required suite.

## Explicit deferrals
Multiple signed correction generations; durable review and acceptance ingestion in ControllerStore; atomic cross-store coordination and automatic reconciliation; cross-process and distributed lease contention tests; host-crash and orphan reconciliation; provoking an unconfirmed child exit; real-daemon fault injection through the orchestrator; live GitHub evidence reads by the pipeline; operator identity enrollment for signing keys; live subscription authorization and provider billing verification; any agent execution.

## Definition of done
G1, G2, A1–A10, B1–B7 and C1–C5 pass with evidence or are reported BLOCKED with the exact cause. `node --test tools/ai-controller/*.test.mjs` passes with no failed, cancelled or skipped test and the 172 earlier test names intact. `tools/ci/verify.sh` runs where prerequisites exist. `git diff --check` is clean. The E01–E16 matrix and the 06D report are published on PR #35 and hosted CI is inspected for the final published revision. Developer acceptance and merge remain separate.
