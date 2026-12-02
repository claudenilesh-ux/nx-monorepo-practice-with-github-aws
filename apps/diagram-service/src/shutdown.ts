export interface ShutdownDeps {
  server: { close(cb: () => void): unknown; closeIdleConnections(): void; closeAllConnections(): void };
  disconnect: () => Promise<unknown>;
  exit: (code: number) => void;
  log: (message: string) => void;
  forceConnectionsMs?: number;
  forceExitMs?: number;
}

/** Stop accepting, drop idle sockets now and in-flight ones after forceConnectionsMs, give up after forceExitMs.
 * Exit 0 only when the server closed and Prisma disconnected; otherwise exit 1 with a fixed, sanitized message. */
export function createShutdown({ server, disconnect, exit, log, forceConnectionsMs = 3000, forceExitMs = 8000 }: ShutdownDeps) {
  let stopping = false;
  return (signal: string) => {
    if (stopping) return;
    stopping = true;
    log(`diagram-service stopping (${signal})`);
    setTimeout(() => server.closeAllConnections(), forceConnectionsMs);
    setTimeout(() => { log('diagram-service shutdown timed out'); exit(1); }, forceExitMs);
    server.close(async () => {
      try {
        await disconnect();
        exit(0);
      } catch {
        log('diagram-service database disconnect failed');
        exit(1);
      }
    });
    server.closeIdleConnections();
  };
}
