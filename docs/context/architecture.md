# Architecture Context

Feature 07A: Express uses a Prisma Postgres pooled runtime connection and matching direct CLI connection through a separate developer-managed cloud profile. Cloud is the default development startup; `--local` retains Docker PostgreSQL. Integration tests require an isolated loopback test database. Cloud and local data do not synchronize automatically.

## Boundaries

- `apps/next-app/` is the only active Architecture Studio frontend. It owns browser registration, Clerk integration, editor state and persistence orchestration.
- `apps/angular-app/` is reserved for a separate future project. Do not modify or migrate it for Architecture Studio. Preserve existing shared component contracts used by Angular.
- `libs/shared-ui/` contains framework-independent Lit UICs; `libs/shared-sections/` composes SICs. Components receive properties and emit events; they do not access Clerk, storage or routing.
- Shared SCSS tokens and Lucide icons provide the design system. Shared libraries remain framework-independent.
- Express provides backend functionality when required. Private project APIs require server-side authentication and ownership checks.

## Feature 04 legacy storage

Versioned browser localStorage remains preserved per Clerk user. Feature 07 reads validated legacy projects only for an explicit JSON backup; it does not import, overwrite or delete them.

## Integration and verification

Register Lit in the browser before binding complex properties in Next.js. Use public library entry points. Verify product changes in Next.js at `http://localhost:3000/editor`; run relevant shared-library tests when shared components change. Keep Clerk route protection intact.

## Feature 10 canvas

The authorized Next.js workspace owns temporary React Flow nodes and viewport state. The Lit catalog emits component activation and drag intents; no diagram data is persisted or sent to the project API. Workspace identity and project changes remount the canvas. Browser acceptance remains in progress.

## Feature 05 local database

Express owns a Prisma 7 client backed by PostgreSQL 17. Projects and collaborators have owner-scoped slug and project/user uniqueness; no project API or frontend database access exists. Feature 04 remains browser-local.

Each app owns its private `.env.local` and tracked `.env.example`. Next.js uses its native loader; Express and Prisma share `apps/express-api/src/app/config/load-local.ts`, which loads the Express file from the workspace or Express app root without overriding process variables. `libs/config` contains value-free validation. Next.js validates Clerk configuration in its server layout; only `NEXT_PUBLIC_` values may reach browser bundles.

From the workspace root, copy `apps/express-api/.env.example` to `apps/express-api/.env.local` and replace placeholders. Start PostgreSQL with `docker compose --env-file apps/express-api/.env.local up -d --wait`; stop it with `docker compose --env-file apps/express-api/.env.local stop`. Run `npx prisma migrate status` and `npx prisma generate`; migrations remain under Express. Nx generates the client before Express build, test and typecheck. Use `RUN_DATABASE_TESTS=1 npx jest --config apps/express-api/jest.config.cts --runInBand` for synthetic database tests.

## Feature 06 project API

Express exposes owner-only project CRUD under `/api/projects`, using Clerk session Bearer verification, the existing Prisma client and shared project-name validation. Database mutations include the authenticated owner ID; collaborator membership does not grant access. CORS permits only the configured frontend origin, responses are not cached, and the Feature 07 editor uses the API. Configure the Express Clerk keys and CORS origin through its app-local configuration before starting the API. Real cross-account and complete token-negative verification remain pending.

For future apps, create an app-local placeholder template and ignored local file, validate required values through `libs/config`, and use the framework's native loader or one app-owned loader. Process variables take precedence. Exclude private files from Git, Docker contexts and Nx inputs; hash build-time public configuration in cache inputs without printing values. Never put server values in shared browser modules.

## Feature 07 frontend integration

Next.js requests owner-scoped projects through a typed fetch client with per-request Clerk session tokens. The editor clears identity-scoped state and cancels stale requests; confirmed API responses drive mutations. Legacy browser projects remain local and can be exported. Live end-to-end verification remains pending.

## Feature 12 project access (implementation in progress)

Express resolves each project request from the verified session and current database ownership or membership. Owners manage metadata and collaborators; Editors and Viewers may access project metadata, with Viewer canvas mutations disabled in the client. The owned and shared lists are separate. Project diagrams remain temporary and are not shared or persisted. The browser revalidates access on workspace entry and return to focus or visibility. Two-account lifecycle, isolated database concurrency and remaining security acceptance checks are still open; this implementation is not production-ready.

## Feature 12A notifications (scoped local acceptance 2026-12-02)

