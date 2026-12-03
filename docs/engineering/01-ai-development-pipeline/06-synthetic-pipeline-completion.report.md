# 06 — Report: synthetic pipeline completion and final acceptance audit

Status: implemented and locally verified; published on PR #35 for one consolidated independent source and evidence review. Developer acceptance and merge are not claimed. Hosted CI for the published revision is recorded in the PR description, because a commit cannot contain its own run results.

Specification: `06-synthetic-pipeline-completion.spec.md`. Baseline `dev` `51ad50e18e3212543926382ebdc47c0b78923232`, branch `infra/synthetic-pipeline-acceptance`, previous published head `0cbe43b8592b6852f72621c31bf9df1a9875d9b1`.

## 1. What changed
| File | Change |
|---|---|
| `tools/ai-controller/synthetic-orchestrator.mjs` | G1 guard; G2 attribution; `durability`; explicit Docker source (`dockerFixture` or `localDocker`); `preflight` and `authorizedExecution` records; `MANUAL_RECONCILIATION_REQUIRED` |
| `tools/ai-controller/signed-synthetic-lifecycle.mjs` | optional `owner`; `invocation` record on results and thrown errors |
| `tools/ai-controller/synthetic-orchestrator.test.mjs` | 17 tests added (12 existing unchanged) |
| `tools/ai-controller/signed-synthetic-coordinator.test.mjs` | 2 tests added |
| `tools/ai-controller/controller.test.mjs` | 3 tests added |
| `06-synthetic-pipeline-completion.{spec,report}.md` | new |
| `06a-…{spec,report}.md`, `overview.md` | correction record and status |

No other source module changed: reducer, evidence validator, both stores, coordinator, process runner, runtime policy and Docker harness are byte-identical to the baseline. No schema, dependency, workflow or product change.

## 2. Review corrections

### G1 — Cross-PR authorization
Defect: `runSyntheticCorrection` read, preflighted and rechecked the caller's `pr`, then called the lifecycle, which reserves by `grant.pr`. A valid grant for PR B submitted for PR A executed against B and was reported as `AUTHORIZATION_REJECTED` for A.

Correction: `grant.pr!==pr` returns `AUTHORIZATION_PR_MISMATCH` before the Docker preflight. Test "G1 grant signed for another PR…" initializes units 28 and 29, submits each unit's grant for the other, asserts no Docker call, no audit step, no lease and no consumed nonce on either unit, then runs the matched grant to FINISHED on 29 with 28 untouched. The test fails on the previous revision.

### G2 — Invocation-specific evidence
Defect: after the lifecycle call the orchestrator compared `lease.nonce` with `grant.nonce`. A second submission of the same grant, or a forged signature on the same nonce, was rejected by the coordinator but then matched the winner's lease and reported its authorization and execution state.

Correction:
- Each orchestrator call generates an invocation ID and passes it as the lease `owner` (existing column and `reserveSigned` parameter).
- `runSignedSyntheticLifecycle` reports `invocation:{owner,reserved,startObserved,exitObserved,outcome}` from what that call did itself. `startObserved` is set in the spawn callback; `exitObserved` from the process result; `QUARANTINED` only if that call committed the quarantine.
- The orchestrator attributes from this record and requires the persisted lease owner to equal its ID. FINISHED additionally needs observed start, observed exit and a persisted FINISHED lease; QUARANTINED needs this call's commit and the persisted row; anything else is UNCERTAIN.

| Attribution | Result fields |
|---|---|
| Reservation rejected | `AUTHORIZATION_REJECTED`, `invocation.reservation:'REJECTED'`, no process step in audit |
| Reservation acquired | `reservation:'ACQUIRED'`, `leaseOwnership:'THIS_INVOCATION'` |
| Process start observed | `invocation.startObserved`, independent of lease status |
| Finished | `SYNTHETIC_EXECUTION_FINISHED`, `execution:'FINISHED'`, `authorizedExecution` present |
| Quarantined | `QUARANTINED`, `execution:'QUARANTINED'` |
| Uncertain | `UNCERTAIN`, `execution:'UNCERTAIN'` |
| Lease of another invocation | `REFUSED_EXISTING_LEASE` or `AUTHORIZATION_REJECTED` with `leaseOwnership:'OTHER_INVOCATION'` |

