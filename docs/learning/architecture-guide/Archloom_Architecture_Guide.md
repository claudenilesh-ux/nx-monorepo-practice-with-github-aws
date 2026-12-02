# Archloom Architecture Guide
Version 1.1 | 29 November 2026 | Learning and architecture reference

This handbook describes the Archloom architecture and the incremental microservices migration through Feature 12A.6. Use it for learning, revision and interviews; the current repository specifications remain authoritative for implementation. Isolated verification is not production acceptance.

## 01 | The big picture
**What is Archloom?** A collaborative architecture diagram editor. Users create projects, drag system components onto a canvas, connect them, share access and eventually collaborate in real time and generate diagrams with AI.

**Why build it?** To learn real full-stack engineering through one application rather than unrelated tutorials. Every technology should solve a problem. The target is an incremental migration from a modular Express backend to independently deployable business services, not an immediate rewrite.

![Overview architecture diagram](architecture-diagrams/overview.png)

**One example:** An owner shares a project. The API grants permission immediately, records an event safely, and a background service sends an email later. The recipient signs in and opens the project. The notification workflow has been implemented and tested in isolated mock mode; no real email is enabled. Diagram persistence, Liveblocks collaboration and real AI remain future work.

**Remember:** The frontend is what users interact with. The backend enforces rules. The database remembers data. Kafka carries events. Workers do background work. Redis provides fast shared state. Docker packages services; AWS runs them; CI/CD automates delivery.

**Status vocabulary:** Implemented means code exists; verified means there is evidence; accepted means all required gates are approved; proposed means a design has not been approved or implemented.

## 02 | Technology map
| Technology | Job in Archloom |
| --- | --- |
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
| SMTP (Nodemailer) | Email provider chosen by configuration: Gmail locally, Amazon SES or another SMTP provider later. |
| Redis | Candidate for shared rate limits and future cache. |
| Liveblocks | Planned real-time presence and collaboration. |
| LLM | Planned AI Copilot, structured generation. |
| Docker / Compose | Local reproducible service infrastructure. |
| AWS / GitHub Actions | Future hosting, deployment and CI/CD automation. |

**Remember:** Nx is not a frontend framework. Kafka is not a database replacement. Redis is not the source of truth for project permissions. Docker is not a cloud provider.

## 03 | What is already built?
| Area | Handoff status |
| --- | --- |
| Foundation | Nx apps, shared Lit UI, design tokens and Clerk implemented. |
| Projects | Creation, rename, deletion, workspace, My Projects and Shared with me implemented. |
| Editor | Drag/drop, move/delete nodes, directed connections, validation, keyboard connect panel, zoom/pan implemented. Diagram data remains temporary. |
| Sharing (Feature 12) | Owner/Editor/Viewer, role change, revoke access, copy link and Access Denied implemented; acceptance pending. |
| Rate limiter | Process-local Clerk recipient lookup limit implemented. |
| Kafka | Dedicated Archloom broker, outbox, consumer and mock delivery implemented and verified in isolation. |
| Notification Service | Independent database, secure REST access client, worker, mock ledger and failure publisher implemented. |
| Upcoming | Feature 12B Redis rate limiting, persistence, collaboration, real AI and cloud deployment. |

**Feature 12 evidence reported:** 15 two-account manual checks passed (user verified); four PostgreSQL integration tests passed. Reported focused suites included 22 backend tests, 21 frontend tests and a later 17-test access suite. Do not add overlapping suites as unique totals.

On 30 November 2026 the user also reported 13 Owner, Editor, Viewer and revoked-access manual checks passed. Their overlap with earlier checks is unknown. The Feature 12 specification reserves rename and delete for Owners. This manual evidence does not independently close D1–D6. Chrome DevTools inspected the Owner's empty Share dialog at 1440×900, 768×1024 and 390×844: it fit the viewport with no document overflow; Escape restored focus. Multi-collaborator layouts and broader responsive acceptance remain open. Local Kafka and PostgreSQL containers were healthy; integrated Kafka outage/recovery was not run.

Subsequent read-only database identity queries confirmed the isolated project and notification test connections as `archloom_test` / `archloom_project_test` and `archloom_notifications_test` / `archloom_notification_test`. The existing port 3001 API uses `archloom` / `archloom_project_dev`; test writes used a separate isolated API. Focused Jest suites passed (29 backend, 64 frontend), as did Express/Next lint, typecheck and production builds. An isolated UI grant committed while Kafka was paused; after restoration its outbox event was published and produced one mock SENT job and acceptance. A subsequent isolated test verified automatic consumer session recovery and deduplicated replay after an injected failure before offset commit. Production process supervision remains open. Five synthetic collaborator rows were inspected at desktop, tablet and mobile after a successful authenticated collaborator GET; final visual approval remains open.

**Still open:** isolated build verification, application-level signed-token checks, authenticated 429 browser state, Viewer hydration warning, responsive Share dialog verification, mandatory D1-D6 evidence and production authentication/distributed rate limiting. Keep Feature 12 marked IMPLEMENTED - ACCEPTANCE PENDING.

**Latest browser smoke:** isolated sharing UI passed dialog opening, Viewer/Editor selection, link copy, malformed-email validation and mobile layout. The 12A.5 regression required Next.js `--hostname localhost` to match `http://localhost:3100`; binding Next.js to 127.0.0.1 while browsing localhost caused a Clerk rewrite/proxy loop and ECONNRESET. This does not close the two-account lifecycle or all Feature 12 gates. Grammarly-related hydration remains an unconfirmed historical diagnosis.

## 04 | Monolith to microservices
![Beforeafter architecture diagram](architecture-diagrams/beforeafter.png)
Original monolith: one backend application owns project management, sharing and permissions. It can still be modular internally. It is simple to deploy, test and transact against one database.

