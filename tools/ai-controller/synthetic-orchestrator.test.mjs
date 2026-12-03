import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {evaluateSyntheticReview,runSyntheticCorrection,SOURCE} from './synthetic-orchestrator.mjs';
import {ControllerStore} from './state-store.mjs';
import {SignedSyntheticCoordinator,syntheticGrantBytes} from './signed-synthetic-coordinator.mjs';
import {fixture,input,revision,h,log,pr,request} from './evidence-fixtures.mjs';
import {MAX_MS,MAX_ROUNDS} from './controller.mjs';
import {fixture as docker} from './synthetic-docker-fixtures.mjs';
import {repositoryId} from '../ai-review/review-policy.mjs';

const path='tools/synthetic/example.test.mjs';
const finding={severity:'required',path,line:1,description:'Synthetic defect',recommendation:'Synthetic fix'};
const review=(verdict='PASS',findings=[],extra={},unverified=[])=>({revision,ci:{run:10,attempt:1},result:{verdict,summary:'synthetic',findings,unverified},...extra});
const fail=(extra)=>review('FAIL',[finding],extra);
function setup(t){
  const dir=mkdtempSync(join(realpathSync(tmpdir()),'archloom-orchestrator-')),pair=generateKeyPairSync('ed25519'),pem=pair.publicKey.export({type:'spki',format:'pem'});
  const files={store:join(dir,'controller.sqlite'),coordinator:join(dir,'coordinator.sqlite')},open=[];
  const track=x=>{open.push(x);return x;};
  const reopen=()=>({store:track(new ControllerStore(files.store)),coordinator:track(new SignedSyntheticCoordinator(files.coordinator,{syntheticPublicKey:pem}))});
  const world={...reopen(),reader:fixture().reader};
  t.after(()=>{for(const x of open)try{x.close();}catch{}rmSync(dir,{recursive:true,force:true});});
  const evaluate=(r=review(),over={})=>evaluateSyntheticReview({store:world.store,coordinator:world.coordinator,reader:world.reader,input:{...input(),allowedPaths:[path]},review:r,...over});
  const grant=(b,over={},key=pair.privateKey)=>{
    const {issuedNotBefore,paths,...bound}=b,now=Date.now();
    const g={kind:'SYNTHETIC_SIGNED_V1',repositoryId,nonce:'grant1',...bound,paths:[...paths],issuedAt:Math.max(issuedNotBefore,now),expiresAt:now+30000,additionalBudget:0,action:'RESERVE_SYNTHETIC_ONLY',...over};
    return {grant:g,signature:sign(null,syntheticGrantBytes(g),key).toString('base64url')};
  };
  const correct=(auth,over={})=>runSyntheticCorrection({coordinator:world.coordinator,reader:world.reader,pr:28,dockerFixture:docker().transport,...auth,...over});
  return {world,files,reopen,evaluate,grant,correct};
}
const flags=x=>{for(const k of ['executionEnabled','publicationEnabled','mergeEnabled','apiFallbackEnabled'])assert.equal(x[k],false,k);};
const inert=n=>{for(const k of ['agentExecution','publish','merge','paidApi'])assert.equal(n[k],false,k);};
const unaccepted=r=>assert.deepEqual(r.evidence,{independentGitHubEvidence:false,actualDockerEvidence:false,developerAcceptance:'NOT_RECORDED'});
const rows=(file,sql)=>{const db=new DatabaseSync(file);try{return db.prepare(sql).all();}finally{db.close();}};

