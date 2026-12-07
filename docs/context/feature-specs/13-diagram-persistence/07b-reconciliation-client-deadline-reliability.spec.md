# Feature 13.07b — Reconciliation Client Deadline Reliability

## Metadata

Product: Archloom

Feature: 13.07b

Status: APPROVED — developer approval in ChatGPT of R1–R11, D1–D18, proposed shared-helper reuse, deadline defaults, testing scenarios and dry-run-only operational boundaries; specification-only publication authorized. Merge and implementation are not authorized yet.

Integration branch: dev

Planning baseline:
`e15fb63c2fc41e5ab5c9883bbfae44af02b2dd4e`

Proposed specification branch:
`docs/reconciliation-client-deadline-spec`

Proposed implementation branch:
`fix/reconciliation-client-deadline`

Companion report:
`07b-reconciliation-client-deadline-reliability.report.md`

Implementation prerequisite:

Feature 13.07a must be independently reviewed, accepted and merged before this correction begins.

## 1. Objective

Correct the confirmed stalled-response deadline reliability defect in the Diagram Service project-existence client.

Preserve authoritative Project Service existence verification, the existing two-second default deadline, exact request binding and fail-closed cleanup protection.

Reuse the verified deadline and transport cancellation behavior established by Feature 13.07a where appropriate.

Do not introduce new operational reconciliation or historical cleanup capability.

## 2. Background and evidence

Existing implementation:

`apps/diagram-service/src/reconciliation.ts`

Planning baseline source blob:
`00dc82868d328a53e0fd066b311420ac0691b6e0`

Existing regression tests:

`apps/diagram-service/src/reconciliation.spec.ts`

Planning baseline test blob:
`41325f16553c21d8ad18712252e4986915b5057d`

Feature 13.07a's adjacent-client audit reportedly established:

- Eight of eight stalled-body calls remained pending under forced garbage collection.
- Zero server-observed closures.
- The defect reproduced both before and after the 13.07a authorization-specific correction.
- No MISSING outcome was observed in that scenario.

The reconciliation client uses AbortSignal.timeout() and the shared readJson helper.

The existing source does not explicitly enforce monotonic elapsed time after response-body parsing.

A late valid existence response is therefore an additional verification concern, not an established deletion incident.

The exact internal Node transport mechanism remains unproven.

Use the accepted 13.07a report and its published sanitized diagnostic evidence as implementation prerequisites once available.

## 3. Governing existing contracts

Feature 13.06 A5 and D19 remain authoritative:

- Project Service is the authoritative source of project existence.
- No direct cross-service database access.
- Generic access-denied responses and HTTP 404 responses are insufficient proof of project deletion.
- Uncertain existence must fail closed.
- Existing historical records remain dry-run only.
- Cleanup of existing data requires separate explicit developer authorization.
- Actual cleanup tests are limited to newly created isolated synthetic fixtures.
- Existing tombstone, transaction, lock and deletion provenance contracts remain unchanged.

Feature 13.07a establishes the applicable authorization deadline and response cancellation correction.

## R1 — Reproduce before correction

Reproduce the reconciliation-client deadline defect using the accepted post-13.07a baseline.

Use controlled local HTTP fixtures, synthetic project identities and generated signing keys.

Exercise stalled headers, stalled bodies, partial response trickle and forced garbage collection.

Record the pinned Node runtime, actual commands, caller timings and server-observed transport cleanup.

Preserve historical failure evidence.

Distinguish observed defects from inferred transport internals.

If reproduction is intermittent, document the original evidence and current reproducibility limitations.

Do not rely exclusively on mocked transport behavior.

## R2 — One total existence-request deadline

Preserve the existing default timeout of 2,000 ms.

Preserve the existing optional timeoutMs argument and its legitimate test usage.

Count the total request budget from function entry.

Include:

- Endpoint validation.
- Existence-token signing.
- Connection establishment.
- Request transmission.
- Response headers.
- Response-body consumption.
- Parsing.
- Response identity and shape validation.

Use monotonic elapsed-time accounting.

If synchronous work exhausts the budget, send no HTTP request.

Partial response progress must not extend the deadline.

Never return EXISTS or MISSING for a response whose validation completes outside the deadline.

Document normal event-loop scheduling limitations.

## R3 — Caller completion and transport cancellation

Return UNCERTAIN when the deadline expires.

Reuse the verified 13.07a cancellation mechanism where appropriate.

Do not rely solely on AbortSignal.timeout().

Ensure that:

- Caller completion is independently bounded.
- Pending response-body reads are cancelled safely.
- The affected request is aborted or otherwise released through the approved transport mechanism.
- Cleanup rejection cannot prevent remaining required cleanup.
- Cleanup promises cannot hold the caller indefinitely.
- Late responses and promise settlements are handled safely.
- No unhandled promise rejection occurs.

