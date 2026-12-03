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
import {fixture,input,revision,h,log} from './evidence-fixtures.mjs';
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
