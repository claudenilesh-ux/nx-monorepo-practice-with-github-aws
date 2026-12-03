-- Runtime grants for the isolated test role, applied by the administrator after the migration, with explicit approval.
-- The normal-development role (archloom_diagrams_dev) gets nothing until the 13.06 deletion lifecycle is accepted.
-- Deliberately absent: DELETE/TRUNCATE on "Diagram", UPDATE on receipts and on "projectId"/"createdAt", any "_prisma_migrations" access.
\set ON_ERROR_STOP on
SELECT current_database() = 'archloom_diagrams_test' AS is_test_database \gset
\if :is_test_database
BEGIN;
GRANT SELECT, INSERT ON public."Diagram" TO archloom_diagrams_test;
GRANT UPDATE ("snapshot", "schemaVersion", "revision", "updatedAt", "updatedBy") ON public."Diagram" TO archloom_diagrams_test;
GRANT SELECT, INSERT, DELETE ON public."DiagramSaveOperation" TO archloom_diagrams_test;
COMMIT;
\else
\warn 'Refused: not the isolated test database'
\quit 3
\endif
