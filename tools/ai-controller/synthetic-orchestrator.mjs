import assert from 'node:assert/strict';
import {nextAction, transition} from './controller.mjs';
import {collectCI} from './github-evidence.mjs';
import {ControllerStore} from './state-store.mjs';
import {prepareSubscriptionHandoff} from './subscription-adapter.mjs';
import {SignedSyntheticCoordinator} from './signed-synthetic-coordinator.mjs';
import {runSignedSyntheticLifecycle} from './signed-synthetic-lifecycle.mjs';
import {guardDockerTransport, runSyntheticDockerVerification} from './synthetic-docker-harness.mjs';
import {REVIEWED_IMAGE} from './isolated-runtime-policy.mjs';
import {repository, sha} from '../ai-review/review-policy.mjs';

// Synthetic-only composition. Owns no state machine and no store: every
// transition comes from the accepted reducer, stores and lifecycle. The two
// SQLite files are independent; nothing here is atomic across them, and no
// state is copied between them (the coordinator replays the reducer from
// evidence). No agent, publication, merge or acceptance entry point exists.

// Evidence reaching this module is never live: the CI reader and Docker
// transport are injected fixtures. Results must not be presented otherwise.
export const SOURCE=Object.freeze({
  operator:'SYNTHETIC_OPERATOR_INPUT',
  ci:'FIXTURE_READER_CHECKED_BY_GITHUB_EVIDENCE_CONTRACT',
  review:'STRUCTURED_FIXTURE_REVIEW',
  grant:'SIGNED_SYNTHETIC_AUTHORIZATION',
  process:'ACTUAL_SYNTHETIC_PROCESS',
  docker:'FIXTURE_DOCKER_TRANSPORT'
});
const NOT_EVIDENCED=Object.freeze({independentGitHubEvidence:false,actualDockerEvidence:false,developerAcceptance:'NOT_RECORDED'});
const syntheticPath=p=>typeof p==='string'&&/^tools\/synthetic\/[A-Za-z0-9_-]{1,80}\.test\.mjs$/.test(p);
const step=(component,source,from,to,detail={})=>Object.freeze({component,source,from,to,...detail});
const result=(fields,audit)=>Object.freeze({...fields,audit:Object.freeze([...audit]),evidence:NOT_EVIDENCED});
// A fixture reader is mandatory, so the live GitHub default is unreachable.
const requireReader=r=>assert(typeof r?.get==='function'&&typeof r?.log==='function','Fixture reader required');
const sameCI=(a,b)=>a?.run===b?.run&&a?.attempt===b?.attempt;
// Read only after collectCI proved this blob unchanged in spec, head and merge.
function specBlobOf(reader,r){
  const prefix='repos/'+repository+'/';
  const commit=reader.get(prefix+'git/commits/'+r.spec);
  const tree=reader.get(prefix+'git/trees/'+commit.tree.sha+'?recursive=1');
  const blob=tree.tree.find(x=>x.path===r.path)?.sha;
  assert(sha(blob),'Missing specification blob');
  return blob;
}
const handoff=(state,version,provider)=>prepareSubscriptionHandoff(state,{now:Date.now(),expectedRevision:state.revision,expectedVersion:version,actualVersion:version,requestedProvider:provider,additionalBudget:0});

// Phase 1: initialize, validate CI, apply one structured review.
// `review` is {revision, ci:{run,attempt}, result}: its identity is claimed by
// the evidence and checked by the reducer, never filled in from stored state.
// The review outcome is NOT persisted in ControllerStore, which has no review
// ingestion. Only CORRECTION_REQUIRED becomes durable, in the coordinator.
export function evaluateSyntheticReview({store,coordinator,reader,input,review}){
  assert(store instanceof ControllerStore&&coordinator instanceof SignedSyntheticCoordinator,'Accepted synthetic stores required');
  requireReader(reader);
  assert(Array.isArray(input?.allowedPaths)&&input.allowedPaths.every(syntheticPath),'Synthetic scope only');
  const initial=store.initialize(input),pr=initial.state.revision.pr;
  const audit=[step('ControllerStore.initialize',SOURCE.operator,null,initial.state.status,{store:'controller',version:initial.version})];
  let synced;
  try{synced=store.syncCI(pr,initial.version,{id:'synthetic-ci',reader});}
  catch(error){
    if(error.message!=='EVIDENCE_REFRESH_FAILED')throw error;
    const failed=store.read(pr);
    audit.push(step('ControllerStore.syncCI',SOURCE.ci,initial.state.status,failed.state.status,{store:'controller',version:failed.version,reason:failed.state.reason}));
    return result({status:failed.state.status,reason:failed.state.reason,pr},audit);
  }
  audit.push(step('ControllerStore.syncCI',SOURCE.ci,initial.state.status,synced.state.status,{store:'controller',version:synced.version,ciRun:synced.state.ci?.run??null,ciAttempt:synced.state.ci?.attempt??null}));
  if(synced.state.status!=='REVIEW_PENDING')return result({status:synced.state.status,reason:synced.state.reason,pr},audit);
  const reviewHandoff=handoff(synced.state,synced.version,'codex-native-github');
  const reviewEvent={id:'synthetic-review',type:'REVIEW',now:Date.now(),revision:review?.revision,ci:review?.ci,source:'structured',independentlyVerified:true,result:review?.result};
  const reviewed=transition(synced.state,reviewEvent);
  audit.push(step('controller.transition',SOURCE.review,synced.state.status,reviewed.status,{store:'none',reason:reviewed.reason}));
  const base={status:reviewed.status,reason:reviewed.reason,pr,revision:reviewed.revision,ci:reviewed.ci,reviewDigest:reviewed.review,next:nextAction(reviewed),handoff:reviewHandoff};
  if(reviewed.status!=='CORRECTION_REQUIRED')return result(base,audit);
  // Fresh CI collection; the coordinator's reducer rejects it if the run or
  // attempt no longer matches what the review claims.
  const ciEvent=collectCI({reader,revision:synced.state.revision,id:'synthetic-ci',now:synced.state.lastTime});
  const specBlob=specBlobOf(reader,synced.state.revision);
  const unit=coordinator.initializeSynthetic({input,ciEvent,reviewEvent,specBlob});
  audit.push(step('SignedSyntheticCoordinator.initializeSynthetic',SOURCE.review,null,unit.state.status,{store:'coordinator',version:unit.version}));
  const s=unit.state;
  // Public identifiers an external signer must bind. Not an authorization.
  const grantBindings=Object.freeze({pr,head:s.revision.head,base:s.revision.base,merge:s.revision.merge,spec:s.revision.spec,specPath:s.revision.path,specBlob,ciRun:s.ci.run,ciAttempt:s.ci.attempt,reviewDigest:s.review,stateVersion:unit.version,round:s.round+1,paths:Object.freeze([...s.allowedPaths]),issuedNotBefore:s.lastTime});
  return result({...base,reviewDigest:s.review,grantBindings},audit);
}

