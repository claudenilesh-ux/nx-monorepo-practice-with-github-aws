import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import {isolatedSyntheticPlan,verifySyntheticInspection,executeLiveRuntime} from './isolated-runtime-policy.mjs';
const image='sha256:'+'a'.repeat(64),name='archloom-synthetic-'+'b'.repeat(32);
const plan=mode=>isolatedSyntheticPlan({image,name,mode});
const evidence=p=>({Name:'/'+p.name,Image:p.image,Config:{User:'65534:65534',Entrypoint:['/usr/local/bin/node'],WorkingDir:'/tmp',Healthcheck:{Test:['NONE']},Cmd:['-e',p.args.at(-1)],Env:['HOME=/tmp','PATH=/usr/bin'],Labels:{'io.archloom.synthetic':p.name}},HostConfig:{GroupAdd:null,CgroupnsMode:'private',CgroupParent:'',Runtime:'runc',MaskedPaths:['/proc/acpi','/proc/kcore','/proc/keys','/proc/latency_stats','/proc/timer_list','/proc/scsi','/sys/firmware'],ReadonlyPaths:['/proc/bus','/proc/fs','/proc/irq','/proc/sys','/proc/sysrq-trigger'],RestartPolicy:{Name:'no'},AutoRemove:false,NetworkMode:'none',ReadonlyRootfs:true,Privileged:false,CapDrop:['ALL'],CapAdd:null,SecurityOpt:['no-new-privileges:true'],PidsLimit:32,Memory:134217728,MemorySwap:134217728,NanoCpus:500000000,Binds:null,Mounts:null,VolumesFrom:null,Devices:[],DeviceRequests:null,PortBindings:{},PublishAllPorts:false,PidMode:'',IpcMode:'private',UTSMode:'',Tmpfs:{'/tmp':'rw,noexec,nosuid,nodev,size=16m,mode=1777'}},Mounts:[],State:{OOMKilled:false,Error:'',Running:false,Status:'exited',ExitCode:p.mode==='probe'?0:137}});
test('fixed container plans use immutable image, no pull, no network and no shell',()=>{const p=plan('probe');for(const x of ['--pull=never','--network=none','--read-only','--cap-drop=ALL','--user=65534:65534','--pids-limit=32'])assert(p.args.includes(x));assert(!p.args.includes('--privileged'));assert.equal(p.agentExecution,false);assert.equal(p.paidApi,false);assert(Object.isFrozen(p.args));});
test('reject mutable image tags, arbitrary names and agent commands',()=>{for(const x of [{image:'node:latest'},{name:'--privileged'},{mode:'claude'},{mode:'codex'}])assert.throws(()=>isolatedSyntheticPlan({image,name,mode:'probe',...x}));});
test('clean synthetic probe and timeout inspection accepted',()=>{for(const m of ['probe','timeout']){const p=plan(m);assert.equal(verifySyntheticInspection(p,evidence(p)),true);}});
test('reject mismatched image, workload or running container',()=>{const p=plan('probe');for(const edit of [e=>e.Image='sha256:'+'c'.repeat(64),e=>e.Config.Cmd=['-e','other'],e=>e.State.Running=true,e=>e.State.ExitCode=1]){const e=evidence(p);edit(e);assert.throws(()=>verifySyntheticInspection(p,e));}});
test('reject privileged mode, network access and writable root',()=>{const p=plan('probe');for(const edit of [h=>h.Privileged=true,h=>h.NetworkMode='host',h=>h.ReadonlyRootfs=false,h=>h.CapAdd=['SYS_ADMIN'],h=>h.SecurityOpt=[]]){const e=evidence(p);edit(e.HostConfig);assert.throws(()=>verifySyntheticInspection(p,e));}});
test('reject host mounts, devices, ports and host namespace sharing',()=>{const p=plan('probe');for(const edit of [h=>h.Binds=['/host:/host'],h=>h.Devices=[{}],h=>h.DeviceRequests=[{}],h=>h.PublishAllPorts=true,h=>h.PidMode='host',h=>h.IpcMode='container:other',h=>h.UTSMode='host']){const e=evidence(p);edit(e.HostConfig);assert.throws(()=>verifySyntheticInspection(p,e));}});
test('reject excessive resources, unexpected tmpfs and environment keys',()=>{const p=plan('probe');for(const edit of [e=>e.HostConfig.PidsLimit=0,e=>e.HostConfig.Memory=0,e=>e.HostConfig.NanoCpus=0,e=>e.HostConfig.Tmpfs['/extra']='rw',e=>e.Config.Env.push('SYNTHETIC_UNEXPECTED=1')]){const e=evidence(p);edit(e);assert.throws(()=>verifySyntheticInspection(p,e));}});
test('timeout requires observed killed exit and live runtime remains disabled',()=>{const p=plan('timeout'),e=evidence(p);e.State.ExitCode=0;assert.throws(()=>verifySyntheticInspection(p,e));assert.throws(()=>executeLiveRuntime({enabled:true}),/LIVE_EXECUTION_DISABLED/);});

