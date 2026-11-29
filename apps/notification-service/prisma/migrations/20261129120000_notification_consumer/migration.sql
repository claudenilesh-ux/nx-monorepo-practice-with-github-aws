-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "NotificationJob" (
    "eventId" UUID NOT NULL,
    "grantId" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "projectId" UUID NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "environment" TEXT NOT NULL DEFAULT 'isolated-test',
    "mode" TEXT NOT NULL DEFAULT 'mock',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationJob_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "EventQuarantine" (
    "id" UUID NOT NULL,
    "topic" TEXT NOT NULL,
    "partition" INTEGER NOT NULL,
    "offset" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventQuarantine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FailureOutbox" (
    "id" UUID NOT NULL,
    "quarantineId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FailureOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsumerGroupRegistry" (
    "groupId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsumerGroupRegistry_pkey" PRIMARY KEY ("groupId")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationJob_grantId_key" ON "NotificationJob"("grantId");

-- CreateIndex
CREATE INDEX "NotificationJob_status_expiresAt_idx" ON "NotificationJob"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "NotificationJob_projectId_idx" ON "NotificationJob"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "EventQuarantine_topic_partition_offset_key" ON "EventQuarantine"("topic", "partition", "offset");

-- CreateIndex
CREATE UNIQUE INDEX "FailureOutbox_quarantineId_key" ON "FailureOutbox"("quarantineId");

-- AddForeignKey
ALTER TABLE "FailureOutbox" ADD CONSTRAINT "FailureOutbox_quarantineId_fkey" FOREIGN KEY ("quarantineId") REFERENCES "EventQuarantine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
