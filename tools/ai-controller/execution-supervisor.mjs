import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash, randomUUID} from 'node:crypto';
import {closeSync,lstatSync,openSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {MAX_MS,MAX_ROUNDS} from './controller.mjs';
import {sha} from '../ai-review/review-policy.mjs';

// DORMANT synthetic-only ledger. No production approval issuance, agent
// execution, provider calls, publication or automatic reclaim.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const pos=x=>Number.isSafeInteger(x)&&x>0;
const time=x=>Number.isSafeInteger(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER-MAX_MS;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const scopePath=p=>typeof p==='string'&&/^tools\/synthetic\/[a-zA-Z0-9_-]+\.test\.mjs$/.test(p);
function privateFile(file){
  assert(typeof file==='string'&&isAbsolute(file)&&resolve(file)===file&&file.endsWith('.sqlite'),'Absolute SQLite path required');
  const parent=dirname(file),d=lstatSync(parent);
  assert(d.isDirectory()&&!d.isSymbolicLink()&&realpathSync(parent)===parent&&(d.mode&0o077)===0&&d.uid===process.getuid(),'Private owner-only directory required');
  for(let p=parent;;p=dirname(p)){
    try{lstatSync(join(p,'.git'));throw Error('Outside Git worktrees required');}catch(e){if(e.code!=='ENOENT')throw e;}
    if(dirname(p)===p)break;
  }
  try{closeSync(openSync(file,'wx',0o600));}catch(e){if(e.code!=='EEXIST')throw e;}
  const f=lstatSync(file);
  assert(f.isFile()&&!f.isSymbolicLink()&&f.nlink===1&&f.uid===process.getuid()&&(f.mode&0o077)===0,'Private database required');
  return file;
}
function normalize(g){
  assert(g&&g.kind==='SYNTHETIC_ONLY'&&id(g.nonce)&&pos(g.pr)&&pos(g.ciRun)&&pos(g.ciAttempt)&&Number.isSafeInteger(g.stateVersion)&&g.stateVersion>=0,'Invalid synthetic grant');
  assert(['head','base','merge','spec','specBlob'].every(k=>sha(g[k]))&&new Set([g.head,g.base,g.merge]).size===3,'Invalid revision');
  assert(typeof g.reviewDigest==='string'&&/^[a-f0-9]{64}$/.test(g.reviewDigest),'Invalid review digest');
  assert(pos(g.round)&&g.round<=MAX_ROUNDS&&g.additionalBudget===0&&g.action==='SYNTHETIC_PROCESS','Invalid action or budget');
  assert(time(g.issuedAt)&&time(g.expiresAt)&&g.expiresAt>g.issuedAt&&g.expiresAt-g.issuedAt<=MAX_MS,'Invalid grant window');
  assert(Array.isArray(g.paths)&&g.paths.length>0&&g.paths.length<=10&&new Set(g.paths).size===g.paths.length&&g.paths.every(scopePath),'Synthetic scope only');
  return {kind:g.kind,nonce:g.nonce,pr:g.pr,head:g.head,base:g.base,merge:g.merge,spec:g.spec,specBlob:g.specBlob,ciRun:g.ciRun,ciAttempt:g.ciAttempt,stateVersion:g.stateVersion,reviewDigest:g.reviewDigest,round:g.round,additionalBudget:0,action:g.action,issuedAt:g.issuedAt,expiresAt:g.expiresAt,paths:[...g.paths].sort()};
}
export class SyntheticLeaseLedger{
  #db;
  constructor(file){
    this.#db=new DatabaseSync(privateFile(file),{allowExtension:false});
    try{
      this.#db.exec('PRAGMA busy_timeout=2000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');
      this.#tx(()=>{
        const v=this.#db.prepare('PRAGMA user_version').get().user_version;
        assert(v===0||v===2,'Unsupported lease schema; do not migrate active leases');
        if(v===0)this.#db.exec("CREATE TABLE grants(nonce TEXT PRIMARY KEY, pr INTEGER NOT NULL, digest TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0 CHECK(used IN(0,1))) STRICT; CREATE TABLE leases(pr INTEGER PRIMARY KEY, fence INTEGER NOT NULL CHECK(fence>0), owner TEXT NOT NULL, nonce TEXT NOT NULL REFERENCES grants(nonce), deadline INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN('RESERVED','STARTING','RUNNING','QUARANTINED','FINISHED')), process_id INTEGER, last_time INTEGER NOT NULL) STRICT; CREATE TABLE audit(seq INTEGER PRIMARY KEY, pr INTEGER NOT NULL, fence INTEGER NOT NULL, event TEXT NOT NULL, at INTEGER NOT NULL) STRICT; PRAGMA user_version=2;");
      });
    }catch(e){this.#db.close();throw e;}
  }
  #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const r=fn();this.#db.exec('COMMIT');return r;}catch(e){this.#db.exec('ROLLBACK');throw e;}}
  #row(pr){assert(pos(pr),'Invalid unit');return this.#db.prepare('SELECT * FROM leases WHERE pr=?').get(pr);}
  #audit(pr,fence,event,now){this.#db.prepare('INSERT INTO audit(pr,fence,event,at) VALUES(?,?,?,?)').run(pr,fence,event,now);}
  #match(token,now){
    assert(token&&pos(token.pr)&&pos(token.fence)&&id(token.owner)&&id(token.nonce)&&time(now),'Invalid lease token');
    const r=this.#row(token.pr);
    assert(r&&r.fence===token.fence&&r.owner===token.owner&&r.nonce===token.nonce&&r.deadline===token.deadline,'STALE_FENCE');
    assert(now>=r.last_time,'CLOCK_REGRESSION');
    return r;
  }
  // Test operator registration only. No proof of real developer identity or consent.
  registerSyntheticGrant(input){
    const g=normalize(input);
    this.#tx(()=>this.#db.prepare('INSERT INTO grants(nonce,pr,digest) VALUES(?,?,?)').run(g.nonce,g.pr,hash(g)));
    return Object.freeze(g);
  }
  reserve(input,{now,owner=randomUUID()}){
    const g=normalize(input);assert(time(now)&&id(owner)&&now>=g.issuedAt&&now<g.expiresAt,'Expired or invalid reservation');
    return this.#tx(()=>{
      const stored=this.#db.prepare('SELECT * FROM grants WHERE nonce=?').get(g.nonce);
      assert(stored&&stored.pr===g.pr&&stored.digest===hash(g)&&stored.used===0,'INVALID_OR_USED_GRANT');
      const old=this.#row(g.pr);
      assert(!old||old.status==='FINISHED','UNIT_BUSY_OR_QUARANTINED');
      assert(!old||now>=old.last_time,'CLOCK_REGRESSION');
      const fence=(old?.fence??0)+1;assert(pos(fence),'Fence overflow');
      assert(this.#db.prepare('UPDATE grants SET used=1 WHERE nonce=? AND used=0').run(g.nonce).changes===1,'GRANT_ALREADY_USED');
      this.#db.prepare("INSERT INTO leases(pr,fence,owner,nonce,deadline,status,process_id,last_time) VALUES(?,?,?,?,?,'RESERVED',NULL,?) ON CONFLICT(pr) DO UPDATE SET fence=excluded.fence,owner=excluded.owner,nonce=excluded.nonce,deadline=excluded.deadline,status='RESERVED',process_id=NULL,last_time=excluded.last_time").run(g.pr,fence,owner,g.nonce,g.expiresAt,now);
      this.#audit(g.pr,fence,'RESERVED',now);
      return Object.freeze({pr:g.pr,fence,owner,nonce:g.nonce,deadline:g.expiresAt});
    });
  }
  // Durable start intent must precede every synthetic spawn. A crash here
  // leaves an unreclaimable STARTING lease, even if no child was created.
  beginStart(token,now){
    return this.#tx(()=>{const r=this.#match(token,now);assert(r.status==='RESERVED'&&now<r.deadline,'NOT_STARTABLE');this.#db.prepare("UPDATE leases SET status='STARTING',last_time=? WHERE pr=?").run(now,r.pr);this.#audit(r.pr,r.fence,'STARTING',now);});
  }
  markRunning(token,{now,processId}){
    assert(pos(processId),'Invalid synthetic process identity');
    return this.#tx(()=>{const r=this.#match(token,now);assert(r.status==='STARTING'&&now<r.deadline,'NOT_STARTABLE');this.#db.prepare("UPDATE leases SET status='RUNNING',process_id=?,last_time=? WHERE pr=?").run(processId,now,r.pr);this.#audit(r.pr,r.fence,'RUNNING',now);});
  }
  checkFence(token,now){
    return this.#tx(()=>{const r=this.#match(token,now);assert(['RESERVED','STARTING','RUNNING'].includes(r.status)&&now<r.deadline,'LEASE_NOT_ACTIVE');this.#db.prepare('UPDATE leases SET last_time=? WHERE pr=?').run(now,r.pr);return true;});
  }
  quarantine(token,now){
    return this.#tx(()=>{const r=this.#match(token,now);assert(['RESERVED','STARTING','RUNNING'].includes(r.status),'NOT_QUARANTINABLE');this.#db.prepare("UPDATE leases SET status='QUARANTINED',last_time=? WHERE pr=?").run(now,r.pr);this.#audit(r.pr,r.fence,'QUARANTINED',now);});
  }
  // Synthetic observed-exit contract only; never trust this as OS proof in live mode.
  finishSynthetic(token,{now,processId,exitObserved}){
    return this.#tx(()=>{const r=this.#match(token,now);assert(r.status==='RUNNING'&&r.process_id===processId&&exitObserved===true&&now<r.deadline,'EXIT_NOT_VERIFIED');this.#db.prepare("UPDATE leases SET status='FINISHED',last_time=? WHERE pr=?").run(now,r.pr);this.#audit(r.pr,r.fence,'FINISHED',now);});
  }
  // Explicit recovery on owner-trusted local supervisor startup. Never
  // infer death from elapsed time or PID absence, never kill a saved PID.
  // This may quarantine a still-running worker, but cannot release its lease.
  recoverUncertain(pr,now){
    assert(time(now),'Invalid recovery clock');
    return this.#tx(()=>{const r=this.#row(pr);assert(r,'Unknown execution unit');assert(now>=r.last_time,'CLOCK_REGRESSION');if(['RESERVED','STARTING','RUNNING'].includes(r.status)){this.#db.prepare("UPDATE leases SET status='QUARANTINED',last_time=? WHERE pr=?").run(now,pr);this.#audit(pr,r.fence,'RECOVERY_QUARANTINE',now);}return this.#row(pr).status;});
  }
  read(pr){return this.#tx(()=>{const r=this.#row(pr);return r?{...r}:null;});}
  history(pr){assert(pos(pr));return this.#tx(()=>this.#db.prepare('SELECT fence,event,at FROM audit WHERE pr=? ORDER BY seq').all(pr));}
  close(){this.#db.close();}
}
export function executeLiveAgent(){throw Error('LIVE_EXECUTION_DISABLED');}
