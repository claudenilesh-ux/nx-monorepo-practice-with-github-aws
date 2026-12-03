import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sha, validateCI, validatePR, validateRequest} from '../ai-review/review-policy.mjs';
import {validateReview} from '../ai-review/validate-review.mjs';
export const MAX_ROUNDS=3, MAX_MS=30*60*1000;
// Canonical JSON for normalized events: key ordering does not change replay identity.
const canonical=x=>{
  if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);
  if(typeof x==='number'){assert(Number.isFinite(x));return JSON.stringify(x);}
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  assert(x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x)));
  return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
};
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const safePath=p=>typeof p==='string' && p.length<=500 && /^(apps|libs|tools)\/[A-Za-z0-9_./-]+$/.test(p) && !p.split('/').some(s=>!s||s==='.'||s==='..'||s.startsWith('.')) && !/(?:^|\/)(?:generated|node_modules|dist|prisma|migrations|auth|guards|config)(?:\/|\.|$)/i.test(p) && !/(?:secret|credential|token|password|lockfile|package(?:-lock)?\.json|\.env|project\.json|tsconfig|jest\.config|eslint)/i.test(p) && !p.startsWith('tools/ai-') && !p.startsWith('tools/ci/');
const revisionKeys=['pr','head','base','merge','spec','path'];
const same=(a,b)=>revisionKeys.every(k=>a?.[k]===b?.[k]);
const stop=(s,reason)=>({...s,status:'BLOCKED',reason,active:null});
export function createState({request,pr,dev,allowedPaths,now}) {
  validateRequest(request);
  const revision=validatePR(pr,request,dev);
  assert(Array.isArray(allowedPaths)&&allowedPaths.length>0&&allowedPaths.length<=40&&new Set(allowedPaths).size===allowedPaths.length&&allowedPaths.every(safePath),'Unsafe scope');
  assert(Number.isSafeInteger(now)&&now>=0&&now<=Number.MAX_SAFE_INTEGER-MAX_MS,'Invalid time');
  return {revision,allowedPaths:[...allowedPaths].sort(),status:'CI_PENDING',round:0,active:null,ci:null,review:null,seen:[],revisions:[revision.head],merges:[revision.merge],lastTime:now,reason:null};
}
// Pure reducer. Inputs must come from a future trusted adapter, not PR text.
// No network, storage, process execution, publication or agent calls.
export function transition(state,event) {
  assert(state,'Missing state');
  if(['BLOCKED','ACCEPTED'].includes(state.status))return state;
  let fingerprint;
  try {
    assert(event && typeof event.id==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(event.id),'Invalid event');
    fingerprint=hash(event);
  } catch {return stop(state,'INVALID_EVENT');}
  const previous=state.seen.find(x=>x.id===event.id);
  if(previous) return previous.hash===fingerprint?state:stop(state,'EVENT_ID_COLLISION');
  if(state.seen.length>=100)return stop(state,'EVENT_LIMIT');
  let s={...state,seen:[...state.seen,{id:event.id,hash:fingerprint}]};
  try {
    assert(Number.isSafeInteger(event.now)&&event.now>=s.lastTime&&event.now<=Number.MAX_SAFE_INTEGER-MAX_MS,'Invalid clock');
    s.lastTime=event.now;
    if(s.active&&event.now>=s.active.deadline)return stop(s,'TIMEOUT');
    assert(same(event.revision,s.revision),'Stale revision');
    if(event.type==='TICK')return s;
    if(event.type==='CI') {
      assert(s.status==='CI_PENDING'||s.status==='REVIEW_PENDING'||s.status==='READY_FOR_ACCEPTANCE','Unexpected CI');
      // Adapter must independently establish merge parents, protected CI blobs,
      // and complete latest run list. Reducer verifies supplied normalized evidence.
      assert(event.mergeVerified===true && event.protectedCI===true && event.complete===true,'Incomplete CI evidence');
      const ci=validateCI(event.runs,event.jobs,s.revision);
      if(s.ci)assert(ci.run>s.ci.run||(ci.run===s.ci.run&&ci.attempt>=s.ci.attempt),'Older CI evidence');
      return {...s,ci,status:'REVIEW_PENDING',review:null};
    }
    if(event.type==='REVIEW') {
      assert(s.status==='REVIEW_PENDING'&&s.ci&&event.ci?.run===s.ci.run&&event.ci?.attempt===s.ci.attempt,'Review not tied to CI');
      assert(event.source==='structured'&&event.independentlyVerified===true,'Native receipt alone is insufficient');
      const r=validateReview(event.result);
      if(r.unverified.length||r.verdict==='PARTIAL'||r.verdict==='BLOCKED'||r.findings.some(f=>f.severity==='blocker'))return stop(s,'INCOMPLETE_OR_BLOCKING_REVIEW');
      const required=r.findings.filter(f=>f.severity==='required');
      if(required.some(f=>!s.allowedPaths.includes(f.path)))return stop(s,'OUT_OF_SCOPE_FINDING');
      if(r.verdict==='PASS')return {...s,status:'READY_FOR_ACCEPTANCE',review:hash({revision:s.revision,ci:s.ci,eventId:event.id,result:r})};
      assert(r.verdict==='FAIL'&&required.length>0,'No actionable finding');
      if(s.round>=MAX_ROUNDS)return stop(s,'CORRECTION_LIMIT');
      return {...s,status:'CORRECTION_REQUIRED',review:hash({revision:s.revision,ci:s.ci,eventId:event.id,result:r})};
    }
    if(event.type==='AUTHORIZE_CORRECTION') {
      assert(s.status==='CORRECTION_REQUIRED'&&!s.active&&s.round<MAX_ROUNDS,'Correction unavailable');
      assert(event.actor==='claudenilesh-ux'&&event.approved===true&&event.review===s.review&&event.maxCost===0&&event.mode==='subscription-local','Authorization missing');
      return {...s,status:'CORRECTION_AUTHORIZED',round:s.round+1,active:{id:event.id,deadline:event.now+MAX_MS}};
    }
    if(event.type==='CORRECTION_PUBLISHED') {
      assert(s.status==='CORRECTION_AUTHORIZED'&&s.active?.id===event.authorization,'No active correction');
      assert(event.actor==='claudenilesh-ux'&&event.publicationApproved===true,'Publication not approved');
      const n=event.nextRevision;
      assert(n&&sha(n.head)&&sha(n.merge)&&!s.revisions.includes(n.head)&&!s.merges.includes(n.merge)&&n.head!==n.base&&n.head!==n.merge&&n.merge!==n.base&&['pr','base','spec','path'].every(k=>n[k]===s.revision[k]),'Revision changed outside scope');
      assert(event.specUnchanged===true&&event.diffVerified===true&&Array.isArray(event.paths)&&event.paths.length>0&&event.paths.length<=s.allowedPaths.length&&new Set(event.paths).size===event.paths.length&&event.paths.every(p=>s.allowedPaths.includes(p)),'Unsafe correction diff');
      return {...s,revision:Object.fromEntries(revisionKeys.map(k=>[k,n[k]])),status:'CI_PENDING',active:null,ci:null,review:null,revisions:[...s.revisions,n.head],merges:[...s.merges,n.merge]};
    }
    if(event.type==='ACCEPT') {
      assert(s.status==='READY_FOR_ACCEPTANCE'&&event.actor==='claudenilesh-ux'&&event.approved===true&&event.review===s.review&&event.ci?.run===s.ci.run&&event.ci?.attempt===s.ci.attempt&&event.currentEvidenceVerified===true,'Acceptance not authorized');
      return {...s,status:'ACCEPTED'};
    }
    return stop(s,'UNKNOWN_EVENT');
  } catch {return stop(s,'INVALID_EVIDENCE_OR_TRANSITION');}
}
export function nextAction(s) {
  return {state:s.status,action:({CI_PENDING:'VERIFY_CI',REVIEW_PENDING:'REQUEST_HUMAN_REVIEW',CORRECTION_REQUIRED:'REQUEST_CORRECTION_APPROVAL',CORRECTION_AUTHORIZED:'PREPARE_LOCAL_HANDOFF',READY_FOR_ACCEPTANCE:'REQUEST_DEVELOPER_ACCEPTANCE',ACCEPTED:'STOP',BLOCKED:'STOP'})[s.status]??'STOP',agentExecution:false,publish:false,merge:false,paidApi:false};
}
