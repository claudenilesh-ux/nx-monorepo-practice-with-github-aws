#!/usr/bin/env node
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');

const lifecycle = require('./archloom-control.cjs');

const children = new Set();
const args = process.argv.slice(2);
if (['status', 'start', 'stop', 'restart'].includes(args[0])) {
  lifecycle.control(args[0], args.slice(1)).then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 1; });
  return;
}
// `--live` runs the public one-server release (deploy/README.md): the same processes, databases and loopback ports as
// --local --diagram-persistence --tutor, from finished builds (deploy/build.sh), with production Clerk keys and one https origin.
// `--trial` is the same release with Clerk development keys, for a few invited people before there is an own domain.
const release = ['live', 'trial'].find(name => args.includes(`--${name}`));
const live = Boolean(release);
if (live) {
  if (args.length > 1) { console.error(`--${release} takes no other option.`); process.exit(1); }
  args.push('--local', '--diagram-persistence', '--tutor');
  Object.assign(process.env, { ARCHLOOM_RELEASE:release, NODE_ENV:'production' });
}
// `--local` starts the whole local stack. Email is mock unless --live-email is given; --notifications and --mock-email
// are accepted for compatibility (--notifications alone now means the default mock delivery, never real email).
const liveEmail = args.includes('--live-email');
const notifications = args.includes('--local');
const mockEmail = notifications && !liveEmail;
const externalFrontend = args.includes('--external-frontend');
// 13.07 R8: ordinary local diagram persistence is off unless this flag is given and its whole preflight passes.
const diagramPersistence = args.includes('--diagram-persistence');
// V2.03 unit 03: the AI tutor service (Groq, local development only) runs only with this flag.
const tutor = args.includes('--tutor');
let stopping = false;
let exitCode = 0;
let forceTimer;

