/** @jest-environment node */
// eslint-disable-next-line @nx/enforce-module-boundaries -- Contract parity with the real service validator.
import { validateSaveRequest } from '../../diagram-service/src/snapshot';
import { DEFAULT, NODE_H, NODE_W, connection, move, ports, type El } from '@nx-learning/canvas-core';
import { fromSnapshot, toSnapshotFromCanvas } from '../src/app/editor/canvas-mapper';
import { MAX_COORDINATE, parseSnapshot, snapshotKey, type Snapshot } from '../src/app/editor/diagram-mapper';

// V2.03C P2: stored Diagram snapshot <-> canvas elements.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const look = { node: { ...DEFAULT, rough: 0 as const }, edge: { ...DEFAULT, rough: 0 as const, stroke: '#fc575b' } };
const node = (n: number, componentId = 'aws-ec2', x = n * 10, y = -n * 7.5) => ({ id: id(n), componentId, position: { x, y } });
const edge = (n: number, source: number, target: number) => ({ id: id(n), source: id(source), target: id(target), sourceHandle: 'out' as const, targetHandle: 'in' as const });
const load = (s: unknown) => { const r = fromSnapshot(s, look); if (!r.ok) throw new Error('refused'); return r.els; };
const save = (els: El[]) => { const r = toSnapshotFromCanvas(els); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.snapshot; };

const sample: Snapshot = { nodes: [node(2, 'postgresql'), node(1, 'aws-lambda', -12.5, 999999.25)], edges: [edge(4, 1, 2), edge(3, 2, 1)] };
const big = { nodes: Array.from({ length: 500 }, (_, i) => node(i + 1, 'aws-api-gateway', -999999.1234567891, i)), edges: Array.from({ length: 2000 }, (_, i) => edge(i + 1000, (i % 100) + 1, 101 + Math.floor(i / 100))) };
const fixtures: [string, unknown][] = [
  ['empty', { nodes: [], edges: [] }],
  ['one node', { nodes: [node(1)], edges: [] }],
  ['reverse pair, unsorted ids', sample],
  ['cycle', { nodes: [node(1), node(2), node(3)], edges: [edge(10, 1, 2), edge(11, 2, 3), edge(12, 3, 1)] }],
  ['limit coordinates', { nodes: [node(1, 'aws-s3', MAX_COORDINATE, -MAX_COORDINATE)], edges: [] }],
  ['negative zero', { nodes: [node(1, 'frontend', -0, -0)], edges: [] }],
  ['500 nodes, 2000 edges', big],
];

it('S1 maps ids, components, positions and directed edges 1:1, arrows on the ports', () => {
  const els = load(sample), [b, a, ab] = els;
  expect(els.map(e => [e.type, e.id])).toEqual([['node', id(2)], ['node', id(1)], ['arrow', id(4)], ['arrow', id(3)]]);
  expect([a.component, a.x, a.y, a.w, a.h]).toEqual(['aws-lambda', -12.5, 999999.25, NODE_W, NODE_H]);
  expect([ab.start, ab.end, ab.points?.map(([x, y]) => [ab.x + x, ab.y + y])]).toEqual([id(1), id(2), [ports(a).out, ports(b).in]]);
  expect(ab.stroke).toBe('#fc575b');
});

it('S2 R10 a round trip gives the canonical snapshot and the same snapshotKey', () => {
  for (const [name, s] of fixtures) {
    const canonical = parseSnapshot(s) as Snapshot, back = save(load(s));
    expect([name, back]).toEqual([name, canonical]);
    expect([name, snapshotKey(back)]).toEqual([name, snapshotKey(canonical)]);
  }
  expect(Object.is(save(load(fixtures[5][1])).nodes[0].position.x, 0)).toBe(true); // -0 is stored as 0, as JSONB does
});

it('S4 R16 refuses whole every snapshot V1 refuses', () => {
  const [first, second] = sample.nodes, [e] = sample.edges;
  const bad: unknown[] = [
    null, [], 'x', {}, { nodes: {}, edges: [] }, { nodes: [], edges: [], extra: 1 },
    { nodes: [...big.nodes, node(501)], edges: [] }, { nodes: big.nodes, edges: [...big.edges, edge(9999, 1, 102)] },
    { nodes: [{ ...first, position: { x: MAX_COORDINATE + 1, y: 0 } }], edges: [] }, { nodes: [{ ...first, position: { x: NaN, y: 0 } }], edges: [] },
    { nodes: [{ ...first, componentId: 'kafka' }], edges: [] }, { nodes: [first, first], edges: [] },
    { nodes: [{ ...first, id: first.id.replace(/0/, 'A') }], edges: [] }, { nodes: [{ ...first, selected: true }], edges: [] },
    { nodes: [{ ...first, position: { x: 1, y: 2, z: 3 } }], edges: [] }, { nodes: [first], edges: [e] },
    { nodes: [first, second], edges: [{ ...e, target: e.source }] }, { nodes: [first, second], edges: [e, { ...e, id: id(50) }] },
    { nodes: [first, second], edges: [{ ...e, sourceHandle: 'in' }] }, { nodes: [first, second], edges: [{ ...e, label: 'x' }] },
  ];
  for (const s of bad) {
    expect(parseSnapshot(s)).toBeNull();
    expect(fromSnapshot(s, look)).toEqual({ ok: false, reason: 'invalid-snapshot' });
  }
});

it('S5 R16 refuses a canvas the snapshot cannot hold, with the reasons, never partly', () => {
  const els = load(sample), [b, a, ab] = els, other = { ...DEFAULT, id: id(77), type: 'rect' as const, x: 0, y: 0, w: 5, h: 5, seed: 1 };
  const cases: [string, El[]][] = [
    ['unsupported', [...els, other]],
    ['dangling', [a, ab]],
    ['self-loop', [a, b, { ...ab, end: a.id }]],
    ['duplicate-connection', [a, b, ab, { ...ab, id: id(78) }]],
    ['not-uuid', [{ ...a, id: 'e1' }]],
    ['unknown-component', [{ ...a, component: 'kafka' }]],
    ['out-of-range', [{ ...a, x: MAX_COORDINATE + 0.5 }]],
  ];
  for (const [code, list] of cases) {
    const r = toSnapshotFromCanvas(list);
    expect([code, r.ok]).toEqual([code, false]);
    if (!r.ok) expect(r.errors.map(x => x.code)).toContain(code);
  }
});

it('S6 the Diagram Service accepts whatever the adapter saves', () => {
  for (const [, s] of fixtures) {
    const snapshot = save(load(s)), request = { operationId: id(99), expectedRevision: 0, schemaVersion: 1, snapshot };
    expect(validateSaveRequest(JSON.parse(JSON.stringify(request))).snapshot).toEqual(snapshot);
  }
});

it('S7 R15 only a real edit changes the key', () => {
  const base = snapshotKey(sample), els = load(sample);
  expect(snapshotKey(save(els.map(e => ({ ...e, seed: 9, stroke: '#000', opacity: 50 }))))).toBe(base); // styles are not stored
  expect(snapshotKey(save(els.map(e => (e.id === id(1) ? move(e, 30, 0) : e))))).not.toBe(base);
  const extra = { ...els[0], id: id(5) }, added = save([...els, extra, connection(extra, els[1], id(6), look.edge)]);
  expect(added.nodes.map(n => n.id)).toEqual([id(2), id(1), id(5)]); // new items go to the end, as in V1
  expect(added.edges.map(x => x.id)).toEqual([id(4), id(3), id(6)]);
  expect(snapshotKey(save(els))).toBe(base); // added then removed: back to the original
});
