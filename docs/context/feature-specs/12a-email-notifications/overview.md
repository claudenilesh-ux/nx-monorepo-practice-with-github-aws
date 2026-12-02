# Feature 12A — Project Sharing Email Notifications

**Status:** Architecture approved; implementation specifications pending approval.
**Goal:** Notify eligible registered users by email when an owner grants new project access.

## 1. Architecture

```mermaid
flowchart TD
    UI[Next.js Share dialog] --> API[Existing Express API]
    API --> DB[(Project DB: archloom)]
    DB --> OUT[Project-owned outbox publisher]
    OUT --> K[Dedicated Kafka]
    K --> N[Notification Service]
    N --> NDB[(archloom_notifications)]
    NDB --> W[Delivery worker]
    W -->|Authenticated access check| API
    W --> E[Mock / SMTP]
    W -->|Retry or failure outbox| NDB
    NDB -->|Failure publisher| DLT[Kafka DLT]
```

Approved: independent Notification Service with its own database and credentials; dedicated Kafka broker; isolated development while Feature 12 acceptance remains open.

## 2. Feature requirements

- Send only for successful new Editor or Viewer grants to eligible registered users with verified primary email.
- No email for duplicate grants, invalid/unauthorized/rate-limited requests, role changes, removal, project rename or copy link.
- Preserve sharing behavior and the existing `201 { collaborator: ... }` response. Never wait for Kafka or email in the request.
- Save access and outbox event in one transaction; delivery failure must not revoke committed access.
- Notification Service owns its data; no direct Project DB access. Revalidate current grant and recipient via authenticated internal API before every send.
- Default disabled; isolated mock delivery first. Real email activation requires separate approval.
- UI-10 email: branding, project name, role, accurate access explanation, Open Project link and authorized-account reminder. Do not imply diagrams are persisted or synchronized. Approve mock before template implementation.

## 3. Small implementation units

| Unit | Scope | Status |
|---|---|---|
| 01 | Kafka infrastructure | Draft ready |
| 02 | Notification Service, separate Prisma DB and test DB | Pending |
| 03 | Event contract, transactional outbox and publisher | Pending |
| 04 | Consumer, durable jobs and deduplication | Pending |
| 05 | Internal service authentication and access revalidation | Pending |
| 06 | Mock delivery, claims, retries, expiry and DLT | Pending |
| 07 | Approved UI-10 template and SMTP delivery ([spec](07-smtp-email-delivery.spec.md)) | Done (scoped) |
| 08 | Integrated acceptance and documentation ([record](08-notification-service-acceptance.spec.md)) | Scoped local acceptance done 2026-12-02 |

The status column is the original planning state; the progress tracker is authoritative for every unit.

These are implementation-unit numbers, not replacements for historical preparation milestones. Unit 03 project integration requires separately approved prerequisites; use synthetic events for isolated consumer work if needed.

## 4. Decisions to resolve in the relevant unit

The following are proposals or open decisions, not implementation authorization.

| Unit | Required decision / safety rule |
|---|---|
| 01 | Local 9092, listeners, pinned image, topic settings; production topology separate |
| 02 | Restricted DB roles, independent Prisma migrations, isolated test DB, dependency compatibility |
| 03 | Versioned event; UUID project/event/grant IDs; use collaborator ID as grant generation after approval/tests; `EDITOR`/`VIEWER`; no email or secrets in Kafka; recoverable publisher claims, acknowledgements and retained unpublished events |
| 04 | Commit contiguous offsets only after durable persistence; atomic deduplication across jobs/tombstones, replay/restore horizon, malformed-event quarantine, retention and expiry clock policy |
| 05 | Separate internal route outside Clerk user router; proposed short-lived signed service JWT, issuer/audience/scope, key rotation, transport security; fail closed; no user/service token interchange |
| 06 | Recoverable fenced leases, no external calls inside DB transactions; proposed 3 attempts (60s/300s), 1-hour grant lifetime; immutable mode/environment binding, encrypted frozen payload, stable provider key, possible-send recovery and unknown outcomes; durable failure outbox, DLT, no automatic replay; metrics and cleanup |
| 07 | Provider is configuration only (Nodemailer SMTP). SMTP has no idempotency key: reserve before sending, never repeat an unknown outcome, bounded timeouts, classify 4xx/5xx/unknown; credentials only in the delivery worker; provider acceptance is not inbox delivery |
| 08 | All failure, concurrency, security, restart and replay evidence; existing UI regression; document revocation/send race and no unconditional exactly-once guarantee |

Never send expired events, including after replay or restore. Removing and regranting access must not reactivate an old notification. Mock jobs must never send real email.

## 5. Scope and acceptance rules

- No Redis implementation, gateway, diagram persistence, collaboration, AI, AWS, public links, unregistered invitations, ownership transfer, historical backfill or unrelated UI changes in 12A.
- Preserve Feature 12 D1–D6: application signed-token/role checks, sharing acceptance, live role/429 behavior, two-account lifecycle, isolated builds, responsive browser/hydration/UI-08 checks. All remain open. Production additionally needs live token verification and shared multi-replica rate limiting (mechanism not finalized).
- Isolated development permitted; Project Service integration needs explicit prerequisite approval. Integrated acceptance requires all D1–D6 evidence; production activation separately approved.
- One small approved unit at a time. Focused local tests, Chrome DevTools MCP for browser-facing changes, exact files/commands/results and PASS/FAIL/BLOCKED evidence. No broad repeat audits, paid infrastructure, real sends or main DB reset.
- Preserve existing working-tree changes and `next-env.d.ts`; no unauthorized commits/pushes. Update tracker and architecture guide after verified changes.

## 6. References

Existing Feature 12 spec: `docs/context/feature-specs/12-project-access-sharing.spec.md` (authoritative for sharing). Retain the original 311-line 12A candidate and latest validation report as historical technical references; do not execute them as approved specs. Historical candidate path: `docs/context/12a-project-sharing-email-notifications.md` (not present in the current repository; retained here for traceability only, not a live reference). This overview supersedes its organization, not its unresolved safeguards. Detailed decisions and tests must be carried into each unit before approval. UI-10 is the verified email design identifier.