`status` and `leaseStatus` are still the persisted unit state and can describe another invocation's lease; `invocation` and `leaseOwnership` are the evidence about the call.

The fault table in "G2 B4 persistence faults…" shows why lease status is not used for start: with the RUNNING and QUARANTINE audit inserts failing, the persisted lease is STARTING while the child was started and killed (`startObserved:true`); with the STARTING insert failing the lease is QUARANTINED or RESERVED and no child was started.

## 3. Unit results

### 06A
A1–A10 unchanged and passing (12 original orchestrator tests, same names and bodies). Additions: `durability` on every result; READY_FOR_ACCEPTANCE stays informational and transient; a finished correction leaves the unit CORRECTION_AUTHORIZED with every execution, publication, merge and API flag false.

### 06B
| ID | Scenario | Evidence (test name prefix) | Status |
|---|---|---|---|
| B1 | failed, incomplete, job-missing CI; moved head, base, merge, spec; newer run or attempt | "B1 incomplete, superseded or moved…", "A3 evidence that moved…", "A7 failed CI…" | PASS |
| B1 | mismatched review identity; incomplete, blocking, out-of-scope review | "A3 review claiming another…", "A7 incomplete, blocking…" | PASS |
| B2 | missing, forged, malformed signature; expired, premature, over-long grant; wrong repository, PR, state version, round, review digest, paths; replay; budget, action, kind | "B2 expired, premature…", "A7 missing, foreign, tampered…", "G1…" | PASS |
| B3 | concurrent requests, duplicate grant, competing nonces, stale controller version | "G2 B3 concurrent submissions…", "G2 B3 concurrent valid and forged…", "B3 competing grants…" | PASS, one process and two SQLite connections |
| B4 | workload timeout | "G2 B4 timeout…", "A7 timeout quarantines…" | PASS |
| B4 | process startup failure | "G2 B4 process startup failure…" (real spawn failure of a missing binary) | PASS |
| B4 | failed persistence at STARTING, RUNNING, FINISHED; failed quarantine persistence | "G2 B4 persistence faults…", "A7 uncertain execution…" | PASS |
| B4 | uncertain termination (exit not observed after kill) | watchdog branch `SYNTHETIC_EXIT_UNCONFIRMED` in `synthetic-process.mjs` | NOT RUN: cannot be provoked without changing the accepted runner. It rejects into the same catch path the fault table exercises. |
| B5 | reload of RESERVED, STARTING, RUNNING, FINISHED; no automatic reclaim; explicit quarantine; stored PID never signalled | "B5 interrupted RESERVED…", "B5 FINISHED lease…", "A4…" | PASS, restart is close and reopen in one process |
| B5 | stores disagree | "B5 stores that disagree…" (`MANUAL_RECONCILIATION_REQUIRED`, nothing altered) | PASS |
| B5 | transient versus durable | "B5 review-derived outcomes…" | PASS |
| B6 | three rounds, bounded window, revision advancement, stale evidence cleared | reducer: "maximum three correction rounds", "B6 corrected revision…", "B6 correction window expiry…", "timeout boundary fails closed" | PASS, reducer only |
| B6 | signed coordinator single reservation | "B6 signed coordinator holds one reservation…" | PASS |
| B7 | publication, acceptance | reducer: "B7 no accepted or published decision…"; orchestrator: "B7 no publication, merge or acceptance entry point…" | PASS |

### 06C — actual local Docker, 2026-12-03 14:17:03Z–14:17:12Z
Host Node 22.23.2; Docker server 29.9.3 (Docker Desktop, linux/amd64 VM); binary `/Applications/Docker.app/Contents/Resources/bin/docker`, local Unix socket. Image `sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50`, RepoDigests `node@sha256:b64da1de…1e50`, linux/amd64, `NODE_VERSION=22.23.2`, verified by `verifyLocalImage` in every run. No pull (`--pull=never`), no other image. Each scenario used a new `localDockerTransport` guard. Absence was checked by a separate `docker ps` by full ID and by name.

