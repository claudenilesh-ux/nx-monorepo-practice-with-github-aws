// "Export it as PDF / PNG / JPG" in the chat: the web exporter's stills (libs/canvas-web exporter.ts), drawn with Skia
// into a file in the app's cache, then offered to the iOS share sheet from the chat. MP4 stays in the web app (N3).
import { ClipOp, ImageFormat, Skia, type SkCanvas } from "@shopify/react-native-skia";
import { File, Paths } from "expo-file-system";
import { drawEl, drawFlow, film as makeFilm, pdf, type DrawnLesson, type ExportAsk, type ExportFile, type Film, type FilmSource } from "@nx-learning/canvas-core";
import { backdrop, skiaPen, skiaSurface } from "./skia-surface.ts";

const STILL = 2, STRIP = 36, WATERMARK = "Made with Archloom"; // as the web: 2 px per world unit, a strip under each page for the mark
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "archloom-story";
const stamp = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14); // a new name each time
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

const size = (f: Film, p: number, mark: boolean) => ({ w: Math.round(f.pages[p].w * STILL), h: Math.round((f.pages[p].h + (mark ? STRIP : 0)) * STILL) });

// one finished page at (0, y): paper, every shape at its last moment, the mark under it
function page(cv: SkCanvas, f: Film, p: number, y: number, mark: boolean) {
  const r = f.pages[p], { w, h } = size(f, p, mark), paper = Skia.Paint();
  paper.setColor(Skia.Color(r.paper ?? "#fbfaf7"));
  cv.drawRect(Skia.XYWHRect(0, y, w, h), paper);
  if (r.glow || r.wash) { cv.save(); cv.translate(0, y); cv.scale(STILL, STILL); backdrop(cv, { x: 0, y: 0, w: r.w, h: r.h }, r.paper ?? "#fbfaf7", (r.glow ?? r.wash) as string, p, 0, !r.glow); cv.restore(); } // the web's stage, still (t = 0)
  cv.save(); cv.translate(0, y); cv.scale(STILL, STILL); cv.translate(-r.x, -r.y);
  cv.clipRect(Skia.XYWHRect(r.x, r.y, r.w, r.h), ClipOp.Intersect, true);
  const ctx = skiaSurface(cv);
  for (const e of f.els) { // the web's shapes(): born at 0, drawn at the film's end
    drawEl(ctx, e, skiaPen, 1, f.duration);
    drawFlow(ctx, e, f.duration);
  }
  cv.restore();
  if (!mark) return;
  const ctx2 = skiaSurface(cv);
  ctx2.font = `600 ${24 * STILL * 0.55}px sans`; ctx2.textAlign = "right"; ctx2.textBaseline = "middle";
  ctx2.fillStyle = "#172454"; ctx2.fillText(WATERMARK, w - 16 * STILL, y + h - (STRIP / 2 + 4) * STILL);
}

function picture(f: Film, pages: number[], mark: boolean) {
  const sizes = pages.map((p) => size(f, p, mark)), w = Math.max(...sizes.map((s) => s.w)), h = sizes.reduce((n, s) => n + s.h, 0);
  const surf = Skia.Surface.MakeOffscreen(w, h) ?? Skia.Surface.Make(w, h);
  if (!surf) throw new Error("the picture could not be made");
  const cv = surf.getCanvas();
  cv.drawColor(Skia.Color("#ffffff")); // JPG has no transparency
  pages.reduce((y, p, i) => (page(cv, f, p, y, mark), y + sizes[i].h), 0);
  surf.flush();
  return { image: surf.makeImageSnapshot(), w, h };
}

export async function nativeExport(source: FilmSource | DrawnLesson, ask: ExportAsk, progress: (share: number) => void): Promise<{ text: string; file?: ExportFile }> {
  if (ask.kind === "mp4") return { text: "Video (MP4) is made in the web app for now. Ask me for a PDF or PNG here." };
  const f = "film" in source ? source.film() : makeFilm(source), n = f.pages.length, all = f.pages.map((_, p) => p);
  let bytes: Uint8Array, w: number, h: number;
  if (ask.kind === "pdf") {
    const shots = all.map((p) => { const s = picture(f, [p], ask.watermark); progress((p + 1) / (n + 1)); return s; });
    bytes = pdf(shots.map((s) => ({ jpeg: s.image.encodeToBytes(ImageFormat.JPEG, 92), px: s.w, py: s.h, w: s.w / STILL, h: s.h / STILL })));
    ({ w, h } = shots[0]);
  } else {
    const s = picture(f, all, ask.watermark);
    bytes = s.image.encodeToBytes(ask.kind === "png" ? ImageFormat.PNG : ImageFormat.JPEG, 92);
    ({ w, h } = s);
  }
  const name = `${slug(source.title)}-${stamp()}.${ask.kind}`, out = new File(Paths.cache, name);
  out.create({ overwrite: true });
  await out.write(bytes);
  progress(1);
  return { text: `Your ${ask.kind.toUpperCase()} is ready.`, file: { url: out.uri, name, size: bytes.length, kind: ask.kind,
    details: [`${w} × ${h} px`, `${n} page${n > 1 ? "s" : ""}`, mb(bytes.length), ask.watermark ? "Watermark" : "No watermark"] } };
}
