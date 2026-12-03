# 06A — Report: deterministic synthetic orchestration

Status: implemented and locally verified; published for independent review. Hosted CI, independent source review and developer acceptance are not claimed by this report. Baseline `51ad50e18e3212543926382ebdc47c0b78923232`, branch `infra/synthetic-pipeline-acceptance`.

## Composition
`tools/ai-controller/synthetic-orchestrator.mjs`:
- `evaluateSyntheticReview`: `ControllerStore.initialize` → `syncCI` → reducer REVIEW. On FAIL, `SignedSyntheticCoordinator.initializeSynthetic` replays the reducer from freshly collected evidence and returns the public identifiers a grant must bind.
- `runSyntheticCorrection`: guarded Docker harness with fixture transport → CI and spec-blob recheck → `runSignedSyntheticLifecycle` → outcome read from persisted coordinator state.

No accepted source module changed. The Docker harness test fixture moved unchanged (exports added) into `synthetic-docker-fixtures.mjs` so both test files share it.

## Evidence sources
| Audit source | Meaning | Not evidence of |
|---|---|---|
| SYNTHETIC_OPERATOR_INPUT | test-supplied request and allowlist | developer approval |
| FIXTURE_READER_CHECKED_BY_GITHUB_EVIDENCE_CONTRACT | accepted validator run on fixture responses | independently validated GitHub evidence |
| STRUCTURED_FIXTURE_REVIEW | fixture review applied by the reducer | a real review |
| SIGNED_SYNTHETIC_AUTHORIZATION | Ed25519 grant, ephemeral test key | operator identity or consent |
| ACTUAL_SYNTHETIC_PROCESS | fixed local Node child process | agent execution or containment |
| FIXTURE_DOCKER_TRANSPORT | fake daemon behind the real guard and harness | Docker behaviour |

Every result carries `independentGitHubEvidence:false`, `actualDockerEvidence:false`, `developerAcceptance:NOT_RECORDED`.

## Durable and transient state
| State or value | Where it lives | After restart | Reload tested in orchestrator tests |
|---|---|---|---|
| CI_PENDING, REVIEW_PENDING | ControllerStore (durable) | reloads | REVIEW_PENDING |
| BLOCKED from failed CI refresh | ControllerStore (durable) | reloads | no, read back in the same session only |
| CORRECTION_REQUIRED | SignedSyntheticCoordinator (durable) | reloads | yes |
| CORRECTION_AUTHORIZED with lease RESERVED, STARTING, RUNNING or FINISHED | SignedSyntheticCoordinator (durable) | reloads; never auto-recovered | STARTING, FINISHED |
| BLOCKED with QUARANTINED lease | SignedSyntheticCoordinator (durable) | reloads | no, read back in the same session only |
| READY_FOR_ACCEPTANCE | returned result only (transient) | lost; ControllerStore shows REVIEW_PENDING | not applicable |
| BLOCKED from the review (incomplete, blocking, out of scope, stale identity) | returned result only (transient) | lost; ControllerStore shows REVIEW_PENDING | not applicable |
| Handoff descriptors, orchestrator audit list, Docker fixture result | returned result only (transient) | lost | not applicable |

A transient outcome must not be treated as a recorded decision. In particular, a blocking review does not durably block the ControllerStore unit.

Fixture-only evidence: CI responses, review content and the Docker daemon. The only actual execution observed is the fixed local Node process.

## Acceptance matrix
Verification: `node --test tools/ai-controller/*.test.mjs` on Node 22.23.2: 172/172 (160 existing, 12 new).

