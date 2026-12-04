-- Feature 13.06: isolated Project Service role on the lifecycle outbox, applied by the administrator after the migration.
-- No DELETE or TRUNCATE: published events are retained for controlled replay. Refuses any database but archloom_test.
\set ON_ERROR_STOP on
SELECT current_database() = 'archloom_test' AS is_test_database \gset
\if :is_test_database
GRANT SELECT, INSERT, UPDATE ON public."ProjectLifecycleOutbox" TO archloom_project_test;
\else
\warn 'Refused: not the isolated test database'
\quit 3
\endif
