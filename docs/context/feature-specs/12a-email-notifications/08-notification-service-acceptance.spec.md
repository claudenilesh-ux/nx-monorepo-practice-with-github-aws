# 12A.8 — Integrated Acceptance

**Status:** Scoped local acceptance recorded 2026-12-02 (section 7). Checkpoints A to C passed for the scoped local environment; checkpoint D's broad final review was not performed. Production activation is separate and not approved.

## 1. Objective

Close outstanding reliability and integration gates for project-sharing notifications. Reuse verified scoped results, including the real Gmail SMTP delivery recorded in section 7; do not repeat live sends.

## 2. Architecture

```text
Share UI -> Project Service -> atomic grant + outbox -> Publisher -> Kafka
Kafka -> Consumer -> Notification DB -> Worker -> secure access API -> Mock provider or SMTP (Nodemailer)
FailureOutbox -> Failure publisher -> disposable DLT
```

## 3. Requirements (four sequential checkpoints)

### A — Producer reliability
- Inspect current pinned KafkaJS, compatibility patch, producer settings and 12A.3 contract. Propose a maintained/supported idempotent producer option with evidence for actual Node/Kafka versions, acknowledgement settings, packaging, security and failure behavior. Do not assume experimental KafkaJS idempotence satisfies the supported requirement.
- Stop for explicit approval before dependency replacement, runtime version change or new patch. Verify approved solution with disposable broker topics, retry/ack-loss and restart tests; preserve stable event IDs, fenced claims and at-least-once delivery. Review both project and failure publishers if affected. No unconditional exactly-once claim.

### B — Consumer offset gaps
- Inspect real consumer batch/offset handling. Permit legitimate broker-visible gaps (e.g. filtered control records) without assuming numeric adjacency; commit only through the successfully durable processed prefix in partition delivery order.
- Never skip a delivered but unpersisted record. Preserve BigInt/string precision, rebalance fencing, commit-failure recovery and fail-closed missing/expired committed-offset policy. Do not silently seek/reset offsets or enable compaction on business topics.
- Verify real broker gap, DB failure before a later record, replay, crash and rebalance; if a gap cannot be safely distinguished from lost progress, report OPEN with evidence.

### C — Integrated mock workflow and Feature 12
- Use isolated frontend (`--hostname localhost`), independent loopback APIs and workers, `archloom_test` and `archloom_notifications_test`, restricted roles and disposable topics/groups. Verify actual runtime targets before writes; do not assume port 3001 is local. Enable capture only in isolated fixture. No real provider transport.
- Through real signed-in owner/collaborator accounts and Chrome DevTools MCP, prove new Editor/Viewer grant -> HTTP 201 unchanged -> membership/outbox -> Kafka -> unique job -> signed access check -> mock SENT. Verify actual IDs and database/offset evidence across processes. No manually inserted job as substitute for this path.
- Verify rejected/duplicate/rate-limited grants, role changes, removal, rename and copy link create no new event; revoke before send cancels; regrant has fresh identity; role changes before send use current role; expired events never send. Verify access stays committed during broker/provider outage and recovery; reuse scoped evidence for unchanged internals.
- Read authoritative Feature 12 spec and map each D1–D6 to evidence: signed token/role checks, lookup and sharing acceptance, live Viewer/Editor and 429 behavior, two-account lifecycle including revocation, isolated builds, responsive/hydration/UI-08. Do not claim a smoke test closes full lifecycle. Shared multi-replica limiter remains separate unless explicitly approved.
- Verify canonical Open Project route with authorized test account and unauthorized denial; placeholder HTTPS origin is not working-link proof. Reuse the real SMTP delivery evidence in section 7; record other email-client compatibility as OPEN if untested. No additional live calls.

### D — Final review
- Record actual production readiness separately: TLS/private networking, key rotation and secret management, shared rate limiting, live token verification, broker/client support, migration/backup/restore and retention/monitoring policies. Do not implement Redis, AWS or deployment in this unit; report unresolved prerequisites.
- Review exact intended diff, migrations, configuration examples and packaging; verify ignored secrets and no credentials/session material in intended changes. Keep prior working-tree changes. No commit/push without explicit authorization. Stop temporary processes, disable capture/delivery, clean only identified disposable fixtures or document retained evidence.

## 4. Files

- `apps/express-api/src/outbox-publisher.ts`, project routes/service and focused tests; `apps/notification-service/src/consumer.ts`, failure publisher and focused tests; existing Kafka patch/config and package manifest/lock only after approval where applicable.
- `apps/next-app/src/app/editor/share-dialog.tsx`, `projects-api.ts`, existing sharing tests: regression targets, not permission for unrelated UI edits.
- `docs/context/feature-specs/12-project-access-sharing.spec.md`, `docs/context/feature-specs/12a-email-notifications/overview.md` and units 01–07: acceptance references; update existing tracker row, architecture guide and relevant README with evidence and commands.

## 5. Out of scope

Real emails, normal capture activation, main/cloud DB writes, database resets, volume deletion, unrelated refactors, new dependencies without approval, Redis/12B, AWS/deployment, commits/pushes. Test-only configuration exceptions: securely load existing authorized test/Clerk/frontend config, synthetic fixtures and safe example templates; never expose secrets or session URLs. Continue independent work if a verification dependency is blocked.

## 6. Definition of Done

