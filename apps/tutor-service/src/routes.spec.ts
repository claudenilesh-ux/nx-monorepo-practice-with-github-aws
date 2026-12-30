/**
 * The tutor routes end to end on a local listener: Clerk's real verifier runs networkless against a key pair made here
 * (synthetic sessions, not evidence about genuine Clerk), the project check is a stub, and the AI provider is faked.
 */
import { generateKeyPairSync, sign } from 'node:crypto';
import { AddressInfo } from 'node:net';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessOutcome } from '../../../libs/service-auth/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { SAMPLES, compileLesson, parseCanvasDocument2, scopeSummary, type Board } from '../../../libs/canvas-core/src';
import { PER_MINUTE, ROUTES, tutorRouter } from './routes';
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
const upstream: { url: string; headers: Headers; body?: Record<string, unknown>; signal?: AbortSignal | null }[] = [];
let stall: 'head' | 'body' | 'busy' | 'late' | undefined; // C1 Q5: never answers, stops mid-stream, overloaded (503), or answers after the deadline ignoring abort
const design = { style: 'concepts', look: 'build', paper: '#ffffff', ink: '#111111', accent: '#2f9e44', summary: 'Three rows of numbered cards' };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;

beforeAll(async () => {
  process.env.LLM_API_KEY = 'server-key';
  delete process.env.LLM_BASE_URL;
  // the fake AI provider: every call that is not to this test's own listener
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).startsWith(base)) return realFetch(url, init);
    upstream.push({ url: String(url), headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined, signal: init?.signal });
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError'); // as real fetch: an aborted request never leaves
    if (stall === 'busy') return Response.json({ error: { message: 'overloaded' } }, { status: 503 });
    if (stall === 'late') return new Promise<Response>((ready) => setTimeout(() => ready(Response.json({ choices: [{ message: { content: 'late text' } }] })), 600)); // ignores abort
    if (stall === 'head') return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    if (stall === 'body') return new Response(new ReadableStream({ start(c) {
      c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"board":{"style":"whiteboard","title":"T"}}\n' } }] })}\n\n`));
      init?.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
    } }), { headers: { 'content-type': 'text/event-stream' } });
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

