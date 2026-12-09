// Usage: node --expose-gc probe.cjs <bundle.cjs> <noheaders|stalled|drip|healthy|late> <trials> <gc|nogc> [concurrent]
const { generateKeyPairSync } = require('node:crypto');
const { createServer } = require('node:http');
const [bundle, scenario, trialsArg, gcArg, conc] = process.argv.slice(2);
const { resolveDiagramAccess, RESOLVE_PATH } = require(require('node:path').resolve(bundle));
const OBS = 5000, trials = Number(trialsArg), forced = gcArg === 'gc';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const request = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' };
const allowed = JSON.stringify({ ...request, role: 'EDITOR', allowed: true });
let rejections = 0; process.on('unhandledRejection', () => rejections++);
const srv = { requests: 0, reqClosed: 0, resClosed: 0, aborted: 0 };
const timers = [];
const server = createServer((req, res) => {
  srv.requests++;
  req.on('close', () => srv.reqClosed++); res.on('close', () => srv.resClosed++);
  const mode = req.headers['x-mode'] || scenario; // mode fixed by scenario
  if (scenario === 'noheaders') return;
  if (scenario === 'stalled') { res.writeHead(200); res.write('{'); return; }
  if (scenario === 'drip') { res.writeHead(200); res.write('{'); const t = setInterval(() => res.write(' '), 200); timers.push(t); res.on('close', () => clearInterval(t)); return; }
  if (scenario === 'late') { const t = setTimeout(() => { res.writeHead(200); res.end(allowed); }, 2600); timers.push(t); return; }
  if (scenario === 'oversize') { res.writeHead(200); res.write(' '.repeat(600)); res.write(' '.repeat(600)); return; } // never ends past limit
  res.writeHead(200); res.end(allowed);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const summarize = () => { const o = {}; for (const r of process.getActiveResourcesInfo()) o[r] = (o[r] || 0) + 1; return o; };
server.listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${server.address().port}${RESOLVE_PATH}`;
  const gcTimer = forced ? setInterval(() => global.gc(), Number(process.env.GCMS||100)) : null;
  const one = async () => {
    const started = performance.now(); let done = null;
    const p = resolveDiagramAccess(request, { url, key: privateKey, keyId: 'active' }).then((r) => { done = { outcome: r.outcome, ms: Math.round(performance.now() - started) }; return done; });
    const r = await Promise.race([p, sleep(OBS).then(() => ({ outcome: 'STILL PENDING', ms: Math.round(performance.now() - started) }))]);
    return r;
  };
  const results = [];
  const t0 = performance.now();
  if (conc) results.push(...await Promise.all(Array.from({ length: trials }, one)));
  else for (let i = 0; i < trials; i++) results.push(await one());
  const wall = Math.round(performance.now() - t0);
  const atEnd = { server: { ...srv }, active: summarize() };
  await sleep(Number(process.env.SETTLE||1500)); // application-driven cleanup window, no fixture teardown yet
  const after = { server: { ...srv }, active: summarize(), unhandledRejections: rejections };
  const healthy = await (async () => { // healthy follow-up on a separate always-OK server
    const ok = createServer((_q, s) => { s.writeHead(200); s.end(allowed); });
    await new Promise((r) => ok.listen(0, '127.0.0.1', r));
    const started = performance.now();
    const r = await resolveDiagramAccess(request, { url: `http://127.0.0.1:${ok.address().port}${RESOLVE_PATH}`, key: privateKey, keyId: 'active' });
    ok.closeAllConnections(); ok.close();
    return { outcome: r.outcome, ms: Math.round(performance.now() - started) };
  })();
  console.log(JSON.stringify({ node: process.version, scenario, gc: forced, concurrent: !!conc, trials, obsDeadlineMs: OBS, wallMs: wall,
    results: results.map((r) => `${r.outcome} ${r.ms}ms`), atEnd, after, followUpHealthy: healthy }));
  if (gcTimer) clearInterval(gcTimer); timers.forEach(clearInterval);
  server.closeAllConnections(); server.close(); process.exit(0);
});
