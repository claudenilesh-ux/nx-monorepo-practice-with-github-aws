# Feature 13.07a — Authorization Client Deadline Reliability

## Metadata

Product: Archloom

Feature: 13.07a

Status: APPROVED — developer approval in ChatGPT of R1–R11, D1–D18, proposed testing scenarios, scope boundaries and specification-first publication workflow; specification-only publication authorized. Merge and implementation are not authorized yet.

Integration branch: dev

Planning baseline:
`ce1819aad45f65106c4c362b26d9950c637bf13a`

Proposed specification branch:
`docs/authorization-client-deadline-spec`

Proposed implementation branch:
`fix/diagram-access-deadline`

Companion report:
`07a-authorization-client-deadline-reliability.report.md`

## 1. Objective

Correct the existing Diagram Service authorization-client deadline reliability defect discovered during Feature 13A.02 verification.

Preserve the existing two-second total authorization deadline, live authorization, request binding and fail-closed behavior.

Ensure an incomplete or stalled HTTP response body cannot retain the caller indefinitely.

Ensure abandoned request work is cancelled and released appropriately.

Complete this unit before final Feature 13A.02 acceptance.

## 2. Background and evidence

The existing access client uses AbortSignal.timeout() and an elapsed-time check after reading the response body.

Reported controlled experiments against the unchanged implementation established:

- Without forced garbage collection: one of ten calls remained pending beyond five seconds.
- With forced garbage collection: ten of ten remained pending beyond five seconds.
- Control without response headers: ten of ten returned approximately within two seconds.
- One extended observation returned UNAVAILABLE after approximately 301.6 seconds.
- The existing Jest stalled-body test can reproduce the failure without cache code.

Evidence:
Feature 13A.02 PR #52, revision `1d3625f8a160c64103cecfd5b4e68e138df68bde`.

Published evidence:
`docs/context/feature-specs/13a-redis-caching/evidence/02-transport-measurements.txt`

The exact Node or fetch implementation mechanism remains unproven.

No authorization bypass was demonstrated.

## 3. Dependencies

- Accepted Feature 13.02 authentication and authorization contracts.
- Accepted Feature 13.03–13.07 persistence and lifecycle contracts.
- Existing Project Service access authority.
- Existing Diagram Service access-client regression tests.
- Pinned Node runtime.
- Existing Nx and Jest tooling.

## R1 — Reproduce before correction

Reproduce the reported defect using the current unchanged authorization client and a controlled local HTTP server.

Exercise stalled response headers, incomplete response bodies and forced garbage collection.

Record the exact runtime version, timing configuration, test commands and observed outcomes.

Preserve the original failing evidence.

Distinguish an observed failure from an inferred root cause.

Do not rely exclusively on mocks.

Do not increase test timeouts to hide the failure.

## R2 — One total request deadline

Preserve the existing default 2,000 ms total authorization deadline.

The same deadline covers:

- Configuration validation.
- Token signing.
- Connection establishment.
- Response headers.
- Reading the response body.
- Parsing.
- Response validation.

Use monotonic elapsed-time accounting.

Do not create independent two-second budgets for each stage.

If synchronous validation or signing consumes the budget, send no network request.

Partial body progress must not extend the total deadline.

A response completed outside the deadline must never produce ALLOWED, FORBIDDEN or NOT_FOUND.

Document event-loop scheduling limitations. Do not claim hard real-time execution guarantees.

## R3 — Independent caller completion and transport cancellation

The authorization call must complete with UNAVAILABLE when the total deadline expires.

Do not rely solely on AbortSignal.timeout() to establish caller completion.

Investigate an explicitly owned AbortController and a separately enforced total deadline.

Preserve the cancellation mechanism until the entire operation has settled or been abandoned.

Cancel or destroy the affected HTTP request and response body appropriately.

Observe late promise settlements without creating unhandled rejections.

A timed-out request must not later alter the returned authorization result.

Do not wait indefinitely for cancellation or cleanup operations.

Verify actual cancellation behavior on the pinned Node runtime.

A Promise.race that leaves unbounded background HTTP work is insufficient.

If the existing fetch transport cannot satisfy these requirements, report the architecture conflict before introducing a different transport or dependency.

## R4 — Bounded response-body reader