`Express API → Outbox publisher → Kafka → Notification worker`  
Hybrid option: separate workers perform background work but share the core database. Useful, but less independent when data models are shared.

Current isolated microservices architecture: each business service owns its data and deploys independently. A service may use the same physical database server as another, but must not query or modify the other's private tables.

**Recommendation:** Strangler Fig migration. Preserve existing Express API, extract the new Notification Service first, introduce Diagram Service when implementing persistence, then evaluate Collaboration and AI. Do not create a service for every table or UI component. API gateway can wait until multiple HTTP services need routing.

| Monolith | Microservices |
| --- | --- |
| Simpler transactions, debugging and deployment | Separate deployments, selective scaling, stronger boundaries |
| Lower initial operational cost | More network failures, security, tracing and consistency work |

**Interview:** Kafka does not make an application a microservice system. Service ownership, deployment independence and well-defined contracts do.

## 05 | Nx monorepo and service boundaries
Nx keeps multiple applications and reusable libraries in one Git repository. A monorepo is a source-code organization choice, not a deployment architecture. Each app may have its own build and Docker image.

```text
apps/
  next-app/                 existing editor
  angular-app/              existing secondary app
  express-api/              Project Service
  notification-service/     implemented; isolated tests
  api-gateway/              proposed later
  diagram-service/          proposed Feature 13
  collaboration-service/    proposed Feature 14
  ai-service/               proposed Feature 15
libs/
  shared-ui/                existing
  shared-sections/          existing
  notification-events/      shared event contract
  redis-client/             proposed later
  shared-auth/, shared-logging/  evaluate when needed
```

**Rules:** Verify actual Nx conventions before adding directories. Share technical contracts and utilities, not private business data models. Use dependency boundaries to stop apps importing another service's internals. Keep outbox publisher under Project Service ownership; it may run as a separate process using that service's code and credentials.

**Revision commands:** `npx nx show projects`, `npx nx graph`, and `npx nx affected -t build,test` are illustrative Nx commands; verify installed version and configured targets first. Use affected builds only when the base/head comparison is correctly configured.

## 06 | Frontend: Next.js, Angular and Lit
Next.js is the main editor. React Flow is React-specific and handles interactive nodes and edges. Angular is a secondary application reserved for a separate future project and cross-framework learning. TypeScript describes data shapes and catches many errors before runtime; external input still needs runtime validation.

`Next.js → Lit UICs / SICs → Shared design tokens`  
`Angular → Lit UICs / SICs → Shared design tokens`  

**UIC (UI component):** Small reusable control, such as uic-button, uic-card or uic-input. **SIC (section/interface composite):** Larger reusable section composed from controls, such as a sidebar or navigation section. Names are illustrative; check actual components.

**Lit:** Builds standard custom elements usable across frameworks. Example: a uic-button can accept a label and dispatch an event. React and Angular integrate the same element through properties/events or thin adapters. Angular custom-element configuration and Next.js client registration/SSR need deliberate handling; do not assume every component works unchanged on the server.

**Design tokens:** Shared CSS variables define colors, typography, spacing and borders. Components use tokens rather than scattered hardcoded values. The handoff describes dark identity and cyan accents; attached UI context files are generic templates, not exact token values.

**UI process:** requirements -> mock -> visual approval -> functional spec approval -> implementation -> functional and visual tests -> acceptance. Responsive viewports: 1440x900, 768x1024, 390x844. Reuse existing UICs/SICs; no unapproved changes to shared internals.

## 07 | Authentication and authorization
Authentication means who you are. Authorization means what you are allowed to do. Clerk provides identity; Archloom owns project access rules. Never trust the browser to enforce permissions by itself.

`Browser with Clerk token → Express verifies token → Project permission check → Allowed operation`  

| Role | Rights |
| --- | --- |
| Owner | Rename/delete, grant access, change roles, revoke access. |
| Editor | Modify authorized diagram; no owner-only operations. |
| Viewer | Read diagram, pan/zoom; no mutations. |

Only eligible registered users with verified primary email addresses can receive access. Copying a project link grants no permissions. Public links, unregistered invitations and ownership transfer are excluded from current scope.

**Service security:** validate token signature, issuer, expiry and intended audience/authorized parties as applicable. Authenticate internal calls separately. The Project Service is authoritative for access decisions. The Diagram and Notification services must not read its database directly. Fail closed if required authorization cannot be checked. A prior valid permission response does not guarantee permission remains valid forever; explicitly design revocation races and collaboration-session expiry.

**Security example:** A Viewer changes the frontend button state using DevTools and sends a mutation manually. Backend must reject it. An isolated SDK token test alone does not prove middleware or deployed authentication works.

## 08 | PostgreSQL and Prisma
PostgreSQL stores durable relational data. Prisma provides typed queries and migrations. A primary key identifies a row; a foreign key links related data; a unique constraint prevents duplicates; an index speeds suitable queries. A transaction groups writes so they either all succeed or all roll back.

`Express / Prisma → Transaction → Collaborator row + Outbox row`  

**Example:** Grant access and save its event together. If either insert fails, both roll back. A uniqueness constraint on project/user prevents concurrent duplicate grants even if two requests arrive together. Separate grant generation identity is needed when access is revoked and granted again.

**Implemented database ownership:** Project Service owns `archloom`; Notification Service owns `archloom_notifications`. Each has its own restricted runtime role, Prisma schema and migrations. Separate test databases are `archloom_test` and `archloom_notifications_test`. Both logical databases share the local PostgreSQL instance; cross-database access is denied for restricted runtime roles. Later consider separate diagram and AI databases. Avoid cross-service foreign keys and direct queries.

![Databases architecture diagram](architecture-diagrams/databases.png)

**Safe migration:** Review generated SQL, test against disposable database, back up before production migration, use backward-compatible schema changes where possible, and never reset the main development database. Production migrations are explicit deployment steps, not every replica racing to migrate.

