-- V2.03C-U3 (u3-canvas-persistence.spec.md). Additive only: no existing table, row or constraint changes. Adds the
-- canonical canvas document, its receipts and versions, the per-project visual write authority, and triggers that
-- enforce that authority on the legacy visual tables and the canvas tables. Private chat rows ("Board" scope = a user
-- ID) are never checked. Every function names its objects in full and runs with search_path = pg_catalog, pg_temp.
-- Errors (SQLSTATE class UC, implementation-defined): UC001 legacy visual writes closed, UC002 canvas writes closed
-- (FROZEN or MAINTENANCE), UC003 project deleted, UC004 legacy project must be migrated first, UC005 transition not
-- allowed, UC006 legacy source changed since migration, UC007 canvas written: no rollback to legacy.

-- One canonical document per project. `identity`: the server's identity floor (canvas-core identity.ts). `migratedFrom`:
-- set only by the migration (U4): the legacy revisions it was built from and the architecture offset.
CREATE TABLE "CanvasDocument" (
    "projectId" UUID NOT NULL,
    "document" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "identity" JSONB NOT NULL,
    "migratedFrom" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,
    CONSTRAINT "CanvasDocument_pkey" PRIMARY KEY ("projectId"),
    -- Last-resort invariants; request validation (canvas-core contract) is stricter.
    CONSTRAINT "CanvasDocument_revision_check" CHECK ("revision" >= 1),
    CONSTRAINT "CanvasDocument_schemaVersion_check" CHECK ("schemaVersion" = 1),
    CONSTRAINT "CanvasDocument_updatedBy_check" CHECK ("updatedBy" ~ '^user_[A-Za-z0-9]{1,64}$' OR "updatedBy" = 'migration'),
    CONSTRAINT "CanvasDocument_document_check" CHECK (
        jsonb_typeof("document") = 'object'
        AND "document" -> 'format' = '1'::jsonb
        AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array'
        AND jsonb_typeof("document" -> 'frames') IS NOT DISTINCT FROM 'array'
        AND jsonb_typeof("document" -> 'lessons') IS NOT DISTINCT FROM 'array'
    ),
    CONSTRAINT "CanvasDocument_identity_check" CHECK (
        jsonb_typeof("identity") = 'object' AND "identity" -> 'v' = '1'::jsonb
        AND jsonb_typeof("identity" -> 'lessons') IS NOT DISTINCT FROM 'array'
    ),
    CONSTRAINT "CanvasDocument_migratedFrom_check" CHECK ("migratedFrom" IS NULL OR jsonb_typeof("migratedFrom") = 'object')
);

-- Receipt of one committed save or restore. `result`: what a restore removed, so a retry answers exactly as the commit.
CREATE TABLE "CanvasSaveOperation" (
    "projectId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "committedAt" TIMESTAMPTZ(3) NOT NULL,
    "result" JSONB,
    CONSTRAINT "CanvasSaveOperation_pkey" PRIMARY KEY ("projectId", "operationId"),
    CONSTRAINT "CanvasSaveOperation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CanvasDocument"("projectId") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CanvasSaveOperation_revision_check" CHECK ("revision" >= 1),
    CONSTRAINT "CanvasSaveOperation_actorId_check" CHECK ("actorId" ~ '^user_[A-Za-z0-9]{1,64}$'),
    CONSTRAINT "CanvasSaveOperation_requestHash_check" CHECK ("requestHash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "CanvasSaveOperation_result_check" CHECK ("result" IS NULL OR jsonb_typeof("result") = 'object')
);
CREATE UNIQUE INDEX "CanvasSaveOperation_projectId_revision_key" ON "CanvasSaveOperation"("projectId", "revision");

-- Immutable whole-document versions; LEGACY_ARCHITECTURE rows are written only by the migration (U4).
CREATE TABLE "CanvasVersion" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "sourceRevision" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "document" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "legacyVersionId" UUID,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "operationId" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    CONSTRAINT "CanvasVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CanvasVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CanvasDocument"("projectId") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CanvasVersion_versionNumber_check" CHECK ("versionNumber" BETWEEN 1 AND 2147483647),
    CONSTRAINT "CanvasVersion_sourceRevision_check" CHECK ("sourceRevision" >= 1),
    CONSTRAINT "CanvasVersion_name_check" CHECK (char_length("name") BETWEEN 1 AND 100 AND "name" = btrim("name") AND "name" !~ '[[:cntrl:]]'),
    CONSTRAINT "CanvasVersion_schemaVersion_check" CHECK ("schemaVersion" = 1),
    CONSTRAINT "CanvasVersion_kind_check" CHECK ("kind" IN ('CANVAS', 'LEGACY_ARCHITECTURE') AND ("legacyVersionId" IS NULL) = ("kind" = 'CANVAS')),
    CONSTRAINT "CanvasVersion_createdBy_check" CHECK ("createdBy" ~ '^user_[A-Za-z0-9]{1,64}$'),
    CONSTRAINT "CanvasVersion_requestHash_check" CHECK ("requestHash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "CanvasVersion_document_check" CHECK (
        jsonb_typeof("document") = 'object'
        AND "document" -> 'format' = '1'::jsonb
        AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array'
    )
);
CREATE UNIQUE INDEX "CanvasVersion_projectId_versionNumber_key" ON "CanvasVersion"("projectId", "versionNumber");
CREATE UNIQUE INDEX "CanvasVersion_projectId_operationId_key" ON "CanvasVersion"("projectId", "operationId");
CREATE UNIQUE INDEX "CanvasVersion_legacyVersionId_key" ON "CanvasVersion"("legacyVersionId");

