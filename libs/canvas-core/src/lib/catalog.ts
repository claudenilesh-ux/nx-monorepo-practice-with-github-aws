// Architecture nodes (V2.03C P1): the V1 diagram's catalog components as canvas elements, the two ports an arrow ties
// to, and the rules the Diagram Service's validateSnapshot enforces, so the canvas can say what it could not save.
// Only types come from ./elements, so the two modules do not load each other.
import type { El, Pt, Style, Surface } from "./elements";

export type Component = { id: string; label: string; category: string; icon: string; aliases: readonly string[] };
// The one client-side catalog (V2.03D R1.4, D1): ids, labels, categories, icons, order and the library search aliases.
// icon is a uic-icon name (canvas-catalog.spec.ts checks). The Diagram Service's COMPONENT_IDS stays the authority on
// what may be saved (its snapshot.spec.ts and canvas-catalog.spec.ts fail on any difference).
export const COMPONENTS: readonly Component[] = [
  { id: "aws-ec2", label: "EC2", category: "Compute", icon: "server", aliases: ["amazon", "aws", "compute", "virtual machine"] },
  { id: "aws-lambda", label: "Lambda", category: "Compute", icon: "zap", aliases: ["aws", "serverless", "function", "compute"] },
  { id: "aws-ecs", label: "ECS", category: "Compute", icon: "container", aliases: ["amazon", "aws", "elastic container service", "compute"] },
  { id: "postgresql", label: "PostgreSQL", category: "Database", icon: "database", aliases: ["sql", "relational", "postgres"] },
  { id: "mongodb", label: "MongoDB", category: "Database", icon: "database", aliases: ["nosql", "document"] },
  { id: "aws-dynamodb", label: "DynamoDB", category: "Database", icon: "table", aliases: ["amazon", "aws", "nosql", "database"] },
  { id: "aws-api-gateway", label: "API Gateway", category: "Networking", icon: "network", aliases: ["amazon", "aws", "networking", "api"] },
  { id: "load-balancer", label: "Load Balancer", category: "Networking", icon: "git-branch", aliases: ["networking", "traffic", "elb"] },
  { id: "aws-cloudfront", label: "CloudFront", category: "Networking", icon: "globe", aliases: ["amazon", "aws", "cdn", "networking"] },
  { id: "aws-s3", label: "S3", category: "Storage", icon: "archive", aliases: ["amazon", "aws", "object", "bucket", "storage"] },
  { id: "frontend", label: "Frontend", category: "Applications", icon: "monitor", aliases: ["client", "web", "browser", "ui", "application"] },
  { id: "backend", label: "Backend", category: "Applications", icon: "server", aliases: ["server", "api", "application"] },
];
export const componentOf = (id?: string) => COMPONENTS.find((c) => c.id === id);

// the V1 node box (project-canvas.css: width --space-8 + --space-7, min-height --space-8 + --space-2); x, y: top left
export const NODE_W = 112, NODE_H = 72;
// what validateSnapshot allows (apps/diagram-service/src/snapshot.ts)
export const GRAPH_LIMITS = { nodes: 500, edges: 2000, coordinate: 1_000_000 } as const;

// a node's colours: V1's --bg-surface, --border-default, --text-primary and --accent-primary. The host passes its
// theme's values in the Pen; without them a node has the light theme's. Copied, not imported: tutor-service loads
// this lib from plain tsc output, which cannot resolve package aliases (canvas-catalog.spec.ts checks they match).
export type NodeLook = { surface: string; border: string; ink: string; accent: string };
export const NODE_LOOK: NodeLook = { surface: "#ffffff", border: "#e8eaec", ink: "#172454", accent: "#fc575b" };

export const isNode = (e: El) => e.type === "node";
// in: top centre, out: bottom centre (V1's handles)
export const ports = (n: El): { in: Pt; out: Pt } => ({ in: [n.x + n.w / 2, n.y], out: [n.x + n.w / 2, n.y + n.h] });

