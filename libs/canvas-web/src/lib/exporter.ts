// Files asked for in the chat (Session's exporter): an MP4 drawn frame by frame, or the finished lesson as PNG, JPG or PDF.
import type { ExportAsk, ExportFile } from "@nx-learning/canvas-core";
import type { Font, Pen } from "@nx-learning/canvas-core";
import { pdf } from "@nx-learning/canvas-core";
import { bestFilm, film as makeFilm, type DrawnLesson, type Film, type FilmSource } from "@nx-learning/canvas-core";
import { drawPage, pageSize, safeAspect } from "./frame";
import { canExport, exportVideo, soundtrack, speakAll } from "./video";

export const WATERMARK = "Made with Archloom";
const STILL = 2; // pixels per world unit in a picture (a 900-wide page becomes 1800 px)
export const MAX_SIDE = 8192; // V3.03 D1: the longest side a browser canvas reliably makes; a larger page is drawn smaller
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "archloom-story";
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }; // a new name each time: never over an earlier file
const mb = (b: Blob) => `${(b.size / 1e6).toFixed(1)} MB`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
// ponytail: object URLs live until the page closes; revoke old ones if many 4K exports in one visit ever matter
const file = (blob: Blob, name: string, kind: ExportFile["kind"], details: string[]): ExportFile => ({ url: URL.createObjectURL(blob), name, size: blob.size, kind, details });
const blobOf = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("the picture could not be made"))), type, 0.92));

export function webExporter(fonts: Record<Font, string>, speechUrl: string, send: typeof fetch = fetch) {
  const paths = new Map<string, Path2D>();
  const pen: Pen = { fonts, path: (d) => { let p = paths.get(d); if (!p) { if (paths.size > 3000) paths.clear(); paths.set(d, (p = new Path2D(d))); } return p; } };

  // source: a lesson's saved steps (Session), or a lesson as drawn on the canvas (CanvasSession, V2.03C-U2): its film
  // as drawn, and "Fit to video" (a labelled re-layout) only when asked for and offered for an unedited lesson
  return async (source: FilmSource | DrawnLesson, ask: ExportAsk, progress: (share: number) => void, signal: AbortSignal): Promise<{ text: string; file: ExportFile }> => {
    const drawn = "film" in source ? source : undefined, fit = drawn ? (ask.fit ? drawn.fit : undefined) : (source as FilmSource);
    const filmOf = (speech?: (s: string) => number | undefined): Film => (fit ? bestFilm(fit, safeAspect(ask.width, ask.height, ask.captions), speech) : (drawn as DrawnLesson).film(speech));
    await document.fonts.ready;
    const watermark = ask.watermark ? WATERMARK : (false as const), base = `${slug(source.title)}-`;
    if (ask.kind !== "mp4") { // the finished lesson: PNG or JPG (pages one under another) or PDF (a page each). No captions: nothing is said
      const poster = drawn ? drawn.film() : makeFilm(source as FilmSource);
      const k = Math.min(STILL, MAX_SIDE / Math.max(...poster.pages.map((r) => Math.max(r.w, r.h + 36)))); // 36: the watermark strip
      const pages = poster.pages.map((_, p) => { const c = document.createElement("canvas"), sz = pageSize(poster, p, k, ask.watermark); c.width = sz.w; c.height = sz.h; drawPage(c.getContext("2d")!, poster, p, k, { pen, watermark }); return c; });
      let blob: Blob;
      if (ask.kind === "pdf") {
        const jpegs = await Promise.all(pages.map(async (c) => new Uint8Array(await (await blobOf(c, "image/jpeg")).arrayBuffer())));
        blob = new Blob([pdf(pages.map((c, i) => ({ jpeg: jpegs[i], px: c.width, py: c.height, w: c.width / k, h: c.height / k })))], { type: "application/pdf" });
      } else {
        const all = document.createElement("canvas"), ctx = all.getContext("2d")!;
        all.width = Math.max(...pages.map((c) => c.width)); all.height = pages.reduce((n, c) => n + c.height, 0);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, all.width, all.height); // JPG has no transparency
        pages.reduce((y, c) => (ctx.drawImage(c, 0, y), y + c.height), 0);
        blob = await blobOf(all, ask.kind === "png" ? "image/png" : "image/jpeg");
      }
      const n = poster.pages.length, w = Math.max(...pages.map((c) => c.width)), h = ask.kind === "pdf" ? pages[0].height : pages.reduce((y, c) => y + c.height, 0);
      progress(1);
      return { text: `Your ${ask.kind.toUpperCase()} is ready.`, file: file(blob, `${base}${stamp()}.${ask.kind}`, ask.kind,
        [`${w} × ${h} px`, `${n} page${n > 1 ? "s" : ""}`, mb(blob), ask.watermark ? "Watermark" : "No watermark"]) };
    }

    if (!(await canExport(ask.width, ask.height))) throw new Error(`this browser cannot make a ${ask.width} × ${ask.height} video. Try a smaller size.`);
    let clips: Map<string, AudioBuffer> | undefined, note = "";
    if (ask.voice) { // the voice is optional: without it the video is timed at reading pace
      try { clips = await speakAll(speechUrl, (drawn ? drawn.film() : makeFilm(source as FilmSource)).clips.map((c) => c.text), ask.voice, signal, () => undefined, send); }
      catch (e) { if (signal.aborted) throw e; note = ` No voice-over: ${e instanceof Error ? e.message : "the voice is not available."}`; }
    }
    // Session: the page is laid out again for this frame's shape, so it fills a wide or tall video without cropping.
    // CanvasSession: as drawn (fitted whole into the frame), unless Fit to video was asked for and offered
    const film = filmOf((s) => clips?.get(s)?.duration);
    const blob = await exportVideo(film, { pen, captions: ask.captions, watermark, width: ask.width, height: ask.height, fps: ask.fps, quality: ask.quality, audio: clips && (await soundtrack(film, clips)) }, progress, signal);
    return { text: `Your video is ready. Ask for changes, like "add subtitles" or "make it 4K 60fps", and I will make it again.${note}`,
      file: file(blob, `${base}${ask.width}x${ask.height}-${ask.fps}fps-${stamp()}.mp4`, "mp4", [`${ask.width} × ${ask.height}`, `${ask.fps} fps`, clock(film.duration), mb(blob),
        ...(drawn ? [fit ? "Fit to video (laid out again)" : "As drawn"] : []), ask.captions ? "Subtitles" : "No subtitles", ask.watermark ? "Watermark" : "No watermark", clips ? `Voice: ${ask.voice}` : "No voice", `${{ standard: "Standard", high: "High", max: "Best" }[ask.quality]} quality`]) };
  };
}