**Revision:** ACID: atomicity (all or nothing), consistency (constraints preserved), isolation (concurrency rules), durability (committed data survives failures within database guarantees).

## 09 | HTTP, gateway and internal APIs
HTTP is synchronous request/response: a caller waits for the answer. REST is a resource-oriented API style. Kafka is asynchronous: producer records an event without waiting for every consumer to finish.

`Browser → API gateway → Project Service`  
`Browser → API gateway → Diagram Service`  
`Diagram Service → Internal Project API → Access decision`  

**Illustrative future ports:** gateway 3001, project 3002, diagram 3003, AI 3004. These are not approved routes or actual running services. Current local defaults are Project Service 3001, Notification Service health 3002 and Next.js 3000. An existing instance on 3001 may use a cloud profile; verify the actual target before testing. Preserve existing public routes while migrating; clients should not need to know internal service locations.

**Gateway responsibilities:** routing, public TLS termination where appropriate, request limits, correlation IDs; do not rely on gateway auth alone. Internal APIs need authenticated service identity, timeouts, bounded retries for safe operations, health checks and clear error contracts. Docker network DNS can resolve services locally; cloud service discovery comes later.

| HTTP status | Meaning |
| --- | --- |
| 401 | Authentication missing/invalid |
| 403 | Authenticated but forbidden (or use approved concealment policy) |
| 409 | Conflict, such as duplicate operation when contract specifies it |
| 429 | Rate limit reached; honor Retry-After |
| 503 | Service temporarily unavailable |

**Remember:** use REST when a decision is needed now, Kafka when independent consumers can act later. Do not turn every request into an event.

## 10 | Kafka fundamentals
Kafka is an event streaming platform. A producer publishes messages to a topic. A broker stores them. A topic is split into partitions; each partition is an ordered log. A consumer reads records and tracks offsets (positions). A consumer group shares partitions across its members.

`Producer → Topic: partition 0 / 1 / 2 → Consumer group`  
`Same topic → Notification group → Email jobs`  
`Same topic → Future analytics group → Activity records`  

**Key:** a project ID as message key generally maps related events to one partition under stable partitioning. Ordering is per partition, not global. Multiple producers, retries and outbox scheduling still require careful ordering design. A group can have at most one active consumer per partition at a time; extra consumers may be idle for consumption. Different groups independently receive the stream.

**Offset:** commit after durable work succeeds. If a consumer crashes before committing, Kafka may deliver the same record again. This is at-least-once processing; make the work idempotent. Never commit past earlier unfinished records in a partition.

**Retention and replay:** Kafka keeps records according to policy, not merely until a consumer reads them. Replay can repeat side effects unless deduplicated. Lag is how far a group is behind. Rebalancing redistributes partitions as group membership changes.

**Archloom broker (12A.1):** dedicated `apache/kafka:4.2.2` KRaft broker in Compose profile `notifications`; host loopback port 9092, internal listener `kafka:29092`, named volume `archloom-kafka-data`. Business and DLT topics each have 3 partitions, replication factor 1, and retention of 7 and 30 days respectively. Explicit provisioning; automatic topic creation disabled. Container recreation preserved messages and topics. Local RF1 is not production HA.

**Learning result:** three partitions, eight events; one worker received three events, another five. After the second stopped, the first received all partitions. Workload need not be evenly distributed. Local single broker, replication factor 1, is not high availability.

## 11 | Transactional outbox and duplicate protection
The dual-write problem: if Express saves access and then publishes to Kafka separately, a crash between them can leave access saved but no email event. Reversing the writes can create an event for access that was never committed.

![Outbox architecture diagram](architecture-diagrams/outbox.png)

**Outbox:** a durable table of events waiting to publish. The publisher claims due records, sends them, waits for broker acknowledgement, and records publication. On failure it retries. Multiple publishers need recoverable claims, expiry and safe updates. A crash after broker acknowledgement but before database update may publish the event twice.

**Idempotency:** doing the same logical work repeatedly has the same effect as doing it once. A JavaScript Set is only process-local and disappears on restart. A database unique event ID is durable and shared across workers.

```text
INSERT INTO processed_events (event_id)
VALUES ($1)
ON CONFLICT (event_id) DO NOTHING;
```
Illustrative learning SQL; actual service must use approved Prisma schema and an atomic job insert. In the learning exercise two Kafka offsets carried one event ID; PostgreSQL ended with one record. This proves duplicate database effect protection, not exactly-once external email.

**Important:** PUBLISHED means recorded as published to Kafka, not email sent. Provider acceptance and inbox delivery are different states.

![Duplicates architecture diagram](architecture-diagrams/duplicates.png)

**12A.3 producer acceptance — isolated PASS:** the project publisher uses Confluent Kafka JavaScript 1.11.0 with idempotence and all-ISR acknowledgements. Node 22.23.2 and Kafka 4.2.2 were tested. The independently installed package started against the isolated project test database. A disposable-topic proxy dropped one broker acknowledgement: two Produce requests produced one record. Pausing and resuming the broker allowed a send to recover. A separate process exited after acknowledgement, then an expired claim replay produced a second record; the existing consumer created one job and deduplicated the replay. Five focused integration cases passed, including stale-token fencing. Stable event IDs and database deduplication remain necessary: idempotence does not eliminate outbox replay duplicates after process restart.

The failure publisher also uses Confluent 1.11.0 with supported idempotence and all-ISR acknowledgements. Scoped Step A verification passed: a disposable DLT acknowledgement was dropped and retried without duplication; broker pause/recovery, process crash after acknowledgement, expired claims, stale-token fencing, stable replay key/payload and graceful shutdown passed. The independent package includes the native client and existing KafkaJS queue fix for its admin client. The KafkaJS consumer remains unchanged. `node tools/test-kafka-ack-loss.cjs --failure-dlt` uses a loopback proxy and disposable DLT.

