import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
// Fixed synthetic Node programs only. No caller command, args, shell,
// inherited environment, provider CLI, network or repository writes.
export function runSyntheticProcess(mode,{timeoutMs=1000,onSpawn=()=>{}}={}){
  assert(['exit','hang'].includes(mode),'Unsupported synthetic process');
  assert(Number.isSafeInteger(timeoutMs)&&timeoutMs>=20&&timeoutMs<=5000,'Invalid synthetic timeout');
  assert(typeof onSpawn==='function','Invalid synthetic observer');
  return new Promise((resolve,reject)=>{
    const started=performance.now();
    const child=spawn(process.execPath,['-e',mode==='exit'?'process.exit(0)':'setInterval(()=>{},1000)'],{shell:false,env:{},stdio:'ignore',windowsHide:true});
    let expired=false,settled=false,observerFailed=false;
    const done=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);clearTimeout(watchdog);fn(value);};
    const timer=setTimeout(()=>{expired=true;child.kill('SIGKILL');},timeoutMs);
    // If close is not observed after kill, report uncertainty. Never report a
    // clean exit or reclaim a lease on a timeout alone.
    const watchdog=setTimeout(()=>done(reject,Error('SYNTHETIC_EXIT_UNCONFIRMED')),timeoutMs+2000);
    child.once('error',()=>done(reject,Error('SYNTHETIC_SPAWN_FAILED')));
    child.once('spawn',()=>{
      try{onSpawn(child.pid);}
      catch{observerFailed=true;child.kill('SIGKILL');}
    });
    child.once('close',(code,signal)=>{if(observerFailed)return done(reject,Error('SYNTHETIC_START_OBSERVER_FAILED'));done(resolve,{pid:child.pid,code,signal,timedOut:expired,exitObserved:true,elapsedMs:Math.ceil(performance.now()-started)});});
  });
}
