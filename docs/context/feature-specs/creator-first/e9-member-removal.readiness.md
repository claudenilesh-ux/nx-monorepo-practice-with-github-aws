# E9 — Member removal removes that member's private chat: implementation and migration requirements

- Status: **DECISIONS RECORDED 2026-12-09; implementation not started; migration not written or applied.** The design source is `docs/context/feature-specs/v2.03-magic-canvas/05b-member-removal-cleanup.spec.md` (DEFERRED 2026-12-08). This file records what changed since then, the developer's decisions, and the exact work.
- Developer direction (2026-12-09): E9 is **mandatory before the shared-project creator beta**. Keep existing chat rows. The migration needs separate approval (Q6: execution deferred).
- Base: `feature/magic-canvas-integration` @ `23994f6` (facts re-verified there).

## 0. Decisions (developer, 2026-12-09)

| ID | Decision | State |
|---|---|---|
| E9-Q1 | Reuse the lifecycle topic and deletion worker | **Approved** |
| E9-Q2 | `grantId` in the internal access answer (`libs/service-auth`) | **Approved** |
| E9-Q3 | Existing rows: **option B by default** — preserve rows, **no automatic lazy claim**. A new membership never reclaims old history. Any continuity migration must positively establish the grant | **Approved** |
| E9-Q4 | Grant-scoped chat storage; verify nullable-key, surrogate-key, receipt FK and Prisma compatibility first (§3) | **Approved, subject to §3** |
| E9-Q5 | Client clears local private state on access loss and on sign-out | **Approved** |
| E9-Q6 | Migration execution | **Deferred** (separate approval; test DB first) |
| — | Ordering guarantees for revocation, delayed lifecycle events and in-flight requests (§4). No claim of immediate cross-service revocation | Required |

## 1. Facts (verified at `23994f6`)

| Fact | Where |
|---|---|
| Removal hard-deletes the collaborator row, publishes no event and cleans nothing downstream | `apps/express-api/src/app/projects/projects.service.ts:195-201` (`revokeProjectAccess`) |
| A grant is the `ProjectCollaborator.id` (UUID). `@@unique([projectId, userId])`; re-invite = a new row and a new ID; a role change (PATCH) keeps the ID | `apps/express-api/prisma/schema.prisma` (`ProjectCollaborator`) |
| The owner has no collaborator row (role derived from `Project.ownerId`); no ownership-transfer path exists | `projects.service.ts:104-109` |
| The lifecycle outbox only allows `PROJECT_DELETED`, with a unique `projectId` | migration `20261204100000_project_lifecycle_outbox` (express-api) |
| Private chat = `Board` row, `scope = <Clerk userId>`; `@@id([projectId, scope])`; receipts `BoardSaveOperation` FK `(projectId, scope)` → `Board`, `@@unique([projectId, scope, revision])` | `apps/diagram-service/prisma/schema.prisma:87-114`; `board-routes.ts:56-63,87-98` |
| The access answer has no grant: `AccessOutcome = {outcome:'ALLOWED', role} \| …`; wire 200 body has exactly 5 keys | `libs/service-auth/src/access-client.ts:4`; `apps/express-api/src/app/projects/diagram-access.ts:46-47` |
| Access is asked **on every call**, never cached or retried, under one deadline | `libs/service-auth/src/access-client.ts:72-77`; guard `guards.ts:53-54` |
| Board PUT checks access, then saves in a separate step (two services, not atomic) | `apps/diagram-service/src/board-routes.ts:95-98` |
| `PROJECT_TABLES` lists `BoardSaveOperation` and `Board`; an unknown table stops the worker | `apps/diagram-service/src/project-tables.ts:9-11,38` |
| `BoardGrantRemoval` does not exist yet | not in the tree |
| Postgres is 17 (`compose.yaml:3`); Prisma 7.10.0 (`package.json`) | — |
| Browser-local private state: `archloom.v2.canvas:<user>:<project>` (+ `.memory`, `.chat` cache via the store), `archloom.v2.canvas-draft:<user>:<project>`, legacy `archloom.v2.board:<user>:<project>` | `canvas-workspace.tsx:26-27`; `canvas-sync.ts:11,33-34`; `tutor-workspace.tsx:17-18` |
| `pruneBoards(keep?)` removes those three prefixes for every user but `keep`; it runs on mount (account switch) and when the editor sees a signed-out state | `tutor-workspace.tsx:20-29`; `canvas-workspace.tsx:268`; `editor.tsx:192` |
| On access loss/role downgrade the client stops writes but **keeps the draft** | `canvas-sync.ts:113-114` (`stopWrites`) |

## 2. Changes since 05b

