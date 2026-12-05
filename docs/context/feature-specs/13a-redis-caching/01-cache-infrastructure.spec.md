# Feature 13A.01 — Caching Fundamentals and Infrastructure

**Status:** APPROVED — developer approval in ChatGPT of R1–R10, D1–D14, configuration defaults and scope boundaries  
**Feature ID:** 13A.01  
**Integration branch:** dev  
**Baseline:** 02bca5070c7689dacc7d19f51cb6e230e3b04df3  
**Feature branch:** feature/redis-cache-infrastructure  
**Specification:** docs/context/feature-specs/13a-redis-caching/01-cache-infrastructure.spec.md  
**Companion report:** 01-cache-infrastructure.report.md

## Objective

Provision an independent, disposable Redis cache instance for future Diagram Service caching.

Demonstrate Redis cache fundamentals and verify that memory eviction, expiration, restart and failure of the cache cannot interfere with the existing Redis rate limiter.

Do not change application behavior.

## Dependencies

- Feature 12B accepted Redis rate-limiter infrastructure.
- Feature 13 ordinary local persistence activated.
- Approved Feature 13A architecture.
- Existing Docker Compose project nx-learning.

## R1 — Infrastructure preflight

Read AGENTS.md and required repository context.

Verify:

- Latest dev revision.
- Local working trees and active worktrees.
- Current Archloom services and Compose project identity.
- Existing Redis rate-limiter health and configuration.
- Port 6380 availability.
- Docker image availability and platform compatibility.
- Sufficient local memory.

Preserve the active nx-learning-1307 application worktree and other test sessions.

Do not stop unrelated processes to resolve port conflicts.

## R2 — Independent Redis service

Add a new Compose service named `redis-cache`.

Use the verified official `redis:8.2.11` image, subject to availability and compatibility.

Configuration:

- Host binding: `127.0.0.1:6380`.
- Container port: 6379.
- Docker network service address: `redis-cache:6379`.
- Redis maxmemory: 64 MiB.
- Proposed container memory limit: 128 MiB.
- Eviction policy: allkeys-lfu.
- AOF disabled.
- RDB snapshotting disabled.
- Authenticated PING health check.

Use an explicit optional Compose profile, proposed name `caching`.

The service must not start during an ordinary existing launcher invocation.

Do not add it to the existing launcher in this unit.

## R3 — Independent credentials

Use a dedicated cache credential, proposed variable:

`DIAGRAM_CACHE_REDIS_PASSWORD`

Do not reuse the rate-limiter password.

Provide a safe placeholder in the appropriate tracked configuration template.

Store the actual credential only in approved ignored local configuration.

No default password.

Missing credentials must prevent the new cache service from starting.

Do not print credentials through Docker Compose inspection, CLI arguments, process output, screenshots or reports.

Do not modify existing rate-limiter credentials.

## R4 — Disposable cache storage

Explicitly disable both AOF and RDB persistence.

Do not attach the existing Redis data volume.

Do not create a durable named cache volume.

Use an appropriate ephemeral data directory or tmpfs after verifying the image's volume behavior and resource requirements.

Account for any image-declared anonymous volume; do not leave unnecessary persistent cache files.

Demonstrate that synthetic cached entries are absent after a controlled restart of the cache process.

Cache data is recoverable from authoritative storage and must not require backups.

## R5 — Rate-limiter isolation

Do not modify any existing rate-limiter service settings.

Preserve:

- Redis port 6379.
- Existing volume.
- 128 MiB maxmemory.
- noeviction policy.
- AOF and every-second synchronization.
- Authentication.
- Existing restart quarantine behavior.

Demonstrate separate cache and rate-limiter instance identities.

Populate a uniquely named, harmless synthetic sentinel key on the rate-limiter instance.

Perform cache-only restart and eviction exercises.

Verify the sentinel and its expiry remain unaffected, then remove only the synthetic sentinel.

Never write test data into the rate-limiter application namespace.

## R6 — Fundamental Redis exercises

Use only synthetic entries with a unique run prefix:

`archloom:learning:13a01:<runId>:`

Complete:

1. Authenticated PING.
2. SET and GET.
3. EXISTS and DEL.
4. SET with expiration.
5. TTL and PTTL.
6. Automatic expiration.
7. Key overwrite with explicit TTL.
8. Simulated cache miss.
9. INFO memory.
10. INFO stats.
11. Expiration and eviction counter inspection.

Use bounded payload sizes.

Remove only keys created by this exercise.

Never use FLUSHALL or FLUSHDB.

## R7 — TTL behavior

Create a synthetic entry with a short known TTL.

Verify the entry is returned before expiration.

Verify the TTL decreases.

Verify GET returns nil after expiration.

Verify that the application concept of a cache miss is distinct from a connection error.

Demonstrate the Redis TTL values for existing expiring keys, missing keys and existing non-expiring keys.

Do not create non-expiring application cache entries.

## R8 — Eviction and memory pressure

