# Feature 12B.04 — Project Service Rate Limiter Integration

**Status:** Implemented and locally accepted, D1-D10 PASS (tracker 3G). 12B.05 not started.
**Depends on:** `overview.md`, `03-redis-sliding-window-limiter.spec.md`. (This spec did not exist; drafted from the approved overview and 12B.03 notes.)

## 1. Objective
Replace the process-local `reserveLookup` Map in `projects.service.ts` with the Redis sliding-window limiter. Same limit (10 / owner / rolling 60 s, across projects), same 429 contract, new fail-closed 503.

## 2. Behaviour
```text
POST /api/projects/:id/collaborators
 validate body (400) -> owner authorization (404/403) -> Redis reserve -> Clerk lookup -> PostgreSQL grant + outbox
                                                          |-- rejected: 429 LOOKUP_RATE_LIMITED + Retry-After
                                                          |-- any Redis problem: 503 RATE_LIMIT_UNAVAILABLE (no Retry-After)
```
- Key `archloom:ratelimit:recipient-lookup-v1:<ownerId>` (no project ID), built by the 12B.03 limiter.
- 429 body/headers unchanged (`LOOKUP_RATE_LIMITED`, `Retry-After` whole seconds). The Next.js share dialog already maps 429; unknown 503 codes fall to its generic error, so no UI change.
- 503 covers: Redis not configured/disabled (non-local profile), not ready, timeout (outcome unknown, quota may be consumed, never retried), auth/busy/error, malformed reply, invalid owner id. Never allowed, never a local counter.
- Only the share-grant route is affected; project CRUD, reads, collaborator list/role/revoke and notifications never touch Redis.
- Order preserved: invalid input and unauthorized callers do not consume quota.

## 3. Files
`projects.service.ts` (limiter swap), `project-access.spec.ts`, `projects.routes.spec.ts`, `outbox-grant.spec.ts`, `outbox.integration.spec.ts`, `projects.integration.spec.ts` (Redis mocked/faked where Redis is not the subject), new `lookup-limit.integration.spec.ts` (real Redis, `RUN_REDIS_TESTS=1`), `redis-runtime.ts` (comment), architecture guide, tracker.

## 4. Definition of Done
| ID | Requirement | Verification |
|---|---|---|
| D1 | First 10 lookups allowed across projects, 11th 429 with Retry-After 59-60 | real Redis via service |
| D2 | Rejected request: no Clerk lookup, no PostgreSQL write | unit + real Redis |
| D3 | Concurrent requests cannot exceed 10 | real Redis, 25 concurrent |
| D4 | Owners independent | real Redis |
| D5 | Validation/authorization failures consume no quota; order unchanged | unit |
| D6 | Redis failures (unavailable, timeout, malformed, not configured) -> 503, no lookup/write/retry | unit + dead-port real client |
| D7 | HTTP mapping 429/503 headers and body | route spec |
| D8 | Lookup 503 and unrelated routes 200 with Redis stopped | HTTP (authenticated) |
| D9 | Live stack: authenticated browser/HTTP 429 and 503, Share dialog, Redis stop/start recovery | isolated chrome-devtools-viva fallback |
| D10 | jest, tsc, eslint, build, `git diff --check`; affected DB integration on the isolated test DB | commands |

Out of scope: two-instance distributed proof and AOF restart safety (12B.05), caching, UI changes. No commits/pushes.
