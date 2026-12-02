import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { loadRuntimeConfig } from './config';
import { identityProbe } from './probe';
import { createApp } from './service';
import { expectedIdentity } from './target';

const { url, host, port, timeoutMs } = loadRuntimeConfig();
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: timeoutMs, query_timeout: timeoutMs, statement_timeout: timeoutMs }),
});
const probe = identityProbe(() => prisma.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`, expectedIdentity(url));
const server = createApp(probe, timeoutMs).listen(port, host, () => console.log(`diagram-service listening on ${host}:${port}`));

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`diagram-service stopping (${signal})`);
  // Stop accepting, drop idle keep-alive sockets now and in-flight ones after 3 s; give up after 8 s.
  setTimeout(() => server.closeAllConnections(), 3000);
  setTimeout(() => process.exit(1), 8000);
  server.close(async () => {
    await prisma.$disconnect().catch(() => undefined);
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
