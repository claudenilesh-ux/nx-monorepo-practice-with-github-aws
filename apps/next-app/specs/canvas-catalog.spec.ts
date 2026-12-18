import { COMPONENTS, DEFAULT, GRAPH_LIMITS, NODE_LOOK, connection, graphErrors, placeNode, type El } from '@nx-learning/canvas-core';
import { tokens } from '@nx-learning/design-tokens';
import type { IconName } from '@nx-learning/shared-ui';
import { componentCatalog } from '../src/app/editor/component-catalog';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Contract parity with the real service validator.
import { COMPONENT_IDS, validateSnapshot } from '../../diagram-service/src/snapshot';

// V2.03C P1: the canvas's copy of the catalog and its graph rules stay in step with V1 and the Diagram Service.

it('N11 the canvas catalog is the one client catalog, with the server ids and uic-icon names (V2.03D R1.4, D1)', () => {
  expect(componentCatalog).toBe(COMPONENTS);
  expect(COMPONENTS.map((c) => c.id).sort()).toEqual([...COMPONENT_IDS].sort());
  const icons: readonly IconName[] = ['server', 'zap', 'container', 'database', 'table', 'network', 'git-branch', 'globe', 'archive', 'monitor'];
  expect(COMPONENTS.filter((c) => !(icons as readonly string[]).includes(c.icon))).toEqual([]);
});

it('the node colours are the light theme tokens', () => {
  const l = tokens.color.light;
  expect(NODE_LOOK).toEqual({ surface: l.surface, border: l.divider, ink: l.textPrimary, accent: l.primary });
});

// P1 only: the canvas graph as a V1 snapshot, so the rules can be compared (the real adapter is P2)
const toSnapshot = (els: El[]) => ({
  nodes: els.filter((e) => e.type === 'node').map((n) => ({ id: n.id, componentId: n.component, position: { x: n.x, y: n.y } })),
  edges: els.filter((e) => e.type === 'arrow').map((a) => ({ id: a.id, source: a.start, target: a.end, sourceHandle: 'out', targetHandle: 'in' })),
});
const accepted = (els: El[]) => { try { validateSnapshot(toSnapshot(els)); return true; } catch { return false; } };

let n = 0;
const uuid = () => `abcdef00-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}`;
const node = (component = 'aws-ec2', x = 0, y = 0) => placeNode(component, [x, y], uuid(), DEFAULT);
const join = (a: El, b: El) => connection(a, b, uuid(), DEFAULT);

it('N3 graphErrors agrees with validateSnapshot on every crafted graph', () => {
  const a = node(), b = node('backend', 300), c = node('aws-s3', 0, 300), ab = join(a, b);
  const graphs: [string, El[]][] = [
    ['empty', []],
    ['one node', [a]],
    ['cycle and reverse', [a, b, c, ab, join(b, a), join(b, c), join(c, a)]],
    ['limit coordinates', [{ ...a, x: -GRAPH_LIMITS.coordinate, y: GRAPH_LIMITS.coordinate }]],
    ['node and edge share an id', [a, b, { ...ab, id: a.id }]],
    ['unknown component', [{ ...a, component: 'kafka' }]],
    ['duplicate node id', [a, { ...b, id: a.id }]],
    ['duplicate edge id', [a, b, c, ab, { ...join(b, c), id: ab.id }]],
    ['node id not a uuid', [{ ...a, id: 'e1' }]],
    ['uppercase uuid', [{ ...a, id: a.id.toUpperCase() }]],
    ['edge id not a uuid', [a, b, { ...ab, id: 'e2' }]],
    ['too many nodes', Array.from({ length: GRAPH_LIMITS.nodes + 1 }, () => node())],
    ['too many edges', [a, b, ...Array.from({ length: GRAPH_LIMITS.edges + 1 }, () => join(a, b))]],
    ['x out of range', [{ ...a, x: GRAPH_LIMITS.coordinate + 1 }]],
    ['y not finite', [{ ...a, y: Number.POSITIVE_INFINITY }]],
    ['self-loop', [a, { ...ab, end: a.id }]],
    ['duplicate connection', [a, b, ab, join(a, b)]],
    ['loose end', [a, { ...ab, end: undefined }]],
    ['end on a missing node', [a, ab]],
  ];
  for (const [name, els] of graphs) expect([name, graphErrors(els).length === 0]).toEqual([name, accepted(els)]);
});
