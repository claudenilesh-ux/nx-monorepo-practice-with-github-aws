# Feature 13.03 — Diagram Persistence API

**Product:** Archloom
**Status:** APPROVED — developer approval in ChatGPT, 2026-12-02
**Integration branch:** dev
**Verified baseline:** b272273fa101286359c7cf3ac8eb6d5829c8c9bb
**Feature branch:** feature/diagram-persistence-api

**Specification path:**
docs/context/feature-specs/13-diagram-persistence/03-diagram-persistence-api.spec.md

**Companion report:**
docs/context/feature-specs/13-diagram-persistence/03-diagram-persistence-api.report.md

## Objective

Implement secure backend APIs to load and save complete Archloom diagram snapshots using PostgreSQL JSONB, optimistic concurrency and transactional idempotency.

## Dependencies

- Feature 13.01 foundation accepted.
- Feature 13.02 authentication and authorization accepted.
- Existing React Flow graph and catalog contracts.
- Existing isolated PostgreSQL database and runtime roles.
- Existing Clerk and Project Service permission resolution.
- Verify relevant outstanding security and canvas prerequisites before enabling dependent functionality.

## R1 — Database design

One diagram per project, identified by project UUID.

Use the existing Diagram Service-owned PostgreSQL database and Prisma client.

Create a Diagram model containing projectId, snapshot JSONB, schemaVersion, revision, createdAt, updatedAt and updatedBy.

Create a DiagramSaveOperation model containing projectId, operationId, actorId, requestHash, committed revision and commit timestamp.

Enforce unique project/operation identity and a local foreign key from receipts to their diagram.

Use appropriate database constraints and indexes. Do not create cross-service foreign keys or query the Project Service database.

Runtime roles must have only necessary data permissions. Migration and privilege changes require the applicable explicit developer approval.

Verify actual database and role identity before performing protected persistence operations.

## R2 — Snapshot contract

Persist only stable logical graph data.

Node fields: UUID id, supported componentId, position with finite x and y coordinates.

Edge fields: UUID id, source, target, sourceHandle and targetHandle.

Preserve stable node and edge IDs.

Require schemaVersion 1.

Do not persist selection, dragging state, measured dimensions, DOM data, accessibility labels, viewport or derived rendering properties.

Use the existing catalog as the component-ID authority. Verify the actual catalog before defining the validator; do not add new catalog entries.

## R3 — Snapshot validation

Validate exact request and snapshot structure.

Reject duplicate node IDs, duplicate edge IDs, unsupported component IDs, invalid positions, dangling edges, self-connections, duplicate directed connections and invalid handles.

Allow reverse directed connections and cycles.

Approved limits: 500 nodes, 2,000 edges, 1 MiB request body and absolute coordinate magnitude no greater than 1,000,000.

Reject unknown fields, unsupported schema versions and invalid revision or operation IDs.

No partial writes for invalid snapshots.

## R4 — Load API

GET /api/projects/:projectId/diagram

Reuse accepted Clerk authentication and READ authorization.

Owner, Editor and Viewer may load a diagram. Outsiders are denied.

For an authorized project with no stored diagram, return schemaVersion 1, revision 0, empty nodes and edges, and updatedAt null.

A GET request must not create any database records.

For an existing diagram, return its current snapshot, schema version, revision and updatedAt.

Use Cache-Control: no-store.

## R5 — Save API

PUT /api/projects/:projectId/diagram

Reuse verified Clerk authentication and WRITE authorization.

Accept operationId, expectedRevision, schemaVersion and the full snapshot.

Owner and Editor may save. Viewer is forbidden.

Derive project identity from the route and actor identity from the verified session.

Validate bounded input and obtain fresh WRITE authorization immediately before persistence.

Return operationId, committed revision and commit timestamp.

Successful saves return HTTP 200.

No PATCH or partial graph mutation endpoint.

## R6 — Optimistic concurrency

An absent diagram has logical revision 0.

The first successful save with expectedRevision 0 creates revision 1.

Every accepted new save increments the revision exactly once.

Use an atomic conditional database update against the expected revision.

