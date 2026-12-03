import assert from 'node:assert/strict';
// Pure policy builder, not a container launcher. The image must already be
// reviewed by the local operator. A content identifier alone is not trust.
const imageId=x=>typeof x==='string'&&/^sha256:[a-f0-9]{64}$/.test(x);
const label=x=>typeof x==='string'&&/^archloom-synthetic-[a-f0-9]{32}$/.test(x);
export const SYNTHETIC_LABEL='io.archloom.synthetic';
// Owner-reviewed official image: docker.io/library/node:22.23.2-alpine, linux/amd64.
// localIds: manifest digest (containerd image store) or config digest (classic store).
export const REVIEWED_IMAGE=Object.freeze({
  repoDigest:'node@sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50',
  localIds:Object.freeze(['sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50','sha256:d8123cc242555fddfbc6735537cc6c78c3e33807fcf82b585c840e8cd36353d9']),
  os:'linux',architecture:'amd64',nodeVersion:'22.23.2'
});
// hostMs: harness workload deadline. lifetimeMs: in-container self-termination
// (exit 124) that applies even if the harness process dies.
export const MODES=Object.freeze({
  probe:Object.freeze({hostMs:10000,lifetimeMs:8000,exitCode:0}),
  timeout:Object.freeze({hostMs:1000,lifetimeMs:8000,exitCode:137}),
  expiry:Object.freeze({hostMs:10000,lifetimeMs:3000,exitCode:124})
});
const REQUIRED_MASKED=['/proc/acpi','/proc/kcore','/proc/keys','/proc/latency_stats','/proc/timer_list','/proc/scsi','/sys/firmware'];
const REQUIRED_READONLY=['/proc/bus','/proc/fs','/proc/irq','/proc/sys','/proc/sysrq-trigger'];
export const PROBE_CHECKS=Object.freeze(['IDENTITY','GROUPS','RUNTIME_VERSION','ENVIRONMENT','CAPABILITIES','NO_NEW_PRIVS','SECCOMP_MODE','SECCOMP_DENIAL','NETWORK_INTERFACES','NETWORK_ADDRESSES','NETWORK_ROUTES','ROOTFS','DOCKER_SOCKET','CGROUP_NAMESPACE','CGROUP_LIMITS','MASKED_PATHS','READONLY_PATHS','TMPFS_MOUNT','TMPFS_SIZE','TMPFS_NOEXEC','TMPFS_WRITE']);
// Runs inside the container. Prints only fixed check names, never values.
const probe=String.raw`
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const read=f=>fs.readFileSync(f,'utf8');
const status=read('/proc/self/status');
const mounts=read('/proc/self/mountinfo').trim().split('\n').map(l=>{const [a,b]=l.split(' - ');const x=a.split(' '),y=b.split(' ');return {at:x[4],options:x[5].split(','),type:y[0],superOptions:y[2].split(',')};});
const mount=at=>mounts.filter(m=>m.at===at).at(-1);
const check=(name,fn)=>{try{fn();}catch{console.log('ARCHLOOM_PROBE_FAIL:'+name);process.exit(1);}};
check('IDENTITY',()=>{assert.equal(process.getuid(),65534);assert.equal(process.getgid(),65534);});
check('GROUPS',()=>{assert(process.getgroups().every(g=>g===65534));const m=/^Groups:(.*)$/m.exec(status);assert(m&&m[1].trim().split(/\s+/).filter(Boolean).every(g=>g==='65534'));});
check('RUNTIME_VERSION',()=>{assert.equal(process.version,'v22.23.2');assert.equal(process.platform,'linux');assert.equal(process.arch,'x64');});
check('ENVIRONMENT',()=>{for(const k of Object.keys(process.env))assert(['PATH','HOSTNAME','HOME','NODE_VERSION','YARN_VERSION','LANG','TERM'].includes(k));});
check('CAPABILITIES',()=>{for(const k of ['CapInh','CapPrm','CapEff','CapBnd','CapAmb'])assert(new RegExp('^'+k+':\\s+0+$','m').test(status));});
check('NO_NEW_PRIVS',()=>assert(/^NoNewPrivs:\s+1$/m.test(status)));
check('SECCOMP_MODE',()=>assert(/^Seccomp:\s+2$/m.test(status)));
// The kernel permits user namespaces, so EPERM here comes from the seccomp filter.
check('SECCOMP_DENIAL',()=>{assert(Number(read('/proc/sys/user/max_user_namespaces'))>0);const r=spawnSync('/usr/bin/unshare',['-U','/bin/true'],{encoding:'utf8',timeout:2000,killSignal:'SIGKILL'});assert(!r.error&&r.status!==0&&/Operation not permitted/.test(r.stderr));});
// D3 network contract. Evidence must be readable and match the exact grammar;
// anything missing, truncated or unrecognised fails. '' is an empty table and is
// accepted only where netlink agrees that the table can be empty.
const lines=text=>{if(text==='')return [];assert(text.endsWith('\n'));return text.slice(0,-1).split('\n');};
const ip=(...a)=>{const r=spawnSync('/sbin/ip',a,{encoding:'utf8',timeout:2000,killSignal:'SIGKILL'});assert(!r.error&&r.status===0&&r.stderr==='');return lines(r.stdout);};
const each=(rows,pattern)=>assert(rows.every(l=>pattern.test(l)));
// Netlink covers every interface, up or down. Only 127.0.0.1/8 and ::1/128 on lo.
const addresses=()=>{const found=ip('-o','addr','show').map(l=>{const m=/^\d+: lo +(inet 127\.0\.0\.1\/8|inet6 ::1\/128) scope host (?:lo)?\\ +valid_lft forever preferred_lft forever$/.exec(l);assert(m);return m[1];});assert(new Set(found).size===found.length&&found.includes('inet 127.0.0.1/8'));return {ipv6:found.includes('inet6 ::1/128')};};
// Some kernels (Docker Desktop LinuxKit) create fallback tunnel devices in every
// network namespace. Only those names are tolerated, and only while down.
check('NETWORK_INTERFACES',()=>{const idle=['erspan0','gre0','gretap0','ip6_vti0','ip6gre0','ip6tnl0','ip_vti0','sit0','tunl0'];const names=fs.readdirSync('/sys/class/net');assert(names.includes('lo'));for(const n of names){if(n==='bonding_masters'){assert(fs.statSync('/sys/class/net/'+n).isFile());continue;}assert(n==='lo'||idle.includes(n));const m=/^0x([0-9a-f]{1,8})\n$/.exec(read('/sys/class/net/'+n+'/flags'));assert(m);const flags=parseInt(m[1],16);assert.equal(flags&0x9,n==='lo'?0x9:0);}});
check('NETWORK_ADDRESSES',()=>{const {ipv6}=addresses();const rows=lines(read('/proc/net/if_inet6'));each(rows,/^0{31}1 [0-9a-f]{2} 80 10 [0-9a-f]{2} +lo$/);assert.equal(rows.length,ipv6?1:0);});
check('NETWORK_ROUTES',()=>{const {ipv6}=addresses();
// IPv4 main table: header only.
const main=lines(read('/proc/net/route'));assert.equal(main.length,1);assert.equal(main[0].trim().split(/\s+/).join(' '),'Iface Destination Gateway Flags RefCnt Use Metric Mask MTU Window IRTT');
// IPv4, all tables: kernel loopback entries inside 127.0.0.0/8 on lo.
const four=ip('-4','route','show','table','all');each(four,/^(?:local|broadcast) 127(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?:\/(?:[89]|[12]\d|3[0-2]))? dev lo table local (?:proto kernel )?scope (?:host|link) +src 127\.0\.0\.1 *$/);assert(four.some(l=>l.startsWith('local 127.0.0.1 dev lo ')));
// IPv6, all tables: ::1/128 on lo, plus the kernel's unreachable ::/0 reject
// entry on lo (flags RTF_REJECT|RTF_NONEXTHOP, no next hop). Nothing else.
const own=/^0{31}1 80 0{32} 00 0{32} [0-9a-f]{8} [0-9a-f]{8} [0-9a-f]{8} 80200001 +lo$/,reject=/^0{32} 00 0{32} 00 0{32} ffffffff [0-9a-f]{8} [0-9a-f]{8} 00200200 +lo$/;
const six=lines(read('/proc/net/ipv6_route'));assert(six.every(l=>own.test(l)||reject.test(l)));assert.equal(six.some(l=>own.test(l)),ipv6);
const netlink=ip('-6','route','show','table','all');each(netlink,/^local ::1 dev lo table local +(?:proto kernel +)?metric \d+ *(?:pref medium *)?$/);assert.equal(netlink.length>0,ipv6);});
check('ROOTFS',()=>{assert.throws(()=>fs.writeFileSync('/archloom-probe','synthetic'),e=>['EROFS','EACCES'].includes(e.code));assert(mount('/').options.includes('ro'));});
check('DOCKER_SOCKET',()=>{assert(!fs.existsSync('/var/run/docker.sock'));assert(!fs.existsSync('/run/docker.sock'));});
check('CGROUP_NAMESPACE',()=>assert.equal(read('/proc/self/cgroup').trim(),'0::/'));
check('CGROUP_LIMITS',()=>{for(const [f,v] of [['memory.max','134217728'],['memory.swap.max','0'],['pids.max','32'],['cpu.max','50000 100000']])assert.equal(read('/sys/fs/cgroup/'+f).trim(),v);});
check('MASKED_PATHS',()=>{for(const f of ['/proc/kcore','/proc/keys','/proc/timer_list'])if(fs.existsSync(f))assert(fs.statSync(f).isCharacterDevice());assert.deepEqual(fs.readdirSync('/sys/firmware'),[]);});
check('READONLY_PATHS',()=>{for(const f of ['/proc/bus','/proc/fs','/proc/irq','/proc/sys','/proc/sysrq-trigger'])if(fs.existsSync(f))assert(mount(f)&&mount(f).options.includes('ro'));});
check('TMPFS_MOUNT',()=>{const m=mount('/tmp');assert(m&&m.type==='tmpfs');for(const o of ['rw','nosuid','nodev','noexec'])assert(m.options.includes(o));assert(m.superOptions.includes('size=16384k'));});
check('TMPFS_SIZE',()=>{const v=fs.statfsSync('/tmp');assert.equal(v.blocks*v.bsize,16777216);assert.equal(fs.statSync('/tmp').mode&0o7777,0o1777);});
check('TMPFS_NOEXEC',()=>{fs.writeFileSync('/tmp/archloom-exec','#!/bin/sh\nexit 0\n',{flag:'wx',mode:0o700});assert.throws(()=>execFileSync('/tmp/archloom-exec',{timeout:2000,killSignal:'SIGKILL'}),e=>e.code==='EACCES');fs.unlinkSync('/tmp/archloom-exec');});
check('TMPFS_WRITE',()=>{fs.writeFileSync('/tmp/archloom-probe','synthetic',{flag:'wx'});assert.equal(read('/tmp/archloom-probe'),'synthetic');fs.unlinkSync('/tmp/archloom-probe');assert(!fs.existsSync('/tmp/archloom-probe'));});
console.log('ARCHLOOM_SYNTHETIC_PROBE_PASS');
`;
export function isolatedSyntheticPlan({image,name,mode}){
  assert(imageId(image)&&label(name),'Reviewed local image ID and synthetic name required');
  assert(Object.hasOwn(MODES,mode),'Unknown synthetic workload');
  const {hostMs,lifetimeMs}=MODES[mode];
  const lifetime='setTimeout(()=>process.exit(124),'+lifetimeMs+')';
  // The probe unrefs its watchdog so a finished probe exits at once.
  const workload=mode==='probe'?lifetime+'.unref();'+probe:lifetime+';setInterval(()=>{},1000)';
  return Object.freeze({
    mode, image, name, timeoutMs:hostMs, lifetimeMs,
    args:Object.freeze(['create','--pull=never','--name',name,'--label',SYNTHETIC_LABEL+'='+name,'--runtime=runc','--cgroupns=private','--network=none','--ipc=private','--restart=no','--no-healthcheck','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges:true','--user=65534:65534','--pids-limit=32','--memory=128m','--memory-swap=128m','--cpus=0.5','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777','--workdir=/tmp','--env=HOME=/tmp','--entrypoint=/usr/local/bin/node',image,'-e',workload]),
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
  assert((h.GroupAdd??[]).length===0,'Supplemental groups configured');
  assert(h.CgroupnsMode==='private'&&h.CgroupParent==='','Cgroup namespace not private');
  assert(h.Runtime==='runc','Unexpected runtime');
  for(const [have,need] of [[h.MaskedPaths,REQUIRED_MASKED],[h.ReadonlyPaths,REQUIRED_READONLY]])assert(Array.isArray(have)&&need.every(x=>have.includes(x)),'Kernel path protection missing');
  assert(c.Labels?.[SYNTHETIC_LABEL]===plan.name,'Ownership label missing');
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
  assert(inspection.State.ExitCode===MODES[plan.mode].exitCode,'Unexpected synthetic exit code');
  return true;
}
export function executeLiveRuntime(){throw Error('LIVE_EXECUTION_DISABLED');}
