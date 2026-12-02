const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('notification mode requires explicit local and starts both infrastructure services', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-notifications-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\necho "$*" >> "$TEST_LOG"\nexit 2\n', { mode:0o755 });
  const env = { ...process.env, PATH:`${dir}:${process.env.PATH}`, TEST_LOG:log, POSTGRES_USER:'test', POSTGRES_PASSWORD:'test' };
  const start = args => spawn(process.execPath, ['tools/dev-archloom.cjs', ...args], {env,stdio:'ignore'});
  const invalid = start(['--notifications']);
  assert.notEqual(await new Promise(resolve => invalid.once('exit', resolve)), 0);
  assert.equal(fs.existsSync(log), false);
  const local = start(['--local','--notifications']);
  assert.equal(await new Promise(resolve => local.once('exit', resolve)), 2);
  assert.match(fs.readFileSync(log,'utf8'), /compose --profile notifications up -d --wait postgres kafka/);
  fs.rmSync(dir,{recursive:true,force:true});
});

test('starts notification processes after infrastructure and consumer readiness, then stops them', async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'archloom-pipeline-'));
  const log=path.join(dir,'events');
  fs.writeFileSync(path.join(dir,'docker'),'#!/bin/sh\necho "docker $*" >> "$TEST_LOG"\n',{mode:0o755});
  fs.writeFileSync(path.join(dir,'nx'),'#!/bin/sh\necho "nx $* HOST=${HOST:-unset} MODE=${NOTIFICATION_DELIVERY_MODE:-unset} KEY=${NOTIFICATION_SMTP_PASSWORD:+present} CORS=${CORS_ORIGIN:-unset} NODE_OPTIONS=$NODE_OPTIONS" >> "$TEST_LOG"\ncase "$*" in "run notification-service:build"|"run express-api:outbox-build") exit 0;; "consumer notification-service"*) if [ "$TEST_FAIL_CONSUMER" = 1 ]; then exit 3; fi; echo CONSUMER_READY;; esac\ntrap \'echo stopped >> "$TEST_LOG"; exit 0\' TERM INT\nwhile :; do sleep 1; done\n',{mode:0o755});
  const preload = `const Module=require('module');const original=Module._load;Module._load=function(name,...args){
    if(name==='@swc-node/register') return {};
    if(name.endsWith('/config/load-local.ts')) return {loadExpressLocal(){},validateProjectDevelopmentTarget(){}};
    if(name.endsWith('/notification-service/src/config.ts')) return {loadRuntimeConfig(env){Object.assign(env,{NOTIFICATION_ACCESS_URL:env.TEST_IPV4_ENDPOINT?'http://127.0.0.1:3001/':'http://[::1]:3001/',NOTIFICATION_SIGNING_KEY:'fixture',NOTIFICATION_SIGNING_KEY_ID:'fixture',NOTIFICATION_SNAPSHOT_KEY:Buffer.alloc(32).toString('base64')});if(env.TEST_LIVE)Object.assign(env,{NOTIFICATION_SMTP_PASSWORD:'synthetic'});return 'notification';}};
    if(name.endsWith('/notification-service/src/smtp-adapter.ts')) return {readSmtpConfiguration(){if(!process.env.TEST_LIVE)throw new Error('INVALID_SMTP_CONFIGURATION');return {origin:'https://localhost:3443'}}};
    if(name==='pg') return {Client:class {constructor(o){this.url=o.connectionString;} async connect(){} async end(){} async query(sql,values){if(sql.includes('current_database')) return {rows:[{database:this.url==='notification'?'archloom_notifications':'archloom',role:process.env.TEST_BAD_IDENTITY?'unexpected':this.url==='notification'?'archloom_notification_dev':'archloom_project_dev'}]};return {rows:[{ready:true,allowed:true,column_ok:true,trigger_ok:true,constraint_ok:true,smtp_ok:true,mode_ok:true,count:values?.[1]?.length}]};}}};
    if(name==='kafkajs') return {logLevel:{NOTHING:0},Kafka:class {admin(){return {async connect(){},async disconnect(){},async describeCluster(){return {brokers:[{host:'127.0.0.1'}]};},async listTopics(){return ['archloom-local-project-access','archloom-local-project-access-live','archloom-local-notification-dlt'];}};}}};
    return original.call(this,name,...args);};`;
  fs.writeFileSync(path.join(dir,'preload.cjs'),preload);
  const env={...process.env,PATH:`${dir}:${process.env.PATH}`,NODE_OPTIONS:`--require ${path.join(dir,'preload.cjs')}`,TEST_LOG:log,POSTGRES_USER:'test',POSTGRES_PASSWORD:'test',DATABASE_URL:'project',NOTIFICATION_SERVICE_PUBLIC_KEYS:'{"fixture":"fixture"}'};
  const child=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--mock-email'],{env,stdio:'ignore'});
  try {
    const deadline=Date.now()+10000;
    while(Date.now()<deadline && (!fs.existsSync(log) || fs.readFileSync(log,'utf8').split('\n').filter(line=>line.startsWith('nx ')).length<9)) await new Promise(resolve=>setTimeout(resolve,50));
    const events=fs.readFileSync(log,'utf8');
    assert.match(events,/nx serve express-api HOST=::1/);
    assert.match(events,/nx dev next-app --hostname=localhost /);
    assert.doesNotMatch(events,/domain-verified/);
    for(const target of ['dev next-app','serve express-api','serve notification-service','consumer notification-service','run express-api:outbox','delivery notification-service','failure-publisher notification-service']) assert.ok(events.includes(`nx ${target}`),target);
    assert.ok(events.indexOf('docker compose') < events.indexOf('nx '));
    assert.ok(events.indexOf('nx consumer notification-service') < events.indexOf('nx run express-api:outbox --excludeTaskDependencies'));
    child.kill('SIGINT'); await new Promise(resolve=>child.once('exit',resolve));
    assert.equal((fs.readFileSync(log,'utf8').match(/stopped/g)||[]).length,7);
    for (const bad of [{TEST_BAD_IDENTITY:'1'}, {NOTIFICATION_DELIVERY_MODE:'smtp'}, {TEST_IPV4_ENDPOINT:'1'}]) {
      const badLog=path.join(dir,`bad-${Object.keys(bad)[0]}`);
      const rejected=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--mock-email'],{env:{...env,...bad,TEST_LOG:badLog},stdio:'ignore'});
      assert.equal(await new Promise(resolve=>rejected.once('exit',resolve)),1);
      assert.doesNotMatch(fs.readFileSync(badLog,'utf8'),/^nx /m);
    }
    const crashLog=path.join(dir,'crash');
    const crashed=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--mock-email'],{env:{...env,TEST_FAIL_CONSUMER:'1',TEST_LOG:crashLog},stdio:'ignore'});
    assert.equal(await new Promise(resolve=>crashed.once('exit',resolve)),3);
    const crashEvents=fs.readFileSync(crashLog,'utf8');
    assert.doesNotMatch(crashEvents,/nx run express-api:outbox --excludeTaskDependencies/);
    assert.match(crashEvents,/stopped/);
    const missingLog=path.join(dir,'missing-live-config');
    const missing=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications'],{env:{...env,TEST_LOG:missingLog},stdio:'ignore'});
    assert.equal(await new Promise(resolve=>missing.once('exit',resolve)),1);
    assert.doesNotMatch(fs.readFileSync(missingLog,'utf8'),/nx (dev next-app|serve express-api|delivery notification-service)/);
    const noCertLog=path.join(dir,'missing-certificate');
    const noCert=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications'],{env:{...env,HOME:dir,TEST_LIVE:'1',TEST_LOG:noCertLog},stdio:'ignore'});
    assert.equal(await new Promise(resolve=>noCert.once('exit',resolve)),1);
    assert.doesNotMatch(fs.readFileSync(noCertLog,'utf8'),/nx (dev next-app|serve express-api|delivery notification-service)/);
    env.HOME=dir;
    fs.mkdirSync(path.join(dir,'.archloom/https'),{recursive:true});
    for(const file of ['localhost-cert.pem','localhost-key.pem'])fs.writeFileSync(path.join(dir,'.archloom/https',file),'');
    const liveLog=path.join(dir,'live');
    const live=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications'],{env:{...env,TEST_LIVE:'1',TEST_LOG:liveLog},stdio:'ignore'});
    try {
      const until=Date.now()+10000;
      while(Date.now()<until&&(!fs.existsSync(liveLog)||!fs.readFileSync(liveLog,'utf8').includes('nx delivery notification-service')))await new Promise(resolve=>setTimeout(resolve,50));
      const lines=fs.readFileSync(liveLog,'utf8').split('\n');
      assert.ok(lines.some(line=>line.includes('nx delivery notification-service')&&line.includes('MODE=smtp')&&line.includes('KEY=present')));
      assert.ok(lines.some(line=>line.includes('nx dev next-app --hostname=localhost --port=3443 --experimental-https ')&&line.includes('--use-system-ca')));
      assert.ok(lines.some(line=>line.includes('nx serve express-api')&&line.includes('HOST=::1')&&line.includes('CORS=https://localhost:3443')));
      assert.ok(lines.some(line=>line.includes('nx delivery notification-service')&&line.includes('--use-system-ca')));
      assert.ok(lines.filter(line=>line.startsWith('nx ')&&!line.includes('nx delivery notification-service')).every(line=>!line.includes('KEY=present')));
    } finally {live.kill('SIGHUP');await new Promise(resolve=>live.once('exit',resolve));}
    assert.equal((fs.readFileSync(liveLog,'utf8').match(/stopped/g)||[]).length,7);
    const externalLog=path.join(dir,'external-frontend');
    const external=spawn(process.execPath,['tools/dev-archloom.cjs','--local','--notifications','--external-frontend'],{env:{...env,TEST_LIVE:'1',TEST_LOG:externalLog},stdio:'ignore'});
    try {
      const until=Date.now()+10000;
      while(Date.now()<until&&(!fs.existsSync(externalLog)||!fs.readFileSync(externalLog,'utf8').includes('nx delivery notification-service')))await new Promise(resolve=>setTimeout(resolve,50));
      const events=fs.readFileSync(externalLog,'utf8');
      assert.match(events,/nx delivery notification-service/);
      assert.doesNotMatch(events,/nx dev next-app/);
    } finally {if(external.exitCode===null){external.kill('SIGINT');await new Promise(resolve=>external.once('exit',resolve));}}
  } finally {
    if(child.exitCode===null && child.signalCode===null) {
      child.kill('SIGINT');
      await Promise.race([new Promise(resolve=>child.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,5000))]);
      if(child.exitCode===null && child.signalCode===null) child.kill('SIGKILL');
    }
    fs.rmSync(dir,{recursive:true,force:true});
  }
});

