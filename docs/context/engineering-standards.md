# ARCHLOOM — Master Scalability, Reliability, Security and Architecture Standards

## 1. Product and engineering objective

ARCHLOOM is being developed as a scalable AI-powered visual learning, architecture design, simulation and content creation platform.

Our long-term product architecture must support millions of users, including potentially one million or more simultaneously connected users.

The application must be secure, reliable, maintainable, observable, horizontally scalable and cost-efficient.

Magical Canvas will become the single canonical rendering and editing engine.

These requirements apply to the current migration and every future development milestone.

Design for future scale, but implement infrastructure incrementally based on actual requirements and measured demand.

Do not overengineer, introduce unnecessary microservices or provision expensive infrastructure merely to demonstrate scalability.

Do not claim support for millions of concurrent users without representative load testing and capacity evidence.

## 2. Existing architecture and development scope

Preserve and evolve our existing Nx monorepo architecture:

- Next.js and React frontend.
- Platform-independent Magical Canvas core.
- Shared web and mobile rendering contracts.
- Shared UI components and design tokens.
- Express microservices.
- Project Service.
- Diagram Service.
- Tutor Service.
- Notification Service.
- Clerk authentication.
- PostgreSQL and Prisma.
- Redis distributed rate limiting and future caching.
- Kafka event-driven communication.
- Existing GitHub CI and independent Codex review workflow.

Maintain existing service responsibilities, database ownership, API contracts, security controls and approved functionality.

During the current migration, prioritize completing Magical Canvas integration and verified React Flow parity.

Record future scalability improvements without unnecessarily expanding the migration scope.

Critical security, authorization, data integrity and reliability defects cannot be deferred past the acceptance of affected functionality.

## 3. Microservices architecture

Every service must have a clearly defined business responsibility.

Project Service owns projects, membership, invitations and project authorization.

Diagram Service owns architecture snapshots, boards, personal conversations, revisions, document persistence and document cleanup.

Tutor Service owns AI generation, tutor orchestration, streaming and provider integration.

Notification Service owns notification processing and delivery.

Do not introduce another microservice unless an independent scaling, ownership, security or workload-isolation requirement justifies it.

Requirements:

- Services must be independently buildable, testable and deployable.
- Keep request-serving processes stateless wherever practical.
- Do not depend on process-local state for distributed correctness.
- Do not directly read or modify another service's database.
- Share typed contracts rather than another service's internal implementation.
- Avoid circular service dependencies.
- Avoid long chains of synchronous HTTP calls.
- Use synchronous communication for operations requiring an immediate authoritative response.
- Use asynchronous events for suitable background work and cross-service lifecycle propagation.
- Keep shared libraries small, cohesive and free from unrelated business logic.
- Enforce Nx module boundaries.
- Keep domain logic independent of infrastructure and framework details where practical.

Use composition and reusable modules rather than unnecessary abstraction layers.

## 4. Horizontal scalability

Design every request-serving service so multiple instances can run concurrently.

Requirements:

- No dependence on sticky sessions for correctness.
- No in-memory user sessions as the authoritative state.
- No local filesystem dependency for durable application data.
- No process-local counters for global quotas or rate limits.
- No assumption that requests from the same user reach the same instance.
- Use distributed coordination only where correctness requires it.
- Bound all queues, caches, connection pools and pending operations.
- Support graceful startup and shutdown.
- Support readiness and liveness checks.
- Drain in-flight requests during controlled deployment.
- Consider CPU, memory, concurrency, request latency and queue backlog when designing future autoscaling policies.

Separate resource-intensive AI generation, media processing and video export from ordinary application traffic as their workloads grow.

Test with multiple service instances before claiming horizontal scalability.

## 5. Frontend and Magical Canvas performance

Magical Canvas must remain responsive independently of backend and AI-provider latency.

Keep rendering primarily client-side.

Do not send network requests for every mouse movement, drawing frame, pan, zoom or pointer event.

Requirements:

