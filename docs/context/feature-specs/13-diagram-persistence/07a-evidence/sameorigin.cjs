// node --expose-gc sameorigin.cjs <bundle> : healthy calls on the SAME origin right after, and alongside, cancelled calls.
const { generateKeyPairSync } = require('node:crypto'); const { createServer } = require('node:http');
const { resolveDiagramAccess, RESOLVE_PATH } = require(require('node:path').resolve(process.argv[2]));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const request = { userId: 'user_abc123', projectId: '345f7565-345f-41aa-8d02-452243fd1c00', action: 'WRITE' };
let mode = 'stall', rej = 0, n = 0; process.on('unhandledRejection', () => rej++);
const server = createServer((_q, res) => { const m = mode === 'mixed' ? (n++ % 2 ? 'ok' : 'stall') : mode;
  if (m === 'ok') { res.writeHead(200); return res.end(JSON.stringify({ ...request, role: 'EDITOR', allowed: true })); } res.writeHead(200); res.write('{'); });
server.listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${server.address().port}${RESOLVE_PATH}`; const gc = setInterval(() => global.gc(), 100);
  const call = async () => { const t = performance.now(); const r = await resolveDiagramAccess(request, { url, key: privateKey, keyId: 'k' }); return [r.outcome, Math.round(performance.now() - t)]; };
  const follow = [], mixed = {};
  for (let i = 0; i < 10; i++) { mode = 'stall'; await Promise.all(Array.from({ length: 20 }, call)); mode = 'ok'; follow.push(await call()); }
  for (let i = 0; i < 3; i++) { mode = 'mixed'; n = 0; for (const [o, ms] of await Promise.all(Array.from({ length: 20 }, call))) { const k = o + (ms >= 1990 ? ' at-deadline' : ' fast'); mixed[k] = (mixed[k] || 0) + 1; } }
  console.log(JSON.stringify({ followUps: follow.length, allowed: follow.filter((f) => f[0] === 'ALLOWED').length, maxFollowMs: Math.max(...follow.map((f) => f[1])), mixed60: mixed, unhandled: rej }));
  clearInterval(gc); process.exit(0); });