1. **The `Board` key must change** to allow a re-invited user (same `scope`, new grant) a fresh row while the old one exists. See §3 for the storage choice.
2. **Existing rows (Q3 = B).** Pre-E9 rows have no grant. They are preserved, never auto-claimed, and invisible to any grant-scoped read. Consequence (accepted): current collaborators no longer see pre-E9 chat history unless a continuity migration positively establishes their grant (§3.3).
3. **Browser-local private state (Q5).** Today's access loss keeps the draft; E9 changes that (W8).
4. **Creator-first artefacts.** Export is client-side and stores nothing server-side (D-13). Any future server-held media must join `PROJECT_TABLES` and the removal paths before it ships.
5. **Tutor-service** reads no chat (the client sends the body). It needs no `grantId`, but its strict access parser must accept the 6-key body in the same change.

## 3. Grant-scoped storage (Q4) — verification

### 3.1 Options checked

| Option | Key | Postgres 17 | Prisma 7.10 | Receipt FK | Verdict |
|---|---|---|---|---|---|
| a. `grantId UUID NULL` in the PK | `@@id([projectId, scope, grantId])` | PK columns are implicitly NOT NULL → impossible | `@@id` rejects optional fields | — | **Rejected** |
| b. Surrogate PK + `UNIQUE (projectId, scope, grantId) NULLS NOT DISTINCT` | `id UUID PK` | Supported (PG ≥ 15) | `@@unique` cannot express `NULLS NOT DISTINCT`; must be raw SQL; `prisma migrate diff` would show drift | FK must move to `Board.id` (or to the raw unique) | Works; drift and FK change |
| c. **Non-null `grantKey TEXT`** in the PK (recommended) | `@@id([projectId, scope, grantKey])`; values `project`, `owner`, `g:<uuid>`, `legacy` | Plain composite PK, no NULL semantics | Fully expressible | `BoardSaveOperation` gets `grantKey`; FK `(projectId, scope, grantKey)`; unique `(projectId, scope, grantKey, revision)` | **Recommended** |

