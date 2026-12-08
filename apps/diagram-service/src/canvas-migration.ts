/**
 * V2.03C-U4: the store side of the legacy to canvas migration (u4-legacy-migration.spec.md §2, §2a, §4, §5, §7).
 * Conversion and verification are canvas-core's (`migrateProject`, `verifyMigration`); this file only reads, locks and
 * writes, one project per transaction, under the same guard, project lock and deletion marker as every store.
 *
 * - dry-run and verify: READ ONLY transactions, never as the owner (the database refuses any write either way).
 * - freeze and abort: the owner moves LEGACY -> FROZEN or back, through canvas_set_authority only.
 * - apply: the owner, only in FROZEN; inserts revision 1 and the LEGACY_ARCHITECTURE versions, reads them back and
 *   compares before commit. There is no UPDATE or DELETE statement in this file: an existing document is either
 *   UNCHANGED or a refusal, never replaced. Nothing here moves a project to CANVAS (cutover is U6).
 * Reads Board only where scope = 'project': private chat rows are never selected. Results carry no content.
 */
import { createHash } from 'node:crypto';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import {
  EMPTY_FLOOR, MIGRATION_TOOL, advanceFloor, migrateProject, serializeCanvasDocument, upgradeCanvasDocument, verifyMigration,
  type CanvasDocument, type LegacyProject, type MigrationReport, type MigrationResult, type MigrationStatus,
} from '../../../libs/canvas-core/src';
import { CANVAS_SCHEMA_VERSION, sqlState } from './canvas-document';
import { Tx, guardedTransaction, lockProject } from './diagram-store';
import { PrismaClient } from './generated/client';
import { Identity } from './probe';

export type Mode = 'dry-run' | 'freeze' | 'apply' | 'verify' | 'abort';
export type Status = MigrationStatus | 'UNCHANGED' | 'DELETED' | 'NOT_FROZEN' | 'SOURCE_CHANGED' | 'TIMEOUT' | 'FAILED'
  | 'FROZEN' | 'LEGACY' | 'NOT_LEGACY' | 'VERIFIED' | 'NOT_MIGRATED' | 'MISMATCH';
export type Source = { diagramRevision: number | null; boardRevision: number | null };
/** One project's line (§7). `project` is the id as given; the CLI hashes it unless asked not to. */
export interface ProjectLine {
  project: string; mode: Mode; status: Status; reason?: string; at?: string; authority?: string; source?: Source;
  offset?: [number, number]; revision?: number; sha256?: string; bytes?: number; report?: Omit<MigrationReport, 'status' | 'reason' | 'at'>; ms: number;
}

type Row = { schemaVersion: number; revision: number };
type VersionRow = { id: string; versionNumber: number; sourceRevision: number; name: string; createdBy: string; createdAt: Date; schemaVersion: number; snapshot: unknown };
type Stored = { document: unknown; schemaVersion: number; revision: number; migratedFrom: { diagramRevision?: unknown; boardRevision?: unknown; offset?: unknown; tool?: unknown } | null };
type StoredVersion = { legacyVersionId: string; versionNumber: number; sourceRevision: number; name: string; createdBy: string; createdAt: Date; schemaVersion: number; document: unknown };
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
class Refusal { constructor(readonly status: Status, readonly reason?: string) {} }

/** Every project with legacy visual rows, in a stable order (dry-run, verify and --all). */
export async function legacyProjects(prisma: PrismaClient, expected: Identity): Promise<string[]> {
  return guardedTransaction(prisma, expected)(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const rows = await tx.$queryRaw<{ projectId: string }[]>`
      SELECT "projectId"::text AS "projectId" FROM "Diagram" UNION SELECT "projectId"::text FROM "Board" WHERE "scope" = 'project' ORDER BY 1`;
    return rows.map((r) => r.projectId);
  });
}

async function isOwner(tx: Tx): Promise<boolean> {
  const [row] = await tx.$queryRaw<{ owner: boolean }[]>`
    SELECT session_user = (SELECT pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class c WHERE c.oid = 'public."CanvasWriteAuthority"'::regclass) AS "owner"`;
  return row?.owner === true;
}
const authorityOf = async (tx: Tx, projectId: string) =>
  (await tx.$queryRaw<{ state: string }[]>`SELECT "state" FROM "CanvasWriteAuthority" WHERE "projectId" = ${projectId}::uuid`)[0]?.state ?? 'LEGACY';

