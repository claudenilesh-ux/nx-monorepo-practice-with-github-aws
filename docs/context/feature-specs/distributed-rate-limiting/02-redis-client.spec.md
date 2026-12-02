# Feature 12B.02 — Redis Client Integration

**Status:** Ready for developer approval — client lifecycle only.
**Depends on:** `overview.md` and accepted local Unit 12B.01.

## 1. Objective

Connect the existing Express Project Service to Redis using one managed client per process. Establish safe configuration, bounded command execution, recovery and shutdown without changing recipient lookup behaviour yet.

## 2. Architecture

```text
Unified local launcher --> Docker Compose Redis (127.0.0.1:6379)
Express Project Service --> shared node-redis client --> Redis 8.2.11
                         --> existing PostgreSQL / Clerk (unchanged)
```

Redis remains a non-blocking infrastructure dependency for unrelated project operations. The fail-closed HTTP contract is implemented in Unit 12B.04.

## 3. Requirements

- Inspect actual repository, Node version, Nx targets, configuration loader, launcher and existing Redis Compose service. Preserve working-tree changes.
- Install the official `redis` (node-redis) package using the existing package manager; verify a compatible supported version and security advisories, record resolved version and update the lockfile normally. No unrelated upgrades.
- Reuse the existing protected `REDIS_PASSWORD` configuration. Use `REDIS_URL` for the endpoint (local default `redis://127.0.0.1:6379`) and `REDIS_COMMAND_TIMEOUT_MS` (default 500). Pass the password separately to the client; reject conflicting embedded credentials. Validate positive bounded timeout values and reject non-loopback targets in guarded local mode. Keep credentials server-only and never log URLs containing secrets.
- Create one managed client per Express process, not per request. Attach an error listener before connecting. Track readiness and expose a small typed internal command interface sufficient for future limiter operations; no speculative generic library.
- Use bounded connection attempts (proposed 1 second per attempt), capped reconnect backoff with jitter (proposed 100 ms–2 s), and disable offline command queuing. Redis unavailability must not hang Express startup or unrelated requests. Avoid parallel reconnect loops.
- Apply the configured command deadline with the chosen client version's supported cancellation mechanism. Do not merely race a promise and leave unlimited queued work. Bound outstanding commands; reject work while disconnected. A timed-out command may already have executed on Redis; do not blindly retry mutations. Document this limitation and preserve it for the limiter design.
- Integrate client cleanup with existing shutdown handling; cancel reconnect attempts and close/destroy the client within the existing shutdown budget. Do not add competing process signal handlers unnecessarily.
- Update the existing unified launcher so local startup starts the existing Redis service using the protected Compose env file. Do not recreate healthy PostgreSQL/Kafka or Redis unnecessarily. Redis startup failure must be reported without blocking unrelated project functionality; inspect existing launcher readiness semantics and preserve required dependencies. Do not silently enable Redis against cloud targets. Explicitly document any unresolved non-local configuration; never provision remote Redis.
- Preserve existing process-local rate limiter and all HTTP response contracts. Do not introduce public diagnostic routes. Use a focused internal/integration test to prove connectivity with PING and namespaced synthetic keys. Use isolated Redis test infrastructure or a unique test namespace with exact-key cleanup; do not use production data or reset existing volumes.

## 4. Files

- `apps/express-api/` — managed Redis client, configuration and focused tests; inspect actual ownership before selecting paths.
- `apps/express-api/.env.example` — safe configuration placeholders; preserve existing `REDIS_PASSWORD` convention.
- `tools/dev-archloom.cjs` — existing local launcher integration, if confirmed as owner.
- Existing package manifest and lockfile — approved node-redis dependency only.
- `README.md`, `docs/context/architecture.md`, `docs/context/progress-tracker.md` — concise configuration, commands and evidence.

Expected branch `dev`. Check branch, HEAD and `git status --short` first. Do not expose or commit private configuration.

## 5. Out of scope

Lua, sorted-set limiter, HTTP 429/503 integration, rate-limit replacement, caching, new public endpoints, UI, Angular, PostgreSQL schema changes, Kafka/SMTP changes, crash-durability policy, AWS and unrelated refactoring. No real emails, commits, pushes, volume deletion, FLUSHALL or FLUSHDB. Use mock notification mode for application startup.

## 6. Definition of Done

- [ ] D1 — Compatible pinned/resolved node-redis version, focused configuration validation and secret-safe errors verified.
- [ ] D2 — Actual Project Service process connects to the existing authenticated Redis; one managed client per process; PING and synthetic key operation verified.
- [ ] D3 — Wrong credentials/unavailable Redis produce bounded safe errors; no unhandled errors, offline command accumulation or leaked secrets.
- [ ] D4 — Command deadline tested with a controlled isolated delayed/unresponsive endpoint; document cancellation and ambiguous execution semantics; no blind mutation retries.
- [ ] D5 — Controlled Redis-only outage/recovery: same application process reconnects; unrelated project functionality remains available before, during and after outage. Verify authenticated read with authorized fixture if available; a 401 alone is not sufficient. Report BLOCKED if fixture unavailable.
- [ ] D6 — Graceful shutdown closes Redis connection and stops reconnect work, including shutdown while Redis is unavailable.
- [ ] D7 — Unified local startup starts Redis, preserves existing startup modes and mock/live guards; PostgreSQL/Kafka identities and volumes unchanged. Verify local startup with Redis unavailable does not unnecessarily block unrelated application functions.
- [ ] D8 — Existing process-local limiter behaviour unchanged; focused existing regression checks pass. No repeat of unrelated Kafka/SMTP acceptance tests.
- [ ] D9 — Relevant tests, lint, typecheck, build and `git diff --check` pass; remove only synthetic keys and disposable test resources.
- [ ] D10 — Update architecture, README and existing progress tracker with actual commands, evidence, changed files and remaining limitations.

Report PASS/FAIL/BLOCKED/NOT RUN for each item. Browser visual verification: N/A (no UI changes); authenticated read-only application smoke may use existing browser session where authorized. No invented health route. Stop on genuine security or architecture conflicts. Do not mark crash recovery or distributed rate limiting accepted in this unit.

Next: Unit 12B.03 — Atomic Sliding Window Limiter.

## 7. Launcher follow-up (2026-12-02)

The unified launcher now starts the whole local stack with `npm run dev:archloom -- --local` (mock email by default, `--live-email` explicit and guarded), starts Redis best-effort after PostgreSQL and Kafka, refuses a second instance, and adds `archloom:status|start|stop|restart` for PostgreSQL, Kafka and Redis. Redis remains optional: its failure warns and never blocks other services. Implementation: `tools/dev-archloom.cjs`, `tools/archloom-control.cjs`; see README "Local launcher". This refines the Section 3 launcher requirement and does not change Redis client behaviour.
