-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Diagram" (
    "projectId" UUID NOT NULL,
    "snapshot" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Diagram_pkey" PRIMARY KEY ("projectId")
);

-- CreateTable
CREATE TABLE "DiagramSaveOperation" (
    "projectId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "committedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DiagramSaveOperation_pkey" PRIMARY KEY ("projectId","operationId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DiagramSaveOperation_projectId_revision_key" ON "DiagramSaveOperation"("projectId", "revision");

-- AddForeignKey
ALTER TABLE "DiagramSaveOperation" ADD CONSTRAINT "DiagramSaveOperation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Diagram"("projectId") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Last-resort invariants; request validation is stricter. Not expressible in the Prisma schema.
ALTER TABLE "Diagram"
    ADD CONSTRAINT "Diagram_revision_check" CHECK ("revision" >= 1),
    ADD CONSTRAINT "Diagram_schemaVersion_check" CHECK ("schemaVersion" = 1),
    ADD CONSTRAINT "Diagram_updatedBy_check" CHECK ("updatedBy" ~ '^user_[A-Za-z0-9]{1,64}$'),
    ADD CONSTRAINT "Diagram_snapshot_check" CHECK (
        jsonb_typeof("snapshot") = 'object'
        AND jsonb_typeof("snapshot" -> 'nodes') IS NOT DISTINCT FROM 'array'
        AND jsonb_typeof("snapshot" -> 'edges') IS NOT DISTINCT FROM 'array'
    );

ALTER TABLE "DiagramSaveOperation"
    ADD CONSTRAINT "DiagramSaveOperation_revision_check" CHECK ("revision" >= 1),
    ADD CONSTRAINT "DiagramSaveOperation_actorId_check" CHECK ("actorId" ~ '^user_[A-Za-z0-9]{1,64}$'),
    ADD CONSTRAINT "DiagramSaveOperation_requestHash_check" CHECK ("requestHash" ~ '^[0-9a-f]{64}$');
