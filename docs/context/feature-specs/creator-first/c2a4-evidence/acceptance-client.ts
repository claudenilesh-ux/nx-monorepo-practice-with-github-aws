// C2a.4 mixed-version acceptance (contract §9-§11, A-17.1, A-17.2): real HTTP against isolated diagram-service
// processes (W = 1 and W = 2) on the isolated test database, the OLD client (canvas-api.ts at cc9b988) and the NEW
// client (working tree: CanvasApi, CanvasSession, CanvasStore/DocumentSync). Every non-mutating step is proven by a
// byte snapshot of the project's rows before and after. Synthetic users and random project ids; own rows removed at the end.
import { spawn, type ChildProcess } from 'node:child_process';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { CanvasSession, KAFKA, SAMPLES, compileLesson, filmOf, serializeAnyCanvasDocument, serializeCanvasDocument, upgradeToFormat2, type AnyCanvasDocument, type Board, type CanvasDocument } from '@nx-learning/canvas-core';
import { CanvasApi as NewApi } from '../../../../../apps/next-app/src/app/ui-v2/canvas-api';
import { CanvasStore } from '../../../../../apps/next-app/src/app/ui-v2/canvas-sync';
import { CanvasApi as OldApi } from './old-canvas-api';

const HERE = __dirname, dir = mkdtempSync(join(tmpdir(), 'c2a4-acc-'));
const pair = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
writeFileSync(join(dir, 'jwt.pem'), pair.publicKey);
const ROLES = join(dir, 'roles.json'), roles: Record<string, string> = {};
const setRole = (user: string, project: string, role?: string) => { if (role) roles[`${user}:${project}`] = role; else delete roles[`${user}:${project}`]; writeFileSync(ROLES, JSON.stringify(roles)); };
setRole('x', 'x');
const now = Math.floor(Date.now() / 1000);
const token = (sub: string) => {
  const input = [{ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' }, { iss: 'https://example.clerk.accounts.dev', sub, sid: 'sess_1', azp: 'http://localhost:3000', iat: now - 5, nbf: now - 5, exp: now + 3000, v: 2 }]
    .map((p) => Buffer.from(JSON.stringify(p)).toString('base64url')).join('.');
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), pair.privateKey).toString('base64url')}`;
};
const OWNER = 'user_c2a4owner', EDITOR = 'user_c2a4editor', VIEWER = 'user_c2a4viewer';

// ---- network evidence: every request the clients make ----
const network: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string, init?: RequestInit) => {
  const r = await realFetch(input, init), body = await r.clone().text();
  let note = '';
  try { const j = JSON.parse(body); note = j.schemaVersion !== undefined ? ` schemaVersion=${j.schemaVersion}` : j.error ? ` ${j.error.code}${j.error.reason ? `:${j.error.reason}` : ''}${j.error.state ? `/${j.error.state}` : ''}` : ''; } catch { /* not json */ }
  let sent = '';
  try { sent = init?.body ? ` sent.schemaVersion=${JSON.parse(String(init.body)).schemaVersion ?? '-'}` : ''; } catch { sent = ' sent=raw'; }
  network.push(`${init?.method ?? 'GET'} ${new URL(input).pathname.replace(/[0-9a-f-]{36}/g, ':id')} → ${r.status}${note}${sent}`);
  return r;
}) as typeof fetch;

// ---- servers: one process per write format ----
const procs: ChildProcess[] = [];
function serve(format: string | undefined): Promise<{ port: number } | { exit: number | null; err: string }> {
  return new Promise((done) => {
    const env = { ...process.env, ROLES_FILE: ROLES, JWT_PUBLIC: join(dir, 'jwt.pem'), CLERK_TELEMETRY_DISABLED: '1' };
    if (format === undefined) delete env.DIAGRAM_CANVAS_WRITE_FORMAT; else env.DIAGRAM_CANVAS_WRITE_FORMAT = format;
    const p = spawn(process.execPath, [join(HERE, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(p);
    let err = '';
    p.stderr.on('data', (d) => { err += String(d); if (process.env.SHOW_SERVER) process.stderr.write(`[server ${format}] ${String(d).replace(/postgres(ql)?:\/\/\S+/g, 'postgresql://REDACTED')}`); });
    let out = ''; p.stdout.on('data', (d) => { out += String(d); const m = /\{"W":\d,"port":(\d+)\}/.exec(out); if (m) done({ port: Number(m[1]) }); });
    p.on('exit', (code) => done({ exit: code, err: err.split('\n').find((l) => l.includes('DIAGRAM_CANVAS_WRITE_FORMAT')) ?? '' }));
  });
}

// ---- DB evidence ----
const db = new Client({ connectionString: process.env.CANVAS_OWNER_TEST_URL });
const snapshot = async (project: string) => JSON.stringify((await db.query(`
  SELECT (SELECT row_to_json(c)::text FROM "CanvasDocument" c WHERE c."projectId" = $1::uuid) AS doc,
    (SELECT json_agg(r ORDER BY r."operationId")::text FROM "CanvasSaveOperation" r WHERE r."projectId" = $1::uuid) AS receipts,
    (SELECT json_agg(v ORDER BY v."versionNumber")::text FROM "CanvasVersion" v WHERE v."projectId" = $1::uuid) AS versions,
    (SELECT row_to_json(a)::text FROM "CanvasWriteAuthority" a WHERE a."projectId" = $1::uuid) AS authority`, [project])).rows[0]);
const row = async (project: string) => (await db.query(`SELECT "schemaVersion", ("document"->>'format')::int AS format, revision FROM "CanvasDocument" WHERE "projectId" = $1::uuid`, [project])).rows[0] ?? null;

// ---- fixtures ----
const lessonDoc = (key: string, board: Board = KAFKA, firstItemId?: string): CanvasDocument => {
  const { steps, ...header } = JSON.parse(JSON.stringify(board)) as Board;
  if (firstItemId) (steps[0] as { add: { id: string }[] }).add[0].id = firstItemId;
  const c = compileLesson({ key, header: { board: header }, steps });
  if (!c.ok) throw new Error('fixture');
  return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
};
const results: { id: string; what: string; pass: boolean; evidence: string }[] = [];
const check = (id: string, what: string, pass: boolean, evidence: unknown) => { results.push({ id, what, pass: !!pass, evidence: typeof evidence === 'string' ? evidence : JSON.stringify(evidence) }); };
type Out = { ok: true; v: unknown } | { ok: false; code: string; current?: number };
const outcome = (p: Promise<unknown>): Promise<Out> => p.then((v) => ({ ok: true as const, v }), (e: { code?: string; reason?: string; currentRevision?: number }) => ({ ok: false as const, code: `${e.code}${e.reason ? `:${e.reason}` : ''}`, current: e.currentRevision }));
const fail = (o: Out, code: string) => !o.ok && o.code === code;
const op = () => randomUUID();
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** the new client's real edit path: CanvasSession on the loaded document, one user edit, its canonical text */
function edited(document: AnyCanvasDocument, dx = 5): string {
  const s = new CanvasSession({ endpoint: '', fetch: (async () => { throw new Error('no AI'); }) as unknown as typeof fetch });
  s.recover(document);
  const target = s.doc.elements.find((e) => e.of) ?? s.doc.elements[0];
  s.checkpoint();
  s.edit(s.scene().els.map((e) => (e.id === target.id ? { ...e, x: e.x + dx } : e)));
  return serializeAnyCanvasDocument(s.doc);
}
const noLocal = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };

async function main() {
  await db.connect();
  const [who] = (await db.query('SELECT current_database() AS db')).rows;
  if (who.db !== 'archloom_diagrams_test') throw new Error('not the isolated test database');
  const projects: string[] = [];
  const project = () => { const p = randomUUID(); projects.push(p); setRole(OWNER, p, 'OWNER'); setRole(EDITOR, p, 'EDITOR'); setRole(VIEWER, p, 'VIEWER'); return p; };

  // A1 startup validation (R-3)
  const bad = await Promise.all(['', ' 2', '02', '3'].map((v) => serve(v)));
  check('A1', 'startup refuses DIAGRAM_CANVAS_WRITE_FORMAT "", " 2", "02", "3" (exit before listening)', bad.every((b) => 'exit' in b && b.exit !== 0), bad);
  const s1 = await serve('1'), s2 = await serve('2'), s0 = await serve(undefined);
  if (!('port' in s1) || !('port' in s2) || !('port' in s0)) throw new Error(`servers did not start ${JSON.stringify([s1, s2, s0])}`);
  const at = (p: { port: number }) => `http://127.0.0.1:${p.port}`;
  const nu = (srv: { port: number }, user = OWNER) => new NewApi(at(srv), async () => token(user));
  const old = (srv: { port: number }, user = OWNER) => new OldApi(at(srv), async () => token(user));
  const P0 = project(); const d0 = await nu(s0).load(P0);
  check('A1b', 'unset flag = W 1: a new project opens as empty format 1', d0.schemaVersion === 1 && d0.revision === 0, [d0.schemaVersion, d0.authority]);

  // M1 old client + new server at W = 1
  const P1 = project(), k1 = serializeCanvasDocument(lessonDoc('kafka'));
  let r = await outcome(old(s1).save(P1, { operationId: op(), expectedRevision: 0, document: k1 }));
  const g = await outcome(old(s1).load(P1));
  check('M1', 'old client + C2a.3 server, W = 1: saves format 1 and reloads (today)', r.ok && g.ok && (await row(P1)).schemaVersion === 1, { save: r.ok, load: g.ok, row: await row(P1) });

  // M2 old client at W = 2
  let before = await snapshot(P1);
  const og = await outcome(old(s2).load(P1)), op2 = await outcome(old(s2).save(P1, { operationId: op(), expectedRevision: 1, document: k1 }));
  check('M2', 'old client at W = 2: GET UNAVAILABLE (error screen), PUT READ_ONLY FORMAT_OUTDATED; DB unchanged', fail(og, 'UNAVAILABLE') && fail(op2, 'READ_ONLY:MAINTENANCE') && network.at(-1)!.includes('FORMAT_OUTDATED') && before === await snapshot(P1), { get: og, put: op2, wire: network.at(-1) });

  // M3 new client at W = 1 (A-17.2)
  const l1 = await nu(s1).load(P1);
  r = await outcome(nu(s1).save(P1, { operationId: op(), expectedRevision: l1.revision, document: edited(l1.document) }));
  check('M3', 'new client W = 1: schemaVersion 1, writable, saves format 1 (row stays 1)', l1.schemaVersion === 1 && l1.authority.writable && r.ok && (await row(P1)).schemaVersion === 1, { load: [l1.schemaVersion, l1.authority], save: r.ok, row: await row(P1), wire: network.at(-1) });

  // M4 new client at W = 2 over a format-1 row
  before = await snapshot(P1);
  const l2 = await nu(s2).load(P1);
  check('M4', 'new client W = 2 over a format-1 row: schemaVersion 2 (upgraded in memory), writable; GET wrote nothing', l2.schemaVersion === 2 && l2.document.format === 2 && l2.authority.writable && before === await snapshot(P1), { load: [l2.schemaVersion, l2.authority] });

  // M5 first format-2 save; M6 reload and subsequent save
  const t5 = edited(l2.document, 9);
  r = await outcome(nu(s2).save(P1, { operationId: op(), expectedRevision: l2.revision, document: t5 }));
  check('M5', 'first authorised format-2 save: row becomes schemaVersion 2 / format 2', r.ok && (await row(P1)).schemaVersion === 2 && (await row(P1)).format === 2, { save: r.ok, row: await row(P1), wire: network.at(-1) });
  const l3 = await nu(s2, EDITOR).load(P1);
  r = await outcome(nu(s2, EDITOR).save(P1, { operationId: op(), expectedRevision: l3.revision, document: edited(l3.document, 3) }));
  check('M6', 'reload (Editor) returns the saved text; subsequent format-2 save', l3.schemaVersion === 2 && l3.text === t5 && r.ok && (await row(P1)).revision === l3.revision + 1, { reload: [l3.schemaVersion, l3.revision], save: r.ok });

  // M7 role downgrade and revocation
  before = await snapshot(P1);
  setRole(EDITOR, P1, 'VIEWER');
  const lv = await nu(s2, EDITOR).load(P1);
  const dw = await outcome(nu(s2, EDITOR).save(P1, { operationId: op(), expectedRevision: lv.revision, document: edited(lv.document, 2) }));
  setRole(EDITOR, P1);
  const rv = await outcome(nu(s2, EDITOR).load(P1)), rw = await outcome(nu(s2, EDITOR).save(P1, { operationId: op(), expectedRevision: lv.revision, document: edited(lv.document, 2) }));
  check('M7', 'downgraded to Viewer: PUT FORBIDDEN; revoked: GET and PUT PROJECT_NOT_FOUND; DB unchanged', fail(dw, 'FORBIDDEN') && fail(rv, 'PROJECT_NOT_FOUND') && fail(rw, 'PROJECT_NOT_FOUND') && before === await snapshot(P1), { downgraded: dw, revokedGet: rv, revokedPut: rw });

  // M8 Viewer export without mutation
  before = await snapshot(P1);
  const n0 = network.length, lvv = await nu(s2, VIEWER).load(P1);
  const vs = new CanvasSession({ endpoint: '', fetch: (async () => { throw new Error('no AI'); }) as unknown as typeof fetch });
  vs.recover(lvv.document);
  const film = filmOf(vs.doc, vs.doc.lessons[0].key);
  check('M8', 'Viewer: reads format 2 and builds the export film from the document; only one GET sent; DB unchanged', !!film && film.duration > 0 && network.slice(n0).length === 1 && network[n0].startsWith('GET ') && before === await snapshot(P1), { requests: network.slice(n0), duration: film?.duration });

  // M9 rollback to W = 1 with a format-2 row
  before = await snapshot(P1);
  const rb = await nu(s1).load(P1);
  const forced = await outcome(nu(s1).save(P1, { operationId: op(), expectedRevision: rb.revision, document: rb.text }));
  const forcedWire = network.at(-1);
  const oldRb = await outcome(old(s1).load(P1)), oldPut = await outcome(old(s1).save(P1, { operationId: op(), expectedRevision: rb.revision, document: k1 }));
  check('M9', 'rollback W = 1, format-2 row: new client read only (MAINTENANCE, format 2 kept); forced PUT FORMAT_NOT_ENABLED; old client GET UNAVAILABLE, PUT FORMAT_DOWNGRADE; DB unchanged',
    rb.schemaVersion === 2 && rb.authority.state === 'MAINTENANCE' && !rb.authority.writable && fail(forced, 'READ_ONLY:MAINTENANCE') && forcedWire!.includes('FORMAT_NOT_ENABLED') && fail(oldRb, 'UNAVAILABLE') && fail(oldPut, 'READ_ONLY:MAINTENANCE') && network.at(-1)!.includes('FORMAT_DOWNGRADE') && before === await snapshot(P1),
    { load: [rb.schemaVersion, rb.authority], forced: forcedWire, oldGet: oldRb, oldPut: network.at(-1) });

  // M10 a writer opened before the rollback: DocumentSync gets READ_ONLY once, stops, keeps its draft (no retry loop)
  {
    let readOnly = 0; const drafts: (string | null)[] = [];
    const store = new CanvasStore({ canvasApi: nu(s1), boards: { save: async () => ({ revision: 1 }) } as never, projectId: P1, storeKey: 'k', draft: 'd', canvas: { ...rb, authority: { state: 'CANVAS', writable: true } }, chat: { revision: 0, document: null }, writable: true, busy: () => false, onChange: () => undefined, onUnauthorized: () => undefined, onAccessLost: () => undefined, onReadOnly: () => { readOnly++; },
      local: { getItem: () => null, setItem: (_k, v) => void drafts.push(v), removeItem: () => void drafts.push(null) } });
    const n1 = network.length;
    store.canvas.put(edited(rb.document, 4));
    await tick(6000);
    const puts = network.slice(n1).filter((n) => n.startsWith('PUT'));
    check('M10', 'stale writer at rollback: exactly one PUT, READ_ONLY, writes stop (6 s, no retry), draft kept', readOnly === 1 && puts.length === 1 && drafts.length >= 1 && drafts.at(-1) !== null && before === await snapshot(P1), { puts, readOnly, draftKept: drafts.at(-1) !== null });
    store.dispose();
  }

  // M11 recovery after re-enabling W = 2
  const rc = await nu(s2).load(P1);
  r = await outcome(nu(s2).save(P1, { operationId: op(), expectedRevision: rc.revision, document: edited(rc.document, 6) }));
  check('M11', 'W = 2 again: writable, saves format 2', rc.authority.writable && rc.schemaVersion === 2 && r.ok && (await row(P1)).schemaVersion === 2, { load: [rc.schemaVersion, rc.authority], save: r.ok });

  // M12 ambiguous legacy document (A-17.1)
  const PA = project(), amb = lessonDoc('l2', SAMPLES.spotlight as Board, 'page1'), ambText = serializeCanvasDocument(amb);
  await nu(s1).save(PA, { operationId: op(), expectedRevision: 0, document: ambText });
  before = await snapshot(PA);
  const la = await nu(s2).load(PA), sa = await outcome(nu(s2).save(PA, { operationId: op(), expectedRevision: la.revision, document: la.text }));
  const outdatedWire = network.at(-1)!;
  const sa2 = await outcome(nu(s2).save(PA, { operationId: op(), expectedRevision: la.revision, document: '{"format":2,"elements":[],"frames":[],"lessons":[]}' }));
  check('M12', 'A-17.1 at W = 2: fixture is UPGRADE_AMBIGUOUS; read only, format 1 returned unchanged (MAINTENANCE); a format-1 save is FORMAT_OUTDATED (§9.3 step 10 first), a format-2 save over it UPGRADE_AMBIGUOUS; DB unchanged',
    !upgradeToFormat2(amb).ok && la.schemaVersion === 1 && la.authority.state === 'MAINTENANCE' && !la.authority.writable && la.text === ambText && fail(sa, 'READ_ONLY:MAINTENANCE') && outdatedWire.includes('FORMAT_OUTDATED') && fail(sa2, 'READ_ONLY:MAINTENANCE') && network.at(-1)!.includes('UPGRADE_AMBIGUOUS') && before === await snapshot(PA), { load: [la.schemaVersion, la.authority], save1: outdatedWire, save2: network.at(-1) });
  const la1 = await nu(s1).load(PA), sa1 = await outcome(nu(s1).save(PA, { operationId: op(), expectedRevision: la1.revision, document: edited(la1.document, 1) }));
  check('M12b', 'A-17.1 recovery: at W = 1 the new client edits it as format 1', la1.authority.writable && sa1.ok && (await row(PA)).schemaVersion === 1, { save: sa1.ok });

  // M13 unsupported and malformed formats through the real routes
  const raw = async (srv: { port: number }, p: string, body: unknown) => { const res = await fetch(`${at(srv)}/api/projects/${p}/canvas`, { method: 'PUT', headers: { authorization: `Bearer ${token(OWNER)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return res.status; };
  const PM = project(); before = await snapshot(PM);
  const doc2 = { format: 2, elements: [], frames: [], lessons: [] };
  const m = {
    format3: await raw(s2, PM, { operationId: op(), expectedRevision: 0, schemaVersion: 2, document: { ...doc2, format: 3 } }),
    envelope3: await raw(s2, PM, { operationId: op(), expectedRevision: 0, schemaVersion: 3, document: { ...doc2, format: 3 } }),
    mismatch: await raw(s2, PM, { operationId: op(), expectedRevision: 0, schemaVersion: 1, document: doc2 }),
    unknownField: await raw(s2, PM, { operationId: op(), expectedRevision: 0, schemaVersion: 2, document: { ...doc2, extra: 1 } }),
    notCanvasLocal: await outcome(nu(s2).save(PM, { operationId: op(), expectedRevision: 0, document: '{"elements":[]}' })),
  };
  check('M13', 'format 3 → 503, envelope 3 → 400, format ≠ envelope → 422, unknown field → 422, non-canvas text refused locally (never sent); DB unchanged',
    m.format3 === 503 && m.envelope3 === 400 && m.mismatch === 422 && m.unknownField === 422 && fail(m.notCanvasLocal, 'VALIDATION_ERROR:format') && before === await snapshot(PM), m);

  // M14 concurrent saves; M15 stale upgraded draft through conflict recovery
  const PC = project();
  await old(s1).save(PC, { operationId: op(), expectedRevision: 0, document: k1 });
  const lc = await nu(s2).load(PC);
  const [c1, c2] = await Promise.all([outcome(nu(s2).save(PC, { operationId: op(), expectedRevision: lc.revision, document: edited(lc.document, 1) })), outcome(nu(s2, EDITOR).save(PC, { operationId: op(), expectedRevision: lc.revision, document: edited(lc.document, 2) }))]);
  check('M14', 'concurrent format-2 saves on one base: exactly one 200, one REVISION_CONFLICT with the current revision', [c1, c2].filter((x) => x.ok).length === 1 && [c1, c2].some((x) => fail(x, 'REVISION_CONFLICT') && (x as { current?: number }).current === lc.revision + 1), { c1, c2 });
  {
    const fresh = await nu(s2).load(PC);
    let conflicted = false;
    const store: CanvasStore = new CanvasStore({ canvasApi: nu(s2), boards: { save: async () => ({ revision: 1 }) } as never, projectId: PC, storeKey: 'k', draft: 'd3', upgradedFrom: 'd2', canvas: { ...fresh, revision: lc.revision }, chat: { revision: 0, document: null }, writable: true, busy: () => false,
      onChange: () => { if (store?.canvas.state.status === 'conflict') conflicted = true; }, onUnauthorized: () => undefined, onAccessLost: () => undefined, onReadOnly: () => undefined, local: noLocal });
    const n2 = network.length;
    before = await snapshot(PC);
    store.canvas.put(edited(fresh.document, 11));
    await tick(3000);
    const unchanged = before === await snapshot(PC);
    store.canvas.keepMine();
    await tick(2000);
    const final = await row(PC);
    check('M15', 'stale upgraded draft: first PUT at its base → REVISION_CONFLICT, nothing written; Keep mine saves against the current revision',
      conflicted && unchanged && final.revision === fresh.revision + 1 && final.schemaVersion === 2, { requests: network.slice(n2), final });
    store.dispose();
  }

  // M16 mixed-format version restoration
  const PV = project();
  await old(s1).save(PV, { operationId: op(), expectedRevision: 0, document: k1 });
  const v1 = await nu(s1).createVersion(PV, { operationId: op(), expectedRevision: 1, name: 'format 1' });
  const lv2 = await nu(s2).load(PV);
  await nu(s2).save(PV, { operationId: op(), expectedRevision: lv2.revision, document: edited(lv2.document, 8) });
  const v2 = await nu(s2).createVersion(PV, { operationId: op(), expectedRevision: 2, name: 'format 2' });
  const det1 = await nu(s2).version(PV, v1.id), det2 = await nu(s2).version(PV, v2.id), oldDet2 = await outcome(old(s2).version(PV, v2.id));
  const rs = await outcome(nu(s2).restore(PV, v1.id, { operationId: op(), expectedRevision: 2 }));
  const afterRestore = await row(PV);
  before = await snapshot(PV);
  const rs1 = await outcome(nu(s1).restore(PV, v2.id, { operationId: op(), expectedRevision: afterRestore.revision }));
  check('M16', 'versions keep their format (new client reads 1 and 2; old client UNAVAILABLE on 2); a format-1 version restored at W = 2 writes format 2; a restore at W = 1 over a format-2 row refused; DB unchanged',
    det1.document.format === 1 && det2.document.format === 2 && fail(oldDet2, 'UNAVAILABLE') && rs.ok && afterRestore.schemaVersion === 2 && fail(rs1, 'READ_ONLY:MAINTENANCE') && before === await snapshot(PV), { restoreAtW2: rs.ok, row: afterRestore, restoreAtW1: network.at(-1) });

  // M17 idempotent retry
  const PI = project(), opA = op();
  const first = await old(s1).save(PI, { operationId: opA, expectedRevision: 0, document: k1 });
  before = await snapshot(PI);
  const replay = await outcome(old(s2).save(PI, { operationId: opA, expectedRevision: 0, document: k1 }));
  const replayNew = await outcome(nu(s2).save(PI, { operationId: opA, expectedRevision: 0, document: k1 }));
  const replayUnchanged = before === await snapshot(PI);
  const li = await nu(s2).load(PI), opB = op(), t2 = edited(li.document, 2);
  const once = await nu(s2).save(PI, { operationId: opB, expectedRevision: li.revision, document: t2 });
  const twice = await outcome(nu(s2).save(PI, { operationId: opB, expectedRevision: li.revision, document: t2 }));
  const other = await outcome(nu(s2, EDITOR).save(PI, { operationId: opB, expectedRevision: li.revision, document: t2 }));
  const rev = (o: Out) => (o.ok ? (o.v as { revision: number }).revision : -1);
  check('M17', 'committed format-1 retry after activation → original receipt (old and new client), nothing written; format-2 retry → same answer; same id by another actor → IDEMPOTENCY_KEY_REUSED',
    rev(replay) === first.revision && rev(replayNew) === first.revision && replayUnchanged && rev(twice) === once.revision && fail(other, 'IDEMPOTENCY_KEY_REUSED') && (await row(PI)).revision === once.revision,
    { first: first.revision, replay: rev(replay), replayNew: rev(replayNew), once: once.revision, twice: rev(twice), other });

  // cleanup: only this run's synthetic projects
  let removed = 0;
  for (const p of projects) for (const t of ['CanvasVersion', 'CanvasSaveOperation', 'CanvasDocument', 'CanvasWriteAuthority']) removed += (await db.query(`DELETE FROM public."${t}" WHERE "projectId" = $1::uuid`, [p])).rowCount ?? 0;
  const left = (await db.query(`SELECT count(*)::int AS n FROM "CanvasDocument" WHERE "projectId" = ANY($1::uuid[])`, [projects])).rows[0].n;
  check('C', `cleanup of this run's ${projects.length} synthetic projects`, left === 0, `${removed} rows removed, ${left} left`);
}

main().catch((e) => { check('FATAL', String(e?.stack ?? e).split('\n').slice(0, 4).join(' | '), false, ''); }).finally(async () => {
  for (const p of procs) p.kill('SIGTERM');
  await db.end().catch(() => undefined);
  for (const x of results) console.log(`${x.pass ? 'PASS' : 'FAIL'} ${x.id} ${x.what}\n     ${x.evidence.slice(0, 700)}`);
  console.log(`\nNETWORK (${network.length} requests)\n${network.join('\n')}`);
  console.log(`\n${results.filter((x) => x.pass).length}/${results.length} PASS`);
  process.exit(results.every((x) => x.pass) ? 0 : 1);
});
