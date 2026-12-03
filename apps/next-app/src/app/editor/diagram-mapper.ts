import type { Edge, Node } from '@xyflow/react'; // Types only: the API client must not pull in the canvas library.
import { componentCatalog } from './component-catalog';

// The limits and rules of apps/diagram-service/src/snapshot.ts, which stays the authority.
export const SCHEMA_VERSION = 1;
export const MAX_NODES = 500;
export const MAX_EDGES = 2000;
export const MAX_COORDINATE = 1_000_000;
export const MAX_BODY_BYTES = 1024 * 1024;

export type FlowNode = Node<{ componentId: string }, 'architecture'>;
export interface SnapshotNode { readonly id: string; readonly componentId: string; readonly position: { readonly x: number; readonly y: number } }
export interface SnapshotEdge { readonly id: string; readonly source: string; readonly target: string; readonly sourceHandle: 'out'; readonly targetHandle: 'in' }
export interface Snapshot { readonly nodes: readonly SnapshotNode[]; readonly edges: readonly SnapshotEdge[] }
export interface SaveRequest { readonly operationId: string; readonly expectedRevision: number; readonly schemaVersion: number; readonly snapshot: Snapshot }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** A plain object with exactly these fields, or null. */
export function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(record, key)) ? record : null;
}

const coordinate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE;

/** Rebuilds a snapshot with a fixed key order, or returns null. Nothing is dropped or repaired: one bad item rejects the whole graph. */
export function parseSnapshot(value: unknown): Snapshot | null {
  const graph = exactRecord(value, ['nodes', 'edges']);
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || graph.nodes.length > MAX_NODES || graph.edges.length > MAX_EDGES) return null;
  const nodeIds = new Set<string>();
  const nodes: SnapshotNode[] = [];
  for (const item of graph.nodes) {
    const node = exactRecord(item, ['id', 'componentId', 'position']);
    const position = exactRecord(node?.position, ['x', 'y']);
    if (!node || !position || !isUuid(node.id) || nodeIds.has(node.id) || !coordinate(position.x) || !coordinate(position.y)) return null;
    const componentId = node.componentId;
    if (typeof componentId !== 'string' || !componentCatalog.some(entry => entry.id === componentId)) return null;
    nodeIds.add(node.id);
    nodes.push({ id: node.id, componentId, position: { x: position.x + 0, y: position.y + 0 } });
  }
  const edgeIds = new Set<string>();
  const connections = new Set<string>();
  const edges: SnapshotEdge[] = [];
  for (const item of graph.edges) {
    const edge = exactRecord(item, ['id', 'source', 'target', 'sourceHandle', 'targetHandle']);
    if (!edge || !isUuid(edge.id) || edgeIds.has(edge.id) || !isUuid(edge.source) || !isUuid(edge.target) || edge.sourceHandle !== 'out' || edge.targetHandle !== 'in') return null;
    const connection = `${edge.source}>${edge.target}`; // Directed: the reverse edge and cycles are allowed.
    if (edge.source === edge.target || !nodeIds.has(edge.source) || !nodeIds.has(edge.target) || connections.has(connection)) return null;
    edgeIds.add(edge.id);
    connections.add(connection);
    edges.push({ id: edge.id, source: edge.source, target: edge.target, sourceHandle: 'out', targetHandle: 'in' });
  }
  return { nodes, edges };
}

/** Logical fields only, in array order. Does not validate: an invalid graph must stay visible as a draft. */
export function toSnapshot(nodes: readonly FlowNode[], edges: readonly Edge[]): Snapshot {
  return {
    nodes: nodes.map(({ id, data, position }) => ({ id, componentId: data.componentId, position: { x: position.x + 0, y: position.y + 0 } })),
    edges: edges.map(({ id, source, target, sourceHandle, targetHandle }) => ({ id, source, target, sourceHandle: sourceHandle as 'out', targetHandle: targetHandle as 'in' })),
  };
}

export const toFlowEdge = (id: string, source: string, target: string): Edge =>
  ({ id, source, target, sourceHandle: 'out', targetHandle: 'in', type: 'smoothstep', markerEnd: { type: 'arrowclosed', color: 'var(--accent-primary)' }, selected: false });

export const nodeAriaLabel = (componentId: string, id: string) => `${componentCatalog.find(entry => entry.id === componentId)?.label} ${id}`;

export function toFlow(snapshot: Snapshot): { nodes: FlowNode[]; edges: Edge[] } {
  return {
    nodes: snapshot.nodes.map(({ id, componentId, position }) => ({ id, type: 'architecture', position: { ...position }, data: { componentId }, selected: false, ariaLabel: nodeAriaLabel(componentId, id) })),
    edges: snapshot.edges.map(({ id, source, target }) => toFlowEdge(id, source, target)),
  };
}

export const snapshotKey = (snapshot: Snapshot) => JSON.stringify(snapshot);

/** True when the Diagram Service contract accepts this complete request, including its size: a valid request is pure ASCII, so length is bytes. */
export const isSavable = (request: SaveRequest) =>
  parseSnapshot(request.snapshot) !== null && JSON.stringify(request).length <= MAX_BODY_BYTES;