function start(command, args, env, capture = false) {
  const child = spawn(command, args, { env, stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit', detached: process.platform !== 'win32' });
  children.add(child);
  const label = args.filter(arg => !arg.startsWith('-')).slice(0, 2).join(' ');
  lifecycle.updateLock(state => { state.children[child.pid] = `${command} ${label}`; });
  child.once('error', () => { console.error(`Could not start ${command}.`); stop(1); });
  child.once('exit', () => lifecycle.updateLock(state => { delete state.children[child.pid]; }));
  child.once('close', (code, signal) => {
    children.delete(child);
    if (!stopping) {
      console.error(`${command} exited${signal ? ` (${signal})` : ` (${code})`}.`);
      stop(code || 1);
    }
    if (stopping && children.size === 0) { clearTimeout(forceTimer); process.exitCode = exitCode; }
  });
  return child;
}
// What `nx <target>` runs, started directly from its build in a live release: no build tool runs on the server.
const BUILT = {
  'serve express-api': 'dist/apps/express-api/main.js',
  'serve notification-service': 'dist/apps/notification-service/src/main.js',
  'consumer notification-service': 'dist/apps/notification-service/src/consumer.js',
  'delivery notification-service': 'dist/apps/notification-service/src/delivery-runtime.js',
  'failure-publisher notification-service': 'dist/apps/notification-service/src/failure-runtime.js',
  'run express-api:outbox': 'dist/apps/express-api-outbox/main.js',
  'run express-api:lifecycle-publisher': 'dist/apps/express-api-lifecycle/main.js',
  'run diagram-service:deletion-worker': 'dist/apps/diagram-service/src/deletion-worker.js',
  'serve diagram-service': 'dist/apps/diagram-service/src/main.js',
  'serve tutor-service': 'dist/apps/tutor-service/src/main.js',
};
const startApp = (nxArgs, env, capture) => live ? start(process.execPath, [BUILT[nxArgs.slice(0, 2).join(' ')]], env, capture) : start('nx', nxArgs, env, capture);
const build = (target, env) => live ? undefined : runOnce('nx', ['run', target], env); // a live release was built before it starts
/** The one browser origin: the local web app, or the public address in a live release (the Project Service's CORS_ORIGIN). */
const webOrigin = project => live ? project.CORS_ORIGIN : 'http://localhost:3000';
function assertLiveBuild(project) {
  const { readFileSync } = require('node:fs');
  let built;
  try { built = readFileSync('dist/live-origin', 'utf8').trim(); } catch { /* reported below */ }
  if (!built || built !== `${release} ${project.CORS_ORIGIN}` || !Object.values(BUILT).every(existsSync)) throw new Error('LIVE_BUILD_MISSING');
  if (!project.REDIS_PASSWORD) throw new Error('LIVE_REDIS_MISSING');
}
function signalChild(child, signal) {
  try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, signal); } catch { /* Already exited. */ }
}
function stop(code) {
  if (stopping) return;
  stopping = true; exitCode = code;
  for (const child of children) signalChild(child, 'SIGTERM');
  if (!children.size) { process.exitCode = code; return; }
  forceTimer = setTimeout(() => { for (const child of children) signalChild(child, 'SIGKILL'); }, notifications ? 65000 : 5000);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
// Children are detached, so a closed terminal would otherwise orphan them on their ports.
process.on('SIGHUP', () => stop(0));

// Trusted mkcert certificate kept outside the repository; loopback use only.
const certificate = join(homedir(), '.archloom/https/localhost-cert.pem');
const certificateKey = join(homedir(), '.archloom/https/localhost-key.pem');
const isLoopback = origin => ['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname);
const isProviderKey = key => key.startsWith('NOTIFICATION_SMTP_') || key === 'NOTIFICATION_APP_ORIGIN';
const withSystemCa = env => ({ ...env, NODE_OPTIONS:`${env.NODE_OPTIONS || ''} --use-system-ca`.trim() });

function startApps(env, httpsOrigin) {
  if (stopping) return;
  console.log('Starting Next.js and Express. Press Ctrl+C to stop them.');
  lifecycle.updateLock(state => { state.endpoints = [
    { name: 'express-api', host: notifications ? '::1' : 'localhost', port: Number(env.PORT || 3001) },
    ...(externalFrontend ? [] : [{ name: 'next-app', host: 'localhost', port: httpsOrigin ? Number(new URL(httpsOrigin).port || 443) : 3000 }]),
    ...(notifications ? [{ name: 'notification-service', host: '127.0.0.1', port: 3002 }] : []),
    ...(diagramPersistence ? [{ name: 'diagram-service', host: '127.0.0.1', port: 3003 }] : []),
    ...(tutor ? [{ name: 'tutor-service', host: '127.0.0.1', port: 3004 }] : []),
  ]; });
  const frontend = notifications ? { ...env } : env;
  if (notifications) for (const key of Object.keys(frontend)) if (key === 'DATABASE_URL' || key === 'DIRECT_URL' || key.startsWith('PG') || key.startsWith('NOTIFICATION_') || key.startsWith('PROJECT_MIGRATION_') || key.startsWith('REDIS_') || key.startsWith('DIAGRAM_') || key.startsWith('TUTOR_') || key.startsWith('LLM_') || key === 'RUN_DATABASE_TESTS' || key === 'POSTGRES_PASSWORD') delete frontend[key];
  // Always set, so a value left in the frontend's .env.local can never switch persistence on without the services.
  if (notifications) frontend.NEXT_PUBLIC_DIAGRAM_PERSISTENCE = live ? release : diagramPersistence ? 'local-development' : '';
  if (diagramPersistence) Object.assign(frontend, { NEXT_PUBLIC_API_URL:live ? env.CORS_ORIGIN : 'http://localhost:3001', NEXT_PUBLIC_DIAGRAM_API_URL:live ? env.CORS_ORIGIN : 'http://localhost:3003' });
  if (notifications) frontend.NEXT_PUBLIC_TUTOR_API_URL = live ? env.CORS_ORIGIN : tutor ? 'http://localhost:3004' : '';
  if (!externalFrontend) {
    // hostname must be `localhost`: with an IP address Next.js sends the sign-in rewrite back to itself and answers 500
    if (live) start(process.execPath, ['node_modules/next/dist/bin/next', 'start', 'apps/next-app', '--hostname=localhost', '--port=3000'], frontend);
    else if (httpsOrigin) start('nx', ['dev', 'next-app', '--hostname=localhost', `--port=${new URL(httpsOrigin).port || '443'}`, '--experimental-https', `--experimental-https-key=${certificateKey}`, `--experimental-https-cert=${certificate}`], withSystemCa(frontend));
    else start('nx', notifications ? ['dev', 'next-app', '--hostname=localhost'] : ['dev', 'next-app'], frontend);
  }
  startApp(['serve', 'express-api'], notifications ? { ...env, HOST:'::1' } : env.ARCHLOOM_DATABASE_PROFILE === 'cloud' ? { ...env, NX_LOAD_DOT_ENV_FILES: 'false' } : env);
  // opt-in Wi-Fi mode for a physical phone: off unless ARCHLOOM_LAN=1; the services themselves stay on loopback
  if (process.env.ARCHLOOM_LAN === '1') require('./lan-bridge.cjs').startBridges(process.env).catch(error => { console.error(`LAN mode: ${error.message}`); stop(1); });
}

function runOnce(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = start(command, args, env);
    child.removeAllListeners('close');
    child.once('close', (code, signal) => {
      children.delete(child);
      if (stopping) {
        if (!children.size) { clearTimeout(forceTimer); process.exitCode = exitCode; }
        reject(new Error('Startup stopped'));
      } else if (code === 0 && !signal) resolve();
      else reject(new Error('Build failed'));
    });
  });
}

// Redis is optional infrastructure: any failure here is reported and startup continues without it.
async function startLocalRedis(env) {
  if (!env.REDIS_PASSWORD) { console.warn('REDIS_PASSWORD is not set; skipping Redis. Project functions continue without it.'); return; }
  console.log('Starting local Redis (optional).');
  try { await runOnce('docker', ['compose', 'up', '-d', '--wait', '--wait-timeout', '30', 'redis'], env); }
  catch { if (!stopping) console.warn('Redis did not become ready; continuing without it. Project functions are unaffected.'); }
}

// Runs the callback once the child prints its readiness marker; a silent or exiting child stops the whole stack.
function whenReady(child, marker, label, then) {
  let output = '';
  const deadline = setTimeout(() => { console.error(`${label} readiness timed out.`); stop(1); }, 90000);
  child.once('close', () => clearTimeout(deadline));
  const forward = data => process.stdout.write(data);
  child.stdout.on('data', function watch(chunk) {
    forward(chunk);
    output = (output + chunk.toString()).slice(-4096);
    if (!stopping && output.includes(marker)) {
      clearTimeout(deadline);
      child.stdout.removeListener('data', watch);
      child.stdout.on('data', forward);
      then();
    }
  });
}

