-- Feature 13.06 R8. Additive: the notification ProjectOutbox, its triggers and existing rows are untouched.
CREATE TABLE "ProjectLifecycleOutbox" (
  "eventId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "eventType" TEXT NOT NULL,
  "environment" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "occurredAt" TIMESTAMPTZ(3) NOT NULL,
  "status" "ProjectOutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimToken" UUID,
  "leaseExpiresAt" TIMESTAMPTZ(3),
  "lastErrorCode" VARCHAR(64),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedAt" TIMESTAMPTZ(3),
  CONSTRAINT "ProjectLifecycleOutbox_pkey" PRIMARY KEY ("eventId"),
  CONSTRAINT "ProjectLifecycleOutbox_eventType_check" CHECK ("eventType" = 'PROJECT_DELETED'),
  CONSTRAINT "ProjectLifecycleOutbox_environment_check" CHECK ("environment" IN ('isolated-test')),
  CONSTRAINT "ProjectLifecycleOutbox_payload_check" CHECK (
    jsonb_typeof("payload") = 'object'
    AND ("payload"->>'eventId') IS NOT DISTINCT FROM "eventId"::text
    AND ("payload"->>'projectId') IS NOT DISTINCT FROM "projectId"::text
    AND ("payload"->>'eventType') IS NOT DISTINCT FROM "eventType"
    AND ("payload"->'schemaVersion') IS NOT DISTINCT FROM '1'::jsonb
    AND "payload" ?& ARRAY['eventId', 'eventType', 'schemaVersion', 'projectId', 'occurredAt']
    AND ("payload" - ARRAY['eventId', 'eventType', 'schemaVersion', 'projectId', 'occurredAt']) = '{}'::jsonb),
  CONSTRAINT "ProjectLifecycleOutbox_attemptCount_check" CHECK ("attemptCount" >= 0),
  CONSTRAINT "ProjectLifecycleOutbox_published_check" CHECK (("status" = 'PUBLISHED') = ("publishedAt" IS NOT NULL)),
  CONSTRAINT "ProjectLifecycleOutbox_claim_check" CHECK (("status" = 'PROCESSING') = ("claimToken" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL))
);
CREATE UNIQUE INDEX "ProjectLifecycleOutbox_projectId_key" ON "ProjectLifecycleOutbox"("projectId");
CREATE INDEX "ProjectLifecycleOutbox_status_nextAttemptAt_idx" ON "ProjectLifecycleOutbox"("status", "nextAttemptAt");
CREATE INDEX "ProjectLifecycleOutbox_status_leaseExpiresAt_idx" ON "ProjectLifecycleOutbox"("status", "leaseExpiresAt");

-- One deletion identity per project, immutable event and environment; retained after publication (no DELETE).
CREATE FUNCTION "project_lifecycle_outbox_immutable"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Project lifecycle events are retained';
  END IF;
  IF NEW."eventId" IS DISTINCT FROM OLD."eventId" OR NEW."projectId" IS DISTINCT FROM OLD."projectId"
     OR NEW."eventType" IS DISTINCT FROM OLD."eventType" OR NEW."environment" IS DISTINCT FROM OLD."environment"
     OR NEW."payload" IS DISTINCT FROM OLD."payload" OR NEW."occurredAt" IS DISTINCT FROM OLD."occurredAt"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" OR (OLD."status" = 'PUBLISHED' AND NEW."status" <> 'PUBLISHED') THEN
    RAISE EXCEPTION 'Project lifecycle event identity is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ProjectLifecycleOutbox_immutable" BEFORE UPDATE OR DELETE ON "ProjectLifecycleOutbox"
  FOR EACH ROW EXECUTE FUNCTION "project_lifecycle_outbox_immutable"();
