// LI-1 export comparison: the real drawFilm / drawPage on a deterministic story, rendered in a real browser canvas.
import { film, KAFKA, MOTION, SAMPLES, type Board, type Font, type Pen } from "@nx-learning/canvas-core";
import { drawFilm, drawPage, pageSize, paint, LIGHT_WORLD } from "@frame";

const FONTS = { hand: "sans-serif", sans: "sans-serif", code: "monospace", codebold: "monospace", serif: "serif", rounded: "sans-serif", marker: "sans-serif", display: "sans-serif", italic: "serif" } as Record<Font, string>;
const paths = new Map<string, Path2D>();
const pen: Pen = { fonts: FONTS, path: (d) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; } };
const split = (b: Board) => { const { steps, ...board } = b; return { title: "x", header: { board }, steps: steps as unknown[], previous: [] }; };
async function sha(buf: ArrayBuffer | Uint8Array) { const h = await crypto.subtle.digest("SHA-256", buf); return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function shot(c: HTMLCanvasElement) {
  const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  const png = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
  return { pixels: await sha(px.buffer), png: await sha(await png.arrayBuffer()), dataUrl: c.toDataURL("image/png") };
}
(window as any).run = async () => {
  const out: Record<string, { pixels: string; png: string; dataUrl: string }> = {};
  const stories: [string, Board][] = [["kafka", KAFKA], ["motion", MOTION], ...(Object.entries(SAMPLES) as [string, Board][]).slice(0, 2)];
  for (const [key, b] of stories) {
    const f = film(split(b));
    for (const [w, h] of [[1080, 1920], [1920, 1080]]) for (const t of [0, f.duration / 3, (2 * f.duration) / 3, f.duration]) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      drawFilm(c.getContext("2d")!, f, t, w, h, { pen, captions: true, watermark: "Archloom" });
      out[`film/${key}/${w}x${h}/t${t.toFixed(2)}`] = await shot(c);
    }
    for (let p = 0; p < f.pages.length; p++) for (const mark of ["Archloom", false] as const) {
      const s = pageSize(f, p, 2, !!mark), c = document.createElement("canvas"); c.width = s.w; c.height = s.h;
      drawPage(c.getContext("2d")!, f, p, 2, { pen, watermark: mark });
      out[`page/${key}/p${p}/${mark ? "mark" : "plain"}`] = await shot(c);
    }
    // the live board painter (paint), default light world and the dark desk with the classic dark canvas values
    for (const [wn, world] of [["light", LIGHT_WORLD], ["dark", { canvas: "#0d0d0d", dot: "#555", edge: "#363636" }]] as const) {
      const c = document.createElement("canvas"); c.width = 1600; c.height = 1000; const r = f.pages[0];
      paint(c.getContext("2d")!, f.pages, f.els, { x: r.x + r.w / 2, y: r.y + r.h / 2, z: 0.8 }, 1600, 1000, 1, pen, () => 0, f.duration, world);
      out[`board/${key}/${wn}`] = await shot(c);
    }
  }
  return out;
};