// a node of the component centred on p; the caller makes the id (a UUID: the snapshot requires one)
export const placeNode = (component: string, p: Pt, id: string, style: Style): El =>
  ({ ...style, id, type: "node", component, x: p[0] - NODE_W / 2, y: p[1] - NODE_H / 2, w: NODE_W, h: NODE_H, seed: 1 });

// a straight arrow from the source's out port to the target's in port, tied to both, so it follows them
export function connection(source: El, target: El, id: string, style: Style): El {
  const a = ports(source).out, b = ports(target).in, x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
  return { ...style, id, type: "arrow", start: source.id, end: target.id, x, y, w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), seed: 1, points: [[a[0] - x, a[1] - y], [b[0] - x, b[1] - y]] };
}

// V1's connect rule: two different nodes, not already joined in that direction (the reverse direction and cycles are fine)
export function canConnect(els: El[], source: string, target: string): boolean {
  const node = (id: string) => els.some((e) => e.id === id && isNode(e));
  return source !== target && node(source) && node(target) && !els.some((e) => e.type === "arrow" && e.start === source && e.end === target);
}

// takes the elements out, and every arrow tied to one of them (deleting a node deletes its connections)
export function removeNodes(els: El[], ids: string[]): El[] {
  const gone = new Set(ids);
  return els.filter((e) => !gone.has(e.id) && !(e.type === "arrow" && (gone.has(e.start ?? "") || gone.has(e.end ?? ""))));
}

export type GraphCode = "unknown-component" | "duplicate-id" | "not-uuid" | "too-many-nodes" | "too-many-edges" | "out-of-range"
  | "self-loop" | "duplicate-connection" | "dangling" | "unsupported";
export type GraphError = { id?: string; code: GraphCode };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/; // lowercase only, as validateSnapshot
const KNOWN = new Set(COMPONENTS.map((c) => c.id));

// why the board could not be saved as a V1 diagram; [] when it can. Ids are unique per list (nodes, connections), as in
// the snapshot. Any element other than a node or an arrow is unsupported
export function graphErrors(els: El[]): GraphError[] {
  const out: GraphError[] = [], add = (code: GraphCode, id?: string) => out.push(id === undefined ? { code } : { id, code });
  const nodes = els.filter(isNode), arrows = els.filter((e) => e.type === "arrow"), nodeIds = new Set<string>(), edgeIds = new Set<string>(), pairs = new Set<string>();
  for (const e of els) if (!isNode(e) && e.type !== "arrow") add("unsupported", e.id);
  if (nodes.length > GRAPH_LIMITS.nodes) add("too-many-nodes");
  if (arrows.length > GRAPH_LIMITS.edges) add("too-many-edges");
  const fits = (v: number) => Number.isFinite(v) && Math.abs(v) <= GRAPH_LIMITS.coordinate;
  for (const n of nodes) {
    if (!UUID.test(n.id)) add("not-uuid", n.id);
    if (nodeIds.has(n.id)) add("duplicate-id", n.id); else nodeIds.add(n.id);
    if (!KNOWN.has(n.component ?? "")) add("unknown-component", n.id);
    if (!fits(n.x) || !fits(n.y)) add("out-of-range", n.id);
  }
  for (const a of arrows) {
    if (!UUID.test(a.id)) add("not-uuid", a.id);
    if (edgeIds.has(a.id)) add("duplicate-id", a.id); else edgeIds.add(a.id);
    if (!a.start || !a.end || !nodeIds.has(a.start) || !nodeIds.has(a.end)) { add("dangling", a.id); continue; }
    if (a.start === a.end) { add("self-loop", a.id); continue; }
    const pair = `${a.start}>${a.end}`;
    if (pairs.has(pair)) add("duplicate-connection", a.id); else pairs.add(pair);
  }
  return out;
}

// the in and out ports as small rings (shown on a selected node, or on every node while connecting)
export function drawPorts(ctx: Surface, n: El, look: NodeLook = NODE_LOOK, z = 1) {
  ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 1 / z; ctx.fillStyle = look.surface; ctx.strokeStyle = look.accent;
  for (const [px, py] of [ports(n).in, ports(n).out]) { ctx.beginPath(); ctx.arc(px, py, 4 / z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