Preserve the existing maximum response size of 1,024 bytes.

Reject oversized, incomplete, malformed and unsupported response bodies.

Preserve UTF-8 byte-based size accounting.

Ensure reader operations cannot block caller completion indefinitely.

Handle response-stream cancellation and reader ownership safely.

Do not accumulate unlimited response chunks.

Release reader locks when appropriate.

Do not await an unbounded cancellation promise.

Verify that valid complete response bodies continue to parse correctly.

The application-level byte limit must not be misrepresented as an absolute bound on internal HTTP transport buffers.

## R5 — Authorization correctness

Preserve existing authorization behavior exactly.

Project Service remains authoritative.

Maintain:

- Signed service requests.
- Exact request identity binding.
- Existing endpoint restrictions.
- Existing redirect refusal.
- Existing allowed HTTP statuses.
- Exact response shape validation.
- Existing permitted role and action checks.

Preserve outcomes:

- ALLOWED, with a valid authorized role.
- FORBIDDEN.
- NOT_FOUND.
- UNAVAILABLE.

Timeouts, malformed responses, transport errors and invalid service credentials must fail closed.

Do not introduce retries.

Do not cache authorization results.

Do not weaken authentication, role validation or request binding.

Do not disclose protected diagram content on unavailable authorization.

## R6 — Caller and API contract preservation

Preserve the existing resolveDiagramAccess interface and outcome types.

Existing diagram endpoints must retain their established mapping of unavailable authorization to the service-unavailable contract.

Do not change successful diagram read, save, version-preview or restore response contracts.

No UI changes.

No new public diagnostic endpoints.

Do not change Project Service access decisions.

## R7 — Resource cleanup and concurrency

Verify that deadline expiry does not accumulate abandoned response readers, timers or pending HTTP operations.

Exercise repeated and concurrent requests against controlled stalled servers.

Proposed test scenarios:

- Ten sequential stalled-body requests with forced garbage collection.
- Ten sequential stalled-body requests without forced garbage collection.
- Twenty concurrent stalled-body requests.
- A healthy request immediately after a timed-out request.
- A complete valid reply arriving after the deadline.
- A never-ending partial response below the byte limit.
- A response exceeding the 1,024-byte limit.

Verify caller completion and underlying resource cleanup separately.

Record actual retained sockets, active requests, timers and unhandled rejection observations.

Distinguish legitimate idle keep-alive sockets from abandoned active requests.

Any connection-sharing behavior must not cause the cancellation of one request to corrupt another valid authorization outcome.

Do not introduce an unbounded application retry queue or background task queue.

Do not introduce global HTTP connection-policy changes without approval.

## R8 — Adjacent timeout-pattern audit

Inspect the related timeout patterns in:

- apps/diagram-service/src/reconciliation.ts
- apps/notification-service/src/app-origin.ts

The current reconciliation client shares the readJson response-body helper and uses AbortSignal.timeout().

The Notification Service origin verifier uses a five-second AbortSignal.timeout() and cancels the response body.

These similarities do not establish that either client has the same runtime defect.

Use controlled synthetic tests to determine whether additional defects exist.

For reconciliation:

- Preserve the EXISTS, MISSING and UNCERTAIN outcomes.
- Never interpret a timed-out, malformed or incomplete reply as MISSING.
- Preserve the dry-run-only operational boundary.
- Do not execute historical reconciliation cleanup.

For Notification Service:

- Preserve HTTPS origin validation, TLS validation and redirect policy.
- Do not contact ordinary external services or send real emails.

This unit authorizes diagnosis and reporting of adjacent defects only.

Do not modify reconciliation.ts or app-origin.ts without separate scope approval.

If a change to the shared readJson helper affects reconciliation behavior, run the existing reconciliation regressions and establish compatibility.

## R9 — Security and observability

Do not log service tokens, private keys, request bodies, project identities, credentials or unsanitized transport errors.

Use fixed, sanitized diagnostics where necessary.

Preserve existing service-access security boundaries.

Use generated synthetic signing keys and controlled loopback HTTP fixtures.

Do not contact ordinary Project Service sessions for failure testing.

## R10 — Regression verification

Run the existing authorization-client test suite without relaxing its timeout expectations.

The existing stalled-body test expects:

