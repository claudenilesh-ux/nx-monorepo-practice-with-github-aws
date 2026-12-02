-- REVIEW ONLY: do not execute without separate approval.
-- Adds the missing portion of the corrected migration. It does not record
-- migration history; verify schema and migration checksum before resolving it.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'archloom_test' OR current_user <> 'archloom_local' THEN
    RAISE EXCEPTION 'Unexpected database identity';
  END IF;
END $$;
LOCK TABLE public."ProjectOutbox" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public._prisma_migrations WHERE migration_name = '20261201090000_outbox_delivery_mode')
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public."ProjectOutbox"'::regclass AND attname = 'deliveryMode' AND atttypid = 'text'::regtype AND NOT attnotnull AND NOT attisdropped)
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public."ProjectOutbox"'::regclass AND conname = 'ProjectOutbox_delivery_mode_check' AND convalidated)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public."ProjectOutbox"'::regclass AND tgname = 'ProjectOutbox_delivery_mode_immutable' AND tgenabled = 'O' AND NOT tgisinternal)
     OR EXISTS (SELECT 1 FROM public."ProjectOutbox" WHERE "deliveryMode" IS NOT NULL)
     OR EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'project_outbox_v2_binding_required') THEN
    RAISE EXCEPTION 'Unexpected migration state; stop and re-review';
  END IF;
END $$;

CREATE FUNCTION public."project_outbox_v2_binding_required"() RETURNS trigger AS $$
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
CREATE TRIGGER "ProjectOutbox_v2_binding_required" BEFORE INSERT OR UPDATE ON public."ProjectOutbox"
  FOR EACH ROW EXECUTE FUNCTION public."project_outbox_v2_binding_required"();
COMMIT;
