# 12A.4 — Notification Consumer

**Status:** Proposed for approval. Isolated development only; 12A.1/02 passed, 12A.3 producer idempotence remains OPEN.

## 1. Objective

Receive project-access events from Kafka and save exactly one durable notification job per grant generation, even when Kafka redelivers an event.

## 2. Architecture

```text
Kafka --> Notification consumer --> Notification PostgreSQL
                                       |-- NotificationJob
                                       |-- EventQuarantine + FailureOutbox
           Commit next offset only after durable DB outcome
```

## 3. Requirements

- Reuse pinned KafkaJS 2.2.4, its reviewed timer patch and the actual 12A.3 shared contract/validator. No new dependencies without approval.
- Independent opt-in consumer process owned by Notification Service; normal health server startup unchanged. Graceful disconnect and bounded retries; no automatic topic creation.
- Future business topic: `archloom.project-access-granted.v1`; group `archloom-notifications-v1`. For this unit use explicit disposable local topic/group and guarded `archloom_notifications_test` only. Never consume the business topic during tests.
- Follow app-local ignored environment configuration and safe examples; separate runtime/test/admin credentials. Proposed settings: `KAFKA_BROKERS`, `KAFKA_GROUP_ID`, `KAFKA_TOPIC`; fail closed on missing or unsafe isolated targets.
- Add independent additive Prisma migration: NotificationJob (eventId PK, unique grantId for this event type, canonical payload fingerprint, validated contract fields, occurredAt, expiresAt, status, safe reason, immutable environment/mode, timestamps). Index relevant identities/status. No direct Project DB access.
- Proposed lifetime: one hour from occurredAt, not ingestion; use UTC clock, shared contract future-skew tolerance and injectable test clock. Expired valid events persist CANCELLED with EXPIRED reason, never PENDING. All jobs in this unit are isolated mock-only; no real-mode promotion or delivery worker.
- Validate bytes/size, JSON, key and shared contract before persistence. Canonical fingerprint covers all validated semantic fields in a deterministic order; no raw email or secrets.
- Atomic insert/dedup: identical event and grant identity plus fingerprint is a harmless replay; differing payload or conflicting event/grant identity is quarantined, never overwrites the original. Enforce database uniqueness and handle concurrent inserts safely.
- Persist malformed/conflicting records in EventQuarantine with unique topic/partition/offset, payload hash, safe reason and timestamp; atomically create one durable FailureOutbox record with stable failure ID. No raw untrusted payload. DLT publishing deferred to 12A.6.
- Disable automatic offset commits. Process sequentially per partition; explicitly commit next offset only after durable job, dedup or quarantine transaction. Use string/BigInt offsets without precision loss. On DB failure stop/pause without acknowledging later offsets; safe replay after commit failure/crash/rebalance.
- Fresh isolated groups start earliest. Existing group missing/expired offsets must fail closed for operator review; no silent reset. Verify actual KafkaJS API behavior.
- Retain jobs, quarantine and failure records; no cleanup or tombstone compaction in this unit. This keeps a single durable identity registry. Before any future cleanup approve replay/restore horizon, atomic tombstone handoff and concurrency tests. Expiry checks remain mandatory before any later send.
- Safe logs: IDs, source coordinates and reason codes only; never raw payloads, connection strings or credentials.

## 4. Files

- `apps/notification-service/prisma/schema.prisma`, `prisma/migrations/`, service-owned Prisma configuration.
- `apps/notification-service/src/` (consumer entry point, persistence and focused tests; follow existing conventions).
- App-local `.env.example`, README and Nx targets as needed; update architecture guide and existing tracker row.
- Reuse `libs/notification-events/src/index.ts`; report contract conflicts rather than silently changing it.

## 5. Out of scope

- Project Service changes, capture activation, business topic consumption, access revalidation, email delivery, provider calls, DLT publisher, automatic cleanup, Redis and AWS.
- No main/cloud database migration or write. No resets, volume deletion or unrelated changes. Apply guarded test migration as administrator and grant only needed runtime privileges on new tables.

## 6. Definition of Done

- [ ] Real isolated Kafka event creates one job; role, IDs, fingerprint, expiry and mock binding match.
- [ ] Identical replay and concurrent ingestion create only one job; event/grant conflicts leave original unchanged and create durable quarantine/failure evidence.
- [ ] Malformed, oversized, wrong-key and unsupported events are quarantined safely; replay of the same source offset creates no duplicate failure record.
- [ ] Expired events cannot become pending; test boundary and future timestamp rejection.
- [ ] Database failure leaves offset uncommitted; recovery and crash after DB commit before offset commit produce no duplicate job.
- [ ] Rebalance and offset-commit failure preserve contiguous durable progress; missing/expired offsets fail closed; offsets retain precision.
- [ ] Independent startup/SIGTERM, bounded retry and timer cleanup verified with real broker; existing health server behavior preserved.
- [ ] Prisma validation/generation, focused tests, lint, typecheck, build and diff check pass; isolated fixtures/topic/group cleaned up only when safe.
- [ ] Runtime DB isolation verified; no main/cloud writes or provider calls; document commands and update tracker.

Browser verification: not applicable (no browser-facing changes). Preserve Feature 12 D1–D6, 12A.3 supported producer idempotence and all activation prerequisites. No real sends.
