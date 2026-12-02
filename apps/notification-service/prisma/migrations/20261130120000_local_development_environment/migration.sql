ALTER TABLE "NotificationJob" DROP CONSTRAINT "NotificationJob_mode_check";
ALTER TABLE "NotificationJob" ADD CONSTRAINT "NotificationJob_mode_check"
  CHECK (("environment" = 'isolated-test' AND "mode" IN ('mock', 'resend')) OR
         ("environment" = 'local-development' AND "mode" = 'mock'));

ALTER TABLE "FailureOutbox" ADD COLUMN "environment" TEXT;
ALTER TABLE "FailureOutbox" ADD CONSTRAINT "FailureOutbox_environment_check"
  CHECK ("environment" IS NULL OR "environment" IN ('isolated-test', 'local-development'));

CREATE FUNCTION "failure_outbox_environment_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."environment" IS DISTINCT FROM OLD."environment" THEN
    RAISE EXCEPTION 'Failure outbox environment is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FailureOutbox_environment_immutable" BEFORE UPDATE ON "FailureOutbox"
  FOR EACH ROW EXECUTE FUNCTION "failure_outbox_environment_immutable"();
