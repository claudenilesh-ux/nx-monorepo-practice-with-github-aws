# Feature 13A.02 — Reusable Redis Cache Client

## Specification metadata

- Product: Archloom
- Feature ID: 13A.02
- Status: APPROVED — developer approval in ChatGPT of R1–R15, D1–D21, proposed configuration defaults, isolated testing boundaries and specification-first publication sequence for this unit
- Integration branch: dev
- Verified planning baseline: 1188db9caca90c844a74d29a7f89aa12277d5354
- Feature directory: docs/context/feature-specs/13a-redis-caching/
- Specification: 02-cache-client.spec.md
- Companion report: 02-cache-client.report.md
- Proposed specification branch: docs/redis-cache-client-spec
- Proposed implementation branch: feature/redis-cache-client

## 1. Objective

Implement reusable, resource-bounded Redis cache primitives owned by the Diagram Service.

Provide independently testable configuration, connection lifecycle, typed operations, key construction, serialization, validation, expiration and failure handling.

Do not integrate caching into existing diagram or version endpoints.

## 2. Dependencies

- Approved Feature 13A overview, R1–R13.
- Feature 13A.01 accepted locally and closure PR #49 merged.
- Existing independent Redis cache on 127.0.0.1:6380.
- Existing node-redis dependency.
- Existing Diagram Service configuration, activation, database identity and graceful shutdown contracts.
- Existing Nx and Jest tooling.

## R1 — Service ownership and boundaries

Implement cache functionality inside the Diagram Service.

Reuse the installed node-redis dependency.

Do not import Project Service implementation modules.

Do not modify the rate limiter or its Redis infrastructure.

Keep cache operations independent of authentication, authorization, Prisma and Kafka.

No new dependencies unless separately approved.

## R2 — Default-disabled configuration

Proposed configuration variables:

- DIAGRAM_CACHE_MODE
- DIAGRAM_CACHE_REDIS_URL
- DIAGRAM_CACHE_REDIS_PASSWORD
- DIAGRAM_CACHE_NAMESPACE
- DIAGRAM_CACHE_COMMAND_TIMEOUT_MS

Cache mode is disabled when absent or explicitly off.

For this unit, the only permitted application-client enablement is an explicitly selected isolated-test mode.

Reject or disable any attempted ordinary-development, cloud or production activation, without connecting to Redis.

A cache credential alone must never activate the client.

Preserve existing Diagram Service startup behavior when caching is disabled.

The configuration parser must accept an explicitly supplied environment and must not load environment files itself.

Use existing app-local dotenv conventions; process variables retain precedence.

Isolated tests must not load ordinary local credentials.

## R3 — Cache target isolation

Ordinary cache infrastructure remains on 127.0.0.1:6380.

Isolated integration tests use a separately provisioned disposable Redis cache, dedicated credentials and an explicitly verified loopback test port.

Proposed reserved test port: 16380.

Do not connect test code to the ordinary cache or existing rate limiter.

Never use generic REDIS_URL or REDIS_PASSWORD as fallback configuration.

Accept only a credential-free redis:// URL with a numeric IPv4 loopback address and the approved isolated-test port.

Reject embedded credentials, non-loopback addresses, unsupported protocols, alternate database paths, query parameters and fragments.

Validate credentials as exactly 64 hexadecimal characters.

Use separate environment and namespace components.

Before making the cache available for commands, verify authentication and expected cache runtime settings, including allkeys-lfu and disabled persistence.

A mismatched instance must remain unavailable for cache operations.

Do not claim port or configuration checks establish cryptographic server identity.

Tests must verify the actual disposable instance identity before writing synthetic keys.

## R4 — Connection lifecycle

Use one managed node-redis client per enabled Diagram Service process.

Do not create a client per request.

Proposed lifecycle states:

- disabled
- connecting
- ready
- reconnecting
- failed
- closing
- closed

Start asynchronously after HTTP startup.

HTTP startup must not wait for Redis availability.

Register error handlers before attempting connection.

Repeated start calls must not create duplicate clients or connections.

Use a single reconnect strategy.

Record sanitized connection state transitions without exposing credentials, payloads or driver error messages.

## R5 — Deadlines and reconnect behavior

Proposed initial configuration:

- Connection timeout: 1,000 ms.
- Command timeout: 100 ms.
- Configurable command timeout range: 25–500 ms.
- Socket inactivity timeout: 2,000 ms, subject to actual library semantics.
- Reconnect delay: bounded 100–2,000 ms exponential backoff with jitter.

Transient connection failures may reconnect using the bounded strategy.

Authentication rejection and verified target mismatch must stop retrying for that client.

No duplicate reconnect loops.

Never blindly retry a command after timeout or disconnect.

Distinguish command deadline from connection deadline.

Verify actual node-redis in-flight timeout behavior using a controllable local RESP test server.

A timeout must not be interpreted as proof a command never executed.

If the installed socket inactivity option does not provide safe recovery semantics, stop and report the conflict before introducing an alternative.

## R6 — Resource bounds and backpressure

Disable the offline command queue.