test('prestart inspection rejects inherited healthcheck and unsafe restart',()=>{const p=plan('probe'),e=evidence(p);e.State.Status='created';assert(verifySyntheticInspection(p,e,{phase:'created'}));for(const edit of [x=>x.Config.Healthcheck.Test=['CMD','other'],x=>x.HostConfig.RestartPolicy.Name='always',x=>x.HostConfig.AutoRemove=true,x=>x.Config.WorkingDir='/']){const n=structuredClone(e);edit(n);assert.throws(()=>verifySyntheticInspection(p,n,{phase:'created'}));}});
test('OOM exit cannot masquerade as intentional timeout',()=>{const p=plan('timeout'),e=evidence(p);e.State.OOMKilled=true;assert.throws(()=>verifySyntheticInspection(p,e));});

test('F5 groups, cgroup namespace, runtime, kernel paths, seccomp and label are validated',()=>{const p=plan('probe');assert(p.args.includes('--cgroupns=private')&&p.args.includes('--runtime=runc'));for(const edit of [e=>e.HostConfig.GroupAdd=['0'],e=>e.HostConfig.CgroupnsMode='host',e=>e.HostConfig.CgroupParent='/other',e=>e.HostConfig.Runtime='other',e=>e.HostConfig.MaskedPaths=[],e=>e.HostConfig.ReadonlyPaths=null,e=>e.HostConfig.SecurityOpt.push('seccomp=unconfined'),e=>e.Config.Labels={}]){const e=evidence(p);edit(e);assert.throws(()=>verifySyntheticInspection(p,e));}});

