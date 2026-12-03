import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isolatedSyntheticPlan} from './isolated-runtime-policy.mjs';
import {runSyntheticDockerVerification,verifyLocalImage} from './synthetic-docker-harness.mjs';
const image='sha256:'+'a'.repeat(64),id='b'.repeat(64);
function fixture({mode='probe',bad=false,cleanupFail=false,missingMarker=false}={}){
  let exists=false,phase='created',plan;const calls=[];
  const inspect=()=>({Id:id,Name:'/'+plan.name,Image:image,Config:{User:'65534:65534',Entrypoint:['/usr/local/bin/node'],WorkingDir:'/tmp',Healthcheck:{Test:['NONE']},Cmd:['-e',plan.args.at(-1)],Env:['HOME=/tmp']},HostConfig:{RestartPolicy:{Name:'no'},AutoRemove:false,NetworkMode:bad?'host':'none',ReadonlyRootfs:true,Privileged:false,CapDrop:['ALL'],CapAdd:null,SecurityOpt:['no-new-privileges:true'],PidsLimit:32,Memory:134217728,MemorySwap:134217728,NanoCpus:500000000,Binds:null,Mounts:null,VolumesFrom:null,Devices:[],DeviceRequests:null,PortBindings:{},PublishAllPorts:false,PidMode:'',IpcMode:'private',UTSMode:'',Tmpfs:{'/tmp':'rw,noexec,nosuid,nodev,size=16m,mode=1777'}},Mounts:[],State:{OOMKilled:false,Error:'',Running:phase==='running',Status:phase,ExitCode:mode==='probe'?0:137}});
  const transport=args=>{calls.push(args);if(args[0]==='image')return JSON.stringify([{Id:image,Os:'linux',Config:{Env:[],Volumes:null}}]);if(args[0]==='create'){plan=isolatedSyntheticPlan({image,name:args[args.indexOf('--name')+1],mode});exists=true;return id;}if(args[1]==='ls')return exists?id:'';if(args[1]==='inspect')return JSON.stringify([inspect()]);if(args[1]==='start'){phase=mode==='probe'?'exited':'running';return id;}if(args[1]==='kill'){phase='exited';return id;}if(args[1]==='logs')return missingMarker?'': 'ARCHLOOM_SYNTHETIC_PROBE_PASS';if(args[1]==='rm'){if(cleanupFail)throw Error('failure');exists=false;return id;}throw Error('unexpected');};
  return {transport,calls};
}
const run=(f,mode='probe')=>runSyntheticDockerVerification({transport:f.transport,image,mode,reviewedLocalImage:true});
test('synthetic harness verifies prestart, exact marker and cleanup',async()=>{const f=fixture();const r=await run(f);assert.equal(r.cleanupConfirmed,true);assert.equal(r.exitCode,0);assert(f.calls.some(a=>a[1]==='rm'&&a.at(-1)===id));});
test('unsafe container is removed without starting',async()=>{const f=fixture({bad:true});await assert.rejects(run(f),/VERIFICATION_FAILED/);assert(!f.calls.some(a=>a[1]==='start'));assert(f.calls.some(a=>a[1]==='rm'));});
test('intentional timeout kill distinguished from ordinary exit',async()=>{const f=fixture({mode:'timeout'});const r=await run(f,'timeout');assert.equal(r.timeoutKillObserved,true);assert.equal(r.exitCode,137);assert(f.calls.some(a=>a[1]==='kill'));});
test('missing probe marker fails but cleanup still runs',async()=>{const f=fixture({missingMarker:true});await assert.rejects(run(f),/VERIFICATION_FAILED/);assert(f.calls.some(a=>a[1]==='rm'));});
test('cleanup failure never reports success',async()=>{await assert.rejects(run(fixture({cleanupFail:true})),/CLEANUP_UNCONFIRMED/);});
test('image volume or unexpected environment rejected before creation',()=>{for(const Config of [{Env:[],Volumes:{'/data':{}}},{Env:['UNEXPECTED=synthetic']}])assert.throws(()=>verifyLocalImage(image,JSON.stringify([{Id:image,Os:'linux',Config}])));});
