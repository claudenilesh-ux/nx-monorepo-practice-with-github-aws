-- R3.11 pass 3: C2b synthetic (migrated, legacy rows retained), disposable archloom-r311-legacy only.
-- Same order as a real migration: legacy Board row, FROZEN, canvas document (as table owner), CANVAS.
BEGIN;
INSERT INTO "Board" ("projectId", scope, document, "schemaVersion", revision, "createdAt", "updatedAt", "updatedBy")
  SELECT 'a3110000-0000-4000-8000-0000000000c2', scope, document, "schemaVersion", 2, now(), now(), 'user_r311fixture'
  FROM "Board" WHERE "projectId"='8ec39553-639b-4277-9c57-8af66e3aacb8' AND scope='project';
INSERT INTO "CanvasWriteAuthority" ("projectId", state, "baseRevision", "changedAt", "changedBy", reason)
  VALUES ('a3110000-0000-4000-8000-0000000000c2', 'FROZEN', NULL, now(), 'r311-fixture', 'SYNTHETIC_FIXTURE');
SET LOCAL ROLE "archloom_local";
INSERT INTO "CanvasDocument" ("projectId", document, "schemaVersion", revision, identity, "migratedFrom", "createdAt", "updatedAt", "updatedBy")
  SELECT 'a3110000-0000-4000-8000-0000000000c2', document, "schemaVersion", revision, identity, '{"r311":"synthetic C2b"}'::jsonb, now(), now(), 'migration'
  FROM "CanvasDocument" WHERE "projectId"='eb64dc0b-8f59-40f5-af89-fd356768420d';
UPDATE "CanvasWriteAuthority" SET state='CANVAS', "changedAt"=now() WHERE "projectId"='a3110000-0000-4000-8000-0000000000c2';
COMMIT;
