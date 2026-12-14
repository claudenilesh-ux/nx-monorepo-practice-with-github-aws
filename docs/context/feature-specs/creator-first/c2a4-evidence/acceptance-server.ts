// C2a.4 acceptance harness, server side: ONE diagram-service process with the real canvas routes (real Clerk JWT
// verification against a local test key, real projectAccess guard, real envelope/document checks) and the real canvas
// store on the isolated test database. The write format is read with the service's own strict canvasWriteFormat(env).
// Harness-only: the access service is a role table file (re-read per request, so roles can be downgraded or revoked).
import { readFileSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { PrismaPg } from '@prisma/adapter-pg';
import { createApp } from '../../../../../apps/diagram-service/src/service';
import { canvasRouter } from '../../../../../apps/diagram-service/src/canvas-routes';
import { createCanvasStore } from '../../../../../apps/diagram-service/src/canvas-store';
import { canvasWriteFormat } from '../../../../../apps/diagram-service/src/activation';
import { PrismaClient } from '../../../../../apps/diagram-service/src/generated/client';
import { TEST_DATABASE, TEST_ROLE, validateRuntimeTarget } from '../../../../../apps/diagram-service/src/target';

const W = canvasWriteFormat(process.env); // throws on anything but unset, "1", "2" (startup refused)
const url = process.env.DIAGRAM_DATABASE_URL ?? '';
validateRuntimeTarget(url, true, process.env); // isolated test database and test role only
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const roles = () => JSON.parse(readFileSync(process.env.ROLES_FILE as string, 'utf8')) as Record<string, string>;
const resolve = async ({ userId, projectId, action }: { userId: string; projectId: string; action: string }) => {
  const role = roles()[`${userId}:${projectId}`];
  if (!role) return { outcome: 'NOT_FOUND' as const };
  if (action === 'WRITE' && role === 'VIEWER') return { outcome: 'FORBIDDEN' as const };
  return { outcome: 'ALLOWED' as const, role: role as never };
};
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin: 'http://localhost:3000', jwtKey: readFileSync(process.env.JWT_PUBLIC as string, 'utf8') };
const app = createApp(async () => undefined);
const real = createCanvasStore(prisma, { database: TEST_DATABASE, role: TEST_ROLE }, W);
// harness diagnostics: the failure class and code only (never a message that could carry a connection string)
const store = Object.fromEntries(Object.entries(real).map(([k, f]) => [k, async (...a: unknown[]) => { try { return await (f as (...x: unknown[]) => unknown)(...a); } catch (e) { const x = e as { name?: string; code?: string; meta?: unknown }; process.stderr.write(`store.${k} failed: ${x.name} ${x.code ?? ''} ${JSON.stringify(x.meta ?? {}).replace(/postgres(ql)?:\/\/\S+/g, 'REDACTED').slice(0, 300)}\n`); throw e; } }])) as typeof real;
app.use(canvasRouter({ clerk, resolve, store }));
const server = app.listen(0, '127.0.0.1', () => process.stdout.write(`${JSON.stringify({ W, port: (server.address() as AddressInfo).port })}\n`));
process.on('SIGTERM', () => { server.close(); void prisma.$disconnect().finally(() => process.exit(0)); });