const LIFECYCLE_TOPIC = 'archloom-local-project-lifecycle';
const DELETION_GROUP = 'archloom-local-diagram-deletion';

// The effective boundary of a persistence role, beyond the privileges it must have: no administrative attribute, no role
// membership (inherited or by SET ROLE), no ownership or CREATE anywhere, and no table privilege its grant script omits.
const ADMINISTRATIVE_ROLE = `SELECT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS administrative,
  EXISTS (SELECT 1 FROM pg_auth_members WHERE member = r.oid) AS member,
  (has_database_privilege(current_database(), 'CREATE')
    OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' AND has_schema_privilege(oid, 'CREATE'))
    -- Owner dependencies, not privileges: an owner may revoke its own CREATE and still drop or re-grant. Covers the
    -- database (and with it public through pg_database_owner), schemas, relations, functions and types.
    OR EXISTS (SELECT 1 FROM pg_shdepend WHERE refclassid = 'pg_authid'::regclass AND refobjid = r.oid AND deptype = 'o')) AS ddl
  FROM pg_roles r WHERE rolname = current_user`;
// $1: allowed privileges by table. $2: the one table to inspect, or NULL for every table of the public schema.
const EXCESS_PRIVILEGE = `SELECT c.relname AS "table", p AS privilege FROM pg_class c
  CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p','v','m','f') AND ($2::text IS NULL OR c.relname = $2)
    AND NOT COALESCE($1::jsonb -> c.relname::text, '[]'::jsonb) ? p
    AND CASE WHEN p IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN has_any_column_privilege(c.oid, p) ELSE has_table_privilege(c.oid, p) END
  LIMIT 1`;
const API_UPDATE_COLUMNS = ['snapshot','schemaVersion','revision','updatedAt','updatedBy'];
const BOARD_UPDATE_COLUMNS = ['document','schemaVersion','revision','updatedAt','updatedBy']; // V2.03 unit 05
// V2.03C-U3: checked only where the canvas migration is applied (until then the database has no such tables, and the
// /canvas routes must stay off). The API role reads the write authority and never changes it (U3-Q2).
const CANVAS_UPDATE_COLUMNS = ['document','schemaVersion','revision','identity','updatedAt','updatedBy'];
const CANVAS_PRIVILEGES = {
  archloom_diagrams_dev: { CanvasDocument:['SELECT','INSERT'], CanvasSaveOperation:['SELECT','INSERT','DELETE'], CanvasVersion:['SELECT','INSERT'], CanvasWriteAuthority:['SELECT'] },
  archloom_diagrams_cleanup_dev: { CanvasDocument:['SELECT','DELETE'], CanvasSaveOperation:['SELECT','DELETE'], CanvasVersion:['SELECT','DELETE'], CanvasWriteAuthority:['SELECT','DELETE'] },
};
// EXECUTE, effective (through inherited roles too): only the API role may run the new-project initialisation.
const CANVAS_FUNCTIONS = { 'public.canvas_authority_init(uuid)': 'archloom_diagrams_dev', 'public.canvas_set_authority(uuid,text,text,text)': null };

// 13.07 R8-R10: every configuration, signing identity, live database identity, privilege and migration check of local
// diagram persistence, before any application starts. It changes nothing. Reasons are fixed text, never values.
// V2.03 unit 03: tutor-service configuration, its signing identity and the stack it must match, before anything starts.
// It changes nothing. Reasons are fixed text, never values.
function prepareTutor(project) {
  const { createPublicKey } = require('node:crypto');
  const fail = reason => { throw new Error(`Tutor service preflight: ${reason}`); };
  const tutorEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(DATABASE_URL$|DIRECT_URL$|PG|POSTGRES_|NOTIFICATION_|PROJECT_|REDIS_|CLERK_|DIAGRAM_|TUTOR_SERVICE_PUBLIC_KEYS$)/.test(key)));
  Object.assign(tutorEnv, { NX_LOAD_DOT_ENV_FILES:'false' });
  let config;
  try { config = require('../apps/tutor-service/src/config.ts').loadTutorConfig(tutorEnv); } catch (error) { fail(`invalid configuration (${String(error.message).split(':')[0]})`); }
  const endpoint = new URL(config.project.url);
  if (config.port !== 3004 || (project.PORT || '3001') !== '3001' || endpoint.hostname !== '[::1]' || endpoint.port !== '3001' || config.clerk.origin !== webOrigin(project) || config.clerk.publishableKey !== project.CLERK_PUBLISHABLE_KEY) fail('ports, access URL, browser origin or Clerk instance do not match the local stack');
  try {
    const keys = JSON.parse(project.TUTOR_SERVICE_PUBLIC_KEYS || '{}');
    const spki = key => createPublicKey(key).export({ type:'spki', format:'pem' });
    if (spki(keys[config.project.keyId]) !== spki(config.project.key)) throw new Error();
  } catch { fail('the Project Service does not hold the matching tutor public key'); }
  if (!tutorEnv.LLM_API_KEY) console.warn('Tutor service: LLM_API_KEY is not set; only rehearsal lessons will work.');
  return tutorEnv;
}

