/** 13.06 A5 entry point: dry-run only, isolated persistence configuration only, API role (read). Changes nothing. */
import { PrismaPg } from '@prisma/adapter-pg';
import { loadAccessConfig } from './access-config';
import { ISOLATED, assertModeAccess, persistenceMode } from './activation';
import { loadRuntimeConfig } from './config';
import { PrismaClient } from './generated/client';
import { projectExistence, reconciliationDryRun } from './reconciliation';
import { expectedIdentity } from './target';

async function main() {
  const runtime = loadRuntimeConfig();
  // Isolated only (13.06 A5, unchanged by 13.07): historical reconciliation stays a dry-run on isolated data.
  if (persistenceMode(process.env, runtime) !== ISOLATED) throw new Error('Reconciliation dry-run requires the isolated persistence configuration');
  const access = loadAccessConfig();
  assertModeAccess(ISOLATED, access);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: runtime.url, connectionTimeoutMillis: runtime.timeoutMs, query_timeout: runtime.timeoutMs, statement_timeout: runtime.timeoutMs }) });
  try {
    const result = await reconciliationDryRun(prisma, expectedIdentity(runtime.url), (id) => projectExistence(id, access.project));
    console.log(JSON.stringify({ code: 'DIAGRAM_RECONCILIATION_DRY_RUN', checked: result.checked, exists: result.exists, missing: result.missing.length, uncertain: result.uncertain.length, missingIds: result.missing, uncertainIds: result.uncertain }));
  } finally { await prisma.$disconnect(); }
}
main().catch((error) => { console.error(JSON.stringify({ code: 'DIAGRAM_RECONCILIATION_FAILED', message: error instanceof Error ? error.message : 'unknown' })); process.exit(1); });