Granting access writes the membership and a `ProjectOutbox` event in one Project Service transaction. A publisher sends it to Kafka; the independent Notification Service consumes it into its own database, revalidates the grant through a signed internal call and delivers the UI-10 email either through the mock ledger or Nodemailer SMTP. The delivery mode (`mock` or `smtp`) is fixed per grant (immutable by database trigger), with separate local topics and consumer groups; historical mock and isolated Resend records are retained and never reclaimed. SMTP has no idempotency key, so an attempt that may have reached the server and has an unknown outcome becomes `DELIVERY_UNKNOWN` and is never repeated; clear failures retry (60 s, 300 s, three attempts, one hour). Provider choice is configuration only, so Amazon SES works by changing `NOTIFICATION_SMTP_*`. A non-local runtime profile and secret storage remain Feature 16. Details: `feature-specs/12a-email-notifications/07-smtp-email-delivery.spec.md` and `local-smtp-setup.md`. Recipient lookups (share grant) are limited to 10 per owner per rolling 60 s by the shared Redis sliding-window limiter (12B.03), called after validation and owner authorization and before the Clerk lookup. A rejection is HTTP 429 with `Retry-After`; any Redis problem is a fail-closed HTTP 503 `RATE_LIMIT_UNAVAILABLE` (no retry, no local fallback); other routes do not depend on Redis (`feature-specs/12b-distributed-rate-limiting/04-project-service-rate-limiter-integration.spec.md`).

## Feature 12B.01 local Redis

Compose service `redis` (official `redis:8.2.11`, linux/amd64 verified) joins the existing `nx-learning_default` network: host clients use `127.0.0.1:6379` (loopback only), containers use `redis:6379`. `requirepass` comes from `REDIS_PASSWORD` in `apps/express-api/.env.local`; the container refuses to start without it and PING is rejected unauthenticated. Settings: `appendonly yes`, `appendfsync everysec`, `maxmemory 128mb`, `maxmemory-policy noeviction`, container limit 256 MB (headroom for AOF rewrite), data in named volume `archloom-redis-data` at `/data`. Local-development settings only: no HA, and AOF `everysec` can lose about one second of writes on a crash. Redis never holds permissions (PostgreSQL stays authoritative). Application client and limiter arrive in 12B.02–04; the launcher does not start Redis yet.

## Feature 12B.02 Redis client

One node-redis 6.4.0 client per Express process (`apps/express-api/src/app/redis/`: `redis-config.ts` validation, `redis-client.ts` lifecycle and typed `ping/get/set(PX)/del/eval`, `redis-runtime.ts` singleton started from `main.ts` after `listen`). Redis is a non-blocking dependency: startup never waits for it and project routes do not call it yet (fail-closed 503 arrives in 12B.04).

- **Config:** `REDIS_URL` (credential-free loopback `redis://`, default `127.0.0.1:6379`), `REDIS_PASSWORD` passed separately, `REDIS_COMMAND_TIMEOUT_MS` 50-5000 (default 500). Off without a password and on the cloud profile. Errors name the variable, never the value.
- **Connection:** 1 s connect timeout, one client-managed reconnect loop with 100 ms-2 s jittered backoff, offline queue disabled (commands fail at once while not ready), queue capped at 64. A rejected password stops reconnecting (state `failed`); other failures retry indefinitely.
- **Deadline:** node-redis `timeout` with `rejectInFlight`. A command that timed out after being sent **may still have executed**; the late reply is discarded. Nothing retries commands. The limiter (12B.03) must treat a timeout as outcome unknown and never blindly retry mutations. Abandoned replies keep their queue slot until Redis answers, so an unresponsive endpoint is bounded by the 64-slot cap, not by time.
- **Errors:** callers only see `RedisCommandError` with reason `unavailable | timeout | auth | busy | error`; driver messages are never logged.
- **Shutdown:** SIGINT/SIGTERM handler closes Redis (1.5 s budget, then `destroy()`) after the HTTP server drains and before Prisma disconnects.
- **Launcher:** after PostgreSQL (and Kafka) are healthy it runs `docker compose up -d --wait --wait-timeout 30 redis`; failure or a missing `REDIS_PASSWORD` is a warning only. `REDIS_*` is stripped from the frontend and Notification Service environments. Cloud launches never start or enable Redis.
- **Known limits:** no `socketTimeout`, so a half-open TCP connection holds queue slots until the OS drops it; no crash-durability or distributed limiter claims yet (12B.05).

## Feature 12B.03-12B.05 Shared lookup limiter: confirmed behavior and limits

`projects.service.ts` calls the sliding-window-log limiter (`redis/sliding-window-limiter.ts`, key `archloom:ratelimit:recipient-lookup-v1:<ownerId>`, 10 per 60 s, across projects) after validation and owner authorization and before the Clerk lookup. One Lua script per decision, using Redis `TIME`, unique members, `PEXPIRE` one window after the last accepted request; rejected calls add nothing. Redis problems give 503 `RATE_LIMIT_UNAVAILABLE`; only `POST /api/projects/:id/collaborators` depends on Redis.

