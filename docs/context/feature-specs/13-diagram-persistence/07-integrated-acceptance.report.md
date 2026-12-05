# Implementation report — Integrated Acceptance and Local Activation Readiness

- Feature ID / execution unit: 13.07
- Spec path: `docs/context/feature-specs/13-diagram-persistence/07-integrated-acceptance.spec.md`
- Approved spec commit SHA: `06d07b97b0607ac1ca86de3f512b2b1cbb76807b` (blob `62a52f55beb487a7c28405c0e97d5d7bcfd0031a`)
- Integration branch: `dev`; feature branch `feature/diagram-integrated-acceptance`
- Implementation status: IMPLEMENTED, locally verified; hosted CI, Codex review and correction accounting are recorded in the PR
- Acceptance: ACCEPTED, scoped functional and visual (developer, 2026-12-04), see Developer acceptance. Ordinary local activation: EXECUTED 2026-12-04/05 under separate authorization, D18 invitation UI PASS in mock mode; ACCEPTED (developer, 2026-12-05), see Final operational acceptance. Features 13.01–13.07 completed and accepted.

## TASK ANALYSIS (task-policy.mjs analyze, before the first edit)

Complexity HIGH, engineering risk HIGH, pipeline **STRICT** (history interception in the persistence controller, fail-closed activation across two services, deletion capture, cross-service acceptance).

## Actual result

- Browser Back/Forward: a Navigation API guard cancels an unsafe same-document traversal and reuses the existing departure controller and discard dialog. No history entry is added, no draft is persisted. The exact boundary is under Back/Forward protection boundary.
- Ordinary local profile, off by default: `local-development` persistence mode, signing identities, lifecycle binding and cleanup role; launcher flag `--local --diagram-persistence` with a read-only preflight; once the local lifecycle migration is installed, uncaptured deletion is refused.
- One additive Project migration (`20261204120000_lifecycle_local_environment`, developer-approved), applied to `archloom_test` only. Nothing was executed on ordinary development databases or Kafka.

## Back/Forward protection boundary

The guard asks only when all of these hold: the browser exposes `window.navigation`, the navigation is a `traverse`, the browser marks it cancelable, the destination path differs from the current one, and the workspace holds something unsafe to lose.

| Case | What happens |
|---|---|
| Supported and cancelable traversal (verified in Chrome 158 only; other browsers NOT RUN) | Stay here / Leave and discard |
| Browser without `window.navigation` | No question. A same-document Back/Forward drops unsaved edits, as before 13.07; `beforeunload` does not fire for it |
| Traversal the browser marks non-cancelable | No question; the traversal proceeds and unsaved edits are dropped |
| Cross-document traversal, reload, tab close, address-bar navigation | Native `beforeunload` prompt only, subject to the browser's own rules for showing it |
| Traversal that keeps the same path | No question; the workspace is not left |

In the unprotected cases no draft is stored in the browser; the server keeps the last confirmed revision, and a save already in flight may or may not commit. No workaround for these cases is implemented: it would need history rewriting or draft storage, both outside the approved scope.

## Consolidated evidence matrix (R1)

| Unit | Accepted revision / PR | Evidence and its kind | Applicability to this branch |
|---|---|---|---|
| 13.01 foundation | PR #16, `1bc39dc` | agent tests 71/71, independent source review, developer acceptance | unchanged; Diagram suite rerun |
| 13.02 authorization | PR #18, `5c53010` | agent tests with database, independent source review, developer acceptance | key/profile check changed: rerun with database plus new browser matrix |
| 13.03 persistence API | PR #20, `2c1712d` | agent tests, genuine Clerk matrix, independent review, developer acceptance | store and routes unchanged; rerun with database |
| 13.04 manual Save | PR #22, `7b5d631` | agent tests, browser, independent review, developer acceptance (A1: Back/Forward loss) | A1 resolved here; origin binding changed and retested |
| 13.05 autosave | PR #36, `24d90e4` | agent tests, hosted CI run 47292018356, Codex clean, developer acceptance | controller unchanged; fault-injection evidence reused |
| 13.06 history, deletion | PR #41, merge `1af9569` | agent tests, real Kafka scenarios, browser, CI and Codex in PR; acceptance recorded in docs PR #42 | worker/publisher changed only in environment binding: suites rerun, lifecycle rerun; outage, rebalance, retention-gap and replay evidence and History viewport captures reused |

