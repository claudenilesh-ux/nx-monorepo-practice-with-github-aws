# Feature 12B.03 — Atomic Sliding Window Limiter

**Status:** Implemented and locally accepted 2026-12-02 (progress-tracker 3F). Drafted from the approved `overview.md` decisions on developer instruction ("fix it by yourself", 2026-12-02); no new product decisions beyond the overview.
**Depends on:** `overview.md`, accepted Units 12B.01 and 12B.02.

## 1. Objective

Provide a Redis-backed sliding-window-log limiter as a small internal module. It decides allow or reject atomically for one key. It is not wired into HTTP or `projects.service.ts` (Unit 12B.04).

## 2. Design

- Module `apps/express-api/src/app/redis/sliding-window-limiter.ts`, built on the existing `RedisService.eval` (bounded, never retried, fails fast when Redis is not ready).
- One sorted set per key: member = unique request id (random UUID), score = Redis server time in ms. Server time (`TIME` inside the script) avoids clock skew between Express instances.
- One Lua script per decision, executed atomically: remove members with score <= now - window; if count >= limit, reject without adding and return the retry delay (oldest score + window - now); otherwise add the member, `PEXPIRE` the key to the window, and return the new count.
- Rejected requests are not recorded and do not extend the key TTL, so the key expires one window after the last accepted request and memory per owner is bounded by the limit.
- Result: `{ allowed, remaining, retryAfterSeconds }`; `retryAfterSeconds` is `ceil(ms / 1000)`, at least 1, and 0 when allowed.
- Key: `archloom:ratelimit:<scope>:<id>`. Defaults for the project lookup use case: 10 requests, 60 000 ms, owner id as `<id>`, shared across projects. The owner id is validated as non-empty and contains no whitespace or `:`-injection (rejected otherwise).
- Redis failures propagate as `RedisCommandError` unchanged. The limiter never fails open. A `timeout` means the outcome is unknown (the member may have been added); callers must fail closed and must not retry blindly. Mapping to HTTP 503 belongs to 12B.04.

## 3. Out of scope

HTTP 429/503 responses, replacing `reserveLookup`, Clerk or PostgreSQL behaviour, two-instance and restart verification (12B.05), caching, UI, new dependencies, new endpoints.

## 4. Definition of Done

- [x] D1 — Script is atomic and uses Redis server time; unit tests verify arguments, key format, result parsing, bad shape and invalid owner id rejection.
- [x] D2 — Real Redis: first 10 allowed with decreasing `remaining`, 11th rejected with `Retry-After` between 1 and 60.
- [x] D3 — Real Redis: 50 concurrent calls on one key allow exactly 10.
- [x] D4 — Real Redis: independent keys do not affect each other; same key shared regardless of caller.
- [x] D5 — Real Redis: rolling window (short window): capacity returns as the oldest entries age out; rejected calls do not add members or extend TTL.
- [x] D6 — Real Redis: key has a TTL of at most one window after use and is gone after expiry; set size never exceeds the limit.
- [x] D7 — Redis unavailable: limiter rejects with `RedisCommandError` (no allow).
- [x] D8 — Existing process-local limiter and HTTP contracts unchanged; typecheck, lint, express-api tests and `git diff --check` pass; only synthetic keys are removed by exact name.

Next: Unit 12B.04 — Project Service integration.
