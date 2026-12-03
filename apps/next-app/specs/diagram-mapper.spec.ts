/** @jest-environment node */
// eslint-disable-next-line @nx/enforce-module-boundaries -- Contract parity with the real service validator.
import { validateSaveRequest } from '../../diagram-service/src/snapshot';
import { MAX_BODY_BYTES, MAX_COORDINATE, isSavable, parseSnapshot, snapshotKey, toFlow, toSnapshot, type FlowNode, type Snapshot } from '../src/app/editor/diagram-mapper';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const snapshot: Snapshot = {
  nodes: [{ id: id(2), componentId: 'aws-ec2', position: { x: -12.5, y: 999999.25 } }, { id: id(1), componentId: 'postgresql', position: { x: 0, y: 0 } }],
  edges: [{ id: id(3), source: id(2), target: id(1), sourceHandle: 'out', targetHandle: 'in' }, { id: id(4), source: id(1), target: id(2), sourceHandle: 'out', targetHandle: 'in' }],
};
const request = (graph: Snapshot) => ({ operationId: id(99), expectedRevision: 0, schemaVersion: 1, snapshot: graph });
const serviceAccepts = (graph: Snapshot) => { try { validateSaveRequest(JSON.parse(JSON.stringify(request(graph)))); return true; } catch { return false; } };

it('round-trips identities, coordinates, directed edges and order, and hydrates the rendering fields', () => {
  const flow = toFlow(snapshot);
  expect(flow.nodes[0]).toMatchObject({ id: id(2), type: 'architecture', data: { componentId: 'aws-ec2' }, ariaLabel: `EC2 ${id(2)}` });
  expect(flow.edges[0]).toMatchObject({ type: 'smoothstep', sourceHandle: 'out', targetHandle: 'in', markerEnd: { type: 'arrowclosed' } });
  expect(toSnapshot(flow.nodes, flow.edges)).toEqual(snapshot);
  expect(snapshotKey(toSnapshot(flow.nodes, flow.edges))).toBe(snapshotKey(snapshot));
  expect(validateSaveRequest(request(snapshot)).snapshot).toEqual(snapshot);
});
it('excludes transient React Flow state', () => {
  const { nodes, edges } = toFlow(snapshot);
  const noisy = nodes.map(node => ({ ...node, selected: true, dragging: true, measured: { width: 1, height: 2 }, width: 5 })) as FlowNode[];
  expect(snapshotKey(toSnapshot(noisy, edges.map(edge => ({ ...edge, selected: true, zIndex: 4 }))))).toBe(snapshotKey(snapshot));
});
it('does not share mutable positions with the canvas', () => {
  const flow = toFlow(snapshot);
  flow.nodes[0].position.x = 5;
  expect(snapshot.nodes[0].position.x).toBe(-12.5);
});
it('agrees with the Diagram Service on valid, limit and malformed graphs', () => {
  const [first, second] = snapshot.nodes; const [edge] = snapshot.edges;
  const nodes = (count: number) => Array.from({ length: count }, (_, i) => ({ ...first, id: id(i + 1) }));
  const edges = (count: number) => Array.from({ length: count }, (_, i) => ({ ...edge, id: id(i + 1000), source: id((i % 100) + 1), target: id(101 + Math.floor(i / 100)) }));
  const cases: [string, unknown, boolean][] = [
    ['empty', { nodes: [], edges: [] }, true],
    ['500 nodes, 2000 edges', { nodes: nodes(500), edges: edges(2000) }, true],
    ['501 nodes', { nodes: nodes(501), edges: [] }, false],
    ['2001 edges', { nodes: nodes(500), edges: edges(2001) }, false],
    ['largest coordinate', { nodes: [{ ...first, position: { x: MAX_COORDINATE, y: -MAX_COORDINATE } }], edges: [] }, true],
    ['too large coordinate', { nodes: [{ ...first, position: { x: MAX_COORDINATE + 1, y: 0 } }], edges: [] }, false],
    ['non-finite coordinate', { nodes: [{ ...first, position: { x: NaN, y: 0 } }], edges: [] }, false],
    ['unknown component', { nodes: [{ ...first, componentId: 'nope' }], edges: [] }, false],
    ['duplicate node', { nodes: [first, first], edges: [] }, false],
    ['uppercase UUID', { nodes: [{ ...first, id: 'ABCDEF00-0000-4000-8000-000000000000' }], edges: [] }, false],
    ['extra field', { nodes: [{ ...first, selected: true }], edges: [] }, false],
    ['missing endpoint', { nodes: [first], edges: [edge] }, false],
    ['self edge', { nodes: [first, second], edges: [{ ...edge, target: edge.source }] }, false],
    ['duplicate connection', { nodes: [first, second], edges: [edge, { ...edge, id: id(50) }] }, false],
    ['wrong handle', { nodes: [first, second], edges: [{ ...edge, sourceHandle: 'in' }] }, false],
  ];
  for (const [name, graph, ok] of cases) {
    expect([name, parseSnapshot(graph) !== null]).toEqual([name, ok]);
    expect([name, isSavable(request(graph as Snapshot))]).toEqual([name, ok]);
    expect([name, serviceAccepts(graph as Snapshot)]).toEqual([name, ok]);
  }
  for (const junk of [null, [], 'x', {}, { nodes: {}, edges: [] }]) expect(parseSnapshot(junk)).toBeNull();
});
it('keeps the largest permitted graph below the request limit', () => {
  const nodes = Array.from({ length: 500 }, (_, i) => ({ id: id(i + 1), componentId: 'aws-api-gateway', position: { x: -999999.1234567891, y: -999999.1234567891 } }));
  const edges = Array.from({ length: 2000 }, (_, i) => ({ id: id(i + 1000), source: id((i % 100) + 1), target: id(101 + Math.floor(i / 100)), sourceHandle: 'out' as const, targetHandle: 'in' as const }));
  expect(JSON.stringify(request({ nodes, edges })).length).toBeLessThan(MAX_BODY_BYTES);
});
