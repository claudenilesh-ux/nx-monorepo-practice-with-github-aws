# Archloom Architecture Guide
Version 1.0 | 29 November 2026 | Learning and architecture reference

This handbook is a snapshot of the Archloom master handoff v2.0 and the subsequent proposed microservices migration. It is not an approved implementation specification. Use it for revision and interviews; use the current repository specifications for implementation. No repository inspection, deployment or live tests were performed for this edition.

## 01 | The big picture
**What is Archloom?** A collaborative architecture diagram editor. Users create projects, drag system components onto a canvas, connect them, share access and eventually collaborate in real time and generate diagrams with AI.

**Why build it?** To learn real full-stack engineering through one application rather than unrelated tutorials. Every technology should solve a problem. The target is an incremental migration from a modular Express backend to independently deployable business services, not an immediate rewrite.

@flow Next.js / Angular > API layer > Business services > Data stores
@flow Business event > Kafka > Independent consumers > Background work

**One example:** An owner shares a project. The API grants permission immediately, records an event safely, and a background service sends an email later. The recipient signs in and opens the project. Later the diagram service saves edits, Liveblocks synchronizes collaborators, and AI helps generate architecture ideas.

**Remember:** The frontend is what users interact with. The backend enforces rules. The database remembers data. Kafka carries events. Workers do background work. Redis provides fast shared state. Docker packages services; AWS runs them; CI/CD automates delivery.

**Status vocabulary:** Implemented means code exists; verified means there is evidence; accepted means all required gates are approved; proposed means a design has not been approved or implemented.

## 02 | Technology map
| Technology | Job in Archloom |
| Nx | Organizes apps, libraries, dependency graph and affected builds. |
| Next.js / React | Main editor and user workspace. |
| Angular | Secondary app for cross-framework learning. |
| Lit | Framework-independent custom HTML elements. |
| UIC / SIC / tokens | Reusable controls, composite sections, shared styling. |
| React Flow | Diagram nodes, edges, pan and zoom. |
| Express / TypeScript | HTTP API and typed service logic. |
| Clerk | Sign-in, identity and token verification. |
| PostgreSQL / Prisma | Durable relational data, queries and migrations. |
| Kafka | Durable event streaming between services. |
| Resend | Planned email provider. |
| Redis | Planned shared rate limits and cache. |
| Liveblocks | Planned real-time presence and collaboration. |
| LLM | Planned AI Copilot, structured generation. |
| Docker / Compose | Local reproducible service infrastructure. |
| AWS / GitHub Actions | Future hosting, deployment and CI/CD automation. |

**Remember:** Nx is not a frontend framework. Kafka is not a database replacement. Redis is not the source of truth for project permissions. Docker is not a cloud provider.

## 03 | What is already built?
| Area | Handoff status |
| Foundation | Nx apps, shared Lit UI, design tokens and Clerk implemented. |
| Projects | Creation, rename, deletion, workspace, My Projects and Shared with me implemented. |
| Editor | Drag/drop, move/delete nodes, directed connections, validation, keyboard connect panel, zoom/pan implemented. Diagram data remains temporary. |
| Sharing (Feature 12) | Owner/Editor/Viewer, role change, revoke access, copy link and Access Denied implemented; acceptance pending. |
| Rate limiter | Process-local Clerk recipient lookup limit implemented. |
| Kafka | Isolated practical learning completed; not integrated into Archloom. |
| Upcoming | Notification processing, Redis, persistence, collaboration, real AI and cloud deployment not implemented. |

**Feature 12 evidence reported:** 15 two-account manual checks passed (user verified); four PostgreSQL integration tests passed. Reported focused suites included 22 backend tests, 21 frontend tests and a later 17-test access suite. Do not add overlapping suites as unique totals.

**Still open:** isolated build verification, application-level signed-token checks, authenticated 429 browser state, Viewer hydration warning, responsive Share dialog verification, mandatory D1-D6 evidence and production authentication/distributed rate limiting. Keep Feature 12 marked IMPLEMENTED - ACCEPTANCE PENDING.

**Known issues:** Share dialog width fix restored proposed 520px maximum; responsive evidence remains. Grammarly attributes suggest extension-related hydration mismatch, not confirmed. Express port 3001 previously stopped listening; root cause unknown.

## 04 | Monolith to microservices
@flow Frontend > Express API > Shared PostgreSQL
Current monolith: one backend application owns project management, sharing and permissions. It can still be modular internally. It is simple to deploy, test and transact against one database.

@flow Express API > Outbox publisher > Kafka > Notification worker
Hybrid option: separate workers perform background work but share the core database. Useful, but less independent when data models are shared.

@flow API gateway > Project service > Project database
@flow Project outbox > Kafka > Notification service > Notification database
Target microservices: each business service owns its data and deploys independently. A service may use the same physical database server as another, but must not query or modify the other's private tables.

**Recommendation:** Strangler Fig migration. Preserve existing Express API, extract the new Notification Service first, introduce Diagram Service when implementing persistence, then evaluate Collaboration and AI. Do not create a service for every table or UI component. API gateway can wait until multiple HTTP services need routing.

| Monolith | Microservices |
| Simpler transactions, debugging and deployment | Separate deployments, selective scaling, stronger boundaries |
| Lower initial operational cost | More network failures, security, tracing and consistency work |

