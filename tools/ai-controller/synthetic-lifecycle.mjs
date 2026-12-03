import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {SyntheticLeaseLedger} from './execution-supervisor.mjs';
import {runSyntheticProcess} from './synthetic-process.mjs';

// Trusted local synthetic test boundary, NOT an agent launcher.
// Start intent is committed before spawn. On any uncertain result, quarantine.
// No automatic retry, recovery by PID, or external side effect authorization.
export async function executeSyntheticLifecycle(ledger,grant,{mode,timeoutMs=1000}={}){
  assert(ledger instanceof SyntheticLeaseLedger,'Synthetic ledger required');
  assert(['exit','hang'].includes(mode),'Unsupported synthetic process');
  assert(Number.isSafeInteger(timeoutMs)&&timeoutMs>=20&&timeoutMs<=5000,'Invalid synthetic timeout');
  const wall=Date.now(),mono=performance.now();
  const now=()=>Math.max(Date.now(),wall+Math.ceil(performance.now()-mono));
  assert(grant.expiresAt-now()>timeoutMs,'Insufficient grant window');
  const token=ledger.reserve(grant,{now:now()});
  let pid;
  try{
    ledger.beginStart(token,now());
    ledger.checkFence(token,now());
    const remaining=token.deadline-now();
    assert(remaining>=20,'Insufficient start window');
    const result=await runSyntheticProcess(mode,{timeoutMs:Math.min(timeoutMs,remaining),onSpawn:processId=>{
      pid=processId;
      ledger.markRunning(token,{now:now(),processId});
    }});
    if(result.timedOut||result.code!==0||result.signal!==null||!result.exitObserved||result.pid!==pid||now()>=token.deadline){
      ledger.quarantine(token,now());
      return {status:'QUARANTINED',fence:token.fence,timedOut:result.timedOut,exitObserved:result.exitObserved};
    }
    ledger.finishSynthetic(token,{now:now(),processId:pid,exitObserved:true});
    return {status:'FINISHED',fence:token.fence,timedOut:false,exitObserved:true};
  }catch{
    // A failed audit write must not become a successful outcome. If even
    // quarantine cannot commit, the last durable active state blocks reclaim.
    try{ledger.quarantine(token,now());}catch{}
    throw Error('SYNTHETIC_LIFECYCLE_UNCERTAIN');
  }
}
