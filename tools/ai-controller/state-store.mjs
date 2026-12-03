import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {closeSync, lstatSync, openSync, realpathSync} from 'node:fs';
import {dirname, isAbsolute, resolve} from 'node:path';
import {createState, transition} from './controller.mjs';
import {collectCI, readOnlyGitHub} from './github-evidence.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const encode=s=>{const json=JSON.stringify(s);assert(typeof json==='string'&&Buffer.byteLength(json)<=256000,'State too large');return json;};
const key=n=>{assert(Number.isSafeInteger(n)&&n>0,'Invalid PR');return n;};
function localFile(file) {
  assert(typeof file==='string'&&isAbsolute(file)&&resolve(file)===file&&file.endsWith('.sqlite'),'Absolute SQLite path required');
  const parent=dirname(file),d=lstatSync(parent);
  assert(d.isDirectory()&&!d.isSymbolicLink()&&realpathSync(parent)===parent&&(d.mode&0o077)===0&&d.uid===process.getuid(),'Private owner-only local directory required');
  try {closeSync(openSync(file,'wx',0o600));}catch(e){if(e.code!=='EEXIST')throw e;}
  const f=lstatSync(file);
  assert(f.isFile()&&!f.isSymbolicLink()&&f.nlink===1&&(f.mode&0o077)===0&&f.uid===process.getuid(),'Private regular database file required');
  return file;
}
// Local owner-trusted database, not a distributed lock or credential vault.
// No state or database file is placed in the repository by this module.
export class ControllerStore {
  #db;
  constructor(file){
    this.#db=new DatabaseSync(localFile(file),{timeout:2000,allowExtension:false});
    try{
      this.#db.exec('PRAGMA busy_timeout=2000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');
      const version=this.#db.prepare('PRAGMA user_version').get().user_version;
      assert(version===0||version===1,'Unsupported state schema');
      this.#tx(()=>{
        const v=this.#db.prepare('PRAGMA user_version').get().user_version;
        if(v===0){
          this.#db.exec('CREATE TABLE units (pr INTEGER PRIMARY KEY, version INTEGER NOT NULL CHECK(version>=0), state TEXT NOT NULL, digest TEXT NOT NULL) STRICT; CREATE TABLE audit (pr INTEGER NOT NULL REFERENCES units(pr), version INTEGER NOT NULL, event_id TEXT NOT NULL, event_type TEXT NOT NULL, status TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(pr,version)) STRICT; PRAGMA user_version=1;');
        }else assert(v===1,'Unsupported state schema');
      });
    }catch(e){this.#db.close();throw e;}
  }
  #tx(fn){
    this.#db.exec('BEGIN IMMEDIATE');
    try{const r=fn();this.#db.exec('COMMIT');return r;}
    catch(e){this.#db.exec('ROLLBACK');throw e;}
  }
  #load(pr){
    const row=this.#db.prepare('SELECT version,state,digest FROM units WHERE pr=?').get(key(pr));
    assert(row,'Unknown execution unit');
    assert(hash(row.state)===row.digest,'State corruption detected');
    const state=JSON.parse(row.state);
    assert(state.revision?.pr===pr&&Number.isSafeInteger(row.version)&&row.version>=0,'Invalid persisted state');
    const audit=this.#db.prepare('SELECT count(*) AS n, max(version) AS v FROM audit WHERE pr=?').get(pr);
    const last=this.#db.prepare('SELECT digest,status FROM audit WHERE pr=? AND version=?').get(pr,row.version);
    assert(audit.n===row.version+1&&audit.v===row.version&&last?.digest===row.digest&&last.status===state.status,'Audit history corruption detected');
    return {version:row.version,state};
  }
  read(pr){return this.#tx(()=>this.#load(pr));}
  // Explicit local operator input, not an inferred human approval or GitHub dispatch.
  // State starts through the existing reducer's approved-request contract.
  initialize(input){
    const state=createState(input),pr=key(state.revision.pr),json=encode(state),digest=hash(json);
    return this.#tx(()=>{
      this.#db.prepare('INSERT INTO units(pr,version,state,digest) VALUES(?,0,?,?)').run(pr,json,digest);
      this.#db.prepare('INSERT INTO audit(pr,version,event_id,event_type,status,digest) VALUES(?,0,?,?,?,?)').run(pr,'init','INITIALIZE',state.status,digest);
      return {version:0,state};
    });
  }
  #advance(pr,expected,event){
    return this.#tx(()=>{
      const current=this.#load(pr);
      assert(Number.isSafeInteger(expected)&&expected===current.version,'STALE_STATE_VERSION');
      const next=transition(current.state,event);
      if(next===current.state)return current;
      const json=encode(next),digest=hash(json),version=expected+1;
      assert(Number.isSafeInteger(version),'State version overflow');
      const changed=this.#db.prepare('UPDATE units SET version=?,state=?,digest=? WHERE pr=? AND version=?').run(version,json,digest,pr,expected);
      assert(changed.changes===1,'STALE_STATE_VERSION');
      this.#db.prepare('INSERT INTO audit(pr,version,event_id,event_type,status,digest) VALUES(?,?,?,?,?,?)').run(pr,version,event.id,event.type,next.status,digest);
      return {version,state:next};
    });
  }
  // No public generic event ingestion or approval, correction, acceptance,
  // agent or publication methods. CI evidence is collected independently.
  syncCI(pr,expected,{id,reader=readOnlyGitHub()}){
    const current=this.read(pr);
    assert(current.version===expected,'STALE_STATE_VERSION');
    const event=collectCI({reader,revision:current.state.revision,id,now:Date.now()});
    return this.#advance(pr,expected,event);
  }
  tick(pr,expected,id){
    assert(typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id),'Invalid event ID');
    const current=this.read(pr);
    assert(current.version===expected,'STALE_STATE_VERSION');
    return this.#advance(pr,expected,{id,type:'TICK',now:Date.now(),revision:current.state.revision});
  }
  history(pr){
    return this.#tx(()=>{
      this.#load(pr);
      return this.#db.prepare('SELECT version,event_id,event_type,status,digest FROM audit WHERE pr=? ORDER BY version').all(pr);
    });
  }
  close(){this.#db.close();}
}
