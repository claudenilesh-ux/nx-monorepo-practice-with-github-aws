import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {isAbsolute} from 'node:path';
import {lstatSync,realpathSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {isolatedSyntheticPlan,verifySyntheticInspection,MODES,PROBE_CHECKS,REVIEWED_IMAGE,SYNTHETIC_LABEL} from './isolated-runtime-policy.mjs';

export const LIMITS=Object.freeze({totalMs:45000,commandMs:10000,cleanupMs:20000,reconcileMs:3000,pollMs:50});
const cid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const reviewedId=x=>REVIEWED_IMAGE.localIds.includes(x);
const nameFilter=x=>/^name=\^\/archloom-synthetic-[a-f0-9]{32}\$$/.test(x);
const listArgs=filter=>['container','ls','-a','--no-trunc','--filter',filter,'--format','{{.ID}}'];

// Command allowlist and authorization. One guard serves one harness execution:
// it binds to the plan of its single create, which must follow an empty listing
// of that name. Three levels, each reached only through daemon responses:
//   candidate  ID returned by that create or by listing that name: inspect only.
//   owned      latest inspection proves full ID, created image and this
//              execution's label: kill, logs, rm. The name may have changed.
//   startable  owned, and that same inspection passes the complete prestart
//              security inspection: start, once.
// This limits mistakes by this code. The local daemon is trusted, and code with
// the same user's access can bypass the guard.
export function guardDockerTransport(exec){
  let vacant=null,run=null;
  const candidates=new Set(),owned=new Set(),startable=new Set();
  return (args,options={})=>{
    const timeoutMs=options.timeoutMs??LIMITS.commandMs;
    if(!approved(args,{run,vacant,candidates,owned,startable})||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>LIMITS.commandMs)throw Error('DOCKER_COMMAND_REJECTED');
    const create=args[0]==='create',op=args[0]==='container'?args[1]:null,target=op&&op!=='ls'?args.at(-1):null;
    // Bound before execution, so an ambiguous create cannot be repeated.
    if(create)run=planFor(args);
    // Authority is withdrawn before the command runs, so a failure leaves none:
    // inspect must prove it again, and start and rm consume it.
    if(op==='inspect'||op==='rm'){owned.delete(target);startable.delete(target);}
    if(op==='start')startable.delete(target);
    const listed=op==='ls'&&nameFilter(args[5])?args[5].slice('name=^/'.length,-1):null;
    if(listed&&!run)vacant=null;
    const out=exec([...args],{timeoutMs}),text=String(out).trim();
    if(listed&&!run&&text==='')vacant=listed;
    if((create||(listed&&run))&&cid(text))candidates.add(text);
    if(op==='inspect'){
      const i=ownedInspection(out,target,run);
      if(i){owned.add(target);if(passesPrestart(run,i))startable.add(target);}
    }
    return out;
  };
}
function ownedInspection(raw,id,run){
  try{const i=one(raw);return i.Id===id&&i.Image===run.image&&i.Config?.Labels?.[SYNTHETIC_LABEL]===run.name?i:null;}catch{return null;}
}
function passesPrestart(plan,inspection){
  try{return verifySyntheticInspection(plan,inspection,{phase:'created'});}catch{return false;}
}
// The plan whose create arguments are exactly these, or null.
function planFor(a){
  for(const mode of Object.keys(MODES))try{const p=isolatedSyntheticPlan({image:a.at(-3),name:a[a.indexOf('--name')+1],mode});if(isDeepStrictEqual(a,[...p.args]))return p;}catch{}
  return null;
}
function approved(a,{run,vacant,candidates,owned,startable}){
  if(!Array.isArray(a)||!a.every(x=>typeof x==='string'))return false;
  const is=(...shape)=>a.length===shape.length&&shape.every((s,i)=>typeof s==='function'?s(a[i]):a[i]===s);
  const seen=x=>candidates.has(x),mine=x=>owned.has(x);
  if(is('image','inspect',reviewedId))return true;
  if(is(...listArgs(x=>(nameFilter(x)&&(!run||x==='name=^/'+run.name+'$'))||(x.startsWith('id=')&&seen(x.slice(3))))))return true;
  if(is('container','inspect',seen))return true;
  if(is('container','start',x=>startable.has(x)))return true;
  if([['logs'],['kill','--signal=KILL'],['rm','--force']].some(op=>is('container',...op,mine)))return true;
  if(a[0]!=='create'||run||!reviewedId(a.at(-3)))return false;
  const plan=planFor(a);return plan!==null&&plan.name===vacant;
}
// Owner-reviewed local daemon and preloaded image only. No shell, pulls,
// remote context selection, inherited credentials, or arbitrary workloads.
export function localDockerTransport({binary,socket}){
  assert(isAbsolute(binary)&&realpathSync(binary)===binary&&lstatSync(binary).isFile(),'Reviewed Docker binary required');
  assert(isAbsolute(socket)&&lstatSync(socket).isSocket(),'Local Unix socket required');
  return guardDockerTransport((args,{timeoutMs})=>{
    try{return execFileSync(binary,['--host=unix://'+socket,...args],{env:{PATH:'/usr/bin:/bin',HOME:'/nonexistent',DOCKER_CONFIG:'/nonexistent'},encoding:'utf8',timeout:timeoutMs,killSignal:'SIGKILL',maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});}
    catch{throw Error('DOCKER_COMMAND_FAILED');}
  });
}
const one=raw=>{const rows=JSON.parse(raw);assert(Array.isArray(rows)&&rows.length===1,'Expected one inspection');return rows[0];};
export function verifyLocalImage(image,raw){
  const i=one(raw);assert(reviewedId(image)&&i.Id===image,'Wrong local image');
  assert(i.Os===REVIEWED_IMAGE.os&&i.Architecture===REVIEWED_IMAGE.architecture,'Wrong image platform');
  assert(Array.isArray(i.RepoDigests)&&i.RepoDigests.includes(REVIEWED_IMAGE.repoDigest),'Unreviewed image provenance');
  const c=i.Config;assert(c&&Object.keys(c.Volumes??{}).length===0,'Image declares volumes');
  assert(Array.isArray(c.Env)&&c.Env.every(e=>typeof e==='string'&&/^(PATH|HOSTNAME|HOME|NODE_VERSION|YARN_VERSION|LANG|TERM)=/.test(e)),'Unexpected image environment');
  assert(c.Env.includes('NODE_VERSION='+REVIEWED_IMAGE.nodeVersion),'Wrong Node version');
  return true;
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
// Callers may tighten limits, never widen them.
function resolveLimits(overrides){
  const out={...LIMITS};
  for(const [k,v] of Object.entries(overrides)){assert(Object.hasOwn(LIMITS,k)&&Number.isInteger(v)&&v>0&&v<=LIMITS[k],'Invalid limit');out[k]=v;}
  return out;
}
// Fixed synthetic smoke. Transport injection is exclusively a test seam;
// the caller trusts its local daemon and image. No provider invocation.
// Errors carry a fixed diagnostic code and evidence; never daemon output.
export async function runSyntheticDockerVerification({transport,image,mode,reviewedLocalImage=false,limits={}}){
  assert(reviewedLocalImage===true&&typeof transport==='function','Local image review required');
  const L=resolveLimits(limits);
  const name='archloom-synthetic-'+randomBytes(16).toString('hex'),p=isolatedSyntheticPlan({image,name,mode});
  const t0=performance.now(),since=t=>Math.ceil(performance.now()-t);
  const timings={},cleanup={attempted:false,confirmed:false,removedByHarness:false,absentById:false,absentByName:false};
  let deadline=t0+L.totalMs,expired='TOTAL_DEADLINE',cause=null,stage='IMAGE_REJECTED';
  let id=null,attempted=false,killed=false,exitCode=null,workloadMs=null,containerRuntimeMs=null,diagnosticCode=null,anomaly=null,unconfirmed=false;
  // Every command is bounded by both the per-command limit and the active window.
  const call=args=>{
    const left=Math.floor(deadline-performance.now());
    if(left<1){cause=expired;throw Error(expired);}
    const timeoutMs=Math.min(L.commandMs,left),s=performance.now();
    try{return transport(args,{timeoutMs});}
    // A command killed at a bound set by the window is a window expiry. The
    // 5 ms tolerance covers timer granularity.
    catch(e){cause=performance.now()-s<timeoutMs-5?'COMMAND_FAILED':timeoutMs===left?expired:'COMMAND_TIMEOUT';throw e;}
  };
  const timed=(key,fn)=>{const s=performance.now();try{return fn();}finally{timings[key]=since(s);}};
  const list=filter=>call(listArgs(filter)).trim();
  const byName=()=>list('name=^/'+name+'$'),byId=x=>list('id='+x);
  const inspect=()=>{const i=one(call(['container','inspect',id]));assert(i.Id===id,'Container identity changed');return i;};
  try{
    timed('imageInspectMs',()=>verifyLocalImage(image,call(['image','inspect',image])));
    stage='NAME_COLLISION';assert(byName()==='','Unexpected existing container');
    stage='CREATE_AMBIGUOUS';attempted=true;
    const created=timed('createMs',()=>call(p.args).trim());assert(cid(created),'Invalid created container ID');id=created;
    stage='PRESTART_REJECTED';verifySyntheticInspection(p,inspect(),{phase:'created'});
    stage='START_FAILED';
    const started=performance.now();
    timed('startMs',()=>call(['container','start',id]));
    stage='OBSERVE_FAILED';
    let i=inspect();
    while(i.State.Status==='running'&&performance.now()-started<p.timeoutMs){
      if(performance.now()>deadline){cause=expired;throw Error(expired);}
      await delay(L.pollMs);i=inspect();
    }
    if(i.State.Status==='running'){
      stage='WORKLOAD_DEADLINE';assert(mode==='timeout','Workload exceeded deadline');
      stage='RUNNING_REJECTED';verifySyntheticInspection(p,i,{phase:'running'});
      stage='KILL_FAILED';call(['container','kill','--signal=KILL',id]);killed=true;
      i=inspect();
    }
    workloadMs=since(started);exitCode=i.State.ExitCode;
    const runtime=Date.parse(i.State.FinishedAt)-Date.parse(i.State.StartedAt);
    if(Number.isFinite(runtime)&&runtime>=0)containerRuntimeMs=runtime;
    stage='POSTRUN_REJECTED';
    if(mode==='probe'&&exitCode!==0){
      if(exitCode===124)stage='INTERNAL_LIFETIME_EXPIRED';
      else{const m=/^ARCHLOOM_PROBE_FAIL:([A-Z_]+)$/.exec(call(['container','logs',id]).trim());if(m&&PROBE_CHECKS.includes(m[1]))stage='PROBE_CHECK_'+m[1];}
    }
    verifySyntheticInspection(p,i);
    stage='WORKLOAD_DEADLINE';assert(mode==='timeout'?killed:workloadMs<=p.timeoutMs,'Unexpected timing');
    if(mode==='probe'){stage='MARKER_MISSING';assert(call(['container','logs',id]).trim()==='ARCHLOOM_SYNTHETIC_PROBE_PASS','Missing exact probe marker');}
    if(performance.now()>deadline){cause=expired;stage=expired;throw Error(expired);}
  }catch{diagnosticCode=cause===expired?expired:stage;}
  const failureCause=cause;
  if(attempted){
    // Separate window, so an exhausted run deadline cannot skip cleanup.
    const cleanupStarted=performance.now();
    deadline=cleanupStarted+L.cleanupMs;expired='CLEANUP_DEADLINE';cause=null;cleanup.attempted=true;
    try{
      let target=id;
      if(!target){
        // Ambiguous create: the daemon may materialize the container late. If it
        // never appears, absence proves nothing and cleanup stays unconfirmed.
        const until=Math.min(deadline,performance.now()+L.reconcileMs);
        let found=byName();
        while(!found&&performance.now()<until){await delay(L.pollMs);found=byName();}
        assert(cid(found),'Ambiguous create unresolved');target=found;
      }
      const present=byId(target);
      if(present){
        // Never delete by name. Full ID, image and ownership label must match.
        assert(present===target,'Cleanup identity uncertain');
        const named=byName();
        const i=one(call(['container','inspect',target]));
        assert(i.Id===target&&i.Image===image&&i.Config?.Labels?.[SYNTHETIC_LABEL]===name,'Cleanup identity mismatch');
        // A discovered ID is reported as this run's container only once proven.
        id=target;
        if(i.Name!=='/'+name||named!==target)anomaly='IDENTITY_CHANGED';
        call(['container','rm','--force',target]);cleanup.removedByHarness=true;
      }else anomaly='EXTERNAL_REMOVAL';
      cleanup.absentById=byId(target)==='';
      cleanup.absentByName=byName()==='';
      assert(cleanup.absentById&&cleanup.absentByName,'Cleanup unconfirmed');
      cleanup.confirmed=true;
    }catch{unconfirmed=true;}
    timings.cleanupMs=since(cleanupStarted);
  }
  timings.workloadMs=workloadMs;timings.containerRuntimeMs=containerRuntimeMs;timings.totalMs=since(t0);
  diagnosticCode??=anomaly??(unconfirmed?'CLEANUP_UNCONFIRMED':'OK');
  const evidence={mode,name,containerId:id,imageId:image,diagnosticCode,cause:failureCause,cleanupCause:cleanup.attempted?cause:null,exitCode,timeoutKillObserved:killed,timings,cleanup};
  if(unconfirmed)throw Object.assign(Error('SYNTHETIC_CLEANUP_UNCONFIRMED:'+name),{code:'CLEANUP_UNCONFIRMED',evidence});
  if(diagnosticCode!=='OK')throw Object.assign(Error('SYNTHETIC_RUNTIME_VERIFICATION_FAILED'),{code:diagnosticCode,evidence});
  return {...evidence,verified:true,elapsedMs:workloadMs,cleanupConfirmed:true,agentExecution:false,paidApi:false};
}
