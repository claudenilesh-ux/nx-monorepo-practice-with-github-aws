-- C2a.2 (c2a-story-contract.proposal.md rev 3 §11.1): canvas rows and versions may hold format 1 or 2, and a document's
-- `format` must be a number equal to its row's `schemaVersion`. `IS NOT DISTINCT FROM` makes a missing or null format
-- fail the check (the old `= '1'::jsonb` let a missing format through, F26). Constraints only: no data is rewritten,
-- every existing row has format 1 and schemaVersion 1. Format 2 stays unreachable until the server writes it (C2a.3+).
-- Revert (separate migration, only while no format-2 row exists): restore `schemaVersion = 1` and format 1.
-- One explicit transaction: Prisma applies a migration file without one, so a failure in the second ALTER would
-- otherwise leave the first table changed (rehearsed 2026-12-14). Any violating row aborts both, nothing changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CanvasDocument"
  DROP CONSTRAINT "CanvasDocument_schemaVersion_check",
  ADD CONSTRAINT "CanvasDocument_schemaVersion_check" CHECK ("schemaVersion" IN (1, 2)),
  DROP CONSTRAINT "CanvasDocument_document_check",
  ADD CONSTRAINT "CanvasDocument_document_check" CHECK (
      jsonb_typeof("document") = 'object'
      AND jsonb_typeof("document" -> 'format') IS NOT DISTINCT FROM 'number'
      AND ("document" -> 'format') IS NOT DISTINCT FROM to_jsonb("schemaVersion")
      AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof("document" -> 'frames') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof("document" -> 'lessons') IS NOT DISTINCT FROM 'array');
ALTER TABLE "CanvasVersion"
  DROP CONSTRAINT "CanvasVersion_schemaVersion_check",
  ADD CONSTRAINT "CanvasVersion_schemaVersion_check" CHECK ("schemaVersion" IN (1, 2)),
  DROP CONSTRAINT "CanvasVersion_document_check",
  ADD CONSTRAINT "CanvasVersion_document_check" CHECK (
      jsonb_typeof("document") = 'object'
      AND jsonb_typeof("document" -> 'format') IS NOT DISTINCT FROM 'number'
      AND ("document" -> 'format') IS NOT DISTINCT FROM to_jsonb("schemaVersion")
      AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array');
COMMIT;
