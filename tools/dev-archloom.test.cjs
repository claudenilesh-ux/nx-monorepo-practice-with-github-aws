const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

// Launchers started by these tests keep their lock in a throwaway directory, never the developer's real one.
process.env.ARCHLOOM_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-state-'));

const exited = child => new Promise(resolve => (child.exitCode !== null || child.signalCode !== null) ? resolve(child.exitCode) : child.once('exit', resolve));

function pipelineEnv(dir, log) {
  fs.writeFileSync(path.join(dir,'docker'),'#!/bin/sh\necho "docker $* REDIS_PASSWORD=${REDIS_PASSWORD:+present}" >> "$TEST_LOG"\ncase "$*" in *" redis"*) [ "$TEST_REDIS_FAILS" = 1 ] && exit 1;; esac\nexit 0\n',{mode:0o755});
  fs.writeFileSync(path.join(dir,'nx'),'#!/bin/sh\necho "nx $* HOST=${HOST:-unset} MODE=${NOTIFICATION_DELIVERY_MODE:-unset} KEY=${NOTIFICATION_SMTP_PASSWORD:+present} CORS=${CORS_ORIGIN:-unset} NODE_OPTIONS=$NODE_OPTIONS REDIS=${REDIS_PASSWORD:+present}" >> "$TEST_LOG"\ncase "$*" in "run notification-service:build"|"run express-api:outbox-build"|"run express-api:lifecycle-build"|"run diagram-service:build") exit 0;; "run diagram-service:deletion-worker"*) echo "worker CLEANUP=${DIAGRAM_CLEANUP_DATABASE_URL:-unset} API=${DIAGRAM_DATABASE_URL:-unset} PROJECT=${DATABASE_URL:-unset}" >> "$TEST_LOG"; if [ "$TEST_FAIL_WORKER" = 1 ]; then exit 4; fi; echo DIAGRAM_DELETION_WORKER_READY;; "consumer notification-service"*) if [ "$TEST_FAIL_CONSUMER" = 1 ]; then exit 3; fi; echo CONSUMER_READY;; esac\ntrap \'echo stopped >> "$TEST_LOG"; exit 0\' TERM INT\nwhile :; do sleep 1; done\n',{mode:0o755});
  const preload = `const Module=require('module');const original=Module._load;Module._load=function(name,...args){
    if(name==='@swc-node/register' || name==='@confluentinc/kafka-javascript') return {};
    if(name.endsWith('/config/load-local.ts')) return {loadExpressLocal(){},validateProjectDevelopmentTarget(){}};
    if(name.endsWith('/notification-service/src/config.ts')) return {loadRuntimeConfig(env){Object.assign(env,{NOTIFICATION_ACCESS_URL:env.TEST_IPV4_ENDPOINT?'http://127.0.0.1:3001/':'http://[::1]:3001/',NOTIFICATION_SIGNING_KEY:'fixture',NOTIFICATION_SIGNING_KEY_ID:'fixture',NOTIFICATION_SNAPSHOT_KEY:Buffer.alloc(32).toString('base64')});if(env.TEST_LIVE)Object.assign(env,{NOTIFICATION_SMTP_PASSWORD:'synthetic'});return 'notification';}};
    if(name.endsWith('/notification-service/src/smtp-adapter.ts')) return {readSmtpConfiguration(){if(!process.env.TEST_LIVE)throw new Error('INVALID_SMTP_CONFIGURATION');return {origin:'https://localhost:3443'}}};
    if(name==='pg') return {Client:class {constructor(o){this.url=o.connectionString;} async connect(){} async end(){} async query(sql,values){if(sql.includes('pg_auth_members'))return {rows:[{administrative:process.env.TEST_ADMIN===this.url,member:process.env.TEST_MEMBER===this.url,ddl:process.env.TEST_DDL===this.url}]};if(sql.includes('CROSS JOIN unnest'))return {rows:process.env.TEST_EXCESS===this.url?[{table:'Diagram',privilege:'TRUNCATE'}]:[]};if(sql.includes('current_database')) return {rows:[{database:({notification:'archloom_notifications',diagram:'archloom_diagrams',cleanup:'archloom_diagrams'})[this.url]||'archloom',role:process.env.TEST_BAD_IDENTITY?'unexpected':({notification:'archloom_notification_dev',diagram:'archloom_diagrams_dev',cleanup:'archloom_diagrams_cleanup_dev'})[this.url]||'archloom_project_dev'}]};if(sql.includes('has_column_privilege'))return {rows:[{columns_ok:!process.env.TEST_NO_COLUMN,columns_excess:!!process.env.TEST_COLUMN_EXCESS}]};if(sql.includes('has_table_privilege')){const [,privilege]=values;return {rows:[{allowed:!(process.env.TEST_NO_CLEANUP_SELECT&&this.url==='cleanup'&&privilege==='SELECT')}]};}if(sql.includes('capture_ok'))return {rows:[{capture_ok:!process.env.TEST_NO_CAPTURE}]};if(sql.includes('IS NOT NULL AS present'))return {rows:[{present:!process.env.TEST_NO_CANVAS}]};if(sql.includes('has_function_privilege'))return {rows:[{allowed:values[0].startsWith('public.canvas_authority_init')&&this.url==='diagram'}]};return {rows:[{ready:true,allowed:true,column_ok:true,trigger_ok:true,constraint_ok:true,smtp_ok:true,mode_ok:true,count:values?.[1]?.length}]};}}};
    if(name.endsWith('/diagram-service/src/config.ts')) return {loadRuntimeConfig(env){Object.assign(env,{DIAGRAM_DATABASE_URL:'diagram',DIAGRAM_SIGNING_KEY:'private'});return {url:'diagram',port:3003};}};
    if(name.endsWith('/diagram-service/src/access-config.ts')) return {loadAccessConfig(){const key=require('crypto').createPrivateKey(require('fs').readFileSync(process.env.TEST_DIAGRAM_KEY));return {clerk:{publishableKey:'pk_test_fixture',origin:'http://localhost:3000'},project:{url:'http://[::1]:3001/internal',keyId:'local-development-fixture',key}};}};
    if(name.endsWith('/diagram-service/src/activation.ts')) return {assertModeAccess(){},canvasDocumentEnabled(){return false;}};
    if(name.endsWith('/diagram-service/src/target.ts')) return {validateCleanupTarget(url){if(url!=='cleanup')throw new Error();}};
    if(name==='kafkajs') return {logLevel:{NOTHING:0},Kafka:class {admin(){return {async connect(){},async disconnect(){},async describeCluster(){return {brokers:[{host:'127.0.0.1'}]};},async listTopics(){return ['archloom-local-project-access','archloom-local-project-access-live','archloom-local-notification-dlt',...(process.env.TEST_NO_LIFECYCLE_TOPIC?[]:['archloom-local-project-lifecycle'])];}};}}};
    return original.call(this,name,...args);};`;
  fs.writeFileSync(path.join(dir,'preload.cjs'),preload);
  const env={...process.env,PATH:`${dir}:${process.env.PATH}`,NODE_OPTIONS:`--require ${path.join(dir,'preload.cjs')}`,TEST_LOG:log,POSTGRES_USER:'test',POSTGRES_PASSWORD:'test',DATABASE_URL:'project',NOTIFICATION_SERVICE_PUBLIC_KEYS:'{"fixture":"fixture"}'};
  delete env.NOTIFICATION_DELIVERY_MODE;
  return env;
}