it('gives each person a daily number of AI requests, and none when they cannot be counted', async () => {
  const asked: unknown[] = [];
  let reply: Record<string, unknown> | null = { allowed: true, resets: 60 };
  const count = async (request: unknown, step: unknown) => { asked.push([request, step]); return reply; };
  const s = createApp(tutorRouter({ clerk, resolve, dailyLimit: 30, countCharacter: count })).listen(0, '127.0.0.1');
  await new Promise((ready) => s.once('listening', ready));
  const ask = (op: string) => realFetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/api/v1/projects/${projectId}/tutor/${op}`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', authorization: `Bearer ${session('user_daily')}` } });
  try {
    expect((await ask('answer')).status).toBe(400); // counted, then refused by the handler itself
    await ask('icons');
    const request = { userId: 'user_daily', projectId, action: 'WRITE' };
    expect(asked).toEqual([[request, { step: 'day', bucket: 'heavy', limit: 30 }], [request, { step: 'day', bucket: 'light', limit: 300 }]]);
    upstream.length = 0;
    reply = { allowed: false, resets: 3600 };
    const over = await ask('lesson');
    expect([over.status, over.headers.get('retry-after'), await code(over)]).toEqual([429, '3600', 'DAILY_LIMIT']);
    reply = null;
    const uncounted = await ask('lesson');
    expect([uncounted.status, await code(uncounted)]).toEqual([503, 'ACCESS_UNAVAILABLE']);
    expect(upstream).toHaveLength(0);
  } finally { s.closeAllConnections(); s.close(); }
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

describe('C1: provider deadlines, usage records and the story contract', () => {
  let quick: ReturnType<ReturnType<typeof createApp>['listen']>, at = '';
  const logs: string[] = [];
  let spy: jest.SpyInstance;
  beforeAll(async () => {
    quick = await new Promise((ready) => { const s = createApp(tutorRouter({ clerk, resolve, deadlines: { answer: 300, lesson: 300 } })).listen(0, '127.0.0.1', () => ready(s)); });
    at = `http://127.0.0.1:${(quick.address() as AddressInfo).port}`;
  });
  afterAll(() => { quick.closeAllConnections(); quick.close(); });
  beforeEach(() => { logs.length = 0; spy = jest.spyOn(console, 'log').mockImplementation((line: string) => void logs.push(String(line))); });
  afterEach(() => { stall = undefined; spy.mockRestore(); });
  const send = (op: string, body: unknown, sub: string) => realFetch(`${at}/api/v1/projects/${projectId}/tutor/${op}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${session(sub)}` } });
  const usage = () => logs.filter((l) => l.includes('"ai_usage"')).map((l) => JSON.parse(l) as Record<string, unknown>);

  it('F12: a provider that never answers yields 504 PROVIDER_TIMEOUT within the deadline, aborted, recorded without text or keys', async () => {
    stall = 'head';
    const started = Date.now();
    const response = await send('answer', { question: 'What is my secret plan?' }, 'user_deadline');
    expect(response.status).toBe(504);
    expect(await code(response)).toBe('PROVIDER_TIMEOUT');
    expect(Date.now() - started).toBeLessThan(1500);
    expect(upstream).toHaveLength(1);
    expect(upstream[0].signal?.aborted).toBe(true); // the provider call was aborted, not left running
    await new Promise((r) => setTimeout(r, 50));
    const lines = usage();
    expect(lines.find((l) => l.kind === 'operation')).toMatchObject({ route: 'answer', outcome: 'timeout', status: 504, attempts: 1 });
    expect(lines.find((l) => l.kind === 'call')).toMatchObject({ route: 'answer', provider: 'groq', attempt: 1, outcome: 'timeout' });
    const text = logs.join('\n');
    expect(text).not.toMatch(/secret plan|server-key|user_deadline/);
    expect(text).not.toContain(projectId);
    expect(lines[0].project).toMatch(/^[0-9a-f]{16}$/);
  });

  it('F12: a stream that stalls ends on a PROVIDER_TIMEOUT line (nothing lands) and the provider is aborted', async () => {
    stall = 'body';
    const started = Date.now();
    const response = await send('lesson', { purpose: 'story', question: 'Explain queues' }, 'user_stream');
    expect(response.status).toBe(200);
    const lines = (await response.text()).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    expect(Date.now() - started).toBeLessThan(1500);
    expect(lines[0]).toEqual({ board: { style: 'whiteboard', title: 'T' } });
    expect(lines.at(-1)).toEqual({ error: 'The AI took too long to answer, so nothing was changed. Try again.', code: 'PROVIDER_TIMEOUT' });
    expect(upstream[0].signal?.aborted).toBe(true);
    expect(usage().find((l) => l.kind === 'operation')).toMatchObject({ route: 'lesson', outcome: 'timeout' });
  });

  it('F12: an answer within the deadline is recorded once per provider call with its outcome and tokens', async () => {
    const response = await post('reference', { frames: [pic] }, {}, 'user_ok');
    expect(response.status).toBe(200);
    expect(usage().filter((l) => l.kind === 'call')).toEqual([expect.objectContaining({ route: 'reference', outcome: 'ok', status: 200, attempt: 1 })]);
    expect(usage().find((l) => l.kind === 'operation')).toMatchObject({ route: 'reference', outcome: 'ok', status: 200, attempts: 1 });
  });

  it('F4: a story request with private history or memory is refused through the route, before any AI call', async () => {
    for (const field of ['history', 'prefs', 'notes', 'design', 'board']) {
      const response = await post('lesson', { purpose: 'story', question: 'q', [field]: ['private'] }, {}, 'user_private');
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'PRIVATE_FIELD' });
    }
    const old = await post('lesson', { question: 'q' }, {}, 'user_private');
    expect(await old.json()).toMatchObject({ code: 'PURPOSE_REQUIRED' });
    expect(upstream).toHaveLength(0);
  });

  it('Q5 / N3: the deadline covers retries: an overloaded provider is not called again after the deadline passes in a backoff', async () => {
    stall = 'busy'; process.env.LLM_RETRY_MS = '600,600';
    try {
      const response = await send('lesson', { purpose: 'story', question: 'Explain queues' }, 'user_busy');
      const lines = (await response.text()).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
      expect(lines.at(-1)).toMatchObject({ code: 'PROVIDER_TIMEOUT' });
      await new Promise((r) => setTimeout(r, 900)); // past the backoff: the retry would have run by now
      expect(upstream).toHaveLength(1);
      expect(usage().filter((l) => l.kind === 'call')).toEqual([expect.objectContaining({ route: 'lesson', attempt: 1, status: 503 })]);
      expect(usage().filter((l) => l.kind === 'operation')).toEqual([expect.objectContaining({ route: 'lesson', outcome: 'timeout', attempts: 1 })]);
    } finally { delete process.env.LLM_RETRY_MS; }
  });

  it('Q5: a result that arrives after the deadline is never sent: the client already has 504 and nothing else', async () => {
    stall = 'late';
    const response = await send('answer', { question: 'What is a queue?' }, 'user_late');
    expect(response.status).toBe(504);
    const body = await response.text();
    expect(body).not.toContain('late text');
    await new Promise((r) => setTimeout(r, 500)); // the provider answers now, after the deadline
    expect(usage().filter((l) => l.kind === 'operation')).toEqual([expect.objectContaining({ route: 'answer', outcome: 'timeout', status: 504 })]);
  });

  it('Q5: every route has its approved deadline', () => {
    expect(Object.fromEntries(Object.entries(ROUTES).map(([op, r]) => [op, r[3]]))).toEqual({ lesson: 90000, answer: 120000, icons: 60000, reference: 20000, steps: 10000, speech: 15000, transcribe: 30000, edit: 30000, character: 30000 });
  });
});

