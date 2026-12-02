ALTER TABLE "ProjectOutbox" ADD COLUMN "environment" TEXT;
ALTER TABLE "ProjectOutbox" ADD CONSTRAINT "ProjectOutbox_environment_check"
  CHECK ("environment" IS NULL OR "environment" IN ('isolated-test', 'local-development'));

CREATE FUNCTION "project_outbox_environment_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."environment" IS DISTINCT FROM OLD."environment" THEN
    RAISE EXCEPTION 'Project outbox environment is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ProjectOutbox_environment_immutable" BEFORE UPDATE ON "ProjectOutbox"
  FOR EACH ROW EXECUTE FUNCTION "project_outbox_environment_immutable"();
