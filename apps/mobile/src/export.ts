// "Export it as PDF / PNG / JPG" in the chat: the web exporter's stills (libs/canvas-web exporter.ts), drawn with Skia
// into a file in the app's cache, then offered to the iOS share sheet from the chat. MP4: film.tsx.
import { ClipOp, ImageFormat, Skia, type SkCanvas } from "@shopify/react-native-skia";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { drawClipPage, drawEl, drawFlow, drawnFilm, film as makeFilm, pdf, type AnyCanvasDocument, type DrawnLesson, type ExportAsk, type ExportFile, type Film, type FilmSource } from "@nx-learning/canvas-core";
import { expiredExport } from "./export-age.ts";
import { makeVideo } from "./film.tsx";
import { backdrop, skiaPen, skiaSurface } from "./skia-surface.ts";

const STILL = 2, STRIP = 36, WATERMARK = "Made with Archloom"; // as the web: 2 px per world unit, a strip under each page for the mark
const MAX_SIDE = 8192; // V3.03 D1: as the web exporter: a larger page is drawn smaller
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "archloom-story";
const stamp = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14); // a new name each time
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

const scaleOf = (f: Film) => Math.min(STILL, MAX_SIDE / Math.max(...f.pages.map((r) => Math.max(r.w, r.h + STRIP))));
const size = (f: Film, p: number, mark: boolean, k = scaleOf(f)) => ({ w: Math.round(f.pages[p].w * k), h: Math.round((f.pages[p].h + (mark ? STRIP : 0)) * k) });

// one finished page at (0, y): paper, every shape at its last moment, the mark under it
function page(cv: SkCanvas, f: Film, p: number, y: number, mark: boolean) {
  const r = f.pages[p], k = scaleOf(f), { w, h } = size(f, p, mark, k), paper = Skia.Paint();
  paper.setColor(Skia.Color(r.paper ?? "#fbfaf7"));
  cv.drawRect(Skia.XYWHRect(0, y, w, h), paper);
  if (f.clip !== undefined) { cv.save(); cv.translate(0, y); cv.scale(k, k); drawClipPage(skiaSurface(cv), f, p, r.w, r.h, skiaPen); cv.restore(); } // V3.06: the web's own painter
  else {
  if (r.glow || r.wash) { cv.save(); cv.translate(0, y); cv.scale(k, k); backdrop(cv, { x: 0, y: 0, w: r.w, h: r.h }, r.paper ?? "#fbfaf7", (r.glow ?? r.wash) as string, p, 0, !r.glow); cv.restore(); } // the web's stage, still (t = 0)
  cv.save(); cv.translate(0, y); cv.scale(k, k); cv.translate(-r.x, -r.y);
  cv.clipRect(Skia.XYWHRect(r.x, r.y, r.w, r.h), ClipOp.Intersect, true);
  const ctx = skiaSurface(cv);
  for (const e of f.els) { // the web's shapes(): born at 0, drawn at the film's end
    drawEl(ctx, e, skiaPen, 1, f.duration);
    drawFlow(ctx, e, f.duration);
  }
  cv.restore();
  }
  if (!mark) return;
  const ctx2 = skiaSurface(cv);
  ctx2.font = `600 ${24 * k * 0.55}px sans`; ctx2.textAlign = "right"; ctx2.textBaseline = "middle";
  ctx2.fillStyle = "#172454"; ctx2.fillText(WATERMARK, w - 16 * k, y + h - (STRIP / 2 + 4) * k);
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

export async function nativeExport(source: FilmSource | DrawnLesson, ask: ExportAsk, progress: (share: number) => void, signal?: AbortSignal): Promise<{ text: string; file?: ExportFile }> {
  const f = "film" in source ? source.film() : makeFilm(source), n = f.pages.length, all = f.pages.map((_, p) => p);
  try { for (const f of Paths.cache.list()) if (f instanceof File && expiredExport(f.name)) f.delete(); } catch { /* the next export tries again */ }
  if (ask.kind === "mp4") {
    const fps = Math.min(30, ask.fps), name = `${slug(source.title)}-${stamp()}.mp4`, out = new File(Paths.cache, name); // ponytail: 30 frames a second at most; 60 takes a phone twice as long
    const bytes = await makeVideo(f, { ...ask, fps }, WATERMARK, out, progress, signal);
    progress(1);
    return { text: `Your video is ready.${ask.voice ? " It has no voice: videos with a voice are made in the web app." : ""}`, file: { url: out.uri, name, size: bytes, kind: "mp4",
      details: [`${ask.width} × ${ask.height}`, `${fps} fps`, clock(f.duration), mb(bytes), ask.captions ? "Subtitles" : "No subtitles", ask.watermark ? "Watermark" : "No watermark"] } };
  }
  let bytes: Uint8Array, w: number, h: number;
  if (ask.kind === "pdf") {
    const shots = all.map((p) => { const s = picture(f, [p], ask.watermark); progress((p + 1) / (n + 1)); return s; });
    bytes = pdf(shots.map((s) => ({ jpeg: s.image.encodeToBytes(ImageFormat.JPEG, 92), px: s.w, py: s.h, w: s.w / scaleOf(f), h: s.h / scaleOf(f) })));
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

const MIME = { png: ["image/png", "public.png"], jpg: ["image/jpeg", "public.jpeg"], pdf: ["application/pdf", "com.adobe.pdf"], mp4: ["video/mp4", "public.mpeg-4"] } as const;
// the iOS share sheet: Save to Files, AirDrop, Mail, Photos (pictures)
export async function shareFile(f: ExportFile) {
  const [mimeType, UTI] = MIME[f.kind];
  await Sharing.shareAsync(f.url, { mimeType, UTI, dialogTitle: f.name });
}

/** V3.03 D1: content drawn by hand (`ids`: a selection; all when omitted) as a PNG or PDF, to the share sheet. */
export async function shareDrawing(doc: AnyCanvasDocument, kind: "png" | "pdf", ids?: readonly string[]): Promise<void> {
  const title = "Canvas drawing", drawing = drawnFilm(doc, title, ids);
  if (!drawing) return;
  const ask: ExportAsk = { kind, width: 1080, height: 1080, fps: 30, quality: "high", captions: false, watermark: true, ratio: [1, 1], res: 1080 }; // a still reads only kind and watermark
  const { file } = await nativeExport({ title, film: () => drawing }, ask, () => undefined);
  if (file) await shareFile(file);
}

/** A character as a web page (characterPage), to the share sheet: it opens by itself and needs no other file. */
export async function sharePage(name: string, html: string): Promise<void> {
  const out = new File(Paths.cache, name);
  out.create({ overwrite: true });
  await out.write(html);
  await Sharing.shareAsync(out.uri, { mimeType: "text/html", UTI: "public.html", dialogTitle: name });
}