test('A1 A5 A8 PASS review stops at READY_FOR_ACCEPTANCE without any action',t=>{
  const {world,evaluate}=setup(t),r=evaluate();
  assert.equal(r.status,'READY_FOR_ACCEPTANCE');assert.equal(r.next.action,'REQUEST_DEVELOPER_ACCEPTANCE');inert(r.next);unaccepted(r);
  assert.equal(r.handoff.intent,'HUMAN_NATIVE_REVIEW_HANDOFF');flags(r.handoff);
  assert.deepEqual(r.audit.map(a=>[a.source,a.from,a.to]),[[SOURCE.operator,null,'CI_PENDING'],[SOURCE.ci,'CI_PENDING','REVIEW_PENDING'],[SOURCE.review,'REVIEW_PENDING','READY_FOR_ACCEPTANCE']]);
  assert.throws(()=>world.coordinator.read(28),/Missing/);
  // Review outcome is not durable: the controller store stays REVIEW_PENDING.
  assert.equal(world.store.read(28).state.status,'REVIEW_PENDING');
});
test('A2 A5 A6 A8 A9 signed correction runs once and publishes nothing',async t=>{
  const {files,evaluate,grant,correct}=setup(t),e=evaluate(fail());
  assert.equal(e.status,'CORRECTION_REQUIRED');inert(e.next);
  const auth=grant(e.grantBindings),d=docker();
  const r=await correct(auth,{dockerFixture:d.transport});
  assert.equal(r.outcome,'SYNTHETIC_EXECUTION_FINISHED');assert.equal(r.status,'CORRECTION_AUTHORIZED');assert.equal(r.leaseStatus,'FINISHED');
  assert.deepEqual(r.runtime,{source:SOURCE.docker,verified:true,cleanupConfirmed:true});assert(d.ran('start'));assert(d.ran('rm'));
  assert.equal(r.handoff.intent,'LOCAL_CORRECTION_HANDOFF');flags(r.handoff);inert(r.next);unaccepted(r);
  assert.deepEqual(r.audit.map(a=>a.source),[SOURCE.docker,SOURCE.ci,SOURCE.grant,SOURCE.process]);
  assert.deepEqual(rows(files.coordinator,'SELECT event FROM audit ORDER BY version').map(x=>x.event),['SYNTHETIC_INITIALIZE','SYNTHETIC_GRANT_RESERVED','SYNTHETIC_STARTING','SYNTHETIC_RUNNING','SYNTHETIC_FINISHED']);
  const text=JSON.stringify([e,r]);assert(!text.includes(auth.signature)&&!/PRIVATE KEY|PUBLIC KEY/.test(text));
  const again=await correct(grant(e.grantBindings,{nonce:'grant2'}));
  assert.equal(again.outcome,'REFUSED_EXISTING_LEASE');assert.deepEqual(again.audit,[]);
});
test('A3 review claiming another revision, CI run or attempt blocks',t=>{
  for(const extra of [...['head','base','merge','spec'].map(k=>({revision:{...revision,[k]:h('f')}})),{revision:{...revision,pr:29}},{revision:{...revision,path:'docs/engineering/01-ai-development-pipeline/01-other.spec.md'}},{ci:{run:11,attempt:1}},{ci:{run:10,attempt:2}}]){
    const {world,evaluate}=setup(t),r=evaluate(fail(extra));
    assert.equal(r.status,'BLOCKED');assert.equal(r.grantBindings,undefined);assert.throws(()=>world.coordinator.read(28),/Missing/);
  }
});
test('A3 evidence that moved after review is rejected before the grant is consumed',async t=>{
  for(const edit of [f=>f.m.get(f.runKey).workflow_runs[0].conclusion='failure',f=>f.m.get(f.prefix+'git/ref/heads/dev').object.sha=h('f'),f=>{f.m.get(f.runKey).workflow_runs[0].run_attempt=2;f.m.get(f.jobKey).jobs.forEach(j=>j.run_attempt=2);f.m.set(f.jobKey.replace('/attempts/1/','/attempts/2/'),f.m.get(f.jobKey));},f=>{for(const c of ['1','2','3','4'])f.m.get(f.prefix+'git/trees/'+h(c)+'?recursive=1').tree[2].sha=h('f');}]){
    const {world,files,evaluate,grant,correct}=setup(t),e=evaluate(fail()),moved=fixture();edit(moved);world.reader=moved.reader;
    const r=await correct(grant(e.grantBindings));
    assert.equal(r.outcome,'EVIDENCE_REJECTED');assert.equal(r.leaseStatus,null);assert.equal(rows(files.coordinator,'SELECT * FROM consumed').length,0);
  }
});
test('A4 both stores reload after restart and correction resumes',async t=>{
  const {world,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail()),before=[world.store.read(28),world.coordinator.read(28)];
  world.store.close();world.coordinator.close();Object.assign(world,reopen());
  assert.deepEqual([world.store.read(28),world.coordinator.read(28)],before);
  assert.equal((await correct(grant(e.grantBindings))).outcome,'SYNTHETIC_EXECUTION_FINISHED');
  const finished=world.coordinator.read(28);world.coordinator.close();Object.assign(world,reopen());
  assert.deepEqual(world.coordinator.read(28),finished);
  assert.throws(()=>evaluate(fail()));
});
test('A4 A7 interrupted start survives restart, is refused, then quarantined explicitly',async t=>{
  const {world,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail()),a=grant(e.grantBindings);
  const token=world.coordinator.reserveSigned(a.grant,a.signature,{now:Date.now()});world.coordinator.beginStart(28,token.version,token,Date.now());
  world.coordinator.close();Object.assign(world,reopen());
  assert.equal((await correct(a)).outcome,'REFUSED_EXISTING_LEASE');
  world.coordinator.recoverUncertain(28,Date.now());
  const r=await correct(a);assert.equal(r.status,'BLOCKED');assert.equal(r.leaseStatus,'QUARANTINED');
});
test('A7 failed CI and unsafe paths fail closed',t=>{
  const a=setup(t),bad=fixture();bad.m.get(bad.runKey).workflow_runs[0].conclusion='failure';a.world.reader=bad.reader;
  const r=a.evaluate();assert.equal(r.status,'BLOCKED');assert.equal(r.reason,'EVIDENCE_REFRESH_FAILED');assert.equal(a.world.store.read(28).state.status,'BLOCKED');
  const log2=setup(t),f=fixture();f.reader.log=()=>log(h('f'));log2.world.reader=f.reader;assert.equal(log2.evaluate().status,'BLOCKED');
  const b=setup(t);for(const p of ['tools/example.mjs','apps/a/auth/x','tools/synthetic/../ci/verify.sh'])assert.throws(()=>b.evaluate(review(),{input:{...input(),allowedPaths:[p]}}),/Synthetic scope/);
  assert.throws(()=>b.world.store.read(28),/Unknown/);
  assert.throws(()=>b.evaluate(review(),{reader:undefined}),/Fixture reader/);
});
test('A7 incomplete, blocking, out-of-scope or missing review blocks',t=>{
  for(const r of [undefined,review('PARTIAL',[],{},['runtime']),review('FAIL',[]),review('FAIL',[{...finding,severity:'blocker'}]),review('FAIL',[{...finding,path:'tools/synthetic/other.test.mjs'}]),review('PASS',[finding])]){
    const s=setup(t),out=s.evaluate(r===undefined?null:r);assert.equal(out.status,'BLOCKED');assert.equal(out.grantBindings,undefined);
  }
});
test('A7 missing, foreign, tampered or wrongly bound authorization never executes',async t=>{
  const {files,evaluate,grant,correct}=setup(t),e=evaluate(fail()),b=e.grantBindings,good=grant(b);
  for(const auth of [{},{grant:good.grant},{signature:good.signature}])assert.equal((await correct(auth)).outcome,'AUTHORIZATION_MISSING');
  const foreign=grant(b,{},generateKeyPairSync('ed25519').privateKey);
  for(const auth of [foreign,{...good,grant:{...good.grant,nonce:'tampered'}},...[{head:h('f')},{base:h('f')},{merge:h('f')},{spec:h('f')},{specBlob:h('f')},{ciRun:11},{ciAttempt:2},{reviewDigest:'f'.repeat(64)},{paths:['tools/synthetic/other.test.mjs']}].map(x=>grant(b,x))]){
    const r=await correct(auth);assert.equal(r.outcome,'AUTHORIZATION_REJECTED');assert.equal(r.status,'CORRECTION_REQUIRED');assert.equal(r.leaseStatus,null);
  }
  assert.equal(rows(files.coordinator,'SELECT * FROM consumed').length,0);
});
test('A6 A7 failed or unconfirmed runtime fixture prevents grant consumption',async t=>{
  const {evaluate,grant,correct}=setup(t),a=grant(evaluate(fail()).grantBindings);
  for(const [options,confirmed] of [[{bad:true},true],[{cleanupFail:true},false]]){
    const r=await correct(a,{dockerFixture:docker(options).transport});
    assert.equal(r.outcome,'RUNTIME_FIXTURE_FAILED');assert.equal(r.leaseStatus,null);assert.equal(r.audit.at(-1).cleanupConfirmed,confirmed);
  }
  assert.equal((await correct(a,{dockerFixture:undefined})).outcome,'RUNTIME_FIXTURE_FAILED');
});
test('A7 timeout quarantines and blocks',async t=>{
  const {evaluate,grant,correct}=setup(t),r=await correct(grant(evaluate(fail()).grantBindings),{mode:'hang',timeoutMs:100});
  assert.equal(r.outcome,'QUARANTINED');assert.equal(r.status,'BLOCKED');assert.equal(r.leaseStatus,'QUARANTINED');assert.equal(r.handoff,undefined);inert(r.next);
});
test('A7 uncertain execution quarantines; unwritable quarantine is never success',async t=>{
  for(const [when,outcome,lease] of [["NEW.event='SYNTHETIC_RUNNING'",'QUARANTINED','QUARANTINED'],["NEW.event IN('SYNTHETIC_RUNNING','SYNTHETIC_QUARANTINE')",'UNCERTAIN','STARTING']]){
    const {files,evaluate,grant,correct}=setup(t),a=grant(evaluate(fail()).grantBindings);
    const db=new DatabaseSync(files.coordinator);db.exec('CREATE TRIGGER synthetic_fault BEFORE INSERT ON audit WHEN '+when+" BEGIN SELECT RAISE(ABORT,'synthetic fault'); END;");db.close();
    const r=await correct(a);assert.equal(r.outcome,outcome);assert.equal(r.leaseStatus,lease);assert.equal(r.handoff,undefined);
  }
});

