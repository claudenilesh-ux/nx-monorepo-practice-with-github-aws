# V2.03 Unit 05b: Member removal removes that member's private chat (U05-D11)

- Status: **DEFERRED** (developer, 2026-12-08): it needs new DB migrations (partial unique index on the lifecycle outbox, grant-keyed chat index, `BoardGrantRemoval` table, deletion of existing personal chat rows), which the current milestone forbids. Kept as the design for a later milestone; nothing here is implemented. Q1–Q3 stay open until then.
- Parent: `05-board-persistence.spec.md` (A1, P1 a). Closes the blocked part of U05-D11.
- Scope: local development and the isolated test profile, the same as 13.06/13.07. No production, cloud or deployment work.

## 1. Problem

With A1 P1 (a), each member's tutor chat lives on the server: one `Board` row per project with `scope` = that member's
Clerk user ID, plus its `BoardSaveOperation` receipts. When the owner removes a collaborator, the Project Service deletes
the `ProjectCollaborator` row and publishes nothing. Reads and writes stop at once, because every request needs membership.
The chat stays stored, though, and it becomes visible again if the person is invited back.

Required outcome:

1. Only the departing member's private chat and its receipts are removed. The shared board (`scope = 'project'`), other
   members' chats, diagrams and versions stay untouched.
2. Duplicate, delayed and out-of-order events are safe.
3. A write that was already in flight cannot recreate a removed conversation.
4. Someone who leaves and is invited back starts with an empty chat. A delayed removal event for the earlier membership
   never deletes the new chat.

## 2. Facts this design relies on (checked in the code, 2026-12-08)

| Fact | Where |
|---|---|
| Only the owner can remove a collaborator (`DELETE /:projectId/collaborators/:collaboratorId`). There is no self-leave route. The owner cannot be removed. | `projects.routes.ts`, `projects.service.ts` `revokeProjectAccess` (`deleteMany`, no outbox) |
| Each membership has its own `ProjectCollaborator.id` (UUID). Re-inviting the same user creates a new row with a new id (`@@unique([projectId, userId])` after the old row is deleted). | `apps/express-api/prisma/schema.prisma` |
| `PROJECT_ACCESS_GRANTED` already calls that id the `grantId`. | `projects.service.ts` (notification outbox) |
| Project deletion goes through `ProjectLifecycleOutbox` (`eventType` CHECK = `PROJECT_DELETED`, unique `projectId`, immutable rows) → lifecycle publisher → Kafka key = projectId → Diagram Service `deletion-worker` (cleanup role, per-partition order, offset committed only after the database outcome is durable, quarantine for malformed records). | `20261204100000_project_lifecycle_outbox`, `lifecycle-publisher.ts`, `deletion-worker.ts`, `deletion-store.ts` |
| Diagram Service writes take the per-project advisory lock (`lockProject`) and check the deletion tombstone inside the same transaction. | `diagram-store.ts`, `board-store.ts` |
| Diagram Service authorization asks the Project Service per request (`/internal/v1/diagram-access`), which answers `{ role, allowed }`. | `express-api/.../diagram-access.ts`, `diagram-service/src/access-client.ts` |

## 3. Design

### 3.1 Event: `PROJECT_MEMBER_REMOVED` v1

```json
{ "eventId": "<uuid>", "eventType": "PROJECT_MEMBER_REMOVED", "schemaVersion": 1,
  "projectId": "<uuid>", "grantId": "<uuid>", "occurredAt": "<UTC ISO-8601 ms>" }
```

- Exact keys, lowercase UUIDs, the same UTC timestamp rule and 16 KiB cap as `PROJECT_DELETED` (`libs/diagram-access`).
- **No user ID, email or name.** The consumer finds the chat by `grantId` (3.3), so the event carries no personal data.
- Kafka key = `projectId`. That puts it on the same partition as that project's `PROJECT_DELETED`, so per-project order holds.

### 3.2 Producer: Project Service, transactional outbox

- `revokeProjectAccess` runs in one transaction, on the proven live identity (the same `assertLifecycleIdentity` as
  `deleteProject`): delete the collaborator row, then insert one `ProjectLifecycleOutbox` row. Either both commit or
  neither does. Kafka is never called from the request.
- Without lifecycle capture, the existing `deleteProject` rule applies: if the local capture migration is installed,
  removal answers 503 `LIFECYCLE_CAPTURE_REQUIRED` rather than leaving chats behind. Otherwise behaviour is unchanged.
- Changing a role (Editor ↔ Viewer) emits nothing. A Viewer keeps their own chat (A1: `/board/chat` needs READ).
- Migration (additive except one index, separate approval):
  - widen the `eventType` CHECK to `('PROJECT_DELETED','PROJECT_MEMBER_REMOVED')` and make the payload CHECK depend on the event type;
  - replace the unique index on `projectId` with a partial unique index `WHERE "eventType" = 'PROJECT_DELETED'`, so there is still one deletion per project but there can be many removals;
  - the immutability trigger and the grants stay as they are.
- The lifecycle publisher publishes both types unchanged to the same lifecycle topic (local `archloom-local-project-lifecycle`).

### 3.3 Storage: chats keyed to the membership, not only the user

- Add `"grantId" UUID` to `Board` and `BoardSaveOperation`.
  - CHECK: `scope = 'project'` ⇒ `grantId IS NULL`.
  - Personal rows store the grant they were written under. The owner, who has no collaborator row, uses NULL.