Not independently verified for 13.01–13.04: hosted CI (none existed); those counts are agent-reported.

## Definition of Done

| ID | Evidence | Status |
|---|---|---|
| D1 | Matrix above | PASS |
| D2 | `editor-persistence.spec` / `editor-history.spec` 13.07 blocks; browser steps 1–2, 8 | PASS (checkpoint/restore pending and conflict: controller tests only) |
| D3 | Browser steps 3, 9, 14 | PASS |
| D4 | Browser steps 6, 15 | PASS |
| D5 | Browser steps 4, 5, 7, 10–13; tests | PASS in Chrome 158; other browsers NOT RUN |
| D6, D7, D11, D12 | `07-evidence/integrated-lifecycle.md` | PASS |
| D8 | Integrated role matrix (API with genuine sessions; Editor/Viewer grants synthetic); 13.06 D7 UI evidence reused | PASS |
| D9 | Downgrade, revocation, sign-out during a protected draft; account-switch tests reused | PASS |
| D10 | Stale 409, exact retry; unknown outcome in browser step 1; 13.05 evidence | PASS |
| D13 | Reused 13.06 `kafka-e2e.md`; DB tests rerun | PASS (reused) |
| D14, D15 | `activation.spec`, `diagram-access.spec`, `diagram-api.spec`, `lifecycle-publisher.spec`, launcher tests (fixtures) | PASS; real ordinary activation executed later, see Ordinary local activation |
| D16 | `lifecycle-guard.spec`, `projects.service.spec`, launcher ordering test | PASS |
| D17 | Runbook below; read-only current-state check | PASS |
| D18 | Full suites; browser create, switch, delete; invite service path with the real local Redis limiter 3/3 (`lookup-limit.integration`, database stubbed); invite UI on the isolated stack NOT RUN; invitation UI verified during ordinary activation in mock email mode | PASS (accepted 2026-12-05), see Ordinary local activation |
| D19 | See Verification; hosted gitleaks secret scan passed at `7722ba3`; local gitleaks NOT RUN (not installed) | PASS, secret scan hosted only |
| D20 | Hosted CI and native Codex review at `7722ba3`; the head reconciled with `dev` is recorded in PR #43 | PASS at `7722ba3` |
| D21 | This report, tracker, index | PASS |
| V1–V3 | Existing dialog and contracts; 1440×900, 768×1024, 390×844 | PASS |
| V4 | Escape/focus and overflow at tablet and mobile | PASS |
| V5 | Save, autosave, History in the integrated run; 13.05/13.06 captures reused | PASS |
| V6 | Developer scoped acceptance 2026-12-04, conditional on a final navigation smoke test; that test passed | PASS |

## Verification

- Unit: next-app 308/308; Project Service 201 passed, 46 skipped; launcher 14/14. One next-app and one Redis-client test failed once while four projects ran in parallel; both suites passed on sequential rerun.
- With isolated database: Diagram Service 423/423; Project Service 226 passed, 21 separately gated suites skipped.
- Lint and typecheck: 0 errors (one existing warning). Builds including both Project workers: pass. Diagram Prisma schema valid. `git diff --check` clean.
- Secrets: pattern scan of changed files clean; gitleaks runs in hosted CI.

## Sharing invite evidence (D18)

The isolated test profile never enables Redis (`loadRedisConfig` returns nothing outside the local profile), so the invite limiter fails closed with 503 `RATE_LIMIT_UNAVAILABLE` there. Running the invite UI would need either that safeguard changed or writes to the ordinary database; neither was done. 13.07 changes no sharing route, sharing UI or limiter code (in `projects.service.ts` only deletion changed). Evidence available: sharing unit and route tests, and the invite service path against the real local Redis with a stubbed database. Editor and Viewer grants in the integrated run were inserted synthetically into `archloom_test`. Developer decision 2026-12-04: invitation UI verification stays pending until controlled ordinary local activation in mock email mode.

