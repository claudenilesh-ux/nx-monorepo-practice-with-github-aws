import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,transition,nextAction,MAX_MS} from './controller.mjs';
import {repositoryId,workflowId} from '../ai-review/review-policy.mjs';
const h=c=>c.repeat(40),repo={id:repositoryId},path='tools/example.mjs';
const request={actor:'claudenilesh-ux',triggeringActor:'claudenilesh-ux',event:'workflow_dispatch',ref:'refs/heads/main',pr:'28',head:h('a'),spec:h('b'),path:'docs/engineering/01-ai-development-pipeline/04-correction-controller.spec.md'};
const pr={number:28,state:'open',draft:false,mergeable:true,head:{sha:h('a'),repo},base:{sha:h('c'),ref:'dev',repo},merge_commit_sha:h('d')};
const init=(over={})=>createState({request,pr,dev:h('c'),allowedPaths:[path],now:0,...over});
let serial=0;
const ev=(s,type,extra={})=>({id:'e'+(++serial),type,now:s.lastTime+1,revision:s.revision,...extra});
const ci=(s,extra={})=>{const r=s.revision;const run={id:10,workflow_id:workflowId,path:'.github/workflows/ci.yml',event:'pull_request',repository:repo,head_repository:repo,head_sha:r.head,status:'completed',conclusion:'success',run_attempt:1,pull_requests:[{number:r.pr,head:{sha:r.head,repo},base:{sha:r.base,ref:'dev',repo}}]};return ev(s,'CI',{runs:[run],jobs:['Secret scan','Quality checks','Archloom CI gate'].map(name=>({name,head_sha:r.head,run_id:10,run_attempt:1,status:'completed',conclusion:'success'})),mergeVerified:true,protectedCI:true,complete:true,...extra});};
const result=(verdict='PASS',findings=[],unverified=[])=>({verdict,summary:'synthetic evidence',findings,unverified});
const finding=(p=path,severity='required')=>({severity,path:p,line:1,description:'test defect',recommendation:'fix test'});
const review=(s,r=result(),extra={})=>ev(s,'REVIEW',{ci:s.ci,source:'structured',independentlyVerified:true,result:r,...extra});
const ready=()=>{let s=init();s=transition(s,ci(s));return transition(s,review(s));};
const correction=s=>{s=transition(s,ci(s));return transition(s,review(s,result('FAIL',[finding()])));};
const auth=s=>ev(s,'AUTHORIZE_CORRECTION',{actor:'claudenilesh-ux',approved:true,review:s.review,maxCost:0,mode:'subscription-local'});
const publish=(s,i,extra={})=>ev(s,'CORRECTION_PUBLISHED',{authorization:s.active.id,actor:'claudenilesh-ux',publicationApproved:true,nextRevision:{...s.revision,head:h(String(i)),merge:h(String(i+4))},specUnchanged:true,diffVerified:true,paths:[path],...extra});
test('happy path stops at human acceptance',()=>{let s=ready();assert.equal(s.status,'READY_FOR_ACCEPTANCE');s=transition(s,ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:s.review,ci:s.ci,currentEvidenceVerified:true}));assert.equal(s.status,'ACCEPTED');assert.equal(nextAction(s).merge,false);});
test('reject unauthorized initial request',()=>assert.throws(()=>init({request:{...request,actor:'other'}})));
test('reject stale initial base',()=>assert.throws(()=>init({dev:h('e')})));
test('reject protected and malformed scopes',()=>{for(const p of ['.github/workflows/x','tools/ci/verify.sh','tools/ai-review/x','apps/a/.env','apps/a/prisma/schema.prisma','apps/a/src/../x','libs/a/package.json','apps/a/auth/x','apps/a/config.ts'])assert.throws(()=>init({allowedPaths:[p]}));});
test('stale event blocks',()=>{const s=init();assert.equal(transition(s,ci(s,{revision:{...s.revision,head:h('f')}})).status,'BLOCKED');});
test('missing merge evidence blocks',()=>{const s=init();assert.equal(transition(s,ci(s,{mergeVerified:false})).status,'BLOCKED');});
test('failed newest CI cannot reuse success',()=>{const s=init(),e=ci(s);e.runs.push({...e.runs[0],id:11,conclusion:'failure'});assert.equal(transition(s,e).status,'BLOCKED');});
test('duplicate event is idempotent',()=>{const s=init(),e=ci(s),n=transition(s,e);assert.equal(transition(n,e),n);});
test('event ID collision blocks',()=>{const s=init(),e=ci(s),n=transition(s,e);assert.equal(transition(n,{...e,complete:false}).reason,'EVENT_ID_COLLISION');});
test('native no-findings receipt cannot grant acceptance',()=>{let s=init();s=transition(s,ci(s));assert.equal(transition(s,review(s,result(),{source:'native'})).status,'BLOCKED');});
test('blocker and unverified evidence stop',()=>{for(const r of [result('FAIL',[finding(path,'blocker')]),result('PARTIAL',[],['runtime'])]){let s=init();s=transition(s,ci(s));assert.equal(transition(s,review(s,r)).status,'BLOCKED');}});
test('out of scope finding blocks',()=>{let s=init();s=transition(s,ci(s));assert.equal(transition(s,review(s,result('FAIL',[finding('apps/a/auth/x')]))).status,'BLOCKED');});
test('new CI invalidates earlier review',()=>{let s=ready();s=transition(s,ci(s));assert.equal(s.status,'REVIEW_PENDING');assert.equal(s.review,null);});
test('paid or unauthorized correction rejected',()=>{const s=correction(init());for(const x of [{maxCost:1},{actor:'other'},{approved:false},{mode:'api'}])assert.equal(transition(s,{...auth(s),...x}).status,'BLOCKED');});
test('one active correction and no execution permissions',()=>{let s=correction(init());s=transition(s,auth(s));assert.equal(s.status,'CORRECTION_AUTHORIZED');assert.deepEqual(nextAction(s),{state:s.status,action:'PREPARE_LOCAL_HANDOFF',agentExecution:false,publish:false,merge:false,paidApi:false});assert.equal(transition(s,auth(s)).status,'BLOCKED');});
test('timeout boundary fails closed',()=>{let s=correction(init());s=transition(s,auth(s));assert.equal(transition(s,ev(s,'TICK',{now:s.active.deadline-1})).status,'CORRECTION_AUTHORIZED');assert.equal(transition(s,ev(s,'TICK',{now:s.active.deadline})).reason,'TIMEOUT');assert.equal(s.active.deadline-s.lastTime,MAX_MS);});
test('publication requires approval and exact safe diff',()=>{let s=correction(init());s=transition(s,auth(s));for(const x of [{publicationApproved:false},{specUnchanged:false},{paths:['tools/ci/verify.sh']},{authorization:'wrong'}])assert.equal(transition(s,publish(s,1,x)).status,'BLOCKED');});
test('new revision invalidates all old evidence',()=>{let s=correction(init());s=transition(s,auth(s));const n=transition(s,publish(s,1));assert.equal(n.status,'CI_PENDING');assert.equal(n.ci,null);assert.equal(n.review,null);assert.equal(n.revision.head,h('1'));assert.equal(transition(n,ci(s)).status,'BLOCKED');});
test('maximum three correction rounds',()=>{let s=init();for(let i=1;i<=3;i++){s=correction(s);s=transition(s,auth(s));s=transition(s,publish(s,i));assert.equal(s.round,i);}s=correction(s);assert.equal(s.reason,'CORRECTION_LIMIT');});
test('acceptance requires current evidence and developer',()=>{const s=ready();for(const x of [{actor:'other'},{currentEvidenceVerified:false},{review:'wrong'}])assert.equal(transition(s,ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:s.review,ci:s.ci,currentEvidenceVerified:true,...x})).status,'BLOCKED');});
test('unknown event and backwards clock fail closed',()=>{const s=init();assert.equal(transition(s,ev(s,'UNKNOWN')).status,'BLOCKED');assert.equal(transition(s,ci(s,{now:-1})).status,'BLOCKED');});

