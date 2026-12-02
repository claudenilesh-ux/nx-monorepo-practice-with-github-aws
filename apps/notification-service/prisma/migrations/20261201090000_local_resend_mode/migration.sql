ALTER TABLE "NotificationJob" DROP CONSTRAINT "NotificationJob_mode_check";
ALTER TABLE "NotificationJob" ADD CONSTRAINT "NotificationJob_mode_check"
  CHECK ("environment" IN ('isolated-test', 'local-development') AND "mode" IN ('mock', 'resend'));