// Network views as captured from a hardened container on the reviewed daemon.
const tunnels={erspan0:'0x1002',gre0:'0x80',gretap0:'0x1002',ip6_vti0:'0x80',ip6gre0:'0x80',ip6tnl0:'0x80',ip_vti0:'0x80',sit0:'0x80',tunl0:'0x80'};
const zero='0'.repeat(32),one='0'.repeat(31)+'1';
const reject6=zero+' 00 '+zero+' 00 '+zero+' ffffffff 00000001 00000000 00200200       lo\n';
const own6=one+' 80 '+zero+' 00 '+zero+' 00000000 00000002 00000000 80200001       lo\n';
const addr4='1: lo    inet 127.0.0.1/8 scope host lo\\       valid_lft forever preferred_lft forever\n';
const addr6='1: lo    inet6 ::1/128 scope host \\       valid_lft forever preferred_lft forever\n';
const routes4='local 127.0.0.0/8 dev lo table local scope host  src 127.0.0.1 \nlocal 127.0.0.1 dev lo table local scope host  src 127.0.0.1 \nbroadcast 127.255.255.255 dev lo table local scope link  src 127.0.0.1 \n';
const routes6='local ::1 dev lo table local  metric 0 \n';
const header4='Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT   \n';
const ADDR='-o addr show',R4='-4 route show table all',R6='-6 route show table all';
const flagsFile=n=>'/sys/class/net/'+n+'/flags',MAIN='/proc/net/route',IF6='/proc/net/if_inet6',FIB6='/proc/net/ipv6_route';
const ran=stdout=>({status:0,stdout,stderr:''});
// Executes the real probe source against a simulated container kernel view.
function runProbe(edit=()=>{}){
  const view={status:'Groups:\t65534\nCapInh:\t0\nCapPrm:\t0\nCapEff:\t0\nCapBnd:\t0\nCapAmb:\t0\nNoNewPrivs:\t1\nSeccomp:\t2\n',
    files:{'/proc/self/cgroup':'0::/\n','/proc/sys/user/max_user_namespaces':'100\n','/sys/fs/cgroup/memory.max':'134217728\n','/sys/fs/cgroup/memory.swap.max':'0\n','/sys/fs/cgroup/pids.max':'32\n','/sys/fs/cgroup/cpu.max':'50000 100000\n',
      ...Object.fromEntries(Object.entries({lo:'0x9',...tunnels}).map(([n,f])=>[flagsFile(n),f+'\n'])),[MAIN]:header4,[IF6]:one+' 01 80 10 80       lo\n',[FIB6]:reject6+own6+reject6},
    net:['bonding_masters','lo',...Object.keys(tunnels)],bondingIsFile:true,ip:{[ADDR]:ran(addr4+addr6),[R4]:ran(routes4),[R6]:ran(routes6)},
    tmp:'rw,nosuid,nodev,noexec - tmpfs tmpfs rw,size=16384k',unshare:{status:1,stderr:'unshare: Operation not permitted'}};
  edit(view);
  const mountinfo=['/ ro - overlay overlay rw','/tmp '+view.tmp,...['/proc/bus','/proc/fs','/proc/irq','/proc/sys','/proc/sysrq-trigger'].map(x=>x+' ro - proc proc rw')].map(x=>{const [at,...rest]=x.split(' ');return '1 1 0:1 / '+at+' '+rest.join(' ');}).join('\n');
  const written=new Map(),error=code=>Object.assign(Error(code),{code});
  const fs={readFileSync:f=>{const v=written.get(f)??(f==='/proc/self/status'?view.status:f==='/proc/self/mountinfo'?mountinfo:view.files[f]);if(v===undefined)throw error('ENOENT');return v;},
    writeFileSync:(f,d)=>{if(!f.startsWith('/tmp/'))throw error('EROFS');written.set(f,d);},unlinkSync:f=>written.delete(f),existsSync:f=>written.has(f)||f.startsWith('/proc/'),
    readdirSync:f=>{if(f!=='/sys/class/net')return [];if(!view.net)throw error('EACCES');return view.net;},statSync:()=>({mode:0o41777,isCharacterDevice:()=>true,isFile:()=>view.bondingIsFile}),statfsSync:()=>({blocks:4096,bsize:4096})};
  const out=[],exit=Symbol('exit');
  // Arrays cross the vm realm, so compare them by value.
  const simAssert=Object.assign((...a)=>assert(...a),assert,{deepEqual:(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b))});
  const spawnSync=(cmd,args)=>cmd==='/usr/bin/unshare'?view.unshare:cmd==='/sbin/ip'?view.ip[args.join(' ')]:assert.fail('Unexpected command');
  const require=n=>n==='node:fs'?fs:n==='node:assert/strict'?simAssert:{spawnSync,execFileSync:()=>{throw error('EACCES');}};
  try{vm.runInNewContext(plan('probe').args.at(-1),{require,console:{log:x=>out.push(x)},setTimeout:()=>({unref(){}}),process:{getuid:()=>65534,getgid:()=>65534,getgroups:()=>[65534],version:'v22.23.2',platform:'linux',arch:'x64',env:{HOME:'/tmp'},exit:()=>{throw exit;}}});}
  catch(e){if(e!==exit)throw e;}
  return out.join('\n');
}
test('F5 probe requires seccomp filtering and an actual denied syscall',()=>{assert.equal(runProbe(),'ARCHLOOM_SYNTHETIC_PROBE_PASS');assert.equal(runProbe(v=>v.status=v.status.replace('Seccomp:\t2','Seccomp:\t0')),'ARCHLOOM_PROBE_FAIL:SECCOMP_MODE');assert.equal(runProbe(v=>v.unshare={status:0,stderr:''}),'ARCHLOOM_PROBE_FAIL:SECCOMP_DENIAL');assert.equal(runProbe(v=>v.status=v.status.replace('Groups:\t65534','Groups:\t0 65534')),'ARCHLOOM_PROBE_FAIL:GROUPS');});
test('F6 probe verifies cgroup v2 limits and tmpfs mount options from inside',()=>{for(const f of ['memory.max','memory.swap.max','pids.max','cpu.max'])assert.equal(runProbe(v=>v.files['/sys/fs/cgroup/'+f]='max\n'),'ARCHLOOM_PROBE_FAIL:CGROUP_LIMITS');assert.equal(runProbe(v=>v.files['/proc/self/cgroup']='0::/docker/x\n'),'ARCHLOOM_PROBE_FAIL:CGROUP_NAMESPACE');for(const o of ['nosuid,','nodev,',',noexec',',size=16384k'])assert.equal(runProbe(v=>v.tmp=v.tmp.replace(o,'')),'ARCHLOOM_PROBE_FAIL:TMPFS_MOUNT');});
function rejects(check,cases){for(const [label,edit] of Object.entries(cases))assert.equal(runProbe(edit),'ARCHLOOM_PROBE_FAIL:'+check,label);}
const file=(f,value)=>v=>v.files[f]=value,missing=f=>v=>delete v.files[f],append=(f,value)=>v=>v.files[f]+=value;
const command=(k,value)=>v=>v.ip[k]=value,also=(k,value)=>v=>v.ip[k].stdout+=value;
const unusable=k=>({['non-zero exit '+k]:command(k,{status:1,stdout:'',stderr:''}),['spawn error '+k]:command(k,{error:Error('x'),status:null,stdout:'',stderr:''}),['stderr output '+k]:command(k,{status:0,stdout:'',stderr:'warning'}),['malformed '+k]:command(k,ran('garbage\n')),['blank line '+k]:also(k,'\n'),['truncated '+k]:v=>v.ip[k].stdout=v.ip[k].stdout.slice(0,-1)});
const noIpv6=v=>{v.ip[ADDR]=ran(addr4);v.ip[R6]=ran('');v.files[IF6]='';v.files[FIB6]='';};

