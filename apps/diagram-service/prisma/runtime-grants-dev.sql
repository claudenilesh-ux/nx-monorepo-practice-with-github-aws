-- Feature 13.07 R10: ordinary local-development runtime grants, the twin of runtime-grants-test.sql. Applied by the
-- administrator (archloom_local) after all Diagram migrations (V2.03C-U3: including 20261208120000_canvas_persistence,
-- whose tables these grants name), ONLY in the separately authorized activation step of the
-- runbook (07-integrated-acceptance.report.md). Never on a cloud target. Refuses any database but archloom_diagrams.
-- API role archloom_diagrams_dev: no DELETE/TRUNCATE on "Diagram" or "DiagramVersion", no UPDATE on receipts, versions or
-- "projectId"/"createdAt", tombstones read only. Cleanup role archloom_diagrams_cleanup_dev (created by the runbook with
-- LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION, CONNECT on archloom_diagrams, USAGE on public): the destructive
-- lifecycle transaction only; no DDL, TRUNCATE or UPDATE. Re-running is harmless: GRANT is idempotent.
\set ON_ERROR_STOP on
SELECT current_database() = 'archloom_diagrams' AS is_dev_database \gset
\if :is_dev_database
BEGIN;
GRANT SELECT, INSERT ON public."Diagram" TO archloom_diagrams_dev;
GRANT UPDATE ("snapshot", "schemaVersion", "revision", "updatedAt", "updatedBy") ON public."Diagram" TO archloom_diagrams_dev;
GRANT SELECT, INSERT, DELETE ON public."DiagramSaveOperation" TO archloom_diagrams_dev;
GRANT SELECT, INSERT ON public."DiagramVersion" TO archloom_diagrams_dev;
GRANT SELECT ON public."DiagramDeletionTombstone" TO archloom_diagrams_dev;
-- V2.03 unit 05 board: same shape as the diagram grants (no DELETE on "Board", no UPDATE on receipts or "projectId"/"scope"/"createdAt").
GRANT SELECT, INSERT ON public."Board" TO archloom_diagrams_dev;
GRANT UPDATE ("document", "schemaVersion", "revision", "updatedAt", "updatedBy") ON public."Board" TO archloom_diagrams_dev;
GRANT SELECT, INSERT, DELETE ON public."BoardSaveOperation" TO archloom_diagrams_dev;
-- V2.03C-U3 canvas: same shape again; the write authority is read only, changed only through the owner's functions.
-- canvas_authority_init (SECURITY DEFINER) is the one function the API role runs: the canvas trigger calls it for a new project.
GRANT SELECT, INSERT ON public."CanvasDocument" TO archloom_diagrams_dev;
GRANT UPDATE ("document", "schemaVersion", "revision", "identity", "updatedAt", "updatedBy") ON public."CanvasDocument" TO archloom_diagrams_dev;
GRANT SELECT, INSERT, DELETE ON public."CanvasSaveOperation" TO archloom_diagrams_dev;
GRANT SELECT, INSERT ON public."CanvasVersion" TO archloom_diagrams_dev;
GRANT SELECT ON public."CanvasWriteAuthority" TO archloom_diagrams_dev;
GRANT EXECUTE ON FUNCTION public."canvas_authority_init"(UUID) TO archloom_diagrams_dev;

GRANT SELECT, DELETE ON public."Diagram", public."DiagramSaveOperation", public."DiagramVersion" TO archloom_diagrams_cleanup_dev;
GRANT SELECT, DELETE ON public."Board", public."BoardSaveOperation" TO archloom_diagrams_cleanup_dev;
GRANT SELECT, DELETE ON public."CanvasDocument", public."CanvasSaveOperation", public."CanvasVersion", public."CanvasWriteAuthority" TO archloom_diagrams_cleanup_dev;
GRANT SELECT, INSERT ON public."DiagramDeletionTombstone", public."DiagramDeletionQuarantine" TO archloom_diagrams_cleanup_dev;
COMMIT;
\else
\warn 'Refused: not the local development diagram database'
\quit 3
\endif