async function prepareDiagramPersistence(project, Client) {
  const { createPublicKey } = require('node:crypto');
  const fail = reason => { throw new Error(`Diagram persistence preflight: ${reason}`); };
  const check = (reason, run) => { try { return run(); } catch { return fail(reason); } };
  const base = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(DATABASE_URL$|DIRECT_URL$|PG|POSTGRES_|NOTIFICATION_|PROJECT_|REDIS_|CLERK_|DIAGRAM_SERVICE_PUBLIC_KEYS$|DIAGRAM_CLEANUP_|DIAGRAM_DELETION_)/.test(key)));
  const diagram = { ...base, DIAGRAM_PERSISTENCE:'local-development', NX_LOAD_DOT_ENV_FILES:'false' };
  const runtime = check('invalid Diagram Service database configuration', () => require('../apps/diagram-service/src/config.ts').loadRuntimeConfig(diagram));
  const access = check('invalid Diagram Service authorization configuration', () => require('../apps/diagram-service/src/access-config.ts').loadAccessConfig(diagram));
  check('Clerk development keys, the development Project Service and a local-development signing key are required', () => require('../apps/diagram-service/src/activation.ts').assertModeAccess('local-development', access, live && require('../libs/service-auth/src/config.ts').liveRelease(process.env, access.clerk)));
  const endpoint = new URL(access.project.url);
  if (runtime.port !== 3003 || (project.PORT || '3001') !== '3001' || endpoint.hostname !== '[::1]' || access.clerk.origin !== webOrigin(project) || access.clerk.publishableKey !== project.CLERK_PUBLISHABLE_KEY) fail('ports, access URL, browser origin or Clerk instance do not match the local stack');
  check('the Project Service does not hold exactly the matching local-development public key', () => {
    const keys = JSON.parse(project.DIAGRAM_SERVICE_PUBLIC_KEYS || '{}');
    const spki = key => createPublicKey(key).export({ type:'spki', format:'pem' });
    if (!Object.keys(keys).every(id => id.startsWith('local-development-')) || spki(keys[access.project.keyId]) !== spki(access.project.key)) throw new Error();
  });
  const cleanupUrl = check('missing or invalid cleanup database configuration', () => {
    const url = process.env.DIAGRAM_CLEANUP_DATABASE_URL || require('dotenv').parse(require('node:fs').readFileSync('apps/diagram-service/.env.cleanup.local')).DIAGRAM_CLEANUP_DATABASE_URL;
    require('../apps/diagram-service/src/target.ts').validateCleanupTarget(url, base, false);
    return url;
  });
  const databases = [
    // The Project Service role legitimately holds other application tables: only the lifecycle outbox is bounded.
    [project.DATABASE_URL, 'archloom', 'archloom_project_dev', { ProjectLifecycleOutbox:['SELECT','INSERT','UPDATE'] }, 'ProjectLifecycleOutbox'],
    [runtime.url, 'archloom_diagrams', 'archloom_diagrams_dev', { Diagram:['SELECT','INSERT'], DiagramSaveOperation:['SELECT','INSERT','DELETE'], DiagramVersion:['SELECT','INSERT'], DiagramDeletionTombstone:['SELECT'], Board:['SELECT','INSERT'], BoardSaveOperation:['SELECT','INSERT','DELETE'] }, null],
    [cleanupUrl, 'archloom_diagrams', 'archloom_diagrams_cleanup_dev', { Diagram:['SELECT','DELETE'], DiagramSaveOperation:['SELECT','DELETE'], DiagramVersion:['SELECT','DELETE'], DiagramDeletionTombstone:['SELECT','INSERT'], DiagramDeletionQuarantine:['SELECT','INSERT'], Board:['SELECT','DELETE'], BoardSaveOperation:['SELECT','DELETE'] }, null],
  ];
  let canvasTables = false;
  for (const [url, database, role, listed, only] of databases) {
    const db = new Client({ connectionString:url, connectionTimeoutMillis:2000 });
    let required = listed;
    try {
      await db.connect();
      const identity = await db.query('SELECT current_database() AS database, current_user AS role');
      if (identity.rows.length !== 1 || identity.rows[0].database !== database || identity.rows[0].role !== role) fail(`unexpected live identity for ${role}`);
      if (CANVAS_PRIVILEGES[role] && (await db.query(`SELECT to_regclass('public."CanvasDocument"') IS NOT NULL AS present`)).rows[0].present) {
        canvasTables = true;
        required = { ...listed, ...CANVAS_PRIVILEGES[role] };
        for (const [fn, owner] of Object.entries(CANVAS_FUNCTIONS)) {
          const { allowed } = (await db.query('SELECT has_function_privilege(current_user, $1, \'EXECUTE\') AS allowed', [fn])).rows[0];
          if (allowed !== (owner === role)) fail(`${allowed ? 'excess' : 'missing'} EXECUTE privilege on ${fn.split('(')[0]} for ${role}`);
        }
      }
      const attributes = (await db.query(ADMINISTRATIVE_ROLE)).rows[0];
      if (attributes.administrative !== false) fail(`administrative role attribute on ${role}`);
      if (attributes.member !== false) fail(`role membership on ${role}`);
      if (attributes.ddl !== false) fail(`ownership or CREATE privilege on ${role}`);
      for (const [table, privileges] of Object.entries(required)) {
        for (const privilege of privileges) {
          const result = await db.query("SELECT has_table_privilege(current_user, 'public.' || quote_ident($1), $2) AS allowed", [table, privilege]);
          if (result.rows[0].allowed !== true) fail(`wrong ${privilege} privilege on ${table} for ${role}`);
        }
      }
      const allowed = role === 'archloom_diagrams_dev' ? { ...required, Diagram:[...required.Diagram, 'UPDATE'], Board:[...required.Board, 'UPDATE'], ...(required.CanvasDocument ? { CanvasDocument:[...required.CanvasDocument, 'UPDATE'] } : {}) } : required;
      const excess = (await db.query(EXCESS_PRIVILEGE, [JSON.stringify(allowed), only])).rows[0];
      if (excess) fail(`excess ${excess.privilege} privilege on ${excess.table} for ${role}`);
      if (role === 'archloom_diagrams_dev') {
        // Saves lock and replace the row through column grants, which table privilege checks do not report.
        for (const [table, updatable] of [['Diagram', API_UPDATE_COLUMNS], ['Board', BOARD_UPDATE_COLUMNS], ...(required.CanvasDocument ? [['CanvasDocument', CANVAS_UPDATE_COLUMNS]] : [])]) {
          const columns = (await db.query(`SELECT bool_and(has_column_privilege(current_user, attrelid, attnum, 'UPDATE')) FILTER (WHERE attname = ANY($1::text[])) AS columns_ok,
            bool_or(has_column_privilege(current_user, attrelid, attnum, 'UPDATE')) FILTER (WHERE attname <> ALL($1::text[])) AS columns_excess
            FROM pg_attribute WHERE attrelid = to_regclass('public.' || quote_ident($2)) AND attnum > 0 AND NOT attisdropped`, [updatable, table])).rows[0];
          if (!columns.columns_ok) fail(`missing column UPDATE privilege on ${table} for ${role}`);
          if (columns.columns_excess !== false) fail(`excess column UPDATE privilege on ${table} for ${role}`);
        }
      }
      if (database === 'archloom') {
        const capture = await db.query("SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.\"ProjectLifecycleOutbox\"') AND conname='ProjectLifecycleOutbox_environment_check' AND pg_get_constraintdef(oid) LIKE '%local-development%') AS capture_ok");
        if (!capture.rows[0].capture_ok) fail('the local lifecycle migration is missing');
      }
    } catch (error) {
      if (error.message.startsWith('Diagram persistence preflight:')) throw error;
      fail(`database check failed for ${role}; verify its migrations, grants and credentials`);
    } finally { await db.end().catch(() => undefined); }
  }
  check('invalid ARCHLOOM_CANVAS_DOCUMENT', () => require('../apps/diagram-service/src/activation.ts').canvasDocumentEnabled(diagram));
  // U3 builds delete from the canvas tables: without them every project deletion would fail (the worker refuses too).
  if (!canvasTables) fail('the canvas migration and its grants are missing; apply them first (U3 runbook)');
  Object.assign(project, { ARCHLOOM_LIFECYCLE_MODE:'local-development', PROJECT_LIFECYCLE_OUTBOX_ENABLED:'true', PROJECT_LIFECYCLE_TOPIC:LIFECYCLE_TOPIC });
  delete project.PROJECT_LIFECYCLE_REPLAY_SINCE;
  // Group initialization is a one-time operator step of the runbook, never passed through here.
  const worker = { ...base, NX_LOAD_DOT_ENV_FILES:'false', DIAGRAM_DELETION_WORKER:'local-development', DIAGRAM_CLEANUP_DATABASE_URL:cleanupUrl, DIAGRAM_DELETION_TOPIC:LIFECYCLE_TOPIC, DIAGRAM_DELETION_GROUP:DELETION_GROUP, KAFKA_BROKERS:'127.0.0.1:9092' };
  for (const key of Object.keys(worker)) if (key === 'DIAGRAM_DATABASE_URL' || key === 'DIAGRAM_MIGRATION_URL') delete worker[key];
  return { diagram, worker, build: base };
}

