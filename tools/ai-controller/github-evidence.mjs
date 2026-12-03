import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {sha, repository, repositoryId, workflowId, validatePR, validateCI} from '../ai-review/review-policy.mjs';

const ownerId=360121328, botId=199175422;
const prefix='repos/'+repository+'/';
const pins=Object.freeze({'.github/workflows/ci.yml':'15753046934628cb3f05af7ed9cfa983272c151c','tools/ci/verify.sh':'c640de6ee6c42ba522f39490e812324f09a7fafe'});
const checkout='actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const equal=(a,b)=>['pr','head','base','merge','spec','path'].every(k=>a?.[k]===b?.[k]);

// Fixed GET-only transport. No shell, writes, token printing, credential installation,
// arbitrary host, user-provided URL, redirect target, or raw log persistence.
export function readOnlyGitHub() {
  const call=endpoint=>{
    assert(typeof endpoint==='string'&&endpoint.length<=500&&(
      endpoint==='user'||(endpoint.startsWith(prefix)&&/^[A-Za-z0-9_./?=&-]+$/.test(endpoint)&&!endpoint.split('/').includes('..'))
    ),'Invalid GitHub endpoint');
    try {
      return execFileSync('gh',['api','--hostname','github.com','--method','GET',endpoint],{
        encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024,
        env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'},stdio:['ignore','pipe','pipe']
      });
    } catch {throw new Error('GitHub read failed');}
  };
  return Object.freeze({get:endpoint=>JSON.parse(call(endpoint)),log:job=>{assert(positive(job));return call(prefix+'actions/jobs/'+job+'/logs');}});
}
const getRepo=(reader,path)=>reader.get(prefix+path);
function owner(reader) {
  const u=reader.get('user');
  assert(u.id===ownerId&&u.login==='claudenilesh-ux','Unexpected GitHub account');
}
function commit(reader,id){
  assert(sha(id),'Invalid SHA');
  const c=getRepo(reader,'git/commits/'+id);
  assert(c.sha===id&&sha(c.tree?.sha),'Invalid commit metadata');
  return c;
}
function blobMap(reader,c){
  const t=getRepo(reader,'git/trees/'+c.tree.sha+'?recursive=1');
  assert(t.sha===c.tree.sha&&t.truncated===false&&Array.isArray(t.tree)&&t.tree.length<=100000,'Incomplete tree evidence');
  const m=new Map();
  for(const x of t.tree){assert(typeof x.path==='string'&&!m.has(x.path),'Duplicate tree path');m.set(x.path,x);}
  return m;
}
function blob(m,p){
  const x=m.get(p);
  assert(x?.type==='blob'&&['100644','100755'].includes(x.mode)&&sha(x.sha),'Missing or unsafe blob');
  return x;
}
function snapshot(reader,r) {
  assert(positive(r.pr)&&['head','base','merge','spec'].every(k=>sha(r[k]))&&new Set([r.head,r.base,r.merge]).size===3,'Invalid revision');
  assert(typeof r.path==='string'&&/^docs\/(context\/feature-specs|engineering)\/(?:[a-z0-9-]+\/)*[0-9]{2}[a-z]?-[a-z0-9-]+\.spec\.md$/.test(r.path),'Invalid spec path');
  const dev=getRepo(reader,'git/ref/heads/dev');
  assert(dev.ref==='refs/heads/dev'&&dev.object?.type==='commit','Invalid dev ref');
  const pr=getRepo(reader,'pulls/'+r.pr);
  const current=validatePR(pr,{pr:String(r.pr),head:r.head,spec:r.spec,path:r.path},dev.object.sha);
  assert(equal(current,r),'Stale or changed revision');
  return {revision:current,pr};
}
function verifyTree(reader,r){
  const merge=commit(reader,r.merge);
  assert(merge.parents?.length===2&&merge.parents[0].sha===r.base&&merge.parents[1].sha===r.head,'Wrong merge parents');
  const comparison=getRepo(reader,'compare/'+r.spec+'...'+r.head);
  assert(comparison.merge_base_commit?.sha===r.spec&&['ahead','identical'].includes(comparison.status),'Spec is not ancestor');
  const maps=[r.base,r.head,r.spec].map(id=>blobMap(reader,commit(reader,id)));
  const merged=blobMap(reader,merge);
  for(const m of [maps[0],maps[1],merged]){
    for(const [p,id] of Object.entries(pins))assert(blob(m,p).sha===id,'Protected CI changed');
  }
  const spec=blob(maps[2],r.path);
  assert(Number.isSafeInteger(spec.size)&&spec.size>0&&spec.size<=100000,'Spec too large');
  assert(blob(maps[1],r.path).sha===spec.sha&&blob(merged,r.path).sha===spec.sha,'Approved spec changed');
}
function latest(reader,r){
  const data=getRepo(reader,'actions/workflows/'+workflowId+'/runs?event=pull_request&head_sha='+r.head+'&per_page=100');
  assert(Array.isArray(data.workflow_runs)&&data.total_count===data.workflow_runs.length&&data.total_count>0&&data.total_count<=100,'Incomplete run list');
  assert(data.workflow_runs.every(x=>positive(x.id))&&new Set(data.workflow_runs.map(x=>x.id)).size===data.total_count,'Ambiguous runs');
  const run=[...data.workflow_runs].sort((a,b)=>b.id-a.id)[0];
  assert(positive(run.run_attempt)&&run.status==='completed'&&run.conclusion==='success','Latest CI not successful');
  assert(run.workflow_id===workflowId&&run.path==='.github/workflows/ci.yml'&&run.event==='pull_request'&&run.repository?.id===repositoryId&&run.head_repository?.id===repositoryId&&run.head_sha===r.head,'Unexpected CI run');
  const j=getRepo(reader,'actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs?per_page=100');
  assert(Array.isArray(j.jobs)&&j.total_count===j.jobs.length&&j.jobs.length===3&&j.jobs.every(x=>positive(x.id))&&new Set(j.jobs.map(x=>x.id)).size===3,'Incomplete job evidence');
  return {run,jobs:j.jobs};
}
// Only accept the pinned checkout's first full git-log output, before any
// later step. Never accept an arbitrary later string printed by PR code.
export function verifyCheckoutLog(raw,expected) {
  assert(typeof raw==='string'&&raw.length<=8*1024*1024&&sha(expected),'Invalid checkout evidence');
  const lines=raw.split(/\r?\n/).map(x=>x.replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z /,''));
  const start=lines.indexOf('##[group]Run '+checkout);
  assert(start>=0&&start<250,'Pinned checkout start not found');
  const before=lines.slice(0,start);
  assert(!before.some(x=>x.startsWith('##[group]Run ')||x.includes('[command]/usr/bin/git log -1 --format=%H')),'Unexpected earlier step');
  const rest=lines.slice(start+1,start+600);
  const idx=rest.indexOf('[command]/usr/bin/git log -1 --format=%H');
  assert(idx>=0&&rest[idx+1]===expected&&!rest.slice(0,idx).some(x=>x.startsWith('##[group]Run ')),'Wrong tested merge checkout');
}
function verifyRun(reader,r,current,bundle) {
  const {run,jobs}=bundle;
  // Bind job provenance before retrieving logs, not after.
  assert(jobs.every(j=>j.run_id===run.id&&j.run_attempt===run.run_attempt&&j.head_sha===r.head&&j.status==='completed'&&j.conclusion==='success'),'Wrong job provenance');
  for(const name of ['Secret scan','Quality checks']){
    const j=jobs.find(x=>x.name===name);
    assert(j&&j.steps?.[1]?.name==='Run '+checkout&&j.steps[1].conclusion==='success','Missing pinned checkout step');
    verifyCheckoutLog(reader.log(j.id),r.merge);
  }
  assert(Array.isArray(run.pull_requests),'Missing run association metadata');
  // GitHub can return an empty pull_requests array even for a valid PR run.
  // Normalize ONLY after exact same-repo head/base/merge and both checkout
  // outputs are independently verified. Reject contradictory nonempty metadata.
  const assoc={number:r.pr,head:{sha:r.head,repo:{id:repositoryId}},base:{sha:r.base,ref:'dev',repo:{id:repositoryId}}};
  if(run.pull_requests.length){
    assert(run.pull_requests.some(p=>p.number===r.pr&&p.head?.sha===r.head&&p.base?.sha===r.base&&p.head?.repo?.id===repositoryId&&p.base?.repo?.id===repositoryId&&p.base.ref==='dev'),'Conflicting PR association');
  }
  assert(current.pr.head.repo.id===repositoryId&&current.pr.base.repo.id===repositoryId,'Unexpected repository');
  const normalized={...run,pull_requests:run.pull_requests.length?run.pull_requests:[assoc]};
  const compactRun={id:normalized.id,workflow_id:normalized.workflow_id,path:normalized.path,event:normalized.event,repository:{id:normalized.repository.id},head_repository:{id:normalized.head_repository.id},head_sha:normalized.head_sha,status:normalized.status,conclusion:normalized.conclusion,run_attempt:normalized.run_attempt,pull_requests:[assoc]};
  const compactJobs=jobs.map(j=>({name:j.name,head_sha:j.head_sha,run_id:j.run_id,run_attempt:j.run_attempt,status:j.status,conclusion:j.conclusion})).sort((a,b)=>a.name.localeCompare(b.name));
  validateCI([compactRun],compactJobs,r);
  return {runs:[compactRun],jobs:compactJobs};
}
const identity=b=>[b.run.id,b.run.run_attempt,...b.jobs.map(x=>x.id).sort((a,b)=>a-b)].join(':');

