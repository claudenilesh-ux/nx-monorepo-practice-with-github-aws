// A story as an MP4 on the phone: the web app's own exporter in a hidden web view (canvas-web film-page.ts, built by
// metro.config.js), its file taken over in pieces. The view exists only while a video is made, so its memory is given back.
import { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { WebView, type DomWebViewRef } from "@expo/dom-webview";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { File, Paths } from "expo-file-system";
import type { ExportAsk, Film, Font } from "@nx-learning/canvas-core";
import type { FilmAsk, FilmNews, SentFilm } from "../../../libs/canvas-web/src/lib/film-page.ts";

const HAND = require("../assets/fonts/Excalifont-Latin.woff2");
const { html: PAGE } = require("../.film/page.js") as { html: string };
// the faces the phone's own board draws with (skia-surface.ts), as a web page names them
const FONTS: Record<Font, string> = { hand: 'Excalifont, "Chalkboard SE"', sans: '"Helvetica Neue"', code: "Menlo", codebold: "Menlo", serif: "Georgia", italic: "Georgia", rounded: '"Avenir Next"', marker: '"Marker Felt"', display: '"Avenir Next Condensed"' };

type Job = { film: Film; ask: FilmAsk; out: File; progress: (share: number) => void; signal?: AbortSignal; ok: (size: number) => void; no: (e: Error) => void };
let start: ((job: Job) => void) | undefined; // the mounted FilmMaker's

/** Makes the video into `out`; resolves with its size. Needs <FilmMaker /> on screen. One at a time. */
export function makeVideo(film: Film, ask: ExportAsk, watermark: string, out: File, progress: (share: number) => void, signal?: AbortSignal): Promise<number> {
  return new Promise((ok, no) => {
    if (!start) return no(new Error("another video is being made. Try again when it is ready."));
    if (signal?.aborted) return no(new Error("Export stopped."));
    const { width, height, fps, quality, captions } = ask;
    start({ film, ask: { width, height, fps, quality, captions, watermark: ask.watermark && watermark, fonts: FONTS }, out, progress, signal, ok, no });
  });
}

export function FilmMaker() {
  const [job, setJob] = useState<Job>();
  useEffect(() => { start = job ? undefined : setJob; return () => { start = undefined; }; }, [job]);
  return job ? <Maker key={job.out.uri} job={job} onEnd={() => setJob(undefined)} /> : null;
}

// the board's hand-drawn face (app.tsx loads the same file); without it the phone's own hand face is used
const hand = async () => { try { const b = new Uint8Array(await (await fetch(Image.resolveAssetSource(HAND)!.uri)).arrayBuffer()); let t = ""; for (const c of b) t += String.fromCharCode(c); return btoa(t); } catch { return undefined; } };
const bytesOf = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function Maker({ job, onEnd }: { job: Job; onEnd: () => void }) {
  const view = useRef<DomWebViewRef>(null), over = useRef(false);
  const [uri] = useState(() => { const page = new File(Paths.cache, "film.html"); page.create({ overwrite: true }); page.write(PAGE); return page.uri; }); // a file is a secure page, which the video encoder asks for
  const [file] = useState(() => { job.out.create({ overwrite: true }); return job.out.open(); });
  const end = (size?: number, why = "the video could not be made") => {
    if (over.current) return;
    over.current = true; file.close();
    if (size) job.ok(size); else { try { job.out.delete(); } catch { /* never written */ } job.no(new Error(why)); }
    onEnd();
  };
  useEffect(() => {
    const stop = () => { view.current?.injectJavaScript("window.halt();true"); end(undefined, "Export stopped."); };
    job.signal?.addEventListener("abort", stop);
    void activateKeepAwakeAsync("film").catch(() => undefined); // the screen going dark would stop it
    return () => { job.signal?.removeEventListener("abort", stop); void deactivateKeepAwake("film").catch(() => undefined); end(undefined, "Export stopped."); };
  }, []);
  const hear = (text: string) => {
    if (over.current) return;
    const news = JSON.parse(text) as FilmNews;
    if ("ready" in news) void hand().then((face) => { const sent: SentFilm = { ...job.film, born: [...job.film.born] }; view.current?.injectJavaScript(`window.make(${JSON.stringify(sent)},${JSON.stringify({ ...job.ask, hand: face })});true`); });
    else if ("share" in news) job.progress(news.share * 0.97); // the rest: taking the file over
    else if ("piece" in news) { try { file.writeBytesSync(bytesOf(news.piece)); } catch { end(undefined, "there is no room for the video on this phone."); } }
    else if ("done" in news) end(news.done === file.size ? news.done : undefined, "the video did not arrive whole. Try again.");
    else end(undefined, news.error);
  };
  return <View style={s.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <WebView ref={view} source={{ uri }} onMessage={(e) => hear(e.nativeEvent.data)} onContentProcessDidTerminate={() => end(undefined, "the phone ran out of memory. Try a smaller size, like 720p.")} />
  </View>;
}
const s = StyleSheet.create({ hidden: { position: "absolute", left: 0, top: 0, width: 2, height: 2, opacity: 0.01, overflow: "hidden" } });
