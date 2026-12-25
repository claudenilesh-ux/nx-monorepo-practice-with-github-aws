import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { liveRelease } from '../../../libs/service-auth/src';
import { resolveDiagramAccess } from './access-client';
import { loadAccessConfig } from './access-config';
import { assertModeAccess, canvasDocumentEnabled, canvasWriteFormat, persistenceMode } from './activation';
import { loadRuntimeConfig } from './config';
import { boardRouter } from './board-routes';
import { createBoardStore } from './board-store';
import { canvasRouter } from './canvas-routes';
import { createCanvasStore } from './canvas-store';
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
const canvas = canvasDocumentEnabled(process.env);
const writeFormat = canvasWriteFormat(process.env); // validated before listening, whether or not the routes are mounted
if (canvas && !mode) throw new Error('ARCHLOOM_CANVAS_DOCUMENT needs DIAGRAM_PERSISTENCE');
if (mode) {
  const access = loadAccessConfig();
  assertModeAccess(mode, access, liveRelease(process.env, access.clerk));
  const { clerk, project } = access;
  const resolve = (request: Parameters<typeof resolveDiagramAccess>[0]) => resolveDiagramAccess(request, project);
  app.use(diagramRouter({ clerk, resolve, store: createDiagramStore(prisma, expectedIdentity(url)) }));
  app.use(boardRouter({ clerk, resolve, store: createBoardStore(prisma, expectedIdentity(url)) }));
  if (canvas) app.use(canvasRouter({ clerk, resolve, store: createCanvasStore(prisma, expectedIdentity(url), writeFormat) }));
  console.log(`diagram-service persistence enabled (${mode}${canvas ? `, canvas format ${writeFormat}` : ''})`);
}
const server = app.listen(port, host, () => console.log(`diagram-service listening on ${host}:${port}`));

const shutdown = createShutdown({ server, disconnect: () => prisma.$disconnect(), exit: (code) => process.exit(code), log: console.log });
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