describe('C3.3: POST …/tutor/edit (deterministic by default; the provider only behind §4.8)', () => {
  const { steps, ...board } = SAMPLES.creative as Board;
  const compiled = compileLesson({ key: 'cr', header: { board }, steps }, { x: 0, y: 0 }, {});
  if (compiled.ok === false) throw new Error('compile');
  const parsed = parseCanvasDocument2({ format: 2, elements: compiled.elements, frames: compiled.frames, lessons: [compiled.lesson] });
  if (parsed.ok === false) throw new Error('parse');
  const doc = parsed.document, scope = { scenes: [doc.frames[1].id] }, editBase = { projectId, story: 'cr', revision: 1, documentHash: 'b'.repeat(64) };
  const summary = scopeSummary(doc, editBase, scope);
  if (summary.ok === false) throw new Error('summary');
  const body = { base: editBase, scope, summary: summary.summary, instruction: 'make the heading red' };
  type Edit = { plan?: { ops: unknown[] }; refusal?: { code: string } };

  let provider: ReturnType<ReturnType<typeof createApp>['listen']>, at = '';
  const logs: string[] = [];
  let spy: jest.SpyInstance;
  beforeAll(async () => {
    provider = await new Promise((ready) => { const s = createApp(tutorRouter({ clerk, resolve, editPlanner: 'provider', deadlines: { edit: 300 } })).listen(0, '127.0.0.1', () => ready(s)); });
    at = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
  });
  afterAll(() => { provider.closeAllConnections(); provider.close(); });
  beforeEach(() => { logs.length = 0; spy = jest.spyOn(console, 'log').mockImplementation((line: string) => void logs.push(String(line))); });
  afterEach(() => { stall = undefined; spy.mockRestore(); });
  const usage = () => logs.filter((l) => l.includes('"ai_usage"')).map((l) => JSON.parse(l) as Record<string, unknown>);

  it('D3.1 auth matrix: unauthenticated 401, Outsider 404, Viewer 403, Editor and Owner 200; never a provider call', async () => {
    const none = await realFetch(`${base}/api/v1/projects/${projectId}/tutor/edit`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    expect(none.status).toBe(401);
    resolve.mockResolvedValue({ outcome: 'NOT_FOUND' });
    expect((await post('edit', body, {}, 'user_outsider')).status).toBe(404);
    resolve.mockResolvedValue({ outcome: 'FORBIDDEN' });
    expect((await post('edit', body, {}, 'user_viewer')).status).toBe(403);
    for (const role of ['EDITOR', 'OWNER'] as const) {
      resolve.mockResolvedValue({ outcome: 'ALLOWED', role });
      const ok = await post('edit', body, {}, `user_${role.toLowerCase()}`);
      expect(ok.status).toBe(200);
      expect(ok.headers.get('cache-control')).toBe('no-store');
      const json = (await ok.json()) as Edit;
      expect(json.plan?.ops).toEqual([{ op: 'setStyle', target: { elements: expect.any(Array) }, style: { stroke: '#d62828' } }]);
    }
    expect(resolve).toHaveBeenLastCalledWith({ userId: 'user_owner', projectId, action: 'WRITE' });
    expect(upstream).toHaveLength(0); // I19: LLM_API_KEY is set in this suite, and the default planner still never calls the provider
  });

  it('413 over 32 KB, before the handler; 400 on a base for another project', async () => {
    expect((await post('edit', 'x'.repeat(33 * 1024), {}, 'user_big')).status).toBe(413);
    const other = await post('edit', { ...body, base: { ...editBase, projectId: '00000000-0000-4000-8000-000000000000' } }, {}, 'user_otherproject');
    expect(other.status).toBe(400);
    expect(await code(other)).toBe('VALIDATION_ERROR');
  });

  it('429 with Retry-After once the heavy bucket is spent', async () => {
    for (let i = 0; i < PER_MINUTE.heavy; i++) expect((await post('edit', body, {}, 'user_editrate')).status).toBe(200);
    const refused = await post('edit', body, {}, 'user_editrate');
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('D3.4 usage records route, planner, result, latency and attempts, never the instruction', async () => {
    expect((await post('edit', { ...body, instruction: 'make the heading red' }, {}, 'user_editlog')).status).toBe(200);
    expect(usage().find((l) => l.kind === 'operation')).toMatchObject({ route: 'edit', planner: 'deterministic', result: 'plan', outcome: 'ok', status: 200, attempts: 0 });
    expect(logs.join('\n')).not.toMatch(/heading red|user_editlog/);
  });

  it('X5: a provider that never answers gives 504 PROVIDER_TIMEOUT within the deadline, aborted, recorded with the planner', async () => {
    stall = 'head';
    const started = Date.now();
    const response = await realFetch(`${at}/api/v1/projects/${projectId}/tutor/edit`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${session('user_editslow')}` } });
    expect(response.status).toBe(504);
    expect(await code(response)).toBe('PROVIDER_TIMEOUT');
    expect(Date.now() - started).toBeLessThan(1500);
    expect(upstream.at(-1)?.signal?.aborted).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(usage().find((l) => l.kind === 'operation')).toMatchObject({ route: 'edit', planner: 'provider', outcome: 'timeout', status: 504, attempts: 1 });
    expect(logs.join('\n')).not.toMatch(/heading red/);
  });

  it('the provider planner fails closed: a reply that is not a plan is repaired once, then INVALID_PLAN, never the other planner', async () => {
    const response = await realFetch(`${at}/api/v1/projects/${projectId}/tutor/edit`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${session('user_editbad')}` } });
    expect(response.status).toBe(200);
    expect(((await response.json()) as Edit).refusal?.code).toBe('INVALID_PLAN');
    expect(upstream).toHaveLength(2);
    expect(JSON.stringify(upstream[0].body)).not.toMatch(/history|prefs|notes/);
  });
});

describe('V3.05 characters from words', () => {
  const look = { hair: 'curls', clothes: 'loose', print: 'stripes', pose: 'sign', hat: 'none', ears: 'none', extra: 'round', eyes: 'full', skin: '#8a5638', hairColor: '#1d1a26', top: '#e85a8a', trim: '#fbf3e6', headset: '#ffd166', accent: '#ffc53d', sign: 'Hi' };
  const from = { name: 'Tess', bg: '#dcd3f0', look };
  const steps: Record<string, unknown>[] = [];
  const kept = globalThis.fetch;
  let spot: Record<string, unknown> | null, answer: unknown, status: number, busy: number, sent: Record<string, any>[], paid: string | undefined, keys: (string | null)[];
  const ask = async (body: unknown, deadline = 5000) => {
    const s = await new Promise<typeof server>((ready) => { const x = createApp(tutorRouter({ clerk, resolve, characterKey: paid, deadlines: { character: deadline }, countCharacter: async (who, step) => { steps.push({ user: who.userId, ...step }); return step.step === 'reserve' ? spot : { ok: true }; } })).listen(0, '127.0.0.1', () => ready(x)); });
    const r = await realFetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/api/v1/projects/${projectId}/tutor/character`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${session()}` } });
    const json = await r.json() as Record<string, any>;
    s.closeAllConnections(); s.close();
    return { status: r.status, ...json } as Record<string, any>;
  };
  beforeEach(() => {
    steps.length = 0; sent = []; status = 200; busy = 0; paid = undefined; keys = [];
    spot = { allowed: true, left: 29, month: '2026-12', resets: '2027-01-01' };
    answer = { name: 'Mo', bg: '#cfe3e0', say: 'Big curls.', missing: ['bag'], ...look };
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body))); keys.push(new Headers(init.headers).get('authorization'));
      if (busy-- > 0) return Response.json({ error: { message: 'overloaded' } }, { status: 503 });
      if (answer === 'stall') return new Promise((_, no) => init.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))));
      return Response.json(status === 200 ? { choices: [{ message: { content: JSON.stringify(answer) } }] } : { error: { message: 'busy' } }, { status });
    }) as typeof fetch;
  });
  afterAll(() => { globalThis.fetch = kept; });

  it('makes one, counts it, and counts only the listed kind of what is missing', async () => {
    expect(await ask({ words: 'curls and a yellow bag' })).toMatchObject({ status: 200, left: 29, character: { name: 'Mo', missing: ['bag'], look } });
    expect(steps).toEqual([{ user: 'user_abc123', step: 'reserve', kind: 'new' }, { user: 'user_abc123', step: 'missing', types: ['bag'] }]);
  });
  it('a change sends her look and keeps what the answer calls the same', async () => {
    answer = { ...Object.fromEntries(Object.keys(look).map((k) => [k, 'same'])), bg: 'same', hair: 'pixie', say: 'Short hair.', missing: [] };
    expect(await ask({ words: 'short hair', from })).toMatchObject({ status: 200, character: { name: 'Tess', bg: '#dcd3f0', look: { ...look, hair: 'pixie' } } });
    expect(steps).toEqual([{ user: 'user_abc123', step: 'reserve', kind: 'change' }]);
    expect(JSON.parse(sent[0].messages[1].content)).toMatchObject({ ask: 'short hair', now: { hair: 'curls' } });
  });
  it('asks no AI when the month is used up or cannot be counted', async () => {
    spot = { allowed: false, left: 0, month: '2026-12', resets: '2027-01-01' };
    expect(await ask({ words: 'curls' })).toMatchObject({ status: 429, error: expect.stringContaining('1 January') });
    spot = null;
    expect((await ask({ words: 'curls' })).status).toBe(503);
    expect(sent).toHaveLength(0);
  });
  it('gives the turn back when the AI fails, answers nonsense, changes nothing or takes too long', async () => {
    const refund = { user: 'user_abc123', step: 'refund', kind: 'new', month: '2026-12' };
    status = 500; expect((await ask({ words: 'curls' })).status).toBe(502); expect(steps.at(-1)).toEqual(refund);
    status = 200; answer = { hair: 'x' }; expect((await ask({ words: 'curls' })).status).toBe(502); expect(steps.at(-1)).toEqual(refund);
    answer = { say: '', missing: [] }; expect((await ask({ words: 'hm', from })).status).toBe(502); expect(steps.at(-1)).toEqual({ ...refund, kind: 'change' });
    steps.length = 0; answer = 'stall'; expect((await ask({ words: 'curls' }, 50)).status).toBe(504);
    await new Promise((r) => setTimeout(r, 20)); expect(steps.at(-1)).toEqual(refund);
  });
  it('tries once more when the AI is overloaded, counted once', async () => {
    busy = 1; expect((await ask({ words: 'curls' })).status).toBe(200);
    expect(sent).toHaveLength(2); expect(steps.filter((s) => s.step === 'reserve')).toHaveLength(1);
    busy = 2; expect(await ask({ words: 'curls' })).toMatchObject({ status: 502, error: expect.stringContaining('busy') });
    expect(steps.at(-1)).toMatchObject({ step: 'refund' });
  });
  it('refuses pictures until there is a paid key, and bad input, before counting', async () => {
    expect((await ask({ picture: pic })).status).toBe(403);
    for (const bad of [{}, { words: ' ' }, { words: 'x'.repeat(501) }, { words: 'x', from: { name: 'A', look: {} } }]) expect((await ask(bad)).status).toBe(400);
    paid = 'paid-key';
    expect((await ask({ picture: 'https://x.test/a.png' })).status).toBe(400);
    expect((await ask({ picture: pic, words: 'x', from })).status).toBe(400);
    expect(steps).toHaveLength(0);
    expect((await ask({ picture: pic })).status).toBe(200);
    expect(sent[0].messages[1].content[1]).toEqual({ type: 'image_url', image_url: { url: pic } });
    paid = undefined; expect((await ask({ words: 'curls' })).status).toBe(200);
    expect(keys).toEqual(['Bearer paid-key', 'Bearer server-key']);
  });
});