- UNAVAILABLE.
- Approximately the two-second default deadline.
- Completion below its existing three-second assertion.
- Exactly one network request.

Preserve these expectations.

Test the corrected behavior under forced garbage collection using actual HTTP transport.

Verify all existing role and request-binding tests.

Run relevant Diagram Service unit and isolated integration tests, typecheck, lint and build.

Run relevant dependent-project verification selected by the actual CI policy.

Preserve existing regression evidence and record any remaining intermittent failures.

## R11 — Workflow

Publish the approved specification through a specification-only documentation PR before creating the implementation branch.

Use the actual task-policy classification.

Expected implementation mode: STRICT, subject to verification.

Keep this fix separate from PR #52.

Prepare a matching implementation report, sanitized evidence, architecture documentation and tracker update.

Implementation commit, push, review and merge each require applicable authorization.

After this unit is accepted and merged, reconcile PR #52 with the updated integration branch and rerun its required verification.

Do not retrospectively mark the original failing 13A.02 test run as successful.

## Proposed implementation scope

- apps/diagram-service/src/access-client.ts
- apps/diagram-service/src/access-client.spec.ts
- Narrow deadline or response-body helper within the Diagram Service, if necessary.
- Tests for that helper.
- Scoped synthetic HTTP and garbage-collection regression fixtures.
- Existing reconciliation regression tests, without unrelated implementation changes.
- docs/context/architecture.md
- docs/context/progress-tracker.md
- docs/context/feature-specs/README.md
- Matching implementation report and sanitized evidence.

Existing reconciliation and Notification Service implementation changes require separate approval.

## Functional Definition of Done

| ID | Requirement |
|---|---|
| D1 | Approved specification, integration baseline, relevant dependencies and actual task policy verified. |
| D2 | Original stalled-body failure reproduced, or its reproducibility limitations documented against the published evidence. |
| D3 | Default total deadline remains 2,000 ms and includes signing, transport, body reading and validation. |
| D4 | No request is sent when synchronous work exhausts the deadline. |
| D5 | Stalled response headers return UNAVAILABLE within the existing timing expectations. |
| D6 | Stalled and partial response bodies return UNAVAILABLE within the existing timing expectations, including under forced garbage collection. |
| D7 | Oversized, incomplete and malformed bodies fail closed; the 1,024-byte limit is preserved. |
| D8 | Late successful replies cannot become authorized outcomes. |
| D9 | Existing authentication, request-binding, redirect and role validation regressions pass. |
| D10 | No automatic authorization retries or cached authorization decisions. |
| D11 | Repeated and concurrent stalled requests complete without unbounded retained work, abandoned timers or unhandled rejections. |
| D12 | Actual transport cancellation and response-stream cleanup verified; subsequent healthy requests succeed. |
| D13 | Existing diagram endpoint unavailable-authorization behavior and successful response contracts preserved. |
| D14 | Adjacent reconciliation and Notification Service timeout-pattern audit documented; confirmed additional defects require separately approved correction. |
| D15 | Existing applicable unit and isolated integration tests, typecheck, lint and build pass. |
| D16 | No ordinary infrastructure, private credentials, database grants, migrations or real email changes. |
| D17 | Exact scoped diff, secret scan, whitespace checks, policy, hosted CI and independent review pass. |
| D18 | Implementation report, architecture, index and tracker accurately record verification and limitations. |

## Visual Definition of Done

Not applicable. No UI changes.

## Out of scope

- Redis transport correction.
- Cache integration.
- Authorization caching.
- Authorization policy redesign.
- Project Service authorization logic changes.
- New dependencies without approval.
- Global fetch or HTTP-agent reconfiguration.
- Historical reconciliation execution.
- Notification delivery changes.
- Real emails.
- Database migrations.
- Cloud deployment.
- Unrelated application refactoring.
- Feature 13A.03 or later implementation.

## Final report

Return exact tested revision, actual commands, D1–D18 mapping, original and corrected reproduction results, forced-garbage-collection evidence, caller timing measurements, transport cancellation evidence, resource-cleanup evidence, adjacent-client audit results and remaining limitations.

The fix is not accepted until developer review and manual merge.

Final 13A.02 acceptance remains pending until its transport correction and relevant authorization regression verification are complete.