**Interview:** Kafka does not make an application a microservice system. Service ownership, deployment independence and well-defined contracts do.

## 05 | Nx monorepo and service boundaries
Nx keeps multiple applications and reusable libraries in one Git repository. A monorepo is a source-code organization choice, not a deployment architecture. Each app may have its own build and Docker image.

@code
apps/
  next-app/                 existing editor
  angular-app/              existing secondary app
  express-api/              existing; future Project Service
  notification-service/     independent Feature 12A foundation
  api-gateway/              proposed later
  diagram-service/          proposed Feature 13
  collaboration-service/    proposed Feature 14
  ai-service/               proposed Feature 15
libs/
  shared-ui/                existing
  shared-sections/          existing
  event-contracts/          proposed
  kafka-client/             proposed
  redis-client/             proposed later
  shared-auth/, shared-logging/  evaluate when needed
@end

**Rules:** Verify actual Nx conventions before adding directories. Share technical contracts and utilities, not private business data models. Use dependency boundaries to stop apps importing another service's internals. Keep outbox publisher under Project Service ownership; it may run as a separate process using that service's code and credentials.

**Revision commands:** `npx nx show projects`, `npx nx graph`, and `npx nx affected -t build,test` are illustrative Nx commands; verify installed version and configured targets first. Use affected builds only when the base/head comparison is correctly configured.

## 06 | Frontend: Next.js, Angular and Lit
Next.js is the main editor. React Flow is React-specific and handles interactive nodes and edges. Angular is a second application for practicing cross-framework reuse. TypeScript describes data shapes and catches many errors before runtime; external input still needs runtime validation.

@flow Next.js > Lit UICs / SICs > Shared design tokens
@flow Angular > Lit UICs / SICs > Shared design tokens

**UIC (UI component):** Small reusable control, such as uic-button, uic-card or uic-input. **SIC (section/interface composite):** Larger reusable section composed from controls, such as a sidebar or navigation section. Names are illustrative; check actual components.

**Lit:** Builds standard custom elements usable across frameworks. Example: a uic-button can accept a label and dispatch an event. React and Angular integrate the same element through properties/events or thin adapters. Angular custom-element configuration and Next.js client registration/SSR need deliberate handling; do not assume every component works unchanged on the server.

**Design tokens:** Shared CSS variables define colors, typography, spacing and borders. Components use tokens rather than scattered hardcoded values. The handoff describes dark identity and cyan accents; attached UI context files are generic templates, not exact token values.

**UI process:** requirements -> mock -> visual approval -> functional spec approval -> implementation -> functional and visual tests -> acceptance. Responsive viewports: 1440x900, 768x1024, 390x844. Reuse existing UICs/SICs; no unapproved changes to shared internals.

## 07 | Authentication and authorization
Authentication means who you are. Authorization means what you are allowed to do. Clerk provides identity; Archloom owns project access rules. Never trust the browser to enforce permissions by itself.

@flow Browser with Clerk token > Express verifies token > Project permission check > Allowed operation

| Role | Rights |
| Owner | Rename/delete, grant access, change roles, revoke access. |
| Editor | Modify authorized diagram; no owner-only operations. |
| Viewer | Read diagram, pan/zoom; no mutations. |

Only eligible registered users with verified primary email addresses can receive access. Copying a project link grants no permissions. Public links, unregistered invitations and ownership transfer are excluded from current scope.

**Future services:** validate token signature, issuer, expiry and intended audience/authorized parties as applicable. Authenticate internal calls separately. The Project Service is authoritative for access decisions. The Diagram and Notification services must not read its database directly. Fail closed if required authorization cannot be checked. A prior valid permission response does not guarantee permission remains valid forever; explicitly design revocation races and collaboration-session expiry.

**Security example:** A Viewer changes the frontend button state using DevTools and sends a mutation manually. Backend must reject it. An isolated SDK token test alone does not prove middleware or deployed authentication works.

## 08 | PostgreSQL and Prisma
PostgreSQL stores durable relational data. Prisma provides typed queries and migrations. A primary key identifies a row; a foreign key links related data; a unique constraint prevents duplicates; an index speeds suitable queries. A transaction groups writes so they either all succeed or all roll back.

@flow Express / Prisma > Transaction > Collaborator row + Outbox row

**Example:** Grant access and save its event together. If either insert fails, both roll back. A uniqueness constraint on project/user prevents concurrent duplicate grants even if two requests arrive together. Separate grant generation identity is needed when access is revoked and granted again.

**Database ownership proposal:** Keep existing archloom database as Project Service data; do not rename or migrate merely for 12A. Create archloom_notifications for the new service. Later consider archloom_diagrams and archloom_ai. Each has its own role/credentials, Prisma schema and migrations. Same PostgreSQL instance locally; separate physical servers only when justified. Avoid cross-service foreign keys and direct queries.

**Safe migration:** Review generated SQL, test against disposable database, back up before production migration, use backward-compatible schema changes where possible, and never reset the main development database. Production migrations are explicit deployment steps, not every replica racing to migrate.

**Revision:** ACID: atomicity (all or nothing), consistency (constraints preserved), isolation (concurrency rules), durability (committed data survives failures within database guarantees).

## 09 | HTTP, gateway and internal APIs
HTTP is synchronous request/response: a caller waits for the answer. REST is a resource-oriented API style. Kafka is asynchronous: producer records an event without waiting for every consumer to finish.

