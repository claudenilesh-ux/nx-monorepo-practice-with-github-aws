ALTER TABLE "ProjectOutbox" DROP CONSTRAINT "ProjectOutbox_delivery_mode_check";
ALTER TABLE "ProjectOutbox" ADD CONSTRAINT "ProjectOutbox_delivery_mode_check"
  CHECK ("deliveryMode" IS NULL OR ("environment" IS NOT DISTINCT FROM 'local-development' AND "deliveryMode" IN ('mock', 'smtp') AND ("payload"->>'schemaVersion') IS NOT DISTINCT FROM '2' AND ("payload"->>'deliveryMode') IS NOT DISTINCT FROM "deliveryMode"));

-- Same rule as before; 'smtp' replaces 'resend', which no outbox row ever used.
CREATE OR REPLACE FUNCTION "project_outbox_v2_binding_required"() RETURNS trigger AS $$
BEGIN
  IF NEW."payload"->>'schemaVersion' = '2'
     AND (TG_OP = 'INSERT' OR NEW."payload" IS DISTINCT FROM OLD."payload")
     AND (NEW."environment" IS DISTINCT FROM 'local-development'
          OR NEW."deliveryMode" IS NULL OR NEW."deliveryMode" NOT IN ('mock', 'smtp')
          OR NEW."payload"->>'deliveryMode' IS DISTINCT FROM NEW."deliveryMode") THEN
    RAISE EXCEPTION 'Local v2 outbox delivery mode required' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
