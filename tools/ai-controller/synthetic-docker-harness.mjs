import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {isAbsolute} from 'node:path';
import {lstatSync,realpathSync} from 'node:fs';
import {isolatedSyntheticPlan,verifySyntheticInspection} from './isolated-runtime-policy.mjs';

// Owner-reviewed local daemon and preloaded image only. No shell, pulls,
// remote context selection, inherited credentials, or arbitrary workloads.
export function localDockerTransport({binary,socket}){
  assert(isAbsolute(binary)&&realpathSync(binary)===binary&&lstatSync(binary).isFile(),'Reviewed Docker binary required');
  assert(isAbsolute(socket)&&lstatSync(socket).isSocket(),'Local Unix socket required');
  return args=>{
    try{return execFileSync(binary,['--host=unix://'+socket,...args],{env:{PATH:'/usr/bin:/bin',HOME:'/nonexistent',DOCKER_CONFIG:'/nonexistent'},encoding:'utf8',timeout:12000,killSignal:'SIGKILL',maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});}
    catch{throw Error('DOCKER_COMMAND_FAILED');}
  };
}
const one=raw=>{const rows=JSON.parse(raw);assert(Array.isArray(rows)&&rows.length===1,'Expected one inspection');return rows[0];};
const cid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function verifyLocalImage(image,raw){
  const i=one(raw);assert(i.Id===image&&i.Os==='linux','Wrong local image');
  const c=i.Config;assert(c&&Object.keys(c.Volumes??{}).length===0,'Image declares volumes');
  assert(Array.isArray(c.Env)&&c.Env.every(e=>typeof e==='string'&&/^(PATH|HOSTNAME|HOME|NODE_VERSION|YARN_VERSION|LANG|TERM)=/.test(e)),'Unexpected image environment');
  return true;
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
// Fixed synthetic smoke. Transport injection is exclusively a test seam;
// the caller trusts its local daemon and image. No provider invocation.
export async function runSyntheticDockerVerification({transport,image,mode,reviewedLocalImage=false}){
  assert(reviewedLocalImage===true&&typeof transport==='function','Local image review required');
  const name='archloom-synthetic-'+randomBytes(16).toString('hex'),p=isolatedSyntheticPlan({image,name,mode});
  verifyLocalImage(image,transport(['image','inspect',image]));
  const list=()=>transport(['container','ls','-a','--no-trunc','--filter','name=^/'+name+'$','--format','{{.ID}}']).trim();
  assert(list()==='','Unexpected existing container');
  let id=null,attempted=false,result,error;
  const inspect=()=>{const i=one(transport(['container','inspect',id]));assert(i.Id===id,'Container identity changed');return i;};
  try{
    attempted=true;
    const created=transport(p.args).trim();assert(cid(created),'Invalid created container ID');id=created;
    verifySyntheticInspection(p,inspect(),{phase:'created'});
    transport(['container','start',id]);
    const started=performance.now();
    let i=inspect(),killed=false;
    while(i.State.Status==='running'&&performance.now()-started<p.timeoutMs){await delay(50);i=inspect();}
    if(i.State.Status==='running'){
      assert(mode==='timeout','Probe exceeded deadline');
      verifySyntheticInspection(p,i,{phase:'running'});
      transport(['container','kill','--signal=KILL',id]);killed=true;
      i=inspect();
    }
    verifySyntheticInspection(p,i);
    assert(mode==='timeout'?killed:performance.now()-started<=p.timeoutMs,'Unexpected timing');
    if(mode==='probe')assert(transport(['container','logs',id]).trim()==='ARCHLOOM_SYNTHETIC_PROBE_PASS','Missing exact probe marker');
    result={mode,verified:true,timeoutKillObserved:killed,exitCode:i.State.ExitCode,elapsedMs:Math.ceil(performance.now()-started)};
  }catch{error=Error('SYNTHETIC_RUNTIME_VERIFICATION_FAILED');}
  finally{
    if(attempted){
      // Never delete by name alone. On ambiguous create, identify only the
      // exact generated name and expected image before removing its full ID.
      try{
        const found=list();
        if(found){
          assert(cid(found)&&(!id||id===found),'Cleanup identity uncertain');
          const i=one(transport(['container','inspect',found]));
          assert(i.Id===found&&i.Name==='/'+name&&i.Image===image,'Cleanup identity mismatch');
          transport(['container','rm','--force',found]);
        }
        assert(list()==='','Cleanup unconfirmed');
      }catch{throw Error('SYNTHETIC_CLEANUP_UNCONFIRMED:'+name);}
    }
  }
  if(error)throw error;
  return {...result,cleanupConfirmed:true,agentExecution:false,paidApi:false};
}
