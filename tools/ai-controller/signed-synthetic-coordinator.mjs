import assert from 'node:assert/strict';
import {createHash,createPublicKey,verify,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {closeSync,lstatSync,openSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {MAX_MS,MAX_ROUNDS,createState,transition} from './controller.mjs';
import {sha,repositoryId} from '../ai-review/review-policy.mjs';

// Synthetic-only authenticated reservation model. No provider access, real
// operator enrollment, execution, publication or migration of live databases.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const clock=x=>integer(x)&&x<=Number.MAX_SAFE_INTEGER-MAX_MS;
const digest=x=>createHash('sha256').update(x).digest('hex');
const pathOk=x=>typeof x==='string'&&/^tools\/synthetic\/[A-Za-z0-9_-]{1,80}\.test\.mjs$/.test(x);
const keys=['kind','repositoryId','nonce','pr','head','base','merge','spec','specPath','specBlob','ciRun','ciAttempt','reviewDigest','stateVersion','round','paths','issuedAt','expiresAt','additionalBudget','action'];
function canonicalGrant(g){
  assert(g&&Object.getPrototypeOf(g)===Object.prototype&&Object.keys(g).length===keys.length&&keys.every(k=>Object.hasOwn(g,k)),'Invalid grant shape');
  assert(Reflect.ownKeys(g).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(g,k),'value')),'Plain grant data required');
  assert(Array.isArray(g.paths)&&g.paths.length<=10&&Object.getPrototypeOf(g.paths)===Array.prototype&&Reflect.ownKeys(g.paths).length===g.paths.length+1&&Array.from({length:g.paths.length},(_,i)=>Object.getOwnPropertyDescriptor(g.paths,String(i))).every(d=>d&&Object.hasOwn(d,'value')),'Plain path data required');
  assert(g.kind==='SYNTHETIC_SIGNED_V1'&&g.repositoryId===repositoryId&&id(g.nonce)&&integer(g.pr)&&g.pr>0,'Invalid grant identity');
  assert(['head','base','merge','spec','specBlob'].every(k=>sha(g[k]))&&new Set([g.head,g.base,g.merge]).size===3,'Invalid revision');
  assert(typeof g.specPath==='string'&&/^docs\/engineering\/(?:[a-z0-9-]+\/)*[0-9]{2}[a-z]?-[a-z0-9-]+\.spec\.md$/.test(g.specPath),'Invalid spec path');
  assert(integer(g.ciRun)&&g.ciRun>0&&integer(g.ciAttempt)&&g.ciAttempt>0&&integer(g.stateVersion)&&integer(g.round)&&g.round>=1&&g.round<=MAX_ROUNDS,'Invalid evidence or round');
  assert(typeof g.reviewDigest==='string'&&/^[a-f0-9]{64}$/.test(g.reviewDigest),'Invalid review digest');
  assert(Array.isArray(g.paths)&&g.paths.length>0&&g.paths.length<=10&&new Set(g.paths).size===g.paths.length&&g.paths.every(pathOk),'Synthetic paths only');
  assert(clock(g.issuedAt)&&clock(g.expiresAt)&&g.expiresAt>g.issuedAt&&g.expiresAt-g.issuedAt<=MAX_MS,'Invalid grant lifetime');
  assert(g.additionalBudget===0&&g.action==='RESERVE_SYNTHETIC_ONLY','Unsupported action or budget');
  return Object.fromEntries(keys.map(k=>[k,k==='paths'?[...g.paths].sort():g[k]]));
}
export function syntheticGrantBytes(grant){return Buffer.from('archloom:synthetic-grant:v1\n'+JSON.stringify(canonicalGrant(grant)),'utf8');}
function privateFile(file){
  assert(typeof file==='string'&&isAbsolute(file)&&resolve(file)===file&&file.endsWith('.sqlite'),'Absolute private database required');
  const parent=dirname(file),d=lstatSync(parent);
  assert(d.isDirectory()&&!d.isSymbolicLink()&&realpathSync(parent)===parent&&d.uid===process.getuid()&&(d.mode&0o077)===0,'Private owner-only directory required');
  for(let p=parent;;p=dirname(p)){try{lstatSync(join(p,'.git'));throw Error('Outside Git worktrees required');}catch(e){if(e.code!=='ENOENT')throw e;}if(dirname(p)===p)break;}
  try{closeSync(openSync(file,'wx',0o600));}catch(e){if(e.code!=='EEXIST')throw e;}
  const f=lstatSync(file);assert(f.isFile()&&!f.isSymbolicLink()&&f.nlink===1&&f.uid===process.getuid()&&(f.mode&0o077)===0,'Private database required');
  return file;
}
export class SignedSyntheticCoordinator{
  #db;#key;#fingerprint;
  constructor(file,{syntheticPublicKey}){
    this.#key=createPublicKey(syntheticPublicKey);assert(this.#key.asymmetricKeyType==='ed25519','Ed25519 required');
    const fingerprint=digest(this.#key.export({type:'spki',format:'der'}));this.#fingerprint=fingerprint;
    this.#db=new DatabaseSync(privateFile(file),{allowExtension:false});
    try{this.#db.exec('PRAGMA busy_timeout=2000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');
      this.#tx(()=>{
        const v=this.#db.prepare('PRAGMA user_version').get().user_version;
        assert(v===0||v===4,'Unsupported coordinator schema; no active-state migration');
        if(v===0){
          this.#db.exec("CREATE TABLE trust(fingerprint TEXT PRIMARY KEY) STRICT; CREATE TABLE units(pr INTEGER PRIMARY KEY, version INTEGER NOT NULL, state TEXT NOT NULL, digest TEXT NOT NULL, spec_blob TEXT NOT NULL) STRICT; CREATE TABLE consumed(nonce TEXT PRIMARY KEY, pr INTEGER NOT NULL REFERENCES units(pr), grant_digest TEXT NOT NULL) STRICT; CREATE TABLE leases(pr INTEGER PRIMARY KEY REFERENCES units(pr), fence INTEGER NOT NULL, owner TEXT NOT NULL, nonce TEXT NOT NULL REFERENCES consumed(nonce), deadline INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN('RESERVED','STARTING','RUNNING','FINISHED','QUARANTINED')), process_id INTEGER, last_time INTEGER NOT NULL) STRICT; CREATE TABLE audit(pr INTEGER NOT NULL REFERENCES units(pr), version INTEGER NOT NULL, event TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(pr,version)) STRICT; PRAGMA user_version=4;");
          this.#db.prepare('INSERT INTO trust VALUES(?)').run(fingerprint);
        }
        const trust=this.#db.prepare('SELECT fingerprint FROM trust').all();assert(trust.length===1&&trust[0].fingerprint===fingerprint,'SIGNER_PIN_MISMATCH');
      });
    }catch(e){this.#db.close();throw e;}
  }
  #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const r=fn();this.#db.exec('COMMIT');return r;}catch(e){this.#db.exec('ROLLBACK');throw e;}}
  #load(pr){
    const r=this.#db.prepare('SELECT * FROM units WHERE pr=?').get(pr);assert(r&&digest(JSON.stringify([r.state,r.spec_blob]))===r.digest&&integer(r.version),'Missing or corrupt state');
    const state=JSON.parse(r.state);assert(state.revision?.pr===pr&&sha(r.spec_blob),'Corrupt identity');
    const audit=this.#db.prepare('SELECT count(*) n,max(version) v FROM audit WHERE pr=?').get(pr);
    const last=this.#db.prepare('SELECT digest FROM audit WHERE pr=? AND version=?').get(pr,r.version);
    assert(audit.n===r.version+1&&audit.v===r.version&&last?.digest===r.digest,'Corrupt audit');
    const trust=this.#db.prepare('SELECT fingerprint FROM trust').all();
    assert(trust.length===1&&trust[0].fingerprint===this.#fingerprint,'SIGNER_PIN_MISMATCH');
    const l=this.#db.prepare('SELECT * FROM leases WHERE pr=?').get(pr);
    const grants=this.#db.prepare('SELECT * FROM consumed WHERE pr=?').all(pr);
    assert(grants.length===(l?1:0),'Corrupt nonce/lease relation');
    if(l){
      assert(grants[0].nonce===l.nonce&&/^[a-f0-9]{64}$/.test(grants[0].grant_digest)&&l.fence===1&&id(l.owner)&&id(l.nonce)&&clock(l.deadline)&&clock(l.last_time)&&l.last_time>=state.lastTime,'Corrupt lease identity');
      assert(l.status==='QUARANTINED'?(state.status==='BLOCKED'&&state.active===null):(state.status==='CORRECTION_AUTHORIZED'&&state.active?.id===l.nonce&&state.active.deadline===l.deadline),'Corrupt controller/lease relation');
      assert(['RESERVED','STARTING','RUNNING','FINISHED','QUARANTINED'].includes(l.status),'Corrupt lease status');
      if(['RUNNING','FINISHED'].includes(l.status))assert(integer(l.process_id)&&l.process_id>0,'Corrupt process identity');
      if(['RESERVED','STARTING'].includes(l.status))assert(l.process_id===null,'Unexpected process identity');
      const events=this.#db.prepare('SELECT event FROM audit WHERE pr=? ORDER BY version').all(pr).map(x=>x.event);
      const expected={RESERVED:'SYNTHETIC_GRANT_RESERVED',STARTING:'SYNTHETIC_STARTING',RUNNING:'SYNTHETIC_RUNNING',FINISHED:'SYNTHETIC_FINISHED',QUARANTINED:'SYNTHETIC_QUARANTINE'};
      assert(events.at(-1)===expected[l.status],'Corrupt lifecycle audit');
    }else assert(state.status==='CORRECTION_REQUIRED'&&state.active===null&&r.version===0,'Missing lease');
    return {version:r.version,state,specBlob:r.spec_blob};
  }
  #save(pr,current,state,event){
    const json=JSON.stringify(state),d=digest(JSON.stringify([json,current.specBlob])),version=current.version+1;
    assert(integer(version)&&Buffer.byteLength(json)<=256000,'State bounds');
    assert(this.#db.prepare('UPDATE units SET version=?,state=?,digest=? WHERE pr=? AND version=?').run(version,json,d,pr,current.version).changes===1,'STALE_STATE_VERSION');
    this.#db.prepare('INSERT INTO audit VALUES(?,?,?,?)').run(pr,version,event,d);
    return {version,state,specBlob:current.specBlob};
  }
  // Test setup only: run the actual reducer from a synthetic request and CI
  // and structured FAIL review fixture. Never import a production snapshot.
  initializeSynthetic({input,ciEvent,reviewEvent,specBlob}){
    assert(sha(specBlob)&&input.allowedPaths.every(pathOk),'Synthetic scope only');
    const initial=createState(input),ci=transition(initial,ciEvent),state=transition(ci,reviewEvent);
    assert(ci.status==='REVIEW_PENDING'&&state.status==='CORRECTION_REQUIRED','Synthetic correction fixture required');
    const pr=state.revision.pr,json=JSON.stringify(state),d=digest(JSON.stringify([json,specBlob]));assert(Buffer.byteLength(json)<=256000,'State bounds');
    return this.#tx(()=>{this.#db.prepare('INSERT INTO units VALUES(?,0,?,?,?)').run(pr,json,d,specBlob);this.#db.prepare('INSERT INTO audit VALUES(?,0,?,?)').run(pr,'SYNTHETIC_INITIALIZE',d);return {version:0,state,specBlob};});
  }
  reserveSigned(grant,signature,{now,owner=randomUUID()}){
    const g=canonicalGrant(grant);assert(clock(now)&&id(owner)&&now>=g.issuedAt&&now<g.expiresAt,'Expired or invalid grant');
    assert(typeof signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(signature),'Invalid signature encoding');
    const sig=Buffer.from(signature,'base64url');assert(sig.toString('base64url')===signature&&verify(null,syntheticGrantBytes(g),this.#key,sig),'SIGNATURE_INVALID');
    return this.#tx(()=>{
      const current=this.#load(g.pr),s=current.state,r=s.revision;
      assert(current.version===g.stateVersion,'STALE_STATE_VERSION');
      assert(s.status==='CORRECTION_REQUIRED'&&!s.active&&s.round+1===g.round&&g.issuedAt>=s.lastTime&&now>=s.lastTime,'Invalid controller state');
      assert(['head','base','merge','spec'].every(k=>r[k]===g[k])&&r.path===g.specPath&&current.specBlob===g.specBlob,'STALE_REVISION');
      assert(s.ci?.run===g.ciRun&&s.ci?.attempt===g.ciAttempt&&s.review===g.reviewDigest,'STALE_REVIEW_OR_CI');
      assert(JSON.stringify([...s.allowedPaths].sort())===JSON.stringify(g.paths),'SCOPE_MISMATCH');
      assert(!this.#db.prepare('SELECT 1 FROM leases WHERE pr=?').get(g.pr),'UNIT_BUSY_OR_QUARANTINED');
      assert(!this.#db.prepare('SELECT 1 FROM consumed WHERE nonce=?').get(g.nonce),'GRANT_REPLAY');
      const next=transition(s,{id:g.nonce,type:'AUTHORIZE_CORRECTION',now,revision:r,actor:'claudenilesh-ux',approved:true,review:s.review,maxCost:0,mode:'subscription-local'});
      assert(next.status==='CORRECTION_AUTHORIZED'&&next.active?.id===g.nonce,'Reducer rejected authorization');
      // The signed grant may expire earlier than the reducer's general limit.
      const bound={...next,active:{...next.active,deadline:Math.min(next.active.deadline,g.expiresAt)}};
      this.#db.prepare('INSERT INTO consumed VALUES(?,?,?)').run(g.nonce,g.pr,digest(syntheticGrantBytes(g)));
      this.#db.prepare("INSERT INTO leases VALUES(?,1,?,?,?,'RESERVED',NULL,?)").run(g.pr,owner,g.nonce,bound.active.deadline,now);
      const saved=this.#save(g.pr,current,bound,'SYNTHETIC_GRANT_RESERVED');
      return {version:saved.version,pr:g.pr,fence:1,owner,nonce:g.nonce,deadline:bound.active.deadline,executionEnabled:false};
    });
  }
  #step(pr,expected,token,now,from,to,processId){
    assert(clock(now),'Invalid clock');
    return this.#tx(()=>{
      const current=this.#load(pr),s=current.state,l=this.#db.prepare('SELECT * FROM leases WHERE pr=?').get(pr);
      assert(current.version===expected,'STALE_STATE_VERSION');
      assert(l&&l.status===from&&token?.pr===pr&&token.fence===l.fence&&token.owner===l.owner&&token.nonce===l.nonce&&token.deadline===l.deadline,'STALE_FENCE_OR_PHASE');
      assert(now>=l.last_time&&now<l.deadline,'Expired or regressed clock');
      if(to==='RUNNING')assert(integer(processId)&&processId>0,'Invalid process identity');
      if(to==='FINISHED')assert(processId===l.process_id,'Wrong process identity');
      this.#db.prepare('UPDATE leases SET status=?,process_id=?,last_time=? WHERE pr=?').run(to,processId??l.process_id,now,pr);
      return this.#save(pr,current,{...s,lastTime:now},'SYNTHETIC_'+to);
    });
  }
  beginStart(pr,expected,token,now){return this.#step(pr,expected,token,now,'RESERVED','STARTING');}
  markRunning(pr,expected,token,now,processId){return this.#step(pr,expected,token,now,'STARTING','RUNNING',processId);}
  // Trusted synthetic observation only. No live process attestation.
  finishSynthetic(pr,expected,token,now,result){
    assert(result?.exitObserved===true&&result.timedOut===false&&result.code===0&&result.signal===null,'Clean synthetic exit required');
    return this.#step(pr,expected,token,now,'RUNNING','FINISHED',result.pid);
  }
  quarantine(pr,expected,token,now){
    assert(clock(now),'Invalid clock');
    return this.#tx(()=>{
      const current=this.#load(pr),s=current.state,l=this.#db.prepare('SELECT * FROM leases WHERE pr=?').get(pr);
      assert(current.version===expected,'STALE_STATE_VERSION');
      assert(l&&['RESERVED','STARTING','RUNNING'].includes(l.status)&&token?.pr===pr&&token.fence===l.fence&&token.owner===l.owner&&token.nonce===l.nonce&&token.deadline===l.deadline,'STALE_FENCE');
      assert(s.status==='CORRECTION_AUTHORIZED'&&s.active?.id===l.nonce&&s.active.deadline===l.deadline&&now>=s.lastTime&&now>=l.last_time,'Invalid active state');
      this.#db.prepare("UPDATE leases SET status='QUARANTINED',last_time=? WHERE pr=?").run(now,pr);
      return this.#save(pr,current,{...s,status:'BLOCKED',active:null,ci:null,review:null,lastTime:now,reason:'SYNTHETIC_QUARANTINE'},'SYNTHETIC_QUARANTINE');
    });
  }
  recoverUncertain(pr,now){
    const r=this.read(pr),l=r.lease;
    if(!l||['FINISHED','QUARANTINED'].includes(l.status))return r;
    // Compare-and-swap inside quarantine; a concurrent transition rejects.
    return this.quarantine(pr,r.version,{pr,fence:l.fence,owner:l.owner,nonce:l.nonce,deadline:l.deadline},now);
  }
  read(pr){return this.#tx(()=>{const current=this.#load(pr);const lease=this.#db.prepare('SELECT * FROM leases WHERE pr=?').get(pr)??null;return {...current,lease};});}
  close(){this.#db.close();}
}
export function executeAuthenticatedAgent(){throw Error('LIVE_EXECUTION_DISABLED');}