/** The legacy rows under the lock. Chat rows (Board scope = a user ID) are never selected. */
async function readLegacy(tx: Tx, projectId: string): Promise<{ project: LegacyProject; source: Source; versions: VersionRow[] }> {
  const [diagram] = await tx.$queryRaw<(Row & { snapshot: unknown })[]>`SELECT "schemaVersion", "revision", "snapshot" FROM "Diagram" WHERE "projectId" = ${projectId}::uuid`;
  const [board] = await tx.$queryRaw<(Row & { document: unknown })[]>`
    SELECT "schemaVersion", "revision", "document" FROM "Board" WHERE "projectId" = ${projectId}::uuid AND "scope" = 'project'`;
  const versions = await tx.$queryRaw<VersionRow[]>`
    SELECT "id"::text AS "id", "versionNumber", "sourceRevision", "name", "createdBy", "createdAt", "schemaVersion", "snapshot"
    FROM "DiagramVersion" WHERE "projectId" = ${projectId}::uuid ORDER BY "versionNumber"`;
  if ([diagram, board, ...versions].some((r) => r && r.schemaVersion !== 1)) throw new Refusal('UNSUPPORTED', 'STORED_SCHEMA');
  return {
    source: { diagramRevision: diagram?.revision ?? null, boardRevision: board?.revision ?? null },
    project: {
      ...(diagram && { diagram: { revision: diagram.revision, snapshot: diagram.snapshot } }),
      ...(board && { board: { revision: board.revision, document: board.document } }),
      versions: versions.map((v) => ({ id: v.id, versionNumber: v.versionNumber, name: v.name, createdBy: v.createdBy, createdAt: v.createdAt.toISOString(), snapshot: v.snapshot })),
    },
    versions,
  };
}

const storedText = (value: unknown, schemaVersion: number): string | undefined => {
  if (schemaVersion !== CANVAS_SCHEMA_VERSION) return undefined;
  const parsed = upgradeCanvasDocument(value);
  return parsed.ok ? serializeCanvasDocument(parsed.document) : undefined;
};
async function readStored(tx: Tx, projectId: string): Promise<{ doc?: Stored; versions: StoredVersion[] }> {
  const [doc] = await tx.$queryRaw<Stored[]>`SELECT "document", "schemaVersion", "revision", "migratedFrom" FROM "CanvasDocument" WHERE "projectId" = ${projectId}::uuid`;
  const versions = await tx.$queryRaw<StoredVersion[]>`
    SELECT "legacyVersionId"::text AS "legacyVersionId", "versionNumber", "sourceRevision", "name", "createdBy", "createdAt", "schemaVersion", "document"
    FROM "CanvasVersion" WHERE "projectId" = ${projectId}::uuid AND "kind" = 'LEGACY_ARCHITECTURE' ORDER BY "versionNumber"`;
  return { doc, versions };
}
const sameSource = (doc: Stored, source: Source) =>
  !!doc.migratedFrom && doc.migratedFrom.diagramRevision === source.diagramRevision && doc.migratedFrom.boardRevision === source.boardRevision;
/** The stored rows equal this result exactly: the document text and every version, row by row. */
function sameRows(stored: { doc?: Stored; versions: StoredVersion[] }, result: MigrationResult, legacy: VersionRow[]): boolean {
  if (!stored.doc || storedText(stored.doc.document, stored.doc.schemaVersion) !== result.text || stored.versions.length !== result.versions.length) return false;
  return result.versions.every((v, i) => {
    const s = stored.versions[i], l = legacy[i];
    return s.legacyVersionId === v.legacyVersionId && s.versionNumber === v.versionNumber && storedText(s.document, s.schemaVersion) === v.text
      && s.sourceRevision === l.sourceRevision && s.name === l.name && s.createdBy === l.createdBy && s.createdAt.getTime() === l.createdAt.getTime();
  });
}
/** §4.5: an existing document is UNCHANGED or refused; never replaced. */
function existing(stored: { doc?: Stored; versions: StoredVersion[] }, source: Source, result: MigrationResult, legacy: VersionRow[]): Status | undefined {
  if (!stored.doc) return stored.versions.length ? 'NOT_DETERMINISTIC' : undefined;
  if (!sameSource(stored.doc, source)) return 'SOURCE_CHANGED';
  return sameRows(stored, result, legacy) ? 'UNCHANGED' : 'NOT_DETERMINISTIC';
}

