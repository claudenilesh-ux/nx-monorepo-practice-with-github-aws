-- R3.11 pass 3: Project row for C2b synthetic, collaborators as on 8ec39553 (disposable only)
BEGIN;
INSERT INTO "Project" (id, "ownerId", name, slug, "createdAt", "updatedAt") VALUES
 ('a3110000-0000-4000-8000-0000000000c2','user_3MuSDH4AauahbI8mvlFY8YhAr24','R311 fixture C2b migrated','r311-fixture-c2b-migrated',now(),now());
INSERT INTO "ProjectCollaborator" (id, "projectId", "userId", role, "createdAt", "updatedAt")
  SELECT gen_random_uuid(), 'a3110000-0000-4000-8000-0000000000c2', c."userId", c.role, now(), now() FROM "ProjectCollaborator" c WHERE c."projectId"='8ec39553-639b-4277-9c57-8af66e3aacb8';
COMMIT;