test('starts database before both apps and shuts down their processes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-start-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\necho "docker $*" >> "$TEST_LOG"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'nx'), '#!/bin/sh\necho "nx $*" >> "$TEST_LOG"\ntrap \'echo stopped >> "$TEST_LOG"; exit 0\' TERM INT\nwhile :; do sleep 1; done\n', { mode: 0o755 });
  const child = spawn(process.execPath, ['tools/dev-archloom.cjs', '--local'], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, POSTGRES_USER: 'test', POSTGRES_PASSWORD: 'test' }, stdio: 'ignore' });
  try {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && (!fs.existsSync(log) || fs.readFileSync(log, 'utf8').split('\n').filter(line => line.startsWith('nx ')).length < 2)) await new Promise(resolve => setTimeout(resolve, 50));
    const lines = fs.readFileSync(log, 'utf8');
    assert.match(lines, /^docker compose up -d --wait postgres/m);
    assert.match(lines, /nx dev next-app/);
    assert.match(lines, /nx serve express-api/);
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
    assert.equal((fs.readFileSync(log, 'utf8').match(/stopped/g) || []).length, 2);
  } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('does not start applications when database readiness fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archloom-fail-'));
  const log = path.join(dir, 'events');
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'nx'), '#!/bin/sh\necho started >> "$TEST_LOG"\n', { mode: 0o755 });
  const child = spawn(process.execPath, ['tools/dev-archloom.cjs', '--local'], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, POSTGRES_USER: 'test', POSTGRES_PASSWORD: 'test' }, stdio: 'ignore' });
  const code = await new Promise(resolve => child.once('exit', resolve));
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
  await new Promise(resolve => child.once('exit', resolve));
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
  await new Promise(resolve => child.once('exit', resolve));
  const lines = fs.readFileSync(log, 'utf8');
  assert.doesNotMatch(lines, /docker/);
  assert.match(lines, /nx serve express-api false/);
  fs.rmSync(dir, { recursive: true, force: true });
});
