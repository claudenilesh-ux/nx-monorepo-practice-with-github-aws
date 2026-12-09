// node --expose-gc recprobe.cjs <bundle> <noheaders|stalled|truncated|healthy|missing> <trials> <gc|nogc>
const { generateKeyPairSync } = require('node:crypto'); const { createServer } = require('node:http');
const [bundle, scenario, n, gcArg] = process.argv.slice(2);
const { projectExistence, EXISTS_PATH } = require(require('node:path').resolve(bundle));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pid = '345f7565-345f-41aa-8d02-452243fd1c00'; let rej = 0, closed = 0, reqs = 0; process.on('unhandledRejection', () => rej++);
const server = createServer((req, res) => { reqs++; res.on('close', () => closed++);
  if (scenario === 'noheaders') return;
  if (scenario === 'stalled') { res.writeHead(200); res.write('{'); return; }
  if (scenario === 'missing') { res.writeHead(200); return res.end(JSON.stringify({ projectId: pid, exists: false })); }
  res.writeHead(200); res.end(JSON.stringify({ projectId: pid, exists: true })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
server.listen(0, '127.0.0.1', async () => {
  const gc = gcArg === 'gc' ? setInterval(() => global.gc(), 100) : null;
  const url = `http://127.0.0.1:${server.address().port}${EXISTS_PATH}`; const out = [];
  for (let i = 0; i < Number(n); i++) { const t = performance.now();
    const r = await Promise.race([projectExistence(pid, { url, key: privateKey, keyId: 'k', timeoutMs: 2000 }), sleep(5000).then(() => 'STILL PENDING')]);
    out.push(`${r} ${Math.round(performance.now() - t)}ms`); }
  await sleep(1500);
  console.log(JSON.stringify({ scenario, gc: gcArg, out, serverRequests: reqs, serverClosed: closed, unhandled: rej })); process.exit(0); });
