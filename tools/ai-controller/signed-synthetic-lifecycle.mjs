import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {SignedSyntheticCoordinator} from './signed-synthetic-coordinator.mjs';
import {runSyntheticProcess} from './synthetic-process.mjs';

// Synthetic-only composition of the existing reducer, signature verifier,
// persistent coordinator and fixed process runner. No production launch path.
//
// `invocation` reports only what this call did and observed itself. It is
// returned on success and attached to every thrown error. Persisted state is
// not a substitute: a lease with the same nonce can belong to another call.
export async function runSignedSyntheticLifecycle(coordinator,grant,signature,{mode,timeoutMs=1000,owner=randomUUID()}={}){
  assert(coordinator instanceof SignedSyntheticCoordinator,'Synthetic coordinator required');
  assert(['exit','hang'].includes(mode),'Unsupported synthetic mode');
  assert(Number.isSafeInteger(timeoutMs)&&timeoutMs>=20&&timeoutMs<=5000,'Invalid synthetic timeout');
  const wall=Date.now(),mono=performance.now();
  const now=()=>Math.max(Date.now(),wall+Math.ceil(performance.now()-mono));
  const seen={owner,reserved:false,startObserved:false,exitObserved:false,outcome:'RESERVATION_REJECTED'};
  const invocation=()=>Object.freeze({...seen});
  let token;
  try{token=coordinator.reserveSigned(grant,signature,{now:now(),owner});}
  catch(error){throw Object.assign(error,{invocation:invocation()});}
  seen.reserved=true;seen.outcome='UNCERTAIN';
  let version=token.version,pid;
  try{
    version=coordinator.beginStart(token.pr,version,token,now()).version;
    const remaining=token.deadline-now();
    assert(remaining>=20,'Insufficient remaining grant window');
    const result=await runSyntheticProcess(mode,{timeoutMs:Math.min(timeoutMs,remaining),onSpawn:processId=>{
      pid=processId;seen.startObserved=true;
      version=coordinator.markRunning(token.pr,version,token,now(),pid).version;
    }});
    seen.exitObserved=result.exitObserved===true;
    if(result.timedOut||result.code!==0||result.signal!==null||!result.exitObserved||pid!==result.pid||now()>=token.deadline){
      version=coordinator.quarantine(token.pr,version,token,now()).version;
      seen.outcome='QUARANTINED';
      return {status:'QUARANTINED',version,timedOut:result.timedOut,executionEnabled:false,invocation:invocation()};
    }
    version=coordinator.finishSynthetic(token.pr,version,token,now(),result).version;
    seen.outcome='FINISHED';
    return {status:'FINISHED',version,timedOut:false,executionEnabled:false,invocation:invocation()};
  }catch{
    // Quarantine is claimed only if this call committed it.
    try{coordinator.quarantine(token.pr,version,token,now());seen.outcome='QUARANTINED';}catch{}
    throw Object.assign(Error('SIGNED_SYNTHETIC_LIFECYCLE_UNCERTAIN'),{invocation:invocation()});
  }
}
