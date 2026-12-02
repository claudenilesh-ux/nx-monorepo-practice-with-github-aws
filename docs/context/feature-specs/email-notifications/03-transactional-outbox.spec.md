# 12A.3 — Transactional Outbox

**Status:** Proposed for approval. Depends on 12A.1 and 12A.2 PASS.

## 1. Objective

Save a new project access grant and its event atomically; publish the event to Kafka independently of the HTTP request.

## 2. Architecture

```text
Share API --> Project DB transaction (membership + outbox)
                         |
              Independent Project-owned publisher --> Kafka
```

## 3. Requirements

### Event contract

- Topic: `archloom.project-access-granted.v1`; message key: `projectId`.
- Shared versioned contract and runtime validator in `libs/notification-events/`; no shared Kafka client.
- Example payload (synthetic identifiers):

```json
{
  "eventId": "11111111-1111-4111-8111-111111111111",
  "eventType": "PROJECT_ACCESS_GRANTED",
  "schemaVersion": 1,
  "projectId": "22222222-2222-4222-8222-222222222222",
  "grantId": "33333333-3333-4333-8333-333333333333",
  "recipientUserId": "user_example",
  "role": "EDITOR",
  "occurredAt": "2026-11-29T07:00:00.000Z"
}
```

- UUID event/project/grant IDs; bounded nonempty opaque recipient ID (max 256 characters proposed); role `EDITOR` or `VIEWER`; UTC RFC3339 time; max encoded payload 16 KiB. Validate key, type/version and timestamp (future tolerance 60s). No email, project names, credentials or tokens.
- Use existing `ProjectCollaborator.id` as grant generation, verify immutability on role change and fresh UUID on regrant; never explicitly reuse it. No extra generation column unless separately approved.

### Atomic grant

- Preserve owner checks, verified-recipient lookup, limiter, duplicate handling and existing `201 { collaborator: ... }` response. Recheck ownership/project existence in the transaction; no external calls inside it.
- Introduce `ProjectOutbox` with eventId PK, unique grantId, immutable payload, occurredAt, status (PENDING/PROCESSING/PUBLISHED), attemptCount, nextAttemptAt, claimToken, leaseExpiresAt, safe lastErrorCode, createdAt, updatedAt, publishedAt. Index due work and expired leases; no cascading foreign key to project or membership.
- Capture enabled explicitly for the approved isolated/local integration only; default disabled. When enabled, membership and outbox insert commit together or both roll back. Never publish within the grant request.
- No events for duplicates, rejected grants, role changes, removals, rename, copy link or existing memberships. No backfill. Revoke/regrant creates a new grant identity/event.

### Publisher

- Independently runnable Project Service entry point; bounded claims in a short transaction using `FOR UPDATE SKIP LOCKED` or equivalent atomic conditional update. Fresh claim token and 60s lease; recover expired claims.
- Publish outside transaction with all-replica acknowledgement and supported producer idempotence. Only mark PUBLISHED after ack with matching claim token. Retry failure with the same eventId/payload; stale claims cannot overwrite newer state. At-least-once, not exactly-once.
- Proposed defaults: poll 2s, batch max 20, publish deadline 10s per record, exponential retry 1–60s with jitter. Ensure each claim is processed or renewed within its lease; bounded concurrency and graceful shutdown.
- No automatic purge or terminal drop of unpublished events. Safe error codes and backlog/age visibility; no raw payloads or secrets in logs. Late publication permitted; future consumer/delivery must enforce grant-time expiry (proposed 1 hour, unit 04/06).
- Environment configuration follows existing conventions; proposed `PROJECT_OUTBOX_ENABLED`, `KAFKA_BROKERS`. Fail closed for unsafe targets; local publisher/test commands must not target cloud or notification databases. Default application startup remains unchanged.

## 4. Files

- `apps/express-api/src/app/projects/projects.service.ts`, `projects.routes.ts` only if necessary; existing project access/integration tests.
- `apps/express-api/prisma/schema.prisma`, `prisma/migrations/` — additive migration; guarded admin migration and explicit runtime CRUD grants only on the outbox table as needed, no DDL privileges.
- Proposed `apps/express-api/src/outbox-publisher.ts` and focused tests/target configuration; `libs/notification-events/` contract and tests; safe env example and README as needed.
- Architecture guide and existing progress tracker row. Use installed compatible Kafka client if available; otherwise report proposed pinned dependency for approval before adding it.

## 5. Out of scope

Notification consumer/jobs, service authentication, email, DLT delivery, UI changes, Redis, AWS, historical backfill, cleanup/retention automation. No main database writes or migration without separate authorization. No cloud writes. Project integration prerequisite approval required by overview; isolated implementation/testing first. Preserve all Feature 12 D1–D6 gates.

## 6. Definition of Done

- [ ] Contract rejects invalid IDs/roles/version/key/time/oversize; payload contains only approved fields.
- [ ] Real isolated `archloom_test` transaction proves grant + event atomicity, rollback on outbox failure, duplicate/concurrent grant protection, no events for excluded actions, and revoke/regrant fresh identity. Verify disabled capture preserves sharing.
- [ ] Real local Kafka test uses a separate disposable topic and synthetic events; verify ack, broker failure/recovery, duplicate publication after ack-before-update, concurrent claims, expired lease and stale token rejection; no live business-topic test messages.
- [ ] Test guards reject dev/cloud/notification DB; use existing guarded admin migration workflow, restricted test runtime role and explicit grants. Never reset DB or remove volumes.
- [ ] Focused tests, Prisma validation/generation, lint, typecheck, isolated build and diff check pass; document publisher start/stop and exact environment settings.
- [ ] Chrome DevTools MCP: authorized local isolated sharing fixture verifies existing UI/API behavior and response; no main/cloud writes. If unavailable, report BLOCKED for this check; do not waive it.
- [ ] Update tracker with verified results only; clean up disposable test fixtures/topic only. No commits or pushes.