| ID | Evidence (test name prefix) | Status |
|---|---|---|
| A1 | "A1 A5 A8 PASS review" | PASS |
| A2 | "A2 A5 A6 A8 A9 signed correction": one FINISHED lease, coordinator audit INITIALIZE→RESERVED→STARTING→RUNNING→FINISHED, second grant refused | PASS |
| A3 | "A3 review claiming another…", "A3 evidence that moved…" (failed run, moved base, new attempt, changed spec blob) | PASS |
| A4 | "A4 both stores reload…", "A4 A7 interrupted start…" | PASS, see limits |
| A5 | four disabled flags asserted on both handoff descriptors | PASS |
| A6 | success with confirmed cleanup; unsafe inspection and failed cleanup consume no grant | PASS (fixture only) |
| A7 | seven tests tagged "A7" | PASS |
| A8 | no ACCEPT event or publish/merge entry point; `nextAction` flags false | PASS |
| A9 | audit order and sources asserted; signature and key material absent from results | PASS |
| A10 | local suite | PASS locally |
| A10 | full GitHub CI | NOT RUN (commit/push not authorized) |
| DoD | independent source review | NOT RUN |

## Tested implementation identity
Baseline `51ad50e18e3212543926382ebdc47c0b78923232`. The 172/172 result applies to:

| Object | Git ID |
|---|---|
| tree `tools/ai-controller` | `7432f0796b08220333456aa644c9632bd3f67f29` |
| `synthetic-orchestrator.mjs` | `d973ed6c4ff90ba93e4ad5b06faeb2a13e5abac6` |
| `synthetic-orchestrator.test.mjs` | `b65f465cf7d3c2103bd4df395e0ad181f78a543b` |
| `synthetic-docker-fixtures.mjs` | `6881fc9cfb8b7312e6f3c65036c0cd34e6ed90c9` |
| `synthetic-docker-harness.test.mjs` | `776222e063f734ead741756cf1d4723b51105e8c` |

SHA-256 of `git diff --binary --full-index --no-ext-diff --no-color <baseline> <commit> -- tools/ai-controller`: `aa918e492e99ba67c3bbd320758852e2580b0d90a07dfda7af689c8439cd7c59`.

Fixture extraction check: the moved block is textually identical to the baseline apart from added `export` keywords, the test bodies are identical, and the 33 harness test results match between baseline and this change. All 160 baseline test names pass unchanged; 12 are added.

## Limits
- READY_FOR_ACCEPTANCE and the PASS/blocked review outcome are not durable: ControllerStore has no review ingestion and stays REVIEW_PENDING. Adding it needs a separate approval.
- The two SQLite files are independent. A crash between controller sync and coordinator initialization leaves only the controller unit; there is no reconciliation, and re-initializing the same PR is rejected.
- Evidence can still change between the recheck and the grant reservation.
- The fixture Docker preflight is not bound to the grant; the authorized execution is the fixed Node process.
- Existing leases are never auto-recovered; quarantine needs an explicit `recoverUncertain` call.

## Post-publication record (2026-12-03)
The sections above describe revision `0cbe43b8592b6852f72621c31bf9df1a9875d9b1` as published and are kept unchanged.

Hosted CI for that revision: Archloom CI run 47120337587 (Secret scan, Quality checks, Archloom CI gate) and controller run 47120337558 (`policy-test`, 172/172), all successful. This replaces the two NOT RUN rows of the acceptance matrix for that revision only.

Independent review findings:
- G1: a grant signed for another PR was executed against that PR while the orchestrator reported on the caller's PR.
- G2: the outcome after the lifecycle call was attributed by comparing the persisted lease nonce with the grant nonce, so a rejected invocation could report another invocation's reservation and execution. The statement "outcome read from persisted coordinator state" under Composition is superseded.

Corrections, the regression tests that fail on `0cbe43b`, and all later evidence are in `06-synthetic-pipeline-completion.report.md`. The test total there is 194 (these 172 plus 22). Result fields added there (`invocation`, `leaseOwnership`, `durability`, `preflight`, `authorizedExecution`) extend the results described above; `status`, `leaseStatus`, `runtime`, `handoff`, `next`, `audit` and `evidence` keep their meaning.
