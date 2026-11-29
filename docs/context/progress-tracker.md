# Archloom — Progress Tracker

Updated: 2026-11-29 | Target branch: `dev` | Current unit: **12A.3 — Transactional Outbox implementation complete; producer idempotence acceptance open**

## 1. Current focus

- [x] Kafka practical learning; microservices direction approved.
- [x] Repository audit and specification review; unresolved decisions tracked in Feature 12A overview.
- [x] Learning Docker containers and volumes removed; main PostgreSQL volume preserved (user terminal evidence).
- [x] Simplified specifications placed in repository (user confirmed).
- [x] Kafka infrastructure verified: listener messaging, topic settings and persistence after recreation passed; smoke topic removed; Kafka and PostgreSQL healthy with volumes preserved.
- Next: evaluate supported producer idempotence before integrated acceptance; Project Service integration prerequisites remain separately approved.

## 2. Feature status

Status: DONE = scoped completion recorded; OPEN = implemented or partially implemented, acceptance outstanding; NEXT = current implementation target; PLANNED = not started. DONE does not imply production readiness.

| ID | Feature | Status | Remaining work / result |
|---|---|---|---|
| Base | Nx, Next.js, Angular, Express | DONE | Monorepo and shared libraries established |
| 01 | Design system (Lit, tokens, icons) | DONE | UI-01 token alignment decisions remain separate |
| 02 | Editor layout | DONE | Later responsive/UI acceptance tracked below |
| 03 | Clerk authentication | OPEN | Session, provider, identity and accessibility acceptance |
| 04 | Local project management | OPEN | Live identity switching; legacy storage preserved |
| 05 | PostgreSQL + Prisma | DONE | Local database foundation verified |
| 05A | Configuration and build | DONE | Scoped configuration/build checks passed |
| 06 | API authentication and ownership | OPEN | Signed-token and cross-account security gates |
| 07 | API project management | OPEN | Cross-account verification; active projects use API |
| 07A | Cloud PostgreSQL | DONE | Scoped CRUD smoke passed; local/cloud do not sync |
| 08 | Workspace and temporary canvas | OPEN | Touch pan and cross-account checks |
| 09 | Component catalog | OPEN | Distinct identities and physical wheel/touch isolation |
| 10 | React Flow nodes | OPEN | Native movement/interruption, physical touch, identity |
| 11 | Node connections | OPEN | D1–D7 not closed; gesture, geometry, lifecycle checks |
| 12 | Project sharing and roles | OPEN | Implemented; D1–D6 acceptance blocked |
| 12A | Kafka email notifications | OPEN | Unit 01 verified; independent service, mock-first |
| 12B | Shared rate limiting (Redis proposed) | PLANNED | Learn Redis; approve mechanism and verify replicas |
| 13 | Diagram persistence | PLANNED | Nodes, edges, autosave and versioning |
| 13A | Redis caching | PLANNED | Approve a genuine cache use case |
| 14 | Real-time collaboration | PLANNED | Liveblocks |
| 15 | AI Copilot | PLANNED | Actual AI integration; UI placeholder already exists |
| 16 | Production deployment | PLANNED | AWS, CI/CD, monitoring and security |

## 3. Feature 12A — Implementation units

| Unit | Scope | Status |
|---|---|---|
| 01 | Kafka infrastructure | DONE — persistence, connectivity and PostgreSQL preservation verified |
| 02 | Notification Service foundation | DONE — isolated roles, environment configuration, health checks, Prisma and local browser regression verified |
| 03 | Transactional outbox | IMPLEMENTATION COMPLETE — isolated database, Kafka recovery and authenticated browser sharing verified; producer idempotence acceptance OPEN |
| 04 | Notification consumer | DONE — isolated mock-only consumer; PostgreSQL/Kafka replay, failure, rebalance and shutdown verified |
| 05 | Service authentication | OPEN — token isolation, focused failure tests, separate-process loopback and isolated Share UI smoke passed; broader acceptance gates remain open |
| 06 | Email delivery and reliability | IMPLEMENTATION COMPLETE — isolated mock delivery, recovery and DLT verified; integrated and production gates remain open |
| 07 | UI-10 email and Resend | OFFLINE ACCEPTED — UI-10 and isolated implementation accepted; live provider verification OPEN; real delivery disabled |
| 08 | Integrated acceptance | PLANNED |

Authority: `feature-specs/12a/overview.md` and the approved unit spec. Resolve open technical decisions before their dependent implementation. Isolated development is approved; integrated acceptance requires all Feature 12 D1–D6 gates. Real email activation requires separate approval.

