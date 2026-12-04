import { generateKeyPairSync, createPrivateKey } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { RESOLVE_PATH, verifyExistenceToken } from '../../../libs/diagram-access/src';
import { projectExistence } from './reconciliation';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const projectId = '345f7565-345f-41aa-8d02-452243fd1c00';
let reply: (req: IncomingMessage, res: ServerResponse) => void;
let seen: { path?: string; bound?: unknown };
const server = createServer((req, res) => {
  seen = { path: req.url, bound: verifyExistenceToken(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '', { k: publicKey }) };
  req.resume(); req.on('end', () => reply(req, res));
});
let url: string;
beforeAll(async () => { await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready)); url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${RESOLVE_PATH}`; });
afterAll(() => { server.closeAllConnections(); server.close(); });
const json = (status: number, body: unknown) => (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const ask = (timeoutMs = 500) => projectExistence(projectId, { url, key: createPrivateKey(privateKey), keyId: 'k', timeoutMs });

it('asks the existence path with a token bound to the project', async () => {
  reply = json(200, { projectId, exists: true });
  expect(await ask()).toBe('EXISTS');
  expect(seen).toEqual({ path: '/internal/v1/diagram-access/exists', bound: { projectId } });
  reply = json(200, { projectId, exists: false });
  expect(await ask()).toBe('MISSING');
});
it.each<[string, (req: IncomingMessage, res: ServerResponse) => void]>([
  ['another project', json(200, { projectId: '345f7565-345f-41aa-8d02-452243fd1c01', exists: false })],
  ['an extra field', json(200, { projectId, exists: false, note: 1 })],
  ['a non-boolean', json(200, { projectId, exists: 'false' })],
  ['a 404', json(404, { error: { code: 'PROJECT_NOT_FOUND', message: 'x' } })],
  ['a 503', json(503, {})],
  ['no JSON', (_req, res) => { res.writeHead(200); res.end('nope'); }],
  ['no answer in time', () => undefined],
])('is UNCERTAIN for %s', async (_name, handler) => {
  reply = handler;
  expect(await ask(200)).toBe('UNCERTAIN');
});
it('is UNCERTAIN when the service cannot be reached or the endpoint is not loopback', async () => {
  expect(await projectExistence(projectId, { url: 'http://127.0.0.1:1/internal/v1/diagram-access/resolve', key: createPrivateKey(privateKey), keyId: 'k' })).toBe('UNCERTAIN');
  expect(await projectExistence(projectId, { url: 'http://example.com/internal/v1/diagram-access/resolve', key: createPrivateKey(privateKey), keyId: 'k' })).toBe('UNCERTAIN');
});
