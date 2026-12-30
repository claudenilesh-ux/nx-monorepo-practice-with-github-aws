// The page the phone app makes its MP4 in (apps/mobile/src/film.tsx): the browser exporter of video.ts, unchanged, in a hidden
// web view, so a video from the phone is the web's video. In: make(film, options) and halt(). Out: messages, the file in pieces.
import type { Film, Font } from "@nx-learning/canvas-core";
import { canExport, exportVideo, type ExportOptions } from "./video";

/** A film as plain JSON: its times are a Map, which JSON drops. */
export type SentFilm = Omit<Film, "born"> & { born: [string, number][] };
export type FilmAsk = Pick<ExportOptions, "width" | "height" | "fps" | "quality" | "captions" | "watermark"> & { fonts: Record<Font, string>; hand?: string }; // hand: the hand-drawn face, as base64 woff2
export type FilmNews = { ready: true } | { share: number } | { piece: string } | { done: number } | { error: string };

const PIECE = 3 * 256 * 1024; // a multiple of 3, so the base64 pieces decode one by one
const tell = (news: FilmNews) => (window as unknown as { ReactNativeWebView: { postMessage(s: string): void } }).ReactNativeWebView.postMessage(JSON.stringify(news));
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => no(r.error); r.readAsDataURL(b); });

let abort = new AbortController();
async function make(sent: SentFilm, ask: FilmAsk) {
  abort = new AbortController();
  try {
    if (!(await canExport(ask.width, ask.height))) throw new Error(`this phone cannot make a ${ask.width} × ${ask.height} video. Try a smaller size.`);
    if (ask.hand) await new FontFace("Excalifont", `url(data:font/woff2;base64,${ask.hand})`).load().then((f) => document.fonts.add(f), () => undefined); // else the next face in its list
    const paths = new Map<string, Path2D>(), path = (d: string) => { let p = paths.get(d); if (!p && paths.size > 3000) paths.clear(); if (!p) paths.set(d, (p = new Path2D(d))); return p; }; // a person who moves is a new path every frame
    const { fonts, hand: _, ...o } = ask, blob = await exportVideo({ ...sent, born: new Map(sent.born) }, { ...o, pen: { fonts, path } }, (share) => tell({ share }), abort.signal);
    for (let at = 0; at < blob.size; at += PIECE) { if (abort.signal.aborted) return; tell({ piece: await base64(blob.slice(at, at + PIECE)) }); }
    tell({ done: blob.size });
  } catch (e) { tell({ error: e instanceof Error ? e.message : "the video could not be made" }); }
}
if (typeof window !== "undefined" && "ReactNativeWebView" in window) { Object.assign(window, { make, halt: () => abort.abort() }); tell({ ready: true }); }