- [ ] A: supported producer idempotence approved and proven, including affected publisher regressions.
- [ ] B: legitimate offset gaps safely handled; no lost delivered records, silent resets or duplicate jobs.
- [ ] C: real isolated UI-to-mock workflow with correlated evidence; exclusions, revocation/regrant, failure/recovery and link authorization proven; D1–D6 individually PASS or explicitly OPEN.
- [ ] D: focused tests, Prisma validation/migration status where applicable, lint, typecheck, builds, diff checks; exact commands/results and security review documented; test-only state cleaned or recorded.
- [ ] All unresolved gates explicitly listed; distinguish scoped local acceptance from production readiness. Integrated acceptance is OPEN until required gates pass. Production activation requires separate approval.

Retain limitations: revocation can race an in-flight send; provider SENT means accepted, not guaranteed inbox delivery; provider idempotence is time-bounded; Kafka delivery remains at least once. The real SMTP evidence does not prove all email clients or a functional deployed link; SMTP has no idempotency, so an uncertain send is never repeated.

## 7. Scoped acceptance record (2026-12-02)

Environment: local development, Gmail SMTP through Nodemailer, mock mode available, `https://localhost:3443`. Times are UTC. Evidence kinds: **runtime** (agent, read-only queries and probes), **user** (reported by the user), **test** (automated or scripted), **NOT RUN**.

Correlated live event: event `9019ddca-9a7b-45a7-984e-f8515e4dc4cb`, grant `78b0f94a-da3e-4023-b5ab-9ba2ae104d8a`.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| D1 | Migrations applied | PASS | runtime: both SMTP migrations applied to isolated then local databases after backups; checksums match files; all four databases up to date; historical rows' content hashes unchanged |
| D2 | Standard command starts | PASS | runtime: `npm run dev:archloom -- --local --notifications` reached readiness |
| D3 | Seven processes | PASS | runtime: Next.js (HTTPS), Express, notification server, project publisher, consumer, delivery worker, failure publisher; loopback listeners; `SMTP_LOGIN_OK`; zero backlogs |
| D4 | HTTPS app opens | PASS | runtime: editor redirects to sign-in with certificate verified; user: opened and used the app |
| D5 | Owner authentication | PASS | user: signed in as Owner; runtime: the authenticated API created the membership and event |
| D6 | Owner shares a project | PASS | user: Share dialog; runtime: grant row exists |
| D7 | Membership and bound outbox event | PASS | runtime: membership created 05:50:47; outbox row environment `local-development`, `deliveryMode` `smtp`, schema 2, payload mode `smtp`, role EDITOR at grant, no email address in the event; `PUBLISHED` on attempt 1 at 05:50:49; immutability: changing the job's mode or environment is rejected (rolled-back probe) |
| D8 | Kafka published and consumed | PASS | runtime: live topic partition 0 offset 0, key = project ID; group `archloom-local-notifications-live` committed offset 1, lag 0; mock topic offsets unchanged |
| D9 | Job created correctly | PASS | runtime: one job, `local-development` / `smtp`, attempt 1, `possibleSend` false, encrypted snapshot cleared, expiry one hour after the event; no failure outbox or quarantine rows |
| D10 | Provider accepted | PASS | runtime: `SENT / PROVIDER_ACCEPTED` at 05:50:54; reference is Gmail's sanitized `250 2.0.0 OK` reply; signed access revalidation is shown only indirectly (a job reaches sending only after a valid signed response) and by the separate signed-auth probes |
| D11 | Collaborator received email | PASS | user: invitation arrived in the collaborator's Mailinator inbox |
| D12 | Invitation opens the project | PASS (user-reported) | user: opened the project successfully; the report does not say whether via the Open Project button or a direct URL |
| D13 | Assigned role enforced | PARTIAL | visible role: user reported Editor access. Mutation tests: **NOT RUN** live. Role changed to VIEWER at 05:53:45 (runtime), with no second event or email; no Editor or Viewer mutation results were reported. Prior focused tests cover Viewer denial |
| D14 | Historical mock jobs mock-only | PASS | runtime: the 5 mock jobs and 5 legacy outbox rows are byte-identical by content hash; test: the SMTP worker never sends `mock` or `resend` jobs; isolated databases refuse `smtp` and keep the old `resend` rows |
| D15 | Mock startup works | PASS | runtime: seven processes, loopback listeners, zero backlog and clean shutdown after the SMTP rework, with no provider variables passed to any process |

Additional scoped evidence: SMTP outage, recovery, retry scheduling and continued processing, drop-after-send and crash-after-reserve never repeated, rejected login and 5xx terminal (test, scripted server plus throwaway PostgreSQL); signed service authentication accepted with the new key and refused for a stranger key, unknown key ID and no token (runtime); template content identical with 14 inline Arial declarations, verified in a browser at desktop and 390 px (runtime, synthetic data, no send).

Result: **Feature 12A scoped local acceptance complete.** Open and carried forward:

- D13 live Editor and Viewer mutation tests, and the rest of Feature 12 D1 to D6 (the Viewer and Editor lifecycle is tracked there).
- Checkpoint D: broad final diff and security review not performed; focused tests, typecheck, lint, builds and diff check pass.
- Email-button navigation not separately recorded; email-client rendering beyond Mailinator, and the new Arial typography in a real client, unverified.
- Production: shared rate limiting (Feature 12B), a non-local runtime profile, secret storage and rotation, TLS and private networking, a production SMTP provider with an authenticated sender domain, process supervision, monitoring, retention and restore policy.
- Limitations: revocation can race an in-flight send; an uncertain send may leave the collaborator without an email; Kafka delivery is at least once.