- Render animations locally using deterministic timelines.
- Separate high-frequency rendering state from ordinary React application state.
- Avoid unnecessary React rerenders.
- Avoid copying or serializing the complete document on every animation frame.
- Use requestAnimationFrame appropriately.
- Implement viewport-based rendering or culling where measurements justify it.
- Use efficient hit testing and spatial indexing when document sizes require them.
- Cache reusable geometry, paths and visual assets with bounded memory.
- Lazy-load heavy editor, export and multimedia functionality.
- Avoid loading the entire component library or lesson history unnecessarily.
- Release event listeners, timers, streams, object URLs, workers and renderer resources.
- Prevent memory leaks during long editing sessions.
- Use background workers for expensive computation when justified by profiling.
- Preserve responsive desktop, tablet and mobile behavior.
- Support reduced motion and keyboard accessibility.

Performance targets, subject to agreed devices and representative document sizes:

- Local interaction acknowledgement below 100 ms.
- Smooth drawing, panning and zooming.
- Target 60 FPS during ordinary canvas interaction.
- No unnecessary blocking of the browser main thread.
- No loss of meaningful canvas content while AI generation is pending.

Measure frame timing, memory, input latency and rendering performance.

Do not present target values as achieved measurements.

## 6. Unified editor and document integrity

The unified workspace may retain separate Diagram and Board documents.

Both must use the same Magical Canvas rendering engine while preserving their independent persistence and revision contracts.

Requirements:

- Preserve stable node, edge, element and document IDs.
- Keep the architecture domain model independent of the renderer.
- Maintain deterministic snapshot adapters.
- Never silently discard unsupported document data.
- Validate all loaded and generated documents.
- Preserve existing diagram snapshots and version history.
- Keep Design and Learn autosave lifecycles isolated.
- Prevent mode switching from losing pending edits.
- Prevent late responses from modifying the wrong document.
- Prevent AI lessons from overwriting architecture documents.
- Preserve revision conflict handling.
- Prevent stale saves from recreating deleted documents.
- Prevent project switching from exposing previous users' private state.

Do not retire React Flow until parity, rollback and migration acceptance criteria pass.

## 7. Database architecture

PostgreSQL remains the authoritative persistent data store.

Redis must never become the sole source of truth for durable documents or permissions.

Requirements:

- Preserve separate service data ownership.
- Use least-privileged runtime database roles.
- Separate migration, application and cleanup identities.
- Use database transactions for related atomic changes.
- Use database constraints as a second layer of data protection.
- Preserve optimistic concurrency control.
- Preserve idempotency receipts and uniqueness constraints.
- Design indexes around actual query patterns.
- Prevent N+1 queries.
- Avoid unbounded result sets.
- Use bounded pagination for document history, projects and large collections.
- Measure expensive queries using appropriate query plans.
- Bound database connection pools.
- Calculate aggregate connection usage across all service replicas.
- Keep transaction durations short.
- Avoid holding database transactions open while waiting for LLMs or unrelated network calls.
- Define retention and pruning policies for growing tables.
- Preserve deletion markers and safe reconciliation semantics.

Do not introduce database partitioning, sharding or read replicas before justified by workload measurements.

When required later, introduce connection pooling infrastructure, replicas and partitioning incrementally.

Authorization, deletion and revision checks must not rely on potentially stale replica data unless a separately approved consistency mechanism proves correctness.

## 8. Save and persistence reliability

Document saving must remain correct under concurrent editing, retries and network failures.

Requirements:

- Preserve revision-based optimistic concurrency control.
- Make duplicate save attempts idempotent.
- Reject reuse of the same idempotency identity with a different payload.
- Coalesce repeated edits into efficient saves.
- Avoid overlapping uncontrolled save requests.
- Maintain bounded pending-save state.
- Preserve unsaved drafts during recoverable failures.
- Display accurate saving, saved, unsaved and conflict states.
- Do not report success before durable acknowledgement.
- Handle refresh, project switching, browser navigation and interrupted connections.
- Verify deletion and membership revocation races.

Autosave frequency must be measured and optimized later without weakening data durability.

Real-time collaboration must have a separately approved consistency and conflict-resolution model. Ordinary last-write-wins behavior is not sufficient for every collaborative editing requirement.

## 9. Redis architecture

Reuse the existing accepted Redis rate-limiting infrastructure and Feature 13A work where appropriate.

Redis caching must be adapted to Magical Canvas rather than coupled to React Flow.