// ---- Unit 06 completion: G1, G2, 06B and 06C composition ----
const consumed=files=>rows(files.coordinator,'SELECT nonce,pr FROM consumed ORDER BY nonce');
const events=files=>rows(files.coordinator,'SELECT event FROM audit ORDER BY pr,version').map(x=>x.event);
const fault=(files,when)=>{const db=new DatabaseSync(files.coordinator);db.exec('CREATE TRIGGER synthetic_fault BEFORE INSERT ON audit WHEN '+when+" BEGIN SELECT RAISE(ABORT,'synthetic fault'); END;");db.close();};
const attribution=(r,reservation,startObserved,exitObserved,execution)=>assert.deepEqual({...r.invocation,id:undefined},{id:undefined,reservation,startObserved,exitObserved,execution});
const claimsNothing=r=>{assert.equal(r.handoff,undefined);assert.equal(r.authorizedExecution,undefined);assert.equal(r.runtime,undefined);assert(!r.audit.some(a=>a.source===SOURCE.process));assert(!r.audit.some(a=>a.source===SOURCE.grant&&a.rejected!==true));};
const LIFECYCLE=['SYNTHETIC_INITIALIZE','SYNTHETIC_GRANT_RESERVED','SYNTHETIC_STARTING','SYNTHETIC_RUNNING','SYNTHETIC_FINISHED'];