test('canonical replay identity ignores object key order',()=>{const s=init(),e=ci(s),n=transition(s,e);assert.equal(transition(n,Object.fromEntries(Object.entries(e).reverse())),n);});
test('terminal states remain immutable even on conflicting event IDs',()=>{const s=ready(),e=ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:s.review,ci:s.ci,currentEvidenceVerified:true}),n=transition(s,e);assert.equal(n.status,'ACCEPTED');assert.equal(transition(n,{...e,approved:false}),n);const b=transition(init(),{id:'bad',type:'UNKNOWN',now:1});assert.equal(transition(b,null),b);});
test('invalid or non-JSON events fail closed',()=>{for(const e of [null,{}, {id:'x',value:undefined},{id:'x',value:NaN},{id:'x',value:1n}])assert.equal(transition(init(),e).reason,'INVALID_EVENT');});
test('clock cannot overflow correction deadline',()=>{assert.throws(()=>init({now:Number.MAX_SAFE_INTEGER}));const s=correction(init());assert.equal(transition(s,{...auth(s),now:Number.MAX_SAFE_INTEGER}).status,'BLOCKED');});
test('identical review findings cannot reuse previous revision approval',()=>{let s=correction(init());const old=s.review;s=transition(s,auth(s));s=transition(s,publish(s,1));s=correction(s);assert.notEqual(s.review,old);assert.equal(transition(s,{...auth(s),review:old}).status,'BLOCKED');});
test('review approval cannot be reused after a new CI attempt',()=>{let s=ready();const old=s.review;const e=ci(s);e.runs[0].run_attempt=2;e.jobs.forEach(j=>j.run_attempt=2);s=transition(s,e);s=transition(s,review(s));assert.notEqual(s.review,old);assert.equal(transition(s,ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:old,ci:s.ci,currentEvidenceVerified:true})).status,'BLOCKED');});
test('reject rollback to any earlier head or merge revision',()=>{let s=correction(init());const original=s.revision;s=transition(s,auth(s));s=transition(s,publish(s,1));s=correction(s);s=transition(s,auth(s));for(const n of [{...s.revision,head:original.head,merge:h('7')},{...s.revision,head:h('2'),merge:original.merge}])assert.equal(transition(s,publish(s,2,{nextRevision:n})).status,'BLOCKED');});
test('reject duplicate diff paths and impossible revision pairs',()=>{let s=correction(init());s=transition(s,auth(s));assert.equal(transition(s,publish(s,1,{paths:[path,path]})).status,'BLOCKED');assert.equal(transition(s,publish(s,1,{nextRevision:{...s.revision,head:s.revision.base,merge:h('5')}})).status,'BLOCKED');});
test('event ledger exhaustion fails closed',()=>{let s=init();for(let i=0;i<100;i++)s=transition(s,ev(s,'TICK'));assert.equal(s.seen.length,100);assert.equal(transition(s,ev(s,'TICK')).reason,'EVENT_LIMIT');});

