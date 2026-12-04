-- Feature 13.06. Additive only: existing "Diagram" and "DiagramSaveOperation" rows and constraints are untouched.

-- Immutable manual checkpoint. RESTRICT keeps the existing rule that only the cleanup transaction removes a project's rows.
CREATE TABLE "DiagramVersion" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "sourceRevision" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "operationId" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    CONSTRAINT "DiagramVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DiagramVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Diagram"("projectId") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DiagramVersion_versionNumber_check" CHECK ("versionNumber" BETWEEN 1 AND 2147483647),
    CONSTRAINT "DiagramVersion_sourceRevision_check" CHECK ("sourceRevision" >= 1),
    CONSTRAINT "DiagramVersion_name_check" CHECK (char_length("name") BETWEEN 1 AND 100 AND "name" = btrim("name") AND "name" !~ '[[:cntrl:]]'),
    CONSTRAINT "DiagramVersion_schemaVersion_check" CHECK ("schemaVersion" = 1),
    CONSTRAINT "DiagramVersion_createdBy_check" CHECK ("createdBy" ~ '^user_[A-Za-z0-9]{1,64}$'),
    CONSTRAINT "DiagramVersion_requestHash_check" CHECK ("requestHash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "DiagramVersion_snapshot_check" CHECK (
        jsonb_typeof("snapshot") = 'object'
        AND jsonb_typeof("snapshot" -> 'nodes') IS NOT DISTINCT FROM 'array'
        AND jsonb_typeof("snapshot" -> 'edges') IS NOT DISTINCT FROM 'array'
    )
);
CREATE UNIQUE INDEX "DiagramVersion_projectId_versionNumber_key" ON "DiagramVersion"("projectId", "versionNumber");
CREATE UNIQUE INDEX "DiagramVersion_projectId_operationId_key" ON "DiagramVersion"("projectId", "operationId");

-- No history edits, by any role: grants already withhold UPDATE; this also covers the table owner.
CREATE FUNCTION "diagram_version_immutable"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Diagram versions are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "DiagramVersion_immutable" BEFORE UPDATE ON "DiagramVersion"
  FOR EACH ROW EXECUTE FUNCTION "diagram_version_immutable"();

-- Permanent deletion marker: no expiry, no graph content. One deletion identity per project.
CREATE TABLE "DiagramDeletionTombstone" (
    "projectId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "deletedAt" TIMESTAMPTZ(3) NOT NULL,
    "processedAt" TIMESTAMPTZ(3) NOT NULL,
    "provenance" TEXT NOT NULL,
    "sourceTopic" TEXT,
    "sourcePartition" INTEGER,
    "sourceOffset" TEXT,
    CONSTRAINT "DiagramDeletionTombstone_pkey" PRIMARY KEY ("projectId"),
    CONSTRAINT "DiagramDeletionTombstone_fingerprint_check" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "DiagramDeletionTombstone_provenance_check" CHECK ("provenance" IN ('KAFKA', 'RECONCILIATION')),
    CONSTRAINT "DiagramDeletionTombstone_source_check" CHECK (
        ("provenance" = 'KAFKA' AND "sourceTopic" IS NOT NULL AND "sourcePartition" >= 0 AND "sourceOffset" ~ '^[0-9]{1,20}$')
        OR ("provenance" = 'RECONCILIATION' AND "sourceTopic" IS NULL AND "sourcePartition" IS NULL AND "sourceOffset" IS NULL))
);
CREATE UNIQUE INDEX "DiagramDeletionTombstone_eventId_key" ON "DiagramDeletionTombstone"("eventId");

CREATE FUNCTION "diagram_tombstone_immutable"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Deletion tombstones are permanent';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "DiagramDeletionTombstone_immutable" BEFORE UPDATE OR DELETE ON "DiagramDeletionTombstone"
  FOR EACH ROW EXECUTE FUNCTION "diagram_tombstone_immutable"();

-- Sanitized record of a lifecycle event that could not be applied: source coordinates, reason and payload hash only.
CREATE TABLE "DiagramDeletionQuarantine" (
    "id" UUID NOT NULL,
    "topic" TEXT NOT NULL,
    "partition" INTEGER NOT NULL,
    "offset" TEXT NOT NULL,
    "reason" VARCHAR(64) NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "DiagramDeletionQuarantine_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DiagramDeletionQuarantine_partition_check" CHECK ("partition" >= 0),
    CONSTRAINT "DiagramDeletionQuarantine_offset_check" CHECK ("offset" ~ '^[0-9]{1,20}$'),
    CONSTRAINT "DiagramDeletionQuarantine_reason_check" CHECK ("reason" ~ '^[A-Z_]{1,64}$'),
    CONSTRAINT "DiagramDeletionQuarantine_payloadHash_check" CHECK ("payloadHash" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "DiagramDeletionQuarantine_topic_partition_offset_key" ON "DiagramDeletionQuarantine"("topic", "partition", "offset");