Requirements:

- Use cache-aside for suitable read-heavy data.
- Preserve authoritative PostgreSQL state.
- Perform authorization before returning protected cached data.
- Include required project, document type, revision, schema and environment identity in cache keys.
- Include user identity wherever private caching is explicitly approved.
- Prefer not to cache private conversations unless justified and independently reviewed.
- Prevent cross-user and cross-project cache leakage.
- Validate cache payload identity, schema and size.
- Use bounded TTL and jitter.
- Prevent stale data exposure after saves, restores, deletion or permission changes.
- Implement bounded single-flight where justified.
- Prevent cache stampedes.
- Bound outstanding Redis commands.
- Implement independent command deadlines and connection watchdogs.
- Reject events from obsolete connection generations.
- Recover safely from Redis restarts and outages.
- Do not automatically replay writes with uncertain execution outcomes.
- Separate workloads requiring different eviction and availability policies.

Ordinary read caching should safely fall back to authorized database reads when Redis is unavailable, subject to database capacity protection.

Security-sensitive rate limiting and distributed quotas require explicit failure policies. Never silently bypass them when Redis is unavailable.

Caching remains disabled until the revised implementation, failure tests and performance acceptance pass.

## 10. Service-to-service communication

Every outbound network operation must have a bounded lifetime.

Requirements:

- Enforce an end-to-end request deadline, including response body consumption.
- Propagate cancellation where supported.
- Use AbortController or equivalent cancellation mechanisms.
- Release stream readers and transport resources.
- Reject late responses.
- Validate every response at runtime.
- Bound response payload sizes.
- Use authenticated service identities.
- Do not trust caller-supplied service identity headers.
- Distinguish timeout, unavailable, invalid response and authoritative negative response.

Retry only transient failures where retrying is safe.

Use bounded retry counts, exponential backoff, jitter and retry budgets.

Avoid retry amplification across multiple service layers.

Do not retry unsafe mutations without an approved idempotency mechanism.

Preserve the pending 13.07a authorization and 13.07b reconciliation reliability requirements.

Port accepted reliability corrections into the shared service-auth library when integrating the handover.

Authorization failures must fail closed.

An unavailable or malformed project-existence response must never be interpreted as proof that a project has been deleted.

## 11. Kafka and asynchronous processing

Preserve the existing event-driven architecture.

Requirements:

- Use transactional outbox for applicable durable domain events.
- Use versioned event contracts.
- Define event ownership and partition keys.
- Preserve required per-project or per-entity ordering.
- Assume at-least-once delivery.
- Implement idempotent consumers.
- Commit offsets only after the required durable processing succeeds.
- Prevent duplicate processing from producing duplicate side effects.
- Handle delayed and out-of-order events.
- Implement bounded retry policies.
- Maintain dead-letter handling and recovery procedures.
- Monitor consumer lag and outbox backlog.
- Avoid unbounded consumer concurrency.
- Support graceful consumer shutdown and rebalancing.

Project deletion must safely remove all applicable Diagram and Board data.

Member removal must remove only the departing member's private conversation according to the approved lifecycle contract.

Handle removal and rejoining safely so delayed events cannot delete a new membership's data.

Reconciliation must recover missed cleanup without using uncertain information to authorize destructive operations.

## 12. Authentication and authorization

Security is a non-negotiable architecture requirement.

Clerk authenticates the user. Application services remain responsible for authorization.

Requirements:

- Verify JWT signatures and applicable issuer, audience and expiration requirements.
- Never trust decoded but unverified tokens.
- Derive user identity from verified credentials.
- Never trust user-supplied role or ownership fields.
- Verify project access server-side on every protected operation.
- Enforce Owner, Editor and Viewer permissions.
- Enforce object-level authorization.
- Enforce function-level authorization.
- Prevent insecure direct object references.
- Prevent horizontal and vertical privilege escalation.
- Protect internal service endpoints with dedicated service identities.
- Enforce least privilege for all service permissions.
- Fail closed when authorization cannot be established.
- Prevent access through stale sessions after membership revocation.

For the currently approved Tutor Service contract, only authorized Owner and Editor identities may generate or modify shared lesson content.