// Phase 2: verify the Docker harness composition against a fixture transport,
// recheck evidence, then run one signed correction through the fixed lifecycle.
// The fixture runtime check is a preflight; it is not bound to the grant.
export async function runSyntheticCorrection({coordinator,reader,pr,grant,signature,dockerFixture,mode='exit',timeoutMs=2000}){
  assert(coordinator instanceof SignedSyntheticCoordinator,'Synthetic coordinator required');
  requireReader(reader);
  const unit=coordinator.read(pr),audit=[];
  const stop=(outcome,persisted=coordinator.read(pr))=>result({outcome,status:persisted.state.status,pr,leaseStatus:persisted.lease?.status??null,next:nextAction(persisted.state)},audit);
  if(unit.lease)return stop('REFUSED_EXISTING_LEASE',unit);
  if(!grant||!signature)return stop('AUTHORIZATION_MISSING',unit);
  const from=unit.state.status;
  let runtime;
  try{
    assert(typeof dockerFixture==='function','Fixture transport required');
    runtime=await runSyntheticDockerVerification({transport:guardDockerTransport(dockerFixture),image:REVIEWED_IMAGE.localIds[0],mode:'probe',reviewedLocalImage:true});
  }catch(error){
    audit.push(step('synthetic-docker-harness',SOURCE.docker,from,from,{diagnosticCode:error.code??'NOT_RUN',cleanupConfirmed:error.evidence?.cleanup.confirmed??false}));
    return stop('RUNTIME_FIXTURE_FAILED');
  }
  audit.push(step('synthetic-docker-harness',SOURCE.docker,from,from,{diagnosticCode:runtime.diagnosticCode,cleanupConfirmed:runtime.cleanupConfirmed}));
  // Rechecked last, to narrow the window before the grant is consumed.
  try{
    const current=collectCI({reader,revision:unit.state.revision,id:'synthetic-recheck',now:Date.now()});
    const run=current.runs[0];
    assert(sameCI({run:run.id,attempt:run.run_attempt},unit.state.ci)&&specBlobOf(reader,unit.state.revision)===unit.specBlob,'Stale evidence');
  }catch{
    audit.push(step('github-evidence.collectCI',SOURCE.ci,from,from,{rejected:true}));
    return stop('EVIDENCE_REJECTED');
  }
  audit.push(step('github-evidence.collectCI',SOURCE.ci,from,from,{rejected:false}));
  let execution;
  try{execution=await runSignedSyntheticLifecycle(coordinator,grant,signature,{mode,timeoutMs});}
  catch{execution=null;}
  const after=coordinator.read(pr);
  // Persisted truth decides. Another grant's lease is never this run's result.
  if(!after.lease||after.lease.nonce!==grant.nonce){
    audit.push(step('SignedSyntheticCoordinator.reserveSigned',SOURCE.grant,from,after.state.status,{rejected:true}));
    return stop('AUTHORIZATION_REJECTED',after);
  }
  audit.push(step('SignedSyntheticCoordinator.reserveSigned',SOURCE.grant,from,'CORRECTION_AUTHORIZED',{store:'coordinator'}));
  audit.push(step('signed-synthetic-lifecycle',SOURCE.process,'CORRECTION_AUTHORIZED',after.state.status,{store:'coordinator',version:after.version,leaseStatus:after.lease.status}));
  if(execution?.status!=='FINISHED'||after.lease.status!=='FINISHED')return stop(after.lease.status==='QUARANTINED'?'QUARANTINED':'UNCERTAIN',after);
  // Success leaves the unit CORRECTION_AUTHORIZED: nothing is published.
  return result({outcome:'SYNTHETIC_EXECUTION_FINISHED',status:after.state.status,pr,leaseStatus:after.lease.status,next:nextAction(after.state),handoff:handoff(after.state,after.version,'claude-max-local'),runtime:Object.freeze({source:SOURCE.docker,verified:runtime.verified,cleanupConfirmed:runtime.cleanupConfirmed})},audit);
}
