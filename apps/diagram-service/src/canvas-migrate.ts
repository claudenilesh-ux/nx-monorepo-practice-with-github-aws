/**
 * V2.03C-U4 entry point (u4-legacy-migration.spec.md §2): `nx run diagram-service:canvas-migrate -- [options]`.
 *
 *   --mode=dry-run|freeze|apply|verify|abort   default dry-run (read only)
 *   --target=test|development                  default test (archloom_diagrams_test, RUN_DATABASE_TESTS=1)
 *   --projects=<uuid>,<uuid> | --all           development needs one of them; writing modes need one of them
 *   --confirm=<count>                          freeze, apply and abort: the number of projects in the printed plan
 *   --ids                                      print project ids raw (default: the first 12 hex of their SHA-256)
 *
 * dry-run and verify use the API role (DIAGRAM_DATABASE_URL); freeze, apply and abort the migration role (the owner,
 * CANVAS_OWNER_URL), each checked against its database and role. Credentials come only from the environment or the
 * git-ignored apps/diagram-service/.env.migration.local. Output: JSON lines with ids, counts, reasons, paths and
 * fingerprints only, never document content, URLs or credentials. Nothing here moves a project to CANVAS (U6).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { MODES, legacyProjects, summarize, type Mode, type ProjectLine } from './canvas-migration';
import { loadRuntimeConfig } from './config';
import { PrismaClient } from './generated/client';
import { ADMIN_ROLE, DEV_DATABASE, TEST_DATABASE, expectedIdentity, validateMigrationTarget } from './target';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WRITING: Mode[] = ['freeze', 'apply', 'abort'];

export interface Options { mode: Mode; target: 'test' | 'development'; projects?: string[]; all: boolean; confirm?: number; ids: boolean }
export function parseArgs(argv: string[]): Options {
  const value = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  for (const a of argv) if (!/^--(mode|target|projects|confirm)=/.test(a) && a !== '--all' && a !== '--ids') throw new Error(`Unknown option ${a.split('=')[0]}`);
  const mode = (value('mode') ?? 'dry-run') as Mode, target = (value('target') ?? 'test') as Options['target'];
  if (!(mode in MODES)) throw new Error('Invalid --mode');
  if (target !== 'test' && target !== 'development') throw new Error('Invalid --target');
  const projects = value('projects')?.split(','), all = argv.includes('--all'), confirm = value('confirm');
  if (projects && (all || !projects.length || projects.some((p) => !UUID.test(p)) || new Set(projects).size !== projects.length)) throw new Error('Invalid --projects');
  if ((target === 'development' || WRITING.includes(mode)) && !projects && !all) throw new Error('Name the projects (--projects=...) or pass --all');
  if (confirm !== undefined && !/^\d+$/.test(confirm)) throw new Error('Invalid --confirm');
  return { mode, target, ...(projects && { projects }), all, ...(confirm !== undefined && { confirm: Number(confirm) }), ids: argv.includes('--ids') };
}

const client = (url: string, timeoutMs: number) =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: timeoutMs, query_timeout: timeoutMs, statement_timeout: timeoutMs }) });
const shown = (id: string, raw: boolean) => (raw ? id : createHash('sha256').update(id).digest('hex').slice(0, 12));
const out = (o: unknown) => console.log(JSON.stringify(o));

async function main() {
  const options = parseArgs(process.argv.slice(2)), test = options.target === 'test';
  if (test !== (process.env.RUN_DATABASE_TESTS === '1')) throw new Error('--target=test needs RUN_DATABASE_TESTS=1; --target=development needs it unset');
  config({ path: resolve(process.cwd(), 'apps/diagram-service/.env.migration.local'), quiet: true });
  const runtime = loadRuntimeConfig(); // the API role on the target's database, loopback only
  const writing = WRITING.includes(options.mode), database = test ? TEST_DATABASE : DEV_DATABASE;
  let url = runtime.url;
  if (writing) {
    url = process.env.CANVAS_OWNER_URL ?? '';
    validateMigrationTarget(url, database, process.env); // the administrator (owner) on exactly this database
  }
  const expected = expectedIdentity(url);
  if (expected.database !== database || (writing && expected.role !== ADMIN_ROLE) || (!writing && expected.role === ADMIN_ROLE)) throw new Error('Unexpected database target');

  const prisma = client(url, runtime.timeoutMs);
  try {
    const projects = options.projects ?? (await legacyProjects(prisma, expected));
    out({ code: 'CANVAS_MIGRATION_PLAN', mode: options.mode, target: options.target, database, role: expected.role, projects: projects.length });
    if (writing && options.confirm !== projects.length) {
      out({ code: 'CANVAS_MIGRATION_NOT_CONFIRMED', expected: projects.length });
      process.exitCode = 2;
      return;
    }
    const lines: ProjectLine[] = [];
    for (const id of projects) { // sequential: one project per transaction, no parallelism (§5)
      const result = await MODES[options.mode](prisma, expected, id);
      lines.push(result);
      out({ code: 'CANVAS_MIGRATION_PROJECT', ...result, project: shown(id, options.ids) });
    }
    out({ code: 'CANVAS_MIGRATION_SUMMARY', mode: options.mode, target: options.target, ...summarize(lines) });
  } finally { await prisma.$disconnect(); }
}

if (require.main === module) main().catch((error) => { console.error(JSON.stringify({ code: 'CANVAS_MIGRATION_FAILED', message: error instanceof Error ? error.message.replace(/:\/\/[^@\s]*@/g, '://***@') : 'unknown' })); process.exit(1); });
