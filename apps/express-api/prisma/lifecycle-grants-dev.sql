-- Feature 13.07 R10: ordinary local-development Project Service role on the lifecycle outbox, the twin of
-- lifecycle-grants-test.sql. Applied by the administrator after migrations 20261204100000 and 20261204120000, ONLY in the
-- separately authorized activation step of the runbook. No DELETE or TRUNCATE: published events are retained for
-- controlled replay. Refuses any database but archloom.
\set ON_ERROR_STOP on
SELECT current_database() = 'archloom' AS is_dev_database \gset
\if :is_dev_database
GRANT SELECT, INSERT, UPDATE ON public."ProjectLifecycleOutbox" TO archloom_project_dev;
\else
\warn 'Refused: not the local development project database'
\quit 3
\endif
