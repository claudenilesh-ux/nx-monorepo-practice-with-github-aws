// V2.03C-U U0: read-only measurements for the canonical canvas document. Writes nothing but aggregates to stdout.
// Input: a JSON export of the project rows (`{ boards, diagrams, versions }`, project ids hashed), made in a READ ONLY
// transaction. Run:
//   npx esbuild tools/canvas-u0-measure.ts --bundle --platform=node --outfile=<tmp>/u0.cjs
//   node --expose-gc <tmp>/u0.cjs <db.json>
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import {
  BEFORE_AFTER, CanvasSession, KAFKA, MOTION, NODE_H, NODE_W, SAMPLES, Session, bestFilm, cleanPic, compileLesson, film, fromShot, move, parseCanvasDocument, scriptOf, unedited,
  serializeCanvasDocument, slotsUsed, startBoard, type Board, type CanvasDocument, type El,
} from '../libs/canvas-core/src/index';
import { validateSharedBoard } from '../apps/diagram-service/src/board';
import { checkCanvasDocument } from '../apps/diagram-service/src/canvas-document';

type Src = { key: string; row: number; y?: number; header: unknown; steps: unknown[]; previous: unknown[]; theme?: Parameters<typeof startBoard>[5]; shape?: Parameters<typeof startBoard>[8]; held?: boolean };
type Box = { x: number; y: number; w: number; h: number };
const J = (v: unknown) => JSON.stringify(v);
const bytes = (v: unknown) => Buffer.byteLength(J(v), 'utf8'); // G1: UTF-8 bytes, not UTF-16 code units
const kb = (n: number) => Math.round(n / 102.4) / 10;
const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const time = (fn: () => unknown, runs = 15) => median(Array.from({ length: runs }, () => { const t = performance.now(); fn(); return performance.now() - t; }));
const box = (e: Box): Box => ({ x: Math.min(e.x, e.x + e.w), y: Math.min(e.y, e.y + e.h), w: Math.abs(e.w), h: Math.abs(e.h) });
const union = (bs: Box[]): Box | undefined => {
  if (!bs.length) return undefined;
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
};
const inside = (e: Box, r: Box) => { const b = box(e), c = box(r), x = b.x + b.w / 2, y = b.y + b.h / 2; return x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h; };
// a picture as the icon studio sends one: primitives that cleanPic turns into path parts
const PIC = [{ s: 'circle', x: 50, y: 40, r: 30, color: '#fc575b', fill: '#fc575b' }, { s: 'rect', x: 20, y: 72, w: 60, h: 20, r: 4, color: '#172454', fill: '#172454' }, { s: 'circle', x: 62, y: 30, r: 8, color: '#ffffff', fill: '#ffffff' }]; // 0-100 units
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const EL_KEYS = new Set(['id', 'type', 'x', 'y', 'w', 'h', 'seed', 'stroke', 'fill', 'width', 'dash', 'rough', 'round', 'opacity', 'points', 'text', 'size', 'font', 'bold', 'center', 'cells', 'd', 'tx', 'ty', 's', 'group', 'start', 'end', 'flow', 'anim', 'move', 'enter', 'component']);
const KINDS = new Set(['rect', 'diamond', 'ellipse', 'arrow', 'line', 'draw', 'text', 'table', 'note', 'path', 'anim', 'node']);

// ---- one lesson: today's builder, three ways ----
const count = (s: Src) => (s.steps.length ? slotsUsed([s.header, ...s.steps]) : undefined);
const make = (s: Src, c?: number) => startBoard(s.header, s.previous as never, [], undefined, 12, s.theme, undefined, c, s.shape);
const els = (l: ReturnType<typeof make>, key: string) => l.shots.flatMap((shot, p) => fromShot(shot, `${key}p${p}-`));

