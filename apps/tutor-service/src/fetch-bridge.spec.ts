/**
 * Review 1 N5 (C1): the streamed reply is not raced against the deadline once per chunk, so nothing piles up while a long
 * reply streams; the deadline, a client that leaves and a failing stream each release the reader and record one outcome.
 */
import express from 'express';
import { AddressInfo } from 'node:net';
import { TIMEOUT_LINE, bridge, type Handler } from './fetch-bridge';

const ndjson = { 'content-type': 'application/x-ndjson' };
const lines = (n: number) => new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < n; i++) c.enqueue(new TextEncoder().encode(`{"i":${i}}\n`)); c.close(); } });
let handler: Handler;
let cancelled = 0;
let server: ReturnType<express.Express['listen']>, base = '';
const logs: string[] = [];
const outcomes = () => logs.filter((l) => l.includes('"operation"')).map((l) => JSON.parse(l).outcome as string);

beforeAll(async () => {
  const app = express();
  app.post('/op', bridge((r) => handler(r), { limit: 1024, tooLarge: (res) => void res.status(413).end(), deadline: 300, timedOut: (res) => void res.status(504).end(), route: 'test' }));
  server = await new Promise((ready) => { const s = app.listen(0, '127.0.0.1', () => ready(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
let spy: jest.SpyInstance;
beforeEach(() => { logs.length = 0; cancelled = 0; spy = jest.spyOn(console, 'log').mockImplementation((l: string) => void logs.push(String(l))); });
afterEach(() => spy.mockRestore());

/** A stalled stream: one line, then nothing, and it ignores abort; only a cancel ends it. */
const stalled = () => new Response(new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('{"i":0}\n')); }, cancel() { cancelled++; } }), { headers: ndjson });

it('N5: work per request does not grow with the number of streamed chunks', async () => {
  const races = async (n: number) => {
    handler = async () => new Response(lines(n), { headers: ndjson });
    const race = jest.spyOn(Promise, 'race');
    const text = await (await fetch(`${base}/op`, { method: 'POST', body: '{}' })).text();
    const calls = race.mock.calls.length; race.mockRestore();
    expect(text.trim().split('\n')).toHaveLength(n);
    return calls;
  };
  const few = await races(20), many = await races(2000);
  expect(many - few).toBeLessThanOrEqual(2); // before the fix: one race (and one pending reaction) per chunk
  expect(outcomes()).toEqual(['ok', 'ok']);
});

it('N5: the deadline mid-stream cancels the reader once and ends on the timeout line', async () => {
  handler = async () => stalled();
  const text = await (await fetch(`${base}/op`, { method: 'POST', body: '{}' })).text();
  expect(text.trim().split('\n').at(-1)).toBe(JSON.stringify(TIMEOUT_LINE));
  expect(cancelled).toBe(1);
  expect(outcomes()).toEqual(['timeout']);
});

it('N5: a client that leaves mid-stream cancels the reader and is recorded as aborted', async () => {
  handler = async () => stalled();
  const client = new AbortController();
  const response = await fetch(`${base}/op`, { method: 'POST', body: '{}', signal: client.signal });
  await response.body?.getReader().read(); // the first line arrived
  client.abort();
  for (let i = 0; i < 40 && !outcomes().length; i++) await new Promise((r) => setTimeout(r, 10));
  expect(cancelled).toBe(1);
  expect(outcomes()).toEqual(['aborted']);
});

it('N5: a stream that fails is recorded once as an error', async () => {
  handler = async () => new Response(new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('{"i":0}\n')); setTimeout(() => c.error(new Error('broken')), 10); } }), { headers: ndjson });
  await (await fetch(`${base}/op`, { method: 'POST', body: '{}' })).text().catch(() => '');
  for (let i = 0; i < 40 && !outcomes().length; i++) await new Promise((r) => setTimeout(r, 10));
  expect(outcomes()).toEqual(['error']);
});

it('N5: a handler that rejects is answered by the error handler and recorded once as an error', async () => {
  handler = async () => { throw new Error('handler failed'); };
  const response = await fetch(`${base}/op`, { method: 'POST', body: '{}' });
  expect(response.status).toBe(500);
  expect(outcomes()).toEqual(['error']);
});
