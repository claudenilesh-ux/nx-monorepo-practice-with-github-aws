-- Runtime grants for the isolated test roles, applied by the administrator after the migrations, with explicit approval.
-- The normal-development role (archloom_diagrams_dev) gets nothing until the 13.06 deletion lifecycle is accepted.
-- API role: no DELETE/TRUNCATE on "Diagram" or "DiagramVersion", no UPDATE on receipts, versions or "projectId"/"createdAt",
-- tombstones read only. Cleanup role (13.06 B6): the destructive lifecycle transaction only; no DDL, TRUNCATE or UPDATE.
-- Re-running is harmless: GRANT is idempotent.
\set ON_ERROR_STOP on
SELECT current_database() = 'archloom_diagrams_test' AS is_test_database \gset
\if :is_test_database
BEGIN;
GRANT SELECT, INSERT ON public."Diagram" TO archloom_diagrams_test;
GRANT UPDATE ("snapshot", "schemaVersion", "revision", "updatedAt", "updatedBy") ON public."Diagram" TO archloom_diagrams_test;
GRANT SELECT, INSERT, DELETE ON public."DiagramSaveOperation" TO archloom_diagrams_test;
GRANT SELECT, INSERT ON public."DiagramVersion" TO archloom_diagrams_test;
GRANT SELECT ON public."DiagramDeletionTombstone" TO archloom_diagrams_test;
-- V2.03 unit 05 board: same shape as the diagram grants (no DELETE on "Board", no UPDATE on receipts or "projectId"/"scope"/"createdAt").
GRANT SELECT, INSERT ON public."Board" TO archloom_diagrams_test;
GRANT UPDATE ("document", "schemaVersion", "revision", "updatedAt", "updatedBy") ON public."Board" TO archloom_diagrams_test;
GRANT SELECT, INSERT, DELETE ON public."BoardSaveOperation" TO archloom_diagrams_test;
-- V2.03C-U3 canvas: same shape again; the write authority is read only, changed only through the owner's functions.
-- canvas_authority_init (SECURITY DEFINER) is the one function the API role runs: the canvas trigger calls it for a new project.
GRANT SELECT, INSERT ON public."CanvasDocument" TO archloom_diagrams_test;
GRANT UPDATE ("document", "schemaVersion", "revision", "identity", "updatedAt", "updatedBy") ON public."CanvasDocument" TO archloom_diagrams_test;
GRANT SELECT, INSERT, DELETE ON public."CanvasSaveOperation" TO archloom_diagrams_test;
GRANT SELECT, INSERT ON public."CanvasVersion" TO archloom_diagrams_test;
GRANT SELECT ON public."CanvasWriteAuthority" TO archloom_diagrams_test;
GRANT EXECUTE ON FUNCTION public."canvas_authority_init"(UUID) TO archloom_diagrams_test;

GRANT SELECT, DELETE ON public."Diagram", public."DiagramSaveOperation", public."DiagramVersion" TO archloom_diagrams_cleanup_test;
GRANT SELECT, DELETE ON public."Board", public."BoardSaveOperation" TO archloom_diagrams_cleanup_test;
GRANT SELECT, DELETE ON public."CanvasDocument", public."CanvasSaveOperation", public."CanvasVersion", public."CanvasWriteAuthority" TO archloom_diagrams_cleanup_test;
GRANT SELECT, INSERT ON public."DiagramDeletionTombstone", public."DiagramDeletionQuarantine" TO archloom_diagrams_cleanup_test;
COMMIT;
\else
\warn 'Refused: not the isolated test database'
\quit 3
\endif