const line = (projectId: string, mode: Mode, status: Status, extra: Partial<ProjectLine> = {}): Omit<ProjectLine, 'ms'> => ({ project: projectId, mode, status, ...extra });
const reportOf = (r: MigrationReport): Omit<MigrationReport, 'status' | 'reason' | 'at'> => { const rest: Partial<MigrationReport> = { ...r }; delete rest.status; delete rest.reason; delete rest.at; return rest as Omit<MigrationReport, 'status' | 'reason' | 'at'>; };
const converted = (r: MigrationReport, result?: MigrationResult): Partial<ProjectLine> => ({
  ...(r.reason && { reason: r.reason }), ...(r.at && { at: r.at }), offset: r.offset, report: reportOf(r),
  ...(result && { sha256: sha256(result.text), bytes: Buffer.byteLength(result.text, 'utf8') }),
});

/** One project, one transaction, timed; a refusal or failure is that project's line, never another project's. */
async function run(prisma: PrismaClient, expected: Identity, projectId: string, mode: Mode, work: (tx: Tx) => Promise<Omit<ProjectLine, 'ms'>>): Promise<ProjectLine> {
  const started = performance.now(), ms = () => Math.round((performance.now() - started) * 1000) / 1000;
  try {
    const out = await guardedTransaction(prisma, expected)(async (tx) => {
      try { return await work(tx); } catch (e) { if (e instanceof Refusal) return line(projectId, mode, e.status, e.reason ? { reason: e.reason } : {}); throw e; }
    });
    return { ...out, ms: ms() };
  } catch (error) {
    const message = error instanceof Error ? error.message : '', code = (error as { code?: unknown })?.code;
    const state = sqlState(error) ?? /Code: `([0-9A-Z]{5})`/.exec(message)?.[1]; // raw $executeRaw errors carry it only in the message
    const timeout = state === '25P04' || state === '57014' || code === 'P2028' || /timeout|expired|closed/i.test(message);
    return { ...line(projectId, mode, timeout ? 'TIMEOUT' : 'FAILED', state ? { reason: state } : typeof code === 'string' ? { reason: code } : {}), ms: ms() };
  }
}

const readOnly = async (tx: Tx) => {
  await tx.$executeRaw`SET TRANSACTION READ ONLY`;
  if (await isOwner(tx)) throw new Refusal('FAILED', 'OWNER_ROLE'); // §2a: dry-run and verify never run as the owner
};

/** §2 dry-run: what apply would do, from a READ ONLY transaction as the API role. Writes nothing. */
export const dryRun = (prisma: PrismaClient, expected: Identity, projectId: string) => run(prisma, expected, projectId, 'dry-run', async (tx) => {
  await readOnly(tx);
  if (!(await lockProject(tx, projectId, 'shared'))) return line(projectId, 'dry-run', 'DELETED');
  const authority = await authorityOf(tx, projectId), { project, source, versions } = await readLegacy(tx, projectId);
  const m = await migrateProject(project);
  if (m.report.status !== 'MIGRATED' || !m.result) return line(projectId, 'dry-run', m.report.status, { authority, source, ...converted(m.report) });
  const before = existing(await readStored(tx, projectId), source, m.result, versions);
  return line(projectId, 'dry-run', before ?? 'MIGRATED', { authority, source, ...converted(m.report, m.result) });
});

