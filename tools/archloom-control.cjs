// Lifecycle commands and single-instance state for tools/dev-archloom.cjs (the one unified launcher).
// Only Archloom's own Compose services (postgres, kafka, redis) are ever addressed, and only with stop/start/restart:
// never `down`, `-v` or volume commands, so data is never deleted.
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const root = path.join(__dirname, '..');
const stateDir = process.env.ARCHLOOM_STATE_DIR || path.join(root, 'tmp', 'archloom');
const lockFile = path.join(stateDir, 'launcher.json');
// kafka lives behind the "notifications" Compose profile.
const SERVICES = { postgres: [], kafka: ['--profile', 'notifications'], redis: [] };
const APP_STOP_WAIT_MS = Number(process.env.ARCHLOOM_STOP_WAIT_MS) || 80000;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function isLauncher(pid) {
  try {
    process.kill(pid, 0);
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).includes('dev-archloom');
  } catch (error) { return error.code === 'EPERM'; }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
function readLock() {
  try { return JSON.parse(fs.readFileSync(lockFile, 'utf8')); } catch { return null; }
}
function writeLock(state) {
  const temporary = `${lockFile}.${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify(state));
  fs.renameSync(temporary, lockFile);
}
/** Throws ALREADY_RUNNING:<pid> when another live launcher owns the lock; replaces a stale lock. */
function acquireLock(info) {
  fs.mkdirSync(stateDir, { recursive: true });
  const state = { pid: process.pid, startedAt: Date.now(), children: {}, endpoints: [], ...info };
  for (let attempt = 0; attempt < 2; attempt++) {
    try { fs.writeFileSync(lockFile, JSON.stringify(state), { flag: 'wx' }); return state; }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const current = readLock();
      if (current && current.pid !== process.pid && isLauncher(current.pid)) throw new Error(`ALREADY_RUNNING:${current.pid}`);
      fs.rmSync(lockFile, { force: true });
    }
  }
  throw new Error('Could not acquire the launcher lock');
}
function updateLock(change) {
  const current = readLock();
  if (!current || current.pid !== process.pid) return;
  change(current);
  writeLock(current);
}
function releaseLock() {
  const current = readLock();
  if (current && current.pid === process.pid) fs.rmSync(lockFile, { force: true });
}

function composeEnvironment() {
  require('@swc-node/register');
  require('../apps/express-api/src/app/config/load-local.ts').loadExpressLocal();
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NOTIFICATION_SMTP_') || key === 'NOTIFICATION_APP_ORIGIN') delete env[key];
  return env;
}
function compose(env, services, args, options = {}) {
  const profiles = [...new Set(services.flatMap(service => SERVICES[service]))];
  return spawnSync('docker', ['compose', ...profiles, ...args], { cwd: root, env, encoding: 'utf8', stdio: options.quiet ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'] });
}
function containers(env) {
  const result = compose(env, Object.keys(SERVICES), ['ps', '--all', '--format', 'json'], { quiet: true });
  if (result.error || result.status !== 0) return null;
  const text = result.stdout.trim();
  if (!text) return [];
  try { const parsed = JSON.parse(text); return Array.isArray(parsed) ? parsed : [parsed]; }
  catch { return text.split('\n').filter(Boolean).map(line => JSON.parse(line)); }
}
function probe(host, port) {
  return new Promise(resolve => {
    const socket = net.connect({ host, port, timeout: 800 });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}
const duration = ms => ms < 60000 ? `${Math.round(ms / 1000)}s` : ms < 3600000 ? `${Math.round(ms / 60000)}m` : `${(ms / 3600000).toFixed(1)}h`;

async function status() {
  const lock = readLock();
  const running = lock && isLauncher(lock.pid);
  if (running) {
    console.log(`Launcher: running (pid ${lock.pid}, ${lock.mode}, up ${duration(Date.now() - lock.startedAt)})`);
    const children = Object.entries(lock.children || {});
    for (const [pid, label] of children) console.log(`  ${alive(Number(pid)) ? 'running ' : 'DEAD    '} ${label} (pid ${pid})`);
    if (!children.length) console.log('  no application processes yet (starting)');
    for (const endpoint of lock.endpoints || []) console.log(`  ${(await probe(endpoint.host, endpoint.port)) ? 'listening' : 'NOT LISTENING'} ${endpoint.name} ${endpoint.host}:${endpoint.port}`);
  } else console.log('Launcher: not running');
  const rows = containers(composeEnvironment());
  if (rows === null) { console.log('Infrastructure: Docker or Compose unavailable'); return 1; }
  console.log('Infrastructure (Compose services):');
  for (const service of Object.keys(SERVICES)) {
    const row = rows.find(item => item.Service === service);
    console.log(`  ${service.padEnd(8)} ${row ? `${row.State}${row.Health ? ` (${row.Health})` : ''} - ${row.Status}` : 'not created'}`);
  }
  return 0;
}

async function stopLauncher() {
  const lock = readLock();
  if (!lock || !isLauncher(lock.pid)) { console.log('Launcher: not running'); return true; }
  console.log(`Stopping launcher (pid ${lock.pid}) and its processes gracefully.`);
  process.kill(lock.pid, 'SIGTERM');
  const deadline = Date.now() + APP_STOP_WAIT_MS;
  while (Date.now() < deadline && alive(lock.pid)) await sleep(200);
  if (alive(lock.pid)) { console.error(`Launcher (pid ${lock.pid}) is still stopping after ${APP_STOP_WAIT_MS / 1000}s; it will force-stop its children itself.`); return false; }
  console.log('Launcher stopped.');
  return true;
}

function targets(names) {
  const bad = names.filter(name => !SERVICES[name] && name !== 'apps');
  if (bad.length) throw new Error(`Unknown target "${bad[0]}". Use postgres, kafka, redis or apps.`);
  return names;
}

async function control(command, names) {
  targets(names);
  const infra = names.filter(name => SERVICES[name]);
  if (command === 'status') return status();
  if (command === 'stop' && !names.length) {
    const ok = await stopLauncher();
    const env = composeEnvironment();
    const result = compose(env, Object.keys(SERVICES), ['stop', ...Object.keys(SERVICES)]);
    return ok && result.status === 0 ? 0 : 1;
  }
  if (!names.length) throw new Error(`Usage: archloom:${command} -- <postgres|kafka|redis>`);
  if (names.includes('apps')) {
    if (command !== 'stop') throw new Error('Start applications with: npm run dev:archloom -- --local');
    if (!(await stopLauncher())) return 1;
  }
  if (!infra.length) return 0;
  const env = composeEnvironment();
  if (command !== 'start' && (infra.includes('postgres') || infra.includes('kafka')) && isRunningLauncher()) console.warn('Warning: applications are running and will lose this service.');
  const wait = ['--wait', '--wait-timeout', '90'];
  const steps = command === 'stop' ? [['stop', ...infra]]
    : command === 'start' ? [['up', '-d', '--no-recreate', ...wait, ...infra]]
    : [['restart', ...infra], ['up', '-d', '--no-recreate', ...wait, ...infra]];
  for (const step of steps) {
    const result = compose(env, infra, step);
    if (result.error || result.status !== 0) { console.error(`${command} ${infra.join(' ')} failed.`); return result.status || 1; }
  }
  console.log(`${command} ${infra.join(' ')}: done.`);
  return 0;
}
function isRunningLauncher() { const lock = readLock(); return Boolean(lock && isLauncher(lock.pid)); }

module.exports = { acquireLock, updateLock, releaseLock, control, stateDir };
