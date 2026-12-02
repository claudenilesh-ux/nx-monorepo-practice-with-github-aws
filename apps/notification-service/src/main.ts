import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";
import { createApp } from "./service";
import { loadRuntimeConfig } from "./config";

const connectionString = loadRuntimeConfig();
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    statement_timeout: 2000,
  }),
});
const server = createApp(async () => {
  await prisma.$queryRaw`SELECT 1`;
}).listen(process.env.PORT ? Number(process.env.PORT) : 3002, process.env.HOST || "127.0.0.1");
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
