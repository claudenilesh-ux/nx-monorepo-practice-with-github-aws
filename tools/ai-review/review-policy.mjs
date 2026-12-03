import assert from 'node:assert/strict';
export const repositoryId=1470192577;
export const repository='claudenilesh-ux/nx-monorepo-practice-with-github-aws';
export const workflowId=439311611;
export const sha=s=>typeof s==='string' && /^[a-f0-9]{40}$/.test(s);
export function validateRequest({actor,triggeringActor,ref,event,pr,head,spec,path}) {
  assert(event==='workflow_dispatch' && ref==='refs/heads/main' && actor==='claudenilesh-ux' && triggeringActor===actor,'Unauthorized dispatch');
  assert(typeof pr==='string' && /^[1-9][0-9]{0,8}$/.test(pr) && sha(head) && sha(spec),'Invalid revision input');
  assert(typeof path==='string' && /^docs\/(context\/feature-specs|engineering)\/(?:[a-z0-9-]+\/)*[0-9]{2}[a-z]?-[a-z0-9-]+\.spec\.md$/.test(path),'Invalid specification path');
}
export function validatePR(pr,request,dev) {
  assert(pr.number===Number(request.pr) && pr.state==='open' && pr.draft===false && pr.mergeable===true,'PR unavailable or not mergeable');
  assert(pr.head?.repo?.id===repositoryId && pr.base?.repo?.id===repositoryId && pr.base.ref==='dev','Untrusted repository or target');
  assert(pr.head.sha===request.head && sha(dev) && pr.base.sha===dev && sha(pr.merge_commit_sha),'Stale head/base or missing merge revision');
  return {pr:pr.number,head:request.head,base:dev,merge:pr.merge_commit_sha,spec:request.spec,path:request.path};
}
export function validateCI(runs,jobs,revision) {
  assert(Array.isArray(runs) && runs.length>0 && runs.length<=100,'Missing or oversized CI run list');
  // Never fall back to an earlier successful run after a newer run failed.
  const run=[...runs].sort((a,b)=>b.id-a.id)[0];
  assert(Number.isSafeInteger(run.id) && run.workflow_id===workflowId && run.path==='.github/workflows/ci.yml' && run.event==='pull_request','Wrong CI workflow');
  assert(run.repository?.id===repositoryId && run.head_repository?.id===repositoryId && run.head_sha===revision.head,'Wrong CI repository/head');
  assert(run.status==='completed' && run.conclusion==='success' && Number.isSafeInteger(run.run_attempt) && run.run_attempt>0,'Latest CI is not successful');
  assert(run.pull_requests?.some(p=>p.number===revision.pr && p.head?.sha===revision.head && p.base?.sha===revision.base && p.base?.ref==='dev' && p.head?.repo?.id===repositoryId && p.base?.repo?.id===repositoryId),'CI does not cover current PR head/base');
  assert(Array.isArray(jobs) && jobs.length===3,'Missing or unexpected CI jobs');
  for(const name of ['Secret scan','Quality checks','Archloom CI gate']) {
    const matching=jobs.filter(j=>j.name===name);
    assert(matching.length===1 && matching[0].head_sha===revision.head && matching[0].run_id===run.id && matching[0].run_attempt===run.run_attempt && matching[0].status==='completed' && matching[0].conclusion==='success','CI job evidence invalid');
  }
  return {run:run.id,attempt:run.run_attempt};
}
export function validateBounds(specBytes,diffBytes) {
  assert(Number.isSafeInteger(specBytes) && specBytes>0 && specBytes<=100000 && Number.isSafeInteger(diffBytes) && diffBytes>0 && diffBytes<=250000,'Evidence exceeds allowed bounds');
}