// Unit 06B, reducer level only. The signed coordinator reserves once per unit;
// multi-round behaviour below is not exercised through it.
test('B6 corrected revision clears CI and review; only fresh evidence reaches READY_FOR_ACCEPTANCE',()=>{let s=correction(init());const stale={ci:s.ci,review:s.review,revision:s.revision};s=transition(s,auth(s));const window=s.active.deadline-s.lastTime;assert.equal(window,MAX_MS);s=transition(s,publish(s,1));assert.equal(s.status,'CI_PENDING');assert.equal(s.round,1);assert.equal(s.active,null);assert.equal(s.ci,null);assert.equal(s.review,null);
  // Review before fresh CI, and CI or review bound to the superseded revision, all block.
  assert.equal(transition(s,review(s,result(),{ci:stale.ci})).status,'BLOCKED');assert.equal(transition(s,{...ci(s),revision:stale.revision}).status,'BLOCKED');
  s=transition(s,ci(s));assert.equal(s.status,'REVIEW_PENDING');assert.equal(transition(s,review(s,result(),{revision:stale.revision})).status,'BLOCKED');
  s=transition(s,review(s));assert.equal(s.status,'READY_FOR_ACCEPTANCE');assert.notEqual(s.review,stale.review);
  assert.equal(transition(s,ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:stale.review,ci:s.ci,currentEvidenceVerified:true})).status,'BLOCKED');});
test('B6 correction window expiry blocks publication of a late correction',()=>{let s=correction(init());s=transition(s,auth(s));const late=publish(s,1,{now:s.active.deadline});const n=transition(s,late);assert.equal(n.status,'BLOCKED');assert.equal(n.reason,'TIMEOUT');assert.equal(n.revision.head,s.revision.head);});
test('B7 no accepted or published decision without developer approval, an authorized correction, safe paths and current evidence',()=>{const r=ready(),accept=x=>ev(r,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:r.review,ci:r.ci,currentEvidenceVerified:true,...x});
  for(const x of [{approved:false},{approved:undefined},{actor:undefined},{ci:{run:r.ci.run,attempt:r.ci.attempt+1}},{ci:undefined},{review:undefined},{currentEvidenceVerified:undefined}])assert.equal(transition(r,accept(x)).status,'BLOCKED');
  // Publication needs an active authorized correction and the developer.
  assert.equal(transition(r,ev(r,'CORRECTION_PUBLISHED',{authorization:'none',actor:'claudenilesh-ux',publicationApproved:true,nextRevision:{...r.revision,head:h('1'),merge:h('5')},specUnchanged:true,diffVerified:true,paths:[path]})).status,'BLOCKED');
  let s=correction(init());assert.equal(transition(s,ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:s.review,ci:s.ci,currentEvidenceVerified:true})).status,'BLOCKED');
  s=transition(s,auth(s));assert.equal(transition(s,ev(s,'ACCEPT',{actor:'claudenilesh-ux',approved:true,review:s.review,ci:s.ci,currentEvidenceVerified:true})).status,'BLOCKED');
  for(const x of [{actor:'other'},{diffVerified:false},{paths:[]},{paths:[path,'apps/a/auth/x']},{paths:['.github/workflows/ci.yml']},{nextRevision:{...s.revision,head:h('1'),merge:h('5'),spec:h('9')}},{nextRevision:{...s.revision,head:h('1'),merge:h('5'),pr:29}}])assert.equal(transition(s,publish(s,1,x)).status,'BLOCKED');
  // The authorized, safe publication only returns the unit to CI_PENDING: never ACCEPTED.
  const n=transition(s,publish(s,1));assert.equal(n.status,'CI_PENDING');assert.deepEqual(nextAction(n),{state:'CI_PENDING',action:'VERIFY_CI',agentExecution:false,publish:false,merge:false,paidApi:false});});
