import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPONENT_IDS, MAX_EDGES, MAX_NODES, fingerprint, validateSaveRequest } from './snapshot';

const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
const node = (id: string, extra: object = {}) => ({ id, componentId: 'aws-ec2', position: { x: 1.5, y: -2 }, ...extra });
const edge = (source: string, target: string, extra: object = {}) => ({ id: randomUUID(), source, target, sourceHandle: 'out', targetHandle: 'in', ...extra });
const body = (snapshot: unknown = { nodes: [node(a), node(b)], edges: [edge(a, b)] }, extra: object = {}) => ({ operationId: randomUUID(), expectedRevision: 0, schemaVersion: 1, snapshot, ...extra });
const graph = (nodes: unknown, edges: unknown = []) => body({ nodes, edges });

describe('component catalog parity', () => {
  it('accepts exactly the frontend catalog IDs', () => {
    const source = readFileSync(join(__dirname, '../../next-app/src/app/editor/component-catalog.ts'), 'utf8');
    const ids = [...source.matchAll(/^\s*id:\s*["']([^"']+)["']/gm)].map((match) => match[1]);
    expect(ids).toHaveLength(12);
    expect([...COMPONENT_IDS].sort()).toEqual([...ids].sort());
  });
});

describe('validateSaveRequest', () => {
  it('returns an equal request for valid graphs, including reverse edges, cycles and every component', () => {
    const request = body({ nodes: [node(a), node(b), node(c)], edges: [edge(a, b), edge(b, a), edge(b, c), edge(c, a)] }, { expectedRevision: 7 });
    expect(validateSaveRequest(request)).toEqual(request);
    const all = graph([...COMPONENT_IDS].map((componentId) => node(randomUUID(), { componentId })));
    expect(validateSaveRequest(all)).toEqual(all);
    expect(validateSaveRequest(graph([]))).toMatchObject({ snapshot: { nodes: [], edges: [] } });
  });
  it('accepts the exact limits', () => {
    const nodes = Array.from({ length: MAX_NODES }, () => node(randomUUID(), { position: { x: 1_000_000, y: -1_000_000 } }));
    const edges = Array.from({ length: MAX_EDGES }, (_, i) => edge(nodes[i % 500].id, nodes[(i + 1 + Math.floor(i / 500)) % 500].id));
    expect(validateSaveRequest(graph(nodes, edges)).snapshot.edges).toHaveLength(MAX_EDGES);
    expect(() => validateSaveRequest(graph([...nodes, node(randomUUID())]))).toThrow();
    expect(() => validateSaveRequest(graph(nodes, [...edges, edge(nodes[0].id, nodes[9].id)]))).toThrow();
  });

  it.each<[string, unknown]>([
    ['null', null], ['array', []], ['string', 'x'], ['undefined', undefined],
    ['unknown top field', body(undefined, { actorId: 'user_x' })],
    ['__proto__ field', JSON.parse(JSON.stringify(body()).replace('{', '{"__proto__":{},'))],
    ['missing operationId', { expectedRevision: 0, schemaVersion: 1, snapshot: { nodes: [], edges: [] } }],
    ['invalid operationId', body(undefined, { operationId: 'x' })],
    ['uppercase operationId', body(undefined, { operationId: 'AAAAAAAA-0000-4000-8000-000000000000' })],
    ...[-1, 1.5, '0', null, NaN, 2_147_483_647].map((expectedRevision): [string, unknown] => [`expectedRevision ${expectedRevision}`, body(undefined, { expectedRevision })]),
    ...[0, 2, '1', null].map((schemaVersion): [string, unknown] => [`schemaVersion ${schemaVersion}`, body(undefined, { schemaVersion })]),
    ['snapshot array', body([])], ['snapshot viewport', body({ nodes: [], edges: [], viewport: {} })], ['snapshot without edges', body({ nodes: [] })],
    ['nodes object', graph({})], ['edges null', graph([], null)], ['null node', graph([null])],
    ...['selected', 'dragging', 'measured', 'ariaLabel', 'type', 'data'].map((field): [string, unknown] => [`node field ${field}`, graph([node(a, { [field]: true })])]),
    ['node without position', graph([{ id: a, componentId: 'aws-ec2' }])],
    ['invalid node id', graph([node('node-1')])], ['duplicate node id', graph([node(a), node(a)])],
    ['unknown component', graph([node(a, { componentId: 'redis' })])], ['inherited component name', graph([node(a, { componentId: 'constructor' })])],
    ...[1_000_000.1, -1_000_001, Infinity, NaN, '1', null].map((x): [string, unknown] => [`coordinate ${x}`, graph([node(a, { position: { x, y: 0 } })])]),
    ['extra position field', graph([node(a, { position: { x: 0, y: 0, z: 0 } })])],
    ['dangling source', graph([node(a), node(b)], [edge(c, b)])], ['dangling target', graph([node(a), node(b)], [edge(a, c)])],
    ['self connection', graph([node(a)], [edge(a, a)])],
    ['duplicate directed connection', graph([node(a), node(b)], [edge(a, b), edge(a, b)])],
    ['duplicate edge id', graph([node(a), node(b)], [edge(a, b, { id: c }), edge(b, a, { id: c })])],
    ['swapped handles', graph([node(a), node(b)], [edge(a, b, { sourceHandle: 'in', targetHandle: 'out' })])],
    ['null handle', graph([node(a), node(b)], [edge(a, b, { sourceHandle: null })])],
    ['edge field markerEnd', graph([node(a), node(b)], [edge(a, b, { markerEnd: {} })])],
    ['invalid edge id', graph([node(a), node(b)], [edge(a, b, { id: 'e' })])],
  ])('rejects %s', (_name, value) => { expect(() => validateSaveRequest(value)).toThrow('Invalid save request'); });
});

describe('fingerprint', () => {
  const request = body();
  const hash = (value: unknown, actor = 'user_a', project = a) => fingerprint(actor, project, validateSaveRequest(value));
  it('ignores object key order and -0, but not array order', () => {
    const reordered = { snapshot: { edges: [], nodes: [{ position: { y: 0, x: -0 }, componentId: 'backend', id: a }, node(b)] }, schemaVersion: 1, expectedRevision: -0, operationId: request.operationId };
    const plain = { operationId: request.operationId, expectedRevision: 0, schemaVersion: 1, snapshot: { nodes: [{ id: a, componentId: 'backend', position: { x: 0, y: 0 } }, node(b)], edges: [] } };
    expect(hash(reordered)).toBe(hash(plain));
    expect(hash({ ...plain, snapshot: { ...plain.snapshot, nodes: [...plain.snapshot.nodes].reverse() } })).not.toBe(hash(plain));
    expect(hash(plain)).toMatch(/^[0-9a-f]{64}$/);
  });
  it('binds actor, project, operation, revision and snapshot', () => {
    const others = [hash(request, 'user_b'), hash(request, 'user_a', b), hash({ ...request, operationId: randomUUID() }), hash({ ...request, expectedRevision: 1 }), hash({ ...request, snapshot: { nodes: [], edges: [] } })];
    expect(new Set([hash(request), ...others]).size).toBe(6);
  });
});