test('notification mode requires explicit local and starts both infrastructure services', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-notifications-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\necho "$*" >> "$TEST_LOG"\nexit 2\n', { mode:0o755 });
  const env = { ...process.env, PATH:`${dir}:${process.env.PATH}`, TEST_LOG:log, POSTGRES_USER:'test', POSTGRES_PASSWORD:'test' };
  const start = args => spawn(process.execPath, ['tools/dev-archloom.cjs', ...args], {env,stdio:'ignore'});
  const invalid = start(['--notifications']);
  assert.notEqual(await exited(invalid), 0);
  assert.equal(fs.existsSync(log), false);
  const local = start(['--local','--notifications']);
  assert.equal(await exited(local), 2);
  assert.match(fs.readFileSync(log,'utf8'), /compose --profile notifications up -d --wait postgres kafka/);
  fs.rmSync(dir,{recursive:true,force:true});
});

test('starts notification processes after infrastructure and consumer readiness, then stops them', async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'archloom-pipeline-'));
  const log=path.join(dir,'events');
  const env=pipelineEnv(dir,log);
  const child=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--mock-email'],{env,stdio:['ignore','pipe','pipe']});
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  try {
    const deadline=Date.now()+10000;
    while(child.exitCode===null && child.signalCode===null && Date.now()<deadline && (!fs.existsSync(log) || fs.readFileSync(log,'utf8').split('\n').filter(line=>line.startsWith('nx ')).length<9)) await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(child.exitCode, null, `Launcher exited before readiness: ${output}`);
    const events=fs.readFileSync(log,'utf8');
    assert.match(events,/nx serve express-api HOST=::1/);
    assert.match(events,/nx dev next-app --hostname=localhost /);
    assert.doesNotMatch(events,/domain-verified/);
    for(const target of ['dev next-app','serve express-api','serve notification-service','consumer notification-service','run express-api:outbox','delivery notification-service','failure-publisher notification-service']) assert.ok(events.includes(`nx ${target}`),target);
    assert.ok(events.indexOf('docker compose') < events.indexOf('nx '));
    assert.ok(events.indexOf('nx consumer notification-service') < events.indexOf('nx run express-api:outbox --excludeTaskDependencies'));
    child.kill('SIGINT'); await exited(child);
    assert.equal((fs.readFileSync(log,'utf8').match(/stopped/g)||[]).length,7);
    for (const bad of [{TEST_BAD_IDENTITY:'1'}, {NOTIFICATION_DELIVERY_MODE:'smtp'}, {TEST_IPV4_ENDPOINT:'1'}]) {
      const badLog=path.join(dir,`bad-${Object.keys(bad)[0]}`);
      const rejected=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--mock-email'],{env:{...env,...bad,TEST_LOG:badLog},stdio:'ignore'});
      assert.equal(await exited(rejected),1);
      assert.doesNotMatch(fs.readFileSync(badLog,'utf8'),/^nx /m);
    }
    const crashLog=path.join(dir,'crash');
    const crashed=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--mock-email'],{env:{...env,TEST_FAIL_CONSUMER:'1',TEST_LOG:crashLog},stdio:'ignore'});
    assert.equal(await exited(crashed),3);
    const crashEvents=fs.readFileSync(crashLog,'utf8');
    assert.doesNotMatch(crashEvents,/nx run express-api:outbox --excludeTaskDependencies/);
    assert.match(crashEvents,/stopped/);
    const missingLog=path.join(dir,'missing-live-config');
    const missing=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--live-email'],{env:{...env,TEST_LOG:missingLog},stdio:'ignore'});
    assert.equal(await exited(missing),1);
    assert.doesNotMatch(fs.readFileSync(missingLog,'utf8'),/nx (dev next-app|serve express-api|delivery notification-service)/);
    const noCertLog=path.join(dir,'missing-certificate');
    const noCert=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--live-email'],{env:{...env,HOME:dir,TEST_LIVE:'1',TEST_LOG:noCertLog},stdio:'ignore'});
    assert.equal(await exited(noCert),1);
    assert.doesNotMatch(fs.readFileSync(noCertLog,'utf8'),/nx (dev next-app|serve express-api|delivery notification-service)/);
    env.HOME=dir;
    fs.mkdirSync(path.join(dir,'.archloom/https'),{recursive:true});
    for(const file of ['localhost-cert.pem','localhost-key.pem'])fs.writeFileSync(path.join(dir,'.archloom/https',file),'');
    const liveLog=path.join(dir,'live');
    const live=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--live-email'],{env:{...env,TEST_LIVE:'1',TEST_LOG:liveLog},stdio:'ignore'});
    try {
      const until=Date.now()+10000;
      while(Date.now()<until&&(!fs.existsSync(liveLog)||!fs.readFileSync(liveLog,'utf8').includes('nx delivery notification-service')))await new Promise(resolve=>setTimeout(resolve,50));
      const lines=fs.readFileSync(liveLog,'utf8').split('\n');
      assert.ok(lines.some(line=>line.includes('nx delivery notification-service')&&line.includes('MODE=smtp')&&line.includes('KEY=present')));
      assert.ok(lines.some(line=>line.includes('nx dev next-app --hostname=localhost --port=3443 --experimental-https ')&&line.includes('--use-system-ca')));
      assert.ok(lines.some(line=>line.includes('nx serve express-api')&&line.includes('HOST=::1')&&line.includes('CORS=https://localhost:3443')));
      assert.ok(lines.some(line=>line.includes('nx delivery notification-service')&&line.includes('--use-system-ca')));
      assert.ok(lines.filter(line=>line.startsWith('nx ')&&!line.includes('nx delivery notification-service')).every(line=>!line.includes('KEY=present')));
    } finally {live.kill('SIGHUP');await exited(live);}
    assert.equal((fs.readFileSync(liveLog,'utf8').match(/stopped/g)||[]).length,7);
    const externalLog=path.join(dir,'external-frontend');
    const external=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--live-email','--external-frontend'],{env:{...env,TEST_LIVE:'1',TEST_LOG:externalLog},stdio:'ignore'});
    try {
      const until=Date.now()+10000;
      while(Date.now()<until&&(!fs.existsSync(externalLog)||!fs.readFileSync(externalLog,'utf8').includes('nx delivery notification-service')))await new Promise(resolve=>setTimeout(resolve,50));
      const events=fs.readFileSync(externalLog,'utf8');
      assert.match(events,/nx delivery notification-service/);
      assert.doesNotMatch(events,/nx dev next-app/);
    } finally {if(external.exitCode===null && external.signalCode===null){external.kill('SIGINT');await exited(external);}}
  } finally {
    if(child.exitCode===null && child.signalCode===null) {
      child.kill('SIGINT');
      await Promise.race([exited(child),new Promise(resolve=>setTimeout(resolve,5000))]);
      if(child.exitCode===null && child.signalCode===null) child.kill('SIGKILL');
    }
    fs.rmSync(dir,{recursive:true,force:true});
  }
});