// No approval or review event is created here. Only current successful CI.
export function collectCI({reader=readOnlyGitHub(),revision,id,now}){
  owner(reader);
  const first=snapshot(reader,revision);
  verifyTree(reader,revision);
  const bundle=latest(reader,revision);
  const evidence=verifyRun(reader,revision,first,bundle);
  assert(equal(snapshot(reader,revision).revision,first.revision),'Revision changed during read');
  const second=latest(reader,revision);
  assert(identity(second)===identity(bundle),'CI changed during read');
  const rechecked=verifyRun(reader,revision,first,second);
  assert(JSON.stringify(rechecked)===JSON.stringify(evidence),'CI evidence changed');
  assert(equal(snapshot(reader,revision).revision,first.revision),'Revision changed after recheck');
  owner(reader);
  assert(typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&Number.isSafeInteger(now)&&now>=0,'Invalid event identity');
  return {id,type:'CI',now,revision:{...first.revision},...evidence,mergeVerified:true,protectedCI:true,complete:true};
}

// Native Codex comments are advisory only. Parse the exact known bot's summary
// metadata; never execute or persist the body or turn it into a structured PASS.
export function nativeReceipt({reader=readOnlyGitHub(),revision}){
  owner(reader);snapshot(reader,revision);
  const comments=getRepo(reader,'issues/'+revision.pr+'/comments?per_page=100');
  assert(Array.isArray(comments)&&comments.length<100,'Incomplete comment list');
  const summaries=comments.filter(c=>c.user?.id===botId&&c.user.login==='chatgpt-codex-connector[bot]'&&c.user.type==='Bot'&&typeof c.body==='string'&&c.body.length<=100000&&c.body.startsWith('<!-- codex-pull-request-review-summary -->'));
  assert(summaries.length===1,'Missing or ambiguous Codex summary');
  const c=summaries[0],m=c.body.match(/<!-- codex-review-state:v1 (\{[^\r\n]+\}) -->/g);
  assert(m?.length===1&&positive(c.id),'Invalid Codex metadata');
  const raw=m[0].slice('<!-- codex-review-state:v1 '.length,-' -->'.length);
  const s=JSON.parse(raw).code_review;
  assert(s?.commit_sha===revision.head&&s.status==='completed'&&typeof s.has_any_findings==='boolean'&&typeof s.has_unresolved_findings==='boolean'&&(!s.has_unresolved_findings||s.has_any_findings),'Stale or incomplete Codex review');
  snapshot(reader,revision);owner(reader);
  return {source:'native-advisory',commentId:c.id,head:revision.head,hasFindings:s.has_any_findings,hasUnresolved:s.has_unresolved_findings,structured:false};
}
