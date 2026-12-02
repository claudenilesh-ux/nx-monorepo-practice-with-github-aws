# Feature 12B.03 — Atomic Sliding Window Rate Limiter

**Status:** Draft for approval — algorithm only.
**Depends on:** `overview.md`, `02-redis-client.spec.md` (scoped local acceptance).

## 1. Objective

Implement and verify an exact Redis-backed rolling-window limiter using the existing managed Redis client. Do not replace the recipient lookup limiter yet.

## 2. Architecture

```text
Caller --> limiter(ownerId) --> managed Redis client --> atomic Lua script
                                                     --> owner sorted set
       <-- allowed / denied + retryAfter / unavailable
```

## 3. Requirements

- Reuse the existing node-redis client, validated configuration, bounded command timeout and sanitized error contract. Do not create another connection or dependency.
- Use one namespaced sorted-set key per trusted owner identity, independent of project ID. Proposed namespace: `archloom:ratelimit:recipient-lookup:v1:<ownerId>`; use a collision-free encoding of the trusted identity and separate test namespace.
- Use Redis TIME converted to integer milliseconds, a 60,000 ms rolling window, and a maximum of 10 accepted entries. Generate a unique request member for each invocation (e.g. UUID); equal timestamps must not overwrite entries.
- Execute cleanup, count, admission, insertion and expiration in one Lua invocation. Remove scores at or before `now - 60000`; count remaining entries. When count is 10 or greater, deny without inserting or extending TTL; calculate retry delay from the oldest remaining entry. Otherwise add one unique member and set PEXPIRE to 60000 ms after the accepted request.
- Return a typed allow/deny decision with retry delay rounded up to whole seconds (at least 1 for a denial); malformed responses, Redis errors, OOM, timeouts or unavailable connections must never produce an allow decision. Keep unavailable distinct from quota denial for later HTTP 503/429 mapping.
- Do not retry a timed-out script or fall back to local counters. A timed-out invocation may already have consumed quota; conservatively retain that entry until expiration. Document this behaviour.
- Validate script arguments before mutation; Lua atomic execution provides isolation, not rollback on runtime errors. Use a bounded script and avoid scans of unrelated keys. Use EVAL through the existing managed command path unless a compatible existing script mechanism is demonstrably simpler.
- Document wall-clock assumptions and AOF recent-write loss; restart safety remains an explicit 12B.05 gate, not a claim of this unit.

## 4. Files

- Existing `apps/express-api/src/app/redis/` or actual rate-limiter module owner — focused algorithm, script and tests.
- `docs/context/architecture.md` (or actual canonical architecture guide) — algorithm and error semantics.
- `docs/context/progress-tracker.md` — update existing unit entry with evidence.

Inspect actual repository, branch dev, HEAD and working tree first. Preserve existing changes and reuse project conventions.

## 5. Out of scope

HTTP route integration, replacing the process-local limiter, Clerk calls, frontend changes, launcher changes, caching, production HA, crash recovery policy, and unrelated refactoring. Multi-instance HTTP acceptance belongs to 12B.05.

## 6. Definition of Done

- [ ] Real Redis: first 10 calls for one synthetic owner allowed, 11th denied, valid Retry-After; denial does not extend TTL or insert a member.
- [ ] Equal-timestamp requests retain distinct members; concurrent invocations admit exactly 10 of a larger batch, with no unexpected errors.
- [ ] Separate owners have independent limits; key scope contains no project ID.
- [ ] Verify exact rolling boundary (entries at or before cutoff excluded), staggered request expiration and Retry-After rounding using focused deterministic fixtures plus real Redis execution. Verify automatic key expiration; distinguish shortened test windows or seeded history from production 60-second behaviour.
- [ ] Verify bounded sorted-set cardinality for normal admitted traffic, TTL after acceptance, and cleanup of only uniquely namespaced synthetic keys.
- [ ] Verify unavailable/timeout/OOM or injected command failures and malformed responses fail closed; no automatic command retry. Distinguish actual runtime from injected evidence; no disruptive shared-instance memory saturation.
- [ ] Relevant focused unit and Redis integration tests, lint, typecheck, build and `git diff --check` pass; existing HTTP limiter and contracts remain unchanged.
- [ ] Record commands, results, limitations, changed files and PASS/FAIL/BLOCKED/NOT RUN; update existing tracker and architecture documentation.

Browser verification: N/A (algorithm only). Do not mutate business data, send real emails, use FLUSHALL/FLUSHDB, delete volumes, commit or push. Stop after 12B.03.