const waitFor = async (predicate, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end && !predicate()) await new Promise(resolve => setTimeout(resolve, 50)); assert.ok(predicate(), 'condition not met in time'); };
const lines = log => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '').split('\n');
const nxCount = log => lines(log).filter(line => line.startsWith('nx ')).length;
async function startStack(flags, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-stack-'));
  const log = path.join(dir, 'events');
  const child = spawn(process.execPath, ['tools/dev-archloom.cjs', ...flags], { env: { ...pipelineEnv(dir, log), REDIS_PASSWORD: 'synthetic-redis-password', ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  const output = { text: '' };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output.text += chunk; });
  const finish = async () => { if (child.exitCode === null && child.signalCode === null) { child.kill('SIGINT'); await Promise.race([exited(child), new Promise(resolve => setTimeout(resolve, 5000))]); if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); } fs.rmSync(dir, { recursive: true, force: true }); };
  return { dir, log, child, output, finish, env: { ...pipelineEnv(dir, log), REDIS_PASSWORD: 'synthetic-redis-password', ...extra } };
}

test('plain --local starts the whole stack in mock email mode, with Redis after infrastructure', async () => {
  const stack = await startStack(['--local']);
  try {
    await waitFor(() => nxCount(stack.log) >= 9);
    const events = fs.readFileSync(stack.log, 'utf8');
    for (const target of ['dev next-app', 'serve express-api', 'serve notification-service', 'consumer notification-service', 'run express-api:outbox', 'delivery notification-service', 'failure-publisher notification-service']) assert.ok(events.includes(`nx ${target}`), target);
    assert.match(events, /nx delivery notification-service .*MODE=mock KEY= /);
    assert.doesNotMatch(events, /MODE=smtp/);
    assert.match(events, /^docker compose --profile notifications up -d --wait postgres kafka/m);
    assert.match(events, /^docker compose up -d --wait --wait-timeout 30 redis REDIS_PASSWORD=present$/m);
    assert.ok(events.indexOf('postgres kafka') < events.indexOf('--wait-timeout 30 redis'));
    assert.ok(events.indexOf('--wait-timeout 30 redis') < events.indexOf('\nnx '));
    assert.doesNotMatch(events, /synthetic-redis-password/);
    // Redis settings reach Express only, never the frontend or the Notification Service.
    assert.match(events, /nx serve express-api .*REDIS=present/);
    for (const target of ['dev next-app', 'serve notification-service', 'consumer notification-service', 'delivery notification-service']) assert.match(events, new RegExp(`nx ${target}.* REDIS=\\n|nx ${target}.* REDIS=$`, 'm'));
  } finally { await stack.finish(); }
});

