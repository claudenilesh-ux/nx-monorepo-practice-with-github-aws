# E9 — Member removal removes that member's private chat: implementation and migration requirements

- Status: **PREPARED, not executed.** No migration has been written or applied. The design source is `docs/context/feature-specs/v2.03-magic-canvas/05b-member-removal-cleanup.spec.md` (DEFERRED 2026-12-08). This file records what changed since then and the exact work, for one consolidated approval.
- Developer direction (2026-12-09): E9 is mandatory before the shared-project creator beta. D-11 is approved as a design direction. Keep existing chat rows. Review grant lifecycle compatibility. The migration needs separate approval.
- Base: `feature/magic-canvas-integration` @ `d938b3a`.

## 1. Facts (verified at `d938b3a`)

| Fact | Where |
|---|---|
| Removal hard-deletes the collaborator row, publishes no event and cleans nothing downstream | `apps/express-api/src/app/projects/projects.service.ts:195-201` (`revokeProjectAccess`) |
| A grant is the `ProjectCollaborator.id` (UUID, `createdAt`). `@@unique([projectId, userId])`; re-invite = a new row and a new ID; a role change (PATCH) keeps the ID | `apps/express-api/prisma/schema.prisma` (model `ProjectCollaborator`) |
| The lifecycle outbox only allows `PROJECT_DELETED`, with a unique `projectId` | migration `20261204100000_project_lifecycle_outbox` (express-api) |
| Private chat = `Board` row with `scope = <Clerk userId>`; primary key `(projectId, scope)`; receipts `BoardSaveOperation` FK on `(projectId, scope)` | `apps/diagram-service/prisma/schema.prisma` (`Board @@id([projectId, scope])`, `BoardSaveOperation`); `board-routes.ts:22,44` |
| The access answer has no grant: `AccessOutcome = {outcome:'ALLOWED', role} | …`; wire 200 body has exactly 5 keys | `libs/service-auth/src/access-client.ts:4`; `apps/express-api/src/app/projects/diagram-access.ts:46-47` |
| `PROJECT_TABLES` lists `BoardSaveOperation` and `Board`. An unknown table stops the worker (`assertKnownProjectTables`) | `apps/diagram-service/src/project-tables.ts:9-11,38` |
| `BoardGrantRemoval` does not exist yet (it is 05b's proposed tombstone) | not found in the tree |
| Creator-first keeps chat project-scoped and private (D-5). Stories are shared project content and are not affected by member removal | C0 assessment D-5, D-6 |

## 2. Changes since 05b (compatibility review)

1. **The `Board` primary key must change.** 05b keys chat by `(projectId, scope, grantId)`. With today's `@@id([projectId, scope])`, a re-invited user (same `scope`, new grant) cannot get a new row while the old one exists. The migration must:
   - replace the primary key with a unique index `(projectId, scope, grantId) NULLS NOT DISTINCT` (PostgreSQL 17), with a surrogate primary key;
   - move the `BoardSaveOperation` FK and its unique `(projectId, scope, revision)` to include `grantId`.
2. **Existing rows are kept (Q3 = keep).** They have `grantId NULL`. Under 05b's read rule, a *current* collaborator reading with grant X would no longer see their own pre-E9 history. That changes behaviour, which "preserve existing chat rows" should not do. Options:

   | Option | Behaviour | Risk |
   |---|---|---|
   | **A. Lazy claim** (recommended) | On a chat read or write, if no row `(project, user, grantX)` exists but a legacy row `(project, user, NULL)` does, and the live access answer proves grant X, the row is claimed (`grantId = X`) in the same transaction, under the project lock and tombstone check | A member removed *before* E9 and re-invited also reclaims the old chat. That is exactly today's behaviour, so nothing gets worse |
   | B. No claim | Legacy collaborator rows become invisible and are kept as owner-less history | Current members lose visible history |
   | C. Claim only if row `updatedAt ≥ grant createdAt` | Like A, but excludes rows older than the current grant | Needs `grantCreatedAt` in the access answer as well; more contract surface |

   The owner has no grant (`NULL`), so the owner's existing row keeps matching with no claim.
3. **Browser-local private state.**
   - On `ACCESS_LOST` (403/404) for a project, the client clears that project's local canvas draft and chat cache for that user.
   - On sign-out, it clears all of the user's keys (assessment S8).
   - Without this, a removed member's device keeps a local copy.
4. **Creator-first artefacts.**
   - Export is client-side and stores nothing on the server today (D-13), so there is nothing to clean.
   - Any future server-held media (narration audio, exports) must join `PROJECT_TABLES` and the removal/deletion paths before it ships.
5. **Tutor-service** reads no chat (the client sends the request body), so `grantId` is needed by the diagram chat routes only. Adding it to the shared access answer must not break tutor-service; its strict parser is updated in the same change.

## 3. Implementation work (one unit, STRICT)

| # | Service | Work |
|---|---|---|
| W1 | express-api | `revokeProjectAccess` in one transaction on the proven live identity: delete the collaborator and insert a `ProjectLifecycleOutbox` row `PROJECT_MEMBER_REMOVED` v1 `{eventId, eventType, schemaVersion:1, projectId, grantId, occurredAt}`, with no user data. 503 `LIFECYCLE_CAPTURE_REQUIRED` when capture is required but unavailable (the same rule as `deleteProject`). |
| W2 | express-api + `libs/service-auth` | The access answer adds `grantId` (collaborator ID, or `null` for the owner). Strict parsing accepts the 6-key body; the deploy order below avoids a mixed window. |
| W3 | libs | Event schema + validator beside `PROJECT_DELETED` in `libs/diagram-access/src/project-lifecycle.ts` (exact keys, lowercase UUIDs, 16 KiB cap). |
| W4 | express-api | The lifecycle publisher publishes both types to the same topic, key = `projectId` (per-project order with `PROJECT_DELETED`). |
| W5 | diagram-service | Chat routes use `(projectId, scope=userId, grantId)` from the access answer, with the lazy claim (if E9-Q3 = A). They refuse a write when a `BoardGrantRemoval` row exists for `(projectId, grantId)`. |
| W6 | diagram-service | The deletion worker handles `PROJECT_MEMBER_REMOVED`. In one transaction under the project lock: insert `BoardGrantRemoval` (idempotent on PK), then delete that grant's `BoardSaveOperation` and `Board` rows only (never `scope='project'`). Duplicates and late or out-of-order events are no-ops; after `PROJECT_DELETED` the tombstone makes it a no-op. Offset is committed only after commit. |
| W7 | diagram-service | `BoardGrantRemoval` in `PROJECT_TABLES` (removed by `PROJECT_DELETED` cleanup and reconciliation). |
| W8 | next-app | Clear per-project local draft and chat on `ACCESS_LOST`; clear all of the user's keys on sign-out. |

## 4. Migrations (separate approval; test DB first, then dev)

| Database | Migration | Notes |
|---|---|---|
| express-api | Widen the `ProjectLifecycleOutbox.eventType` CHECK to both types; payload CHECK per type; replace the unique `projectId` index with a partial unique index `WHERE eventType = 'PROJECT_DELETED'` | Immutability trigger and grants unchanged |
| diagram-service | `Board.grantId UUID NULL`, `BoardSaveOperation.grantId UUID NULL`; CHECK `scope='project' ⇒ grantId IS NULL`; key change of §2.1; new FK; table `BoardGrantRemoval(projectId, grantId, eventId, removedAt)` PK `(projectId, grantId)`; grants per role | **No row deleted**; existing rows keep `grantId NULL` |
| Data | none (lazy claim) | Rows of members removed before E9 stay until a separate, backed-up deletion approval |

**Deploy order:**
1. Both migrations.
2. express-api (6-key answer + capture) and the worker.
3. diagram-service routes.
4. next-app.

**Rollback before the first `PROJECT_MEMBER_REMOVED` row:** revert code. The key change has a down migration that is valid while no `(project, scope)` holds two rows.

## 5. Acceptance (disposable DB plus local stack; no dev data change without approval)

| ID | Test |
|---|---|
| E9-1 | Remove a collaborator: only their chat and receipts go; shared board, stories, other chats and versions are byte-identical |
| E9-2 | Duplicate, delayed and out-of-order events; removal after project deletion; a malformed event goes to quarantine |
| E9-3 | An in-flight chat write after removal is refused and cannot recreate the row |
| E9-4 | Re-invite after E9 starts with an empty chat; a delayed old removal never deletes the new grant's chat |
| E9-5 | A current collaborator still sees their pre-E9 chat (lazy claim); the owner's row is unaffected |
| E9-6 | The worker runs with `BoardGrantRemoval` present (`assertKnownProjectTables`); project deletion removes it |
| E9-7 | Browser: the removed member's next request → access lost, local draft and chat cleared (Clerk test accounts Owner + Editor) |
| E9-8 | Capture unavailable → 503 `LIFECYCLE_CAPTURE_REQUIRED`, collaborator not deleted |

## 6. Decisions for approval

| ID | Decision | Recommendation |
|---|---|---|
| E9-Q1 | Reuse the lifecycle topic and deletion worker | Approve (unchanged from 05b) |
| E9-Q2 | `grantId` in the internal access answer (6-key body) | Approve |
| E9-Q3 | Existing rows: keep, with lazy claim (A) / no claim (B) / age-checked claim (C) | A |
| E9-Q4 | `Board` key change to `(projectId, scope, grantId)` | Approve (required for re-invite) |
| E9-Q5 | Client clears local private state on access loss and sign-out | Approve |
| E9-Q6 | Migration approval: test DB now, dev after E9-1..E9-8 pass | Developer's call |