test('D3 captured loopback view with idle tunnels is accepted',()=>assert.equal(runProbe(),'ARCHLOOM_SYNTHETIC_PROBE_PASS'));
test('D3 interface flags are parsed strictly',()=>rejects('NETWORK_INTERFACES',{
  'missing tunnel flags':missing(flagsFile('tunl0')),'missing lo flags':missing(flagsFile('lo')),
  ...Object.fromEntries(['','\n','garbage\n','0x\n','128\n','0x80','0x80 x\n','0X80\n','-0x80\n','0x100000000\n'].map(x=>['flags '+JSON.stringify(x),file(flagsFile('tunl0'),x)]))}));
test('D3 only loopback and idle allowlisted tunnels are accepted',()=>rejects('NETWORK_INTERFACES',{
  ...Object.fromEntries(Object.keys(tunnels).map(n=>['active '+n,file(flagsFile(n),'0x81\n')])),
  'unexpected idle name':v=>{v.net.push('eth0');v.files[flagsFile('eth0')]='0x0\n';},'unexpected active name':v=>{v.net.push('eth0');v.files[flagsFile('eth0')]='0x1043\n';},
  'tunnel claiming loopback':file(flagsFile('tunl0'),'0x8\n'),'lo missing':v=>v.net=v.net.filter(n=>n!=='lo'),'lo down':file(flagsFile('lo'),'0x8\n'),'lo without loopback flag':file(flagsFile('lo'),'0x1\n'),
  'empty directory':v=>v.net=[],'unreadable directory':v=>v.net=null,'bonding_masters not a file':v=>v.bondingIsFile=false}));
test('D3 netlink addresses must be exactly loopback on lo',()=>rejects('NETWORK_ADDRESSES',{
  ...unusable(ADDR),'empty':command(ADDR,ran('')),'IPv4 loopback absent':command(ADDR,ran(addr6)),'duplicate':also(ADDR,addr4),
  'non-loopback IPv4 on lo':also(ADDR,addr4.replace('127.0.0.1/8','10.0.0.1/8')),'other 127 address':also(ADDR,addr4.replace('127.0.0.1/8','127.0.0.2/8')),'wider prefix':command(ADDR,ran(addr4.replace('/8','/0')+addr6)),
  'non-loopback IPv6 on lo':also(ADDR,addr6.replace('::1/128','2001:db8::1/128')),'global scope':command(ADDR,ran(addr4.replace('scope host','scope global')+addr6)),
  'IPv4 on idle tunnel':also(ADDR,'2: tunl0    inet 10.0.0.1/32 scope global tunl0\\       valid_lft forever preferred_lft forever\n'),'loopback address on tunnel':also(ADDR,addr4.replace('lo    ','tunl0    '))}));
test('D3 procfs IPv6 addresses must agree with netlink',()=>rejects('NETWORK_ADDRESSES',{
  'missing':missing(IF6),'empty while netlink reports ::1':file(IF6,''),'entry while netlink reports none':v=>v.ip[ADDR]=ran(addr4),
  'malformed':file(IF6,'garbage\n'),'truncated':v=>v.files[IF6]=v.files[IF6].slice(0,-1),'duplicate':v=>v.files[IF6]+=v.files[IF6],
  'non-loopback address on lo':append(IF6,'20010db8000000000000000000000001 01 80 00 80       lo\n'),'address on tunnel':append(IF6,one+' 02 80 10 80    tunl0\n')}));
