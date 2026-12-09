const https = require('node:https'); const fs = require('node:fs');
const { verifyHttpsOrigin } = require('./origin.cjs');
const [scenario, n, gcArg] = process.argv.slice(2); let reqs = 0, closed = 0, rej = 0; process.on('unhandledRejection', () => rej++);
const server = https.createServer({ key: fs.readFileSync(__dirname + '/k.pem'), cert: fs.readFileSync(__dirname + '/c.pem') }, (req, res) => {
  reqs++; res.on('close', () => closed++);
  if (scenario === 'noheaders') return;
  if (scenario === 'stalled') { res.writeHead(200); res.write('<'); return; }
  res.writeHead(200); res.end('ok'); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
server.listen(0, '127.0.0.1', async () => {
  const gc = gcArg === 'gc' ? setInterval(() => global.gc(), 100) : null; const out = [];
  for (let i = 0; i < Number(n); i++) { const t = performance.now();
    const r = await Promise.race([verifyHttpsOrigin(`https://localhost:${server.address().port}`).then(() => 'OK', (e) => e.message), sleep(8000).then(() => 'STILL PENDING')]);
    out.push(`${r} ${Math.round(performance.now() - t)}ms`); }
  await sleep(1500); console.log(JSON.stringify({ scenario, gc: gcArg, out, serverRequests: reqs, serverClosed: closed, unhandled: rej })); process.exit(0); });