## Known limitations

- Back/Forward protection is limited as described under Back/Forward protection boundary; verified in Chrome only (accepted for V1).
- A failed confirmed traversal also logs `Uncaught (in promise) InvalidStateError` to the console; recovery works.
- The ordinary local preflight and launcher path were verified with fixtures only at 13.07 merge; the real run is recorded under Ordinary local activation.
- Retained synthetic data stays; no historical orphan cleanup.

## Activation runbook (R9, R10) — executed 2026-12-04, see Ordinary local activation

Every step below changes ordinary local-development state and needs explicit developer authorization first. Local loopback only; never a cloud or production target. No reset, volume removal, password change of an existing role, broad grant or automatic rollback.

### Current state (read-only check, 2026-12-04)

| Target | State |
|---|---|
| `archloom` | 5 Project migrations applied; checksums equal the files below; both lifecycle migrations pending |
| `archloom_diagrams` | no `_prisma_migrations`, no tables; both Diagram migrations pending |
| Roles | `archloom_project_dev` and `archloom_diagrams_dev` exist; `archloom_diagrams_cleanup_dev` does not |
| Kafka | `archloom-local-project-lifecycle` and group `archloom-local-diagram-deletion` do not exist |

### Migration sequence and checksums (SHA-256 of `migration.sql`)

| Order | Database | Migration | Checksum |
|---|---|---|---|
| 1 | `archloom_diagrams` | `20261202180000_diagram_persistence` | `89bd3d92fc57e5dce5f746e5dffb2451e14e99655b860a3d080cef0fb9d13f0a` |
| 2 | `archloom_diagrams` | `20261204100000_version_history_deletion` | `371f9f6b058f1f3c69072d69dbfe9194834eea025349e936c41d27840dca4bad` |
| 3 | `archloom` | `20261204100000_project_lifecycle_outbox` | `fe034544b52503b4253c4372c02cd177159c6a1ebc24739ff0c87279624448b4` |
| 4 | `archloom` | `20261204120000_lifecycle_local_environment` | `7af9cade4d590abcb856d7204a992b226e3f4ba53a959bfc7ea001bd5e9f3c5e` |

Recompute with `shasum -a 256` before executing and compare with `_prisma_migrations.checksum` afterwards. Migration 4 only widens the outbox `environment` check to `isolated-test` and `local-development`.

Deletion capture starts to be enforced at migration 4: from then on an ordinary local `DELETE` of a project without `--diagram-persistence` answers 503 `LIFECYCLE_CAPTURE_REQUIRED`. Apply migration 4 last, when steps 1–6 below can be finished in the same session.

### Procedure

1. **Stop** the launcher (`npm run archloom:stop`), then start only `postgres` and `kafka` (`npm run archloom:start -- postgres`, `-- kafka`).
2. **Back up** to a private directory outside the repository (`umask 077`):
   `docker exec nx-learning-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" -Fc -d archloom' > <dir>/archloom.dump`, and the same for `archloom_diagrams`. Verify: non-zero size, `pg_restore --list` succeeds, and a restore of `archloom.dump` into a new scratch database gives the same `Project` row count. Keep the dumps until acceptance.
3. **Provision** (administrator psql, SQL through stdin, password from `openssl rand -hex 24`, never in shell history):
   ```sql
   CREATE ROLE archloom_diagrams_cleanup_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '<generated>';
   GRANT CONNECT ON DATABASE archloom_diagrams TO archloom_diagrams_cleanup_dev;
   \connect archloom_diagrams
   GRANT USAGE ON SCHEMA public TO archloom_diagrams_cleanup_dev;
   ```