test('D3 IPv4 main route table must be a well-formed empty table',()=>rejects('NETWORK_ROUTES',{
  'missing':missing(MAIN),'empty file':file(MAIN,''),'wrong header':file(MAIN,'Iface\n'),'truncated':file(MAIN,header4.slice(0,-1)),
  'route on interface':append(MAIN,'eth0\t00000000\t010011AC\t0003\t0\t0\t0\t00000000\t0\t0\t0\n'),'default route on lo':append(MAIN,'lo\t00000000\t00000000\t0001\t0\t0\t0\t00000000\t0\t0\t0\n')}));
test('D3 IPv4 routes in every table must stay inside loopback on lo',()=>rejects('NETWORK_ROUTES',{
  ...unusable(R4),'empty while 127.0.0.1 exists':command(R4,ran('')),
  ...Object.fromEntries(['default dev lo scope link ','local 10.0.0.0/8 dev lo table local scope host  src 127.0.0.1 ','local 127.0.0.0/7 dev lo table local scope host  src 127.0.0.1 ','local 127.0.0.999 dev lo table local scope host  src 127.0.0.1 ','local 127.0.0.1 dev tunl0 table local scope host  src 127.0.0.1 ','local 127.0.0.1 dev lo table local scope host  src 10.0.0.1 ','127.0.0.0/8 via 10.0.0.1 dev lo ','unicast 127.0.0.0/8 dev lo table 5 scope link  src 127.0.0.1 '].map(x=>[x,also(R4,x+'\n')]))}));
test('D3 IPv6 routes must be ::1 on lo or the kernel reject entry',()=>rejects('NETWORK_ROUTES',{
  'missing':missing(FIB6),'empty while ::1 exists':file(FIB6,''),'::1 entry absent':file(FIB6,reject6),'malformed':file(FIB6,'garbage\n'),'truncated':v=>v.files[FIB6]=v.files[FIB6].slice(0,-1),
  'non-loopback destination on lo':append(FIB6,own6.replace(one,'20010db8'+'0'.repeat(24))),'wider ::1 prefix':append(FIB6,own6.replace(' 80 ',' 00 ')),
  'usable default on lo':append(FIB6,reject6.replace('00200200','00000001')),'default with gateway':append(FIB6,zero+' 00 '+zero+' 00 fe80'+'0'.repeat(27)+'1 00000400 00000001 00000000 00000003       lo\n'),
  'reject entry on tunnel':append(FIB6,reject6.replace('      lo','   tunl0')),'::1 on tunnel':append(FIB6,own6.replace('      lo','   tunl0')),
  ...unusable(R6),'netlink empty while ::1 exists':command(R6,ran('')),'netlink default on lo':also(R6,'default dev lo  metric 1024 \n'),'netlink prefix on lo':also(R6,'2001:db8::/32 dev lo  metric 1024 \n'),'netlink ::1 on tunnel':also(R6,routes6.replace('dev lo','dev tunl0'))}));
test('D3 empty IPv6 tables are valid only when netlink reports no IPv6',()=>{
  assert.equal(runProbe(noIpv6),'ARCHLOOM_SYNTHETIC_PROBE_PASS');
  assert.equal(runProbe(v=>{noIpv6(v);v.files[FIB6]=reject6;}),'ARCHLOOM_SYNTHETIC_PROBE_PASS');
  rejects('NETWORK_ADDRESSES',{'unreadable is not empty':v=>{noIpv6(v);delete v.files[IF6];}});
  rejects('NETWORK_ROUTES',{'missing route file is not empty':v=>{noIpv6(v);delete v.files[FIB6];},'failed netlink is not empty':v=>{noIpv6(v);v.ip[R6]={status:1,stdout:'',stderr:''};},'::1 route without address':v=>{noIpv6(v);v.files[FIB6]=own6;},'netlink route without address':v=>{noIpv6(v);v.ip[R6]=ran(routes6);}});
});
test('F8 fixed hanging workload terminates itself at its internal lifetime',()=>{for(const m of ['probe','timeout','expiry'])assert(plan(m).args.at(-1).startsWith('setTimeout(()=>process.exit(124),'+plan(m).lifetimeMs+')'));const s=performance.now();const r=spawnSync(process.execPath,['-e',plan('expiry').args.at(-1)],{timeout:10000,env:{}});assert.equal(r.status,124);assert(performance.now()-s>=plan('expiry').lifetimeMs);});
