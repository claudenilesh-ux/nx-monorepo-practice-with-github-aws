import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isolatedSyntheticPlan,REVIEWED_IMAGE,SYNTHETIC_LABEL} from './isolated-runtime-policy.mjs';
import {runSyntheticDockerVerification,verifyLocalImage,guardDockerTransport,LIMITS} from './synthetic-docker-harness.mjs';
const image=REVIEWED_IMAGE.localIds[0],id='b'.repeat(64),foreign='c'.repeat(64);
const imageInspect=(edit=()=>{})=>{const i={Id:image,Os:'linux',Architecture:'amd64',RepoDigests:[REVIEWED_IMAGE.repoDigest],Config:{Env:['PATH=/usr/bin','NODE_VERSION=22.23.2'],Volumes:null}};edit(i);return JSON.stringify([i]);};
const spin=ms=>{const s=performance.now();while(performance.now()-s<ms);};
const EXIT={probe:0,timeout:137,expiry:124};
function fixture({mode='probe',bad=false,cleanupFail=false,missingMarker=false,create,renameOnLogs=false,vanishOnLogs=false,rmNoop=false,label,exitCode,logs,slow={},fail={}}={}){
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
const run=(f,mode='probe',limits)=>runSyntheticDockerVerification({transport:f.transport,image,mode,reviewedLocalImage:true,limits});
const failure=async promise=>{try{await promise;}catch(e){return e;}assert.fail('Expected rejection');};
test('synthetic harness verifies prestart, exact marker and cleanup',async()=>{const f=fixture();const r=await run(f);assert.equal(r.cleanupConfirmed,true);assert.equal(r.exitCode,0);assert(f.calls.some(a=>a[1]==='rm'&&a.at(-1)===id));});
test('unsafe container is removed without starting',async()=>{const f=fixture({bad:true});await assert.rejects(run(f),/VERIFICATION_FAILED/);assert(!f.ran('start'));assert(f.ran('rm'));});
test('intentional timeout kill distinguished from ordinary exit',async()=>{const f=fixture({mode:'timeout'});const r=await run(f,'timeout');assert.equal(r.timeoutKillObserved,true);assert.equal(r.exitCode,137);assert(f.ran('kill'));});
test('missing probe marker fails but cleanup still runs',async()=>{const f=fixture({missingMarker:true});const e=await failure(run(f));assert.equal(e.code,'MARKER_MISSING');assert(f.ran('rm'));});
test('cleanup failure never reports success',async()=>{await assert.rejects(run(fixture({cleanupFail:true})),/CLEANUP_UNCONFIRMED/);});
test('image volume or unexpected environment rejected before creation',()=>{for(const edit of [i=>i.Config.Volumes={'/data':{}},i=>i.Config.Env.push('UNEXPECTED=synthetic')])assert.throws(()=>verifyLocalImage(image,imageInspect(edit)));});

test('F1 ambiguous create with no visible container is never reported clean',async()=>{const f=fixture({create:'lost'});const e=await failure(run(f,'probe',{reconcileMs:60,pollMs:10}));assert.match(e.message,/CLEANUP_UNCONFIRMED:archloom-synthetic-/);assert.equal(e.evidence.diagnosticCode,'CREATE_AMBIGUOUS');assert.equal(e.evidence.cleanup.confirmed,false);assert(!f.ran('start'));assert(!f.ran('rm'));});
test('F1 late or garbled create is reconciled, removed and still fails',async()=>{for(const create of ['late','garbage']){const f=fixture({create});const e=await failure(run(f,'probe',{pollMs:5}));assert.equal(e.code,'CREATE_AMBIGUOUS');assert.equal(e.evidence.containerId,id);assert.equal(e.evidence.cleanup.confirmed,true);assert(!f.ran('start'));assert(f.calls.some(a=>a[1]==='rm'&&a.at(-1)===id));}});
test('F2 renamed container is found by exact ID, removed and reported',async()=>{const f=fixture({renameOnLogs:true});const e=await failure(run(f));assert.equal(e.code,'IDENTITY_CHANGED');assert.equal(e.evidence.cleanup.removedByHarness,true);assert.equal(e.evidence.cleanup.absentById,true);});
test('F2 external removal is not reported as success',async()=>{const e=await failure(run(fixture({vanishOnLogs:true})));assert.equal(e.code,'EXTERNAL_REMOVAL');assert.equal(e.evidence.cleanup.removedByHarness,false);});
test('F2 container surviving removal or lacking ownership label is unconfirmed',async()=>{await assert.rejects(run(fixture({rmNoop:true})),/CLEANUP_UNCONFIRMED/);const f=fixture({label:'someone-else'});await assert.rejects(run(f),/CLEANUP_UNCONFIRMED/);assert(!f.ran('rm'));});
test('F3 total deadline fails the run while the cleanup window still removes',async()=>{const f=fixture({slow:{start:300}});const e=await failure(run(f,'probe',{totalMs:200}));assert.equal(e.code,'TOTAL_DEADLINE');assert.equal(e.evidence.cleanup.confirmed,true);assert(f.timeouts.every(t=>t>=1&&t<=LIMITS.commandMs));});
test('F3 command killed by the run deadline is reported as total deadline',async()=>{const e=await failure(run(fixture({slow:{start:300},fail:{start:true}}),'probe',{totalMs:200}));assert.equal(e.code,'TOTAL_DEADLINE');assert.equal(e.evidence.cause,'TOTAL_DEADLINE');assert.equal(e.evidence.cleanup.confirmed,true);});
test('F3 cleanup window is bounded and limits cannot be widened',async()=>{await assert.rejects(run(fixture({slow:{ls:30}}),'probe',{cleanupMs:40}),/CLEANUP_UNCONFIRMED/);for(const limits of [{totalMs:LIMITS.totalMs+1},{commandMs:0},{other:1}])await assert.rejects(run(fixture(),'probe',limits),/Invalid limit/);});
test('F3 command overrunning its bound is classified as timeout',async()=>{const e=await failure(run(fixture({slow:{start:30},fail:{start:true}}),'probe',{commandMs:20}));assert.equal(e.code,'START_FAILED');assert.equal(e.evidence.cause,'COMMAND_TIMEOUT');});
test('F3 workload time includes a slow start',async()=>{const f=fixture({mode:'timeout',slow:{start:1100}});const r=await run(f,'timeout');assert(r.timings.workloadMs>=1100);assert(r.timings.startMs>=1100);assert.equal(f.calls.filter(a=>a[0]==='container'&&a[1]==='inspect').length,4);});
test('F4 guard passes every harness command and blocks everything else',async()=>{
  for(const mode of ['probe','timeout','expiry']){const f=fixture({mode});const r=await runSyntheticDockerVerification({transport:guardDockerTransport(f.transport),image,mode,reviewedLocalImage:true});assert.equal(r.verified,true);}
  let executed=0;const guard=guardDockerTransport(()=>{executed++;return '';});
  const name='archloom-synthetic-'+'d'.repeat(32),args=[...isolatedSyntheticPlan({image,name,mode:'probe'}).args];
  const rejected=[['pull','node'],['run',image],['exec',id,'sh'],['system','prune'],['image','rm',image],['image','inspect','sha256:'+'a'.repeat(64)],['container','rm','--force',foreign],['container','inspect',foreign],['container','kill','--signal=KILL',foreign],['container','ls','-a','--no-trunc','--filter','name=postgres','--format','{{.ID}}'],['container','ls','-a','--no-trunc','--filter','id='+foreign,'--format','{{.ID}}'],['create','--privileged',...args.slice(1)],args.map(x=>x==='--network=none'?'--network=host':x),[...args.slice(0,-1),'process.exit(0)']];
  for(const a of rejected)assert.throws(()=>guard(a),/DOCKER_COMMAND_REJECTED/,a.join(' ').slice(0,60));
  assert.throws(()=>guard(args),/REJECTED/,'create without a vacancy check');assert.equal(executed,0);
  guard(listName(name));assert.throws(()=>guard(args,{timeoutMs:LIMITS.commandMs+1}),/REJECTED/);assert.equal(executed,1);
});

const NAME='archloom-synthetic-'+'d'.repeat(32),OTHER='archloom-synthetic-'+'e'.repeat(32);
const listName=n=>['container','ls','-a','--no-trunc','--filter','name=^/'+n+'$','--format','{{.ID}}'];
const listId=x=>['container','ls','-a','--no-trunc','--filter','id='+x,'--format','{{.ID}}'];
const inspectId=x=>['container','inspect',x];
const mutations=x=>[['container','start',x],['container','kill','--signal=KILL',x],['container','logs',x],['container','rm','--force',x]];
const createArgs=(n=NAME)=>[...isolatedSyntheticPlan({image,name:n,mode:'probe'}).args];
const proof=(edit=()=>{})=>{const f=fixture();f.transport(createArgs());const i=JSON.parse(f.transport(inspectId(id)))[0];edit(i);return JSON.stringify([i]);};
// A guard over a scriptable daemon. `lost` makes create fail after it is sent.
function session({lost=false}={}){
  const daemon={listing:'',inspection:proof(),executed:[]};
  const guard=guardDockerTransport(a=>{daemon.executed.push(a);if(a[0]==='create'){daemon.listing=id;if(lost)throw Error('lost');return id;}if(a[1]==='ls')return daemon.listing;if(a[1]==='inspect'){if(daemon.inspection===null)throw Error('gone');return daemon.inspection;}return '';});
  const blocked=(args,why)=>{const n=daemon.executed.length;assert.throws(()=>guard(args),/DOCKER_COMMAND_REJECTED/,why);assert.equal(daemon.executed.length,n,why);};
  const denied=(x,why)=>{for(const a of mutations(x))blocked(a,why+' '+a[1]);};
  const create=()=>{guard(listName(NAME));if(lost)assert.throws(()=>guard(createArgs()),/lost/);else guard(createArgs());};
  return {guard,daemon,blocked,denied,create};
}
test('F4 listing before this execution creates confers no authority',()=>{const s=session();s.daemon.listing=foreign;s.guard(listName(NAME));s.blocked(inspectId(foreign),'inspect');s.blocked(listId(foreign),'id listing');s.denied(foreign,'preexisting');s.blocked(createArgs(),'name occupied');});
test('F4 discovered and created IDs may be inspected but not mutated',()=>{for(const lost of [false,true]){const s=session({lost});s.create();s.denied(id,'before listing');s.guard(listName(NAME));s.guard(listId(id));s.denied(id,'listed only');s.guard(inspectId(id));for(const a of mutations(id))s.guard(a);}});
test('F4 mutation authority needs exact full ID, reviewed image and execution label',()=>{
  for(const [why,inspection] of Object.entries({'other ID':proof(i=>i.Id=foreign),'short ID':proof(i=>i.Id=id.slice(0,12)),'other image':proof(i=>i.Image='sha256:'+'a'.repeat(64)),'other reviewed image':proof(i=>i.Image=REVIEWED_IMAGE.localIds[1]),'other execution label':proof(i=>i.Config.Labels[SYNTHETIC_LABEL]=OTHER),'no labels':proof(i=>delete i.Config.Labels),'no config':proof(i=>delete i.Config),'two rows':JSON.stringify([JSON.parse(proof())[0],JSON.parse(proof())[0]]),'empty rows':'[]','not JSON':'garbage'})){
    const s=session();s.create();s.daemon.inspection=inspection;s.guard(inspectId(id));s.denied(id,why);s.denied(foreign,why);
  }
});
test('F4 a later failed or mismatching inspection revokes authority',()=>{for(const later of [proof(i=>i.Config.Labels={}),null]){const s=session();s.create();s.guard(inspectId(id));s.daemon.inspection=later;if(later===null)assert.throws(()=>s.guard(inspectId(id)),/gone/);else s.guard(inspectId(id));s.denied(id,'revoked');}});
test('F4 a renamed container with this execution label stays removable by exact ID',()=>{const s=session();s.create();s.daemon.inspection=proof(i=>i.Name='/renamed');s.guard(inspectId(id));s.guard(['container','rm','--force',id]);});
test('F4 guard is bound to one execution and its generated name',()=>{
  const s=session();s.blocked(createArgs(),'no vacancy check');s.guard(listName(OTHER));s.blocked(createArgs(),'vacancy of another name');s.create();
  s.blocked(listName(OTHER),'other name after create');s.blocked(createArgs(),'second create');s.blocked(createArgs(OTHER),'second name');
  const other=session();other.blocked(inspectId(id),'ID from another guard');other.denied(id,'authority from another guard');
  const stale=session();stale.guard(listName(NAME));stale.daemon.listing=foreign;stale.guard(listName(NAME));stale.blocked(createArgs(),'vacancy no longer holds');
});
const [START,KILL,LOGS,RM]=mutations(id);
test('F4 verified ownership alone cannot start without the complete prestart inspection',()=>{
  const violations={network:i=>i.HostConfig.NetworkMode='host',privileged:i=>i.HostConfig.Privileged=true,writableRoot:i=>i.HostConfig.ReadonlyRootfs=false,groups:i=>i.HostConfig.GroupAdd=['0'],cgroupns:i=>i.HostConfig.CgroupnsMode='host',runtime:i=>i.HostConfig.Runtime='other',masked:i=>i.HostConfig.MaskedPaths=[],seccomp:i=>i.HostConfig.SecurityOpt.push('seccomp=unconfined'),mount:i=>i.HostConfig.Binds=['/x:/x'],memory:i=>i.HostConfig.Memory=0,user:i=>i.Config.User='0',workload:i=>i.Config.Cmd=['-e','other'],running:i=>{i.State.Status='running';i.State.Running=true;},exited:i=>i.State.Status='exited',renamed:i=>i.Name='/renamed'};
  for(const [why,edit] of Object.entries(violations)){const s=session();s.create();s.daemon.inspection=proof(edit);s.guard(inspectId(id));s.blocked(START,why);s.guard(RM);}
  const ownershipOnly=session();ownershipOnly.create();ownershipOnly.daemon.inspection=JSON.stringify([{Id:id,Image:image,Config:{Labels:{[SYNTHETIC_LABEL]:NAME}}}]);ownershipOnly.guard(inspectId(id));ownershipOnly.blocked(START,'ownership fields only');ownershipOnly.guard(LOGS);
});
test('F4 start and removal authority are single use and revocable',()=>{
  const s=session();s.create();s.guard(inspectId(id));s.guard(START);s.blocked(START,'second start');s.guard(KILL);s.guard(LOGS);s.guard(RM);s.denied(id,'after removal');
  const later=session();later.create();later.guard(inspectId(id));later.daemon.inspection=proof(i=>i.HostConfig.Privileged=true);later.guard(inspectId(id));later.blocked(START,'later unsafe inspection');
  const gone=session();gone.create();gone.guard(inspectId(id));gone.daemon.inspection=null;assert.throws(()=>gone.guard(inspectId(id)),/gone/);gone.denied(id,'failed inspection');
});
test('F4 owned synthetic container permits only the approved command shapes',()=>{
  const s=session();s.create();s.guard(inspectId(id));
  for(const a of [['container','rm',id],['container','rm','--force',id,foreign],['container','rm','--force',NAME],['container','rm','--force',id.slice(0,12)],['container','rm','--force','--volumes',id],['container','kill',id],['container','kill','--signal=TERM',id],['container','start','--attach',id],['container','stop',id],['container','rename',id,'x'],['container','update','--memory=1g',id],['container','exec',id,'sh'],['container','logs','--follow',id],['rm','--force',NAME]])s.blocked(a,a.join(' ').slice(0,60));
  for(const a of mutations(id))s.guard(a);
});
test('F4 ambiguous create cannot authorize an unrelated container',()=>{
  for(const edit of [i=>i.Config.Labels={},i=>i.Config.Labels[SYNTHETIC_LABEL]=OTHER,i=>i.Image='sha256:'+'a'.repeat(64)]){const s=session({lost:true});s.create();s.daemon.listing=foreign;s.daemon.inspection=proof(x=>{x.Id=foreign;edit(x);});s.guard(listName(NAME));s.denied(foreign,'candidate only');s.guard(inspectId(foreign));s.denied(foreign,'unproven');s.denied(id,'never listed');}
});
test('F4 authorization cannot carry into another execution',async()=>{
  const a=session();a.create();a.guard(inspectId(id));const b=session();b.blocked(inspectId(id),'other guard inspect');b.denied(id,'other guard');
  const f=fixture(),guard=guardDockerTransport(f.transport),through={transport:guard};
  await run(through);const sent=f.calls.length;
  const e=await failure(run(through));assert.equal(e.code,'NAME_COLLISION');assert.equal(e.evidence.cleanup.attempted,false);
  assert.deepEqual(f.calls.slice(sent).map(x=>x[0]),['image'],'only the read-only image inspection reaches the daemon');
  for(const x of mutations(id))assert.throws(()=>guard(x),/REJECTED/);
});
test('F4 harness reconciliation and rename cleanup work through the guard',async()=>{
  for(const [options,code] of [[{create:'late'},'CREATE_AMBIGUOUS'],[{create:'garbage'},'CREATE_AMBIGUOUS'],[{renameOnLogs:true},'IDENTITY_CHANGED'],[{bad:true},'PRESTART_REJECTED']]){const f=fixture(options);const e=await failure(run({transport:guardDockerTransport(f.transport)},'probe',{pollMs:5}));assert.equal(e.code,code);assert.equal(e.evidence.cleanup.confirmed,true,code);assert(f.ran('rm'));}
  const f=fixture({label:'someone-else'});await assert.rejects(run({transport:guardDockerTransport(f.transport)}),/CLEANUP_UNCONFIRMED/);assert(!f.ran('start')&&!f.ran('rm'));
  const g=fixture({create:'late',label:'someone-else'});const e=await failure(run({transport:guardDockerTransport(g.transport)},'probe',{pollMs:5}));assert.equal(e.code,'CLEANUP_UNCONFIRMED');assert.equal(e.evidence.containerId,null,'unproven discovery is not reported as ours');assert(!g.ran('rm'));
});
test('F7 success and failure carry identity and timing evidence without daemon output',async()=>{
  const r=await run(fixture());assert.equal(r.diagnosticCode,'OK');assert.equal(r.containerId,id);for(const k of ['imageInspectMs','createMs','startMs','workloadMs','cleanupMs','totalMs'])assert(Number.isInteger(r.timings[k]),k);
  const e=await failure(run(fixture({fail:{start:true}})));assert.equal(e.code,'START_FAILED');assert.equal(e.evidence.cause,'COMMAND_FAILED');assert.equal(e.evidence.containerId,id);assert(!JSON.stringify([e.message,e.evidence]).includes('secret'));
});
test('F7 only allowlisted probe diagnostics are forwarded',async()=>{
  assert.equal((await failure(run(fixture({exitCode:1,logs:'ARCHLOOM_PROBE_FAIL:CGROUP_LIMITS'})))).code,'PROBE_CHECK_CGROUP_LIMITS');
  const e=await failure(run(fixture({exitCode:1,logs:'ARCHLOOM_PROBE_FAIL:INJECTED_TEXT'})));assert.equal(e.code,'POSTRUN_REJECTED');assert(!JSON.stringify(e.evidence).includes('INJECTED'));
});
test('F8 internal lifetime expiry is accepted only in expiry mode',async()=>{assert.equal((await run(fixture({mode:'expiry'}),'expiry')).exitCode,124);await assert.rejects(run(fixture({mode:'timeout',exitCode:124}),'timeout'),/VERIFICATION_FAILED/);assert.equal((await failure(run(fixture({exitCode:124})))).code,'INTERNAL_LIFETIME_EXPIRED');});
test('F9 platform, Node version and reviewed provenance are required',()=>{
  assert.equal(verifyLocalImage(image,imageInspect()),true);
  for(const edit of [i=>i.Architecture='arm64',i=>i.Os='windows',i=>i.RepoDigests=['node@sha256:'+'a'.repeat(64)],i=>delete i.RepoDigests,i=>i.Config.Env=['NODE_VERSION=22.23.1'],i=>i.Config.Env=[]])assert.throws(()=>verifyLocalImage(image,imageInspect(edit)));
  const other='sha256:'+'a'.repeat(64);assert.throws(()=>verifyLocalImage(other,imageInspect(i=>i.Id=other)));
});