Viewer access must remain read-only according to the approved policy.

Private conversations must never become accessible to another member, including the project owner, without a separately approved policy.

## 13. API and application security

Follow the OWASP API Security Top 10 and applicable application security practices.

Requirements:

- Validate all request bodies, headers, route parameters and query parameters.
- Apply explicit request, response and upload size limits.
- Use allowlisted fields and runtime schemas.
- Prevent SQL injection and unsafe query construction.
- Prevent XSS and unsafe HTML rendering.
- Prevent SSRF through user-provided URLs, references and AI tools.
- Enforce safe URL protocols and approved outbound network destinations.
- Use restrictive CORS configuration.
- Apply CSRF protection where cookie-based authentication requires it.
- Apply appropriate CSP, security headers and secure cookie settings.
- Use HTTPS/TLS in production.
- Use safe error responses that do not expose stack traces or credentials.
- Apply endpoint-specific abuse protection.
- Prevent unrestricted resource consumption.

Do not rely on frontend restrictions, hidden buttons or route guards as the actual security boundary.

## 14. AI and LLM security

AI-generated content must always be treated as untrusted data.

Requirements:

- Use structured, typed and runtime-validated AI output contracts.
- Never execute arbitrary AI-generated JavaScript, HTML, shell commands or code.
- Render SVG and illustration content through approved, restricted primitives.
- Prevent script execution, unsafe SVG attributes and external-resource loading.
- Bound SVG path complexity, coordinate ranges and element counts.
- Treat retrieved documents, user messages, images and tool outputs as untrusted.
- Defend against direct and indirect prompt injection.
- Do not treat prompt instructions as a security boundary.
- Prevent model access to application secrets or unrelated user data.
- Enforce authorization outside the model.
- Restrict future AI tools to explicitly allowed operations.
- Validate tool arguments and results.
- Require appropriate approval for sensitive or destructive tool operations.
- Preserve tenant isolation in future RAG retrieval and vector storage.
- Do not include private chat content in shared cache entries, telemetry or public assets.

Provider credentials must remain server-side.

No browser or mobile client may receive provider API keys.

## 15. AI scalability and cost protection

AI generation must not consume unlimited resources.

Requirements:

- Distributed per-user and global rate limits.
- Project-level or organization-level quotas where applicable.
- Bounded concurrent generations.
- Maximum prompt and context sizes.
- Maximum output token budgets.
- Maximum generation duration.
- Bounded retries and queued jobs.
- Provider-specific concurrency and token-rate limits.
- Cancellation of obsolete generation requests.
- Safe handling of provider 429, timeout and outage responses.
- Explicit queue-full and capacity-exhausted responses.
- Usage tracking and cost attribution.
- Global cost safeguards and emergency disable controls.
- Independent concurrency limits for text, images, audio and video.

Introduce provider abstraction without hiding provider-specific constraints.

Do not silently switch to another paid provider.

Do not introduce new paid AI usage or infrastructure without approval.

Heavy exports and media processing must eventually run as asynchronous jobs outside ordinary API request processes.

## 16. Streaming and interactive reliability

Preserve the existing planned streaming and deterministic rendering architecture.

Requirements:

- Stream structured, validated lesson chunks.
- Use stable request, session and generation identities.
- Reject duplicate, invalid or stale stream actions.
- Bound streaming buffers and outstanding asset work.
- Respect slow-client backpressure.
- Handle stream disconnects and cancellation.
- Stop unnecessary upstream work where the provider supports cancellation.
- Prevent an interrupted generation from corrupting saved documents.
- Preserve the last meaningful visual state.
- Provide honest pending, partial, failed and retry states.
- Do not present rehearsal content as live AI generation.

Target first meaningful explanation in 1–2 seconds and first meaningful visual in 2–3 seconds, subject to provider capability and actual measurements.

Separate acknowledgement latency from actual meaningful-content latency.

## 17. Asset and media architecture

Do not store unnecessarily large images, audio files or video binaries directly in ordinary board JSON or database records.

When approved, introduce object storage for large media assets.

Requirements:

