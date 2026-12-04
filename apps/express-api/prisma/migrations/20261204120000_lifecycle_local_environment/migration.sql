-- Feature 13.07 R8/R9 (developer-approved additive migration). Widens only the accepted environment values of the
-- lifecycle outbox so the ordinary local-development profile can record PROJECT_DELETED events. Existing rows, columns,
-- indexes, triggers (environment stays immutable) and grants are untouched; nothing is deleted or rewritten.
ALTER TABLE "ProjectLifecycleOutbox" DROP CONSTRAINT "ProjectLifecycleOutbox_environment_check";
ALTER TABLE "ProjectLifecycleOutbox" ADD CONSTRAINT "ProjectLifecycleOutbox_environment_check"
  CHECK ("environment" IN ('isolated-test', 'local-development'));
