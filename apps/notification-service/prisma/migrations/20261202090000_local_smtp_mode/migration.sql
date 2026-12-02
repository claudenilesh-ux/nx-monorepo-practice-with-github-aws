-- Historical isolated 'resend' jobs stay valid and unchanged. Real delivery is now 'smtp', local only.
ALTER TABLE "NotificationJob" DROP CONSTRAINT "NotificationJob_mode_check";
ALTER TABLE "NotificationJob" ADD CONSTRAINT "NotificationJob_mode_check"
  CHECK (("environment" = 'isolated-test' AND "mode" IN ('mock', 'resend')) OR
         ("environment" = 'local-development' AND "mode" IN ('mock', 'smtp')));