| ID | Scenario | Container | Observed | Status |
|---|---|---|---|---|
| C1 | probe through the harness | `af02a5888ca0648b9fb10777800f96201206f97b8ae2fa993a2de28f371dc52b` | prestart inspection: ownership label equals name, user 65534:65534, network none, read-only root, not privileged, CapDrop ALL, CapAdd none, `no-new-privileges:true`, memory and swap 134217728, NanoCpus 500000000, pids 32, tmpfs `/tmp` only, no binds, devices or ports, runc, private cgroup namespace. Marker `ARCHLOOM_SYNTHETIC_PROBE_PASS` (all 21 in-container checks, including seccomp mode, a denied syscall and NoNewPrivs). Exit 0, OOM false, workload 638 ms, total 1566 ms. Removed by exact ID; absent by ID and name. | PASS |
| C2 | timeout through the harness | `32a4f6d0d72c2418e0a87ee06bdf6310f3ea1c14f441dbc55180406e6772d34e` | running until the 1000 ms host deadline, `kill --signal=KILL` by exact ID, exit 137 observed, OOMKilled false, workload 1241 ms. Removed by exact ID; absent by ID and name. | PASS |
| C3 | orchestration: PASS review | none | READY_FOR_ACCEPTANCE, transient, `actualDockerEvidence:false`, no Docker call | PASS |
| C3 | orchestration: signed correction with `localDocker` | `cb7c549a832d61963b24a8f3b80c495562b188df77e26a016a7dad9198afcf70` | `preflight`: source `ACTUAL_LOCAL_DOCKER_PREFLIGHT`, `grantAuthorized:false`, bound to PR 28, head and invocation `c38b7f20-44ba-4cb9-9277-b18e22a466fb`, diagnostic OK, exit 0, cleanup confirmed. `authorizedExecution`: `ACTUAL_SYNTHETIC_PROCESS`, `grantAuthorized:true`, same invocation. Persisted lease FINISHED with that owner; unit CORRECTION_AUTHORIZED; `actualDockerEvidence:true`, `independentGitHubEvidence:false`, `developerAcceptance:NOT_RECORDED`. Container absent by ID and name. | PASS |
| C3 | second invocation on the same unit | none | `REFUSED_EXISTING_LEASE`, `leaseOwnership:OTHER_INVOCATION`, no preflight | PASS |
| C4 | daemon cannot be verified (absent socket path) | none | `RUNTIME_VERIFICATION_FAILED`, diagnostic NOT_RUN, no reservation, unit CORRECTION_REQUIRED version 0, `actualDockerEvidence:false` | PASS |
| C4 | uncertain cleanup: removal failure injected around the real transport, harness level | `3ce37393bd143e11f57235f5b31232b664d6fd45368309d3db62710841550bfd` | harness threw `CLEANUP_UNCONFIRMED` with the container name and ID; the container was still present by ID and name. The observer proved full ID, image and ownership label, removed it by exact ID and confirmed absence. | PASS |
| C4 | orchestrator with unsafe inspection or failed removal | fixture daemon | "C4 unverifiable or uncertain runtime…": no reservation, `manualReconciliationRequired:true` with container name and ID for the failed removal | PASS, fixture only |
| C5 | preservation | — | no `archloom-synthetic-` container before or after; containers (ID, name, state, start time, restart count), volumes, networks and images identical before and after, SHA-256 `0d096d5d5015a52a0492d44710ff7bd02faa1e9b82a5e1bc6ccd67d8541f45f0` for both listings | PASS |

In C3 the grant authorizes the fixed Node child process only. The probe container is an independent preflight: it starts before any signature is verified and no grant field selects or parameterizes it. CI evidence and the review in C3 are fixtures.

Runner and raw output are outside Git in `unit06-evidence/` beside the worktrees: `run.mjs` SHA-256 `e2da9fdb4d1c28a3385c8dd67ad4d388b3a68ff359493761c7f38dd6cfa0adba`, `run.jsonl` `689076b5883a52b8e428aa51b29555150d7e8d16bb241a2e80a87cc1266513cf`. The signing key was generated in memory per run and never written. Store files lived in a private temporary directory and were deleted.

## 4. 06D — reconciliation of Units 01–06

