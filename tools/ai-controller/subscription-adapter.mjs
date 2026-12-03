import assert from 'node:assert/strict';
import {sha} from '../ai-review/review-policy.mjs';
import {MAX_MS,MAX_ROUNDS,nextAction} from './controller.mjs';

// Dormant planning adapter only. No shell, process, network, credentials,
// writes, executable arguments, provider SDK or activation switch.
export function prepareSubscriptionHandoff(state,{now,expectedRevision,expectedVersion,actualVersion,requestedProvider,additionalBudget}){
  assert(state&&expectedRevision&&Number.isSafeInteger(now)&&now>=0,'Invalid state or clock');
  assert(Number.isSafeInteger(expectedVersion)&&expectedVersion>=0&&expectedVersion===actualVersion,'Stale state version');
  const r=state.revision;
  assert(r&&Number.isSafeInteger(r.pr)&&r.pr>0&&['head','base','merge','spec'].every(k=>sha(r[k])),'Invalid revision');
  assert(new Set([r.head,r.base,r.merge]).size===3,'Impossible revision identity');
  assert(typeof r.path==='string'&&/^docs\/(context\/feature-specs|engineering)\/(?:[a-z0-9-]+\/)*[0-9]{2}[a-z]?-[a-z0-9-]+\.spec\.md$/.test(r.path),'Invalid specification path');
  assert(['pr','head','base','merge','spec','path'].every(k=>expectedRevision[k]===r[k]),'Stale revision');
  assert(Number.isSafeInteger(state.lastTime)&&state.lastTime>=0&&now>=state.lastTime,'Clock regression');
  assert(Number.isSafeInteger(state.round)&&state.round>=0&&state.round<=MAX_ROUNDS,'Invalid correction round');
  assert(Number.isSafeInteger(state.ci?.run)&&state.ci.run>0&&Number.isSafeInteger(state.ci?.attempt)&&state.ci.attempt>0,'Missing CI evidence');
  assert(additionalBudget===0,'Additional API spending prohibited');
  const decision=nextAction(state);
  let intent;
  if(requestedProvider==='claude-max-local'){
    assert(decision.action==='PREPARE_LOCAL_HANDOFF'&&state.status==='CORRECTION_AUTHORIZED','No approved correction');
    assert(Number.isSafeInteger(state.round)&&state.round>=1&&state.round<=MAX_ROUNDS,'Invalid correction round');
    assert(state.active&&typeof state.active.id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(state.active.id)&&Number.isSafeInteger(state.active.deadline)&&state.active.deadline>now&&state.active.deadline-state.lastTime<=MAX_MS,'Expired or invalid correction window');
    assert(typeof state.review==='string'&&/^[a-f0-9]{64}$/.test(state.review),'Missing review digest');
    intent='LOCAL_CORRECTION_HANDOFF';
  }else if(requestedProvider==='codex-native-github'){
    assert(decision.action==='REQUEST_HUMAN_REVIEW'&&state.status==='REVIEW_PENDING','No current review request');
    assert(state.active===null,'Unexpected active correction');
    intent='HUMAN_NATIVE_REVIEW_HANDOFF';
  }else throw new Error('Unsupported subscription route');
  // This descriptor is informational. It is not a launch token, approval,
  // execution lease, proof of authentication, or permission to publish.
  return Object.freeze({
    intent,provider:requestedProvider,pr:r.pr,head:r.head,base:r.base,merge:r.merge,spec:r.spec,specPath:r.path,
    stateVersion:expectedVersion,round:state.round,additionalBudget:0,
    deadline:requestedProvider==='claude-max-local'?state.active.deadline:null,
    authorizationId:requestedProvider==='claude-max-local'?state.active.id:null,
    reviewDigest:requestedProvider==='claude-max-local'?state.review:null,
    ciRun:state.ci?.run??null,ciAttempt:state.ci?.attempt??null,
    executionEnabled:false,publicationEnabled:false,mergeEnabled:false,apiFallbackEnabled:false,
    requiresIndependentEvidenceRecheck:true,requiresVerifiedSubscription:true,requiresIsolatedWorktree:true
  });
}

export function executeSubscriptionHandoff(){
  throw new Error('SUBSCRIPTION_EXECUTION_DISABLED: separate activation review required');
}