Verified with two real Express processes on one Redis and one isolated database (tracker 3H):
- One shared quota: alternating requests and a 25-request concurrent burst across both instances admitted exactly 10; owners are independent; projects share one owner quota; the per-owner set never exceeded 10 and keys expire by themselves.
- Restarting one Express process does not reset the quota; a rolling window releases slots as entries age out.
- Redis outage: both instances return 503 for lookups while all other routes stay 200; the same processes reconnect when Redis returns; no local fallback exists. A graceful Redis restart keeps the quota (AOF) and its TTL.
- Abrupt `SIGKILL` of a disposable Redis lost no acknowledged admission in 8 randomized trials (13,571 acks), but that is not a durability guarantee: a host or Docker-VM crash can lose about 1-2 s under `appendfsync everysec`.

**Restart safety (implemented 12B.05, developer-approved).** Nothing used to detect a state-losing Redis restart, so one owner could use up to 2x the limit (20) in one window per event, and a process-local delay cannot close that because replicas join and reconnect independently. The same Lua script now owns a shared, persistent gate per scope (`archloom:ratelimit-gate:<scope>`, hash `{run_id, until}`, no TTL). Each decision reads Redis `TIME` and the live `run_id` (`INFO server`). A missing gate or a different `run_id` (graceful restart, crash, failover, wiped volume) writes the new `run_id`, sets `until = now + 60 s` and denies; while `now < until` every decision is denied; the gate is written only on detection, so denied requests never extend it. Quarantine surfaces as 503 `RATE_LIMIT_UNAVAILABLE` with `Retry-After` (remaining seconds); a missing `run_id`, corrupt gate or any Redis error is a script error and also 503 (fail closed). A 60 s hold covers every entry that could have been lost, because everything written before the restart expires by restart + 60 s.

- **Detects:** a Redis restart (new `run_id`) or a missing/lost gate. **Does not detect:** loss of an individual limiter key while Redis keeps running; `noeviction` (and no operator FLUSH) is what protects against that.
- **Assumptions:** single Redis node (a failover also changes `run_id`, so it quarantines too); Redis `TIME` does not move backwards across a restart (an `until` more than one window ahead is capped to `now + window`); `maxmemory-policy noeviction`.
- **Costs:** every restart, including a graceful one, blocks share lookups for up to 60 s (other routes unaffected); a fresh or wiped Redis does the same on first use; about +20 µs of server-side time per decision.
- **Verified** with two Express processes on a disposable Redis (graceful, state-losing and repeated restarts, concurrent A/B, missing and corrupt gate, no extension, recovery at 60 s, Retry-After): tracker 3H-2. Feature 12B restart safety is closed for the local single-node setup; host/VM power loss was not exercised.

**Memory protection (12B.06, G1 closed).** Redis skips the `maxmemory` check for the later commands of a script once the script has run a write-flagged command, and the limiter script runs `ZREMRANGEBYSCORE` before `ZADD`; before the fix it kept admitting new owners on an over-limit Redis (tested: 193k keys, 32 MB against a 2 MB limit). The script now begins with `#!lua` (no flags), so Redis checks memory before running it and rejects the whole call with an OOM error while over the limit: the service answers 503 `RATE_LIMIT_UNAVAILABLE`, nothing is admitted and neither quota nor gate changes (verified on a disposable Redis with `maxmemory 16mb`; the same spec fails without the shebang). Under real memory pressure denials and quarantine reads also fail closed. **`maxmemory` is not an absolute process-memory ceiling:** the check is made at script start, so a decision starting just under the limit may still write a few hundred bytes, and Redis also uses memory outside the dataset (AOF and client buffers, fragmentation); the 256 MiB container cap is the hard limit and a kill restarts Redis, which the restart gate turns into a quarantine. **Cloud profile:** Redis is never enabled against cloud targets, so share-grant lookups return 503 `RATE_LIMIT_UNAVAILABLE` there; all other routes work.

## Feature 13.01 Diagram Service foundation

`apps/diagram-service/` (Nx project `diagram-service`, `127.0.0.1:3003`) is an independent Express service that owns PostgreSQL databases `archloom_diagrams` and `archloom_diagrams_test` through restricted per-environment roles, an app-local Prisma schema without models and a dedicated client. It reads only `DIAGRAM_*` configuration, rejects every other service's database and role, and `GET /health` answers `{"status":"ok"}` (200) or `{"status":"unavailable"}` (503) from one bounded identity query. No diagram API, authentication, Kafka, Redis or launcher integration exists yet (13.02-13.06). Setup and SQL: `apps/diagram-service/README.md`; evidence: `feature-specs/13-diagram-persistence/01-diagram-service-foundation.report.md`.