### 4.1 Implemented infrastructure
| Unit | Component | Accepted in | State |
|---|---|---|---|
| 01 | hosted CI: secret scan, quality checks, aggregate gate (`ci.yml`, `tools/ci/verify.sh`) | PR #24 | active on pull requests |
| 02 | Codex review workflow, prompt, schema, policy (`ai-review.yml`, `tools/ai-review`) | PR #25 | review job gated by owner dispatch, a protected environment and `ARCHLOOM_CODEX_REVIEW_ENABLED`; no repository variable was set at inspection |
| 03 | Claude implementation workflow and policy (`ai-implementation.yml`) | PR #26 | policy tests plus an owner-dispatched preflight that verifies the request and stops; no agent step |
| 04A | pure reducer (`controller.mjs`) | PR #29 | dormant library |
| 04B | read-only GitHub evidence collector, ControllerStore | PR #30 | dormant; the pipeline tests use fixture readers only |
| 04C | subscription handoff descriptors | PR #31 | informational; execution stub always throws |
| 04D | lease ledger, fixed process runner, lifecycle | PR #32 | synthetic only |
| 04E | signed coordinator and signed lifecycle | PR #33 | synthetic only |
| 05A–05E | isolation policy, guarded Docker harness | PR #34 | synthetic only |
| 06A–06C | orchestrator | PR #35, this unit | synthetic only, under review |

### 4.2 Independently verified hosted CI
Hosted CI covers the Node test suites and the application checks. It never runs Docker scenarios, live GitHub evidence reads or agents.
- Previous revision `0cbe43b`: Archloom CI run 47120337587 (Secret scan, Quality checks, Archloom CI gate) and controller run 47120337558 (`policy-test`, 172/172), all successful.
- This revision: see the PR description for run IDs and results.

### 4.3 Actual local synthetic execution
- Fixed Node child process: started by every integrated lifecycle test, locally and on the hosted runner.
- Fixed Docker probe and timeout containers: section 3, local only, this revision. Unit 05 recorded further real-daemon scenarios for the harness at its own revision.

### 4.4 Fixture-only evidence
CI runs, jobs, logs, trees and pull request metadata (`evidence-fixtures.mjs`); review verdicts and findings; the Docker daemon in every committed test (`synthetic-docker-fixtures.mjs`); revisions and commit IDs (`aaaa…`, `bbbb…`); the signer (ephemeral test key, no enrolled operator).

### 4.5 Durable and transient state
| State or value | Class | Store |
|---|---|---|
| CI_PENDING, REVIEW_PENDING, BLOCKED from failed CI refresh | durable | ControllerStore |
| CORRECTION_REQUIRED; CORRECTION_AUTHORIZED with lease RESERVED, STARTING, RUNNING, FINISHED; BLOCKED with QUARANTINED lease; consumed nonce; lease owner | durable | SignedSyntheticCoordinator |
| READY_FOR_ACCEPTANCE; BLOCKED from a review | transient | returned result; ControllerStore still shows REVIEW_PENDING |
| handoff descriptors, orchestrator audit list, `invocation`, `leaseOwnership`, `preflight`, `authorizedExecution` | transient | returned result |
| ACCEPTED; a published next revision | reducer only | no store ingests them |

Rejected invocations leave no durable record: the coordinator audit table records committed transitions only.