- Option c: `CHECK` constraints in raw SQL (already the repo's practice): `scope = 'project' ⇔ grantKey = 'project'`; `grantKey ~ '^(owner|legacy|g:[0-9a-f-]{36})$'` otherwise.
- `grantId` stays a UUID on the wire (Q2); `grantKey` is the storage form (`g:<grantId>`, or `owner` when `grantId` is `null` and the role is OWNER).
- Diagram-service queries use raw SQL (`$queryRaw`), so the key change touches `board-store` statements, not generated client calls. Verify with `grep -n '"scope"' apps/diagram-service/src/board-store.ts` during implementation.

### 3.2 Migration shape (option c; not written; Q6 deferred)

| Step | SQL intent |
|---|---|
| 1 | `ALTER TABLE "Board" ADD "grantKey" TEXT` ; backfill `'project'` where `scope='project'`, else `'legacy'`; `SET NOT NULL` |
| 2 | Same on `BoardSaveOperation` (backfill from its board row) |
| 3 | Drop FK and PK; recreate PK `(projectId, scope, grantKey)`; FK `(projectId, scope, grantKey)` → `Board`; unique `(projectId, scope, grantKey, revision)` |
| 4 | CHECKs of §3.1; `BoardGrantRemoval(projectId, grantId, eventId, removedAt)` PK `(projectId, grantId)`; grants per role |
| — | **No row deleted.** Down migration valid while no `(projectId, scope)` holds two rows |

### 3.3 Continuity (positive establishment only)

| Row | Default (B) | Optional continuity migration (separate approval) |
|---|---|---|
| `scope='project'` | unchanged | — |
| Owner's own chat (`scope = ownerId`) | `legacy`, invisible | Rekey to `owner` **only** when express-api confirms, at migration time, `Project.ownerId = scope` (cross-database input, captured in a reviewed manifest) |
| Current collaborator's chat | `legacy`, invisible | Rekey to `g:<id>` **only** when the manifest shows a live `ProjectCollaborator(projectId, userId=scope)` whose `createdAt` ≤ the row's `createdAt` (the row was written under this grant) |
| Anything else (removed members, ambiguous) | `legacy`, kept | never rekeyed; deletion needs its own backed-up approval |

No runtime claim path exists in any case: a read with grant X never touches a `legacy` row.

## 4. Ordering guarantees (revocation, delayed events, in-flight requests)

What E9 guarantees, and what it does not:

| # | Situation | Guarantee |
|---|---|---|
| O1 | Request **starts after** the collaborator delete commits | Refused (403/404): access is resolved live per call, no cache (`access-client.ts:72-77`) — for diagram-service and tutor-service alike |
| O2 | Chat **write** passed its access check before removal, commits before the removal event is processed | Committed; then deleted when the event is processed (W6). Eventual, not immediate |
| O3 | Chat **write** passed its access check, commits **after** the tombstone commits | Refused: the save checks `BoardGrantRemoval` under the same project lock as the delete (W5). The row cannot be recreated |
| O4 | Chat **read** already passed its check when the delete commits | May return the old content once. Not prevented; disclosed |
| O5 | Tutor-service stream already running | Runs to completion or its provider deadline (C1 Q5: up to 90 s for a story); it writes nothing server-side; the client stops writes on role loss (`canvas-sync.ts:113`) |
| O6 | Event delayed, duplicated or out of order | Idempotent on `(projectId, grantId)`; a grant's removal only deletes rows keyed `g:<that grant>`, so a late removal can never touch a re-invited user's new grant |
| O7 | `PROJECT_MEMBER_REMOVED` after `PROJECT_DELETED` | No-op (project tombstone); same topic, key `projectId`, gives per-project order (W4) |
| O8 | Re-invite before the old removal event is processed | New grant ID ⇒ new `grantKey`; the old event deletes only the old grant's rows |
| O9 | Browser holds local copies when access is lost | Cleared on the next refused request or sign-out (W8). A device that never contacts the service again keeps its copy: not preventable, disclosed |

**Not claimed:** immediate cross-service revocation, revocation of an already-started request, or remote wipe of an offline device. Worst-case staleness = lifecycle publisher + worker lag (O2) and one in-flight request per service (O4/O5).

## 5. Implementation work (one unit, STRICT)

| # | Service | Work |
|---|---|---|
| W1 | express-api | `revokeProjectAccess` in one transaction: delete the collaborator and insert a `ProjectLifecycleOutbox` row `PROJECT_MEMBER_REMOVED` v1 `{eventId, eventType, schemaVersion:1, projectId, grantId, occurredAt}`, no user data. 503 `LIFECYCLE_CAPTURE_REQUIRED` when capture is required but unavailable |
| W2 | express-api + `libs/service-auth` | Access answer adds `grantId` (collaborator ID, `null` for the owner). Strict parsers (diagram-service, tutor-service) accept the 6-key body |
| W3 | libs | Event schema + validator beside `PROJECT_DELETED` in `libs/diagram-access/src/project-lifecycle.ts` (exact keys, lowercase UUIDs, 16 KiB cap) |
| W4 | express-api | Publisher publishes both types to the same topic, key = `projectId` |
| W5 | diagram-service | Chat routes key by `(projectId, scope=userId, grantKey)` from the access answer; **no claim of `legacy` rows**; a write is refused when `BoardGrantRemoval(projectId, grantId)` exists (checked under the project lock in the save transaction) |
| W6 | diagram-service | Worker handles `PROJECT_MEMBER_REMOVED`: one transaction under the project lock — insert `BoardGrantRemoval` (idempotent), delete that grant's `BoardSaveOperation` and `Board` rows only. Offset committed after commit |
| W7 | diagram-service | `BoardGrantRemoval` in `PROJECT_TABLES` |
| W8 | next-app | On a refused request for a project (`ACCESS_LOST`, 403/404): remove `archloom.v2.canvas:<user>:<project>` (+ `.memory`, `.chat`), `archloom.v2.canvas-draft:<user>:<project>` and the legacy board key; replaces today's "draft stays" (`canvas-sync.ts:113`). On sign-out: `pruneBoards()` from a shell-level signed-out effect (today only the editor route runs it, `editor.tsx:192`) |

## 6. Migrations (Q6: execution deferred; test DB first, then dev)

| Database | Migration | Notes |
|---|---|---|
| express-api | Widen the outbox `eventType` CHECK to both types; payload CHECK per type; unique `projectId` index → partial unique `WHERE eventType = 'PROJECT_DELETED'` | Immutability trigger and grants unchanged |
| diagram-service | §3.2 (option c) | No row deleted |
| Data | none by default (Q3 = B). Continuity (§3.3) only with its own approval and manifest | — |

**Deploy order:** both migrations → express-api (6-key answer + capture) and the worker → diagram-service routes → next-app.
**Rollback before the first `PROJECT_MEMBER_REMOVED` row:** revert code; down migration valid while no `(projectId, scope)` has two rows.

## 7. Acceptance (disposable DB plus local stack; no dev data change without approval)

| ID | Test |
|---|---|
| E9-1 | Remove a collaborator: only their grant's chat and receipts go; shared board, stories, other chats and versions are byte-identical |
| E9-2 | Duplicate, delayed and out-of-order events; removal after project deletion; malformed event → quarantine |
| E9-3 | O3: an in-flight write after the tombstone is refused and cannot recreate the row |
| E9-4 | O8: re-invite starts with an empty chat; a delayed old removal never deletes the new grant's chat |
| E9-5 | Q3 = B: a pre-E9 row (`legacy`) is preserved, never returned to any grant, never claimed; the owner's pre-E9 row likewise unless §3.3 ran |
| E9-6 | Worker runs with `BoardGrantRemoval` present; project deletion removes it |
| E9-7 | Browser: removed member's next request → access lost, all four local keys for that project cleared; sign-out clears all user keys (Clerk test accounts Owner + Editor) |
| E9-8 | Capture unavailable → 503 `LIFECYCLE_CAPTURE_REQUIRED`, collaborator not deleted |
| E9-9 | Prisma: `prisma validate` and `migrate diff` show no drift for option c |
