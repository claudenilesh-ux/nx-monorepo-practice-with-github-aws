import {isolatedSyntheticPlan,REVIEWED_IMAGE,SYNTHETIC_LABEL} from './isolated-runtime-policy.mjs';
// Deterministic fake daemon for tests. Never evidence of real Docker behaviour.
export const image=REVIEWED_IMAGE.localIds[0],id='b'.repeat(64),foreign='c'.repeat(64);
export const imageInspect=(edit=()=>{})=>{const i={Id:image,Os:'linux',Architecture:'amd64',RepoDigests:[REVIEWED_IMAGE.repoDigest],Config:{Env:['PATH=/usr/bin','NODE_VERSION=22.23.2'],Volumes:null}};edit(i);return JSON.stringify([i]);};
export const spin=ms=>{const s=performance.now();while(performance.now()-s<ms);};
export const EXIT={probe:0,timeout:137,expiry:124};
export function fixture({mode='probe',bad=false,cleanupFail=false,missingMarker=false,create,renameOnLogs=false,vanishOnLogs=false,rmNoop=false,label,exitCode,logs,slow={},fail={}}={}){
  let exists=false,renamed=false,phase='created',plan,lists=0,appearAfter=null;const calls=[],timeouts=[];
  const inspect=()=>({Id:id,Name:'/'+(renamed?'other':plan.name),Image:image,Config:{User:'65534:65534',Entrypoint:['/usr/local/bin/node'],WorkingDir:'/tmp',Healthcheck:{Test:['NONE']},Cmd:['-e',plan.args.at(-1)],Env:['HOME=/tmp'],Labels:{[SYNTHETIC_LABEL]:label??plan.name}},HostConfig:{RestartPolicy:{Name:'no'},AutoRemove:false,NetworkMode:bad?'host':'none',ReadonlyRootfs:true,Privileged:false,CapDrop:['ALL'],CapAdd:null,GroupAdd:null,CgroupnsMode:'private',CgroupParent:'',Runtime:'runc',MaskedPaths:['/proc/acpi','/proc/kcore','/proc/keys','/proc/latency_stats','/proc/timer_list','/proc/scsi','/sys/firmware'],ReadonlyPaths:['/proc/bus','/proc/fs','/proc/irq','/proc/sys','/proc/sysrq-trigger'],SecurityOpt:['no-new-privileges:true'],PidsLimit:32,Memory:134217728,MemorySwap:134217728,NanoCpus:500000000,Binds:null,Mounts:null,VolumesFrom:null,Devices:[],DeviceRequests:null,PortBindings:{},PublishAllPorts:false,PidMode:'',IpcMode:'private',UTSMode:'',Tmpfs:{'/tmp':'rw,noexec,nosuid,nodev,size=16m,mode=1777'}},Mounts:[],State:{OOMKilled:false,Error:'',Running:phase==='running',Status:phase,ExitCode:exitCode??EXIT[mode]}});
  const transport=(args,{timeoutMs}={})=>{
    calls.push(args);timeouts.push(timeoutMs);const op=args[0]==='container'?args[1]:args[0];
    if(slow[op])spin(slow[op]);if(fail[op])throw Error('daemon secret detail');
    if(op==='image')return imageInspect();
    if(op==='create'){plan=isolatedSyntheticPlan({image,name:args[args.indexOf('--name')+1],mode});
      if(create==='lost')throw Error('lost');if(create==='late'){appearAfter=lists+2;throw Error('lost');}
      exists=true;return create==='garbage'?'not-an-id':id;}
    if(op==='ls'){lists++;if(appearAfter!==null&&lists>appearAfter){exists=true;appearAfter=null;}
      if(!exists)return '';return args[5].startsWith('id=')||!renamed?id:'';}
    if(op==='inspect')return JSON.stringify([inspect()]);
    if(op==='start'){phase=mode==='timeout'?'running':'exited';return id;}
    if(op==='kill'){phase='exited';return id;}
    if(op==='logs'){if(renameOnLogs)renamed=true;if(vanishOnLogs)exists=false;return logs??(missingMarker?'':'ARCHLOOM_SYNTHETIC_PROBE_PASS');}
    if(op==='rm'){if(cleanupFail)throw Error('failure');if(!rmNoop)exists=false;return id;}
    throw Error('unexpected');
  };
  return {transport,calls,timeouts,ran:op=>calls.some(a=>a[1]===op)};
}
