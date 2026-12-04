# 13.07 Stage C — integrated isolated lifecycle (sanitized)

2026-12-04, agent-run. Built services from this branch: Project Service `:3911` (`archloom_test` / `archloom_project_test`), Diagram Service `:3913` (`archloom_diagrams_test` / `archloom_diagrams_test`), deletion worker (`archloom_diagrams_cleanup_test`), lifecycle publisher, Next.js production build `:3000`; disposable topic `archloom-test-1307-e2e-bb584a` (3 partitions), new group initialized once with explicit `earliest`. The three live database identities were verified with `current_database(), current_user` before any write. Migration `20261204120000_lifecycle_local_environment` was applied to `archloom_test` only (checksum `7af9cade…3e5e`; grants stay `INSERT,SELECT,UPDATE`). Identities: Clerk development test accounts, `pk_test_`. Browser: `chrome-devtools` MCP (isolated profile).

## Owner lifecycle (new synthetic project `5fa81c21…`)

| Step | Observed | Result |
|---|---|---|
| Create, load | empty diagram, Save disabled | PASS |
| Edit + manual Save | server revision 1, 1 node, "Saved" | PASS |
| Edit, autosave | revision 2, 2 nodes, "Saved automatically" | PASS |
| Refresh | 2 nodes reloaded | PASS |
| Switch to another project and back | other project's own (empty) diagram; 2 nodes on return | PASS |
| Checkpoint V1 | "Version created", revision 2 | PASS |
| Edit, autosave, preview V1 | server stays revision 3 / 3 nodes; canvas read-only with 2 | PASS |
| Restore V1 | revision 4, 2 nodes | PASS |
| SIGTERM of all five processes, restart | worker `DIAGRAM_DELETION_WORKER_STOPPED`; same group resumes; 2 nodes after reload | PASS |
| Delete project (existing dialog) | diagram and versions answer 404 `PROJECT_NOT_FOUND` | PASS |
| Cleanup | outbox `PUBLISHED`, attempt 1; worker `DELETED` diagrams 1, versions 1, receipts 4; Project, Diagram, version and receipt rows 0; tombstone provenance `KAFKA`; group lag 0 | PASS |

## Authorization and concurrency (project `072f98b1…`, direct API with each signed-in session)

Editor and Viewer grants were synthetic rows inserted into the verified isolated `archloom_test`: the invite endpoint needs the Redis limiter, which the isolated profile leaves off, and answered 503 `RATE_LIMIT_UNAVAILABLE` (fail closed). Downgrade and revocation went through the real endpoints.

| Identity | Load | Versions | Save | Checkpoint |
|---|---|---|---|---|
| Owner | 200 | 200 | 200 | 201 |
| Editor | 200 | 200 | 200 | 201 |
| Viewer | 200 | 200 | 403 | 403 |
| Outsider | 404 | 404 | 404 | 404 |
| Editor after downgrade (200) | 200 | 200 | 403 | 403 |
| Viewer after revocation (204) | 404 | 404 | 404 | 404 |

No session: 401. No refused response carried diagram content. Concurrency: stale expected revision 409 `REVISION_CONFLICT`; a new save 200 revision 5; the identical retry 200 revision 5; server revision 5.
