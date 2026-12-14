import { Prisma } from './generated/client';
import type { Tx } from './diagram-store';

/**
 * V2.03C-U3 (A13, MR11): every table that holds a project's rows, children first (receipts and versions before the row
 * their RESTRICT foreign keys point to; the write authority last). The deletion worker and reconciliation remove exactly
 * these, in one transaction under the project lock and tombstone. Constant identifiers only, never request data.
 */
export const PROJECT_TABLES = [
  'DiagramVersion', 'DiagramSaveOperation', 'Diagram',
  'BoardSaveOperation', 'Board',
  'CanvasVersion', 'CanvasSaveOperation', 'CanvasDocument', 'CanvasWriteAuthority',
] as const;
/** Tables with a projectId column that deletion keeps on purpose: the permanent deletion marker itself. */
const KEPT = ['DiagramDeletionTombstone'];

export type DeletedRows = Record<(typeof PROJECT_TABLES)[number], number>;

export async function deleteProjectRows(tx: Tx, projectId: string): Promise<DeletedRows> {
  const counts = {} as DeletedRows;
  for (const table of PROJECT_TABLES) {
    counts[table] = await tx.$executeRaw`DELETE FROM ${Prisma.raw(`public."${table}"`)} WHERE "projectId" = ${projectId}::uuid`;
  }
  return counts;
}

/**
 * U3.W5: refuse to run when the database has a project table this build does not know (a newer migration), so an older
 * worker stops instead of leaving rows behind; and when a table this build deletes from is missing (an older schema,
 * e.g. before the canvas migration), so a newer worker stops instead of failing every deletion. Reads pg_catalog, not
 * information_schema, which hides tables the role has no privilege on: exactly the tables an older build would miss.
 */
export async function assertKnownProjectTables(tx: Pick<Tx, '$queryRaw'>): Promise<void> {
  const rows = await tx.$queryRaw<{ table: string }[]>`
    SELECT c.relname AS "table" FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND a.attname = 'projectId' AND a.attnum > 0 AND NOT a.attisdropped`;
  const known = new Set<string>([...PROJECT_TABLES, ...KEPT]);
  if (rows.some((r) => !known.has(r.table))) throw new Error('UNKNOWN_PROJECT_TABLE');
  const present = new Set(rows.map((r) => r.table));
  if ([...known].some((t) => !present.has(t))) throw new Error('MISSING_PROJECT_TABLE');
}

/** Every project id that has any stored row and no deletion marker (reconciliation dry-run). */
export const projectsWithRows = Prisma.sql`
  SELECT d."projectId"::text AS "projectId" FROM (${Prisma.join(PROJECT_TABLES.map((t) => Prisma.sql`SELECT "projectId" FROM ${Prisma.raw(`public."${t}"`)}`), ' UNION ')}) d
  WHERE NOT EXISTS (SELECT 1 FROM public."DiagramDeletionTombstone" t WHERE t."projectId" = d."projectId") ORDER BY d."projectId"`;