async function startNotifications() {
  const { validateProjectDevelopmentTarget } = require('../apps/express-api/src/app/config/load-local.ts');
  const { loadRuntimeConfig } = require('../apps/notification-service/src/config.ts');
  const { Client } = require('pg');
  const { Kafka, logLevel } = require('kafkajs');
  require('@confluentinc/kafka-javascript');
  const mode = mockEmail ? 'mock' : 'smtp';
  const topic = mockEmail ? 'archloom-local-project-access' : 'archloom-local-project-access-live';
  const group = mockEmail ? 'archloom-local-notifications' : 'archloom-local-notifications-live';
  const project = { ...process.env, ARCHLOOM_DATABASE_PROFILE:'local', ARCHLOOM_NOTIFICATION_MODE:'local-development', NOTIFICATION_DELIVERY_MODE:mode, PROJECT_OUTBOX_ENABLED:'true', PROJECT_OUTBOX_TOPIC:topic, KAFKA_BROKERS:'127.0.0.1:9092', NX_LOAD_DOT_ENV_FILES:'false' };
  const notification = { ...process.env, ARCHLOOM_NOTIFICATION_MODE:'local-development', NOTIFICATION_DELIVERY_MODE:mode, NX_LOAD_DOT_ENV_FILES:'false' };
  delete notification.DATABASE_URL;
  delete notification.DIRECT_URL;
  for (const key of Object.keys(notification)) if (key.startsWith('REDIS_')) delete notification[key];
  if (process.env.RUN_DATABASE_TESTS !== undefined || (process.env.NOTIFICATION_DELIVERY_MODE && process.env.NOTIFICATION_DELIVERY_MODE !== mode) || Object.keys(process.env).some(key => key.startsWith('NOTIFICATION_TEST_'))) throw new Error('Unsafe runtime configuration');
  for (const key of Object.keys(project)) if (isProviderKey(key)) delete project[key];
  validateProjectDevelopmentTarget(project);
  if (live) assertLiveBuild(project);
  const notificationUrl = loadRuntimeConfig(notification);
  if (notification.NOTIFICATION_DELIVERY_MODE !== mode || Object.keys(notification).some(key => key.startsWith('NOTIFICATION_TEST_'))) throw new Error('Unsafe notification configuration');
  if (['NOTIFICATION_ACCESS_URL','NOTIFICATION_SIGNING_KEY_ID','NOTIFICATION_SIGNING_KEY','NOTIFICATION_SNAPSHOT_KEY'].some(key => !notification[key])) throw new Error('Notification access settings are missing');
  const access = new URL(notification.NOTIFICATION_ACCESS_URL);
  if (access.protocol !== 'http:' || access.hostname !== '[::1]' || access.port !== (project.PORT || '3001') || access.username || access.password || !notification.NOTIFICATION_SIGNING_KEY || !notification.NOTIFICATION_SIGNING_KEY_ID || Buffer.from(notification.NOTIFICATION_SNAPSHOT_KEY || '', 'base64').length !== 32) throw new Error('Invalid mock delivery configuration');
  const publicKeys = JSON.parse(project.NOTIFICATION_SERVICE_PUBLIC_KEYS || '{}');
  if (!publicKeys || typeof publicKeys !== 'object' || typeof publicKeys[notification.NOTIFICATION_SIGNING_KEY_ID] !== 'string') throw new Error('Missing project access verification configuration');
  Object.assign(notification, { KAFKA_BROKERS:'127.0.0.1:9092', KAFKA_TOPIC:topic, KAFKA_GROUP_ID:group, NOTIFICATION_DLT_TOPIC:'archloom-local-notification-dlt', NOTIFICATION_FAILURE_PUBLISHER:'1' });
  let bindingReady = false;
  for (const [url, database, role, tables] of [
    [project.DATABASE_URL, 'archloom', 'archloom_project_dev', ['ProjectOutbox']],
    [notificationUrl, 'archloom_notifications', 'archloom_notification_dev', ['NotificationJob','FailureOutbox','EventQuarantine','MockAcceptance','ConsumerGroupRegistry']],
  ]) {
    const db = new Client({ connectionString:url, connectionTimeoutMillis:2000 });
    try {
      await db.connect();
      const identity = await db.query('SELECT current_database() AS database, current_user AS role');
      if (identity.rows.length !== 1 || identity.rows[0].database !== database || identity.rows[0].role !== role) throw new Error('Invalid database identity');
      const schema = await db.query("SELECT bool_and(to_regclass('public.' || quote_ident(name)) IS NOT NULL) AS ready FROM unnest($1::text[]) name", [tables]);
      if (!schema.rows[0].ready) throw new Error('Required database schema is missing');
      const grants = database === 'archloom' ? [['ProjectOutbox','SELECT,INSERT,UPDATE']] : [['NotificationJob','SELECT,INSERT,UPDATE'],['FailureOutbox','SELECT,INSERT,UPDATE'],['EventQuarantine','SELECT,INSERT'],['MockAcceptance','SELECT,INSERT'],['ConsumerGroupRegistry','SELECT,INSERT']];
      for (const [table, privileges] of grants) {
        for (const privilege of privileges.split(',')) {
          const result = await db.query("SELECT has_table_privilege(current_user, 'public.' || quote_ident($1), $2) AS allowed", [table, privilege]);
          if (!result.rows[0].allowed) throw new Error('Required database privilege is missing');
        }
      }
      const boundTable = database === 'archloom' ? 'ProjectOutbox' : 'FailureOutbox';
      const binding = await db.query("SELECT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.' || quote_ident($1)) AND a.attname='environment' AND NOT a.attisdropped) AS column_ok, EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass('public.' || quote_ident($1)) AND t.tgname=$2 AND t.tgenabled <> 'D') AS trigger_ok", [boundTable, `${boundTable}_environment_immutable`]);
      if (!binding.rows[0].column_ok || !binding.rows[0].trigger_ok) throw new Error('Environment binding migration is missing');
      if (database === 'archloom') {
        const delivery = await db.query("SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.\"ProjectOutbox\"') AND attname='deliveryMode' AND NOT attisdropped) AS column_ok, (SELECT count(*) = 2 FROM pg_trigger WHERE tgrelid=to_regclass('public.\"ProjectOutbox\"') AND tgname IN ('ProjectOutbox_delivery_mode_immutable','ProjectOutbox_v2_binding_required') AND tgenabled <> 'D') AS trigger_ok, EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.\"ProjectOutbox\"') AND conname='ProjectOutbox_delivery_mode_check' AND convalidated) AS constraint_ok, EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.\"ProjectOutbox\"') AND conname='ProjectOutbox_delivery_mode_check' AND convalidated AND pg_get_constraintdef(oid) LIKE '%smtp%') AS smtp_ok");
        if (new Set([delivery.rows[0].column_ok,delivery.rows[0].trigger_ok,delivery.rows[0].constraint_ok]).size !== 1) throw new Error('Incomplete local delivery migration');
        bindingReady = delivery.rows[0].column_ok && delivery.rows[0].trigger_ok && delivery.rows[0].constraint_ok;
        if (!mockEmail && (!bindingReady || !delivery.rows[0].smtp_ok)) throw new Error('Local live delivery migration is missing');
      }
      const requiredColumns = database === 'archloom' ? [['ProjectOutbox',['status','environment','nextAttemptAt','claimToken','leaseExpiresAt','payload']]] : [['NotificationJob',['mode','environment','status','nextAttemptAt','claimToken','leaseExpiresAt','snapshot','possibleSend','payloadFingerprint']],['FailureOutbox',['environment','status','nextAttemptAt','claimToken','leaseExpiresAt','eventId','quarantineId']]];
      for (const [table, columns] of requiredColumns) {
        const result = await db.query("SELECT count(*)::int AS count FROM pg_attribute WHERE attrelid=to_regclass('public.' || quote_ident($1)) AND attname=ANY($2::text[]) AND NOT attisdropped", [table, columns]);
        if (result.rows[0].count !== columns.length) throw new Error('Required migration columns are missing');
      }
      if (database !== 'archloom') {
        const job = await db.query("SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.\"NotificationJob\"') AND conname='NotificationJob_mode_check' AND pg_get_constraintdef(oid) LIKE '%local-development%') AS mode_ok, EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.\"NotificationJob\"') AND tgname='NotificationJob_binding_immutable' AND tgenabled <> 'D') AS trigger_ok");
        if (!job.rows[0].mode_ok || !job.rows[0].trigger_ok) throw new Error('Notification binding migration is missing');
        if (!mockEmail) {
          const live = await db.query("SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.\"NotificationJob\"') AND conname='NotificationJob_mode_check' AND convalidated AND pg_get_constraintdef(oid) LIKE '%smtp%') AS ready");
          if (!live.rows[0].ready) throw new Error('Local live notification migration is missing');
        }
      }
    } finally { await db.end().catch(() => undefined); }
  }
  const persistence = diagramPersistence ? await prepareDiagramPersistence(project, Client) : null;
  const tutorEnv = tutor ? prepareTutor(project) : null;
  const requiredTopics = [topic, 'archloom-local-notification-dlt', ...(persistence ? [LIFECYCLE_TOPIC] : [])];
  const admin = new Kafka({ brokers:['127.0.0.1:9092'], logLevel:logLevel.NOTHING, connectionTimeout:3000, retry:{retries:0} }).admin();
  try {
    await admin.connect();
    const cluster = await admin.describeCluster();
    const topics = await admin.listTopics();
    if (!cluster.brokers.length || cluster.brokers.some(b => !['127.0.0.1','localhost'].includes(b.host)) || !requiredTopics.every(t => topics.includes(t))) throw new Error('Invalid Kafka configuration');
  } finally { await admin.disconnect().catch(() => undefined); }
  if (stopping) return;
  const notificationNonDelivery = { ...notification };
  // Blank rather than deleted: each process reloads .env.local, which fills in missing keys only.
  for (const key of Object.keys(notificationNonDelivery)) if (isProviderKey(key)) notificationNonDelivery[key] = '';
  if (mockEmail) for (const key of Object.keys(notification)) if (isProviderKey(key)) notification[key] = '';
  await build('notification-service:build', notificationNonDelivery);
  let httpsOrigin;
  if (!mockEmail) {
    const {readSmtpConfiguration} = require('../apps/notification-service/src/smtp-adapter.ts');
    const provider = readSmtpConfiguration(notification);
    if (externalFrontend && !isLoopback(provider.origin)) throw new Error('INVALID_APP_ORIGIN');
    if (isLoopback(provider.origin)) {
      if (!externalFrontend && (!existsSync(certificate) || !existsSync(certificateKey))) throw new Error('Local HTTPS certificate is missing');
      httpsOrigin = new URL(provider.origin).origin;
      project.CORS_ORIGIN = httpsOrigin;
    }
  }
  if (stopping) return;
  await build('express-api:outbox-build', project);
  if (persistence) {
    await build('express-api:lifecycle-build', project);
    await build('diagram-service:build', persistence.build);
  }
  if (tutorEnv) await build('tutor-service:build', tutorEnv);
  if (stopping) return;
  if (bindingReady) project.ARCHLOOM_LOCAL_DELIVERY_BINDING='1';
  startApps(project, httpsOrigin);
  if (httpsOrigin) console.log(`Archloom application: ${httpsOrigin}/editor`);
  startApp(['serve','notification-service','--excludeTaskDependencies'], notificationNonDelivery);
  const consumer = startApp(['consumer','notification-service','--excludeTaskDependencies'], notificationNonDelivery, true);
  whenReady(consumer, 'CONSUMER_READY', 'Notification consumer', () => {
    startApp(['run','express-api:outbox','--excludeTaskDependencies'], project);
    startApp(['delivery','notification-service','--excludeTaskDependencies'], httpsOrigin ? withSystemCa(notification) : notification);
    startApp(['failure-publisher','notification-service','--excludeTaskDependencies'], notificationNonDelivery);
  });
  if (tutorEnv) startApp(['serve','tutor-service','--excludeTaskDependencies'], tutorEnv);
  if (!persistence) return;
  // R9: the diagram API starts only after the deletion worker consumes; the Project Service already captures deletions.
  const worker = startApp(['run','diagram-service:deletion-worker','--excludeTaskDependencies'], persistence.worker, true);
  whenReady(worker, 'DIAGRAM_DELETION_WORKER_READY', 'Diagram deletion worker', () => {
    startApp(['run','express-api:lifecycle-publisher','--excludeTaskDependencies'], project);
    startApp(['serve','diagram-service','--excludeTaskDependencies'], persistence.diagram);
  });
}
const appEnv = { ...process.env };
function modeLabel() { return live ? release : args.includes('--local') ? `${liveEmail ? 'local, live email' : 'local, mock email'}${diagramPersistence ? ', diagram persistence' : ''}${tutor ? ', tutor' : ''}` : 'cloud'; }
const known = ['--local', '--cloud', '--notifications', '--mock-email', '--live-email', '--external-frontend', '--diagram-persistence', '--tutor', '--live', '--trial'];
if (args.some(arg => !known.includes(arg)) || (args.includes('--local') && args.includes('--cloud')) || (!args.includes('--local') && args.some(arg => ['--notifications', '--mock-email', '--live-email', '--external-frontend'].includes(arg))) || (liveEmail && args.includes('--mock-email')) || (externalFrontend && !liveEmail) || (diagramPersistence && (!args.includes('--local') || liveEmail)) || (tutor && (!args.includes('--local') || liveEmail))) {
  console.error('Choose either --local or --cloud. --live-email and --external-frontend require --local (--external-frontend also requires --live-email). --diagram-persistence and --tutor require --local without --live-email.');
  process.exit(1);
}
try { lifecycle.acquireLock({ mode: modeLabel() }); }
catch (error) {
  console.error(error.message.startsWith('ALREADY_RUNNING:') ? `An Archloom launcher is already running (pid ${error.message.split(':')[1]}). Use "npm run archloom:status" or "npm run archloom:stop".` : 'Could not record the launcher state.');
  process.exit(1);
}
process.on('exit', () => lifecycle.releaseLock());
if (liveEmail) console.warn('LIVE EMAIL MODE: real invitation emails will be sent through the configured SMTP account.');
const cloud = args.includes('--cloud') || (!args.includes('--local') && process.env.ARCHLOOM_SKIP_LOCAL_DATABASE !== '1');
appEnv.ARCHLOOM_DATABASE_PROFILE = cloud ? 'cloud' : 'local';
if (cloud) {
  process.env.ARCHLOOM_DATABASE_PROFILE = 'cloud';
  require('@swc-node/register');
  const { loadExpressLocal, validateDatabaseTarget } = require('../apps/express-api/src/app/config/load-local.ts');
  loadExpressLocal();
  try { validateDatabaseTarget('cloud', process.env.DATABASE_URL, process.env.DIRECT_URL); }
  catch { console.error('Invalid cloud database configuration.'); process.exit(1); }
}
if (cloud || (process.env.ARCHLOOM_SKIP_LOCAL_DATABASE === '1' && !args.includes('--local'))) {
  startApps(appEnv);
} else {
  require('@swc-node/register');
  require('../apps/express-api/src/app/config/load-local.ts').loadExpressLocal();
  const composeEnv = { ...appEnv, POSTGRES_USER: process.env.POSTGRES_USER, POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD, REDIS_PASSWORD: process.env.REDIS_PASSWORD };
  for (const key of Object.keys(composeEnv)) if (isProviderKey(key)) delete composeEnv[key];
  console.log('Starting local PostgreSQL and waiting for readiness.');
  const database = start('docker', notifications ? ['compose', '--profile', 'notifications', 'up', '-d', '--wait', 'postgres', 'kafka'] : ['compose', 'up', '-d', '--wait', 'postgres'], composeEnv);
  // A successful Compose exit is expected before the long-running app processes start.
  database.removeAllListeners('close');
  database.once('close', (code, signal) => {
    children.delete(database);
    if (stopping) { if (!children.size) { clearTimeout(forceTimer); process.exitCode = exitCode; } return; }
    if (code === 0 && !signal) {
      startLocalRedis(composeEnv).then(() => {
      if (stopping) return;
      if (notifications) startNotifications().catch(error => {
        const safe = new Set(['INVALID_SMTP_CONFIGURATION','Notification access settings are missing','Local live delivery migration is missing','Local live notification migration is missing','Invalid Kafka configuration','INVALID_APP_ORIGIN','Local HTTPS certificate is missing','LIVE_BUILD_MISSING','LIVE_REDIS_MISSING']);
        console.error(safe.has(error?.message) || error?.message?.startsWith('Diagram persistence preflight:') || error?.message?.startsWith('Tutor service preflight:') ? `Notification preflight failed: ${error.message}` : 'Notification preflight failed. Verify local identities, schema, topics and runtime configuration.'); stop(1);
      });
      else startApps(appEnv);
      });
    }
    else { console.error('PostgreSQL did not become ready.'); stop(code || 1); }
  });
}
