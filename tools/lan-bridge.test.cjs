const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { lanAddress, forwardPath, bridge, startBridges } = require('./lan-bridge.cjs');

const nets = { lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }], en0: [{ family: 'IPv4', address: '192.168.31.53', internal: false }], utun: [{ family: 'IPv4', address: '100.64.1.2', internal: false }] };

test('off by default: no bridge without ARCHLOOM_LAN=1', async () => {
  assert.deepEqual(await startBridges({}), []);
  assert.deepEqual(await startBridges({ ARCHLOOM_LAN: 'true' }), []);
});

test('binds only to a private address of this machine', () => {
  assert.equal(lanAddress({}, nets), '192.168.31.53');
  assert.equal(lanAddress({ ARCHLOOM_LAN_HOST: '192.168.31.53' }, nets), '192.168.31.53');
  for (const host of ['0.0.0.0', '::', '100.64.1.2', '127.0.0.1', '192.168.99.9']) assert.throws(() => lanAddress({ ARCHLOOM_LAN_HOST: host }, nets));
  assert.throws(() => lanAddress({}, { lo0: nets.lo0 }));
});

test('internal routes and malformed paths are never forwarded', () => {
  assert.equal(forwardPath('/api/projects?x=1'), '/api/projects?x=1');
  assert.equal(forwardPath('//internal/x'), '/x'); // parsed as host 'internal', path /x: never an internal route
  for (const p of ['/internal/v1/diagram-access', '/INTERNAL', '/api/../internal/v1/tutor-access', '/api/%2e%2e/internal/x', '/%69nternal/x', '/%E0%A4%A']) assert.equal(forwardPath(p), undefined, p);
});

test('forwards public routes to loopback and refuses internal ones', async () => {
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push([req.url, req.headers.host]); res.end('ok'); });
  await new Promise(r => upstream.listen(0, '127.0.0.1', r));
  const port = upstream.address().port;
  const front = await bridge(0, '127.0.0.1', '127.0.0.1', port); // in LAN mode: the Wi-Fi address, same port as the service
  const via = path => new Promise(r => http.get({ host: '127.0.0.1', port: front.address().port, path }, res => { let b = ''; res.on('data', c => b += c); res.on('end', () => r([res.statusCode, b])); }));
  assert.deepEqual(await via('/api/projects?x=1'), [200, 'ok']);
  assert.deepEqual(await via('/internal/v1/diagram-access'), [404, '']);
  assert.deepEqual(await via('/api/%2e%2e/internal/x'), [404, '']);
  assert.deepEqual(seen, [['/api/projects?x=1', `localhost:${port}`]]);
  front.close(); upstream.close();
});
