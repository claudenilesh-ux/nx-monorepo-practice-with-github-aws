ALTER TABLE "NotificationJob" DROP CONSTRAINT "NotificationJob_mode_check";
ALTER TABLE "NotificationJob" ADD CONSTRAINT "NotificationJob_mode_check" CHECK ("mode" IN ('mock', 'resend') AND "environment" = 'isolated-test');
CREATE FUNCTION "notification_job_binding_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."mode" IS DISTINCT FROM OLD."mode" OR NEW."environment" IS DISTINCT FROM OLD."environment" THEN
    RAISE EXCEPTION 'Notification job binding is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "NotificationJob_binding_immutable" BEFORE UPDATE ON "NotificationJob"
  FOR EACH ROW EXECUTE FUNCTION "notification_job_binding_immutable"();
