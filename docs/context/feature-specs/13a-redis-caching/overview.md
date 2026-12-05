# Feature 13A — Redis Caching

**Product:** Archloom  
**Status:** APPROVED — developer approval in ChatGPT of the detailed overview R1–R13, configuration defaults and scope boundaries  
**Integration branch:** dev  
**Integration baseline:** 02bca5070c7689dacc7d19f51cb6e230e3b04df3  
**Feature directory:** docs/context/feature-specs/13a-redis-caching/

## 1. Objective

Improve Diagram Service read performance and reduce repeated PostgreSQL snapshot retrieval using a bounded, distributed Redis cache.

Preserve all accepted Feature 13 guarantees, including live authorization, optimistic concurrency, immutable checkpoints, durable persistence and deletion safety.

Implement caching only where measurable benefits justify its complexity.

## 2. Dependencies

- Feature 12B — Redis Distributed Rate Limiting: accepted locally.
- Feature 13.01–13.07 — Diagram Persistence: accepted and merged.
- Ordinary local diagram persistence: activated and accepted.
- Existing Project Service access authority.
- Existing Diagram Service database identity and tombstone protections.
- Existing Nx and Docker Compose infrastructure.

## 3. Approved architectural decisions

1. Use a separate Redis cache instance, independent of the rate-limiter Redis instance.
2. Cache current diagram snapshots and immutable version previews.
3. Use cache-aside with authoritative revision-addressed keys.
4. Fall back to PostgreSQL when the cache is unavailable.
5. Never cache authentication, authorization or permission decisions.
6. Measure actual performance improvement before final acceptance.

## 4. Proposed infrastructure

| Configuration | Rate limiter — unchanged | Diagram cache — proposed |
|---|---|---|
| Compose service | redis | redis-cache |
| Host port | 6379 | 6380 |
| Container port | 6379 | 6379 |
| Image | redis:8.2.11 | redis:8.2.11 |
| Redis maxmemory | 128 MiB | 64 MiB |
| Container memory limit | 256 MiB | 128 MiB, subject to verification |
| Eviction policy | noeviction | allkeys-lfu |
| AOF | Enabled | Disabled |
| RDB snapshots | Existing behavior | Disabled |
| Durable cache volume | Existing | None |
| Credentials | Existing | Independent |

The cache is disposable and must never be necessary for recovering authoritative application data.

Verify image availability, platform compatibility and memory overhead before installation.

## 5. R1 — Service ownership

The Diagram Service owns the cache client, key design, serialization and cache lifecycle.

The Project Service remains authoritative for project permissions.

PostgreSQL remains authoritative for diagram content, revisions, version metadata, save receipts and deletion tombstones.

The cache must not access the Project Service database.

The existing Notification Service and rate limiter remain unchanged.

## 6. R2 — Authorization before cache access

Every diagram or historical-version request must retain the existing authenticated access checks.

Owner, Editor and Viewer may receive authorized diagram content.

Outsiders, revoked collaborators and rejected sessions must not receive cached content.

Do not cache positive or negative authorization decisions.

An unavailable authorization dependency must fail closed, regardless of cache availability.

## 7. R3 — Current snapshot cache

Use revision-addressed cache keys.

Proposed structure:

`archloom:cache:v1:<environment>:<namespace>:diagram:<projectId>:<revision>`

The namespace must distinguish database incarnations and prevent accidental cache reuse after a database restore or reset.

Obtain authoritative diagram revision, schema version, applicable timestamps and deletion status from PostgreSQL before selecting cached content.

Preserve live database identity verification and shared advisory-lock semantics.

A cache hit avoids loading the full PostgreSQL JSONB snapshot, not all PostgreSQL operations.

Do not replace PostgreSQL revision checks with a Redis latest-revision pointer.

Do not cache nonexistent diagrams or revision-zero empty responses initially.

## 8. R4 — Immutable version preview cache

Cache version detail responses using immutable version identity.

Proposed key:

`archloom:cache:v1:<environment>:<namespace>:version:<projectId>:<versionId>`

Verify current access, authoritative version existence, metadata and deletion state before using cached content.

Only cache validated immutable version payloads.

Do not cache the mutable version-history list in this feature.

Restoring a version creates a new authoritative diagram revision; it does not mutate the immutable historical checkpoint.

## 9. R5 — Cache-aside behavior

Read flow:

1. Authenticate and authorize the request.
2. Verify authoritative database identity, deletion state and current record metadata.
3. Derive the cache key from authoritative identity.
4. Attempt a bounded Redis read.
5. Validate the cached envelope and payload.
6. Return valid cached content when consistent with the authoritative record.
7. Otherwise load the authoritative PostgreSQL payload.
8. Validate and populate the appropriate cache entry.
9. Return the existing API response contract.

Cache write failure must not turn an otherwise successful database read into an application error.

The implementation must define an explicit read consistency point and preserve accepted locking and lifecycle guarantees.

Avoid unbounded Redis network waits inside database transactions.

## 10. R6 — Save, restore and cache consistency

All saves, checkpoints and restores continue through the existing PostgreSQL transactions.

Redis must never become the source of the next revision number.

A committed save or restore selects a new revision-addressed key on subsequent reads.

A delayed cache fill from an older revision must not replace the new revision's cached value.

Cache invalidation or population failure must not change mutation receipts or convert a committed save into an apparent failure.

Old revision entries may expire naturally, subject to the deletion policy.

No write-behind persistence.

## 11. R7 — Project deletion lifecycle

Preserve the transactional Project lifecycle outbox, Kafka consumer, deletion worker and permanent PostgreSQL tombstone.

Deleted projects must never become accessible because a Redis entry remains.

A late cache population must not resurrect deleted diagram content.

