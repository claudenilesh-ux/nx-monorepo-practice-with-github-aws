import { editStory, refusalText, tutorClient } from './client';

const sent: { url: string; init: RequestInit }[] = [];
const fake = (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response('ok'); }) as unknown as typeof fetch;
const client = (token: string | null = 'tok') => tutorClient({ baseUrl: 'http://localhost:3004/', projectId: 'p 1', getToken: async () => token, fetch: fake });
beforeEach(() => { sent.length = 0; });

it('maps every canvas path to the project-scoped route and adds the bearer token', async () => {
  for (const path of ['/api/lesson', '/api/answer', '/api/tutor/icons', '/api/reference', '/api/steps', '/api/speech', '/api/transcribe']) await client()(path, { method: 'POST' });
  expect(sent.map((s) => s.url)).toEqual(['lesson', 'answer', 'icons', 'reference', 'steps', 'speech', 'transcribe'].map((op) => `http://localhost:3004/api/v1/projects/p%201/tutor/${op}`));
  expect(new Headers(sent[0].init.headers).get('authorization')).toBe('Bearer tok');
});

it("keeps the host's other headers and the body, and replaces any Authorization it was given", async () => {
  await client()('/api/answer', { method: 'POST', body: '{"q":1}', headers: { 'content-type': 'application/json', authorization: 'Bearer other' } });
  const headers = new Headers(sent[0].init.headers);
  expect(headers.get('content-type')).toBe('application/json');
  expect(headers.get('authorization')).toBe('Bearer tok');
  expect(sent[0].init.body).toBe('{"q":1}');
});

it('sends the token only to baseUrl, whatever origin the path names', async () => {
  await client()('http://evil.example/api/lesson');
  expect(sent[0].url.startsWith('http://localhost:3004/')).toBe(true);
});

it('makes no request when signed out or for a path that is not a tutor route', async () => {
  await expect(client(null)('/api/lesson')).rejects.toThrow('Sign in');
  await expect(client()('/api/diagrams')).rejects.toThrow('Not a tutor path');
  await expect(client()('/api/lesson/../../admin')).rejects.toThrow('Not a tutor path');
  expect(sent).toHaveLength(0);
});

it('rewords auth-chain refusals for the canvas and reports them; passes the AI\'s own errors through', async () => {
  const seen: [number, string][] = [];
  const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => tutorClient({ baseUrl: 'http://t', projectId: 'p', getToken: async () => 'tok', onError: (s, c) => seen.push([s, c]),
    fetch: (async () => new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch })('/api/lesson');
  const limited = await reply(429, { error: { code: 'RATE_LIMITED', message: 'x' } }, { 'retry-after': '42' });
  expect(await limited.json()).toEqual({ error: 'Too many requests. Try again in 42 seconds.' });
  expect(limited.status).toBe(429);
  expect(await (await reply(429, { error: { code: 'DAILY_LIMIT', message: 'x' } }, { 'retry-after': '3600' })).json()).toEqual({ error: "You have used today's AI requests. You get more tomorrow." });
  expect(await (await reply(403, { error: { code: 'FORBIDDEN', message: 'x' } })).json()).toEqual({ error: refusalText(403) });
  expect(await (await reply(502, { error: 'The AI is busy.' })).json()).toEqual({ error: 'The AI is busy.' });
  expect(seen).toEqual([[429, 'RATE_LIMITED'], [429, 'DAILY_LIMIT'], [403, 'FORBIDDEN']]);
});

it('C1 Q5: a 504 from the tutor says the AI took too long and nothing changed', () => {
  expect(refusalText(504)).toBe('The AI took too long to answer. Nothing was changed. Try again.');
});

describe('C3 editStory', () => {
  const base = { projectId: 'p1', story: 'cr', revision: 3, documentHash: 'a'.repeat(64) };
  const run = (status: number, reply: unknown) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const send = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(reply), { status, headers: { 'content-type': 'application/json' } }); }) as unknown as typeof fetch;
    return { calls, opts: { baseUrl: 'http://t', projectId: 'p1', getToken: async () => 'tok', fetch: send } };
  };
  it('posts exactly base, scope, summary and instruction to the project-scoped edit route (I14)', async () => {
    const { calls, opts } = run(200, { plan: { v: 1 } });
    const request = { base, scope: { story: true }, summary: { title: 't' }, instruction: 'make it red', history: ['private chat'], notes: 'x' } as never;
    expect(await editStory(opts, request)).toEqual({ ok: true, answer: { plan: { v: 1 } } });
    expect(calls[0].url).toBe('http://t/api/v1/projects/p1/tutor/edit');
    expect(Object.keys(JSON.parse(String(calls[0].init.body)))).toEqual(['base', 'scope', 'summary', 'instruction']);
    expect(new Headers(calls[0].init.headers).get('authorization')).toBe('Bearer tok');
  });
  it('returns a refusal as an answer, and refusals by the auth chain as reworded errors', async () => {
    expect(await editStory(run(200, { refusal: { code: 'OUT_OF_SCOPE', message: 'm', scenes: ['cr:36'] } }).opts, { base, scope: {}, summary: {}, instruction: 'x' }))
      .toEqual({ ok: true, answer: { refusal: { code: 'OUT_OF_SCOPE', message: 'm', scenes: ['cr:36'] } } });
    expect(await editStory(run(429, { error: { code: 'RATE_LIMITED', message: 'x' } }).opts, { base, scope: {}, summary: {}, instruction: 'x' }))
      .toEqual({ ok: false, status: 429, message: refusalText(429) });
    expect(await editStory(run(504, { error: 'The AI took too long.' }).opts, { base, scope: {}, summary: {}, instruction: 'x' })).toEqual({ ok: false, status: 504, message: 'The AI took too long.' });
  });
  it('treats any other 200 body as an error, never as a plan', async () => {
    for (const reply of [{ plan: {}, extra: 1 }, { refusal: { code: 1 } }, { ok: true }, null]) {
      expect((await editStory(run(200, reply).opts, { base, scope: {}, summary: {}, instruction: 'x' })).ok).toBe(false);
    }
  });
});
