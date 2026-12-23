import { finished, paintFinished, tonesOf } from "./finish";
import { STUDIO_ICONS } from "./icons";
import type { El, Surface } from "./elements";

const lum = (h: string) => [1, 3, 5].reduce((a, i) => a + parseInt(h.slice(i, i + 2), 16), 0);
const part = (x: object = {}) => ({ id: "a", type: "path", d: "M0 0 L50 0 L50 50 Z", fill: "#2a7fc1", stroke: "#2a7fc1", x: 0, y: 0, w: 50, h: 50, tx: 0, ty: 0, s: 1, width: 2, of: ["k", "o", "pic"], ...x }) as unknown as El;
function surface() { // counts the calls and keeps the state a real canvas would restore
  const calls: string[] = []; let depth = 0;
  const ctx = new Proxy({ globalAlpha: 1, lineWidth: 2 } as Record<string, unknown>, { get: (o, k: string) => k in o ? o[k] : (...a: unknown[]) => { calls.push(k); if (k === "save") depth++; if (k === "restore") depth--; return k === "createLinearGradient" ? { addColorStop: () => a } : undefined; } });
  return { ctx: ctx as unknown as Surface, calls, depth: () => depth };
}

test("a colour gets a lighter and a deeper tone, short hex too", () => {
  for (const c of ["#2a7fc1", "#e4572e", "#28c"]) { const t = tonesOf(c); expect(lum(t.light)).toBeGreaterThan(lum(t.base)); expect(lum(t.base)).toBeGreaterThan(lum(t.deep)); }
  expect(tonesOf("#28c").base).toBe("#2288cc");
});

test("only solid parts of a picture or a built-in icon are finished", () => {
  expect(finished(part())).toBe(true);
  expect(finished(part({ of: undefined, d: Object.values(STUDIO_ICONS)[0][0].d }))).toBe(true);
  expect(finished(part({ of: ["k", "o"] }))).toBe(false); // a card or a page's ground
  expect(finished(part({ of: undefined }))).toBe(false); // a user's own drawing
  expect(finished(part({ fill: "transparent" }))).toBe(false);
});

test("the surface is left as it was, and a tiny part is painted cheaply", () => {
  const big = surface(), tiny = surface();
  paintFinished(big.ctx, part(), {}); paintFinished(tiny.ctx, part({ w: 4, h: 4 }), {});
  expect(big.depth()).toBe(0); expect(big.calls).toContain("clip"); expect(tiny.calls).not.toContain("clip");
  expect(tiny.calls.length).toBeLessThan(big.calls.length);
});
