# Archloom progress — latest reported snapshot 2026-11-30
Status DONE = scoped result, not production readiness. Reports are not independent live verification by this assistant.

| ID | Feature | Status | Evidence / remaining |
|---|---|---|---|
| Base/01/02 | Monorepo, shared UI, editor | DONE | Existing foundation; some visual gates remain |
| 03/04 | Clerk, local project management | OPEN | session/identity/accessibility |
| 05/05A | PostgreSQL/Prisma, configuration/build | DONE | local foundation |
| 06/07 | API auth/CRUD | OPEN | cross-account security; preserve legacy export/readProjects/validateProjectName/shared Project type |
| 07A | Cloud PostgreSQL | DONE | scoped historical CRUD; no local/cloud sync |
| 08–11 | Temporary canvas, catalog, nodes, edges | OPEN | physical gestures, identity and lifecycle acceptance |
| 12 | Project sharing | OPEN | Owner/Editor/Viewer implemented; 13 manual checks passed; D1–D6 below |
| 12A.1–7 | Kafka, service, outbox, consumer, auth, delivery, SMTP (Resend replaced 2026-12-02) | DONE | scoped verification, one real SMTP invitation |
| 12A.8 | Integrated local acceptance | DONE (scoped) | mock and live SMTP end to end PASS 2026-12-02; D13 live mutation tests, broad final review and production gates open |
| 12B | Distributed rate limiting | NEXT | Redis learning/evaluation, approve mechanism |
| 13 | Diagram persistence | PLANNED | independent service, nodes/edges/autosave/versioning |
| 13A | Caching | PLANNED | choose real cache use case |
| 14 | Real-time collaboration | PLANNED | Liveblocks |
| 15 | AI Copilot | PLANNED | actual AI implementation |
| 16 | AWS/CI/CD | PLANNED | deployment, monitoring, production security |

## Latest milestone — local mock delivery PASS
Normal local databases migrated (two project, six notification migrations), immutable binding triggers verified, exact minimal runtime grants approved, dedicated Kafka topics configured. Prior data baseline 5 projects/0 memberships before the final grant. Backups created; persistent copy location not confirmed. Node pin approved; verify actual repo pin. One launcher and all seven processes running at last report, PostgreSQL/Kafka healthy, group stable. User manually shared an owned project as Editor; collaborator could open it. One local-development outbox event PUBLISHED, Kafka partition 2 offset 0, committed offset 1, one local-development/mock job. Worker initially RETRY_PENDING due IPv4 mismatch; signed IPv6 request 200/VALID, coordinated restart, final SENT / MOCK_ACCEPTED exactly one mock acceptance. No real email sent in this workflow. Do not repeat this successful test unless affected by changes.

## Next action
Start Feature 12B: learn Redis in isolation, then approve the mechanism, client library, failure policy and two-replica test plan (see the progress tracker readiness list). Real delivery works locally through Gmail SMTP; production provider, sender domain and runtime profile remain Feature 16.

## Remaining gates
D1 route/role/signed-token coverage; wrong-instance, non-session, untrusted-party live fixtures production gates. D2 ambiguous/unverified recipient and full sanitized HTTP response evidence. D3 map 13 manual checks, pending/retry and Viewer mutation paths; focused 429/stale callback tests passed. D4 full two-account lifecycle, direct API denial, stale-state clearing/revalidation/unrelated-user isolation. D5 93 prior focused Jest tests and lint/typechecks/builds passed; refresh affected checks after subsequent changes. D6 collaborator Viewer hydration, owner/unrelated-user browser checks, network/no-diagram-write, physical touch. Owner empty and five synthetic collaborator responsive layouts 1440/768/390 passed with reported scrolling; visual review accepted as layout-only, not real five-person lifecycle. Editor direct URL/reload/hard reload passed; original black screen unconfirmed; loading/import fallback improved, 28 tests passed; offline Retry restored canvas. Clerk DNS warnings observed, not root-caused.

## Reliability and final review
Producer ack-loss scoped proof for both publishers; consumer legitimate offset gaps, replay and fencing scoped proof. Integrated broker outage: grant committed while Kafka paused, delivery after recovery; original consumer exit trigger unknown. Same-process transient recovery verified (10 unit + 2 integration), SIGTERM clean; injected commit fault before broker commit, lost acknowledgement after successful consumer commit untested. Production process supervision, TLS/private networking, shared limiter, Linux native packaging, replication durability and retention recheck remain open. Review reported Prisma dependency advisories (deepmerge-ts, effect, mysql2; verify current audit before changes), exact staged diff and secrets; no blind audit fix. No commit/push without approval. Prior estimated progress 97% was subjective, not a measured completion score.
