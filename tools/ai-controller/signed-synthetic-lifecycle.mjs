import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {SignedSyntheticCoordinator} from './signed-synthetic-coordinator.mjs';
import {runSyntheticProcess} from './synthetic-process.mjs';

// Synthetic-only composition of the existing reducer, signature verifier,
// persistent coordinator and fixed process runner. No production launch path.
export async function runSignedSyntheticLifecycle(coordinator,grant,signature,{mode,timeoutMs=1000}={}){
  assert(coordinator instanceof SignedSyntheticCoordinator,'Synthetic coordinator required');
  assert(['exit','hang'].includes(mode),'Unsupported synthetic mode');
  assert(Number.isSafeInteger(timeoutMs)&&timeoutMs>=20&&timeoutMs<=5000,'Invalid synthetic timeout');
  const wall=Date.now(),mono=performance.now();
  const now=()=>Math.max(Date.now(),wall+Math.ceil(performance.now()-mono));
  const token=coordinator.reserveSigned(grant,signature,{now:now()});
  let version=token.version,pid;
  try{
    version=coordinator.beginStart(token.pr,version,token,now()).version;
    const remaining=token.deadline-now();
    assert(remaining>=20,'Insufficient remaining grant window');
    const result=await runSyntheticProcess(mode,{timeoutMs:Math.min(timeoutMs,remaining),onSpawn:processId=>{
      pid=processId;
      version=coordinator.markRunning(token.pr,version,token,now(),pid).version;
    }});
    if(result.timedOut||result.code!==0||result.signal!==null||!result.exitObserved||pid!==result.pid||now()>=token.deadline){
      version=coordinator.quarantine(token.pr,version,token,now()).version;
      return {status:'QUARANTINED',version,timedOut:result.timedOut,executionEnabled:false};
    }
    version=coordinator.finishSynthetic(token.pr,version,token,now(),result).version;
    return {status:'FINISHED',version,timedOut:false,executionEnabled:false};
  }catch{
    try{coordinator.quarantine(token.pr,version,token,now());}catch{}
    throw Error('SIGNED_SYNTHETIC_LIFECYCLE_UNCERTAIN');
  }
}