## Feature 13.02 Diagram authorization

The Project Service stays authoritative for roles. The Diagram Service verifies the Clerk Bearer session (`userGuard`), then asks `POST /internal/v1/diagram-access/resolve` on every protected check (`projectAccess('READ' | 'WRITE')`, action chosen by the route) with a 60 s RS256 token from its own key pair, bound to user, project and action (`libs/diagram-access`). Owner and Editor read and write, Viewer reads, everyone else gets a generic 404; any dependency or contract failure is 503 `ACCESS_UNAVAILABLE` within a 2 s deadline, with no cache or retry. No public diagram route exists yet. Revocation is observed by the next check; it is not atomic with a request already in flight (13.03 must define that before real writes).

## Feature 13.03 Diagram persistence

`GET` and `PUT /api/projects/:projectId/diagram` store one complete JSONB snapshot per project (`Diagram`) and one receipt per committed save (`DiagramSaveOperation`) in the Diagram Service database. A save takes a fresh WRITE decision, then one bounded transaction that checks the live database and role, locks the diagram row, answers a matching receipt, updates on the expected revision and writes the receipt. Stale saves get 409 `REVISION_CONFLICT`, mismatched operation reuse 409 `IDEMPOTENCY_KEY_REUSED`; a 503 may hide a commit, so clients retry the same operation. Receipts count for 24 hours and at most 1,000 per diagram. A save already authorized may finish while its author is being revoked; every retry is authorized again. **Persistence is off by default and runs only on the isolated test database; normal development stays health-only until the 13.06 deletion lifecycle is accepted.** Isolated persistence needs Clerk development keys and a reserved `isolated-test-` signing key. The Project Service accepts such a key only with `RUN_DATABASE_TESTS=1` and `ARCHLOOM_DATABASE_PROFILE=test`, refuses ordinary Diagram keys there, and proves `archloom_test` and `archloom_project_test` on the connection that looks up the role; a mismatch is 503. Evidence: `feature-specs/13-diagram-persistence/03-diagram-persistence-api.report.md`.

## Feature 13A.01 Diagram cache infrastructure

Compose service `redis-cache` (optional profile `caching`, `127.0.0.1:6380`, in-network `redis-cache:6379`) is a second Redis instance, independent of the rate-limiter `redis`. It is disposable: 64 MiB `maxmemory` with `allkeys-lfu` under a 128 MiB container limit, AOF and RDB off, no volume (tmpfs `/data`), non-root, own credential `DIAGRAM_CACHE_REDIS_PASSWORD` with no default, passed to the server on stdin. PostgreSQL stays authoritative; nothing may depend on cached data surviving.

The two instances must never be merged: the limiter needs `noeviction` and persistence, the cache needs eviction. The launcher does not start the cache and no ordinary application connects to it (the 13A.02 client below is off outside isolated tests; see `feature-specs/13a-redis-caching/overview.md`). Commands and evidence: `feature-specs/13a-redis-caching/01-cache-infrastructure.report.md`.

## Feature 13A.02 Diagram cache client

`apps/diagram-service/src/cache/` holds the Diagram Service's own node-redis client: `config.ts` (parser), `client.ts` (one managed connection), `entry.ts` (keys, envelope, expiry) and `cache.ts` (typed `get` / `set` / `del`, cache-aside `readThrough`, counters). **Off by default and used by no route.** Only `DIAGRAM_CACHE_MODE=isolated-test` inside the isolated-test runtime enables it, only for `redis://127.0.0.1:16380`; ordinary, cloud and production activation is refused and the service starts without a cache. A connection is usable only after authentication and a settings check (`allkeys-lfu`, a memory limit, AOF and RDB off), repeated on every reconnect; rejected authentication or a mismatch is terminal until restart.

Bounds: at most 16 unanswered commands (a slot is freed only when the driver releases the command, not when the caller's 100 ms deadline passes), no offline queue, no command retry or replay. A silent connection is dropped by the 2 s socket inactivity timeout; that works only together with the 1 s keepalive ping and the 16-command cap, because writes refresh the timer (32.7 s measured on an adverse write schedule, 34 s derived upper bound). A server that keeps trickling reply bytes is not dropped and can hold all 16 slots for as long as it continues (open, D14). Entries are versioned JSON envelopes of at most 1 MiB with a mandatory `PX` expiry (60 s snapshot, 300 s version, jittered down by up to 20%). Reply size is checked only after node-redis has buffered it, so there is no transport-level memory bound; settling one is a prerequisite for 13A.03. HTTP startup does not wait for Redis; shutdown stops admission at once, closes the cache (1.5 s budget) after the HTTP drain and then disconnects PostgreSQL. Evidence: `feature-specs/13a-redis-caching/02-cache-client.report.md`.