CREATE FUNCTION public."canvas_version_immutable"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'Canvas versions are immutable';
END;
$$;
CREATE TRIGGER "CanvasVersion_immutable" BEFORE UPDATE ON public."CanvasVersion"
  FOR EACH ROW EXECUTE FUNCTION public."canvas_version_immutable"();

-- Which side may write a project's visual content (no row: LEGACY). Written only by its owner (the migration role),
-- through canvas_set_authority, and by canvas_authority_init for a brand-new project. No foreign key: the state exists
-- before and without a canvas document (freeze, pre-write rollback).
CREATE TABLE "CanvasWriteAuthority" (
    "projectId" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "baseRevision" INTEGER,
    "changedAt" TIMESTAMPTZ(3) NOT NULL,
    "changedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    CONSTRAINT "CanvasWriteAuthority_pkey" PRIMARY KEY ("projectId"),
    CONSTRAINT "CanvasWriteAuthority_state_check" CHECK ("state" IN ('LEGACY', 'FROZEN', 'CANVAS', 'MAINTENANCE')),
    CONSTRAINT "CanvasWriteAuthority_baseRevision_check" CHECK ("baseRevision" IS NULL OR "baseRevision" >= 1),
    CONSTRAINT "CanvasWriteAuthority_changedBy_check" CHECK (char_length("changedBy") BETWEEN 1 AND 64),
    CONSTRAINT "CanvasWriteAuthority_reason_check" CHECK ("reason" ~ '^[A-Z_]{1,64}$')
);

-- New project (U3.W4, SECURITY DEFINER, U3-Q2): records CANVAS for a project with no authority row, no deletion marker
-- and no legacy visual rows. Callable by the API role; called directly it can do nothing a first canvas save would not
-- do. Fixed statements only. Inside it current_user is the owner, so the caller is session_user (runtime roles log in
-- directly, no SET ROLE): it must hold INSERT on "CanvasDocument" itself or through a role it inherits.
CREATE FUNCTION public."canvas_authority_init"(p_project UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT pg_catalog.has_table_privilege(session_user, 'public."CanvasDocument"', 'INSERT') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('archloom:diagram-project:v1:' || p_project::text, 0)); -- diagram-store.ts lockProject's key
  IF EXISTS (SELECT 1 FROM public."DiagramDeletionTombstone" t WHERE t."projectId" = p_project) THEN
    RAISE EXCEPTION 'project deleted' USING ERRCODE = 'UC003';
  END IF;
  IF EXISTS (SELECT 1 FROM public."CanvasWriteAuthority" a WHERE a."projectId" = p_project) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public."Diagram" d WHERE d."projectId" = p_project)
     OR EXISTS (SELECT 1 FROM public."Board" b WHERE b."projectId" = p_project AND b."scope" = 'project') THEN
    RAISE EXCEPTION 'legacy project: migrate first' USING ERRCODE = 'UC004';
  END IF;
  INSERT INTO public."CanvasWriteAuthority" ("projectId", "state", "baseRevision", "changedAt", "changedBy", "reason")
  VALUES (p_project, 'CANVAS', NULL, pg_catalog.clock_timestamp(), pg_catalog.left(session_user::text, 64), 'NEW_PROJECT');
END;
$$;

