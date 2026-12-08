/**
 * The tutor routes end to end on a local listener: Clerk's real verifier runs networkless against a key pair made here
 * (synthetic sessions, not evidence about genuine Clerk), the project check is a stub, and the AI provider is faked.
 */
import { generateKeyPairSync, sign } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessOutcome } from '../../../libs/service-auth/src';
import { PER_MINUTE, tutorRouter } from './routes';
import { createApp } from './service';

const instance = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const origin = 'http://localhost:3000';
const projectId = '345f7565-345f-41aa-8d02-452243fd1c00';
const clerk = { publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, secretKey: 'sk_test_example', origin, jwtKey: instance.publicKey };

function session(sub = 'user_abc123') {
  const now = Math.floor(Date.now() / 1000);
  const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' }, { iss: 'https://example.clerk.accounts.dev', sub, sid: 'sess_1', azp: origin, iat: now - 5, nbf: now - 5, exp: now + 60, v: 2 }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), instance.privateKey).toString('base64url')}`;
}

const resolve = jest.fn<Promise<AccessOutcome>, [unknown]>();
const realFetch = globalThis.fetch;
const upstream: { url: string; headers: Headers; body?: Record<string, unknown> }[] = [];
const design = { style: 'concepts', look: 'build', paper: '#ffffff', ink: '#111111', accent: '#2f9e44', summary: 'Three rows of numbered cards' };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;

beforeAll(async () => {
  process.env.LLM_API_KEY = 'server-key';
  delete process.env.LLM_BASE_URL;
  // the fake AI provider: every call that is not to this test's own listener
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).startsWith(base)) return realFetch(url, init);
    upstream.push({ url: String(url), headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    return Response.json({ choices: [{ message: { content: JSON.stringify(design) } }] });
  }) as typeof fetch;
  server = await new Promise((ready) => { const s = createApp(tutorRouter({ clerk, resolve })).listen(0, '127.0.0.1', () => ready(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { globalThis.fetch = realFetch; server.closeAllConnections(); server.close(); });
beforeEach(() => { upstream.length = 0; resolve.mockReset().mockResolvedValue({ outcome: 'ALLOWED', role: 'EDITOR' }); });

const pic = 'data:image/jpeg;base64,AAAA';
const post = (op: string, body: unknown, headers: Record<string, string> = {}, sub?: string) =>
  realFetch(`${base}/api/v1/projects/${projectId}/tutor/${op}`, {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${session(sub)}`, ...headers },
  });
const code = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code;

it('answers a signed-in editor with the server key, ignoring any key the learner sends', async () => {
  const response = await post('reference', { frames: [pic] }, { 'x-llm-key': 'learner-key', 'x-llm-provider': 'openai', 'x-llm-model': 'gpt-x', origin });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('access-control-allow-origin')).toBe(origin);
  expect({ ...((await response.json()) as { design: object }).design }).toEqual(design);
  expect(resolve).toHaveBeenCalledWith({ userId: 'user_abc123', projectId, action: 'WRITE' });
  expect(upstream).toHaveLength(1);
  expect(upstream[0].url.startsWith('https://api.groq.com/openai/v1/')).toBe(true);
  expect(upstream[0].headers.get('authorization')).toBe('Bearer server-key');
});

it('refuses without a session and never reaches the project check or the AI', async () => {
  const response = await realFetch(`${base}/api/v1/projects/${projectId}/tutor/reference`, { method: 'POST', body: '{}', headers: { 'x-llm-key': 'learner-key' } });
  expect(response.status).toBe(401);
  expect(resolve).not.toHaveBeenCalled();
  expect(upstream).toHaveLength(0);
});

it.each<[AccessOutcome, number]>([
  [{ outcome: 'FORBIDDEN' }, 403], // a Viewer: the Project Service grants tutor access to WRITE roles only
  [{ outcome: 'NOT_FOUND' }, 404],
  [{ outcome: 'UNAVAILABLE' }, 503],
])('maps project outcome %j to %i without calling the AI', async (outcome, status) => {
  resolve.mockResolvedValue(outcome);
  expect((await post('lesson', { question: 'What is DNS?' })).status).toBe(status);
  expect(upstream).toHaveLength(0);
});

it('refuses an oversized body before the handler runs', async () => {
  const response = await post('speech', 'x'.repeat(5000));
  expect(response.status).toBe(413);
  expect(upstream).toHaveLength(0);
});

it('rate limits each user per bucket and says when to retry', async () => {
  for (let i = 0; i < PER_MINUTE.heavy; i++) expect((await post('answer', {}, {}, 'user_rate')).status).toBe(400);
  const refused = await post('answer', {}, {}, 'user_rate');
  expect(refused.status).toBe(429);
  expect(await code(refused)).toBe('RATE_LIMITED');
  expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
  expect((await post('answer', {}, {}, 'user_other')).status).toBe(400); // another user is unaffected
  expect((await post('icons', {}, {}, 'user_rate')).status).not.toBe(429); // the light bucket is separate
});

it('answers the CORS preflight for the web origin only', async () => {
  const ok = await realFetch(`${base}/api/v1/projects/${projectId}/tutor/lesson`, { method: 'OPTIONS', headers: { origin } });
  expect(ok.status).toBe(204);
  expect(ok.headers.get('access-control-allow-origin')).toBe(origin);
  const other = await realFetch(`${base}/api/v1/projects/${projectId}/tutor/lesson`, { method: 'OPTIONS', headers: { origin: 'http://evil.example' } });
  expect(other.headers.get('access-control-allow-origin')).toBeNull();
});

describe('G2-A: Gemini as the provider (U03-D12, U03-D13)', () => {
  const gemini = 'https://generativelanguage.googleapis.com/v1beta/openai';
  beforeEach(() => { process.env.LLM_PROVIDER = 'gemini'; process.env.LLM_MODEL = 'gemini-example'; });
  afterEach(() => { delete process.env.LLM_PROVIDER; delete process.env.LLM_MODEL; });

  it('sends chat to Gemini with Bearer auth, max_tokens and low reasoning, and none of Groq\'s fields', async () => {
    expect((await post('reference', { frames: [pic] }, { origin }, 'user_gemini')).status).toBe(200);
    expect(upstream).toHaveLength(1);
    const [call] = upstream;
    expect(call.url).toBe(`${gemini}/chat/completions`);
    expect(call.headers.get('authorization')).toBe('Bearer server-key');
    expect(call.body).toMatchObject({ model: 'gemini-example', reasoning_effort: 'low' });
    expect(call.body).toHaveProperty('max_tokens');
    expect(call.body).not.toHaveProperty('max_completion_tokens');
    expect(call.body).not.toHaveProperty('reasoning_format');
  });
  it('keeps Groq requests unchanged when the provider is groq', async () => {
    delete process.env.LLM_PROVIDER; delete process.env.LLM_MODEL;
    expect((await post('reference', { frames: [pic] }, { origin }, 'user_groq')).status).toBe(200);
    expect(upstream[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(upstream[0].body).toHaveProperty('max_completion_tokens');
    expect(upstream[0].body).toMatchObject({ model: 'qwen/qwen3.8-27b', reasoning_format: 'hidden' });
  });
  it.each(['speech', 'transcribe'])('%s answers 503 with no provider call (voice V1)', async (op) => {
    const response = await post(op, { text: 'Hello' }, { origin }, 'user_voice');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Voice isn't available with the Gemini provider." });
    expect(upstream).toHaveLength(0);
  });
});
