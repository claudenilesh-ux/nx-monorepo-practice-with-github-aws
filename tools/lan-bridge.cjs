#!/usr/bin/env node
// Opt-in Wi-Fi mode for testing on a physical phone (developer decision, 20 Dec 2026). The local services stay bound to
// loopback and keep their host guards; with ARCHLOOM_LAN=1 this bridge listens on the Mac's private Wi-Fi address only
// and forwards to them. Internal service-to-service routes (/internal/...) are never forwarded. Off by default.
const http = require('node:http');
const { networkInterfaces } = require('node:os');

const PORTS = [3001, 3003, 3004]; // express-api, diagram-service, tutor-service
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** The Mac's private IPv4 address on Wi-Fi/Ethernet, or the one named by ARCHLOOM_LAN_HOST if it is ours and private. */
function lanAddress(env = process.env, nets = networkInterfaces()) {
  const own = Object.values(nets).flat().filter(n => n && n.family === 'IPv4' && !n.internal && PRIVATE.test(n.address)).map(n => n.address);
  const wanted = env.ARCHLOOM_LAN_HOST;
  if (wanted !== undefined) { if (!own.includes(wanted)) throw new Error('ARCHLOOM_LAN_HOST is not a private address of this machine'); return wanted; }
  if (!own.length) throw new Error('No private Wi-Fi or Ethernet address found');
  return own[0];
}

/** The normalised path and query a request may be forwarded with, or undefined: internal service-to-service routes and
 * malformed paths never cross the bridge. The path that is checked is the path that is sent. */
function forwardPath(url) {
  try {
    const u = new URL(url, 'http://x');
    return /^\/+internal(\/|$)/i.test(decodeURIComponent(u.pathname)) ? undefined : u.pathname + u.search;
  } catch { return undefined; }
}

function bridge(port, address, target = 'localhost', upstream = port) { // localhost: Node tries ::1 and 127.0.0.1 (express-api may be ::1 only)
  const server = http.createServer((req, res) => {
    const path = forwardPath(req.url);
    if (path === undefined) { res.writeHead(404).end(); return; }
    const up = http.request({ host: target, autoSelectFamily: true, port: upstream, method: req.method, path, headers: { ...req.headers, host: `localhost:${upstream}` } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(up);
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, address, () => resolve(server)); });
}

async function startBridges(env = process.env) {
  if (env.ARCHLOOM_LAN !== '1') return [];
  const address = lanAddress(env);
  const servers = await Promise.all(PORTS.map(p => bridge(p, address)));
  console.log(`LAN mode: services reachable at http://${address}:{${PORTS.join(',')}} (internal routes blocked)`);
  return servers;
}

module.exports = { lanAddress, forwardPath, bridge, startBridges, PORTS };

if (require.main === module) startBridges().then(s => { if (!s.length) { console.error('Set ARCHLOOM_LAN=1 to open the Wi-Fi bridge.'); process.exitCode = 1; } }, e => { console.error(e.message); process.exitCode = 1; });
