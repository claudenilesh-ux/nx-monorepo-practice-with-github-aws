ALTER TABLE "ProjectOutbox" ADD COLUMN "deliveryMode" TEXT;
ALTER TABLE "ProjectOutbox" ADD CONSTRAINT "ProjectOutbox_delivery_mode_check"
  CHECK ("deliveryMode" IS NULL OR ("environment" IS NOT DISTINCT FROM 'local-development' AND "deliveryMode" IN ('mock', 'resend') AND ("payload"->>'schemaVersion') IS NOT DISTINCT FROM '2' AND ("payload"->>'deliveryMode') IS NOT DISTINCT FROM "deliveryMode"));

CREATE FUNCTION "project_outbox_delivery_mode_immutable"() RETURNS trigger AS $$
BEGIN
  IF NEW."deliveryMode" IS DISTINCT FROM OLD."deliveryMode" THEN
    RAISE EXCEPTION 'Project outbox delivery mode is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ProjectOutbox_delivery_mode_immutable" BEFORE UPDATE ON "ProjectOutbox"
  FOR EACH ROW EXECUTE FUNCTION "project_outbox_delivery_mode_immutable"();

-- Existing null-bound rows remain readable, but new or changed v2 payloads
-- must be bound to a matching immutable local delivery mode.
CREATE FUNCTION "project_outbox_v2_binding_required"() RETURNS trigger AS $$
BEGIN
  IF NEW."payload"->>'schemaVersion' = '2'
     AND (TG_OP = 'INSERT' OR NEW."payload" IS DISTINCT FROM OLD."payload")
     AND (NEW."environment" IS DISTINCT FROM 'local-development'
          OR NEW."deliveryMode" IS NULL OR NEW."deliveryMode" NOT IN ('mock', 'resend')
          OR NEW."payload"->>'deliveryMode' IS DISTINCT FROM NEW."deliveryMode") THEN
    RAISE EXCEPTION 'Local v2 outbox delivery mode required' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ProjectOutbox_v2_binding_required" BEFORE INSERT OR UPDATE ON "ProjectOutbox"
  FOR EACH ROW EXECUTE FUNCTION "project_outbox_v2_binding_required"();
