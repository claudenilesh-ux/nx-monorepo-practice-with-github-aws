// V3.01 LI-1: a chrome look (Clear Glass) never reaches the whiteboard. The board reads its colours through boardLook()
// from the host's CSS variables; here the variables are exactly what v2.scss gives each look (design-tokens checks that
// tokens.ts and v2.scss agree), so a new connection, a saved document and every painted colour are byte-identical.
import assert from "node:assert/strict";
import { DEFAULT, connection, placeNode, type El } from "@nx-learning/canvas-core";
import { cssVar, tokens, type Palette } from "@nx-learning/design-tokens";
import { boardLook, paint } from "./frame";

// the computed CSS variables of a V2 root showing this palette
const roleOf = new Map(Object.entries(cssVar).map(([role, name]) => [name, role as keyof Palette]));
const host = (p: Palette) => (name: `--${string}`) => { const role = roleOf.get(name); return role ? p[role] : ""; };
const looks = { classic: tokens.color, "clear-glass": tokens.look.clearGlass };

test("the chrome really changes between the looks (so the checks below mean something)", () => {
  assert.notEqual(looks.classic.light.primary, looks["clear-glass"].light.primary);
  assert.notEqual(looks.classic.dark.textPrimary, looks["clear-glass"].dark.textPrimary);
});

for (const theme of ["light", "dark"] as const) test(`${theme}: the board looks the same in both looks, with today's colours`, () => {
  const classic = boardLook(host(looks.classic[theme])), clear = boardLook(host(looks["clear-glass"][theme]));
  assert.deepEqual(clear, classic);
  assert.equal(clear.node.accent, "#fc575b", "connections keep the pre-V3 accent");
  assert.equal(clear.node.ink, theme === "light" ? "#172454" : "#f5f5f5");
});

test("a new connection and a saved document are byte-identical in both looks", () => {
  const style = { ...DEFAULT, rough: 0 as const };
  const doc = (look: keyof typeof looks) => {
    const a = placeNode("aws-ec2", [100, -600], "node-a", style), b = placeNode("postgresql", [400, -600], "node-b", style);
    const c = connection(a, b, "edge-1", { ...style, stroke: boardLook(host(looks[look].light)).node.accent });
    return JSON.stringify({ elements: [a, b, c] });
  };
  assert.equal(doc("clear-glass"), doc("classic"));
  assert.match(doc("clear-glass"), /"stroke":"#fc575b"/);
});

test("painted (and exported) frames use the same colours in both looks", () => {
  const painted = (look: keyof typeof looks, theme: "light" | "dark") => {
    const calls: string[] = [];
    const ctx: unknown = new Proxy(function () { /* any canvas call */ }, { get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : ctx), apply: () => ctx, set: (_t, key, value) => { if (key === "strokeStyle" || key === "fillStyle") calls.push(`${String(key)}=${value}`); return true; } });
    const b = boardLook(host(looks[look][theme]));
    const els: El[] = [{ ...DEFAULT, id: "r", type: "rect", seed: 1, x: -500, y: -500, w: 100, h: 50 }, placeNode("aws-ec2", [100, 100], "n", { ...DEFAULT, rough: 0 })];
    paint(ctx as CanvasRenderingContext2D, [{ x: 0, y: 0, w: 400, h: 300 }], els, { x: 0, y: 0, z: 1 }, 2000, 2000, 1, { fonts: {} as never, path: () => ({}), node: b.node }, () => 0, 10, b);
    return calls;
  };
  for (const theme of ["light", "dark"] as const) assert.deepEqual(painted("clear-glass", theme), painted("classic", theme));
});