Verify actual HTTP resource cleanup separately from caller completion.

Do not introduce automatic retries.

Do not replace the existing transport or add dependencies without approval.

If the accepted 13.07a mechanism cannot safely support reconciliation, stop and report the architectural conflict.

## R4 — Narrow reuse and response-body bounds

Reuse the accepted bounded response-reading behavior.

Preserve the existing 1,024-byte response size limit.

Preserve UTF-8 byte accounting.

Reject incomplete, oversized and malformed response bodies.

Avoid duplicate implementations of verified deadline and cancellation logic where a small shared helper is appropriate.

A narrow helper extraction is permitted only if it preserves the accepted 13.07a authorization behavior.

Any shared-helper change requires complete relevant authorization regression verification, including forced-GC and transport cleanup tests.

Do not create a general-purpose cross-service HTTP framework.

Do not introduce a new global HTTP connection policy.

Do not represent the application-level byte limit as an absolute transport-memory limit.

## R5 — Authoritative existence proof

Preserve the projectExistence interface and Existence outcome type.

Preserve the existing signed existence request, endpoint restrictions and redirect refusal.

The Project Service remains authoritative.

A valid existence response requires:

- HTTP status 200.
- Complete valid JSON object.
- Exactly the existing projectId and exists fields.
- Exact match to the requested project identity.
- Boolean exists value.
- Complete validation within the total deadline.

Return EXISTS only for an exact in-time response with exists equal to true.

Return MISSING only for an exact in-time response with exists equal to false.

Every other result is UNCERTAIN.

In particular, these must never become MISSING:

- HTTP 404.
- HTTP 403.
- HTTP 401.
- HTTP 503.
- Invalid service credentials.
- Incorrect project identity.
- Missing or additional response fields.
- Malformed JSON.
- Partial or oversized response.
- Transport failure.
- Timeout.
- Complete negative response arriving after the deadline.

Do not cache existence decisions.

Do not retry existence requests automatically.

## R6 — Preserve reconciliation and deletion boundaries

Do not modify reconciliationDryRun business behavior.

Preserve its read-only classification of stored diagrams without deletion markers.

Preserve its existing sequential existence-check behavior.

Do not add batch concurrency, scheduling or background reconciliation.

Do not modify reconcileMissingProject transaction, lock, tombstone, provenance or deletion logic.

EXISTS and UNCERTAIN must continue to refuse cleanup.

A valid MISSING result remains subject to all existing cleanup authorization and database safety requirements.

Do not expose a new operational cleanup entry point.

Do not execute historical reconciliation against ordinary existing records.

Only existing approved isolated synthetic-fixture regression tests may exercise actual cleanup.

Do not clean previously retained historical or synthetic data without separate authorization.

This unit does not authorize database cleanup operations.

## R7 — Repeated and concurrent transport verification

Use actual controlled HTTP transport.

Proposed minimum scenarios:

- Ten sequential stalled-body calls without forced garbage collection.
- Ten sequential stalled-body calls with forced garbage collection.
- Twenty concurrent stalled-body calls.
- Stalled response headers.
- Periodic partial-body trickle.
- A late exact exists:false response.
- A late exact exists:true response.
- Oversized and malformed response bodies.
- A healthy EXISTS response after a timeout.
- A healthy MISSING response after a timeout.
- Concurrent healthy and stalled existence requests.

Record caller completion and transport resource cleanup separately.

Verify server-observed closure, retained request work, timer behavior and unhandled rejections.

Distinguish legitimate idle connection reuse from abandoned active HTTP operations.

Do not use fixture teardown as the sole proof of application-driven cleanup.

## R8 — Cleanup safety regression

Verify that uncertain existence cannot lead to database deletion or tombstone creation.

Cover:

- Timed-out existence request.
- Incomplete response.
- Malformed response.
- Wrong project identity.
- Late valid negative response.
- Valid EXISTS result.

Use narrow unit-level safety assertions and relevant existing isolated synthetic-fixture tests.

Verify that the existing dry-run result classifies uncertain records appropriately without modifying stored data.

Preserve the accepted synthetic MISSING cleanup behavior through existing regression tests where safely available.

Do not change existing deletion authority or execute ordinary historical cleanup.

## R9 — Security and isolation

Use generated synthetic signing credentials and synthetic identities.

Use controlled loopback HTTP fixtures.

Do not log or publish service tokens, private keys, actual project identities, sensitive database data or unsanitized transport errors.

Do not access ordinary Redis instances.

Do not modify ordinary PostgreSQL or Kafka resources.

Do not change database grants or introduce migrations.

Preserve existing worktrees, credentials and running services.

Use explicitly owned test fixtures and remove only those resources.

## R10 — Regression verification

Run existing reconciliation tests without weakening expected outcomes.