Reject cache operations immediately when the connection is not ready.

Cap pending commands at 16, including commands that have been sent but whose replies have not been consumed.

Use bounded admission and the supported driver queue limit.

Do not maintain a second unbounded application queue.

Account for outstanding serialized payload sizes.

Ensure caller-facing timeout does not release internal capacity prematurely when the underlying driver still retains command data.

Verify saturation under concurrent traffic.

Additional operations must return a busy bypass rather than waiting indefinitely.

No background write accumulation.

## R7 — Typed cache primitives

Expose a narrow application-facing cache interface.

Proposed read outcomes:

- hit: validated value
- miss: Redis returned no entry
- bypass: disabled, unavailable, timeout, auth, busy, invalid, oversized or error

Proposed write outcomes:

- stored: confirmed successful write
- skipped: invalid, oversized or disabled
- bypass: unavailable, timeout, auth, busy or error

Delete outcomes must distinguish a completed deletion command from an unavailable or uncertain result.

Use GET, SET with mandatory expiration and exact-key DEL.

PING may be available for internal connection verification and tests.

Do not expose unrestricted raw Redis commands, KEYS, SCAN, FLUSHDB, FLUSHALL or arbitrary Lua execution through the cache interface.

No unhandled driver errors should escape normal cache operations.

## R8 — Revision-addressed key construction

Construct keys centrally using the approved overview format:

archloom:cache:v1:<environment>:<namespace>:diagram:<projectId>:<revision>

archloom:cache:v1:<environment>:<namespace>:version:<projectId>:<versionId>

Validate environment, namespace, project identity, version identity and revision.

Use canonical UUIDs for project/version IDs.

Diagram revision must be a positive safe integer.

Reject revision-zero empty diagram caching.

Use bounded key lengths.

Do not accept arbitrary caller-supplied Redis keys through the typed cache API.

Require an explicit namespace with a restricted character set and bounded length.

The namespace must distinguish database incarnations.

The actual database-incarnation provisioning and restore procedure will be finalized in 13A.03 before real content is cached.

For this unit, isolated synthetic namespaces are sufficient.

## R9 — Serialization and runtime validation

Define a versioned JSON envelope.

Proposed contents:

- Envelope format version.
- Resource kind.
- Resource identity.
- Authoritative revision or immutable version identity.
- Payload.

Use explicit runtime validation.

Treat parsed Redis data as unknown until validated.

Reject unsupported envelope versions, malformed JSON, incorrect resource identities and invalid payloads.

Use an injected typed payload validator appropriate to the caller.

Do not duplicate the Diagram Service snapshot validation logic.

Validate both input before storing and output before returning a cache hit.

Enforce a maximum UTF-8 serialized entry size of 1 MiB, including the envelope.

Measure bytes, not JavaScript string length.

Oversized or unsupported payloads bypass caching without rejecting the authoritative application response.

Do not claim the application-side size check alone bounds hostile Redis network replies; inspect driver behavior and document remaining response-size assumptions before real data integration.

## R10 — Expiration and TTL

Every stored entry must have a positive finite expiration.

Proposed maximum TTL:

- Diagram snapshot: 60,000 ms.
- Immutable version: 300,000 ms.

Apply bounded negative jitter of up to 20%.

The randomized TTL must never exceed the configured maximum.

Use atomic SET with PX expiration.

Do not issue separate SET and EXPIRE commands.

Do not refresh TTL on ordinary cache hits.

Reject zero, negative, non-integer, non-finite and out-of-range TTL values.

No persistent application cache entries.

## R11 — Cache-aside primitive behavior

Provide a small, testable cache-aside composition mechanism or demonstrate the composition through an isolated synthetic loader.

On a valid hit, return the cached value.

On a miss or bypass, invoke the authoritative loader once for that call.

Propagate authoritative loader failures without substituting stale cache data.

Only populate a cache entry from a successful, eligible authoritative loader result.

Return that result even when cache population fails.

Distinguish a cache miss from an unavailable cache.

Do not perform unnecessary cache population attempts after a known unavailable, disabled or busy outcome.

No production database loader is connected in this unit.

Do not implement cross-request single-flight or distributed locking.

## R12 — Observability

Expose internal bounded-cardinality operation outcomes.

Capture enough information to distinguish:

- hits
- misses
- bypasses
- command timeouts
- busy rejections
- invalid payloads
- oversized entries
- write failures
- reconnects

Do not introduce a new public diagnostics endpoint.

Do not log raw cache keys, project IDs, snapshot contents, tokens, credentials or raw Redis error messages.

Throttle repeated connection failure logs.

Full performance metrics and benchmark acceptance remain reserved for 13A.06.

## R13 — Startup and shutdown

Integrate only the default-disabled cache runtime into Diagram Service lifecycle.

Do not connect caching to diagram routes.

Preserve existing HTTP startup, database identity, health and persistence behavior.

Redis must not become a mandatory startup dependency.

Cache startup configuration failures must disable the optional cache and produce sanitized diagnostics.

Existing database and authorization failures must retain their original behavior.

