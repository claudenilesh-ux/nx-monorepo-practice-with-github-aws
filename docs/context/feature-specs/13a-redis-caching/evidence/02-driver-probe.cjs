// Feature 13A.02 R5: characterizes the installed node-redis against a local fake RESP server.
// No real Redis, no credentials. Run from the repository root: node docs/context/feature-specs/13a-redis-caching/evidence/02-driver-probe.cjs
const net = require('node:net');
const { createClient } = require('redis');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = () => { const s = performance.now(); return () => Math.round(performance.now() - s); };

/** Minimal RESP server: records every command; `mode.hold` withholds replies, `mode.auth` is the AUTH reply. */
async function fake(mode = {}) {
  const f = { commands: [], sockets: [], held: [], connections: 0 };
  const server = net.createServer((socket) => {
    f.connections++; f.sockets.push(socket);
    let buffer = '';
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      buffer += chunk.toString('latin1');
      for (;;) {
        const head = /^\*(\d+)\r\n/.exec(buffer);
        if (!head) return;
        let at = head[0].length; const args = [];
        for (let i = 0; i < Number(head[1]); i++) {
          const len = /^\$(\d+)\r\n/.exec(buffer.slice(at, at + 20));
          if (!len || buffer.length < at + len[0].length + Number(len[1]) + 2) return;
          at += len[0].length; args.push(buffer.slice(at, at + Number(len[1]))); at += Number(len[1]) + 2;
        }
        buffer = buffer.slice(at);
        f.commands.push({ c: f.connections, name: args[0], key: args[1] });
        if (args[0] === 'AUTH') { if (mode.auth !== null) socket.write(mode.auth ?? '+OK\r\n'); continue; }
        const reply = () => socket.write(args[0] === 'PING' ? '+PONG\r\n' : args[0] === 'GET' ? `$${args[1].length}\r\n${args[1]}\r\n` : '+OK\r\n');
        if (mode.hold) f.held.push(reply); else reply();
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  f.port = server.address().port; f.server = server; f.mode = mode;
  f.stop = () => { f.sockets.forEach((s) => s.destroy()); server.close(); };
  return f;
}

async function client(f, extra = {}, socket = {}) {
  const log = [];
  const clock = t0();
  const c = createClient({ RESP: 2, maintNotifications: 'disabled', disableClientInfo: true, disableOfflineQueue: true, password: 'synthetic', commandsQueueMaxLength: 3,
    socket: { host: '127.0.0.1', port: f.port, connectTimeout: 1000, reconnectStrategy: () => 100, ...socket }, ...extra });
  c.on('error', (e) => log.push(`${clock()}ms error ${e.constructor.name}`));
  c.on('ready', () => log.push(`${clock()}ms ready`));
  c.connect().catch(() => {});
  if (f.mode.auth === undefined) while (!c.isReady) await sleep(5);
  return { c, log, clock };
}
const outcome = (p, clock) => p.then((v) => `resolved(${String(v).slice(0, 12)}) @${clock()}ms`, (e) => `rejected(${e.constructor.name}: ${e.message.slice(0, 60)}) @${clock()}ms`);

(async () => {
  console.log(`node ${process.version}, redis ${require('redis/package.json').version}`);

  { // 1-3, 6: deadline start, sent timeout, retention and queue limit, with and without rejectInFlight
    for (const rejectInFlight of [false, true]) {
      const f = await fake(); const { c } = await client(f); f.mode.hold = true;
      const clock = t0(); const b = c.withCommandOptions({ timeout: 100, rejectInFlight });
      const states = ['a', 'b', 'c'].map((k) => { const s = { v: 'pending' }; outcome(b.get(k), clock).then((v) => (s.v = v)); return s; });
      await sleep(300);
      console.log(`\n[sent, rejectInFlight=${rejectInFlight}] after 300ms:`, states.map((s) => s.v));
      console.log('  4th command while 3 sent are unanswered:', await outcome(b.get('d'), clock));
      f.held.splice(0).forEach((r) => r()); f.mode.hold = false; await sleep(50);
      console.log('  after late replies:', states.map((s) => s.v));
      console.log('  next command gets its own reply:', await outcome(b.get('next'), clock));
      c.destroy(); f.stop();
    }
  }
  { // 2: a command still queued (socket backpressure, server not reading) times out before transmission
    const f = await fake(); const { c } = await client(f); f.sockets[0].pause();
    const clock = t0(); const b = c.withCommandOptions({ timeout: 100 }); const big = 'x'.repeat(8 * 1024 * 1024);
    const r = [b.set('one', big), b.set('two', big), b.set('three', 'small')].map((p) => { const s = { v: 'pending' }; outcome(p, clock).then((v) => (s.v = v)); return s; });
    await sleep(300);
    console.log('\n[queued behind backpressure]', r.map((s) => s.v));
    c.destroy(); await sleep(20); console.log('  after destroy:', r.map((s) => s.v)); f.stop();
  }
  { // 7, 9: server closes the socket with commands outstanding; nothing is replayed on the new connection
    const f = await fake(); const { c } = await client(f); f.mode.hold = true; const clock = t0();
    const p = outcome(c.set('replay-probe', 'v'), clock); await sleep(50); f.mode.hold = false; f.sockets[0].destroy();
    console.log('\n[socket closed]', await p); await sleep(500);
    console.log('  server saw:', f.commands.map((x) => `c${x.c}:${x.name}`).join(' ')); c.destroy(); f.stop();
  }
  { // 8: socketTimeout on an idle connection, without and with pingInterval
    for (const pingInterval of [undefined, 200]) {
      const f = await fake(); const { c, log } = await client(f, { pingInterval }, { socketTimeout: 500 }); await sleep(1700);
      console.log(`\n[idle 1700ms, socketTimeout=500, pingInterval=${pingInterval}] connections=${f.connections}`, log.slice(0, 4)); c.destroy(); f.stop();
    }
  }
  { // 8: stalled server with continuing traffic: writes refresh the inactivity timer until the queue limit stops them
    const f = await fake(); const { c, log, clock } = await client(f, { commandsQueueMaxLength: 5, pingInterval: 200 }, { socketTimeout: 500 }); f.mode.hold = true;
    const start = clock(); const timer = setInterval(() => c.get('k').catch(() => {}), 300);
    while (f.connections < 2 && clock() - start < 6000) await sleep(20);
    clearInterval(timer);
    console.log(`\n[stalled, 1 command/300ms, limit 5, socketTimeout 500] reconnected after ${clock() - start}ms`, log.slice(1, 3), `sent on stalled socket=${f.commands.filter((x) => x.c === 1 && x.name !== 'AUTH').length}`);
    c.destroy(); f.stop();
  }
  { // 8: handshake stall (AUTH never answered)
    const f = await fake({ auth: null }); const { c, log } = await client(f, {}, { socketTimeout: 500 }); await sleep(1500);
    console.log(`\n[AUTH never answered] connections=${f.connections} ready=${c.isReady}`, log.slice(0, 2)); c.destroy(); f.stop();
  }
  { // 10: authentication rejection and a reconnect strategy that gives up
    const f = await fake({ auth: '-WRONGPASS invalid username-password pair or user is disabled.\r\n' }); const causes = [];
    const { c } = await client(f, {}, { reconnectStrategy: (_n, cause) => { causes.push(cause.constructor.name + ' ' + cause.message.slice(0, 9)); return false; } }); await sleep(800);
    console.log(`\n[WRONGPASS] connections=${f.connections} isOpen=${c.isOpen} strategy causes=`, causes); c.destroy(); f.stop();
  }
  process.exit(0);
})();