Handle concurrent initial inserts with a database uniqueness constraint and deterministic conflict handling.

A stale expectedRevision returns 409 REVISION_CONFLICT with the observed currentRevision.

Never silently overwrite, automatically merge or reset revisions.

Verify simultaneous requests across independent service instances.

## R7 — Transactions and idempotency

Update the diagram and insert its successful operation receipt in one database transaction.

An identical retry by the same verified actor, using the same project and operation ID, expected revision, schema version and snapshot, returns the original successful receipt without another update.

Check a matching receipt before rejecting an otherwise stale revision.

Bind receipts to the actor and normalized request fingerprint.

Reject operation ID reuse with a different actor or payload using 409 IDEMPOTENCY_KEY_REUSED.

Use deterministic canonical serialization and SHA-256 or equivalent existing cryptographic functionality. Preserve semantically meaningful array order.

Handle concurrent duplicate requests safely using database uniqueness and transactional reconciliation.

Approved receipt retention: up to 24 hours, with a maximum of 1,000 successful receipts per diagram. Expired or evicted receipts are no longer eligible for guaranteed replay recognition.

An old retry whose receipt is gone must not bypass the revision check.

No automatic conflict retry or new operation ID generated by the server.

If the commit outcome is uncertain, the client can reconcile by retrying the original operation within the supported window.

## R8 — Revocation policy

Use the existing Project Service as the sole role authority.

Do not cache authorization decisions.

After a committed role downgrade or revocation, subsequent authorization checks must enforce the new permission.

A request already granted WRITE permission immediately before its database transaction may complete within bounded local transaction handling.

Do not claim atomic authorization and persistence across independent services.

Every retry, including receipt retrieval, requires fresh authorization.

No distributed locking, shared database transaction or role cache.

## R9 — Error handling

Preserve Feature 13.02 public authentication and authorization contracts.

Return:
- 400 VALIDATION_ERROR for invalid input.
- 401 UNAUTHORIZED for invalid user sessions.
- 403 FORBIDDEN for prohibited actions.
- 404 PROJECT_NOT_FOUND for inaccessible or missing projects.
- 409 REVISION_CONFLICT for stale saves.
- 409 IDEMPOTENCY_KEY_REUSED for mismatched operation reuse.
- 413 PAYLOAD_TOO_LARGE for oversized requests.
- 503 ACCESS_UNAVAILABLE for authorization dependency failure.
- 503 DIAGRAM_UNAVAILABLE for database or persistence dependency failure.

Use sanitized errors. Never expose credentials, SQL, stack traces or private database details.

A timeout does not independently prove that a transaction rolled back; preserve safe retry and reconciliation behavior.

## R10 — Activation and deletion safety

Implement backend persistence for isolated development and test verification.

Use an explicit default-disabled persistence activation gate. Ordinary runtime use must not enable writable diagram APIs before the deletion lifecycle is implemented and accepted in Feature 13.06.

Do not modify Project Service deletion semantics or introduce Kafka cleanup in this unit.

Retain the unauthenticated health endpoint and existing service lifecycle.

Project deletion, tombstones and reliable orphan cleanup remain a mandatory dependent feature.

## Implementation scope

- apps/diagram-service/src/
- apps/diagram-service/prisma/
- Minimal shared logical diagram contract if necessary.
- Focused unit, database and HTTP integration tests.
- Safe environment examples and setup documentation.
- Feature specification index, progress tracker and implementation report.

## Out of scope

Frontend integration, manual save UI, autosave, version history, deletion event consumers, Redis caching, WebSockets, Liveblocks, offline storage, multiple diagrams, Angular changes, cloud infrastructure, launcher redesign and new dependencies.

## Definition of Done

D1 — Approved schema, migration SQL, least-privilege grants and isolated database identity verified.

D2 — Valid snapshots round-trip without data loss; rendering-only fields are excluded.

D3 — Malformed graphs, unsupported schema versions, oversized input and unknown fields are rejected without database writes.

D4 — Authorized empty GET returns revision 0 without creating a database record.

D5 — Initial save creates revision 1; subsequent save and load return the correct snapshot and metadata.