## 4. Open acceptance gates

| Feature / gate | Outstanding evidence |
|---|---|
| 03–07 | Authenticated session/identity switching, role and token security; remaining accessibility/config checks |
| 08–10 | Physical gestures, native node movement/interruption, panel isolation and identity checks |
| 11 D1–D7 | Native click/tap/keyboard connections, invalid handles/cycles/stale callbacks, panned zoom geometry/reset, edge deletion/interruption, scope/access lifecycle, mobile gestures and full regression |
| 12 D1 — BLOCKED | Actual middleware signed-token verification (valid, expired, wrong issuer/instance, non-session, untrusted party) and complete role/route coverage |
| 12 D2 — BLOCKED | Complete sharing/eligibility acceptance; database concurrency and local limiter tests already passed |
| 12 D3 — BLOCKED | Live Editor/Viewer permissions and controlled Share HTTP 429 UI |
| 12 D4 — BLOCKED | Independent two-account downgrade, revoke, workspace clearing and unrelated-user isolation |
| 12 D5 — BLOCKED | Latest isolated Express/Next builds with permitted configuration; earlier builds are historical |
| 12 D6 — BLOCKED | Authorized Viewer hydration investigation (verified extension-free browser), responsive Share regression and signed-in network evidence |
| Production | Shared multi-replica lookup limit; live deployment token verification; all applicable security gates |

Feature 12 evidence retained: 15 user-confirmed manual checks; four isolated PostgreSQL integration tests; focused frontend/backend tests and isolated Clerk verifier experiment. Process-local limiter: 10 lookups/owner/rolling 60s, 429 + Retry-After, bounded memory. Evidence is not full acceptance; do not sum overlapping tests.

## 5. UI acceptance

| UI | Status / next action |
|---|---|
| 01 | Baseline adopted; token names, values, radii and typography alignment open |
| 02 / 03 | Desktop approved; tablet/mobile visual and authentication acceptance open |
| 04 / 05 | Demonstrated workspace/owned sidebar approved; incoming roles and broader functional checks open |
| 06 / 07 | Desktop library/diagram and responsive panel approved; toolbar final review, tablet/mobile diagram usability, physical gestures and Angular runtime open |
| 07A | Desktop/tablet approved; mobile and functional acceptance open |
| 08 | Copy link approved; multi-collaborator/removal layout reopened; verify 520px max, scrolling, zero/one/multiple rows at all viewports |
| 09 | Reference approved and implemented; final visual approval and actual unauthorized/revocation lifecycle open |
| 10 | Email preview and copy approved for template implementation; email-client rendering and live provider evidence remain open |
| 12 | Desktop/tablet/mobile visual approval complete; wider functional/security gates still open |
| 14 | Project dialogs implemented; final visual review, destructive styling decision and CRUD/authorization acceptance open |

## 6. Known issues / environment

- Sensitive-information review: nine flagged database URL literals in `apps/express-api/src/app/config/migration-target.spec.ts`, `apps/express-api/src/app/config/test-target.spec.ts` and `apps/notification-service/src/service.spec.ts` were reviewed as synthetic test fixtures. Repeat the review against the exact staged diff before any eventual commit; exclude private local configuration.
- Intermittent Express port 3001 connection refusal; root cause unknown. Investigate if repeated.
- Viewer hydration warning cause unconfirmed; do not suppress SSR warnings as a workaround.
- Prior default Turbopack worker-port restriction; webpack builds historically passed. Angular Sass crash and missing `./nx-welcome` test fixture remain recorded; latest outcomes not verified.
- Monitoring-extension catalog mismatch unexplained.
- Local: Next `http://localhost:3000/editor`, Express `http://localhost:3001`, PostgreSQL `127.0.0.1:5432` (`archloom`, `archloom_test`). PostgreSQL is healthy on `nx-learning_postgres-data`; Kafka is healthy on 9092 with `archloom-kafka-data` and its original anonymous mounts.

## 7. Tracker maintenance rules

- Update existing rows after each verified unit; do not append session transcripts.
- Keep one current task and one next task. Record only status, remaining gate and evidence reference.
- Keep specs and architecture decisions in their own files; detailed test logs/screenshots in reports or PRs. Archive old tracker: [progress history](archive/progress-history-2026-11-27.md).
- Never mark acceptance complete without required evidence. Keep user-reported results distinct from agent verification; preserve all original spec gates.
- Focused local tests first; Chrome DevTools MCP for browser-facing changes. No repeated blocked audits, paid infrastructure or database resets.