Provide bounded, best-effort cache cleanup for deleted projects and a documented maximum residual cache lifetime.

Cache cleanup failure must not prevent or roll back authoritative PostgreSQL cleanup or Kafka acknowledgement.

Define how residual private cache data and in-flight fills are handled before approving integration.

No broad Redis key scans or unbounded deletion operations on request paths.

## 12. R8 — Cache failure policy

Redis caching is an optional performance dependency.

For an authorized request:

- Cache unavailable: read PostgreSQL.
- Cache miss: read PostgreSQL.
- Cache timeout: read PostgreSQL within existing request bounds.
- Invalid cached payload: ignore it and read PostgreSQL.
- Cache write failure: return the valid database response.
- Memory eviction: treat as an ordinary cache miss.

If authoritative PostgreSQL checks fail, preserve the existing service-unavailable behavior.

Never serve stale cache content as an alternative to an unavailable authorization service or authoritative database.

Preserve existing rate-limiter fail-closed behavior and its restart quarantine.

## 13. R9 — Cache client and configuration

Reuse the installed node-redis dependency.

Do not import Project Service implementation code directly into the Diagram Service.

Use one independently configured cache connection per Diagram Service process.

Proposed initial command deadline: 100 ms, subject to measurement.

Use bounded reconnect behavior, bounded command admission and no unbounded offline queue.

Default-disabled application cache configuration.

Separate local and isolated-test configuration, credentials and key namespaces.

Cloud and production caching remain disabled.

Keep credentials in ignored application-local configuration files.

No secrets in browser-visible configuration.

## 14. R10 — Cache memory and expiration

Proposed starting defaults:

- Current diagram TTL: 60 seconds.
- Immutable version TTL: 300 seconds.
- TTL jitter: up to 20% below the configured maximum.
- Maximum cache entry size: 1 MiB, including envelope.
- Skip oversized entries without rejecting valid API requests.

Do not refresh TTL indefinitely on ordinary hits.

Every cached private payload must have bounded expiration.

Memory pressure may evict cache keys but must not affect rate-limiter keys.

Measure real memory use, serialization overhead and cache efficiency before finalizing defaults.

## 15. R11 — Concurrent misses

Introduce bounded per-process single-flight for identical eligible cache fills.

Prevent an unlimited number of pending keys, waiting callers or retained payloads.

Do not share authorization decisions between callers.

Do not allow a failed fill to permanently block subsequent requests.

Verify behavior across two actual Diagram Service processes.

A distributed lock is not mandatory unless measurements establish a genuine need.

If required, its ownership, expiry, timeout and failure semantics need separate specification approval.

## 16. R12 — Observability and performance

Measure:

- Cache hits.
- Cache misses.
- Cache bypasses.
- Cache errors and timeouts.
- Cache population failures.
- Payload reads from PostgreSQL.
- Metadata reads from PostgreSQL.
- p50 and p95 request latency.
- Redis memory and eviction behavior.

Do not log snapshots, tokens, emails, credentials or private project data.

Use bounded-cardinality telemetry without project IDs as metric labels.

Benchmark small, medium and large representative synthetic graphs.

Compare cache-disabled, cold-cache and warm-cache conditions using the same dataset and concurrency.

Retain exact benchmark commands, revisions, environment and limitations.

## 17. R13 — Workflow and activation

Implement one unit at a time through the existing specification, development, verification, review and acceptance workflow.

Each unit requires:

- Individually approved specification.
- Descriptive feature branch.
- Actual task-policy analysis.
- Scoped implementation and evidence.
- Companion implementation report.
- Applicable hosted CI and independent review.
- Developer acceptance.
- Separate publication and merge authorization.

Ordinary local cache activation occurs only after integrated acceptance and separate developer authorization.

Preserve the currently operational Feature 13 persistence environment.

## 18. Execution sequence

| Unit | Specification | Scope |
|---|---|---|
| 13A.01 | 01-cache-infrastructure.spec.md | Independent Redis cache and learning exercises |
| 13A.02 | 02-cache-client.spec.md | Connection lifecycle, bounded operations and cache-aside primitives |
| 13A.03 | 03-diagram-snapshot-cache.spec.md | Current revision-addressed snapshots |
| 13A.04 | 04-version-preview-cache.spec.md | Immutable version previews |
| 13A.05 | 05-cache-reliability.spec.md | Concurrent misses, memory pressure, stampede prevention |
| 13A.06 | 06-cache-integrated-acceptance.spec.md | Benchmarks, multi-instance verification and acceptance |

Do not create empty future specification files.

## 19. Feature-level acceptance

- Authorized cache hits return correct content.
- Cache misses preserve existing behavior.
- Redis failure falls back to PostgreSQL.
- Authorization and database failures retain existing fail-closed behavior.
- New saves and restores cannot be overwritten by stale cache fills.
- Deleted or inaccessible projects cannot disclose cached content.
- Redis cache eviction and restart do not affect the rate limiter.
- Existing mutation, concurrency and lifecycle contracts remain intact.
- Two Diagram Service instances share eligible cached content.
- Cache resources and concurrent work remain bounded.
- Measurable improvement is established for a representative workload.
- If no meaningful benefit is demonstrated, leave application caching disabled and report the trade-off.
- Relevant local, hosted CI and independent review requirements pass.
- Ordinary activation and final runtime evidence receive developer acceptance.

## 20. Out of scope

- Permission and authentication caching.
- Project-list and collaborator-role caching.
- Mutable History-list caching.
- Browser or CDN caching.
- Redis-backed authoritative persistence.
- Write-behind persistence.
- Redis Cluster and Sentinel.
- New databases or microservices.
- New UI designs.
- Real-time collaboration.
- AI Copilot.
- Cloud deployment.
- Unrelated refactoring.
- Feature 14 or later feature implementation.
