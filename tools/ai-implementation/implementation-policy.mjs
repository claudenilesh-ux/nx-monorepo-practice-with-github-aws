import assert from 'node:assert/strict';
export const repository='claudenilesh-ux/nx-monorepo-practice-with-github-aws';
export const repositoryId=1470192577;
const sha=s=>typeof s==='string' && /^[a-f0-9]{40}$/.test(s);
export function validateRequest(r) {
  assert(r.repository===repository && r.repositoryId===String(repositoryId),'Unexpected repository');
  assert(r.event==='workflow_dispatch' && r.ref==='refs/heads/main' && r.actor==='claudenilesh-ux' && r.triggeringActor===r.actor,'Unauthorized dispatch');
  assert(typeof r.branch==='string' && /^feature\/[a-z0-9][a-z0-9-]{0,79}$/.test(r.branch),'Unapproved branch namespace');
  assert(sha(r.head) && sha(r.base) && sha(r.spec),'Exact commit IDs required');
  assert(typeof r.path==='string' && /^docs\/context\/feature-specs\/(?:[a-z0-9-]+\/)*[0-9]{2}[a-z]?-[a-z0-9-]+\.spec\.md$/.test(r.path),'Invalid spec path');
  assert(r.head!==r.base,'Feature branch must be independently prepared');
  return r;
}
export function validateRefs(r,dev,feature) {
  assert(dev?.ref==='refs/heads/dev' && dev.object?.type==='commit' && dev.object.sha===r.base,'Stale dev baseline');
  assert(feature?.ref==='refs/heads/'+r.branch && feature.object?.type==='commit' && feature.object.sha===r.head,'Stale implementation branch');
}
export function validatePreparedBranch({baseAncestor,specAncestor,specUnchanged,specBytes,changes}) {
  assert(baseAncestor===true && specAncestor===true,'Revision ancestry mismatch');
  assert(specUnchanged===true && Number.isSafeInteger(specBytes) && specBytes>0 && specBytes<=100000,'Approved spec missing, changed or oversized');
  // Initial pilot only: a developer-prepared feature branch contains exactly its approved spec.
  assert(Array.isArray(changes) && changes.length===1 && changes[0].status==='A' && changes[0].path===changes[0].approvedPath,'Feature branch must contain only the new approved spec');
}
export function assertActivationDisabled() { throw new Error('CLAUDE_EXECUTION_DISABLED: separate activation and publication policy approval required'); }
