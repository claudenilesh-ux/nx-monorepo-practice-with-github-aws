import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {nextAction, transition} from './controller.mjs';
import {collectCI} from './github-evidence.mjs';
import {ControllerStore} from './state-store.mjs';
import {prepareSubscriptionHandoff} from './subscription-adapter.mjs';
import {SignedSyntheticCoordinator} from './signed-synthetic-coordinator.mjs';
import {runSignedSyntheticLifecycle} from './signed-synthetic-lifecycle.mjs';
import {guardDockerTransport, localDockerTransport, runSyntheticDockerVerification} from './synthetic-docker-harness.mjs';
import {REVIEWED_IMAGE} from './isolated-runtime-policy.mjs';
import {repository, sha} from '../ai-review/review-policy.mjs';

// Synthetic-only composition. Owns no state machine and no store: every
// transition comes from the accepted reducer, stores and lifecycle. The two
// SQLite files are independent; nothing here is atomic across them, and no
// state is copied between them (the coordinator replays the reducer from
// evidence). No agent, publication, merge or acceptance entry point exists.

// CI evidence and review content reaching this module are always fixtures.
// The Docker preflight is a fixture unless the caller names the local daemon
// (`localDocker`); only then is it reported as actual local Docker evidence.
// Results must not be presented otherwise.
export const SOURCE=Object.freeze({
  operator:'SYNTHETIC_OPERATOR_INPUT',
  ci:'FIXTURE_READER_CHECKED_BY_GITHUB_EVIDENCE_CONTRACT',
  review:'STRUCTURED_FIXTURE_REVIEW',
  grant:'SIGNED_SYNTHETIC_AUTHORIZATION',
  process:'ACTUAL_SYNTHETIC_PROCESS',
  docker:'FIXTURE_DOCKER_TRANSPORT',
  localDocker:'ACTUAL_LOCAL_DOCKER_PREFLIGHT'
});
const NOT_EVIDENCED=Object.freeze({independentGitHubEvidence:false,actualDockerEvidence:false,developerAcceptance:'NOT_RECORDED'});
const syntheticPath=p=>typeof p==='string'&&/^tools\/synthetic\/[A-Za-z0-9_-]{1,80}\.test\.mjs$/.test(p);
const step=(component,source,from,to,detail={})=>Object.freeze({component,source,from,to,...detail});
const result=(fields,audit,actualDockerEvidence=false)=>Object.freeze({...fields,audit:Object.freeze([...audit]),evidence:actualDockerEvidence?Object.freeze({...NOT_EVIDENCED,actualDockerEvidence:true}):NOT_EVIDENCED});
// Where the reported status lives. TRANSIENT exists only in the returned
// result: after a restart the stores do not show it.
const DURABLE_CONTROLLER=Object.freeze({class:'DURABLE',store:'controller'}),DURABLE_COORDINATOR=Object.freeze({class:'DURABLE',store:'coordinator'}),TRANSIENT=Object.freeze({class:'TRANSIENT',store:'none'});
// The two stores cannot be reconciled here: nothing is re-initialized, copied
// or deleted. An operator must inspect both databases.
const reconcile=()=>Error('MANUAL_RECONCILIATION_REQUIRED');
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
  let initial;
  try{initial=store.initialize(input);}
  catch(error){
    let exists=true;try{store.read(input?.pr?.number);}catch{exists=false;}
    throw exists?reconcile():error;
  }
  const pr=initial.state.revision.pr;
  const audit=[step('ControllerStore.initialize',SOURCE.operator,null,initial.state.status,{store:'controller',version:initial.version})];
  let synced;
  try{synced=store.syncCI(pr,initial.version,{id:'synthetic-ci',reader});}
  catch(error){
    if(error.message!=='EVIDENCE_REFRESH_FAILED')throw error;
    const failed=store.read(pr);
    audit.push(step('ControllerStore.syncCI',SOURCE.ci,initial.state.status,failed.state.status,{store:'controller',version:failed.version,reason:failed.state.reason}));
    return result({status:failed.state.status,reason:failed.state.reason,pr,durability:DURABLE_CONTROLLER},audit);
  }
  audit.push(step('ControllerStore.syncCI',SOURCE.ci,initial.state.status,synced.state.status,{store:'controller',version:synced.version,ciRun:synced.state.ci?.run??null,ciAttempt:synced.state.ci?.attempt??null}));
  if(synced.state.status!=='REVIEW_PENDING')return result({status:synced.state.status,reason:synced.state.reason,pr,durability:DURABLE_CONTROLLER},audit);
  const reviewHandoff=handoff(synced.state,synced.version,'codex-native-github');
  const reviewEvent={id:'synthetic-review',type:'REVIEW',now:Date.now(),revision:review?.revision,ci:review?.ci,source:'structured',independentlyVerified:true,result:review?.result};
  const reviewed=transition(synced.state,reviewEvent);
  audit.push(step('controller.transition',SOURCE.review,synced.state.status,reviewed.status,{store:'none',reason:reviewed.reason}));
  const base={status:reviewed.status,reason:reviewed.reason,pr,revision:reviewed.revision,ci:reviewed.ci,reviewDigest:reviewed.review,next:nextAction(reviewed),handoff:reviewHandoff};
  if(reviewed.status!=='CORRECTION_REQUIRED')return result({...base,durability:TRANSIENT},audit);
  // Fresh CI collection; the coordinator's reducer rejects it if the run or
  // attempt no longer matches what the review claims.
  const ciEvent=collectCI({reader,revision:synced.state.revision,id:'synthetic-ci',now:synced.state.lastTime});
  const specBlob=specBlobOf(reader,synced.state.revision);
  let unit;
  try{unit=coordinator.initializeSynthetic({input,ciEvent,reviewEvent,specBlob});}
  catch(error){
    let exists=true;try{coordinator.read(pr);}catch(e){exists=!/^Missing or corrupt state$/.test(e.message);}
    throw exists?reconcile():error;
  }
  audit.push(step('SignedSyntheticCoordinator.initializeSynthetic',SOURCE.review,null,unit.state.status,{store:'coordinator',version:unit.version}));
  const s=unit.state;
  // Public identifiers an external signer must bind. Not an authorization.
  const grantBindings=Object.freeze({pr,head:s.revision.head,base:s.revision.base,merge:s.revision.merge,spec:s.revision.spec,specPath:s.revision.path,specBlob,ciRun:s.ci.run,ciAttempt:s.ci.attempt,reviewDigest:s.review,stateVersion:unit.version,round:s.round+1,paths:Object.freeze([...s.allowedPaths]),issuedNotBefore:s.lastTime});
  return result({...base,reviewDigest:s.review,grantBindings,durability:DURABLE_COORDINATOR},audit);
}

