import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {validateRequest,validatePR,validateCI,validateBounds,repository,workflowId} from './review-policy.mjs';
const e=process.env;
const request={actor:e.GITHUB_ACTOR,triggeringActor:e.GITHUB_TRIGGERING_ACTOR,ref:e.GITHUB_REF,event:e.GITHUB_EVENT_NAME,pr:e.PR,head:e.HEAD_SHA,spec:e.SPEC_SHA,path:e.SPEC_PATH};
validateRequest(request);
assert(e.GITHUB_REPOSITORY===repository,'Unexpected repository');
const api=path=>JSON.parse(execFileSync('gh',['api',`repos/${repository}/${path}`],{encoding:'utf8',maxBuffer:8*1024*1024}));
const git=(...args)=>execFileSync('git',args,{maxBuffer:8*1024*1024});
const getRevision=()=>validatePR(api(`pulls/${request.pr}`),request,api('git/ref/heads/dev').object.sha);
const revision=getRevision();
const getCI=()=>{
  const data=api(`actions/workflows/${workflowId}/runs?event=pull_request&head_sha=${revision.head}&per_page=100`);
  assert(data.total_count===data.workflow_runs.length && data.total_count<=100,'Incomplete CI run list');
  const newest=[...data.workflow_runs].sort((a,b)=>b.id-a.id)[0];
  assert(newest && Number.isSafeInteger(newest.id),'No CI evidence');
  const result=api(`actions/runs/${newest.id}/attempts/${newest.run_attempt}/jobs?per_page=100`);
  assert(result.total_count===result.jobs.length,'Incomplete job evidence');
  return validateCI(data.workflow_runs,result.jobs,revision);
};
const ci=getCI();
if(process.argv[2]==='--recheck') {
  const prior=JSON.parse(readFileSync('review-input/metadata.json','utf8'));
  assert.deepEqual(prior,{...revision,ci},'PR or CI evidence changed during review');
  console.log('Exact revision and CI evidence still current.');
  process.exit(0);
}
// Fetch only commit objects; never checkout or run PR code.
git('fetch','--no-tags','origin',revision.base,revision.head,revision.spec,revision.merge);
git('merge-base','--is-ancestor',revision.spec,revision.head);
assert(git('rev-list','--parents','-n','1',revision.merge).toString().trim()===`${revision.merge} ${revision.base} ${revision.head}`,'Unexpected synthetic merge parents');
// Pin CI definition and verification script to accepted Unit 01 blobs, for both base and tested merge.
for(const [path,blob] of [['.github/workflows/ci.yml','15753046934628cb3f05af7ed9cfa983272c151c'],['tools/ci/verify.sh','c640de6ee6c42ba522f39490e812324f09a7fafe']]) {
  for(const commit of [revision.base,revision.head,revision.merge])assert(git('rev-parse',`${commit}:${path}`).toString().trim()===blob,'Protected CI changed; human review required');
}
const spec=git('show',`${revision.spec}:${revision.path}`);
assert(spec.equals(git('show',`${revision.head}:${revision.path}`)),'Approved specification changed');
const diff=git('diff','--no-ext-diff','--no-textconv',revision.base,revision.merge);
validateBounds(spec.length,diff.length);
mkdirSync('review-input',{recursive:true});
writeFileSync('review-input/approved-spec.md',spec);
writeFileSync('review-input/changes.diff',diff);
writeFileSync('review-input/metadata.json',JSON.stringify({...revision,ci},null,2));
// Actual base policy text is data, not executable instructions.
for(const path of ['AGENTS.md','docs/context/architecture.md','docs/context/code-standards.md','docs/context/ai-workflow-rules.md']) {
  const bytes=git('show',`${revision.base}:${path}`);
  assert(bytes.length<=100000,'Base context too large');
  writeFileSync('review-input/'+path.split('/').at(-1),bytes);
}
assert.deepEqual(getRevision(),revision,'PR changed during preparation');
assert.deepEqual(getCI(),ci,'CI changed during preparation');
console.log('Revision-bound CI preflight passed.');