function lesson(s: Src) {
  const t0 = performance.now();
  const st = make(s, count(s)); const refused = s.steps.filter((x) => !st.add(x)).length; // steps the builder drops today
  const compileMs = performance.now() - t0;
  const fin = els(st, s.key), finJ = new Map(fin.map((e) => [e.id, J(e)]));

  // reveal order rebuilt by adding steps one at a time on the final layout (count fixed): what export's film() does
  const pr = make(s, count(s)), seen = new Map<string, string>(), show: string[][] = [];
  let changedAfterReveal = 0;
  const take = () => { const fresh: string[] = []; for (const e of els(pr, s.key)) { const j = J(e), was = seen.get(e.id); if (was === undefined) { fresh.push(e.id); seen.set(e.id, j); } else if (was !== j) { changedAfterReveal++; seen.set(e.id, j); } } return fresh; };
  show.push(take());
  for (const step of s.steps) show.push(pr.add(step) ? take() : []);
  const exact = seen.size === finJ.size && [...finJ].every(([id, j]) => seen.get(id) === j) && changedAfterReveal === 0;

  // today's canvas replay (Session.playOne): built with steps: [] so the layout count is NOT fixed
  const rp = make(s); s.steps.forEach((x) => rp.add(x));
  const rpEls = els(rp, s.key), replaySame = rpEls.length === fin.length && rpEls.every((e, i) => J(e) === J(fin[i]));
  const replayPagesSame = J(rp.shots.map((x) => [x.w, x.h])) === J(st.shots.map((x) => [x.w, x.h]));

  // export: film() and bestFilm() for 16:9 and 9:16 video
  const src = { title: 'x', header: s.header, steps: s.steps, previous: s.previous as never, ...(s.theme && { theme: s.theme }), ...(s.shape && { shape: s.shape }) };
  const f = film(src);
  const pageOf = (id: string) => Number(/p(\d+)-/.exec(id)![1]);
  // ids and group/end references differ only by prefix (film uses `p<page>-`); positions by float noise from the page offset
  const norm = (e: El, dx: number) => JSON.stringify({ ...move(e, dx, 0), id: '', ...(e.group && { group: e.group.replace(/^.*p(\d+)-/, '$1-') }), ...(e.start && { start: e.start.replace(/^.*p(\d+)-/, '$1-') }), ...(e.end && { end: e.end.replace(/^.*p(\d+)-/, '$1-') }) }, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  const filmSame = f.els.length === fin.length && f.els.every((e, i) => norm(e, -f.pages[pageOf(e.id)].x) === norm(fin[i], 0));
  const relayout = [16 / 9, 9 / 16].filter((a) => { const b = bestFilm(src, a); return b.pages[0].w !== f.pages[0].w || b.pages[0].h !== f.pages[0].h; }).length;
  const fill = (w: number, h: number, a: number) => Math.min(w / h, a) / Math.max(w / h, a); // share of the video frame a page fills (bestFilm's measure)
  const fills = [16 / 9, 9 / 16].map((a) => { const b = bestFilm(src, a); return [fill(f.pages[0].w, f.pages[0].h, a), fill(b.pages[0].w, b.pages[0].h, a)]; });

  // positional ids (G3): put a real picture on one card, as paint() does (pic set, icon/anim removed), and split the
  // ids whose element changed into the card's own (expected) and other objects (the defect: an id now naming another object)
  const steps2 = structuredClone(s.steps) as { add?: Record<string, unknown>[] }[];
  const card = steps2.flatMap((x) => x.add ?? []).find((i) => i.type === 'box' && (i.icon || i.anim));
  let cardChanged = 0, othersShifted = 0, picParts = 0, cardFound = false;
  if (card) {
    card.pic = PIC; delete card.icon; delete card.anim;
    const b = make({ ...s, steps: steps2 }, count(s)); steps2.forEach((x) => b.add(x));
    const after = els(b, s.key), title = fin.find((e) => e.type === 'text' && !!e.text && String(card.title).startsWith(e.text));
    const rect = title && fin.filter((e) => e.type === 'rect' && inside(title, e)).sort((x, y) => x.w * x.h - y.w * y.h)[0];
    picParts = after.filter((e) => e.type === 'path').length - fin.filter((e) => e.type === 'path').length;
    cardFound = !!rect; // without the card's outline a change cannot be told apart: the lesson is reported as unclassified
    if (rect) for (const e of after) { const was = finJ.get(e.id); if (was === undefined || was === J(e)) continue; if (inside(e, rect)) cardChanged++; else othersShifted++; }
  }

  const groups = new Set(fin.flatMap((e) => (e.group ? [`${pageOf(e.id)}:${e.group}`] : [])));
  const items = st.items;
  return {
    s, fin, pages: st.shots.map((x) => ({ w: x.w ?? 0, h: x.h ?? 0 })), show, refused, compileMs, exact, changedAfterReveal,
    replaySame, replayPagesSame, filmSame, relayout, fills, cardChanged, othersShifted, picParts, cardFound, hadCard: !!card, groups: groups.size,
    scriptBytes: bytes({ header: s.header, steps: s.steps, previous: s.previous }),
    compiledBytes: bytes(fin) + bytes(st.shots.map((x) => ({ title: x.title, w: x.w, h: x.h }))) + bytes({ header: s.header, steps: s.steps.map((x) => (x as { say?: string }).say), show }),
    itemsBytes: bytes(items.map(({ pic: _p, ...i }: Record<string, unknown>) => i)), // U0-B: items kept without picture paths
    items,
    pathChars: fin.reduce((n, e) => n + (e.d?.length ?? 0), 0), maxPath: Math.max(0, ...fin.map((e) => e.d?.length ?? 0)),
    points: Math.max(0, ...fin.map((e) => e.points?.length ?? 0)),
    motion: fin.filter((e) => e.anim || e.move || e.enter || e.flow).length,
    badKeys: fin.flatMap((e) => Object.keys(e).filter((k) => !EL_KEYS.has(k))), badKinds: fin.filter((e) => !KINDS.has(e.type)).length,
    previous: (s.previous as unknown[]).length, bare: s.steps.filter((x) => (x as { bare?: boolean }).bare).length,
  };
}
type L = ReturnType<typeof lesson>;

function store(diagrams: unknown[], edits: unknown) {
  const text = J({ messages: [], diagrams, edits });
  return { getItem: async (k: string) => (k.endsWith('.memory') ? null : text), setItem: async () => undefined };
}
async function scene(diagrams: unknown[], edits: unknown = { over: {}, added: [], removed: [], order: [] }) {
  const s = new Session({ endpoint: 'http://u0.invalid/lesson', store: store(diagrams, edits) as never, storeKey: 'u0' });
  await s.load();
  return s;
}

function lessonTable(name: string, ls: L[]) {
  const sum = (f: (l: L) => number) => ls.reduce((n, l) => n + f(l), 0), max = (f: (l: L) => number) => Math.max(0, ...ls.map(f));
  console.log(`\n## ${name}: ${ls.length} lessons`);
  console.log(`elements total ${sum((l) => l.fin.length)}, per lesson max ${max((l) => l.fin.length)}, median ${median(ls.map((l) => l.fin.length))}; pages max ${max((l) => l.pages.length)}`);
  console.log(`script bytes total ${kb(sum((l) => l.scriptBytes))} KiB; compiled total ${kb(sum((l) => l.compiledBytes))} KiB; ratio ${(sum((l) => l.compiledBytes) / sum((l) => l.scriptBytes)).toFixed(1)}x; max compiled lesson ${kb(max((l) => l.compiledBytes))} KiB; semantic items ${kb(sum((l) => l.itemsBytes))} KiB`);
  console.log(`path chars total ${sum((l) => l.pathChars)}, max one path ${max((l) => l.maxPath)}; max points ${max((l) => l.points)}; elements with motion ${sum((l) => l.motion)}`);
  console.log(`types: ${J(ls.flatMap((l) => l.fin).reduce<Record<string, number>>((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {}))}`);
  console.log(`replay exact (fixed layout, per-step reveal == final, no element changes after reveal): ${ls.filter((l) => l.exact).length}/${ls.length}; changed-after-reveal ${sum((l) => l.changedAfterReveal)}`);
  console.log(`legacy canvas replay layout == static canvas: ${ls.filter((l) => l.replaySame).length}/${ls.length} (page sizes equal ${ls.filter((l) => l.replayPagesSame).length}); differs: ${ls.filter((l) => !l.replaySame).map((l) => l.s.key).join(', ') || 'none'}`);
  console.log(`export film() elements == static canvas: ${ls.filter((l) => l.filmSame).length}/${ls.length}; export re-lays out for 16:9 or 9:16: ${ls.filter((l) => l.relayout).length}/${ls.length} lessons (${sum((l) => l.relayout)} of ${ls.length * 2} aspect cases)`);
  const avg = (i: number, j: number) => Math.round((100 * ls.reduce((n, l) => n + l.fills[i][j], 0)) / ls.length);
  console.log(`video frame filled, as drawn vs re-laid out: 16:9 ${avg(0, 0)}% vs ${avg(0, 1)}%, 9:16 ${avg(1, 0)}% vs ${avg(1, 1)}%`);
  const pc = ls.filter((l) => l.hadCard && l.cardFound), un = ls.filter((l) => l.hadCard && !l.cardFound).length;
  console.log(`picture inserted on one card (G3): ${pc.length} lessons classified, ${un} unclassified (card outline not found); path parts added minus icon parts removed: ${pc.map((l) => l.picParts).join(',')}; card's own elements changed ${pc.reduce((n, l) => n + l.cardChanged, 0)}; ids OUTSIDE the card now naming a different object: ${pc.filter((l) => l.othersShifted).length}/${pc.length} lessons, max ${Math.max(0, ...pc.map((l) => l.othersShifted))}, total ${pc.reduce((n, l) => n + l.othersShifted, 0)}`);
  console.log(`steps refused by builder ${sum((l) => l.refused)}; bare steps ${sum((l) => l.bare)}; previous items ${sum((l) => l.previous)}; unknown El keys ${sum((l) => l.badKeys.length)}; unknown kinds ${sum((l) => l.badKinds)}`);
  console.log(`compile ms per lesson median ${median(ls.map((l) => l.compileMs)).toFixed(2)}, max ${max((l) => l.compileMs).toFixed(2)}`);
}

async function main() {
  if (!cleanPic(PIC)) throw new Error('test picture is not a valid picture'); // G3: the swap must insert a real one
  const db = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { boards: { p: string; revision: number; document: { diagrams: Src[]; edits: Record<string, unknown> } }[]; diagrams: { p: string; snapshot: { nodes: { id: string; position: { x: number; y: number } }[]; edges: { id: string }[] } }[]; versions: { p: string; n: number; snapshot: { nodes: { id: string; position: { x: number; y: number } }[] } }[] };

  // ---- fixtures: every sample lesson the product ships ----
  const boards: [string, Board][] = [...Object.entries(SAMPLES) as [string, Board][], ['motion', MOTION], ['before_after', BEFORE_AFTER], ['kafka', KAFKA]];
  const fixtures = boards.map(([key, b]) => { const { steps, ...board } = b; return { key, row: 0, header: { board }, steps, previous: [] } as Src; });
  lessonTable('Fixtures (SAMPLES, MOTION, BEFORE_AFTER, KAFKA)', fixtures.map(lesson));

  // ---- dev database: shared boards (aggregates only) ----
  const dbLessons = db.boards.flatMap((b) => b.document.diagrams.map((d) => lesson({ ...d, steps: d.steps ?? [], previous: d.previous ?? [] })));
  lessonTable('Dev database shared boards', dbLessons);
  for (const [i, b] of db.boards.entries()) {
    const s = await scene(b.document.diagrams, b.document.edits), sc = s.scene(), base = new Set((await scene(b.document.diagrams)).scene().els.map((e) => e.id));
    const e = b.document.edits as { over?: Record<string, El>; added?: El[]; removed?: string[]; order?: string[] }, over = Object.keys(e.over ?? {});
    const baseEls = new Map((await scene(b.document.diagrams)).scene().els.map((x) => [x.id, x]));
    const kindMismatch = over.filter((id) => baseEls.get(id) && baseEls.get(id)!.type !== e.over![id].type).length;
    const groupsOnBoard = new Map<string, Set<string>>(); for (const x of sc.els) if (x.group) { const g = groupsOnBoard.get(x.group) ?? new Set(); g.add(x.id.replace(/-\d+$/, '')); groupsOnBoard.set(x.group, g); }
    const d = db.diagrams.find((x) => x.p === b.p);
    const boardBox = union([...sc.pages, ...sc.els.map(box)]);
    const arch = d && union(d.snapshot.nodes.map((n) => ({ x: n.position.x, y: n.position.y, w: NODE_W, h: NODE_H })));
    const overlap = !!(arch && boardBox && hits(arch, boardBox)), offset = overlap ? boardBox!.y + boardBox!.h + 160 - arch!.y : 0;
    const vs = db.versions.filter((v) => v.p === b.p).map((v) => union(v.snapshot.nodes.map((n) => ({ x: n.position.x, y: n.position.y + offset, w: NODE_W, h: NODE_H }))));
    // G4: one id space over the FINAL edited scene (AI + learner-added), frames, architecture nodes and connections
    const space = [...sc.els.map((x) => x.id), ...sc.pages.map((pg, k) => `${pg.key}:frame${k}`), ...(d ? [...d.snapshot.nodes, ...d.snapshot.edges].map((n) => n.id) : [])];
    const idClash = space.length - new Set(space).size;
    const kinds = [...new Set(space.map((id) => (/p\d+-\d+$/.test(id) ? 'ai-positional' : /^e[0-9a-z]+$/.test(id) ? 'learner' : /:frame\d+$/.test(id) ? 'frame' : /^[0-9a-f-]{36}$/.test(id) ? 'uuid' : 'other')))].join('/');
    console.log(`board#${i}: rev ${b.revision}, lessons ${b.document.diagrams.length}, elements ${sc.els.length}, pages ${sc.pages.length}; edits over ${over.length} (dangling ${over.filter((id) => !base.has(id)).length}, kind mismatch ${kindMismatch}), added ${(e.added ?? []).length} (${[...new Set((e.added ?? []).map((x) => x.type))].join('/')}), removed ${(e.removed ?? []).length} (dangling ${(e.removed ?? []).filter((id) => !base.has(id)).length}), order ${(e.order ?? []).length}; groups shared by >1 page ${[...groupsOnBoard.values()].filter((g) => new Set([...g].map((x) => x.replace(/-$/, ''))).size > 1).length}; architecture nodes ${d?.snapshot.nodes.length ?? 0}, edges ${d?.snapshot.edges.length ?? 0}, overlaps board ${overlap} (offset y ${Math.round(offset)}), versions ${vs.length} overlapping after offset ${vs.filter((v) => v && boardBox && hits(v, boardBox)).length}; id namespaces ${kinds}, ids ${space.length}, clashes ${idClash}; validator ${(() => { try { validateSharedBoard(b.document); return 'accepts'; } catch (x) { return `refuses ${(x as Error).message}`; } })()}`);
  }

  // ---- group collisions on a board holding every fixture (one lesson per row) ----
  const all = await scene(fixtures.map((f, row) => ({ ...f, key: `k${row}`, row })));
  const sc = all.scene(), byGroup = new Map<string, El[]>();
  for (const e of sc.els) if (e.group) byGroup.set(e.group, [...(byGroup.get(e.group) ?? []), e]);
  const pagesOf = (es: El[]) => new Set(es.map((e) => e.id.replace(/-\d+$/, ''))).size;
  console.log(`\n## Group names on a ${sc.pages.length}-page board of all fixtures: ${byGroup.size} names (${[...byGroup.keys()].filter((g) => /^g\d/.test(g)).length} unscoped g<n>, rest c<element id>), ${[...byGroup.values()].filter((g) => pagesOf(g) > 1).length} reused across pages; one click selects up to ${Math.max(...[...byGroup.values()].map((g) => g.length))} elements from up to ${Math.max(...[...byGroup.values()].map(pagesOf))} pages`);

  // ---- 40 lessons (today's cap), in the proposed document shape (G1): elements with an `of` estimate, frames, lessons
  // with semantic items (no picture paths), per-step item ids and reveal ids. `of.item` is not known before U1's owner
  // tagging: its size is estimated from the lesson's real item ids, and `made` is 8 hex characters.
  const forty = Array.from({ length: 40 }, (_, i) => ({ ...fixtures[i % fixtures.length], key: `w${i}`, row: i }));
  const big = await scene(forty), bs = big.scene(), compiled = new Map(forty.map((f) => [f.key, lesson(f)]));
  const ownerOf = (e: El) => { const l = compiled.get(e.id.replace(/p\d+-\d+$/, ''))!, ids = l.items.map((i) => String((i as { id?: unknown }).id ?? 'footer')); return { lesson: l.s.key, item: ids[Number(e.id.split('-').at(-1)) % Math.max(1, ids.length)] ?? 'page0', made: 'a1b2c3d4' }; };
  const doc = {
    format: 1,
    elements: bs.els.map((e) => ({ ...e, of: ownerOf(e) })),
    frames: bs.pages.map((p, i) => ({ id: `${p.key}:frame${i}`, lesson: p.key, x: p.x, y: p.y, w: p.w, h: p.h, title: p.title })),
    lessons: forty.map((f) => { const l = compiled.get(f.key)!; return { key: f.key, header: f.header, items: l.items.map(({ pic: _p, ...i }: Record<string, unknown>) => i), intro: l.show[0], steps: f.steps.map((x, k) => ({ say: (x as { say: string }).say, items: ((x as { add?: { id?: string }[] }).add ?? []).flatMap((i) => (i.id ? [i.id] : [])), show: l.show[k + 1] ?? [] })) }; }),
  };
  const text = J(doc), legacy = { format: 1, diagrams: forty.map(({ key, row, header, steps, previous }) => ({ key, row, header, steps, previous })), edits: { over: {}, added: [], removed: [], order: [] } };
  const part = (v: unknown) => kb(bytes(v));
  const ids = new Set<string>();
  const check = () => { ids.clear(); for (const e of doc.elements) { if (ids.has(e.id) || !KINDS.has(e.type) || !Number.isFinite(e.x + e.y + e.w + e.h)) throw new Error('bad'); ids.add(e.id); } };
  console.log(`\n## 40-lesson document, proposed shape (estimate until U1 defines the contract): ${bs.els.length} elements, ${bs.pages.length} frames`);
  console.log(`UTF-8 ${kb(bytes(doc))} KiB (gzip ${kb(gzipSync(Buffer.from(text, 'utf8')).length)} KiB): elements without of ${part(bs.els)} KiB, of ${kb(bytes(doc.elements) - bytes(bs.els))} KiB, frames ${part(doc.frames)} KiB, lessons ${part(doc.lessons)} KiB (items ${part(doc.lessons.map((l) => l.items))} KiB, reveal ids ${part(doc.lessons.map((l) => [l.intro, l.steps.map((x) => x.show)]))} KiB); legacy scripts ${kb(bytes(legacy))} KiB`);
  const seq = (runs: number, fn: () => unknown) => { const t: number[] = []; for (let i = 0; i < runs; i++) { const a0 = performance.now(); fn(); t.push(performance.now() - a0); } t.sort((x, y) => x - y); return `median ${t[Math.floor(runs / 2)].toFixed(1)} ms, p95 ${t[Math.ceil(runs * 0.95) - 1].toFixed(1)} ms`; };
  const loads: number[] = []; for (let i = 0; i < 20; i++) { const a0 = performance.now(); (await scene(forty)).scene(); loads.push(performance.now() - a0); } loads.sort((x, y) => x - y);
  console.log(`sequential, 20 runs (G2): today's Session load + scene ${`median ${loads[10].toFixed(1)} ms, p95 ${loads[18].toFixed(1)} ms`}; parse + proxy structural check ${seq(20, () => { JSON.parse(text); check(); })}; stringify ${seq(20, () => J(doc))}; legacy validateSharedBoard ${seq(20, () => validateSharedBoard(legacy))}. Not comparable: the canonical side has no real validator, reference resolution or scene preparation yet (U2 benchmark)`);

  // ---- U1.15 (G1): the same 40 lessons on the real contract (compileLesson), and the dev lessons compiled ----
  const real: CanvasDocument = { format: 1, elements: [], frames: [], lessons: [] };
  forty.forEach((f, i) => { const c = compileLesson({ key: f.key, header: f.header, steps: f.steps, previous: f.previous as never }, { x: 0, y: i * 1000 }); if (!c.ok) throw new Error(`${f.key} did not compile`); real.elements.push(...c.elements); real.frames.push(...c.frames); real.lessons.push(c.lesson); });
  const realText = serializeCanvasDocument(real), u8 = (v: unknown) => Buffer.byteLength(JSON.stringify(v), 'utf8');
  const tags = real.elements.reduce((n, e) => n + Buffer.byteLength(`,"of":${JSON.stringify(e.of)},"made":"${e.made}"`, 'utf8'), 0);
  console.log(`\n## U1.15 40-lesson document on the real contract: ${real.elements.length} elements, ${real.frames.length} frames, limit ${kb(4 * 1024 * 1024)} KiB`);
  console.log(`UTF-8 ${kb(Buffer.byteLength(realText, 'utf8'))} KiB (gzip ${kb(gzipSync(Buffer.from(realText, 'utf8')).length)} KiB): elements ${kb(u8(real.elements))} KiB of which of + made ${kb(tags)} KiB, frames ${kb(u8(real.frames))} KiB, lessons ${kb(u8(real.lessons))} KiB`);
  const seqP = (runs: number, fn: () => unknown) => { const t: number[] = []; for (let i = 0; i < runs; i++) { const a0 = performance.now(); fn(); t.push(performance.now() - a0); } t.sort((x, y) => x - y); return `median ${t[Math.floor(runs / 2)].toFixed(1)} ms, p95 ${t[Math.ceil(runs * 0.95) - 1].toFixed(1)} ms`; };
  console.log(`sequential, 30 runs: JSON.parse + parseCanvasDocument ${seqP(30, () => parseCanvasDocument(JSON.parse(realText)))}; serialize ${seqP(30, () => serializeCanvasDocument(real))}; service checkCanvasDocument ${seqP(30, () => checkCanvasDocument(JSON.parse(realText), Buffer.byteLength(realText)))}`);
  const dev = db.boards.flatMap((b) => b.document.diagrams).map((d, i) => compileLesson({ key: d.key, header: d.header, steps: d.steps ?? [], previous: (d.previous ?? []) as never, ...(d.theme && { theme: d.theme }), ...(d.shape && { shape: d.shape }) }, { x: 0, y: i * 1000 }));
  console.log(`dev lessons compiled: ${dev.length}; ${dev.map((c) => (c.ok ? `ok ${c.elements.length} elements, ${c.lesson.steps.length} steps, valid ${parseCanvasDocument({ format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] }).ok}` : `refused ${(c as { reason: string }).reason}`)).join('; ')}`);

  // ---- U2.B1: the U2 engine's load (CanvasSession: read, parse, upgrade, check) + scene, against today's Session on the same lessons ----
  const docStore = (text: string) => ({ getItem: async (k: string) => (k.endsWith('.canvas') ? text : null), setItem: async () => undefined });
  const canvasLoad = async (text: string) => { const s = new CanvasSession({ endpoint: 'http://u0.invalid/lesson', store: docStore(text) as never, storeKey: 'u2' }); await s.load(); if (s.loadError.canvas) throw new Error(s.loadError.canvas); return s.scene(); };
  const seqA = async (runs: number, fn: () => Promise<unknown>) => { const t: number[] = []; for (let i = 0; i < runs; i++) { const a0 = performance.now(); await fn(); t.push(performance.now() - a0); } t.sort((x, y) => x - y); return `median ${t[Math.floor(runs / 2)].toFixed(1)} ms, p95 ${t[Math.ceil(runs * 0.95) - 1].toFixed(1)} ms`; };
  const devDoc: CanvasDocument = { format: 1, elements: [], frames: [], lessons: [] };
  for (const c of dev) if (c.ok) { devDoc.elements.push(...c.elements); devDoc.frames.push(...c.frames); devDoc.lessons.push(c.lesson); }
  const devText = serializeCanvasDocument(devDoc);
  console.log(`U2.11 dev lessons: scriptOf round trip ${devDoc.lessons.filter((l) => scriptOf(devDoc, l.key)).length}/${devDoc.lessons.length}, unedited ${devDoc.lessons.filter((l) => unedited(devDoc, l.key)).length}/${devDoc.lessons.length}`);
  console.log(`\n## U2.B1 load + scene, sequential, 30 runs each (host load at start: ${(await import('node:os')).loadavg().map((n) => n.toFixed(2)).join(' ')})`);
  console.log(`40 lessons (${real.elements.length} elements): CanvasSession ${await seqA(30, () => canvasLoad(realText))}; today's Session ${await seqA(30, async () => (await scene(forty)).scene())}`);
  console.log(`dev lessons (${devDoc.lessons.length} lessons, ${devDoc.elements.length} elements): CanvasSession ${await seqA(30, () => canvasLoad(devText))}; today's Session ${await seqA(30, async () => (await scene(db.boards.flatMap((b) => b.document.diagrams))).scene())}`);
  console.log(`host load at end: ${(await import('node:os')).loadavg().map((n) => n.toFixed(2)).join(' ')}`);

  // ---- undo memory: Whiteboard keeps 100 whole-scene snapshots (arrays of element references) ----
  const gc = (globalThis as { gc?: () => void }).gc;
  if (gc) {
    const heap = () => { gc(); return process.memoryUsage().heapUsed; };
    const base = doc.elements as El[]; let h0 = heap();
    const drags: El[][] = []; let cur = base; for (let i = 0; i < 100; i++) { cur = cur.slice(); cur[i % cur.length] = move(cur[i % cur.length], 1, 1); drags.push(cur); }
    const dragBytes = heap() - h0; h0 = heap();
    const moves: El[][] = []; for (let i = 0; i < 100; i++) moves.push(base.map((e) => move(e, i, i)));
    const allBytes = heap() - h0;
    console.log(`undo (100 snapshots, ${base.length} elements): one-shape drags ${kb(dragBytes / 1024)} MiB; whole-board moves ${kb(allBytes / 1024)} MiB (keep ${drags.length + moves.length} live)`);
  } else console.log('undo: run node with --expose-gc');
  console.log(`version storage: 50 CANVAS versions of this document ≈ ${kb((bytes(doc) * 50) / 1024)} MiB UTF-8, ${kb((gzipSync(Buffer.from(text, 'utf8')).length * 50) / 1024)} MiB gzip (TOAST pglz is weaker than gzip: between the two)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