for (const redisFails of [false, true]) {
  test(`Redis ${redisFails ? 'failure warns and the applications still start' : 'is started before the applications'}`, async () => {
    const stack = await startStack(['--local'], { TEST_REDIS_FAILS: redisFails ? '1' : '0' });
    try {
      await waitFor(() => nxCount(stack.log) >= 9);
      const events = fs.readFileSync(stack.log, 'utf8');
      assert.match(events, /--wait-timeout 30 redis/);
      assert.match(events, /nx serve express-api/);
      assert.equal(/Redis did not become ready/.test(stack.output.text), redisFails);
    } finally { await stack.finish(); }
  });
}

test('skips Redis with a warning when no password is configured', async () => {
  const stack = await startStack(['--local'], { REDIS_PASSWORD: '' });
  try {
    await waitFor(() => nxCount(stack.log) >= 9);
    assert.doesNotMatch(fs.readFileSync(stack.log, 'utf8'), /--wait-timeout 30 redis/);
    assert.match(stack.output.text, /REDIS_PASSWORD is not set; skipping Redis/);
  } finally { await stack.finish(); }
});

test('rejects invalid email-mode flag combinations before touching anything', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-flags-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\necho docker >> "$TEST_LOG"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, POSTGRES_USER: 'test', POSTGRES_PASSWORD: 'test' };
  for (const flags of [['--notifications'], ['--live-email'], ['--local', '--live-email', '--mock-email'], ['--local', '--external-frontend'], ['--cloud', '--live-email'], ['--local', '--unknown']]) {
    const result = spawnSync(process.execPath, ['tools/dev-archloom.cjs', ...flags], { env, encoding: 'utf8' });
    assert.equal(result.status, 1, flags.join(' '));
  }
  assert.equal(fs.existsSync(log), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('prevents a second launcher and recovers from a stale lock', async () => {
  const stack = await startStack(['--local']);
  try {
    await waitFor(() => nxCount(stack.log) >= 2);
    const before = fs.readFileSync(stack.log, 'utf8');
    const second = spawnSync(process.execPath, ['tools/dev-archloom.cjs', '--local'], { env: stack.env, encoding: 'utf8' });
    assert.equal(second.status, 1);
    assert.match(second.stderr, /already running \(pid \d+\)/);
    assert.equal(fs.readFileSync(stack.log, 'utf8').split('\n').filter(line => line.startsWith('docker')).length, before.split('\n').filter(line => line.startsWith('docker')).length);
    await stack.finish();
    const lock = path.join(process.env.ARCHLOOM_STATE_DIR, 'launcher.json');
    assert.equal(fs.existsSync(lock), false, 'lock released on shutdown');
    fs.writeFileSync(lock, JSON.stringify({ pid: 999999, startedAt: 1, children: {}, endpoints: [] }));
    const fresh = await startStack(['--local']);
    try { await waitFor(() => nxCount(fresh.log) >= 2); } finally { await fresh.finish(); }
  } finally { await stack.finish(); }
});

test('lifecycle commands manage only the Archloom Compose services and never delete data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-control-'));
  const log = path.join(dir, 'events');
  const ps = JSON.stringify([{ Service: 'redis', State: 'running', Health: 'healthy', Status: 'Up 1 minute (healthy)', Project: 'nx-learning' }, { Service: 'postgres', State: 'exited', Health: '', Status: 'Exited (0)' }]);
  fs.writeFileSync(path.join(dir, 'docker'), `#!/bin/sh\necho "docker $*" >> "$TEST_LOG"\ncase "$*" in *" ps "*) echo '${ps}';; esac\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, POSTGRES_USER: 'test', POSTGRES_PASSWORD: 'test', REDIS_PASSWORD: 'synthetic' };
  const run = (...args) => spawnSync(process.execPath, ['tools/dev-archloom.cjs', ...args], { env, encoding: 'utf8' });
  const status = run('status');
  assert.equal(status.status, 0);
  assert.match(status.stdout, /Launcher: not running/);
  assert.match(status.stdout, /redis +running \(healthy\) - Up 1 minute/);
  assert.match(status.stdout, /postgres +exited - Exited \(0\)/);
  assert.match(status.stdout, /kafka +not created/);
  assert.equal(run('stop', 'redis').status, 0);
  assert.equal(run('start', 'redis').status, 0);
  assert.equal(run('restart', 'redis').status, 0);
  assert.equal(run('start', 'kafka').status, 0);
  assert.equal(run('stop', 'postgres').status, 0);
  const events = fs.readFileSync(log, 'utf8');
  assert.match(events, /^docker compose stop redis$/m);
  assert.match(events, /^docker compose up -d --no-recreate --wait --wait-timeout 90 redis$/m);
  assert.match(events, /^docker compose restart redis$/m);
  assert.match(events, /^docker compose --profile notifications up -d --no-recreate --wait --wait-timeout 90 kafka$/m);
  assert.match(events, /^docker compose stop postgres$/m);
  assert.doesNotMatch(events, /compose (down|rm|volume)|--volumes| -v( |$)|\bprune\b/);
  const unknown = run('stop', 'minio');
  assert.equal(unknown.status, 1);
  assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /minio/);
  assert.equal(run('start').status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('archloom:stop stops the launcher gracefully, then only the three Compose services', async () => {
  const stack = await startStack(['--local']);
  try {
    await waitFor(() => nxCount(stack.log) >= 9);
    const status = spawnSync(process.execPath, ['tools/dev-archloom.cjs', 'status'], { env: stack.env, encoding: 'utf8' });
    assert.match(status.stdout, /Launcher: running \(pid \d+, local, mock email/);
    assert.match(status.stdout, /running +nx serve express-api/);
    // Asynchronous: a blocked test process could not reap the exited launcher, which would look alive as a zombie.
    const stopper = spawn(process.execPath, ['tools/dev-archloom.cjs', 'stop'], { env: stack.env, stdio: 'ignore' });
    assert.equal(await exited(stopper), 0);
    await exited(stack.child);
    const events = fs.readFileSync(stack.log, 'utf8');
    assert.equal((events.match(/^stopped$/gm) || []).length, 7);
    assert.match(events, /^docker compose --profile notifications stop postgres kafka redis/m);
    assert.doesNotMatch(events, /compose (down|rm|volume)|--volumes/);
    assert.equal(fs.existsSync(path.join(process.env.ARCHLOOM_STATE_DIR, 'launcher.json')), false);
  } finally { await stack.finish(); }
});

test('diagram persistence is off by default, checked completely before any app, and ordered behind the deletion worker', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-persist-'));
  const env = pipelineEnv(dir, path.join(dir, 'unused'));
  const { generateKeyPairSync } = require('node:crypto');
  const pair = generateKeyPairSync('rsa', { modulusLength:2048, publicKeyEncoding:{type:'spki',format:'pem'}, privateKeyEncoding:{type:'pkcs8',format:'pem'} });
  const keyFile = path.join(dir, 'key.pem');
  fs.writeFileSync(keyFile, pair.privateKey);
  Object.assign(env, { TEST_DIAGRAM_KEY:keyFile, CLERK_PUBLISHABLE_KEY:'pk_test_fixture', DIAGRAM_CLEANUP_DATABASE_URL:'cleanup', DIAGRAM_SERVICE_PUBLIC_KEYS:JSON.stringify({ 'local-development-fixture':pair.publicKey }) });
  const launch = (name, extra, flags = ['--local', '--diagram-persistence']) => {
    const log = path.join(dir, name);
    fs.writeFileSync(log, '');
    return { log, child: spawn(process.execPath, ['tools/dev-archloom.cjs', ...flags], { env: { ...env, ...extra, TEST_LOG:log }, stdio:'ignore' }) };
  };
  const read = log => fs.readFileSync(log, 'utf8');

  const on = launch('on', {});
  try {
    await waitFor(() => /nx serve diagram-service/.test(read(on.log)) && /nx run express-api:lifecycle-publisher/.test(read(on.log)));
    const events = read(on.log);
    assert.ok(events.indexOf('worker CLEANUP=cleanup') < events.indexOf('nx serve diagram-service'));
    assert.match(events, /worker CLEANUP=cleanup API=unset PROJECT=unset/);
  } finally { on.child.kill('SIGINT'); await exited(on.child); }

  const off = launch('off', {}, ['--local']);
  try {
    await waitFor(() => nxCount(off.log) >= 9);
    assert.doesNotMatch(read(off.log), /diagram|lifecycle/);
  } finally { off.child.kill('SIGINT'); await exited(off.child); }

  const other = generateKeyPairSync('rsa', { modulusLength:2048, publicKeyEncoding:{type:'spki',format:'pem'}, privateKeyEncoding:{type:'pkcs8',format:'pem'} });
  for (const [name, extra] of [
    ['identity', { TEST_BAD_IDENTITY:'1' }],
    ...['project','diagram','cleanup'].flatMap(url => ['TEST_EXCESS','TEST_ADMIN','TEST_MEMBER','TEST_DDL'].map(flag => [`${flag}-${url}`, { [flag]:url }])),
    ['column-excess', { TEST_COLUMN_EXCESS:'1' }],
    ['capture', { TEST_NO_CAPTURE:'1' }],
    ['no-canvas', { TEST_NO_CANVAS:'1' }],
    ['columns', { TEST_NO_COLUMN:'1' }],
    ['cleanup-select', { TEST_NO_CLEANUP_SELECT:'1' }],
    ['topic', { TEST_NO_LIFECYCLE_TOPIC:'1' }],
    ['cleanup', { DIAGRAM_CLEANUP_DATABASE_URL:'elsewhere' }],
    ['key', { DIAGRAM_SERVICE_PUBLIC_KEYS:JSON.stringify({ 'local-development-fixture':other.publicKey }) }],
    ['mixed-keys', { DIAGRAM_SERVICE_PUBLIC_KEYS:JSON.stringify({ 'local-development-fixture':pair.publicKey, 'isolated-test-x':other.publicKey }) }],
  ]) {
    const rejected = launch(name, extra);
    assert.equal(await exited(rejected.child), 1, name);
    assert.doesNotMatch(read(rejected.log), /^nx /m, name);
  }

  const failed = launch('worker', { TEST_FAIL_WORKER:'1' });
  assert.equal(await exited(failed.child), 4);
  assert.doesNotMatch(read(failed.log), /nx serve diagram-service|nx run express-api:lifecycle-publisher/);

  for (const flags of [['--diagram-persistence'], ['--cloud', '--diagram-persistence'], ['--local', '--live-email', '--diagram-persistence']]) {
    const refused = launch('flags', {}, flags);
    assert.equal(await exited(refused.child), 1);
    assert.equal(read(refused.log), '');
  }
  fs.rmSync(dir, { recursive:true, force:true });
});

test('--live and --trial take no other option and start nothing without a build made for their own address', async () => {
  for (const flags of [['--live', '--local'], ['--live', '--live-email'], ['--live', '--trial'], ['--trial', '--tutor']]) {
    const refused = await startStack(flags);
    assert.equal(await exited(refused.child), 1);
    assert.equal(fs.existsSync(refused.log), false);
    await refused.finish();
  }
  for (const flag of ['--live', '--trial']) {
    const stack = await startStack([flag], { CORS_ORIGIN:'https://not-the-built-address.example.com' });
    try {
      assert.equal(await exited(stack.child), 1);
      assert.match(stack.output.text, /LIVE_BUILD_MISSING/);
      assert.doesNotMatch(fs.readFileSync(stack.log, 'utf8'), /^nx /m);
    } finally { await stack.finish(); }
  }
});

test('the live web server sends every service path to its own service, and never an internal one', () => {
  const caddy = fs.readFileSync('deploy/Caddyfile', 'utf8');
  const rules = [...caddy.matchAll(/@(\w+) path_regexp (\S+)\n\thandle @\1 \{\n\t\treverse_proxy (\S+)/g)].map(([, , pattern, to]) => [new RegExp(pattern), to]);
  const to = url => rules.find(([pattern]) => pattern.test(url))?.[1] ?? 'web';
  const source = file => fs.readFileSync(file, 'utf8');
  const id = '345f7565-345f-41aa-8d02-452243fd1c00';
  for (const name of ['canvas', 'board', 'diagram']) {
    const route = source(`apps/diagram-service/src/${name}-routes.ts`).match(/_PATH = '([^']+)'/)[1].replace(':projectId', id);
    for (const end of ['', '/versions']) assert.equal(to(route + end), '127.0.0.1:3003', route + end);
  }
  assert.match(source('apps/tutor-service/src/routes.ts'), /`\/api\/v1\/projects\/:projectId\/tutor\/\$\{op\}`/);
  assert.equal(to(`/api/v1/projects/${id}/tutor/lesson`), '127.0.0.1:3004');
  for (const url of ['/api/projects', '/api/projects/shared', `/api/projects/${id}`, `/api/projects/${id}/collaborators/${id}`]) assert.equal(to(url), '[::1]:3001', url);
  for (const url of ['/', '/sign-in', `/p/${id}`, '/internal/v1/tutor-access/resolve', '/api/projectsx']) assert.equal(to(url), 'web', url);
  assert.match(caddy, /@internal path \/internal\/\*\n\trespond @internal 404/);
});

test('does not start applications when database readiness fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-fail-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'nx'), '#!/bin/sh\necho started >> "$TEST_LOG"\n', { mode: 0o755 });
  const child = spawn(process.execPath, ['tools/dev-archloom.cjs', '--local'], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, POSTGRES_USER: 'test', POSTGRES_PASSWORD: 'test' }, stdio: 'ignore' });
  const code = await exited(child);
  assert.equal(code, 2);
  assert.equal(fs.existsSync(log), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('external database mode does not start Compose', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-external-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\necho docker >> "$TEST_LOG"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'nx'), '#!/bin/sh\necho nx >> "$TEST_LOG"\nsleep 1\n', { mode: 0o755 });
  const child = spawn(process.execPath, ['tools/dev-archloom.cjs'], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, ARCHLOOM_SKIP_LOCAL_DATABASE: '1' }, stdio: 'ignore' });
  await exited(child);
  assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /docker/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('default cloud mode starts applications without Compose', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-cloud-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\necho docker >> "$TEST_LOG"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'nx'), '#!/bin/sh\necho "nx $* $NX_LOAD_DOT_ENV_FILES" >> "$TEST_LOG"\nsleep 1\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, DATABASE_URL: 'postgresql://fixture:fixture@pooled.db.prisma.io/postgres?sslmode=require', DIRECT_URL: 'postgresql://fixture:fixture@db.prisma.io/postgres?sslmode=require' };
  delete env.ARCHLOOM_SKIP_LOCAL_DATABASE;
  const child = spawn(process.execPath, ['tools/dev-archloom.cjs'], { env, stdio: 'ignore' });
  await exited(child);
  const lines = fs.readFileSync(log, 'utf8');
  assert.doesNotMatch(lines, /docker/);
  assert.match(lines, /nx serve express-api false/);
  fs.rmSync(dir, { recursive: true, force: true });
});