- Store asset metadata and references separately from large binary content.
- Use appropriately authorized upload and download URLs.
- Prevent public exposure of private media.
- Validate file types and sizes.
- Protect against malicious documents and decompression bombs.
- Apply appropriate content inspection.
- Use immutable asset identity or versioning where beneficial.
- Deduplicate only within approved privacy and ownership boundaries.
- Define asset deletion and retention lifecycles.
- Serve public static assets through a CDN.
- Apply correct cache-control policies to private assets.

Do not allow the CDN to cache protected responses in a way that bypasses user authorization.

## 18. Secrets and infrastructure security

Requirements:

- Never commit secrets or credentials.
- Never print tokens, database URLs or provider keys.
- Keep environment files gitignored.
- Use separate development, test, staging and production credentials.
- Use managed secret storage in production when approved.
- Use dedicated service identities.
- Apply least-privileged IAM permissions.
- Restrict internal services, databases, Redis and Kafka from public network access.
- Encrypt sensitive data in transit and at rest.
- Rotate credentials according to an approved policy.
- Maintain dependency and vulnerability scanning.
- Preserve existing secret scanning and branch protection.
- Maintain auditability for privileged and destructive operations.

Use separate database instances or isolated environments when branches have incompatible schemas.

Never modify shared databases merely to make a test suite pass.

## 19. Observability

Every service must be diagnosable without relying on manual debugging.

Design consistent structured logging, metrics and distributed tracing.

Requirements:

- Request and correlation IDs.
- Service name and deployment version.
- HTTP request latency and error rates.
- Request volume and active concurrency.
- CPU, memory and event-loop metrics.
- Database pool usage and query latency.
- Redis latency, hit rate, failures and queue usage.
- Kafka lag, retries and dead-letter counts.
- AI provider latency, failures and token consumption.
- AI queue age and cancellation metrics.
- Canvas rendering and memory metrics where appropriate.

Use low-cardinality metric labels.

Do not place user IDs, project IDs or raw prompt text into unrestricted metrics labels.

Do not log private conversations, JWTs or sensitive payloads.

Define alert thresholds and actionable operational runbooks before production deployment.

Reuse existing instrumentation. New observability platforms require approval.

## 20. Fault tolerance and graceful degradation

A failure in one component must not unnecessarily disable the entire platform.

Expected behavior:

- AI provider unavailable: existing boards and manual editing remain usable.
- Cache Redis unavailable: safe authorized database fallback with capacity protection.
- Rate-limit Redis unavailable: follow the approved security-sensitive failure policy.
- Project authorization unavailable: protected access fails closed.
- Notification Service unavailable: durable pending notifications recover later.
- Kafka unavailable: preserve outbox data and recover safely.
- Database unavailable: show accurate save failure and preserve recoverable drafts where possible.
- Network disconnected: avoid false save confirmation and protect pending local changes.
- Client disconnected during generation: release resources and stop unnecessary work where possible.

Use circuit breakers, bulkheads, bounded concurrency and load shedding when justified by failure behavior.

Do not introduce resilience abstractions without a demonstrated requirement.

## 21. Availability and disaster recovery

Before production deployment, prepare an approved architecture for:

- Multi-availability-zone service deployment.
- Highly available authoritative databases.
- Tested automated backups.
- Point-in-time recovery where appropriate.
- Restore verification.
- Redis availability and recovery.
- Kafka durable storage and replication.
- Infrastructure as code.
- Incident response.
- Rollback and disaster recovery procedures.

Define recovery time objectives and recovery point objectives for each critical business capability.

A backup is not considered verified until restoration has been successfully tested.

Start with an appropriate single-region architecture. Introduce multi-region or cell-based architecture only when traffic, availability and disaster-recovery requirements justify the additional complexity.

## 22. Deployment and database migration safety

Requirements:

- Support backward-compatible releases.
- Preserve API compatibility across rolling deployments.
- Version public and cross-service contracts.
- Use additive database changes where practical.
- Separate schema expansion from destructive schema contraction.
- Verify compatibility of old and new service versions.
- Prevent older workers from operating against incompatible database schemas.
- Provide a rollback plan.
- Validate migrations against representative data.
- Use isolated test environments.
- Preserve existing records during migrations.
- Never reset or destroy shared development databases without explicit approval.

Use reversible feature flags and controlled rollout for significant new functionality.

