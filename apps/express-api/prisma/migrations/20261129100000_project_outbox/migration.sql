CREATE TYPE "ProjectOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PUBLISHED');
CREATE TABLE "ProjectOutbox" (
  "eventId" UUID NOT NULL,
  "grantId" UUID NOT NULL,
  "payload" JSONB NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "status" "ProjectOutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimToken" UUID,
  "leaseExpiresAt" TIMESTAMP(3),
  "lastErrorCode" VARCHAR(64),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "publishedAt" TIMESTAMP(3),
  CONSTRAINT "ProjectOutbox_pkey" PRIMARY KEY ("eventId")
);
CREATE UNIQUE INDEX "ProjectOutbox_grantId_key" ON "ProjectOutbox"("grantId");
CREATE INDEX "ProjectOutbox_status_nextAttemptAt_idx" ON "ProjectOutbox"("status", "nextAttemptAt");
CREATE INDEX "ProjectOutbox_status_leaseExpiresAt_idx" ON "ProjectOutbox"("status", "leaseExpiresAt");
