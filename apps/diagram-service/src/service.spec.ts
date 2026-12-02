import { createServer, Server } from 'node:http';
import { createServer as tcp } from 'node:net';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { identityProbe } from './probe';
import { createApp } from './service';

async function request(probe: () => Promise<void>, deadlineMs?: number) {
  const server: Server = createServer(createApp(probe, deadlineMs));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('missing address');
    const started = Date.now();
    const response = await fetch(`http://127.0.0.1:${address.port}/health`);
    return { status: response.status, body: await response.json(), text: JSON.stringify(await response.headers.get('cache-control')), ms: Date.now() - started };
  } finally { await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }); }
}

describe('GET /health', () => {
  it('returns 200 {"status":"ok"} when the probe succeeds', async () => {
    const result = await request(async () => undefined);
    expect([result.status, result.body]).toEqual([200, { status: 'ok' }]);
  });
  it('returns a sanitized 503 and hides the failure', async () => {
    const result = await request(async () => { throw new Error('password authentication failed for postgresql://u:secret@127.0.0.1/db'); });
    expect([result.status, result.body]).toEqual([503, { status: 'unavailable' }]);
    expect(JSON.stringify(result.body)).not.toMatch(/secret|postgresql|password/);
  });
  it('returns 503 at the deadline when the probe hangs', async () => {
    const result = await request(() => new Promise<void>(() => undefined), 150);
    expect([result.status, result.body]).toEqual([503, { status: 'unavailable' }]);
    expect(result.ms).toBeGreaterThanOrEqual(140);
    expect(result.ms).toBeLessThan(1000);
  });
});

// Isolated failure fixtures: nothing here touches PostgreSQL or the shared infrastructure.
describe('health against failing database endpoints', () => {
  const identity = { database: 'archloom_diagrams', role: 'archloom_diagrams_dev' };
  const probeFor = (port: number, timeoutMs: number) => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://archloom_diagrams_dev:placeholder@127.0.0.1:${port}/archloom_diagrams`, connectionTimeoutMillis: timeoutMs, query_timeout: timeoutMs, statement_timeout: timeoutMs }) });
    return { prisma, probe: identityProbe(() => prisma.$queryRaw<{ db: string; role: string }[]>`SELECT current_database() AS db, current_user AS role`, identity) };
  };
  it('refused connection gives 503 quickly', async () => {
    const closed = tcp(); await new Promise<void>((r) => closed.listen(0, '127.0.0.1', r));
    const port = (closed.address() as { port: number }).port; await new Promise<void>((r) => closed.close(() => r()));
    const { prisma, probe } = probeFor(port, 500);
    try {
      const result = await request(probe, 500);
      expect([result.status, result.body]).toEqual([503, { status: 'unavailable' }]);
      expect(result.ms).toBeLessThan(1500);
    } finally { await prisma.$disconnect().catch(() => undefined); }
  });
  it('a database that accepts the connection and never answers gives 503 within the deadline', async () => {
    const sockets = new Set<import('node:net').Socket>();
    const hole = tcp((socket) => { sockets.add(socket); socket.on('error', () => undefined); });
    await new Promise<void>((r) => hole.listen(0, '127.0.0.1', r));
    const { prisma, probe } = probeFor((hole.address() as { port: number }).port, 500);
    try {
      const result = await request(probe, 500);
      expect([result.status, result.body]).toEqual([503, { status: 'unavailable' }]);
      expect(result.ms).toBeGreaterThanOrEqual(450);
      expect(result.ms).toBeLessThan(1500);
    } finally {
      sockets.forEach((s) => s.destroy());
      await new Promise<void>((r) => hole.close(() => r()));
      await prisma.$disconnect().catch(() => undefined);
    }
  });
});