// Phase 2: verify the Docker harness composition, recheck evidence, then run
// one signed correction through the fixed lifecycle.
//
// Two executions happen here and only one is authorized by the grant:
//   preflight            fixed isolation probe container. Independent of the
//                        grant: it runs before any signature is verified or
//                        lease reserved, and no grant field selects it.
//   authorizedExecution  the fixed Node child process of the signed lifecycle.
// Docker source: `dockerFixture` (fake daemon, fixture evidence) or
// `localDocker:{binary,socket}` (reviewed local daemon, actual evidence).
// Each call builds its own guarded transport.
//
// `status` and `leaseStatus` describe the persisted unit, which another
// invocation may own. `invocation` and `leaseOwnership` describe this call.
export async function runSyntheticCorrection({coordinator,reader,pr,grant,signature,dockerFixture,localDocker,mode='exit',timeoutMs=2000}){
  assert(coordinator instanceof SignedSyntheticCoordinator,'Synthetic coordinator required');
  requireReader(reader);
  const id=randomUUID(),unit=coordinator.read(pr),audit=[],real=localDocker!==undefined,dockerSource=real?SOURCE.localDocker:SOURCE.docker;
  const mine={id,reservation:'NOT_ATTEMPTED',startObserved:false,exitObserved:false,execution:'NOT_STARTED'};
  let preflight=null;
  const fields=(outcome,persisted)=>({outcome,status:persisted.state.status,durability:DURABLE_COORDINATOR,pr,leaseStatus:persisted.lease?.status??null,
    leaseOwnership:!persisted.lease?'NONE':mine.reservation==='ACQUIRED'&&persisted.lease.owner===id?'THIS_INVOCATION':'OTHER_INVOCATION',
    invocation:Object.freeze({...mine}),next:nextAction(persisted.state),...(preflight?{preflight}:{})});
  const stop=(outcome,persisted=coordinator.read(pr))=>result(fields(outcome,persisted),audit,preflight?.actual===true&&preflight.verified);
  if(unit.lease)return stop('REFUSED_EXISTING_LEASE',unit);
  if(!grant||!signature)return stop('AUTHORIZATION_MISSING',unit);
  // The unit that is read, rechecked and reported must be the unit the signed
  // grant names; the lifecycle reserves by grant.pr.
  if(grant.pr!==pr)return stop('AUTHORIZATION_PR_MISMATCH',unit);
  const from=unit.state.status;
  // Bound by this call's own bookkeeping, not by a signature.
  const probe=(e,verified,diagnosticCode)=>Object.freeze({source:dockerSource,actual:real,grantAuthorized:false,boundTo:Object.freeze({pr,head:unit.state.revision.head,invocation:id}),
    verified,diagnosticCode,imageId:REVIEWED_IMAGE.localIds[0],containerName:e?.name??null,containerId:e?.containerId??null,exitCode:e?.exitCode??null,
    cleanupConfirmed:e?.cleanup.confirmed??false,manualReconciliationRequired:e?.cleanup.attempted===true&&e.cleanup.confirmed!==true});
  let runtime;
  try{
    assert((typeof dockerFixture==='function')!==real,'One Docker transport source required');
    runtime=await runSyntheticDockerVerification({transport:real?localDockerTransport(localDocker):guardDockerTransport(dockerFixture),image:REVIEWED_IMAGE.localIds[0],mode:'probe',reviewedLocalImage:true});
  }catch(error){
    // Only harness errors carry evidence and a fixed diagnostic code.
    preflight=probe(error.evidence,false,error.evidence?error.code:'NOT_RUN');
    audit.push(step('synthetic-docker-harness',dockerSource,from,from,{diagnosticCode:preflight.diagnosticCode,cleanupConfirmed:preflight.cleanupConfirmed,grantAuthorized:false}));
    return stop(real?'RUNTIME_VERIFICATION_FAILED':'RUNTIME_FIXTURE_FAILED');
  }
  preflight=probe(runtime,true,runtime.diagnosticCode);
  audit.push(step('synthetic-docker-harness',dockerSource,from,from,{diagnosticCode:runtime.diagnosticCode,cleanupConfirmed:runtime.cleanupConfirmed,grantAuthorized:false}));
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
  let execution=null,seen=null;
  try{execution=await runSignedSyntheticLifecycle(coordinator,grant,signature,{mode,timeoutMs,owner:id});seen=execution.invocation;}
  catch(error){seen=error?.invocation??null;}
  const after=coordinator.read(pr);
  // Only the lifecycle call made here can say this invocation reserved. A
  // persisted lease with the same nonce may be another invocation's.
  if(seen?.owner!==id||seen.reserved!==true){
    mine.reservation='REJECTED';
    audit.push(step('SignedSyntheticCoordinator.reserveSigned',SOURCE.grant,from,from,{rejected:true,invocation:id}));
    return stop('AUTHORIZATION_REJECTED',after);
  }
  Object.assign(mine,{reservation:'ACQUIRED',startObserved:seen.startObserved,exitObserved:seen.exitObserved,execution:'UNCERTAIN'});
  audit.push(step('SignedSyntheticCoordinator.reserveSigned',SOURCE.grant,from,'CORRECTION_AUTHORIZED',{store:'coordinator',invocation:id}));
  // Reserved here, yet the store shows no lease of this invocation: fail closed.
  if(after.lease?.owner!==id||after.lease.nonce!==grant.nonce)return stop('UNCERTAIN',after);
  audit.push(step('signed-synthetic-lifecycle',SOURCE.process,'CORRECTION_AUTHORIZED',after.state.status,{store:'coordinator',version:after.version,leaseStatus:after.lease.status,invocation:id,grantAuthorized:true,startObserved:seen.startObserved}));
  const finished=execution?.status==='FINISHED'&&seen.outcome==='FINISHED'&&seen.startObserved&&seen.exitObserved&&after.lease.status==='FINISHED';
  if(!finished){
    // Quarantine needs both this call's commit and the persisted row.
    const quarantined=seen.outcome==='QUARANTINED'&&after.lease.status==='QUARANTINED';
    mine.execution=quarantined?'QUARANTINED':'UNCERTAIN';
    return stop(mine.execution,after);
  }
  mine.execution='FINISHED';
  // Success leaves the unit CORRECTION_AUTHORIZED: nothing is published.
  return result({...fields('SYNTHETIC_EXECUTION_FINISHED',after),handoff:handoff(after.state,after.version,'claude-max-local'),
    runtime:Object.freeze({source:dockerSource,verified:runtime.verified,cleanupConfirmed:runtime.cleanupConfirmed}),
    authorizedExecution:Object.freeze({source:SOURCE.process,component:'signed-synthetic-lifecycle',grantAuthorized:true,invocation:id})},audit,real);
}
