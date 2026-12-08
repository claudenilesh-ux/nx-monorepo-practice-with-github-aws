/**
 * This is not a production server yet!
 * This is only a minimal backend to get started.
 */

import express from "express";
import * as path from "path";
import { disconnectPrisma } from "./app/database/prisma";
import { internalDiagramRouter } from "./app/projects/diagram-access";
import { projectsRouter } from "./app/projects/projects.routes";
import { internalNotificationRouter } from "./app/projects/notification-access-runtime";
import { internalTutorRouter } from "./app/projects/tutor-access";
import { closeRedis, startRedis } from "./app/redis/redis-runtime";

const app = express();
app.use("/internal/v1/notification-access", internalNotificationRouter());
app.use("/internal/v1/diagram-access", internalDiagramRouter());
app.use("/internal/v1/tutor-access", internalTutorRouter());
app.use("/api/projects", projectsRouter());

app.use("/assets", express.static(path.join(__dirname, "assets")));

app.get("/api", (req, res) => {
  res.send({ message: "Welcome to express-api!" });
});

const host = process.env.HOST || "localhost";
const port = process.env.PORT ? Number(process.env.PORT) : 3001;

const server = app.listen(port, host, async (error?: Error) => {
  // A failed listen also reaches the 'error' listener below
  if (error) {
    return;
  }
  console.log(`Listening at http://localhost:${port}/api`);
  // Non-blocking: Redis may be down without affecting project routes.
  startRedis();
  // Set when Nx waits for this server to be ready
  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      // Function keeps TypeScript and bundlers from rewriting or bundling the import
      const load = new Function("s", "return import(s)") as (
        s: string,
      ) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load("@nx/js/ready-signal")).emitReadySignal(server);
    } catch {
      // @nx/js isn't installed
    }
  }
});
server.on("error", (error) => {
  console.error(error);
  // Errors after listen, such as a failed accept, leave the server running
  if (!server.listening) {
    process.exit(1);
  }
});

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(async () => {
      try {
        // Redis first: it stops reconnect work within its own 1.5 s budget and never throws.
        await closeRedis().catch(() => undefined);
        await disconnectPrisma();
        process.exitCode = 0;
      } catch {
        console.error("Database shutdown failed");
        process.exitCode = 1;
      }
    });
  });
}