@flow Browser > API gateway > Project Service
@flow Browser > API gateway > Diagram Service
@flow Diagram Service > Internal Project API > Access decision

**Illustrative future ports:** gateway 3001, project 3002, diagram 3003, AI 3004. These are not approved routes or actual running services. Today Express listens on 3001 and Next.js on 3000. Preserve existing public routes while migrating; clients should not need to know internal service locations.

**Gateway responsibilities:** routing, public TLS termination where appropriate, request limits, correlation IDs; do not rely on gateway auth alone. Internal APIs need authenticated service identity, timeouts, bounded retries for safe operations, health checks and clear error contracts. Docker network DNS can resolve services locally; cloud service discovery comes later.

| HTTP status | Meaning |
| 401 | Authentication missing/invalid |
| 403 | Authenticated but forbidden (or use approved concealment policy) |
| 409 | Conflict, such as duplicate operation when contract specifies it |
| 429 | Rate limit reached; honor Retry-After |
| 503 | Service temporarily unavailable |

**Remember:** use REST when a decision is needed now, Kafka when independent consumers can act later. Do not turn every request into an event.

## 10 | Kafka fundamentals
Kafka is an event streaming platform. A producer publishes messages to a topic. A broker stores them. A topic is split into partitions; each partition is an ordered log. A consumer reads records and tracks offsets (positions). A consumer group shares partitions across its members.

@flow Producer > Topic: partition 0 / 1 / 2 > Consumer group
@flow Same topic > Notification group > Email jobs
@flow Same topic > Future analytics group > Activity records

**Key:** a project ID as message key generally maps related events to one partition under stable partitioning. Ordering is per partition, not global. Multiple producers, retries and outbox scheduling still require careful ordering design. A group can have at most one active consumer per partition at a time; extra consumers may be idle for consumption. Different groups independently receive the stream.

**Offset:** commit after durable work succeeds. If a consumer crashes before committing, Kafka may deliver the same record again. This is at-least-once processing; make the work idempotent. Never commit past earlier unfinished records in a partition.

**Retention and replay:** Kafka keeps records according to policy, not merely until a consumer reads them. Replay can repeat side effects unless deduplicated. Lag is how far a group is behind. Rebalancing redistributes partitions as group membership changes.

**Learning result:** three partitions, eight events; one worker received three events, another five. After the second stopped, the first received all partitions. Workload need not be evenly distributed. Local single broker, replication factor 1, is not high availability.

## 11 | Transactional outbox and duplicate protection
The dual-write problem: if Express saves access and then publishes to Kafka separately, a crash between them can leave access saved but no email event. Reversing the writes can create an event for access that was never committed.

@flow Grant request > ONE PostgreSQL transaction > Access row + PENDING event
@flow Outbox publisher > Kafka acknowledgement > Mark PUBLISHED

**Outbox:** a durable table of events waiting to publish. The publisher claims due records, sends them, waits for broker acknowledgement, and records publication. On failure it retries. Multiple publishers need recoverable claims, expiry and safe updates. A crash after broker acknowledgement but before database update may publish the event twice.

**12A.3 isolated implementation (complete; producer idempotence acceptance open):** The Project Service has a versioned access-granted contract and an additive outbox migration. Capture defaults off and is restricted to the guarded test profile. The publisher claims one row at a time with a 60-second lease and a fresh token; acknowledged records are marked published only while the token and lease remain current. Publication uses `acks: -1`, a stable event ID, a disposable test topic and retries. Kafka delivery remains at least once; consumers must deduplicate. Isolated database transaction, recovery, synthetic Kafka publication and authenticated browser sharing checks passed. Supported producer idempotence remains open for evaluation before integrated acceptance. Keep capture disabled outside isolated tests; Feature 12 D1–D6 acceptance gates remain open.

**12A.4 isolated notification consumer:** An independent mock-only process validates the shared event contract and persists one job per event and grant. Invalid or conflicting records create atomic quarantine and failure-outbox evidence without raw payloads. Manual Kafka commits follow durable persistence. A retained group registry and offset-range checks prevent silent reset of previously registered groups; records and identity evidence are retained. This unit operates only on the guarded local test database and disposable local topic/group. No delivery, business-topic capture or integration activation is enabled. Feature 12 D1–D6 and producer-idempotence acceptance remain open.


The test publisher expects `ARCHLOOM_DATABASE_PROFILE=test`, `RUN_DATABASE_TESTS=1`, a restricted `DATABASE_URL` for loopback `archloom_test`, `KAFKA_BROKERS=127.0.0.1:9092`, and an existing disposable `PROJECT_OUTBOX_TOPIC` beginning `archloom-test-`. With those values supplied privately, the proposed start command is `TS_NODE_BASEURL="$PWD" TS_NODE_PROJECT=apps/express-api/tsconfig.app.json node -r ts-node/register -r tsconfig-paths/register apps/express-api/src/outbox-publisher.ts`; stop with Ctrl+C or SIGTERM. An isolated synthetic event was published and the process stopped on SIGTERM.