Production deployment, infrastructure provisioning and destructive operations require separate authorization.

## 23. Capacity planning and load testing

Do not use registered-user count alone to estimate infrastructure requirements.

Model:

- Concurrent connected users.
- Active request-generating users.
- Requests per second by endpoint.
- Document size distribution.
- Autosave frequency.
- Read/write ratios.
- Concurrent AI generations.
- AI token throughput and provider quotas.
- Streaming connection duration.
- Kafka event throughput.
- Database connections.
- Redis throughput and memory.
- Network bandwidth.
- Large media upload and export workloads.

Use realistic workload assumptions and representative data.

Testing must progress from local verification to approved production-like environments.

Include:

- Baseline performance tests.
- Multi-instance tests.
- Sustained load tests.
- Spike tests.
- Stress tests.
- Long-running soak tests.
- Failure-injection tests.
- Recovery tests.
- Concurrency and race-condition tests.
- Security and abuse tests.

Measure P50, P95 and P99 latency, throughput, error rate, resource usage, backlog and saturation.

Do not run large-scale tests against production or external providers without approval.

Do not claim one-million-user support based on synthetic unit tests or successful local Docker execution.

## 24. Engineering quality and acceptance

Follow the existing ARCHLOOM development workflow.

For every meaningful unit:

1. Inspect actual source, dependencies and approved requirements.
2. Identify scalability, reliability and security implications.
3. Prepare a proportionate implementation specification.
4. Define measurable acceptance criteria.
5. Obtain required approval.
6. Implement only the approved scope.
7. Run applicable verification.
8. Complete independent review.
9. Record evidence and limitations.
10. Update the consolidated progress tracker.

Use STRICT classification for authentication, authorization, schema changes, transactions, concurrency, caching correctness, Kafka processing, deletion, security and infrastructure changes.

Preserve existing CI, Codex review, correction-round accounting and developer merge approval.

Do not weaken tests, security policies or architectural boundaries to pass verification.

Maintain exact-revision evidence.

## 25. Mandatory architecture review checklist

Every implementation specification must answer:

- Can this functionality run across multiple instances?
- Does it preserve service and database ownership?
- What is its source of truth?
- What happens when a dependency fails?
- Are network calls bounded by deadlines?
- Can retries create duplicate side effects?
- Can concurrent requests corrupt state?
- Can a user access another user's data?
- Can stale data bypass authorization or deletion?
- Can the operation consume unlimited CPU, memory, tokens or storage?
- Are resources released after cancellation or failure?
- Are errors observable and recoverable?
- Does the change preserve backward compatibility?
- What is the rollback strategy?
- What tests prove the required behavior?

If a requirement does not apply, state why.

## 26. Current Magical Canvas migration instructions

Continue the approved migration first.

Do not expand the current milestone into a full production infrastructure implementation.

Apply all relevant architecture, security, resource-management and correctness requirements to current work.

Inspect existing implementations before adding new abstractions.

Preserve Diagram Service, Tutor Service, Project Service, Notification Service, PostgreSQL, Redis and Kafka functionality.

Maintain the separate Diagram and Board persistence contracts.

Complete the outstanding V2.03 acceptance requirements and approved unified-editor phases.

Record 13.07a and 13.07b as required reliability integration dependencies.

Do not introduce Redis snapshot caching or real-time collaboration during this milestone unless separately approved.

After migration, take ownership of Agent 1's handover and adapt pending backend reliability and caching work to Magical Canvas.

Preserve PR #52 and all applicable acceptance history.

## 27. Immediate requested deliverable

Before adding new implementation scope:

- Inspect these standards against the current ARCHLOOM source and approved specifications.
- Identify existing compliance, gaps, risks and future work.
- Separate mandatory migration fixes from deferred production infrastructure.
- Identify conflicts with previously approved decisions.
- Propose the canonical location for this engineering standard.
- Prepare an incremental scalability and security roadmap.
- Continue unaffected work within existing approved scope.

Do not create new microservices, infrastructure, database migrations, paid services or unnecessary refactoring solely because they appear in this long-term standard.

Our goal is one reliable, secure and scalable ARCHLOOM product, developed incrementally with measurable engineering evidence.