4. **Migrate**, with the administrator URL supplied privately in the process environment:
   - Diagram: `DIAGRAM_MIGRATION_TARGET=archloom_diagrams DIAGRAM_MIGRATION_URL=<admin url> npx prisma migrate deploy --config apps/diagram-service/prisma.config.ts`, then `apps/diagram-service/prisma/runtime-grants-dev.sql` in an administrator psql session on `archloom_diagrams`.
   - Project: `ARCHLOOM_DATABASE_PROFILE=local PROJECT_MIGRATION_URL=<admin url> npx prisma migrate deploy --config prisma.config.ts`, then `apps/express-api/prisma/lifecycle-grants-dev.sql` on `archloom`.
   Both grant files refuse any other database.
5. **Kafka**: create `archloom-local-project-lifecycle` (1 partition, replication 1, `retention.ms=-1`, delete cleanup). Never auto-created.
6. **Configuration** (ignored files, mode 600):
   - Generate a Diagram-only RSA pair (2048 bits or more). `apps/diagram-service/.env.local`: `DIAGRAM_SIGNING_KEY_ID=local-development-<name>`, `DIAGRAM_SIGNING_KEY`, `DIAGRAM_ACCESS_URL=http://[::1]:3001/internal/v1/diagram-access/resolve`, `DIAGRAM_CORS_ORIGIN=http://localhost:3000`, Clerk development keys of the same instance as the Project Service.
   - `apps/diagram-service/.env.cleanup.local`: `DIAGRAM_CLEANUP_DATABASE_URL` for `archloom_diagrams_cleanup_dev`.
   - `apps/express-api/.env.local`: `DIAGRAM_SERVICE_PUBLIC_KEYS={"local-development-<name>":"<public PEM>"}`, and only `local-development-` IDs. If cloud mode is used, set `DIAGRAM_SERVICE_PUBLIC_KEYS=` in `.env.cloud`.
7. **Initialize the consumer group once** (empty topic, new group): build, then run `node dist/apps/diagram-service/src/deletion-worker.js` with `DIAGRAM_DELETION_WORKER=local-development`, `DIAGRAM_CLEANUP_DATABASE_URL`, `DIAGRAM_DELETION_TOPIC=archloom-local-project-lifecycle`, `DIAGRAM_DELETION_GROUP=archloom-local-diagram-deletion`, `KAFKA_BROKERS=127.0.0.1:9092`, `DIAGRAM_DELETION_INITIALIZE_GROUP=earliest`; wait for `DIAGRAM_DELETION_WORKER_READY`, stop with Ctrl+C. The launcher never passes the initialize flag.
8. **Start** `npm run dev:archloom -- --local --diagram-persistence`.

### Startup order and readiness

