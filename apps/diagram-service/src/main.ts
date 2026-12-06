import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { resolveDiagramAccess } from './access-client';
import { loadAccessConfig } from './access-config';
import { assertModeAccess, persistenceMode } from './activation';
import { createRuntimeCache } from './cache/cache';
import { loadRuntimeConfig } from './config';
import { diagramRouter } from './diagram-routes';
import { createDiagramStore } from './diagram-store';
import { identityProbe } from './probe';
import { createApp } from './service';
import { createShutdown } from './shutdown';
import { expectedIdentity } from './target';

const runtime = loadRuntimeConfig();
const { url, host, port, timeoutMs } = runtime;
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: timeoutMs, query_timeout: timeoutMs, statement_timeout: timeoutMs }),
});
const probe = identityProbe(() => prisma.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`, expectedIdentity(url));
const app = createApp(probe, timeoutMs);
const mode = persistenceMode(process.env, runtime);
if (mode) {
  const access = loadAccessConfig();
  assertModeAccess(mode, access);
  const { clerk, project } = access;
  app.use(diagramRouter({ clerk, resolve: (request) => resolveDiagramAccess(request, project), store: createDiagramStore(prisma, expectedIdentity(url)) }));
  console.log(`diagram-service persistence enabled (${mode})`);
}
// 13A.02: off unless explicitly enabled for isolated tests, and not used by any route. Connects only after HTTP is up.
const cache = createRuntimeCache(process.env, runtime);
const server = app.listen(port, host, (error?: Error) => {
  console.log(`diagram-service listening on ${host}:${port}`);
  // A cache connection must not keep a process alive that could not listen.
  if (!error) cache.start();
});

const shutdown = createShutdown({ server, cache, disconnect: () => prisma.$disconnect(), exit: (code) => process.exit(code), log: console.log });
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