/** §2 verify: V1-V4 again on the stored rows against the current legacy rows, and the stored text equal to a fresh conversion. */
export const verify = (prisma: PrismaClient, expected: Identity, projectId: string) => run(prisma, expected, projectId, 'verify', async (tx) => {
  await readOnly(tx);
  if (!(await lockProject(tx, projectId, 'shared'))) return line(projectId, 'verify', 'DELETED');
  const authority = await authorityOf(tx, projectId), { project, source, versions } = await readLegacy(tx, projectId), stored = await readStored(tx, projectId);
  if (!stored.doc) return line(projectId, 'verify', 'NOT_MIGRATED', { authority, source });
  if (!sameSource(stored.doc, source)) return line(projectId, 'verify', 'SOURCE_CHANGED', { authority, source });
  const m = await migrateProject(project);
  if (!m.result || !sameRows(stored, m.result, versions)) return line(projectId, 'verify', 'MISMATCH', { authority, source, ...converted(m.report, m.result) });
  const offset = stored.doc.migratedFrom?.offset as [number, number];
  const parsed = upgradeCanvasDocument(stored.doc.document), document = (parsed as { document: CanvasDocument }).document;
  const asStored: MigrationResult = {
    document, text: m.result.text,
    versions: stored.versions.map((v) => ({ legacyVersionId: v.legacyVersionId, versionNumber: v.versionNumber, document: (upgradeCanvasDocument(v.document) as { document: CanvasDocument }).document, text: storedText(v.document, v.schemaVersion) ?? '' })),
  };
  const checked = await verifyMigration(project, asStored, { ...m.report, offset });
  if (!checked.ok) return line(projectId, 'verify', 'MISMATCH', { authority, source, ...(checked as { reason: string; at: string }) });
  return line(projectId, 'verify', 'VERIFIED', { authority, source, revision: stored.doc.revision, ...converted(m.report, m.result) });
});

/** §2a: writing modes only as the migration role (the owner of CanvasWriteAuthority), checked before anything else */
async function asOwner(tx: Tx) { if (!(await isOwner(tx))) throw new Refusal('FAILED', 'NOT_OWNER'); }
const hasLegacy = async (tx: Tx, projectId: string) => (await tx.$queryRaw<{ found: boolean }[]>`
  SELECT (EXISTS (SELECT 1 FROM "Diagram" WHERE "projectId" = ${projectId}::uuid)
    OR EXISTS (SELECT 1 FROM "Board" WHERE "projectId" = ${projectId}::uuid AND "scope" = 'project')) AS "found"`)[0]?.found === true;

/** §2a freeze (U4-Q5): LEGACY -> FROZEN for a project with legacy rows. Legacy visual writes are refused from then on (UC001). */
export const freeze = (prisma: PrismaClient, expected: Identity, projectId: string) => run(prisma, expected, projectId, 'freeze', async (tx) => {
  await asOwner(tx);
  if (!(await lockProject(tx, projectId, 'exclusive'))) return line(projectId, 'freeze', 'DELETED');
  if (!(await hasLegacy(tx, projectId))) return line(projectId, 'freeze', 'EMPTY');
  const state = await authorityOf(tx, projectId);
  if (state !== 'LEGACY') return line(projectId, 'freeze', 'NOT_LEGACY', { authority: state });
  await tx.$executeRaw`SELECT public."canvas_set_authority"(${projectId}::uuid, 'LEGACY', 'FROZEN', 'MIGRATION_FREEZE')`;
  return line(projectId, 'freeze', 'FROZEN', { authority: 'FROZEN' });
});

/** §2 abort: FROZEN -> LEGACY. A staged document stays inert; a later apply refuses it once the legacy rows change (U4-Q7). */
export const abort = (prisma: PrismaClient, expected: Identity, projectId: string) => run(prisma, expected, projectId, 'abort', async (tx) => {
  await asOwner(tx);
  if (!(await lockProject(tx, projectId, 'exclusive'))) return line(projectId, 'abort', 'DELETED');
  const state = await authorityOf(tx, projectId);
  if (state !== 'FROZEN') return line(projectId, 'abort', 'NOT_FROZEN', { authority: state });
  await tx.$executeRaw`SELECT public."canvas_set_authority"(${projectId}::uuid, 'FROZEN', 'LEGACY', 'MIGRATION_ABORT')`;
  return line(projectId, 'abort', 'LEGACY', { authority: 'LEGACY' });
});

