import { NODE_H, NODE_W, connection, graphErrors, type El, type GraphError, type Style } from '@nx-learning/canvas-core';
import { parseSnapshot, type Snapshot } from './diagram-mapper';

// V2.03C P2: the stored Diagram snapshot (unchanged, schema v1) as Magic Canvas elements and back. Pure and in the
// browser: no data conversion. Nothing is dropped or repaired: a graph either converts whole or is refused.
// Order matters: snapshotKey is JSON.stringify, so a load followed by a save with no edit must give the same arrays.

export type Loaded = { ok: true; els: El[] } | { ok: false; reason: 'invalid-snapshot' };
export type Saved = { ok: true; snapshot: Snapshot } | { ok: false; errors: GraphError[] };

/** Nodes, then edges, each in snapshot order; ids, components and top-left positions 1:1. Refused whole if V1 would refuse it. */
export function fromSnapshot(value: unknown, look: { node: Style; edge: Style }): Loaded {
  const snapshot = parseSnapshot(value);
  if (!snapshot) return { ok: false, reason: 'invalid-snapshot' };
  const nodes = snapshot.nodes.map(({ id, componentId, position }): El => ({ ...look.node, id, type: 'node', component: componentId, x: position.x, y: position.y, w: NODE_W, h: NODE_H, seed: 1 }));
  const byId = new Map(nodes.map(node => [node.id, node]));
  // parseSnapshot guarantees both ends exist
  const edges = snapshot.edges.map(({ id, source, target }) => connection(byId.get(source) as El, byId.get(target) as El, id, look.edge));
  return { ok: true, els: [...nodes, ...edges] };
}

/** The graph's logical fields, nodes and edges each in canvas order; refused with graphErrors' reasons, never partial. */
export function toSnapshotFromCanvas(els: readonly El[]): Saved {
  const errors = graphErrors([...els]);
  if (errors.length) return { ok: false, errors };
  const snapshot = parseSnapshot({
    nodes: els.filter(e => e.type === 'node').map(n => ({ id: n.id, componentId: n.component, position: { x: n.x + 0, y: n.y + 0 } })),
    edges: els.filter(e => e.type === 'arrow').map(a => ({ id: a.id, source: a.start, target: a.end, sourceHandle: 'out', targetHandle: 'in' })),
  });
  // a guard: graphErrors mirrors these rules, so this only fires if the two ever drift apart
  return snapshot ? { ok: true, snapshot } : { ok: false, errors: [{ code: 'unsupported' }] };
}