The restricted test role cannot delete evidence. Retained synthetic notification job: `bffddea2-b2cc-474e-81f0-682fe5813090`. Retained synthetic failures: `bced1901-7c3b-577e-a2ad-6175d39f86fe` and `37a5b1ca-0cac-5ca0-ad46-df0d0bb0eda8`; their quarantine IDs are `277c1423-5e0c-5b0b-afe5-08e491011fce` and `f7af3186-d92f-587e-a015-9d6a957a57ca`. Integrated acceptance, production security and Feature 12 gates remain open.

## 12 | Feature 12A: first independent microservice
**Objective:** A successful NEW Editor or Viewer grant records an event without delaying the sharing response for Kafka or email. Duplicate grants, invalid/unregistered recipients, unauthorized or rate-limited requests, role changes, revocations and copy-link actions trigger no new notification. Regrant after removal creates a fresh grant generation.

![Full architecture diagram](architecture-diagrams/full.png)

**Service boundaries:** Project Service owns permissions and the outbox. Notification Service owns its own database, consumer, delivery worker and failure publisher. They communicate through Kafka for events and secure REST for current permission decisions. No direct cross-service database access. Normal capture and real sends remain disabled.

**Event contract:** Shared contract in `libs/notification-events/src/index.ts`. Versioned `PROJECT_ACCESS_GRANTED` events use stable event, project and grant UUIDs, recipient identity, role (`EDITOR` or `VIEWER`) and event time. The collaborator ID is the grant generation; revoking and regranting creates a new ID. Topic `archloom.project-access-granted.v1`; key project ID. No email addresses, tokens or secrets in Kafka. The intended business consumer group is `archloom-notifications-v1`.


### 12A.4 | Consumer: receive once, persist safely
![Consumer architecture diagram](architecture-diagrams/consumer.png)

The consumer validates each event, then saves one NotificationJob per grant generation using database uniqueness. An identical replay is harmless; conflicting identities or payloads are quarantined without overwriting the original. Malformed events are stored with safe reason codes and source coordinates; a FailureOutbox record is committed atomically. Commit the next Kafka offset only after the durable database outcome. If the database fails or the process crashes before committing, replay is safe.

| Table | Responsibility |
| --- | --- |
| NotificationJob | Durable job, grant/event identities, expiry, immutable mode and status. |
| EventQuarantine | Safe record of malformed or conflicting events. |
| FailureOutbox | Durable failure event waiting for Kafka publication. |
| MockAcceptance | Durable mock provider ledger, added in 12A.6. |

**Step B — isolated PASS:** the consumer processes broker-delivered records sequentially per partition and accepts an offset at or beyond committed progress. It persists before committing and still rejects missing offsets or a committed offset outside broker bounds. Actual Kafka tests passed for committed and aborted transactions, filtered control records, two independent partitions, duplicate events, compaction (first delivered offset 29 with log start 0), database failure before a later record, a two-member rebalance, crash after durable insert before commit and restart, and a log-start advance beyond committed progress. A test-injected commit failure after persistence left the group at offset 0; restart deduplicated the replay and committed offset 1. The existing local business topics both report `cleanup.policy=delete`: access-granted `retention.ms=604800000` (7 days), DLT `retention.ms=2592000000` (30 days). No business-topic configuration was changed. Compaction can remove records inside retained bounds; recheck topic policy and retention on deployment. Keep durable identities until the replay/restore retention policy is approved.

**Consumer recovery — isolated PASS:** a single-process session loop closes each failed session before retrying recognized temporary infrastructure failures with capped exponential jitter. Each attempt revalidates the test database identity, broker metadata, topic, group and committed offsets. Unknown, configuration and integrity failures remain fatal; retry waits stop on SIGTERM. A real PostgreSQL/Kafka test injected a startup connection failure and a commit failure after job persistence while the offset remained zero. The same process replayed the event, committed offset one and retained one job. The fault was injected before the broker commit; post-commit acknowledgement loss was not independently tested here. Production process supervision remains a separate requirement.

Isolated evidence is retained under restricted test roles. Synthetic jobs from these checks include `d2b367c8-355b-4709-8df0-a5d96aa784b6`, `4b1cdea6-a8be-4ca0-88c1-e4603adf62d8`, `66d5b07f-d6d2-46fa-a84d-314479f516b8`, `1bb6e179-ae60-4ba1-b61f-59e6610b9da8`, `1440ec21-4588-4b6d-b9f5-4348a8c58703`, `b251b723-9ffc-464d-9401-cc477887360c`, `074925af-95d7-478f-9e43-8617d10aa775`, `48d4d54e-5500-4288-a0c8-1769f9bdd97f`, `1c266a76-5ccd-47db-a35f-4ffbea485851`, `f08a3dfd-5c15-42f5-af8f-8b3255c62db3`, `407882b6-3764-41ee-ae75-f93d9206c015`, `165a2b24-c3d8-4616-8c3a-50c43a34c942`, `d4a98220-496d-42db-9433-5696a5cff74f`, `07690e62-53ce-4b8d-9a2d-d43f091490e8` and commit-failure replay `bde50afb-3a50-4b4b-8d9b-e363e5c2c62a`. Quarantine `a5196de8-50bd-5060-ad93-3bca590ad289` and failure `f84835ec-51f2-5797-a076-f675c5f856ca` were retained. A prior failed crash-test attempt also left synthetic evidence whose IDs were not captured. Disposable topics were removed; their registry rows are retained.


### 12A.5 | Secure service-to-service access checks
![Auth architecture diagram](architecture-diagrams/auth.png)

The internal read-only endpoint is `POST /internal/v1/notification-access/resolve`. The client submits event, project, grant and recipient identities. Project Service verifies the exact current grant and current eligible recipient, then returns an access decision and current name, role and verified email when valid. Service tokens and Clerk user tokens are deliberately not interchangeable.

