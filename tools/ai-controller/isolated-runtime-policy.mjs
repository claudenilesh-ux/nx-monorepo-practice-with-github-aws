import assert from 'node:assert/strict';
// Pure policy builder, not a container launcher. The image must already be
// reviewed by the local operator. A content identifier alone is not trust.
const imageId=x=>typeof x==='string'&&/^sha256:[a-f0-9]{64}$/.test(x);
const label=x=>typeof x==='string'&&/^archloom-synthetic-[a-f0-9]{32}$/.test(x);
const probe=String.raw`
const fs=require('node:fs');
const assert=require('node:assert/strict');
assert.equal(process.getuid(),65534);
assert.equal(process.getgid(),65534);
for(const k of Object.keys(process.env))assert(['PATH','HOSTNAME','HOME','NODE_VERSION','YARN_VERSION','LANG','TERM'].includes(k),'Unexpected environment key');
const status=fs.readFileSync('/proc/self/status','utf8');
for(const k of ['CapEff','CapPrm','CapBnd'])assert(new RegExp('^'+k+':\\s+0+$','m').test(status),'Capabilities present');
assert(/^NoNewPrivs:\s+1$/m.test(status),'NoNewPrivs missing');
const net=fs.readdirSync('/sys/class/net');assert.deepEqual(net.sort(),['lo']);
assert.throws(()=>fs.writeFileSync('/archloom-probe','synthetic'),e=>['EROFS','EACCES'].includes(e.code));
const mounts=fs.readFileSync('/proc/self/mountinfo','utf8').split('\n');
const root=mounts.find(x=>x.split(' ')[4]==='/');assert(root&&root.split(' ')[5].split(',').includes('ro'));
assert(!fs.existsSync('/var/run/docker.sock'));assert(!fs.existsSync('/run/docker.sock'));
fs.writeFileSync('/tmp/archloom-probe','synthetic',{flag:'wx'});assert.equal(fs.readFileSync('/tmp/archloom-probe','utf8'),'synthetic');fs.unlinkSync('/tmp/archloom-probe');
console.log('ARCHLOOM_SYNTHETIC_PROBE_PASS');
`;
export function isolatedSyntheticPlan({image,name,mode}){
  assert(imageId(image)&&label(name),'Reviewed local image ID and synthetic name required');
  assert(mode==='probe'||mode==='timeout','Unknown synthetic workload');
  const workload=mode==='probe'?probe:'setInterval(()=>{},1000)';
  return Object.freeze({
    mode, image, name, timeoutMs:mode==='probe'?10000:1000,
    args:Object.freeze(['create','--pull=never','--name',name,'--network=none','--ipc=private','--restart=no','--no-healthcheck','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges:true','--user=65534:65534','--pids-limit=32','--memory=128m','--memory-swap=128m','--cpus=0.5','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777','--workdir=/tmp','--env=HOME=/tmp','--entrypoint=/usr/local/bin/node',image,'-e',workload]),
    cleanupArgs:Object.freeze(['rm','--force',name]),
    inspectArgs:Object.freeze(['container','inspect',name]),
    executionEnabled:false,agentExecution:false,paidApi:false,publish:false,merge:false
  });
}
// Strict evidence validator for synthetic Docker inspection, not proof of
// production sandbox security. Container output is untrusted.
export function verifySyntheticInspection(plan,inspection,{phase='exited'}={}){
  assert(['created','running','exited'].includes(phase),'Invalid phase');
  plan=isolatedSyntheticPlan({image:plan.image,name:plan.name,mode:plan.mode});
  assert(inspection&&inspection.Name==='/'+plan.name&&inspection.Image===plan.image,'Wrong container or image');
  const h=inspection.HostConfig,c=inspection.Config;
  assert(h&&c&&c.User==='65534:65534'&&c.Entrypoint?.length===1&&c.Entrypoint[0]==='/usr/local/bin/node','Wrong user or entrypoint');
  assert(c.WorkingDir==='/tmp'&&c.Healthcheck?.Test?.length===1&&c.Healthcheck.Test[0]==='NONE','Unexpected workdir or healthcheck');
  assert(h.RestartPolicy?.Name==='no'&&h.AutoRemove===false,'Unsafe restart or auto removal');
  assert(h.PidMode===''&&h.IpcMode==='private'&&h.UTSMode===''&&(!h.UsernsMode||h.UsernsMode===''),'Unexpected namespaces');
  assert(h.NetworkMode==='none'&&h.ReadonlyRootfs===true&&h.Privileged===false,'Unsafe container isolation');
  assert(h.CapDrop?.length===1&&h.CapDrop[0]==='ALL'&&(!h.CapAdd||h.CapAdd.length===0),'Unsafe capabilities');
  assert(h.SecurityOpt?.length===1&&['no-new-privileges:true','no-new-privileges'].includes(h.SecurityOpt[0]),'Unsafe privilege options');
  assert(h.PidsLimit===32&&h.Memory===134217728&&h.MemorySwap===134217728&&h.NanoCpus===500000000,'Wrong resource limits');
  assert((h.Binds??[]).length===0&&(h.Mounts??[]).length===0&&(h.VolumesFrom??[]).length===0&&(h.Devices??[]).length===0&&(h.DeviceRequests??[]).length===0,'Host access configured');
  assert((h.PortBindings===null||Object.keys(h.PortBindings??{}).length===0)&&h.PublishAllPorts===false,'Unexpected published ports');
  assert(!['host','container'].some(x=>h.PidMode===x||h.PidMode?.startsWith(x+':')||h.IpcMode===x||h.IpcMode?.startsWith(x+':')||h.UTSMode===x||h.UTSMode?.startsWith(x+':')),'Shared host namespaces');
  assert(Object.keys(h.Tmpfs??{}).length===1&&h.Tmpfs['/tmp']==='rw,noexec,nosuid,nodev,size=16m,mode=1777','Unexpected tmpfs');
  assert((inspection.Mounts??[]).every(m=>m.Type==='tmpfs'&&m.Destination==='/tmp'),'Unexpected mount');
  assert(c.Cmd?.length===2&&c.Cmd[0]==='-e'&&c.Cmd[1]===plan.args.at(-1),'Unexpected workload');
  assert(Array.isArray(c.Env)&&c.Env.every(e=>typeof e==='string'&&/^(PATH|HOSTNAME|HOME|NODE_VERSION|YARN_VERSION|LANG|TERM)=/.test(e))&&new Set(c.Env.map(e=>e.split('=')[0])).size===c.Env.length&&c.Env.includes('HOME=/tmp'),'Unexpected environment');
  assert(inspection.State?.Status===phase&&inspection.State.Running===(phase==='running')&&!inspection.State.OOMKilled&&!inspection.State.Error,'Unexpected process state');
  if(phase!=='exited')return true;
  if(plan.mode==='probe')assert(inspection.State.ExitCode===0,'Probe failed');
  else assert(inspection.State.ExitCode===137,'Expected killed synthetic workload');
  return true;
}
export function executeLiveRuntime(){throw Error('LIVE_EXECUTION_DISABLED');}