Preflight (read-only: configuration, signing pair, three live database identities, effective privilege boundary of each role (required privileges, nothing beyond the grant script, no administrative attribute, role membership, ownership or CREATE; the Project role's table bound covers only the lifecycle outbox), lifecycle migration, topics) → builds → Project Service with deletion capture, Next.js, notification processes → deletion worker → on `DIAGRAM_DELETION_WORKER_READY` the lifecycle publisher and the Diagram Service. A preflight failure starts no application; any process exiting stops the whole launcher.

### Stopping, disabling, restarting

- Stop: `npm run archloom:stop` or Ctrl+C. Unpublished events stay in the outbox; the group offset stays committed; both resume on the next start.
- Disabling persistence (starting without the flag) hides the diagram features but never silently disables capture: after migration 4 project deletion answers 503 until the launcher runs with the flag again. Do not reverse migration 4 while any stored diagram exists.
- Rollback is manual and only on request, from the step 2 dumps.

### Failure handling and operator indicators

| Indicator | Meaning | Action |
|---|---|---|
| `Diagram persistence preflight: …` | configuration, identity, grant or migration mismatch | fix the named item; nothing was started |
| `PROJECT_LIFECYCLE_BACKLOG` with growing `count` / `oldestAgeSeconds` | Kafka or publisher unavailable; deletions are recorded, cleanup is late | restore Kafka; events publish on their own |
| `PROJECT_LIFECYCLE_POLL_FAILED` | publisher cannot read or update the outbox | check `archloom` and grants |
| `DIAGRAM_DELETION_WORKER_FAILED` (retrying) | transient database or broker error; offset not committed | restore the dependency |
| `DIAGRAM_DELETION_WORKER_EXIT` with `RETENTION_GAP`, `MISSING_GROUP_OFFSETS`, `GROUP_OFFSET_OUT_OF_RANGE` | events may be lost to the consumer | keep stopped; replay retained events with `PROJECT_LIFECYCLE_REPLAY_SINCE`, see 13.06 runbook |
| `DIAGRAM_DELETION_QUARANTINED` | invalid or conflicting record, nothing deleted | inspect `DiagramDeletionQuarantine` |

A deleted project is inaccessible at once (Project Service authorization), whether or not cleanup has run. `GET /health` on 3003 reports the Diagram database.

### Activation acceptance checklist (to run after authorization)

1. Checksums and `_prisma_migrations` match; catalog grants equal the two grant files; API role has no `DELETE` on `Diagram` or `DiagramVersion`.
2. Launcher starts with the flag; without the flag no diagram request is made and project CRUD works (before migration 4) or deletion answers 503 (after).
3. Create → save → autosave → refresh → checkpoint → preview → restore → restart → delete a new throwaway project; outbox row `PUBLISHED`, one tombstone, zero diagram rows, group lag 0.
4. Stop Kafka, delete a second throwaway project (succeeds, backlog 1), start Kafka, cleanup completes.
5. A `isolated-test-` key or the test database in any of the local files stops the launcher.

## Review and correction accounting

Initial revision `0a75f68da8486145a5f34fb7f7ec66c0c4a4feee`: hosted CI run 47350850050 passed (secret scan, quality checks, gate); native Codex review raised 2 findings. This closes the secret-scan part of D19; later revisions are recorded in PR #43.

Correction round 1 of 3:

- P1: a `local-development` role lookup now answers 503 unless this Project Service captures deletions (`PROJECT_LIFECYCLE_OUTBOX_ENABLED`, `ARCHLOOM_LIFECYCLE_MODE`) and the local lifecycle migration is installed, however the services were started. Checked per lookup, not at startup, so the ordinary local stack still starts with the public key configured.
- P2: the launcher preflight also requires the column `UPDATE` grants on `Diagram` and the cleanup role's `SELECT` on all five tables.

Verification: Project Service 202 passed, 46 skipped; `diagram-access` and lifecycle suites with the isolated database 105/105; launcher 14/14 including both new refusals; typecheck and lint clean.

Correction round 2 of 3 (developer's final independent review follow-up, reviewed head `b98f9c3bb0b7fa71624441560b9e5d518edecb47`):

- G1, confirmed defect, fixed: a late rejection of an earlier confirmed traversal ran `rejoin` against the latest render and could revive a workspace the user had since left again, while that newer navigation was pending. `abandon` now returns an undo bound to its own departure (it still applies after a role change). Regression tests in `editor-persistence.spec` (fails on `b98f9c3`) and `use-diagram.spec`. Reproduced with a controlled promise; a late rejection was not provoked in a real browser, and the browser steps were not rerun for this change.
- G2, documented limitation: Back/Forward protection boundary above. No code change.
- G3, confirmed gap, fixed: the preflight did not bound the cleanup role and checked no role attribute, membership or ownership. It now rejects any of those for all three roles, any public-schema table privilege beyond the grant script for both Diagram roles (including column grants), and `DELETE`, `TRUNCATE`, `REFERENCES` or `TRIGGER` on the lifecycle outbox for the Project role. The preflight SQL was run against the local Postgres: no finding for the three isolated test roles; a `TRUNCATE` grant, an extra column `UPDATE` grant and a role membership were each detected inside rolled-back transactions on the test database; the two existing ordinary roles show no attribute, membership or ownership finding (read-only). The full ordinary preflight remains NOT RUN.

Verification: next-app 310/310; launcher 14/14; typecheck and lint on changed app files clean; Next build pass; `git diff --check` clean. Under very high machine load from unrelated builds, launcher tests with fixed 10 s waits failed (1, then 5) and passed on rerun. Lint of `tools/dev-archloom.test.cjs` reports 2 existing `no-useless-escape` errors on an unchanged line. Express and Diagram sources are unchanged in this round.

Round 2 head `d178f4ba4882f4d73f18df3efa55b774f0f0cf50`: hosted CI run 47360889783 passed (secret scan, quality checks, gate); native Codex review raised 1 P2.

Correction round 3 of 3:

- P2, confirmed: ownership was inferred from `CREATE`, so a role owning the database or `public` with its own `CREATE` revoked passed. The preflight now rejects any owner dependency of the role (`pg_shdepend`: database, schema, relation, function, type). Detected on the test database for database and schema ownership with `CREATE` revoked, inside rolled-back transactions; the isolated roles and, read-only, the two existing ordinary roles hold none.

Verification: launcher 14/14; `git diff --check` clean. Later results are recorded in PR #43.

## Developer acceptance (2026-12-04)

- Scoped Feature 13.07 functional and visual acceptance approved, subject to a focused final navigation smoke test after the G1 correction. The smoke test passed (`07-evidence/browser-back-forward.md`, final smoke test), at reviewed head `7722ba3d2a7051a6fe50abeb4e88e2705fb6e142`.
- The documented Navigation API and Chrome-only verification limitations are accepted for V1.
- D18 invitation UI verification remains pending until controlled ordinary local activation in mock email mode.
- Not authorized: ordinary database migrations, grants, topic provisioning, persistence activation, Feature 13A.
- Observed in the smoke test, non-blocking, not changed (3 of 3 correction rounds used): when a confirmed traversal fails, the browser's second promise (`finished`) is left unhandled and logs `Uncaught (in promise) InvalidStateError` to the console. The editor handles `committed` and recovers.

## Ordinary local activation (2026-12-04 to 2026-12-05)

Run from `dev` at `8badff6504905be963cf6d28968b7fe15c290c96` (application code identical to `86125e3`). Local loopback only; mock email; no cloud target; no source change.

### Provisioning

| Step | Result |
|---|---|
| Backups | PASS: `~/.archloom/backups/20261204-pre-1307-activation/` (private, outside the repository). `archloom.dump` SHA-256 `47add2422d94ed60c43982ead0b2e3578d88473b953244a20b810e46bf6a162c`, scratch restore matched; `archloom_diagrams.dump` `bc5b553893d8ac85ff3f7e40c948a3f145063ec4f867d06975b2411116d8890d` (no tables). Prior private configs copied alongside. Retained |
| Migrations | PASS: four applied in order; `_prisma_migrations` checksums equal the table above |
| Roles and grants | PASS: `archloom_diagrams_cleanup_dev` created without administrative attributes, membership or ownership; both grant files applied; no `DELETE` on `Diagram`/`DiagramVersion` for the API role |
| Signing identity | New Diagram-only RSA pair with a `local-development-` ID; the previous `diagram-local-` ID was replaced; access URL changed to `[::1]`. Ignored files, mode 600 |
| Kafka | PASS: `archloom-local-project-lifecycle` (1 partition, replication 1, `retention.ms=-1`, delete); group `archloom-local-diagram-deletion` initialized once on the empty topic |
| Launch | PASS: preflight, then deletion worker ready before publisher and Diagram Service |

### Acceptance (synthetic throwaway projects only)

| Check | Evidence | Status |
|---|---|---|
| Create, edit, manual save | `PUT` 200 about 0.8 s after the edit, before the 1.5 s autosave | PASS |
| Autosave, refresh, service restart | saved without a click; diagram intact after relaunch | PASS |
| Switch, Back/Forward, unsaved guard | each project showed only its own nodes; Back held the URL, Stay here kept and saved the edit | PASS |
| Checkpoint, preview, restore | V1 at revision 3; read-only preview; restore gave revision 5 and kept V1 | PASS |
| Non-member access | Project, diagram and versions 404 `PROJECT_NOT_FOUND`, no content | PASS |
| D18 invitation UI (mock) | 201, collaborator listed, outbox `PUBLISHED`, job `SENT` / `MOCK_ACCEPTED` ([screenshot](07-evidence/activation-share-invite.png)). First lookup after a Redis start answered 503 `RATE_LIMIT_UNAVAILABLE` for the 60 s restart gate, as designed | PASS |
| Deletion cleanup | outbox `PUBLISHED`; no diagram, version or receipt rows; tombstone; lag 0 | PASS |
| Kafka unreachable | broker paused: deletion succeeded, event `PROCESSING`, diagram retained; after unpause published and cleaned | PASS |
| Capture without the flag | `DELETE` 503, project kept, no outbox row; no Diagram Service request | PASS |
| Fail-closed preflight | isolated key ID, test database, wrong cleanup role: each exit 1, no application started | PASS |

Final state: 6 pre-existing projects and 1 collaborator unchanged; 0 diagrams, 3 tombstones, 0 quarantined, group lag 0.

### Observations (non-blocking)

- A full Kafka stop, or laptop sleep, makes the notification consumer exit (`CONSUMER_FAILURE`); the launcher then stops the whole stack by design. Saved diagrams and recorded events survive; restart resumes. The outage test therefore used a paused broker. Future improvement: consumer reconnect.
- Run from a secondary worktree with `COMPOSE_PROJECT_NAME=nx-learning`. Without it Compose created a second project (`nx-learning-1307`: two never-started containers, one network, one empty volume `nx-learning-1307_postgres-data`). Left in place; removal needs authorization.
- A pre-13.07 Project Service from another worktree was running against `archloom` and was stopped, with developer approval, before migration. Any checkout without 13.07 deletes projects without capture; do not run one against `archloom`.

### Operational limitations

The limitations above (Known limitations, Developer acceptance) remain. In addition:

- Laptop sleep or a full Kafka shutdown can make a critical worker exit, and the coordinated launcher then stops the whole stack. Restart it. A paused broker and its recovery were verified; recovery from a full Kafka stop was NOT verified.
- After a Redis start, invitation lookups answer 503 `RATE_LIMIT_UNAVAILABLE` for the 60 s restart quarantine. Expected.
- Do not run an application checkout older than 13.07 against the migrated ordinary local Project database `archloom`: it deletes projects without lifecycle capture.

### Startup and shutdown

Run from the activated worktree `nx-learning-1307`, with Compose project identity `nx-learning`. Its ignored local configuration holds the activation settings.

- Start: `COMPOSE_PROJECT_NAME=nx-learning npm run dev:archloom -- --local --diagram-persistence`
- Status: `COMPOSE_PROJECT_NAME=nx-learning npm run archloom:status`
- Stop: `COMPOSE_PROJECT_NAME=nx-learning npm run archloom:stop`, or Ctrl+C

## Final operational acceptance (developer, 2026-12-05)

- Feature 13 ordinary local persistence activation and the runtime verification above are accepted, including D18 sharing invitation UI in mock email mode. The documented operational and browser limitations are accepted for V1.
- Features 13.01–13.07 completed and accepted. PR #43 merged into `dev` at `8badff6504905be963cf6d28968b7fe15c290c96`.
- Four approved migrations applied with matching checksums; runtime role provisioning and least privilege verified; Kafka topic and consumer group provisioned.
- Manual Save, autosave, refresh, restart, version history, preview and restore verified. Project deletion, durable outbox, Kafka cleanup and permanent tombstone verified.
- Kafka pause and recovery PASS (full Kafka-stop recovery not verified). Persistence-disabled deletion safeguard PASS. Invalid configuration refusal PASS.
- Notification delivery confirmed in mock mode; no real email sent.
- The existing six projects and one collaborator are unchanged. The three newly created throwaway projects were deleted through the intended lifecycle.
- No source changes during activation. Correction counter remains 3 of 3. Unit tests, lint and builds were not rerun for this operational task.
- Verified private backups and the leftover Compose resources are retained.
- Production and cloud activation remain out of scope.