**Authentication:** RS256 JWT; private signing key stays in Notification Service; Project Service has trusted public keys. The spec limits token lifetime to 60 seconds and defines issuer, audience, subject, scope, key ID and timestamp validation. A short-lived token is not a single-use token. Use a 5-second access deadline; any timeout, bad response, auth/config failure or unavailable eligibility check fails closed. Deployed use still requires reviewed TLS, private networking and shared rate limiting.

**Example:** John receives Editor access at 10:00. At 10:02 the owner revokes it. At 10:03 the worker asks Project Service whether the exact grant still exists. It does not, so no new send is authorized. An access check cannot undo an email already accepted during a concurrent revocation.

**Verified:** separate processes communicated over loopback with synthetic keys and mocked Clerk. Both cross-token misuse tests returned 401. Grant replacement, deletion, revocation, current role, recipient eligibility and failures were tested. Browser smoke passed after fixing the Next.js hostname mismatch; full two-account acceptance remains open under Feature 12.

## 13 | Notification jobs, leases and retries
### 12A.6 | Delivery worker: implemented in isolated mock mode
![Worker architecture diagram](architecture-diagrams/worker.png)

The worker claims due jobs with a fresh fencing token and a time-limited lease. It revalidates access through 12A.5 before every attempt. The database transaction is short; network calls happen outside it. A stale worker cannot finalize another worker's claim. Expired leases allow recovery. Disabled or mismatched mode must never invoke the provider. Mock jobs cannot become real jobs.

| Verified mock policy | Meaning |
| --- | --- |
| Attempt 1 | Immediately when due. |
| Attempt 2 | 60 seconds after a temporary provider failure. |
| Attempt 3 | Another 300 seconds later; maximum three attempts. |
| Lifetime | One hour from the original event time, including replay. |
| Permanent failure | No automatic retry. |

![Retry architecture diagram](architecture-diagrams/retry.png)

Honor longer Retry-After values only inside expiry. The due time is stored in PostgreSQL and survives restart. Temporary access-check failures retry safely without consuming provider attempt budget; definitive invalid access cancels if no possible send. Auth/config errors stop automatic processing. An unresolved possible send is recorded as FAILED/DELIVERY_UNKNOWN rather than incorrectly claiming cancellation.


### Crash recovery and durable mock idempotence
![Crash architecture diagram](architecture-diagrams/crash.png)

The worker reserves an attempt durably before calling the provider. The stable idempotency key and authenticated encrypted snapshot preserve exactly the same payload across retries. If access or recipient data changes after a possible send, automatic retry stops rather than changing the payload. Terminal transitions clear the encrypted snapshot. The durable MockAcceptance ledger returns the same acceptance for the same key and payload, including after a process restart; a mismatched payload is rejected.

**Fencing example:** Worker A claims a job, then crashes. Its lease expires. Worker B takes a new claim token. If A returns later, its old token cannot overwrite B's state. Leases alone do not guarantee an external provider never receives duplicate requests; use provider idempotency and uncertainty handling as well.

### Failure publication and the dead letter topic
![Dlt architecture diagram](architecture-diagrams/dlt.png)

When a job fails terminally, its FAILED status and a stable FailureOutbox record are committed together. The independent failure publisher retries broker outages, waits for Kafka acknowledgement and marks publication. Ack-loss replay preserves the same failure ID; no automatic DLT replay. The planned business DLT is `archloom.project-access-granted.dlt.v1`; only disposable DLTs were used in testing. Ingestion-quarantine failures also publish through this outbox.

**Verification (12A.6):** 83 tests across 16 suites passed; Prisma validation, generation and migration status, lint, typecheck, build and diff checks passed. Real isolated PostgreSQL/Kafka tests exercised concurrent workers, expired leases, stale fencing, crashes before/after reservation and after acceptance, lost responses, access failures, retries, expiry, broker recovery, publisher restart and SIGTERM. Mock acceptance is not proof of real inbox delivery or unconditional exactly-once delivery.

## 14 | Email provider and security edge cases
![Provider architecture diagram](architecture-diagrams/provider.png)

**12A.7 — done (scoped local acceptance 2026-12-02):** UI-10 is approved and implemented, and Nodemailer SMTP replaced the earlier Resend adapter. Gmail is the local provider; Amazon SES or another SMTP provider is a configuration change. Never promote mock jobs to real delivery.

**UI-10:** dark Archloom branding, cyan accent, project name, role-specific explanation, Open Project button, authorized-account reminder, responsive HTML and plain-text alternative. Do not imply diagram data is already persisted or synchronized. The template is approved and implemented, with an inline Arial font stack on every text element.

**Provider idempotency:** the mock contract uses stable key `project-shared/<eventId>`, the same frozen request payload and a durable acceptance ledger. SMTP offers no idempotency key, so an attempt with an unknown outcome ends as `DELIVERY_UNKNOWN` and is never repeated.

**SMTP failure handling:** a login or connection failure, or an explicit 4xx, is retried after 60 s then 300 s (three attempts, one hour). A rejected login or explicit 5xx fails the job with a failure-outbox record. A dropped connection, timeout, malformed reply or crash after sending began is `DELIVERY_UNKNOWN`: the worker accepts that the collaborator may get no email rather than risk a duplicate. DNS, connect and greeting each wait at most 5 s, an idle socket 10 s and a whole attempt 30 s, and an SMTP outage never stops the consumer or the other workers. Mock and SMTP are separated by an immutable per-grant delivery mode, separate topics and groups and database constraints; historical Resend test jobs are kept but never claimed. See `feature-specs/12a-email-notifications/07-smtp-email-delivery.spec.md`.

