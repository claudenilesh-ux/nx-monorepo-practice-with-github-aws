# 12A.6 - Mock Email Delivery and Reliability

**Status:** Proposed for approval. Isolated mock delivery only.

## 1. Objective

Process durable notification jobs with access revalidation, bounded retries, crash recovery and durable failure publication. Never send a real email.

## 2. Architecture

```text
Notification DB -> Delivery worker -> Authenticated Project access client
                       |-> Mock provider -> Durable job outcome
Notification DB -> FailureOutbox publisher -> Isolated Kafka DLT
```

## 3. Requirements

- Extend existing NotificationJob and FailureOutbox models additively; reuse existing identities, expiry, mode, fingerprint and uniqueness. Add durable attempt count, nextAttemptAt, claim token, lease expiry, firstAttemptAt, possible-send/uncertainty state, provider key, encrypted frozen snapshot and safe terminal metadata as needed. Index due jobs and expired claims; enforce state and attempt invariants.
- Independent opt-in worker and failure publisher; default disabled. Explicit test-only mock mode, guarded `archloom_notifications_test`, loopback dependencies and disposable Kafka DLT. Reject unsafe targets and immutable mode/environment mismatch. Never promote mock jobs to real mode.
- Claim due PENDING/RETRY_PENDING or expired PROCESSING rows atomically using DB clock, short transaction, fresh fencing token and 60s lease. Proposed poll 2s, one job at a time per process. Renew if necessary; verify ownership and expiry before reserving and invoking provider. No network calls inside DB transactions. Finalize only with matching valid claim; stale workers cannot overwrite current state.
- Reuse 12A.5 access client immediately before every attempt. VALID uses current name, role and verified email; definitive INVALID cancels if no possible send. Temporary access failure retries after 60s without consuming provider budget. Auth/config failure stops automatic processing for that job with safe failure evidence. No provider call on failed or uncertain validation. Document the remaining concurrent revocation race.
- One-hour lifetime anchored to original event time, never reset on replay. No new provider attempt at/after expiry. Expired or invalid job with no possible send -> CANCELLED; unresolved possible send -> FAILED/DELIVERY_UNKNOWN. A known permanent failure or exhausted budget -> FAILED. SENT means mock provider acceptance only, not actual inbox delivery.
- Reserve each provider attempt durably before invocation: increment count, record possible-send, freeze stable key `project-shared/<eventId>` and exact mock payload/version/fingerprint. Crash after reservation consumes an attempt conservatively. Max three attempts, retry after 60s then 300s; honor longer Retry-After only within expiry. Provider deadline 10s, access deadline 5s. Retry network/timeout/429/transient 5xx and modeled concurrent-key conflict; permanent validation/auth/payload conflict or unknown nonretryable error is terminal. Use injected clock for tests.
- Use a minimal versioned synthetic payload, not UI-10 template. Encrypt persisted frozen snapshot with authenticated encryption using a test-only service key; no plaintext email in job metadata, logs or Kafka. Never print keys. Clear snapshot atomically at terminal state; preserve safe fingerprint and IDs. If possible send occurred and current eligibility/name/role/email differs, stop retries with FAILED/DELIVERY_UNKNOWN when unresolved. Never change key or payload on retry. Clear uncertainty only with authoritative matching mock outcome; definitive rejection of a later attempt alone does not prove earlier nonacceptance.
- Mock provider must be deterministic and durable across worker restarts, with atomic unique key and payload fingerprint, same-key/same-payload replay returning same acceptance ID, mismatch rejection, scripted transient/permanent/429/lost-response cases. Store only safe identifiers and fingerprints in mock ledger; no network/email provider calls. Demonstrate acceptance at most once in mock contract, not an end-to-end exactly-once guarantee. Real provider contract remains 12A.7.
- Atomically persist terminal FAILED transition and one stable failure outbox record. Reuse ingestion failure records. Payload: stable failure ID, validated source identities/coordinates, safe category/code, attempt count, timestamp and version; never raw payload, email, token or provider response.
- Failure publisher uses recoverable fenced claims, bounded backoff (reuse 12A.3 policy), broker ack before marking published, stable failure ID on replay. No silent drop; no automatic DLT consumption/replay. Use disposable DLT only; future business DLT `archloom.project-access-granted.dlt.v1` already provisioned. Preserve supported producer-idempotence gate.
- SIGTERM stops intake, waits bounded time for in-flight calls, then allows lease recovery. Structured safe status/attempt/backlog/uncertainty evidence; no sensitive data. Retain identity, terminal and unpublished failure records; no automatic metadata cleanup until replay/restore policy approved.

## 4. Files

- `apps/notification-service/prisma/schema.prisma`, `prisma/migrations/`: additive service-owned schema and guarded test migration; minimal runtime grants.
- `apps/notification-service/src/access-client.ts`: reuse current access client; no unrelated API changes.
- `apps/notification-service/src/`: delivery worker, mock adapter, failure publisher and focused tests; inspect actual layout before adding minimal files/Nx targets.
- Safe `.env.example`, README, `docs/learning/architecture-guide/Archloom_Architecture_Guide.md`, existing `docs/context/progress-tracker.md` row.

## 5. Out of scope

UI-10, real provider delivery, business topic/DLT consumption or publication, capture activation, Project Service behavior changes, Kafka client replacement, Redis, AWS, production deployment and automatic replay/retention cleanup. No new dependency without approval. No main/cloud DB writes, resets or volume deletion.

## 6. Definition of Done

- [ ] Synthetic valid job becomes mock SENT; exact current role/name/email used; disabled/mismatched mode cannot invoke provider.
- [ ] Concurrent workers, expired leases, stale fencing, crash before/after reservation and after mock acceptance before DB finalize recover safely; durable mock dedup survives independent process restart.
- [ ] Lost response retries identical key/payload; changed eligibility/data after possible send stops safely; no plaintext snapshots/secrets/log leaks; terminal snapshot removed.
- [ ] Retry 60s/300s, max three attempts, longer Retry-After, permanent failures and expiry boundaries proven; due time persists across restart; no extra attempts after expiry/budget.
- [ ] Revoked/replaced/deleted/ineligible grants, timeout, auth/config and temporary access failures never authorize sending; distinguish CANCELLED from unresolved possible-send FAILED.
- [ ] FAILED and FailureOutbox commit atomically; broker outage, restart and crash after ack recover without lost failure record; duplicate publication retains same ID. Ingestion quarantine failures publish safely too.
- [ ] Real isolated PostgreSQL/Kafka and independent worker process tests; mock access dependency or isolated 12A.5 endpoint with mocked Clerk; restricted DB isolation and SIGTERM verified. Clean only disposable fixtures or document retained replay evidence.
- [ ] Focused tests, Prisma validate/generate/migration status, lint, typecheck, build and diff check pass. Document exact commands/config and update tracker with actual evidence.

Browser verification: not applicable (no browser changes). Preserve Feature 12 D1-D6, 12A.3 producer idempotence, 12A.4 offset-gap handling and production service security gates. No normal capture or real sends.