/** §4 apply: convert and verify under the lock, insert revision 1 and the versions, read back, then commit. */
export const apply = (prisma: PrismaClient, expected: Identity, projectId: string) => run(prisma, expected, projectId, 'apply', async (tx) => {
  await asOwner(tx);
  if (!(await lockProject(tx, projectId, 'exclusive'))) return line(projectId, 'apply', 'DELETED');
  const authority = await authorityOf(tx, projectId);
  if (authority !== 'FROZEN') return line(projectId, 'apply', 'NOT_FROZEN', { authority });
  const { project, source, versions } = await readLegacy(tx, projectId), m = await migrateProject(project);
  if (m.report.status !== 'MIGRATED' || !m.result) return line(projectId, 'apply', m.report.status, { authority, source, ...converted(m.report) });
  const result = m.result, before = existing(await readStored(tx, projectId), source, result, versions);
  if (before) return line(projectId, 'apply', before, { authority, source, ...converted(m.report, result) });

  const migratedFrom = JSON.stringify({ diagramRevision: source.diagramRevision, boardRevision: source.boardRevision, offset: m.report.offset, tool: MIGRATION_TOOL });
  const identity = JSON.stringify(advanceFloor(EMPTY_FLOOR, result.document, 1));
  await tx.$executeRaw`
    INSERT INTO "CanvasDocument" ("projectId", "document", "schemaVersion", "revision", "identity", "migratedFrom", "createdAt", "updatedAt", "updatedBy")
    SELECT ${projectId}::uuid, ${result.text}::jsonb, ${CANVAS_SCHEMA_VERSION}::int, 1, ${identity}::jsonb, ${migratedFrom}::jsonb, t.now, t.now, 'migration'
    FROM (SELECT clock_timestamp() AS now) t`;
  for (const [i, v] of result.versions.entries()) {
    const legacy = versions[i], requestHash = sha256(JSON.stringify(['MIGRATE_LEGACY_VERSION', projectId, v.legacyVersionId, v.text]));
    await tx.$executeRaw`
      INSERT INTO "CanvasVersion" ("id", "projectId", "versionNumber", "sourceRevision", "name", "document", "schemaVersion", "kind", "legacyVersionId", "createdBy", "createdAt", "operationId", "requestHash")
      VALUES (gen_random_uuid(), ${projectId}::uuid, ${v.versionNumber}::int, ${legacy.sourceRevision}::int, ${legacy.name}, ${v.text}::jsonb, ${CANVAS_SCHEMA_VERSION}::int,
        'LEGACY_ARCHITECTURE', ${v.legacyVersionId}::uuid, ${legacy.createdBy}, ${legacy.createdAt.toISOString()}::timestamptz, ${v.legacyVersionId}::uuid, ${requestHash})`;
  }
  // §4.7 read back in the same transaction: a difference rolls everything back
  const back = await readStored(tx, projectId);
  if (back.doc?.revision !== 1 || !sameSource(back.doc, source) || !sameRows(back, result, versions)) throw new Error('Read-back differs from the verified result');
  return line(projectId, 'apply', 'MIGRATED', { authority, source, revision: 1, ...converted(m.report, result) });
});

export const MODES: Record<Mode, typeof apply> = { 'dry-run': dryRun, freeze, apply, verify, abort };

/** §7 summary: totals per status, sizes, and per-project timing (U4.B1: median and p95). */
export function summarize(lines: ProjectLine[]) {
  const by = (k: Status) => lines.filter((l) => l.status === k).length, ms = lines.map((l) => l.ms).sort((a, b) => a - b);
  const at = (q: number) => (ms.length ? ms[Math.min(ms.length - 1, Math.ceil(q * ms.length) - 1)] : 0);
  const sum = (f: (l: ProjectLine) => number | undefined) => lines.reduce((t, l) => t + (f(l) ?? 0), 0);
  return {
    projects: lines.length, statuses: Object.fromEntries([...new Set(lines.map((l) => l.status))].sort().map((s) => [s, by(s)])),
    elements: sum((l) => l.report && l.report.counts.lessonElements + l.report.counts.learnerElements + l.report.counts.nodes + l.report.counts.connections),
    lessons: sum((l) => l.report?.counts.lessons), versions: sum((l) => l.report?.counts.versions), bytes: sum((l) => l.bytes),
    msMedian: at(0.5), msP95: at(0.95),
  };
}