test('G1 grant signed for another PR is refused before Docker preflight; the matched grant runs',async t=>{
  const {world,files,evaluate,grant,correct}=setup(t),a=evaluate(fail());
  const other=fixture();other.m.set(other.prefix+'pulls/29',{...structuredClone(pr),number:29});
  const b=evaluate(fail({revision:{...revision,pr:29}}),{reader:other.reader,input:{...input(),request:{...request,pr:'29'},pr:{...pr,number:29},allowedPaths:[path]}});
  assert.equal(a.status,'CORRECTION_REQUIRED');assert.equal(b.status,'CORRECTION_REQUIRED');assert.equal(b.grantBindings.pr,29);
  const forB=grant(b.grantBindings),forA=grant(a.grantBindings,{nonce:'grantA'});
  for(const [auth,over] of [[forB,{}],[forA,{pr:29,reader:other.reader}]]){
    const d=docker(),r=await correct(auth,{dockerFixture:d.transport,...over});
    assert.equal(r.outcome,'AUTHORIZATION_PR_MISMATCH');assert.deepEqual(d.calls,[]);assert.deepEqual(r.audit,[]);assert.equal(r.preflight,undefined);
    attribution(r,'NOT_ATTEMPTED',false,false,'NOT_STARTED');assert.equal(r.leaseOwnership,'NONE');claimsNothing(r);
    for(const n of [28,29]){const u=world.coordinator.read(n);assert.equal(u.lease,null);assert.equal(u.state.status,'CORRECTION_REQUIRED');assert.equal(u.version,0);}
    assert.deepEqual(consumed(files),[]);
  }
  const ok=await correct(forB,{pr:29,reader:other.reader});
  assert.equal(ok.outcome,'SYNTHETIC_EXECUTION_FINISHED');assert.equal(ok.pr,29);assert.equal(ok.leaseOwnership,'THIS_INVOCATION');
  assert.equal(world.coordinator.read(28).lease,null);assert.deepEqual(consumed(files).map(x=>({...x})),[{nonce:'grant1',pr:29}]);
});
test('G2 B3 concurrent submissions of one signed grant: one invocation reserves, the other claims nothing',async t=>{
  const {world,files,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail()),a=grant(e.grantBindings),second=reopen().coordinator;
  const out=await Promise.all([correct(a),correct(a,{coordinator:second})]);
  const won=out.filter(r=>r.outcome==='SYNTHETIC_EXECUTION_FINISHED'),lost=out.filter(r=>r.outcome==='AUTHORIZATION_REJECTED');
  assert.equal(won.length,1);assert.equal(lost.length,1);
  attribution(won[0],'ACQUIRED',true,true,'FINISHED');assert.equal(won[0].leaseOwnership,'THIS_INVOCATION');
  assert.deepEqual(won[0].authorizedExecution,{source:SOURCE.process,component:'signed-synthetic-lifecycle',grantAuthorized:true,invocation:won[0].invocation.id});
  // The loser shares the nonce with the persisted lease and still owns nothing.
  attribution(lost[0],'REJECTED',false,false,'NOT_STARTED');assert.equal(lost[0].leaseOwnership,'OTHER_INVOCATION');claimsNothing(lost[0]);
  assert.deepEqual(lost[0].audit.map(x=>x.source),[SOURCE.docker,SOURCE.ci,SOURCE.grant]);assert.equal(lost[0].audit.at(-1).to,'CORRECTION_REQUIRED');
  assert.notEqual(won[0].invocation.id,lost[0].invocation.id);
  const lease=world.coordinator.read(28).lease;assert.equal(lease.owner,won[0].invocation.id);assert.equal(lease.nonce,a.grant.nonce);assert.equal(lease.status,'FINISHED');
  assert.deepEqual(consumed(files).length,1);assert.deepEqual(events(files),LIFECYCLE);
  // A later invocation meets an existing lease that belongs to another invocation.
  const late=await correct(grant(e.grantBindings,{nonce:'grant2'}));
  assert.equal(late.outcome,'REFUSED_EXISTING_LEASE');attribution(late,'NOT_ATTEMPTED',false,false,'NOT_STARTED');assert.equal(late.leaseOwnership,'OTHER_INVOCATION');claimsNothing(late);
  assert.deepEqual(events(files),LIFECYCLE);
});
test('G2 B3 concurrent valid and forged signatures on one nonce: only the valid invocation is attributed',async t=>{
  for(const forgedFirst of [false,true]){
    const {world,files,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail()),valid=grant(e.grantBindings);
    const forged=grant(e.grantBindings,{},generateKeyPairSync('ed25519').privateKey),second=reopen().coordinator;
    assert.equal(forged.grant.nonce,valid.grant.nonce);
    const calls=[()=>correct(valid),()=>correct(forged,{coordinator:second})];if(forgedFirst)calls.reverse();
    const out=await Promise.all(calls.map(f=>f())),[good,bad]=forgedFirst?[out[1],out[0]]:out;
    assert.equal(good.outcome,'SYNTHETIC_EXECUTION_FINISHED');attribution(good,'ACQUIRED',true,true,'FINISHED');
    assert.equal(bad.outcome,'AUTHORIZATION_REJECTED');attribution(bad,'REJECTED',false,false,'NOT_STARTED');claimsNothing(bad);
    assert.notEqual(bad.leaseOwnership,'THIS_INVOCATION');
    assert.equal(world.coordinator.read(28).lease.owner,good.invocation.id);
    assert.equal(consumed(files).length,1);assert.deepEqual(events(files),LIFECYCLE);
  }
});
test('B3 competing grants with different nonces: at most one lease, stale controller version rejected',async t=>{
  const {world,files,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail()),second=reopen().coordinator;
  const out=await Promise.all([correct(grant(e.grantBindings,{nonce:'first'})),correct(grant(e.grantBindings,{nonce:'second'}),{coordinator:second})]);
  assert.deepEqual(out.map(r=>r.outcome).sort(),['AUTHORIZATION_REJECTED','SYNTHETIC_EXECUTION_FINISHED']);
  const won=out.find(r=>r.outcome==='SYNTHETIC_EXECUTION_FINISHED'),lost=out.find(r=>r!==won);
  attribution(lost,'REJECTED',false,false,'NOT_STARTED');claimsNothing(lost);
  assert.equal(consumed(files).length,1);assert.equal(world.coordinator.read(28).lease.owner,won.invocation.id);assert.deepEqual(events(files),LIFECYCLE);
  const current=world.store.read(28);
  assert.throws(()=>world.store.syncCI(28,current.version-1,{id:'stale-sync',reader:world.reader}),/STALE_STATE_VERSION/);
  assert.deepEqual(world.store.read(28),current);
});
test('G2 B4 persistence faults: attribution follows what this invocation observed, not the lease row',async t=>{
  // [failing audit insert, outcome, persisted lease, start observed, exit observed]
  for(const [when,outcome,lease,started,exited] of [
    ["NEW.event='SYNTHETIC_STARTING'",'QUARANTINED','QUARANTINED',false,false],
    ["NEW.event IN('SYNTHETIC_STARTING','SYNTHETIC_QUARANTINE')",'UNCERTAIN','RESERVED',false,false],
    ["NEW.event='SYNTHETIC_RUNNING'",'QUARANTINED','QUARANTINED',true,false],
    ["NEW.event IN('SYNTHETIC_RUNNING','SYNTHETIC_QUARANTINE')",'UNCERTAIN','STARTING',true,false],
    ["NEW.event='SYNTHETIC_FINISHED'",'QUARANTINED','QUARANTINED',true,true],
    ["NEW.event IN('SYNTHETIC_FINISHED','SYNTHETIC_QUARANTINE')",'UNCERTAIN','RUNNING',true,true]]){
    const {world,files,evaluate,grant,correct}=setup(t),a=grant(evaluate(fail()).grantBindings);fault(files,when);
    const r=await correct(a);
    assert.equal(r.outcome,outcome,when);assert.equal(r.leaseStatus,lease,when);attribution(r,'ACQUIRED',started,exited,outcome);
    assert.equal(r.leaseOwnership,'THIS_INVOCATION');assert.equal(r.handoff,undefined);assert.equal(r.authorizedExecution,undefined);inert(r.next);
    assert.equal(r.status,outcome==='QUARANTINED'?'BLOCKED':'CORRECTION_AUTHORIZED');
    assert.equal(r.audit.at(-1).startObserved,started);assert.equal(consumed(files).length,1);
    assert.equal(world.coordinator.read(28).lease.owner,r.invocation.id);
    assert.equal((await correct(a)).outcome,'REFUSED_EXISTING_LEASE');
  }
});
test('G2 B4 timeout: start and exit observed, lease quarantined, never finished',async t=>{
  const {evaluate,grant,correct}=setup(t),r=await correct(grant(evaluate(fail()).grantBindings),{mode:'hang',timeoutMs:100});
  assert.equal(r.outcome,'QUARANTINED');attribution(r,'ACQUIRED',true,true,'QUARANTINED');assert.equal(r.authorizedExecution,undefined);assert.equal(r.durability.class,'DURABLE');
});
test('G2 B4 process startup failure after reservation: no start observed, quarantined, never finished',async t=>{
  const {world,evaluate,grant,correct}=setup(t),a=grant(evaluate(fail()).grantBindings),node=process.execPath;
  // The fixed runner spawns process.execPath; a missing binary is a real spawn failure.
  process.execPath='/nonexistent/archloom-synthetic-node';
  let r;try{r=await correct(a);}finally{process.execPath=node;}
  assert.equal(r.outcome,'QUARANTINED');assert.equal(r.status,'BLOCKED');assert.equal(r.leaseStatus,'QUARANTINED');attribution(r,'ACQUIRED',false,false,'QUARANTINED');
  assert.equal(world.coordinator.read(28).lease.process_id,null);assert.equal(r.handoff,undefined);assert.equal(r.authorizedExecution,undefined);
});
test('B1 incomplete, superseded or moved evidence fails closed in both phases',async t=>{
  const inProgress=f=>Object.assign(f.m.get(f.runKey).workflow_runs[0],{status:'in_progress',conclusion:null});
  const missingJob=f=>{const j=f.m.get(f.jobKey);j.jobs.pop();j.total_count=2;};
  const failedJob=f=>f.m.get(f.jobKey).jobs[1].conclusion='failure';
  const headMoved=f=>f.m.get(f.prefix+'pulls/28').head.sha=h('f');
  const mergeMoved=f=>f.m.get(f.prefix+'pulls/28').merge_commit_sha=h('f');
  const newerRun=f=>{const runs=f.m.get(f.runKey),jobs=structuredClone(f.m.get(f.jobKey));runs.workflow_runs.push({...runs.workflow_runs[0],id:11});runs.total_count=2;jobs.jobs.forEach(j=>j.run_id=11);f.m.set(f.jobKey.replace('/runs/10/','/runs/11/'),jobs);};
  for(const edit of [inProgress,missingJob,failedJob,headMoved,mergeMoved]){
    const s=setup(t),bad=fixture();edit(bad);s.world.reader=bad.reader;
    const r=s.evaluate(fail());assert.equal(r.status,'BLOCKED');assert.equal(r.reason,'EVIDENCE_REFRESH_FAILED');assert.deepEqual(r.durability,{class:'DURABLE',store:'controller'});
    assert.equal(r.grantBindings,undefined);assert.throws(()=>s.world.coordinator.read(28),/Missing/);
  }
  for(const edit of [inProgress,missingJob,failedJob,headMoved,mergeMoved,newerRun]){
    const {world,files,evaluate,grant,correct}=setup(t),e=evaluate(fail()),moved=fixture();edit(moved);world.reader=moved.reader;
    const r=await correct(grant(e.grantBindings));
    assert.equal(r.outcome,'EVIDENCE_REJECTED');assert.equal(r.leaseStatus,null);attribution(r,'NOT_ATTEMPTED',false,false,'NOT_STARTED');claimsNothing(r);assert.deepEqual(consumed(files),[]);
  }
});
test('B2 expired, premature, foreign-repository, stale-version, paid or live grants never execute; replay is refused',async t=>{
  const {world,files,evaluate,grant,correct}=setup(t),e=evaluate(fail()),b=e.grantBindings,soon=Date.now()+10000;
  const expired=grant(b,{issuedAt:b.issuedNotBefore,expiresAt:b.issuedNotBefore+1});
  await new Promise(r=>setTimeout(r,5));
  const sloppy=g=>({grant:g,signature:grant(b).signature});
  for(const auth of [expired,grant(b,{issuedAt:soon,expiresAt:soon+1000}),sloppy({...grant(b).grant,expiresAt:grant(b).grant.issuedAt+MAX_MS+1}),
    sloppy({...grant(b).grant,repositoryId:1}),grant(b,{stateVersion:1}),grant(b,{round:2}),sloppy({...grant(b).grant,round:MAX_ROUNDS+1}),
    sloppy({...grant(b).grant,additionalBudget:1}),sloppy({...grant(b).grant,action:'CLAUDE'}),sloppy({...grant(b).grant,kind:'LIVE'}),
    sloppy({...grant(b).grant,paths:['apps/a.ts']}),sloppy({...grant(b).grant,paths:['tools/ai-controller/controller.test.mjs']}),sloppy({...grant(b).grant,publish:true}),
    {grant:grant(b).grant,signature:'A'.repeat(86)},{grant:grant(b).grant,signature:'not-base64url'}]){
    const r=await correct(auth);
    assert.equal(r.outcome,'AUTHORIZATION_REJECTED');assert.equal(r.status,'CORRECTION_REQUIRED');assert.equal(r.leaseStatus,null);attribution(r,'REJECTED',false,false,'NOT_STARTED');claimsNothing(r);
  }
  assert.deepEqual(consumed(files),[]);assert.deepEqual(events(files),['SYNTHETIC_INITIALIZE']);
  const good=grant(b);assert.equal((await correct(good)).outcome,'SYNTHETIC_EXECUTION_FINISHED');
  const replay=await correct(good);assert.equal(replay.outcome,'REFUSED_EXISTING_LEASE');claimsNothing(replay);
  assert.throws(()=>world.coordinator.reserveSigned(good.grant,good.signature,{now:Date.now()}));
  assert.equal(consumed(files).length,1);assert.deepEqual(events(files),LIFECYCLE);
});
test('B5 interrupted RESERVED, STARTING and RUNNING leases reload after restart and are never reclaimed automatically',async t=>{
  for(const phase of ['RESERVED','STARTING','RUNNING']){
    const {world,files,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail()),a=grant(e.grantBindings),c=world.coordinator;
    const token=c.reserveSigned(a.grant,a.signature,{now:Date.now(),owner:'crashed-invocation'});let v=token.version;
    if(phase!=='RESERVED')v=c.beginStart(28,v,token,Date.now()).version;
    // The stored PID is this test process: a recovery that signalled it would end the run.
    if(phase==='RUNNING')c.markRunning(28,v,token,Date.now(),process.pid);
    world.store.close();c.close();Object.assign(world,reopen());
    const before=world.coordinator.read(28);assert.equal(before.lease.status,phase);assert.equal(before.state.status,'CORRECTION_AUTHORIZED');
    const r=await correct(a);
    assert.equal(r.outcome,'REFUSED_EXISTING_LEASE');assert.equal(r.leaseOwnership,'OTHER_INVOCATION');attribution(r,'NOT_ATTEMPTED',false,false,'NOT_STARTED');claimsNothing(r);
    assert.deepEqual(world.coordinator.read(28),before);
    world.coordinator.recoverUncertain(28,Date.now());
    const q=world.coordinator.read(28);assert.equal(q.lease.status,'QUARANTINED');assert.equal(q.state.status,'BLOCKED');assert.equal(q.lease.process_id,before.lease.process_id);
    world.coordinator.close();Object.assign(world,reopen());assert.deepEqual(world.coordinator.read(28),q);
    const again=await correct(grant(e.grantBindings,{nonce:'grant2'}));assert.equal(again.outcome,'REFUSED_EXISTING_LEASE');assert.equal(again.status,'BLOCKED');
    assert.equal(consumed(files).length,1);
  }
});
test('B5 FINISHED lease is stable across restart and recovery',async t=>{
  const {world,reopen,evaluate,grant,correct}=setup(t),e=evaluate(fail());
  assert.equal((await correct(grant(e.grantBindings))).outcome,'SYNTHETIC_EXECUTION_FINISHED');
  const done=world.coordinator.read(28);world.coordinator.close();Object.assign(world,reopen());
  assert.deepEqual(world.coordinator.recoverUncertain(28,Date.now()),done);assert.deepEqual(world.coordinator.read(28),done);
});
test('B5 stores that disagree after a crash fail closed and require manual reconciliation',t=>{
  // Crash after the controller sync, before the coordinator unit exists.
  const a=setup(t),first=a.world.store.initialize({...input(),allowedPaths:[path]});a.world.store.syncCI(28,first.version,{id:'synthetic-ci',reader:a.world.reader});
  const kept=a.world.store.read(28);
  assert.throws(()=>a.evaluate(fail()),/^Error: MANUAL_RECONCILIATION_REQUIRED$/);
  assert.deepEqual(a.world.store.read(28),kept);assert.throws(()=>a.world.coordinator.read(28),/Missing/);
  // Controller database lost while the coordinator still holds the unit.
  const b=setup(t);assert.equal(b.evaluate(fail()).status,'CORRECTION_REQUIRED');
  const unit=b.world.coordinator.read(28);b.world.store.close();rmSync(b.files.store);b.world.store=b.reopen().store;
  assert.throws(()=>b.evaluate(fail()),/^Error: MANUAL_RECONCILIATION_REQUIRED$/);
  assert.deepEqual(b.world.coordinator.read(28),unit);
});
test('B5 review-derived outcomes are transient; CI-derived block and correction requirement are durable',t=>{
  const blocked=setup(t),r=blocked.evaluate(review('FAIL',[{...finding,severity:'blocker'}]));
  assert.equal(r.status,'BLOCKED');assert.deepEqual(r.durability,{class:'TRANSIENT',store:'none'});
  blocked.world.store.close();assert.equal(blocked.reopen().store.read(28).state.status,'REVIEW_PENDING');
  const ready=setup(t),p=ready.evaluate();assert.equal(p.status,'READY_FOR_ACCEPTANCE');assert.deepEqual(p.durability,{class:'TRANSIENT',store:'none'});
  ready.world.store.close();assert.equal(ready.reopen().store.read(28).state.status,'REVIEW_PENDING');
  const ci=setup(t),bad=fixture();bad.m.get(bad.runKey).workflow_runs[0].conclusion='failure';ci.world.reader=bad.reader;
  const c=ci.evaluate();assert.deepEqual(c.durability,{class:'DURABLE',store:'controller'});
  ci.world.store.close();assert.equal(ci.reopen().store.read(28).state.status,'BLOCKED');
  const fix=setup(t),f=fix.evaluate(fail());assert.deepEqual(f.durability,{class:'DURABLE',store:'coordinator'});
  fix.world.coordinator.close();assert.equal(fix.reopen().coordinator.read(28).state.status,'CORRECTION_REQUIRED');
});
test('B6 signed coordinator holds one reservation per unit inside a bounded window; later rounds are reducer-level only',async t=>{
  const {world,files,evaluate,grant,correct}=setup(t),e=evaluate(fail()),a=grant(e.grantBindings);
  assert.equal((await correct(a)).outcome,'SYNTHETIC_EXECUTION_FINISHED');
  const u=world.coordinator.read(28);assert.equal(u.state.round,1);
  assert(u.state.active.deadline<=a.grant.expiresAt&&u.lease.deadline===u.state.active.deadline&&u.lease.deadline-a.grant.issuedAt<=MAX_MS);
  const next=grant(e.grantBindings,{nonce:'round2',stateVersion:u.version,round:2});
  assert.throws(()=>world.coordinator.reserveSigned(next.grant,next.signature,{now:Date.now()}));
  assert.equal((await correct(next)).outcome,'REFUSED_EXISTING_LEASE');
  assert.deepEqual(world.coordinator.read(28),u);assert.equal(consumed(files).length,1);assert.equal(MAX_ROUNDS,3);
});
test('B7 no publication, merge or acceptance entry point; a finished correction is not accepted or published',async t=>{
  assert.deepEqual(Object.keys(await import('./synthetic-orchestrator.mjs')).sort(),['SOURCE','evaluateSyntheticReview','runSyntheticCorrection']);
  const {world,evaluate,grant,correct}=setup(t),e=evaluate(fail()),r=await correct(grant(e.grantBindings));
  assert.equal(r.outcome,'SYNTHETIC_EXECUTION_FINISHED');inert(r.next);flags(r.handoff);unaccepted(r);
  const s=world.coordinator.read(28).state;
  // No CORRECTION_PUBLISHED or ACCEPT was applied: same revision, evidence kept, never ACCEPTED.
  assert.equal(s.status,'CORRECTION_AUTHORIZED');assert.deepEqual(s.revision,revision);assert.deepEqual(s.revisions,[revision.head]);
  assert.equal(world.store.read(28).state.status,'REVIEW_PENDING');
  for(const x of [e,r])assert(!JSON.stringify(x).includes('ACCEPTED'));
});
test('C3 preflight is bound to unit and invocation and is not the grant-authorized execution',async t=>{
  const {evaluate,grant,correct}=setup(t),e=evaluate(fail()),r=await correct(grant(e.grantBindings));
  assert.equal(r.outcome,'SYNTHETIC_EXECUTION_FINISHED');
  const {containerName,...p}=r.preflight;assert.match(containerName,/^archloom-synthetic-[a-f0-9]{32}$/);
  assert.deepEqual(p,{source:SOURCE.docker,actual:false,grantAuthorized:false,boundTo:{pr:28,head:revision.head,invocation:r.invocation.id},verified:true,diagnosticCode:'OK',imageId:'sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50',containerId:'b'.repeat(64),exitCode:0,cleanupConfirmed:true,manualReconciliationRequired:false});
  assert.equal(r.authorizedExecution.invocation,r.invocation.id);assert.equal(r.authorizedExecution.source,SOURCE.process);
  assert.deepEqual(r.audit.map(a=>a.grantAuthorized),[false,undefined,undefined,true]);
  // A fixture daemon is never reported as actual Docker evidence.
  unaccepted(r);assert.equal(r.runtime.source,SOURCE.docker);
});
test('C4 unverifiable or uncertain runtime prevents the signed execution and reports reconciliation',async t=>{
  const {world,files,evaluate,grant,correct}=setup(t),a=grant(evaluate(fail()).grantBindings);
  // Local daemon requested but not verifiable: nothing runs, nothing is claimed.
  for(const over of [{dockerFixture:undefined,localDocker:{binary:'/nonexistent/docker',socket:'/nonexistent/docker.sock'}},{localDocker:{binary:'/nonexistent/docker',socket:'/nonexistent/docker.sock'}},{dockerFixture:undefined,localDocker:null}]){
    const r=await correct(a,over);
    assert.equal(r.outcome,'RUNTIME_VERIFICATION_FAILED');assert.equal(r.preflight.source,SOURCE.localDocker);assert.equal(r.preflight.actual,true);assert.equal(r.preflight.verified,false);
    assert.equal(r.preflight.diagnosticCode,'NOT_RUN');unaccepted(r);attribution(r,'NOT_ATTEMPTED',false,false,'NOT_STARTED');claimsNothing(r);
  }
  const unsafe=await correct(a,{dockerFixture:docker({bad:true}).transport});
  assert.equal(unsafe.outcome,'RUNTIME_FIXTURE_FAILED');assert.equal(unsafe.preflight.diagnosticCode,'PRESTART_REJECTED');assert.equal(unsafe.preflight.manualReconciliationRequired,false);claimsNothing(unsafe);
  const left=await correct(a,{dockerFixture:docker({cleanupFail:true}).transport});
  assert.equal(left.outcome,'RUNTIME_FIXTURE_FAILED');assert.equal(left.preflight.diagnosticCode,'CLEANUP_UNCONFIRMED');assert.equal(left.preflight.cleanupConfirmed,false);
  assert.equal(left.preflight.manualReconciliationRequired,true);assert.match(left.preflight.containerName,/^archloom-synthetic-[a-f0-9]{32}$/);assert.equal(left.preflight.containerId,'b'.repeat(64));claimsNothing(left);
  assert.equal(world.coordinator.read(28).lease,null);assert.deepEqual(consumed(files),[]);
});