On shutdown:

- Stop admitting new cache operations.
- Preserve existing HTTP drain behavior.
- Close the cache connection after the HTTP drain.
- Bound cache cleanup to 1,500 ms.
- Force-destroy the cache connection if graceful closure exceeds its budget.
- Preserve Prisma disconnection and the existing overall shutdown deadline.

Cache shutdown failures must not prevent attempting authoritative database cleanup.

Repeated signals or close calls must be safe.

Do not modify deletion-worker or reconciliation startup behavior.

## R14 — Isolated testing and operational safety

Use isolated Redis test infrastructure with generated credentials and synthetic payloads.

Do not read or copy the existing ordinary cache password.

Do not write to the ordinary Redis cache or rate limiter.

Do not restart or reconfigure existing services.

Use explicitly owned synthetic test resources and remove only those resources.

Keep all private test configuration outside Git.

Do not introduce new database migrations or Kafka changes.

Mock email mode remains mandatory for any relevant application smoke test.

## R15 — Workflow and documentation

Use actual repository task-policy classification.

Expected implementation workflow: STRICT, subject to verification.

Follow the separately approved specification-first publication sequence if adopted by the developer.

Preserve protected specifications and existing review rules.

Implement only this unit.

Prepare the matching report, update the architecture and progress tracker with actual evidence, and obtain applicable CI and independent review.

Developer acceptance and merge remain separate.

## Proposed implementation scope

- apps/diagram-service/src/cache/
- apps/diagram-service/src/main.ts
- apps/diagram-service/src/shutdown.ts and relevant tests
- apps/diagram-service/.env.example
- Scoped isolated cache test fixtures or scripts
- docs/context/architecture.md
- docs/context/progress-tracker.md
- docs/context/feature-specs/README.md
- 02-cache-client.report.md and scoped sanitized evidence

Any additional path requires approval if it materially expands the scope.

Do not modify the approved 13A overview, 13A.01 specification or approved 13A.02 specification.

## Functional Definition of Done

| ID | Requirement |
|---|---|
| D1 | Approved prerequisites, specification revision, integration baseline and actual task policy verified. |
| D2 | Cache is disabled by default; ordinary and cloud activation rejected; no ordinary connection created. |
| D3 | Configuration validates endpoint, credentials, namespace and command deadline; errors contain no secrets. |
| D4 | Isolated test target and expected cache settings verified before writes; rate limiter and ordinary cache not accessed. |
| D5 | One connection per enabled process; repeated startup does not create duplicate clients. |
| D6 | Redis unavailable at startup does not prevent HTTP startup or alter existing health behavior. |
| D7 | Real Redis GET, SET PX, exact-key DEL, hit and miss behavior pass. |
| D8 | Valid envelopes round-trip; malformed, mismatched and invalid payloads never return hits. |
| D9 | UTF-8 size limit and mandatory TTL enforced; TTL jitter never exceeds maximum. |
| D10 | Offline operations bypass immediately; transient disconnect and reconnect work. |
| D11 | Authentication and target mismatch become terminal failures without reconnect storms. |
| D12 | Command deadlines work for queued and in-flight operations; late replies and uncertain writes handled correctly; no automatic command retry. |
| D13 | Concurrent command admission and retained work stay bounded; excess operations return busy bypass. |
| D14 | Stalled or half-open connection recovery verified within documented bounds; no permanent queue exhaustion. |
| D15 | Synthetic cache-aside flow returns valid hits, loads on miss/bypass, propagates loader failures and tolerates cache population failures. |
| D16 | Graceful shutdown, repeated close, forced cleanup and Prisma disconnection regression checks pass. |
| D17 | Sanitized observability distinguishes outcomes without exposing credentials or payloads. |
| D18 | Existing Diagram Service unit and relevant integration tests, typecheck, lint and build pass; application routes unchanged. |
| D19 | Ordinary Redis instances, database and Kafka resources remain unchanged; isolated fixtures cleaned up. |
| D20 | Scoped diff, secret scan, policy, hosted CI and independent review pass. |
| D21 | Architecture, implementation report, specification index and progress tracker updated with actual evidence. |

## Visual Definition of Done

Not applicable. No UI changes.

## Out of scope

- Actual diagram snapshot caching.
- Historical version caching.
- Permission or authentication caching.
- Database revision lookup changes.
- Save, checkpoint or restore integration.
- Project deletion cache cleanup.
- Single-flight and distributed locking.
- Ordinary cache activation.
- Existing launcher modifications.
- Rate-limiter changes.
- Docker Compose changes to existing services.
- New dependencies.
- Production deployment.
- Feature 13A.03 or later units.

## Final report

Use the existing implementation-report template.

Provide D1–D21 results, exact tested revision, actual commands, unit and integration test counts, connection and memory-bound evidence, failure scenarios, unchanged infrastructure evidence and limitations.

Do not claim performance improvements to diagram requests, because no actual diagram endpoint is cached in this unit.

Acceptance requires developer approval.

13A.03 begins only after 13A.02 is independently reviewed, accepted and merged.
