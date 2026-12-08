-- V2.03 unit 05 (Amendment A1). Additive only: no existing table, row or constraint changes.

-- The project's Magic Canvas documents. One row per project and scope:
--   scope 'project': the shared board { format, diagrams, edits }, written by Owners and Editors;
--   scope = a Clerk user ID: that member's own conversation { format, messages } (A1.4, P1 a), written only by them.
-- No cross-service foreign key; the deletion tombstone covers it like "Diagram".
CREATE TABLE "Board" (
    "projectId" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,
    CONSTRAINT "Board_pkey" PRIMARY KEY ("projectId", "scope"),
    -- Last-resort invariants; request validation (src/board.ts) is stricter.
    CONSTRAINT "Board_revision_check" CHECK ("revision" >= 1),
    CONSTRAINT "Board_schemaVersion_check" CHECK ("schemaVersion" = 1),
    CONSTRAINT "Board_updatedBy_check" CHECK ("updatedBy" ~ '^user_[A-Za-z0-9]{1,64}$'),
    CONSTRAINT "Board_scope_check" CHECK ("scope" = 'project' OR ("scope" ~ '^user_[A-Za-z0-9]{1,64}$' AND "updatedBy" = "scope")),
    CONSTRAINT "Board_document_check" CHECK (
        jsonb_typeof("document") = 'object'
        AND "document" -> 'format' = '1'::jsonb
        AND CASE WHEN "scope" = 'project'
            THEN jsonb_typeof("document" -> 'diagrams') IS NOT DISTINCT FROM 'array'
                 AND jsonb_typeof("document" -> 'edits') IS NOT DISTINCT FROM 'object'
                 AND NOT "document" ? 'messages'
            ELSE jsonb_typeof("document" -> 'messages') IS NOT DISTINCT FROM 'array'
                 AND NOT "document" ? 'diagrams' AND NOT "document" ? 'edits'
        END
    )
);

-- Receipt of one committed save. RESTRICT keeps the rule that only the cleanup transaction removes a project's rows.
CREATE TABLE "BoardSaveOperation" (
    "projectId" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "operationId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "committedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "BoardSaveOperation_pkey" PRIMARY KEY ("projectId", "operationId"),
    CONSTRAINT "BoardSaveOperation_board_fkey" FOREIGN KEY ("projectId", "scope") REFERENCES "Board"("projectId", "scope") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BoardSaveOperation_revision_check" CHECK ("revision" >= 1),
    CONSTRAINT "BoardSaveOperation_actorId_check" CHECK ("actorId" ~ '^user_[A-Za-z0-9]{1,64}$'),
    CONSTRAINT "BoardSaveOperation_requestHash_check" CHECK ("requestHash" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "BoardSaveOperation_projectId_scope_revision_key" ON "BoardSaveOperation"("projectId", "scope", "revision");
