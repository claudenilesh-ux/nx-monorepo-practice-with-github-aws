// Architecture nodes (V2.03C P1): ports, rules, removal, tied arrows and drawing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPONENTS, GRAPH_LIMITS, NODE_H, NODE_W, canConnect, connection, drawPorts, graphErrors, placeNode, ports, removeNodes, type GraphCode } from "./catalog";
import { CATALOG_ICONS } from "./catalog-icons";
import { DEFAULT, drawEl, resize, shiftEnds, tieAt, type El, type Surface } from "./elements";

let n = 0;
const uuid = () => `abcdef00-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
const node = (component = "aws-ec2", x = 0, y = 0) => placeNode(component, [x + NODE_W / 2, y + NODE_H / 2], uuid(), DEFAULT);
const join2 = (a: El, b: El) => connection(a, b, uuid(), DEFAULT);
const codes = (els: El[]) => graphErrors(els).map((e) => e.code);

// a Surface that records every call and assignment, so a test sees what was drawn
function fake() {
  const calls: [string, unknown[]][] = [];
  const target: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1 };
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push([k, a]); return k === "measureText" ? { width: 10 } : undefined; }),
    set: (t, k: string, v) => { t[k] = v; calls.push([`=${k}`, [v]]); return true; },
  }) as unknown as Surface;
  return { ctx, calls };
}
const SURFACE = new Set(["save", "restore", "translate", "scale", "rotate", "clip", "beginPath", "closePath", "moveTo", "lineTo", "quadraticCurveTo", "arc", "stroke", "fill", "setLineDash", "fillText", "measureText"]);

test("N1 a node: catalog id, V1 size, ports top and bottom centre", () => {
  const a = node("postgresql", 100, 200);
  assert.deepEqual([a.type, a.component, a.x, a.y, a.w, a.h], ["node", "postgresql", 100, 200, 112, 72]);
  assert.deepEqual(ports(a), { in: [156, 200], out: [156, 272] });
  assert.equal(resize(a, 0, 0, 300, 300), a, "no resizing");
  assert.equal(tieAt([a], [150, 230])?.id, a.id, "an arrow end ties to a node");
});

test("N2 graphErrors: each code on a crafted graph, none on valid graphs", () => {
  const a = node(), b = node("backend", 300), c = node("aws-s3", 0, 300);
  assert.deepEqual(codes([]), []);
  assert.deepEqual(codes([a, b, c, join2(a, b), join2(b, a), join2(b, c), join2(c, a)]), [], "reverse direction and cycles are fine");
  const bad: [GraphCode, El[]][] = [
    ["unknown-component", [{ ...a, component: "kafka" }]],
    ["duplicate-id", [a, { ...b, id: a.id }]],
    ["not-uuid", [{ ...a, id: "e123" }]],
    ["not-uuid", [{ ...a, id: a.id.toUpperCase() }]],
    ["too-many-nodes", Array.from({ length: GRAPH_LIMITS.nodes + 1 }, () => node())],
    ["too-many-edges", [a, b, ...Array.from({ length: GRAPH_LIMITS.edges + 1 }, () => join2(a, b))]],
    ["out-of-range", [{ ...a, x: 1_000_001 }]],
    ["out-of-range", [{ ...a, y: Number.NaN }]],
    ["self-loop", [a, { ...join2(a, b), end: a.id }]],
    ["duplicate-connection", [a, b, join2(a, b), join2(a, b)]],
    ["dangling", [a, { ...join2(a, b), end: undefined }]],
    ["dangling", [a, join2(a, b)]], // b is not on the board
    ["unsupported", [a, { ...DEFAULT, id: uuid(), type: "rect", x: 0, y: 0, w: 10, h: 10, seed: 1 }]],
  ];
  for (const [code, els] of bad) assert.ok(codes(els).includes(code), `${code}: ${JSON.stringify(codes(els))}`);
  assert.deepEqual(codes([a, { ...b, x: -1_000_000, y: 1_000_000 }]), [], "the limit itself is allowed");
  assert.deepEqual(graphErrors([{ ...a, component: "kafka" }]), [{ id: a.id, code: "unknown-component" }], "errors name the element");
  assert.deepEqual(codes([a, b, { ...join2(a, b), id: a.id }]), [], "ids are unique per list, as in the snapshot");
});

test("N4 canConnect: V1's rule", () => {
  const a = node(), b = node("backend", 300), r = { ...DEFAULT, id: uuid(), type: "rect" as const, x: 0, y: 0, w: 10, h: 10, seed: 1 }, els = [a, b, r, join2(a, b)];
  assert.equal(canConnect(els, a.id, a.id), false, "no self-loop");
  assert.equal(canConnect(els, a.id, b.id), false, "no duplicate");
  assert.equal(canConnect(els, b.id, a.id), true, "the reverse direction is allowed");
  assert.equal(canConnect(els, a.id, r.id), false, "only nodes");
  assert.equal(canConnect(els, a.id, "missing"), false);
});

test("N5 removeNodes: the nodes and their connections, nothing else", () => {
  const a = node(), b = node("backend", 300), c = node("aws-s3", 0, 300), ab = join2(a, b), bc = join2(b, c), ca = join2(c, a);
  assert.deepEqual(removeNodes([a, b, c, ab, bc, ca], [b.id]).map((e) => e.id), [a.id, c.id, ca.id]);
  assert.deepEqual(removeNodes([a, b, ab], [ab.id]).map((e) => e.id), [a.id, b.id], "a connection alone");
});

test("N6 a moved node keeps its tied arrows on its ports", () => {
  const a = node(), b = node("backend", 300, 200), ab = join2(a, b), abs = (e: El) => e.points!.map(([x, y]) => [e.x + x, e.y + y]);
  assert.deepEqual(abs(ab), [ports(a).out, ports(b).in]);
  const moved = { ...b, x: b.x + 40, y: b.y - 30 }, after = shiftEnds(ab, false, true, 40, -30);
  assert.deepEqual(abs(after), [ports(a).out, ports(moved).in]);
});

test("N7 drawEl draws a node with Surface calls only: box, icon, label", () => {
  const { ctx, calls } = fake(), paths: string[] = [];
  drawEl(ctx, node("aws-lambda", 10, 20), { fonts: { sans: "Inter" } as never, path: (d) => (paths.push(d), d) });
  for (const [k] of calls) if (!k.startsWith("=")) assert.ok(SURFACE.has(k), `not a Surface call: ${k}`);
  assert.ok(calls.some(([k]) => k === "quadraticCurveTo") && calls.some(([k]) => k === "fill"), "a rounded, filled box");
  assert.deepEqual(paths, [CATALOG_ICONS.zap], "the catalog icon");
  assert.deepEqual(calls.find(([k]) => k === "fillText")?.[1].slice(0, 3), ["Lambda", 66, 20 + 12 + 40], "the label under the icon");
  const dark = fake();
  drawEl(dark.ctx, node(), { fonts: { sans: "Inter" } as never, path: (d) => d, node: { surface: "#181818", border: "#363636", ink: "#f5f5f5", accent: "#fc575b" } });
  assert.ok(dark.calls.some(([k, [v]]) => k === "=fillStyle" && v === "#181818"), "the host theme colours it");
  const p = fake(); drawPorts(p.ctx, node());
  assert.equal(p.calls.filter(([k]) => k === "arc").length, 2, "two ports");
});

test("N8 every catalog icon is generated, with the lucide licence", () => {
  for (const c of COMPONENTS) assert.ok(CATALOG_ICONS[c.icon]?.startsWith("M"), `${c.id}: ${c.icon}`);
  const file = readFileSync(join(process.cwd(), "src/lib/catalog-icons.ts"), "utf8") // jest runs in libs/canvas-core;
  assert.match(file, /ISC License/); assert.match(file, /Lucide Icons and Contributors/); assert.match(file, /Permission to use, copy, modify/);
});
