// 13.07b: node --expose-gc existence-probe.cjs <bundle.cjs> <scenario> <n> <gc|nogc> [concurrent]
// Scenarios: healthy | missing | noheaders | stalled | drip | latefalse | latetrue | oversize | malformed | mixed (half healthy, half stalled, concurrent).
// Loopback HTTP, synthetic RS256 key and project id, 2,000 ms default deadline, 5 s harness observation limit, forced GC every 100 ms with 'gc'.
// Prints caller outcomes and times, server-observed requests and closures after a 4 s settle window, unhandled rejections,
// and two healthy follow-ups (EXISTS and MISSING) made after the scenario.
const { generateKeyPairSync } = require('node:crypto'); const { createServer } = require('node:http');
const [bundle, scenario, n, gcArg, conc] = process.argv.slice(2);
const { projectExistence, RESOLVE_PATH } = require(require('node:path').resolve(bundle));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pid = '345f7565-345f-41aa-8d02-452243fd1c00';
let rej = 0, reqs = 0, closed = 0, mode = scenario, mixed = 0; process.on('unhandledRejection', () => rej++);
const timers = [];
const answer = (res, exists) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ projectId: pid, exists })); };
const server = createServer((req, res) => {
  reqs++; res.on('close', () => closed++); req.resume();
  let m = mode; if (m === 'mixed') m = mixed++ % 2 ? 'stalled' : 'healthy';
  if (m === 'healthy') return answer(res, true);
  if (m === 'missing') return answer(res, false);
  if (m === 'noheaders') return;
  if (m === 'stalled') { res.writeHead(200); res.write('{'); return; }
  if (m === 'drip') { res.writeHead(200); res.write('{'); const t = setInterval(() => res.write(' '), 200); timers.push(t); res.on('close', () => clearInterval(t)); return; }
  if (m === 'latefalse' || m === 'latetrue') { const t = setTimeout(() => answer(res, m === 'latetrue'), 2600); timers.push(t); return; }
  if (m === 'oversize') { res.writeHead(200); res.write(' '.repeat(600)); res.write(' '.repeat(600)); return; }
  if (m === 'malformed') { res.writeHead(200); res.end('{"projectId":'); return; }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
server.listen(0, '127.0.0.1', async () => {
  const gc = gcArg === 'gc' ? setInterval(() => global.gc(), 100) : null;
  const url = `http://127.0.0.1:${server.address().port}${RESOLVE_PATH}`; // the client derives the exists path from the configured resolve URL
  const one = async () => { const t = performance.now();
    const r = await Promise.race([projectExistence(pid, { url, key: privateKey, keyId: 'k' }), sleep(5000).then(() => 'STILL PENDING')]);
    return `${r} ${Math.round(performance.now() - t)}ms`; };
  const out = [];
  if (conc === 'concurrent' || scenario === 'mixed') out.push(...await Promise.all(Array.from({ length: Number(n) }, one)));
  else for (let i = 0; i < Number(n); i++) out.push(await one());
  await sleep(4000);
  const after = { requests: reqs, closed };
  mode = 'healthy'; const followExists = await one(); mode = 'missing'; const followMissing = await one();
  if (gc) clearInterval(gc); timers.forEach(clearTimeout);
  console.log(JSON.stringify({ node: process.version, scenario, gc: gcArg === 'gc', concurrent: conc === 'concurrent' || scenario === 'mixed', n: Number(n), out, server: after, unhandled: rej, followExists, followMissing }));
  server.closeAllConnections(); server.close(); process.exit(0);
});