Use an isolated disposable cache instance or a controlled empty new cache containing only synthetic data.

Populate bounded test data until the configured maxmemory threshold causes eviction.

Verify:

- allkeys-lfu is the active policy.
- `evicted_keys` increases.
- Redis remains responsive.
- Evicted entries behave as cache misses.
- The existing rate-limiter instance is unaffected.

Use controlled access-frequency examples to illustrate LFU behavior.

Redis eviction is approximate: do not require a specific key to survive every run.

If desired, compare LRU and LFU in disposable learning instances only.

Do not change the live rate-limiter eviction policy or memory limit.

## R9 — Restart and connectivity

Restart only the new cache instance.

Verify:

- Cache entries are disposable and do not survive the process restart.
- Authentication and cache settings remain effective.
- Existing PostgreSQL, Kafka and rate-limiter resources are unchanged.
- No application source changes are required.
- Existing ordinary diagram persistence remains available.

Stopping the cache must not stop the existing Archloom application.

Use controlled infrastructure commands that target only the new service.

Never run a full Compose down or restart the complete stack.

## R10 — Documentation

Record:

- Cache architecture and configuration.
- Exact image tag, version and platform.
- Local startup and shutdown commands.
- Secure configuration loading procedure.
- TTL, expiration and eviction exercises.
- Instance isolation evidence.
- Memory behavior and resource limits.
- Existing application smoke-test results.
- Limitations and unresolved issues.

Update the existing architecture documentation, feature specification index and progress tracker.

Prepare the matching implementation report.

## Implementation scope

Proposed allowed paths:

- `compose.yaml`: add only redis-cache and its required profile/configuration.
- `apps/diagram-service/.env.example`: safe cache infrastructure credential placeholder.
- Necessary scoped cache infrastructure documentation.
- `docs/context/architecture.md`: cache infrastructure section.
- `docs/context/progress-tracker.md`: actual status and evidence.
- `docs/context/feature-specs/README.md`: Feature 13A index.
- `docs/context/feature-specs/13a-redis-caching/`: approved overview, unit specification, report and sanitized evidence.

Any additional scope requires explicit approval.

Private ignored local configuration may be prepared for the approved cache service, but must never enter the Git diff.

## Protected scope

- Existing redis service and redis-data volume.
- Existing PostgreSQL and Kafka configuration.
- Project Service rate-limiter source.
- Diagram Service persistence source.
- Notification Service.
- Existing launcher behavior.
- Existing approved specifications.
- CI and review infrastructure.
- Package manifests and lockfiles.
- Other worktrees and private configuration.

## API and UI requirements

No new APIs.

No API contract changes.

No user interface changes.

No new visual mock or visual acceptance cycle.

Existing application behavior remains unchanged.

## Verification targets

Use the actual Compose project `nx-learning`.

Validate Compose configuration quietly, with the required existing environment loaded securely.

Start only the new cache service after developer implementation authorization.

Verify actual host binding, container health, image identity and configuration.

Verify both Redis instance identities and memory policies.

Use synthetic keys exclusively.

Where browser authentication is required for the existing application read-only smoke test, use the approved isolated Clerk procedure and mock email mode.

Run relevant repository checks and `git diff --check`.

Do not claim unrelated application tests or builds were executed if not run.

## Functional Definition of Done

| ID | Requirement |
|---|---|
| D1 | Integration baseline, worktrees, ports and existing services verified. |
| D2 | Cache service configured in a separate optional profile. |
| D3 | Cache starts on port 6380 with loopback-only host binding. |
| D4 | Separate authentication works; missing and invalid credentials are rejected. |
| D5 | Actual Redis version, image and platform verified. |
| D6 | 64 MiB maxmemory, allkeys-lfu and appropriate container headroom verified. |
| D7 | AOF and RDB disabled; cache-only restart discards synthetic data. |
| D8 | Basic Redis operations, TTL, expiration and cache misses demonstrated. |
| D9 | Memory pressure produces measurable eviction while Redis remains responsive. |
| D10 | Rate-limiter identity, settings, synthetic sentinel and existing volume remain unaffected. |
| D11 | Cache-only restart and stop do not interrupt ordinary Archloom persistence. |
| D12 | Synthetic learning keys removed; no historical data or unrelated resources removed. |
| D13 | Exact scoped diff, policy, secret scan, whitespace checks and applicable CI/review pass. |
| D14 | Implementation report, architecture documentation, index and tracker updated with actual evidence. |

## Visual Definition of Done

Not applicable. No user interface changes.

## Out of scope

Application cache client implementation, cache-aside integration, database snapshot caching, version caching, launcher integration, API changes, new dependencies, cloud deployment and historical cleanup.

No changes to the existing rate limiter or its Redis instance.

No automatic merge.

## Acceptance boundary

Infrastructure-only implementation.

The new Redis cache may be running after accepted verification, but no Archloom application data may be cached.

Application caching remains disabled.

Feature 13A.02 begins only after developer acceptance of 13A.01.