-- Every visual write (U3.W2). SECURITY INVOKER: current_user is the role that writes. Legacy side: allowed with no row
-- or LEGACY. Canvas side: allowed in CANVAS; in FROZEN only to the authority's owner (the migration insert); with no row
-- a new project is initialised (no legacy rows) or refused (UC004: migrate first). Tombstoned projects: UC003. Rows
-- only the migration writes (a LEGACY_ARCHITECTURE version, a document inserted with migratedFrom): owner only (42501).
CREATE FUNCTION public."canvas_visual_write"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_state TEXT;
  v_canvas BOOLEAN := TG_TABLE_NAME IN ('CanvasDocument', 'CanvasVersion');
  v_owner BOOLEAN := current_user = (SELECT pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class c WHERE c.oid = 'public."CanvasWriteAuthority"'::pg_catalog.regclass);
BEGIN
  -- one table per IF: NEW has only its own table's fields
  IF TG_TABLE_NAME = 'CanvasVersion' AND NOT v_owner THEN
    IF NEW."kind" <> 'CANVAS' THEN RAISE EXCEPTION 'written by the migration only' USING ERRCODE = '42501'; END IF;
  END IF;
  IF TG_TABLE_NAME = 'CanvasDocument' AND TG_OP = 'INSERT' AND NOT v_owner THEN
    IF NEW."migratedFrom" IS NOT NULL THEN RAISE EXCEPTION 'written by the migration only' USING ERRCODE = '42501'; END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('archloom:diagram-project:v1:' || NEW."projectId"::text, 0)); -- diagram-store.ts lockProject's key
  IF EXISTS (SELECT 1 FROM public."DiagramDeletionTombstone" t WHERE t."projectId" = NEW."projectId") THEN
    RAISE EXCEPTION 'project deleted' USING ERRCODE = 'UC003';
  END IF;
  SELECT a."state" INTO v_state FROM public."CanvasWriteAuthority" a WHERE a."projectId" = NEW."projectId";
  IF NOT v_canvas THEN
    IF v_state IS NULL OR v_state = 'LEGACY' THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'legacy visual writes are closed (%)', v_state USING ERRCODE = 'UC001';
  END IF;
  IF v_state = 'CANVAS' THEN RETURN NEW; END IF;
  IF v_state = 'FROZEN' AND v_owner THEN RETURN NEW; END IF;
  IF v_state IS NULL THEN
    PERFORM public."canvas_authority_init"(NEW."projectId"); -- raises UC004 for a legacy project
    RETURN NEW;
  END IF;
  IF v_state = 'LEGACY' THEN RAISE EXCEPTION 'legacy project: migrate first' USING ERRCODE = 'UC004'; END IF;
  RAISE EXCEPTION 'canvas writes are closed (%)', v_state USING ERRCODE = 'UC002';
END;
$$;

CREATE TRIGGER "Diagram_visual_write" BEFORE INSERT OR UPDATE ON public."Diagram"
  FOR EACH ROW EXECUTE FUNCTION public."canvas_visual_write"();
CREATE TRIGGER "DiagramVersion_visual_write" BEFORE INSERT OR UPDATE ON public."DiagramVersion"
  FOR EACH ROW EXECUTE FUNCTION public."canvas_visual_write"();
CREATE TRIGGER "Board_visual_write" BEFORE INSERT OR UPDATE ON public."Board"
  FOR EACH ROW WHEN (NEW."scope" = 'project') EXECUTE FUNCTION public."canvas_visual_write"();
CREATE TRIGGER "CanvasDocument_visual_write" BEFORE INSERT OR UPDATE ON public."CanvasDocument"
  FOR EACH ROW EXECUTE FUNCTION public."canvas_visual_write"();
CREATE TRIGGER "CanvasVersion_visual_write" BEFORE INSERT ON public."CanvasVersion"
  FOR EACH ROW EXECUTE FUNCTION public."canvas_visual_write"();

-- The only way authority changes (U3.W3, U3-Q7). Owner only (no EXECUTE for anyone else, and no write privilege on the
-- table). Preconditions, all under the project lock:
--   LEGACY (or no row) -> FROZEN       always (not for a deleted project)
--   FROZEN -> LEGACY                    abort; a staged document stays inert and is never reused unchecked (below)
--   FROZEN -> CANVAS                    a migrated document exists and its legacy source revisions are still current;
--                                       baseRevision := its revision
--   CANVAS -> LEGACY                    no meaningful canvas write: revision = baseRevision and no CANVAS version
--   CANVAS <-> MAINTENANCE              always
CREATE FUNCTION public."canvas_set_authority"(p_project UUID, p_from TEXT, p_to TEXT, p_reason TEXT) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_state TEXT;
  v_base INTEGER;
  v_rev INTEGER;
  v_from JSONB;