### 4.6 Manual subscription pilot evidence
Unit 05 pilot (`05-subscription-pipeline-pilot.report.md`, PR #28): a developer-driven local Claude Code session added five validator regression tests; native Codex review is requested by the developer by hand. The pipeline code did not start, schedule or supervise any of it, and nothing in Unit 06 repeats that pilot. This unit was likewise implemented in a developer-driven session.

### 4.7 Deferred live activation prerequisites
None is implemented or enabled:
1. Operator identity enrollment and key custody for grants (today: test key possession).
2. Live GitHub evidence collection inside the pipeline, with the `gh` transport exercised end to end.
3. Durable review and acceptance ingestion; one store or an atomic protocol across the two.
4. Multi-generation signed coordinator for rounds 2 and 3.
5. An agent launch path. `executeSubscriptionHandoff`, `executeAuthenticatedAgent`, `executeLiveAgent` and `executeLiveRuntime` throw unconditionally.
6. Workspace containment for an agent that writes files; the probe container has no workspace mount and no network.
7. Subscription entitlement and zero-cost verification with the provider.
8. Publication isolation and diff verification against real commits.
9. Host-crash and orphan reconciliation; cross-process contention tests.
10. Amendment of the manual handoff and commit/push approval rules.

## 5. Acceptance matrix E01–E16
Evidence classes: R pure reducer tests; P persistent coordinator and store tests; I integrated orchestration tests; LP actual local process execution; LD actual local Docker execution; H hosted CI. R, P, I and LP rows are part of `node --test tools/ai-controller/*.test.mjs`, so the hosted `policy-test` job repeats them for the published revision; LD never runs on hosted CI. "Not in the integrated flow" names what the composed pipeline did not exercise.

| ID | Scenario | R | P | I | LP | LD | Evidence | Not in the integrated flow | Status |
|---|---|---|---|---|---|---|---|---|---|
| E01 | Successful implementation flow | ✓ | | ✓ | | | I "A1 A5 A8 PASS review…": fixture CI, PASS review, READY_FOR_ACCEPTANCE. R "happy path stops at human acceptance". | No implementation is produced or handed to an agent: the handoff is an inert descriptor. ACCEPT exists only in the reducer. | PASS |
| E02 | Failed CI | ✓ | ✓ | ✓ | | | I "A7 failed CI…", "B1…"; P "CI collection failure durably blocks and clears prior success"; R "failed newest CI cannot reuse success" | | PASS |
| E03 | Actionable review finding | ✓ | ✓ | ✓ | | | I "A2…": FAIL review becomes durable CORRECTION_REQUIRED with grant bindings | The review is a fixture. | PASS |
| E04 | Corrected synthetic revision and fresh evidence | ✓ | | | | | R "B6 corrected revision clears CI and review…", "new revision invalidates all old evidence" | Whole scenario. After the signed execution the unit stays CORRECTION_AUTHORIZED on the same revision; no store ingests CORRECTION_PUBLISHED. | PASS, reducer only |
| E05 | Three-round correction limit | ✓ | ✓ | ✓ | | | R "maximum three correction rounds". P, I: round above 3 rejected by grant validation; "B6 signed coordinator holds one reservation…" | Rounds 2 and 3 through the signed coordinator. | PASS, reducer only for multiple rounds |
| E06 | Execution timeout | ✓ | ✓ | ✓ | ✓ | ✓ | I, LP "G2 B4 timeout…", "A7 timeout quarantines…"; P "signed integrated timeout…"; R "timeout boundary fails closed", "B6 correction window expiry…"; LD C2 | LD C2 is the preflight workload, not the grant-authorized process. | PASS |
| E07 | Invalid signature | | ✓ | ✓ | | | P "invalid signature and tampered payload…"; I "A7 missing, foreign, tampered…", "B2…", "G2 B3 concurrent valid and forged…" | | PASS |
| E08 | Replayed authorization | | ✓ | ✓ | ✓ | ✓ | P "second connection cannot reuse grant…", "restart preserves consumed grant…"; I "B2… replay is refused"; LD C3 second submission refused | | PASS |
| E09 | Concurrent execution requests | | ✓ | ✓ | ✓ | | I "G2 B3 concurrent submissions…", "G2 B3 concurrent valid and forged…", "B3 competing grants…"; P "second connection…" | Separate OS processes contending for the lease. | PASS, single process |
| E10 | Stale GitHub evidence | ✓ | ✓ | ✓ | | | I "A3…" (two tests), "B1…"; P github-evidence and state-store tests; R "stale event blocks" | Every read is a fixture; no live GitHub read. | PASS, fixture only |
| E11 | Unauthorized file modification | ✓ | ✓ | ✓ | | | R "reject protected and malformed scopes", "publication requires approval and exact safe diff", "B7…"; I unsafe allowlists, out-of-scope finding, grant path mismatch | No file is modified by any execution. Declared paths are validated; no real diff is inspected. | PASS, declared paths only |
| E12 | Controller restart | | ✓ | ✓ | | | I "A4…" (two tests), "B5…" (four tests); P "restart preserves…", "durable signed start intent…" | Restart is close and reopen; no host or process crash. | PASS |
| E13 | Uncertain container cleanup | | | ✓ | | ✓ | I "C4…", "A6 A7…" (fixture daemon); harness fixture tests; LD C4 removal failure on the real daemon at harness level | The orchestrator with a real daemon and a failing removal. | PASS |
| E14 | Missing developer approval | ✓ | | ✓ | | | R "acceptance requires current evidence and developer", "B7…"; I `AUTHORIZATION_MISSING`, `developerAcceptance:NOT_RECORDED` on every result, "B7 no publication…" | | PASS |
| E15 | Paid API or live execution requested | ✓ | ✓ | ✓ | | | R "paid or unauthorized correction rejected"; P "expiry, future grant, arbitrary action and paid budget rejected", "live execution cannot be enabled", "no provider fallback or additional budget"; I "B2…" | | PASS |
| E16 | Auditable complete synthetic workflow | | ✓ | ✓ | ✓ | ✓ | I "A2 A5 A6 A8 A9…", "C3 preflight is bound…"; LD and LP C3: fixture CI, fixture FAIL review, signed grant, actual Docker preflight, actual fixed process, coordinator audit INITIALIZE, RESERVED, STARTING, RUNNING, FINISHED | One run does not continue to a new revision, fresh CI, a second review or acceptance; those legs are E01 and E04. | PASS for the legs listed |

The objective chain is therefore covered in two parts that were not joined in one execution: specification through bounded synthetic execution in the integrated flow (E03, E16), and fresh revision verification through an acceptance-ready result in the reducer (E04) and in the PASS-review flow (E01).

## 6. Verification
Local, Node 22.23.2, macOS.

| Check | Result |
|---|---|
| `node --test tools/ai-controller/*.test.mjs` | 194 tests, 194 pass, 0 fail, 0 cancelled, 0 skipped |
| Earlier 172 test names | all present and passing; 22 added (controller 33, execution-supervisor 22, github-evidence 14, isolated-runtime-policy 23, signed-synthetic-coordinator 19, state-store 11, subscription-adapter 10, synthetic-docker-harness 33, synthetic-orchestrator 29) |
| New G1 and G2 tests against the previous orchestrator and lifecycle | fail, as intended |
| `bash tools/ci/verify.sh` | exit 0: project discovery, three Prisma generates (no migration), three typechecks, seven lints, 763 application and launcher tests (750 Jest, 13 launcher), five builds. Integration, E2E and browser suites are deferred by the script, not run. Dependencies were installed in this worktree with `npm ci` from the committed lockfile; no tracked file changed |
| `git diff --check` | clean |
| Actual Docker scenarios | section 3 |

### Tested identity
| Object | Git ID |
|---|---|
| tree `tools/ai-controller` | `1370ce61f96cc243b4136cbd95f7ea7f88db8605` |
| `synthetic-orchestrator.mjs` | `2f24cc910ee2c8b1695485a29afcfd3496c6131d` |
| `signed-synthetic-lifecycle.mjs` | `2b7c89977f5420251fe45bf68bb7d07db635cfd1` |
| `synthetic-orchestrator.test.mjs` | `16145afc9fb7c0b3c192b0f5a4b3efa902b1507c` |
| `signed-synthetic-coordinator.test.mjs` | `e0237e0a79537966c8dbf60edbd4457d70128849` |
| `controller.test.mjs` | `7e49ff476063337ad503f8f516c5feba5f67193f` |

SHA-256 of `git diff --binary --full-index --no-ext-diff --no-color 51ad50e18e3212543926382ebdc47c0b78923232 <commit> -- tools/ai-controller`: `712529307c654a29891e814c5d7964af95208a346f4a78389f1d06b09a07fcf9`. The test run and the Docker scenarios used this tree. Documentation is outside it.

## 7. Limits
- Attribution is in-process. A lease owner is a random ID in the same owner-trusted database; it distinguishes invocations, it does not authenticate them.
- Concurrency evidence is one Node process with two SQLite connections. Cross-process exclusion rests on SQLite `BEGIN IMMEDIATE` and was not tested with separate processes.
- The unconfirmed-exit watchdog was not provoked.
- Evidence can still change between the recheck and the reservation.
- The two stores are independent. Disagreement is detected only when a unit is initialized again, and is reported, not repaired.
- The Docker preflight is associated with an invocation by the orchestrator's own bookkeeping, not by a signature. It says nothing about the containment of the grant-authorized process, which is a plain host child process.
- The Docker scenarios are local evidence from one machine and are not reproduced by hosted CI.
- The signing key in every test and run is ephemeral. No operator identity is established.

## 8. Activation boundary
- Synthetic: orchestrator, signed authorization, lease lifecycle, fixed process, Docker probe and timeout workloads, all CI and review evidence used by the pipeline.
- Manual, developer-driven: implementation in a Claude Code session, native Codex review requests, specification approval, commit and push authorization, acceptance and merge.
- Disabled: every agent launch path, hosted Codex and Claude workflows, paid API and API fallback, automatic publication, automatic merge, deployment.

## 9. Next action
One consolidated independent source and evidence review of PR #35, then the developer's merge decision.