| Change before sending | Required safe behavior |
| --- | --- |
| Revoked grant / deleted project / ineligible user | Cancel if no possible send. |
| Role, project name or email changes before first attempt | Resolve current authorized values. |
| Removed then regranted | Old generation invalid; new grant has a new event. |
| Material change after uncertain provider attempt | Stop automatic retries; record unresolved outcome. |

**Remember:** SENT means provider acceptance, not inbox delivery. Exactly-once external side effects cannot be promised unconditionally. Opening an invitation still requires current project access. Protect credentials and private payloads; never put email addresses or secrets into Kafka events or logs.

## 15 | Redis: distributed rate limiting (Feature 12B)
Current recipient lookup limiter: maximum 10 per authenticated owner in a rolling 60 seconds, across projects in one process. Invalid or unauthorized requests are rejected before lookup. Blocked calls return 429 plus Retry-After, do not call Clerk and do not mutate DB. Bounded memory and expired-entry cleanup are part of existing contract.

`Express replica 1 → Redis shared limiter`  
`Express replica 2 → Redis shared limiter`  
`Express replica 3 → Redis shared limiter`  

**Problem:** three independent in-memory counters could permit 30 lookups instead of 10. Redis is a proposed option to give every replica one shared counter/window; the final mechanism still requires approval. For an exact rolling window, a sorted set of request timestamps with unique members plus an atomic script can remove expired entries, count and insert allowed entries in one operation. Use server time consistently, key expiry and correct Retry-After based on oldest allowed entry. Avoid non-atomic read-then-write races.

**Security:** key by trusted owner identity, not client-supplied email. Define fail-closed or another explicitly approved safe outage policy; do not silently bypass the limit. A 429 response must not trigger lookup or database mutation. Test multiple replicas concurrently against one Redis instance. Redis authentication, private network and resource limits matter.

**Learning plan:** isolated Redis Docker exercises first: strings, expiry, sorted sets, atomic operations, concurrent workers and failure behavior. Then approve Feature 12B spec. Status 2026-12-02: the Redis limiter is integrated and verified across two Express instances; a shared run_id quarantine gate now blocks lookups for 60 s after any Redis restart or lost gate (see `docs/context/architecture.md` and the tracker, 3H-2).

## 16 | Redis caching (Feature 13A)
Caching keeps a copy of frequently read data in a fast store. PostgreSQL remains authoritative. Choose a real expensive repeated read and measure it before introducing a cache; do not cache a static catalog merely to use Redis.

`API read → Redis lookup → HIT: return cached result`  
`Cache MISS → PostgreSQL query → Populate cache with TTL → Return`  
`Successful DB write → Invalidate relevant cache keys`  

**Cache-aside:** application checks Redis first, loads from database on miss, then stores a copy with time-to-live (TTL). Invalidate after a successful database change; design for concurrent read/write races. TTL is a safety limit, not proof data is current.

**Cache stampede:** many requests miss simultaneously and hit the database. Use request coalescing or a bounded lock, jittered expiry and sensible fallback where justified. Eviction means Redis removes keys under memory pressure; choose policy according to whether data is disposable. Rate-limiter state must not be casually evicted as if it were cache data.

**Example:** a repeated non-sensitive aggregate query for an authorized project may be a candidate after measuring. Initially avoid caching collaborator permissions or authorization decisions: stale values could expose a revoked project. Cache keys must include relevant scope and version.

**Measure:** compare latency, database query counts, hit ratio and memory before/after. If Redis fails, safe cache reads can fall back to the database with load protection; rate limiting has a different safety requirement.

## 17 | Diagram persistence (Feature 13)
Today React Flow nodes and connections are temporary. Persistence means diagrams survive refresh and can be safely updated by authorized editors.

`React Flow canvas → Diagram API → Access check via Project Service`  
`Diagram API → Diagram database → Saved version`  
`Refresh → Fetch saved diagram → Restore canvas`  

**Target service proposal:** Diagram Service owns nodes, edges, versions and autosave. It stores project IDs as references, not direct foreign keys to another service's database. Validate node IDs, positions, edge endpoints and allowed connection types. Define ownership of project deletion cleanup through Kafka events.

**Autosave:** debounce frequent edits to reduce requests, track unsaved state and show failed saves. Use optimistic concurrency (for example version number or ETag): client saves version 5, server rejects if version 6 already exists rather than silently overwriting. Define conflict response and retry/merge policy before implementation.

**Authorization:** check current access for reads and writes; Viewer cannot save. Project Service outage must not become authorization bypass. A synchronous check can race a revoke; define expected semantics and how downstream operations respond to revocation/deletion events.

**Learning topics:** data modeling, relational integrity, transactions, indexing, optimistic locking, schema migrations and API contract testing. No persistence, autosave or versioning has been reported as implemented.

## 18 | Real-time collaboration (Feature 14)
Liveblocks is planned to support multiple users editing the same project. Presence means who is online, cursor location or selection. Shared state means changes propagate between collaborators. These are related but separate concepts.

`User A editor → Authorized collaboration room → User B editor`  
`Collaboration updates → Approved persistence boundary → Diagram DB`  

**Example:** A moves a database node while B adds a connection. Both users should see changes without refreshing. Simultaneous changes need a conflict policy or collaboration data model, not simply last HTTP request wins.

**Service proposal:** Collaboration Service owns room/session authorization and provider integration. Project Service remains source of permissions. Define room identity, token expiry, role changes, revocation behavior, reconnection, offline edits and whether/when shared state is persisted to the Diagram Service. Avoid two competing sources of truth for diagram contents.

**Important:** Viewer read-only must apply to collaboration mutations, not just React buttons. Access revocation must limit new room tokens and active-session access according to approved provider capabilities. Verify actual Liveblocks APIs and guarantees when implementing; no current integration is claimed.

**Tests:** two authorized users editing, read-only Viewer, revoked user, disconnect/reconnect, simultaneous updates, persistence after refresh and provider outage. Separate presence (often ephemeral) from durable diagram state.