D6 — Simultaneous saves from the same revision produce one accepted update and conflicts for competing updates, including first-save races.

D7 — Identical and concurrent operation retries do not increment revision twice; mismatched reuse is rejected.

D8 — Transaction failure rolls back both snapshot mutation and operation receipt. Uncertain commit outcomes can be reconciled safely.

D9 — Genuine Clerk Owner/Editor/Viewer/Outsider tests verify actual read and write endpoints in isolation.

D10 — Downgrade, revocation, authorized in-flight request behavior and authorization-before-replay are verified.

D11 — Dependency failures, service restart persistence, receipt retention boundaries and database identity protections are verified.

D12 — Default-disabled activation gate verified; ordinary runtime persistence remains unavailable until the deletion lifecycle is accepted.

D13 — Relevant regressions, lint, typecheck, builds, schema validation and diff checks pass.

D14 — Companion report, tracker and specification index include exact commands, test counts, evidence, deviations and unresolved gates.

Visual DoD: Not applicable. This is a backend-only unit.

## Workflow and safeguards

Verify the approved baseline and local working tree before edits.

Obtain explicit authorization for database migrations and privilege changes where required.

Use only isolated test databases and approved local development credentials.

Preserve existing unrelated developer changes.

Do not implement code before specification approval.

Do not commit, push or merge implementation changes without explicit authorization.

Do not begin Feature 13.04 before Feature 13.03 acceptance.

## Approved accompanying contract and repository inspection notes

The approved GET response has exactly schemaVersion, revision, snapshot (nodes and edges), and updatedAt. Empty response has revision 0 and updatedAt null. The PUT body has operationId (UUID), expectedRevision, schemaVersion, snapshot; success has operationId, revision, updatedAt (original committed timestamp on identical replay). REVISION_CONFLICT uses error.code, error.message and error.currentRevision. Snapshot nodes and edges use the fields in R2; handles are out (source) and in (target). Derive rendering fields later in 13.04.

At the verified baseline, apps/next-app/src/app/editor/component-catalog.ts contains exactly these 12 IDs: aws-ec2, aws-lambda, aws-ecs, postgresql, mongodb, aws-dynamodb, aws-api-gateway, load-balancer, aws-cloudfront, aws-s3, frontend, backend. The canvas already generates UUIDs and permits reverse connections and cycles. Maintain validator/catalog parity without importing frontend rendering code into the backend.

The existing Diagram Prisma schema has no models. Preserve separate migration/runtime credentials, guarded migration target, database identity probe and bounded shutdown. The current service exposes only /health. Existing userGuard and projectAccess must protect the new endpoints; validate the bounded save body before the fresh WRITE decision and keep that decision adjacent to transaction admission. Verify actual database/role identity at the protected operation boundary, not merely via an earlier health response.

The isolated activation gate must not become a normal-development opt-in bypass: verify test-profile database identity and isolated Project Service fixtures before enabling test persistence. Ordinary development must remain health-only with respect to diagram persistence until the approved deletion lifecycle. Use guarded local test runtime for 13.03 and dependent isolated integration in 13.04–13.05. Exact gate configuration, transaction bounds, receipt pruning mechanism and race reconciliation implementation are implementation details to document; flag any decision that would change approved behavior before coding it. Do not apply normal-development migrations, change privileges, or reset databases based solely on specification approval. Present the actual migration and grant SQL and obtain applicable authorization first.

---

## Post-approval clarification C1 — receipt retention (2 December 2026)

**Everything above this line is the original approved revision `ef8416213564dd1a838c8fcef401b8c80ce362f3`, unchanged.** This section was added later, on the developer's publication instruction of 2 December 2026, which makes it subject to developer approval. Explicit approval is to be confirmed with Feature 13.03 acceptance. It clarifies R7 and D11 and changes no API contract.

- The 24-hour limit is a strict logical retry-recognition window.
- Expired receipts must never be honoured for idempotent replay.
- Physical deletion may occur during a subsequent successful save of the same diagram.
- The maximum of 1,000 stored receipts per diagram remains enforced.
- Scheduled physical cleanup is deferred for consideration in Feature 13.06.
