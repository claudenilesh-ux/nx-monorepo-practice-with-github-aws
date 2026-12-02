# Feature 12B — Redis Distributed Rate Limiting

**Status:** DONE - local acceptance 2026-12-02 (units 12B.01-12B.06, tracker 3B-3I-2). Production-only items remain OPEN (listed in tracker 3I). Feature 13 not started.
**Depends on:** Feature 12 project sharing and existing local infrastructure. Feature 12A scoped local acceptance completed.

## 1. Objective

Replace the existing Express process-local recipient lookup rate limiter with a shared Redis-backed rate limiter that preserves the existing API behaviour across multiple Project Service instances.

## 2. Problem

The current limiter allows 10 recipient lookups per authenticated owner within a rolling 60-second window.

Each Express instance maintains independent memory. Horizontal scaling therefore allows the same owner to exceed the intended global limit.

## 3. Architecture

```text
Next.js Share Dialog
         |
    Project API
         |
Authentication and owner authorization
         |
    Redis rate limiter
         |
    +----+----+
    |         |
 Allowed    Rejected
    |         |
Clerk API   HTTP 429
            Retry-After
```

All Project Service instances share the same Redis rate-limiting state. PostgreSQL remains authoritative for project permissions.

## 4. Approved decisions

- Official Redis 8.2 image pinned to a verified supported patch version.
- Existing Docker Compose infrastructure.
- Official node-redis client.
- Sliding Window Log using sorted sets and atomic Lua execution.
- Redis server time and unique request members.
- Maximum 10 eligible requests per owner per rolling 60 seconds, across projects.
- Key expiration 60 seconds after the last accepted request.
- HTTP 429 with accurate Retry-After.
- Fail-closed HTTP 503 for Redis failures; unrelated functionality remains available.
- Configurable command timeout, initially 500 ms.
- One shared Redis client per Express process.
- Configured memory limit and noeviction policy.
- AOF persistence with every-second synchronization.
- Verify restart safety before final acceptance; AOF does not guarantee zero recent-write loss. **Approved and implemented (12B.05):** a persistent per-scope gate (`run_id` + `until`) inside the limiter script quarantines lookups for a full 60 s after any Redis restart or lost gate (503 `RATE_LIMIT_UNAVAILABLE` + `Retry-After`); assumptions: single node, reliable wall clock, `noeviction`; it does not detect loss of one owner key while Redis runs.
- Verify distributed behaviour using two actual Express instances.

## 5. Implementation units

| Unit | Specification                     | Scope                              |
| ---- | --------------------------------- | ---------------------------------- |
| 01   | 01-redis-infrastructure.spec.md        | Docker infrastructure              |
| 02   | 02-redis-client.spec.md                | Connection lifecycle               |
| 03   | 03-redis-sliding-window-limiter.spec.md      | Atomic rate-limiting algorithm     |
| 04   | 04-project-service-rate-limiter-integration.spec.md | Replace process-local limiter      |
| 05   | 05-distributed-rate-limiter-verification.spec.md    | Multi-instance and failure tests   |
| 06   | 06-distributed-rate-limiter-acceptance.spec.md                  | Final acceptance and documentation |

Implement and verify one unit at a time. Learn the associated Redis and system-design concepts during implementation.

## 6. Acceptance requirements

- Shared rate limit across multiple Project Service instances.
- First 10 eligible requests allowed; subsequent requests return 429.
- Accurate Retry-After and rolling-window expiration.
- Concurrent requests cannot bypass the limit.
- Independent owner limits and shared limits across projects.
- Existing authentication and authorization order preserved.
- Rate-limited requests never perform recipient lookup through Clerk or mutate PostgreSQL.
- Redis failures follow the approved fail-closed policy.
- Safe recovery, bounded memory and automatic expiration.
- Existing sharing and notification functionality preserved.
- Relevant focused tests, lint, typecheck and builds pass.
- Architecture documentation and progress tracker updated.

## 6A. Final scope reconciliation (12B.06)

Delivered: shared Redis sliding-window limiter, two-instance proof, outage and recovery behavior, restart-safety quarantine, credential rotation, token-safe verification workflow. Accepted limits: single node, wall clock, quarantine availability cost, no power-loss or production-HA claim. Gates closed with developer approval: **G1** the limiter script now declares `#!lua`, so Redis rejects it (503) while over `maxmemory` (`maxmemory` is still not an absolute process-memory ceiling), and **G2** the load-sensitive `notification-runtime` test no longer loads its module inside the 5 s test body. Production-only items are listed in tracker 3I. Cloud profile: Redis disabled, share lookups return 503.

## 7. Out of scope

Redis caching (Feature 13A), new microservices, UI redesign, diagram persistence, real-time collaboration, AWS, Redis Cluster, Sentinel and unrelated refactoring.

Preserve existing PostgreSQL and Kafka infrastructure. Use mock email mode during development. No destructive changes, real emails, commits or pushes without approval.