## 19 | AI Copilot (Feature 15)
The current AI Copilot is a UI placeholder, not real generation. The future AI Service receives a prompt, calls an LLM and returns a validated architecture proposal.

`User prompt → AI API → Permission / usage check → Durable AI job`  
`AI worker → LLM → Structured output validation → Proposed diagram`  
`User review → Diagram Service → Authorized save`  

**Example:** User asks for a scalable shopping website. AI proposes frontend, API, database, cache and message broker nodes with connections. Validate the generated structure against supported node types, unique IDs, edge endpoints and bounds. Do not trust free-form output as executable code or instructions.

**Why separate service?** LLM requests can be slow, expensive and variable. Independent jobs, timeouts and scaling avoid tying up core project requests. Use streaming or job status where appropriate, bounded retries, cancellation and usage limits. Kafka can carry job events if needed; a simpler durable queue may suffice.

**Security and cost:** do not send secrets or unrelated private project content to the provider; validate permissions, redact sensitive input, cap output size, record usage and prevent duplicate costly submissions. Treat model output as untrusted; require user confirmation before destructive diagram changes. Start with deterministic mocks; minimize real provider calls.

**Future decisions:** model/provider, schema, quotas, persistence, streaming and service boundary need approval. No AI generation or provider deployment has been implemented.

## 20 | Distributed consistency and reliability
Microservices cannot rely on one database transaction across all business services. Each service commits locally and communicates changes through durable events or APIs.

`Project delete + outbox → Kafka PROJECT_DELETED → Diagram cleanup`  
`Same deletion event → Notification cancellation → Collaboration revocation`  

**Eventual consistency:** downstream services catch up after the source commits. Immediately block access in authoritative Project Service. Design cleanup to be repeatable and tolerate late/duplicate events. A tombstone or generation/version can prevent old events recreating deleted data. Define ordering and retention requirements.

**Saga:** a multi-step business operation coordinated through events (choreography) or a coordinator (orchestration). Each step has its own transaction. A compensating action may reverse a previous step if a later one fails. Not every workflow needs a saga; deletion fan-out often needs durable cleanup and reconciliation rather than undo.

**Reliability toolkit:** timeouts bound waiting; retries handle temporary failures; exponential backoff/jitter avoids retry storms; circuit breakers stop repeated failing calls; bulkheads isolate resource pools; health/readiness checks guide routing. Do not retry non-idempotent operations blindly.

**Observability:** correlation IDs link requests, events and jobs. Structured logs explain what happened; metrics count errors, latency, backlog and lag; traces show service-to-service timing. Alert on sustained failures and stalled work, not every transient retry. Avoid private data in logs. Test crash points explicitly.

## 21 | Docker and local development
Docker image is a packaged application; a container is a running instance. A volume persists data beyond container replacement. Compose defines services, networks, ports, volumes and optional profiles. Host clients use mapped ports; containers use service DNS names and internal ports.

| Local service | Address / role |
| --- | --- |
| Next.js | localhost:3000 (isolated browser test: localhost:3100) |
| Project Service | localhost:3001 default; verify profile before writing |
| Notification health server | 127.0.0.1:3002/health |
| PostgreSQL | 127.0.0.1:5432; four logical dev/test DBs |
| Dedicated Kafka | 127.0.0.1:9092; internal kafka:29092 |

```text
npm run dev:archloom -- --local
docker compose --env-file apps/express-api/.env.local --profile notifications up -d --no-deps --wait kafka
docker compose --env-file apps/express-api/.env.local --profile notifications stop kafka
npx nx serve notification-service
```

Run from repo root; verify actual local profile, credentials and health. Kafka uses profile `notifications` and named volume `archloom-kafka-data`; PostgreSQL volume `nx-learning_postgres-data` stays intact. Standalone learning containers have been removed. Never prune active anonymous Kafka volumes, reset the main database or delete named volumes.

**Config:** app-local ignored `.env.local`, safe `.env.example`, process environment for deployment. Runtime and guarded migration credentials are distinct. Four restricted roles: `archloom_project_dev`, `archloom_project_test`, `archloom_notification_dev`, `archloom_notification_test`; `archloom_local` is local administrator only. Never print secrets or run main/cloud writes in isolated tests.

### Independent process commands (test-only)
Use the private test configuration in the Notification Service README. Explicitly verify test database and disposable Kafka topic/group before starting. Set the disposable DLT configuration for the failure publisher; never substitute a business topic.

```text
RUN_DATABASE_TESTS=1 KAFKA_BROKERS=127.0.0.1:9092 KAFKA_TOPIC=archloom-test-example KAFKA_GROUP_ID=archloom-notification-test-example npx nx consumer notification-service
RUN_DATABASE_TESTS=1 NOTIFICATION_DELIVERY_MODE=mock npx nx delivery notification-service
RUN_DATABASE_TESTS=1 NOTIFICATION_FAILURE_PUBLISHER=1 KAFKA_BROKERS=127.0.0.1:9092 npx nx failure-publisher notification-service
```

Stop independent processes with Ctrl+C or SIGTERM. The Project Service outbox publisher has its own command/configuration in the repository guide; verify actual command there. Isolated browser tests: start Next.js with `--hostname localhost` when browsing localhost. Confirm API database is `archloom_test` before any write. Never use the normal project fixture for isolated tests.

## 22 | AWS deployment and independent CI/CD (Feature 16)
AWS is future scope. A possible low-complexity production design uses container hosting (ECS or EC2), an Application Load Balancer, private backend services, managed PostgreSQL, managed Redis and Kafka where justified. Do not provision until cost and architecture are approved.

`Browser → DNS / TLS → Load balancer / gateway → API containers`  
`Private service network → PostgreSQL / Kafka / Redis`  
`GitHub Actions → Test and build → Container registry → Deploy affected service`  