Run the corrected transport tests under forced garbage collection.

Run applicable Diagram Service unit and isolated database-profile integration tests.

Verify existing deletion and historical reconciliation safety contracts.

If shared deadline or body-reader code changes, rerun all relevant 13.07a authorization regressions, including:

- Existing authorization request binding.
- Role and action validation.
- Total deadline.
- Stalled headers and bodies.
- Forced-GC reproduction.
- Actual transport cancellation.
- Sequential and concurrent resource cleanup.

Run typecheck, lint, build and applicable dependent-project checks.

Do not relax timeouts or security assertions to obtain passing results.

Preserve actual failure evidence.

## R11 — Workflow and reporting

Publish the approved specification through a separate documentation-only PR.

Use the actual repository task-policy classification.

Expected mode: STRICT, subject to verification.

Implement only after accepted Feature 13.07a is merged.

Prepare a separate implementation branch and one implementation PR.

Prepare the implementation report, architecture update, specification index and tracker update.

Preserve original diagnostic evidence and all prior review exceptions.

Do not modify or restart PR #52's terminal review task.

Do not consume Feature 13A.02's correction budget.

Implementation publication, review and developer acceptance remain separate gates.

## Proposed implementation scope

- apps/diagram-service/src/reconciliation.ts, limited to projectExistence and necessary imports.
- apps/diagram-service/src/reconciliation.spec.ts.
- Narrow shared deadline or body-reader helper within Diagram Service, if necessary.
- Existing access-client.ts only where needed for approved shared-helper reuse.
- Relevant helper and authorization regression tests.
- Scoped controlled HTTP and forced-GC test fixtures.
- Relevant reconciliation safety regression tests.
- docs/context/architecture.md.
- docs/context/progress-tracker.md.
- docs/context/feature-specs/README.md.
- Matching implementation report and sanitized evidence.

Materially expanded scope requires separate approval.

## Functional Definition of Done

| ID | Requirement |
|---|---|
| D1 | Accepted 13.07a prerequisite, approved specification, integration baseline and actual task policy verified. |
| D2 | Original reconciliation stall reproduced or reproducibility limitations accurately documented. |
| D3 | One total 2,000 ms default deadline covers validation, signing, transport, body reading and response validation. |
| D4 | No HTTP request sent when synchronous work exhausts the deadline. |
| D5 | Stalled headers and incomplete or trickling bodies return UNCERTAIN within measured deadline tolerances, including forced GC. |
| D6 | Actual request and response-body cancellation verified; sequential and concurrent failures do not accumulate abandoned active work. |
| D7 | The 1,024-byte response limit and malformed-response rejection remain intact. |
| D8 | Late valid positive and negative existence responses both return UNCERTAIN. |
| D9 | Exact valid in-time exists:true and exists:false responses preserve EXISTS and MISSING outcomes. |
| D10 | Existing signed existence request, endpoint restrictions, redirect refusal and exact request binding remain intact. |
| D11 | No automatic retries or cached existence decisions. |
| D12 | UNCERTAIN and EXISTS refuse cleanup; late or invalid negative responses cannot establish deletion proof. |
| D13 | Existing dry-run classification and synthetic deletion safety regressions pass; no ordinary historical cleanup executed. |
| D14 | Shared-helper changes, if any, preserve all applicable accepted 13.07a deadline, authorization and resource-cleanup regressions. |
| D15 | Applicable unit tests, isolated database integration tests, typecheck, lint, build and dependent-project checks pass. |
| D16 | Ordinary infrastructure, credentials, grants and existing data remain unchanged; isolated fixtures cleaned up. |
| D17 | Exact scoped diff, secret scanning, policy, hosted CI and independent review pass. |
| D18 | Report, architecture, specification index and tracker accurately record results, evidence and limitations. |

## Visual Definition of Done

Not applicable. No UI changes.

## Out of scope

- Historical cleanup execution.
- New reconciliation entry points.
- Reconciliation batch scheduling or parallelization.
- Changes to deletion transactions, advisory locks or tombstone logic.
- Cross-service database access.
- Authorization policy redesign.
- Authorization or existence caching.
- Notification Service implementation changes.
- New dependencies without approval.
- Global HTTP-agent configuration.
- Redis transport correction.
- Ordinary cache activation.
- Actual diagram or historical-version caching.
- Database migrations and privilege changes.
- Cloud deployment.
- UI changes.
- Changes to PR #52 or its terminal review state.

## Final report

Return exact tested revision, actual test commands, R1–R11 and D1–D18 mapping, original and corrected reproduction results, caller timing, forced-GC evidence, actual transport cleanup measurements, deletion-safety regressions, shared-helper compatibility and remaining limitations.

Do not declare the unit accepted before developer review and manual merge.

13A.02 corrective continuation remains separately authorized work.