KafkaJS 2.2.4 has an idle request-queue timer loop ([upstream issue](https://github.com/tulios/kafkajs/issues/1751)). The root `postinstall` runs `tools/patch-kafkajs.cjs` to apply a reproducible, version-checked correction to `kafkajs/src/network/requestQueue/index.js`: when no request is pending and no throttle remains, the queue does not schedule another timer. Tests check both idle behavior and scheduling for throttled work. The correction must also be applied in any independently packaged publisher before deployment.

**Idempotency:** doing the same logical work repeatedly has the same effect as doing it once. A JavaScript Set is only process-local and disappears on restart. A database unique event ID is durable and shared across workers.

@code
INSERT INTO processed_events (event_id)
VALUES ($1)
ON CONFLICT (event_id) DO NOTHING;
@end
Illustrative learning SQL; actual service must use approved Prisma schema and an atomic job insert. In the learning exercise two Kafka offsets carried one event ID; PostgreSQL ended with one record. This proves duplicate database effect protection, not exactly-once external email.

**Important:** PUBLISHED means recorded as published to Kafka, not email sent. Provider acceptance and inbox delivery are different states.

## 12 | Feature 12A: first independent microservice
Objective: successful NEW Editor or Viewer grants trigger email without delaying sharing for Kafka or email delivery. Duplicate grants, invalid/unregistered recipients, unauthorized or rate-limited requests, role changes, revocations and copy-link actions trigger no email. Regrant after removal may create a new event.

@flow Next.js > Express validates > Project DB transaction > Return success
@flow Project outbox > Publisher > Kafka > Notification consumer
@flow Notification DB jobs > Delivery worker > Resend > Outcome
@flow Delivery worker > Authenticated Project API > Current grant decision

**Boundary change from previous proposal:** Notification Service owns its own logical database and migrations. It cannot read the Project DB. Outbox stays with Project Service. Notification consumer and delivery scheduler may run as responsibilities within one independently deployable service. Keep existing Express name and database for now.

**Proposed event contract:** eventId UUID, eventType PROJECT_ACCESS_GRANTED, schemaVersion 1, projectId, recipientUserId, grantId (or generation), role, occurredAt. Topic archloom.project-access-granted.v1; message key projectId; group archloom-notifications-v1. Do not put emails, tokens or secrets in Kafka. Validate schema; quarantine malformed messages durably before acknowledging.

**Email UI-15:** dark Archloom branding, cyan accent, project name, role-specific explanation, Open Project button and authorized-account reminder. Responsive compatible HTML and plain-text alternative; no Lit or JavaScript. Original mock not retrieved; approval pending.

**Scope:** No Redis, real AI, diagram persistence, AWS provisioning or public invitations in 12A. Original v1.0 spec not retrieved; all updated design decisions remain proposals.

### 12A.2 | Local Notification Service foundation

The independent Notification Service uses PostgreSQL databases `archloom_notifications` and `archloom_notifications_test`, with separate restricted development and test roles. The Project Service also uses separate restricted runtime roles. Local administration and guarded Prisma migrations use `archloom_local`; production requires restricted migration identities. Existing database owners and data remain unchanged. No Kafka consumer or email delivery is implemented in this unit.

Run `npx nx serve notification-service`; check `curl --fail http://127.0.0.1:3002/health`, and stop with Ctrl+C or SIGTERM. Provisioning, migration safeguards, independent verification commands, and rollback are documented in [the Notification Service README](../../apps/notification-service/README.md).

## 13 | Notification jobs, leases and retries
@flow PENDING > PROCESSING > SENT / RETRY_PENDING / FAILED / CANCELLED
@flow RETRY_PENDING > Due time > PROCESSING
@flow FAILED > Failure outbox > Kafka dead letter topic

Proposed notification job fields: unique event ID, grant identity, type, references, status, attempts, max attempts, next retry time, lease expiry, claim token, timestamps, provider message ID, stable idempotency key and safe failure info. Exact schema requires approval.

**Claiming work:** In a short database transaction, select a due row (FOR UPDATE SKIP LOCKED or equivalent), mark PROCESSING with lease and claim token, commit, then call the provider outside the transaction. Expired leases allow recovery; conditional updates prevent old workers overwriting new claims. Lease duration/renewal and provider timeout must be designed together. Concurrent workers should not send duplicate logical emails.

| Proposed policy | Meaning |
| Attempt 1 | Immediately when due |
| Attempt 2 | After 1 minute for temporary failure |
| Attempt 3 | After another 5 minutes |
| Lifetime | Maximum 1 hour from defined event/job origin; finalize origin in spec |
| Permanent failure | No automatic retry |

Respect provider retry instructions within lifetime. Learning settings were 10s and 20s delays, 2s polling and 3 attempts; do not confuse with production proposal. The Kafka consumer persists a job then commits offsets; it must not sleep for long email retries.

**DLT:** proposed archloom.project-access-granted.dlt.v1. Save FAILED state and failure outbox atomically, publish later. Replay only after checking expiry, permission and idempotency. Monitor lag, due jobs, expired claims and terminal failures.

## 14 | Email provider and security edge cases
Resend is planned, not integrated. Modes proposed: disabled (default), mock (deterministic local tests), resend (explicitly approved real delivery). Exact behavior for disabled and mode transitions is not yet approved. No real emails should be sent before verified domain, secure configuration and template approval.

**Provider idempotency:** Use a stable key such as project-shared/<eventId>. Freeze the exact request payload before the first external attempt. If response is lost, retrying the same key/payload within the supported provider window can prevent duplicate acceptance. Verify current official Resend documentation for key retention, payload requirements, errors, rate limits and SDK before implementation; previous discussion cited a 24-hour window, not independently rechecked for this handbook.

| Change before sending | Proposed behavior |
| Revoked grant / deleted project / ineligible user | Cancel job |
| Role or project name changes before first attempt | Resolve current authorized values |
| Email changes before first attempt | Resolve current verified address |
| Removed then regranted | Cancel old generation; new event for new grant |
| Material change after uncertain provider attempt | Stop automatic retries; investigate rather than mutate payload |

Access revalidation uses authenticated internal Project API. Temporary API failure is not permission approval; retry safely within policy. Protect email content stored for retries with minimal retention and restricted access. Never log tokens or raw private payloads. A revoke that races an already accepted email cannot unsend it. Opening the link always requires current permission.

**Remember:** SENT means provider accepted the request, not inbox delivery. Exactly-once external side effects cannot be promised unconditionally.

## 15 | Redis: distributed rate limiting (Feature 12B)
Current recipient lookup limiter: maximum 10 per authenticated owner in a rolling 60 seconds, across projects in one process. Invalid or unauthorized requests are rejected before lookup. Blocked calls return 429 plus Retry-After, do not call Clerk and do not mutate DB. Bounded memory and expired-entry cleanup are part of existing contract.

@flow Express replica 1 > Redis shared limiter
@flow Express replica 2 > Redis shared limiter
@flow Express replica 3 > Redis shared limiter

**Problem:** three independent in-memory counters could permit 30 lookups instead of 10. Redis gives every replica one shared counter/window. For an exact rolling window, a sorted set of request timestamps with unique members plus an atomic script can remove expired entries, count and insert allowed entries in one operation. Use server time consistently, key expiry and correct Retry-After based on oldest allowed entry. Avoid non-atomic read-then-write races.

**Security:** key by trusted owner identity, not client-supplied email. Define fail-closed or another explicitly approved safe outage policy; do not silently bypass the limit. A 429 response must not trigger lookup or database mutation. Test multiple replicas concurrently against one Redis instance. Redis authentication, private network and resource limits matter.

**Learning plan:** isolated Redis Docker exercises first: strings, expiry, sorted sets, atomic operations, concurrent workers and failure behavior. Then approve Feature 12B spec. No Redis integration exists yet.

## 16 | Redis caching (Feature 13A)
Caching keeps a copy of frequently read data in a fast store. PostgreSQL remains authoritative. Choose a real expensive repeated read and measure it before introducing a cache; do not cache a static catalog merely to use Redis.

@flow API read > Redis lookup > HIT: return cached result
@flow Cache MISS > PostgreSQL query > Populate cache with TTL > Return
@flow Successful DB write > Invalidate relevant cache keys

**Cache-aside:** application checks Redis first, loads from database on miss, then stores a copy with time-to-live (TTL). Invalidate after a successful database change; design for concurrent read/write races. TTL is a safety limit, not proof data is current.

**Cache stampede:** many requests miss simultaneously and hit the database. Use request coalescing or a bounded lock, jittered expiry and sensible fallback where justified. Eviction means Redis removes keys under memory pressure; choose policy according to whether data is disposable. Rate-limiter state must not be casually evicted as if it were cache data.

**Example:** a repeated non-sensitive aggregate query for an authorized project may be a candidate after measuring. Initially avoid caching collaborator permissions or authorization decisions: stale values could expose a revoked project. Cache keys must include relevant scope and version.

**Measure:** compare latency, database query counts, hit ratio and memory before/after. If Redis fails, safe cache reads can fall back to the database with load protection; rate limiting has a different safety requirement.

## 17 | Diagram persistence (Feature 13)
Today React Flow nodes and connections are temporary. Persistence means diagrams survive refresh and can be safely updated by authorized editors.

@flow React Flow canvas > Diagram API > Access check via Project Service
@flow Diagram API > Diagram database > Saved version
@flow Refresh > Fetch saved diagram > Restore canvas

**Target service proposal:** Diagram Service owns nodes, edges, versions and autosave. It stores project IDs as references, not direct foreign keys to another service's database. Validate node IDs, positions, edge endpoints and allowed connection types. Define ownership of project deletion cleanup through Kafka events.

**Autosave:** debounce frequent edits to reduce requests, track unsaved state and show failed saves. Use optimistic concurrency (for example version number or ETag): client saves version 5, server rejects if version 6 already exists rather than silently overwriting. Define conflict response and retry/merge policy before implementation.

**Authorization:** check current access for reads and writes; Viewer cannot save. Project Service outage must not become authorization bypass. A synchronous check can race a revoke; define expected semantics and how downstream operations respond to revocation/deletion events.

**Learning topics:** data modeling, relational integrity, transactions, indexing, optimistic locking, schema migrations and API contract testing. No persistence, autosave or versioning is implemented per handoff.

## 18 | Real-time collaboration (Feature 14)
Liveblocks is planned to support multiple users editing the same project. Presence means who is online, cursor location or selection. Shared state means changes propagate between collaborators. These are related but separate concepts.

@flow User A editor > Authorized collaboration room > User B editor
@flow Collaboration updates > Approved persistence boundary > Diagram DB

**Example:** A moves a database node while B adds a connection. Both users should see changes without refreshing. Simultaneous changes need a conflict policy or collaboration data model, not simply last HTTP request wins.

**Service proposal:** Collaboration Service owns room/session authorization and provider integration. Project Service remains source of permissions. Define room identity, token expiry, role changes, revocation behavior, reconnection, offline edits and whether/when shared state is persisted to the Diagram Service. Avoid two competing sources of truth for diagram contents.

**Important:** Viewer read-only must apply to collaboration mutations, not just React buttons. Access revocation must limit new room tokens and active-session access according to approved provider capabilities. Verify actual Liveblocks APIs and guarantees when implementing; no current integration is claimed.

**Tests:** two authorized users editing, read-only Viewer, revoked user, disconnect/reconnect, simultaneous updates, persistence after refresh and provider outage. Separate presence (often ephemeral) from durable diagram state.

## 19 | AI Copilot (Feature 15)
The current AI Copilot is a UI placeholder, not real generation. The future AI Service receives a prompt, calls an LLM and returns a validated architecture proposal.

@flow User prompt > AI API > Permission / usage check > Durable AI job
@flow AI worker > LLM > Structured output validation > Proposed diagram
@flow User review > Diagram Service > Authorized save

**Example:** User asks for a scalable shopping website. AI proposes frontend, API, database, cache and message broker nodes with connections. Validate the generated structure against supported node types, unique IDs, edge endpoints and bounds. Do not trust free-form output as executable code or instructions.

**Why separate service?** LLM requests can be slow, expensive and variable. Independent jobs, timeouts and scaling avoid tying up core project requests. Use streaming or job status where appropriate, bounded retries, cancellation and usage limits. Kafka can carry job events if needed; a simpler durable queue may suffice.

**Security and cost:** do not send secrets or unrelated private project content to the provider; validate permissions, redact sensitive input, cap output size, record usage and prevent duplicate costly submissions. Treat model output as untrusted; require user confirmation before destructive diagram changes. Start with deterministic mocks; minimize real provider calls.

**Future decisions:** model/provider, schema, quotas, persistence, streaming and service boundary need approval. No AI generation or provider deployment has been implemented.

## 20 | Distributed consistency and reliability
Microservices cannot rely on one database transaction across all business services. Each service commits locally and communicates changes through durable events or APIs.

@flow Project delete + outbox > Kafka PROJECT_DELETED > Diagram cleanup
@flow Same deletion event > Notification cancellation > Collaboration revocation

**Eventual consistency:** downstream services catch up after the source commits. Immediately block access in authoritative Project Service. Design cleanup to be repeatable and tolerate late/duplicate events. A tombstone or generation/version can prevent old events recreating deleted data. Define ordering and retention requirements.

**Saga:** a multi-step business operation coordinated through events (choreography) or a coordinator (orchestration). Each step has its own transaction. A compensating action may reverse a previous step if a later one fails. Not every workflow needs a saga; deletion fan-out often needs durable cleanup and reconciliation rather than undo.

**Reliability toolkit:** timeouts bound waiting; retries handle temporary failures; exponential backoff/jitter avoids retry storms; circuit breakers stop repeated failing calls; bulkheads isolate resource pools; health/readiness checks guide routing. Do not retry non-idempotent operations blindly.

**Observability:** correlation IDs link requests, events and jobs. Structured logs explain what happened; metrics count errors, latency, backlog and lag; traces show service-to-service timing. Alert on sustained failures and stalled work, not every transient retry. Avoid private data in logs. Test crash points explicitly.

## 21 | Docker and local development
Docker image is a packaged application; a container is a running instance. A volume persists data beyond container replacement. Compose defines related services, networks, ports, volumes and optional profiles. Host clients use mapped ports; containers normally use service DNS names and internal ports.

| Local service (handoff) | Address / role |
| Next.js | localhost:3000 |
| Express | localhost:3001 |
| Main PostgreSQL | 127.0.0.1:5432; archloom |
| Archloom Kafka | 127.0.0.1:9092 on host; kafka:29092 on Compose network |
| Integration database | archloom_test; disposable only |

@code
npm run dev:archloom -- --local
docker ps
docker ps -a
docker images
docker compose --env-file apps/express-api/.env.local ps
@end
Run commands from the repository root. Verify actual files and environment first; never print credentials.

**Local Kafka:** the optional `notifications` profile runs Apache Kafka 4.2.2 in single-node KRaft mode. Data persists in `archloom-kafka-data`. Only the external listener is published, on loopback. Automatic topic creation is disabled. This local configuration has no production HA or security guarantees. Start and stop Kafka without changing PostgreSQL:

@code
docker compose --env-file apps/express-api/.env.local --profile notifications up -d --no-deps --wait kafka
docker compose --env-file apps/express-api/.env.local --profile notifications stop kafka
@end

After readiness, explicitly provision and inspect the business topics (the create commands are safe to repeat):

@code
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --create --if-not-exists --topic archloom.project-access-granted.v1 --partitions 3 --replication-factor 1 --config retention.ms=604800000
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --create --if-not-exists --topic archloom.project-access-granted.dlt.v1 --partitions 3 --replication-factor 1 --config retention.ms=2592000000
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --list
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --describe --topic archloom.project-access-granted.v1
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --describe --topic archloom.project-access-granted.dlt.v1
docker inspect nx-learning-kafka-1 --format '{{.State.Health.Status}}'
@end

Existing topics are not reconfigured by `--if-not-exists`; inspect their settings after provisioning. Build app images from the monorepo using the correct workspace dependency graph and lockfile; exclude private configuration and node_modules from the build context.

For a disposable connectivity check, use a separate topic, then remove only that topic:

@code
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --create --topic archloom.infrastructure-smoke-test --partitions 1 --replication-factor 1
printf 'synthetic-test\n' | docker exec -i nx-learning-kafka-1 /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:29092 --topic archloom.infrastructure-smoke-test
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:29092 --topic archloom.infrastructure-smoke-test --from-beginning --max-messages 1 --timeout-ms 30000
docker exec nx-learning-kafka-1 /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --delete --topic archloom.infrastructure-smoke-test
@end

Never run destructive volume removal or reset main database. No AWS infrastructure needed for these exercises.

## 22 | AWS deployment and independent CI/CD (Feature 16)
AWS is future scope. A possible low-complexity production design uses container hosting (ECS or EC2), an Application Load Balancer, private backend services, managed PostgreSQL, managed Redis and Kafka where justified. Do not provision until cost and architecture are approved.

@flow Browser > DNS / TLS > Load balancer / gateway > API containers
@flow Private service network > PostgreSQL / Kafka / Redis
@flow GitHub Actions > Test and build > Container registry > Deploy affected service

**AWS vocabulary:** VPC = isolated network; subnets = network segments; security groups = network access rules; ALB = HTTP routing/load balancing; ECR = container image registry; ECS = container orchestration; RDS = managed relational database; ElastiCache = managed cache; MSK = managed Kafka; CloudWatch = logs/metrics. S3 and CloudFront may host suitable static assets, not arbitrary server-side Next.js runtime. Choose hosting based on rendering needs.

**CI/CD:** CI runs checks on code changes. CD packages and deploys verified builds. Use Nx affected graph, focused tests, typecheck/lint/build, versioned image tags, separate service deployments, safe migrations, readiness checks, smoke tests and rollback. Shared library changes may affect multiple apps. Keep secrets outside Git; use least privilege and short-lived cloud credentials where possible.

**Cost:** begin locally; estimate recurring compute, storage, networking, load balancers, databases and Kafka before creating resources. Deleting instances does not necessarily delete volumes, snapshots or other billed resources. Monitor billing and remove unused resources safely. Avoid unnecessary managed services for learning.

## 23 | Delivery roadmap and approval gates
| Milestone | Work and gate |
| Feature 12 | Resolve outstanding acceptance evidence; explicit approval needed to reorder dependencies. |
| 12A | Retrieve v1.0, approve independent Notification Service boundary, UI-15 and v1.1 spec; implement incrementally. |
| 12B | Isolated Redis learning, distributed lookup limiter, multi-instance tests. |
| 13 | Approve gateway/Diagram Service boundaries, persistence, autosave, versioning. |
| 13A | Measure and introduce justified cache; invalidation and failure tests. |
| 14 | Approve collaboration design; integrate provider and permission controls. |
| 15 | Approve AI service, structured output, usage and cost controls. |
| 16 | Approve AWS topology, deployment, security, observability and costs. |

**12A implementation order (proposed):** infrastructure/contracts; project transaction/outbox; publisher; consumer and notification DB; claims and mock worker; retries and provider idempotency; permission revalidation; DLT and monitoring; approved template and real provider; integration, browser and acceptance evidence.

**Mandatory workflow:** requirements -> approved architecture -> approved UI -> approved spec -> implementation -> verification -> acceptance. Before edits, verify repo, branch, HEAD, working tree, actual owners and spec. Preserve unrelated changes and next-env.d.ts; no speculative features, unapproved dependencies, refactors, commits, pushes or merges.

**Agent report:** PASS/FAIL/BLOCKED, exact changed files/diffs, commands/results, runtime proof, screenshots, console/network, preserved files, unrelated failures and blockers. Do not treat blocked tests as passes.

## 24 | Reliability test checklist for Feature 12A
| Test | Expected behavior |
| New Editor / Viewer grant | Correct access; one event and one job |
| Duplicate / concurrent grants | No additional event for same grant |
| Unauthorized / invalid / rate limited | No event or job; no blocked Clerk call |
| Transaction failure | Access and outbox both roll back |
| Kafka offline / publisher crash | Event remains recoverable; duplicates safe |
| Consumer DB failure / duplicate delivery | No lost offset; one durable job |
| Temporary / permanent email failure | Scheduled retry / terminal failure |
| Worker crash / multiple workers | Recoverable claims; stale worker fenced |
| Provider accepts, response lost | Stable key and payload; uncertainty handled |
| Revocation / regrant / deletion | Old generation cancelled; no unauthorized link access |
| DLT offline / malformed message | Durable failure record / quarantine |
| Mock mode | No real provider requests |
| Browser share operation | Existing behavior; no wait for email |

**Verification layers:** focused unit tests, isolated PostgreSQL/Kafka integration, TypeScript/lint, affected builds, git diff --check. Chrome DevTools MCP must verify actual UI, console, network, auth and responsive screenshots when browser surfaces change. Report BLOCKED if authenticated runtime or MCP unavailable. Do not repeat broad tests without resolving prerequisites. Feature 12 and 12A remain distinct acceptance scopes.

## 25 | Interview revision: core concepts
**Q: Nx vs microservices?** Nx manages a repo and build graph. Microservices describe runtime/business boundaries; one Nx monorepo can host many services.

**Q: Why Lit with React and Angular?** Standard web components can be reused across frameworks; adapters and registration handle framework-specific integration.

**Q: Why PostgreSQL and Prisma?** PostgreSQL provides durable relational storage, transactions and constraints. Prisma provides typed access and migration tooling.

**Q: Authentication vs authorization?** Identity vs permissions. Clerk identifies user; Project Service enforces project access.

**Q: Why Kafka rather than REST for email?** Grant response should not wait for independent background consumers. Kafka persists events for independent consumption/replay.

**Q: Why transactional outbox?** Prevents losing a business event between database commit and Kafka publication. Duplicate publication is still possible.

**Q: Why durable idempotency?** A process may restart or multiple consumers may see duplicates. Unique database constraints make repeated logical jobs safe.

**Q: What is offset commit?** Recording consumed position. Commit after durable work, preserving partition ordering of acknowledgement.

**Q: How do consumers scale?** Within one group partitions distribute among consumers; active consumer count is bounded by partitions. Independent groups each receive events.

**Q: DLT vs retry?** Retry handles recoverable failures; DLT holds terminal failures for investigation. Replay requires explicit safety checks.

## 26 | Interview revision: advanced concepts
**Q: Why separate databases?** Each service owns its data and schema evolution. Same physical server is acceptable initially with isolated logical databases and credentials.

**Q: What is eventual consistency?** Other services may update after the source transaction commits. Authoritative access checks protect users during propagation.

**Q: What is a saga?** A coordinated sequence of local transactions, sometimes with compensation. Not a replacement for all local ACID transactions.

**Q: Why Redis for rate limiting?** Multiple Express replicas need one atomic shared rolling-window state, not separate counters.

**Q: Cache vs database?** Cache is a fast disposable copy; database remains authoritative. TTL and invalidation limit staleness.

**Q: Why avoid caching permissions initially?** A stale grant could allow access after revocation.

**Q: What is a lease?** Time-limited claim on background work. Expired claims are recoverable; a claim token fences stale updates.

**Q: Is email exactly-once?** Not unconditionally. Stable provider keys, durable records and bounded retries reduce duplicates; ambiguous outcomes remain possible.

**Q: Docker vs AWS vs CI/CD?** Docker packages processes; AWS hosts infrastructure; CI/CD automates testing, building and deploying.

**Q: Why not rewrite the monolith?** Existing working features can remain while new business boundaries are extracted gradually, reducing risk and enabling focused learning.

## 27 | Keep this handbook current
Repository location from handoff (verify on your Mac):
/Users/nilesh/Documents/Interview Learning/nx-monorepo-practice-with-github-aws/nx-learning

Last known branch: dev. Known local project: wikipoint1, http://localhost:3000/editor/de0ed3f9-bbf0-470e-b1f1-4ba808f18610. Reuse existing fixtures; do not publish credentials or real test-account details in a shareable handbook.

@code
git branch --show-current
git rev-parse --short HEAD
git status --short
find docs -type f -iname '*12a*'
find docs -type f -iname '*15*'
@end

**Recommended documentation structure:** AGENTS.md and CLAUDE.md for agent rules; docs/context/project-overview.md, architecture.md, code-standards.md, ai-workflow-rules.md, ui-context.md and progress-tracker.md; feature-specs/ for authoritative approved requirements; ui-design/ for mocks/contracts. Maintain an architecture decision record for each significant approved boundary. Suggested handbook source: docs/context/ARCHLOOM-ARCHITECTURE-GUIDE.md (proposed, not created in repo).

**Update after each accepted feature:** record date/version, changed boundaries, implemented vs proposed status, migration/test evidence, actual configuration references, remaining blockers. Regenerate PDF from editable Markdown so no chat history is needed. Keep old versions for comparison.

**Source basis:** ARCHLOOM master handoff v2.0 (provided in session), attached generic context templates, and subsequent microservices discussion. Original Feature 12A v1.0 and UI-15 were not retrieved; actual repo/HEAD not inspected. This reference reconstructs planned design and includes clearly marked general engineering guidance. Verify current vendor docs and actual repository before coding.

**12A.5 service access revalidation (in progress):** A separate internal route verifies short-lived RS256 service tokens against configured public keys before resolving the current grant and verified recipient. The notification client signs each request and fails closed on invalid responses. Deployment requires HTTPS, private networking and shared rate limiting; a revocation can still race a later send. Security and integration verification remain open. This work does not activate capture or delivery and does not close Feature 12 D1–D6, producer-idempotence, or the 12A.4 offset-gap limitation.

**12A.6 isolated mock delivery:** The opt-in worker and failure publisher use fenced claims, encrypted frozen snapshots and a durable mock ledger. Only the guarded test database was migrated. Isolated PostgreSQL, Kafka, independent-process crash recovery and shutdown checks passed; normal capture and real email remain disabled. Access revalidation cannot prevent a concurrent revocation immediately after the check. Mock acceptance does not mean inbox delivery. Integrated Feature 12 D1–D6, producer idempotence, consumer offset-gap and production security gates remain open.