**AWS vocabulary:** VPC = isolated network; subnets = network segments; security groups = network access rules; ALB = HTTP routing/load balancing; ECR = container image registry; ECS = container orchestration; RDS = managed relational database; ElastiCache = managed cache; MSK = managed Kafka; CloudWatch = logs/metrics. S3 and CloudFront may host suitable static assets, not arbitrary server-side Next.js runtime. Choose hosting based on rendering needs.

**CI/CD:** CI runs checks on code changes. CD packages and deploys verified builds. Use Nx affected graph, focused tests, typecheck/lint/build, versioned image tags, separate service deployments, safe migrations, readiness checks, smoke tests and rollback. Shared library changes may affect multiple apps. Keep secrets outside Git; use least privilege and short-lived cloud credentials where possible.

**Cost:** begin locally; estimate recurring compute, storage, networking, load balancers, databases and Kafka before creating resources. Deleting instances does not necessarily delete volumes, snapshots or other billed resources. Monitor billing and remove unused resources safely. Avoid unnecessary managed services for learning.

## 23 | Delivery roadmap and approval gates
| Milestone | Work and gate |
| --- | --- |
| Feature 12 | Resolve outstanding acceptance evidence; explicit approval needed to reorder dependencies. |
| 12A | Independent Notification Service with mock and SMTP delivery; scoped local acceptance complete 2026-12-02, production gates open. |
| 12B | Next: isolated Redis learning, distributed lookup limiter, multi-instance tests. |
| 13 | Approve gateway/Diagram Service boundaries, persistence, autosave, versioning. |
| 13A | Measure and introduce justified cache; invalidation and failure tests. |
| 14 | Approve collaboration design; integrate provider and permission controls. |
| 15 | Approve AI service, structured output, usage and cost controls. |
| 16 | Approve AWS topology, deployment, security, observability and costs. |

### Feature 12A progress (updated 2 December 2026)
![Progress architecture diagram](architecture-diagrams/progress.png)

| Unit | Status |
| --- | --- |
| 12A.1 Kafka infrastructure | DONE — local broker and persistence |
| 12A.2 Service foundation | DONE — independent DB and restricted roles |
| 12A.3 Transactional Outbox | OPEN — implemented; supported producer idempotence pending |
| 12A.4 Consumer | DONE — isolated gap, fail-closed, commit-failure replay and local topic-policy verification |
| 12A.5 Service authentication | DONE — scoped verification and browser smoke |
| 12A.6 Mock delivery | DONE — isolated worker, ledger and failure publisher |
| 12A.7 UI-10 + SMTP | DONE (scoped) — SMTP delivery verified offline and by one real invitation; production provider and sender domain remain |
| 12A.8 Integrated acceptance | DONE (scoped local) — mock and live SMTP paths, broker outage and role-change checks passed; Feature 12 lifecycle and production gates remain open |

**Activation gates:** Feature 12 D1–D6, supported producer idempotence, consumer offset-gap handling, reviewed production TLS/private networking/shared rate limits, a production SMTP provider with an authenticated sender domain (for example Amazon SES), replay/restore and cleanup policy. Feature 12A is not production-accepted. Normal capture remains disabled. Test records and disposable DLTs retained for replay evidence must be tracked and cleaned only when authorized.

**Mandatory workflow:** requirements -> approved architecture -> approved UI -> approved spec -> implementation -> verification -> acceptance. Before edits, verify repo, branch, HEAD, working tree, actual owners and spec. Preserve unrelated changes and next-env.d.ts; no speculative features, unapproved dependencies, refactors, commits, pushes or merges.

**Agent report:** PASS/FAIL/BLOCKED, exact changed files/diffs, commands/results, runtime proof, screenshots, console/network, preserved files, unrelated failures and blockers. Do not treat blocked tests as passes.

## 24 | Reliability test checklist for Feature 12A
| Test | Expected behavior |
| --- | --- |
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

Last reported branch: dev; HEAD fdef26a (working-tree changes were reported, no commit/push). Known local project: wikipoint1, http://localhost:3000/editor/de0ed3f9-bbf0-470e-b1f1-4ba808f18610. Reuse existing fixtures; do not publish credentials or real test-account details in a shareable handbook.

```text
git branch --show-current
git rev-parse --short HEAD
git status --short
find docs -type f -iname '*12a*'
find docs -type f -iname '*15*'
```

**Recommended documentation structure:** AGENTS.md and CLAUDE.md for agent rules; docs/context/project-overview.md, architecture.md, code-standards.md, ai-workflow-rules.md, ui-context.md and progress-tracker.md; feature-specs/ for authoritative approved requirements; ui-design/ for mocks/contracts. Maintain an architecture decision record for each significant approved boundary. Handbook source: `docs/context/Archloom_Architecture_Guide.md`.

**Update after each accepted feature:** record date/version, changed boundaries, implemented vs proposed status, migration/test evidence, actual configuration references, remaining blockers. Regenerate PDF from editable Markdown so no chat history is needed. Keep old versions for comparison.

**Local notification development:** The unified local launcher uses distinct project and notification runtime roles, loopback Kafka, dedicated development topics and mock delivery. Project outbox, notification job and failure outbox environment bindings prevent cross-environment claims; legacy unclassified records are retained. On 30 November 2026, approved local migrations and minimal runtime grants were applied, dedicated topics provisioned and the seven processes started. Kafka reported one stable consumer. After sign-in, Chrome opened the editor and project API requests returned 200; Clerk-related DNS failures remain visible and controlled sharing acceptance remains open. Isolated-test behavior remains a separate mode.

**Source basis:** Archloom Architecture Guide v1.0; Feature 12A overview and individual specifications 01–06; implementation and verification reports through 29 November 2026. Reported test evidence is scoped to isolated environments. Future chapters describe planned architecture and learning concepts, not deployed capabilities. Verify current vendor docs and actual repository before coding.
