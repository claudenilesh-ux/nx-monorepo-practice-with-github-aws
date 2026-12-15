// Alignment guides (developer, 2026-12-15): a shape being dragged snaps its left, centre or right edge, and its top,
// middle or bottom, to the same line of a nearby shape, so a word lines up with a title or a paragraph. tol is in
// world units (a few screen pixels at the current zoom). A guide spans both boxes along the shared line.
export type Box = { x1: number; y1: number; x2: number; y2: number };
export type Guide = { x?: number; y?: number; from: number; to: number };

const lines = (a: number, b: number) => [a, (a + b) / 2, b];

export function snap(moving: Box, others: Box[], dx: number, dy: number, tol: number): { dx: number; dy: number; guides: Guide[] } {
  const m = { x1: moving.x1 + dx, y1: moving.y1 + dy, x2: moving.x2 + dx, y2: moving.y2 + dy };
  let bx: { d: number; at: number } | undefined, by: { d: number; at: number } | undefined;
  for (const o of others) {
    for (const ox of lines(o.x1, o.x2)) for (const mx of lines(m.x1, m.x2)) { const d = ox - mx; if (Math.abs(d) <= tol && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, at: ox }; }
    for (const oy of lines(o.y1, o.y2)) for (const my of lines(m.y1, m.y2)) { const d = oy - my; if (Math.abs(d) <= tol && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, at: oy }; }
  }
  const nx = dx + (bx?.d ?? 0), ny = dy + (by?.d ?? 0), s = { x1: moving.x1 + nx, y1: moving.y1 + ny, x2: moving.x2 + nx, y2: moving.y2 + ny }, guides: Guide[] = [];
  const near = (v: number, a: number, b: number) => lines(a, b).some((l) => Math.abs(l - v) < 1e-6);
  if (bx) { const hit = others.filter((o) => near(bx!.at, o.x1, o.x2)); guides.push({ x: bx.at, from: Math.min(s.y1, ...hit.map((o) => o.y1)), to: Math.max(s.y2, ...hit.map((o) => o.y2)) }); }
  if (by) { const hit = others.filter((o) => near(by!.at, o.y1, o.y2)); guides.push({ y: by.at, from: Math.min(s.x1, ...hit.map((o) => o.x1)), to: Math.max(s.x2, ...hit.map((o) => o.x2)) }); }
  return { dx: nx, dy: ny, guides };
}
