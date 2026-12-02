import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { identityProbe } from './probe';
import { createApp } from './service';
import { createShutdown } from './shutdown';
import { expectedIdentity } from './target';

const { url, host, port, timeoutMs } = loadRuntimeConfig();
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: timeoutMs, query_timeout: timeoutMs, statement_timeout: timeoutMs }),
});
const probe = identityProbe(() => prisma.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`, expectedIdentity(url));
const server = createApp(probe, timeoutMs).listen(port, host, () => console.log(`diagram-service listening on ${host}:${port}`));

const shutdown = createShutdown({ server, disconnect: () => prisma.$disconnect(), exit: (code) => process.exit(code), log: console.log });
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
