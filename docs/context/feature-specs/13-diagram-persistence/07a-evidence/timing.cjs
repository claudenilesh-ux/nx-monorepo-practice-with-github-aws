// node --expose-gc timing.cjs <bundle.cjs> <noheaders|stalled|drip> <n> <gc|nogc> [batch=1]
// Times (ms from call start): caller completion, first cancellation (abort or reader.cancel), server-observed close.
// The 30 s window only observes late cleanup; the client keeps its 2,000 ms default deadline.
const { generateKeyPairSync } = require('node:crypto');
const { createServer } = require('node:http');
const { loadavg } = require('node:os');
let cancelledAt;
const mark = (proto, name) => { const real = proto[name]; proto[name] = function (...args) { cancelledAt ??= performance.now(); return real.apply(this, args); }; };
mark(AbortController.prototype, 'abort');
mark(ReadableStreamDefaultReader.prototype, 'cancel');
const { resolveDiagramAccess, RESOLVE_PATH } = require(require('node:path').resolve(process.argv[2]));
const [scenario, n, gcArg, batch = '1'] = process.argv.slice(3);
const WINDOW = 30000;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const request = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' };
let rejections = 0; process.on('unhandledRejection', () => rejections++);
let opened = [];
const server = createServer((_q, res) => {
  const entry = {}; opened.push(entry); res.on('close', () => { entry.closed = performance.now(); });
  if (scenario === 'noheaders') return;
  res.writeHead(200); res.write('{');
  if (scenario === 'drip') { const t = setInterval(() => res.write(' '), 200); res.on('close', () => clearInterval(t)); }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const range = (a) => a.length ? `${Math.round(Math.min(...a))}..${Math.round(Math.max(...a))}` : '-';
server.listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${server.address().port}${RESOLVE_PATH}`;
  const gc = gcArg === 'gc' ? setInterval(() => global.gc(), 100) : undefined;
  const load = loadavg()[0];
  const caller = [], cancel = [], close = [], afterCaller = [], outcomes = {};
  let notDispatched = 0, stillOpen = 0;
  for (let i = 0; i < Number(n); i++) {
    opened = []; cancelledAt = undefined;
    const started = performance.now();
    const done = await Promise.all(Array.from({ length: Number(batch) }, () =>
      resolveDiagramAccess(request, { url, key: privateKey, keyId: 'active' }).then((r) => ({ outcome: r.outcome, at: performance.now() }))));
    for (const d of done) { outcomes[d.outcome] = (outcomes[d.outcome] || 0) + 1; caller.push(d.at - started); }
    cancel.push(cancelledAt - started);
    while ((opened.length < Number(batch) || opened.some((e) => !e.closed)) && performance.now() - started < WINDOW) await sleep(5);
    notDispatched += Number(batch) - opened.length;
    for (const e of opened) {
      if (!e.closed) { stillOpen++; continue; }
      close.push(e.closed - started); afterCaller.push(e.closed - Math.max(...done.map((d) => d.at)));
    }
  }
  clearInterval(gc);
  await sleep(1000);
  const connections = await new Promise((r) => server.getConnections((_e, c) => r(c)));
  const active = process.getActiveResourcesInfo().reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {});
  const teardownFrom = performance.now();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  console.log(JSON.stringify({ scenario, gc: gcArg === 'gc', rounds: Number(n), batch: Number(batch), outcomes, callerMs: range(caller), cancelStartMs: range(cancel),
    serverCloseMs: range(close), closeMinusCallerMs: range(afterCaller), openAfter30s: stillOpen, neverReachedServer: notDispatched,
    connectionsAfter: connections, activeAfter: active, unhandled: rejections, teardownMs: Math.round(performance.now() - teardownFrom),
    load1: [Number(load.toFixed(1)), Number(loadavg()[0].toFixed(1))] }));
  process.exit(0);
});