BEGIN
  IF current_user <> (SELECT pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class c WHERE c.oid = 'public."CanvasWriteAuthority"'::pg_catalog.regclass) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF p_reason !~ '^[A-Z_]{1,64}$' THEN RAISE EXCEPTION 'invalid reason' USING ERRCODE = '22023'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('archloom:diagram-project:v1:' || p_project::text, 0)); -- diagram-store.ts lockProject's key
  IF EXISTS (SELECT 1 FROM public."DiagramDeletionTombstone" t WHERE t."projectId" = p_project) THEN
    RAISE EXCEPTION 'project deleted' USING ERRCODE = 'UC003';
  END IF;
  SELECT a."state", a."baseRevision" INTO v_state, v_base FROM public."CanvasWriteAuthority" a WHERE a."projectId" = p_project FOR UPDATE;
  IF COALESCE(v_state, 'LEGACY') <> p_from THEN RAISE EXCEPTION 'state is %, not %', COALESCE(v_state, 'LEGACY'), p_from USING ERRCODE = 'UC005'; END IF;
  SELECT c."revision", c."migratedFrom" INTO v_rev, v_from FROM public."CanvasDocument" c WHERE c."projectId" = p_project;
  IF (p_from, p_to) = ('LEGACY', 'FROZEN') THEN
    v_base := NULL;
  ELSIF (p_from, p_to) = ('FROZEN', 'LEGACY') THEN
    v_base := NULL;
  ELSIF (p_from, p_to) = ('FROZEN', 'CANVAS') THEN
    IF v_rev IS NULL OR v_from IS NULL THEN RAISE EXCEPTION 'no migrated document' USING ERRCODE = 'UC005'; END IF;
    IF (v_from -> 'diagramRevision') IS DISTINCT FROM
         COALESCE((SELECT pg_catalog.to_jsonb(d."revision") FROM public."Diagram" d WHERE d."projectId" = p_project), 'null'::jsonb)
       OR (v_from -> 'boardRevision') IS DISTINCT FROM
         COALESCE((SELECT pg_catalog.to_jsonb(b."revision") FROM public."Board" b WHERE b."projectId" = p_project AND b."scope" = 'project'), 'null'::jsonb) THEN
      RAISE EXCEPTION 'legacy source changed: migrate again' USING ERRCODE = 'UC006';
    END IF;
    v_base := v_rev;
  ELSIF (p_from, p_to) = ('CANVAS', 'LEGACY') THEN
    IF v_base IS NULL OR v_rev IS DISTINCT FROM v_base
       OR EXISTS (SELECT 1 FROM public."CanvasVersion" v WHERE v."projectId" = p_project AND v."kind" = 'CANVAS') THEN
      RAISE EXCEPTION 'canvas has been written: no rollback to legacy' USING ERRCODE = 'UC007';
    END IF;
    v_base := NULL;
  ELSIF (p_from, p_to) IN (('CANVAS', 'MAINTENANCE'), ('MAINTENANCE', 'CANVAS')) THEN
    NULL; -- baseRevision kept
  ELSE
    RAISE EXCEPTION 'transition % -> % not allowed', p_from, p_to USING ERRCODE = 'UC005';
  END IF;
  INSERT INTO public."CanvasWriteAuthority" AS a ("projectId", "state", "baseRevision", "changedAt", "changedBy", "reason")
  VALUES (p_project, p_to, v_base, pg_catalog.clock_timestamp(), pg_catalog.left(session_user::text, 64), p_reason)
  ON CONFLICT ("projectId") DO UPDATE SET "state" = EXCLUDED."state", "baseRevision" = EXCLUDED."baseRevision",
    "changedAt" = EXCLUDED."changedAt", "changedBy" = EXCLUDED."changedBy", "reason" = EXCLUDED."reason";
END;
$$;

-- Nobody but the owner executes these directly. canvas_authority_init is granted to the API role in the runtime grants
-- (the invoker trigger calls it). Trigger functions are not checked for EXECUTE when they fire.
REVOKE ALL ON FUNCTION public."canvas_authority_init"(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public."canvas_visual_write"() FROM PUBLIC;
REVOKE ALL ON FUNCTION public."canvas_set_authority"(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public."canvas_version_immutable"() FROM PUBLIC;