- Personal chat key becomes `(projectId, scope, grantId)`, a unique index with NULLS NOT DISTINCT (PostgreSQL 15+, we run 17).
  - A rejoined member (new grantId) never sees, overwrites or resurrects the old row.
  - The old row stays invisible until the removal event deletes it.
- New table `BoardGrantRemoval` (`projectId`, `grantId`, `eventId`, `removedAt`; PK `(projectId, grantId)`).
  - This is the per-membership tombstone.
  - Cleanup role: SELECT, INSERT. API role: SELECT only.
  - It is removed together with the project in `PROJECT_DELETED` cleanup and reconciliation.
- Existing data: development has 0 boards (checked 2026-12-08). Test rows are synthetic. Existing personal rows have no
  grant to attach to, so the migration deletes them (chat only, never `scope = 'project'`). That step needs explicit approval.

### 3.4 Access contract: the grant in the access answer

- `/internal/v1/diagram-access` (and the tutor access answer, if it reads chat) adds `grantId`: the collaborator row id,
  or `null` for the owner.
- This is an **internal contract change** and needs approval. The diagram routes do not use the field. The board chat routes require it.

### 3.5 Consumer: the existing deletion worker, one more record type

The worker runs per partition, in order. Each record is handled in one transaction under `lockProject(projectId)`:

1. Project tombstone present → no-op success. Deletion already removed everything.
2. Insert `BoardGrantRemoval (projectId, grantId)`.
   - The same `eventId` again → duplicate, no-op.
   - A different `eventId` for the same grant → also a no-op. Removing a grant is a fact, not a conflict. Record it in the log.
3. Delete `BoardSaveOperation` and `Board` rows `WHERE projectId = $1 AND grantId = $2 AND scope <> 'project'`.
4. Commit, then commit the offset (existing rule).

- Malformed records, the wrong key or an unknown version: the existing quarantine path, with no change to data.
- Rollout order: consumer first, then producer. The current worker would quarantine the new type.

### 3.6 Write path: no stale write can recreate a removed chat

`/board/chat` load and save, inside the transaction that holds `lockProject`:

- Refuse (404 `NOT_FOUND`, the same as lost membership) if a `BoardGrantRemoval` exists for the presented `grantId`.
- Load and save only the row with the presented `(scope = userId, grantId)`.

Proof for both orders:

- **The save commits first:** the removal transaction then deletes that row and its receipts.
- **The removal commits first:** the save sees the marker and writes nothing. The receipt replay also needs the row and
  is refused by the marker, so a retried operation cannot bring the chat back.
- **Delayed removal of G1 after rejoining as G2:** step 3 deletes only G1 rows. G2's chat stays.
- **An event for a grant that never had a chat:** the marker is still written, so a late save from that grant cannot create one.

Client: a 404 on chat already stops saving (A1, U05-D9). Add one step: drop the in-memory chat and the browser-held tutor
memory for that user and project, so nothing is sent again.

### 3.7 Missed events (optional, read-only first)

Extend the reconciliation dry-run to list personal rows whose `grantId` the Project Service no longer knows. This needs a
grant-existence lookup on the internal endpoint. Cleanup of what it finds needs separate approval, as in 13.06.

## 4. Out of scope

- Self-leave (no route exists).
- Ownership transfer.
- Production and cloud topics.
- Removing the member's ID from `updatedBy` on the shared board: it is attribution, not private content.

## 5. Acceptance (STRICT; all on the isolated test database and disposable `archloom-test-*` topics)

| ID | Requirement | Method |
|---|---|---|
| M1 | Removal and outbox row commit atomically; an outbox failure keeps the member; a role change emits nothing | express-api integration (test DB) |
| M2 | Event schema: exact keys, no user identity, key = projectId; malformed or wrong-key records are quarantined without change | Unit specs; worker integration |
| M3 | Consumer removes exactly that member's chat and receipts; shared board, other chats, diagrams and versions unchanged (row counts before and after) | Diagram Service integration |
| M4 | Duplicate delivery and a second eventId for the same grant are no-ops; an event after project deletion is a no-op | Integration |
| M5 | Saves racing the removal in both lock orders (the D16 pattern): none leaves a chat for the removed grant; a retried operation is refused | Integration with two pools |
| M6 | Leave and rejoin: new grant starts empty; old chat is never served to it; a delayed removal of the old grant keeps the new chat | Integration |
| M7 | Grants: API role cannot write `BoardGrantRemoval` or delete chats; cleanup role cannot update; launcher preflight includes the new table | Privilege inventory spec; launcher |
| M8 | Real outbox → publisher → Kafka → worker run on disposable topic and group, end to end | Runtime evidence |
| M9 | Client: chat 404 clears in-memory chat and the browser tutor memory for that project | `next-app` Jest |
| M10 | Regression: full diagram-service, express-api and next-app suites; 13.06 deletion specs unchanged | Suites |

## 6. Decisions for the developer

1. **Q1: topic.** Same lifecycle topic and worker (recommended: per-project order with deletion, no new infrastructure),
   or a separate `archloom.project-membership.v1` topic.
2. **Q2: contract.** Approve adding `grantId` to the internal access answer (3.4).
3. **Q3: existing personal rows.** Approve deleting existing personal chat rows during the migration (3.3). Development
   has none today; test rows are synthetic.
