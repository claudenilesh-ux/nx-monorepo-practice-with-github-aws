// Video export in the browser: every frame is drawn exactly (frame.ts) and encoded with WebCodecs, the spoken sentences
// are mixed into one audio track, and Mediabunny writes the MP4. No screen recording, so no dropped frames.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_VERY_HIGH, canEncodeAudio, canEncodeVideo } from "mediabunny";
import type { Film } from "@nx-learning/canvas-core";
import { drawFilm, type FrameOptions } from "./frame";

const RATE = 48000, MAX_SPEECH = 200; // audio sample rate; the voice model's limit per request

// a sentence in pieces of up to 200 characters, cut between words
const pieces = (text: string) => text.split(" ").reduce<string[]>((out, w) => (out.length && `${out[out.length - 1]} ${w}`.length <= MAX_SPEECH ? (out[out.length - 1] += ` ${w}`) : out.push(w.slice(0, MAX_SPEECH)), out), []);

// each sentence spoken (cached per voice and text, so a second export or preview costs nothing); throws the server's message.
// signal stops the waiting; requests already sent finish and stay cached. A clip expires 10 minutes after its last use
// (about 0.2 MB for each second of speech)
export const KEEP_CLIP_MS = 10 * 60_000;
const cache = new Map<string, Promise<AudioBuffer>>(), expiry = new Map<string, ReturnType<typeof setTimeout>>();
const drop = (key: string) => { clearTimeout(expiry.get(key)); expiry.delete(key); cache.delete(key); };
const keep = (key: string) => { clearTimeout(expiry.get(key)); expiry.set(key, setTimeout(() => drop(key), KEEP_CLIP_MS)); };
export async function speakAll(url: string, texts: string[], voice: string, signal: AbortSignal, progress: (done: number) => void, send: typeof fetch = fetch): Promise<Map<string, AudioBuffer>> {
  const ctx = new OfflineAudioContext(1, 1, RATE), out = new Map<string, AudioBuffer>();
  const one = async (text: string) => {
    const buffers = [];
    for (const piece of pieces(text)) {
      const res = await send(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: piece, voice }) }); // no signal: a cached clip outlives the dialog that asked for it
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `The voice service is not available (${res.status}).`);
      buffers.push(await ctx.decodeAudioData(await res.arrayBuffer()));
    }
    const joined = new AudioBuffer({ length: buffers.reduce((n, b) => n + b.length, 0) || 1, numberOfChannels: 1, sampleRate: RATE });
    buffers.reduce((at, b) => (joined.copyToChannel(b.getChannelData(0), 0, at), at + b.length), 0);
    return joined;
  };
  const todo = [...new Set(texts.filter(Boolean))];
  let done = 0;
  const worker = async () => { // two at a time: quick, and gentle on the provider's rate limit
    for (let text; (text = todo.shift()) !== undefined;) {
      if (signal.aborted) throw new DOMException("Stopped.", "AbortError");
      const key = `${voice}|${text}`;
      if (!cache.has(key)) cache.set(key, one(text).catch((e) => { drop(key); throw e; }));
      keep(key);
      out.set(text, await cache.get(key)!);
      progress(++done);
    }
  };
  await Promise.all([worker(), worker()]);
  return out;
}

// the film's whole soundtrack: each sentence starts at its clip's start
export async function soundtrack(f: Film, voice: Map<string, AudioBuffer>): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(f.duration * RATE), RATE);
  for (const c of f.clips) { const b = voice.get(c.text); if (!b) continue; const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(c.start); }
  return ctx.startRendering();
}

export type Quality = "standard" | "high" | "max";
export type ExportOptions = FrameOptions & { width: number; height: number; fps: number; quality: Quality; audio?: AudioBuffer };
const QUALITY = { standard: QUALITY_MEDIUM, high: QUALITY_HIGH, max: QUALITY_VERY_HIGH };

// can this browser encode H.264 at this size? (very large or odd custom sizes can fail)
export const canExport = (width: number, height: number) => typeof VideoEncoder !== "undefined" && canEncodeVideo("avc", { width, height, quality: QUALITY_HIGH });

// the film as an MP4; progress gets 0-1; stops (and throws) when signal aborts
export async function exportVideo(f: Film, o: ExportOptions, progress: (share: number) => void, signal: AbortSignal): Promise<Blob> {
  const canvas = new OffscreenCanvas(o.width, o.height), ctx = canvas.getContext("2d")! as unknown as CanvasRenderingContext2D;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", quality: QUALITY[o.quality], keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: o.fps });
  const codec = o.audio && ((await canEncodeAudio("aac")) ? "aac" : "opus");
  const audio = codec ? new AudioBufferSource({ codec, quality: QUALITY_HIGH }) : undefined;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  try {
    const frames = Math.ceil(f.duration * o.fps);
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new DOMException("Export stopped.", "AbortError");
      drawFilm(ctx, f, i / o.fps, o.width, o.height, o);
      await video.add(i / o.fps, 1 / o.fps); // waits while the encoder is busy, so memory stays flat
      if (i % 5 === 0) progress(i / frames);
    }
    video.close();
    if (audio && o.audio) { await audio.add(o.audio); audio.close(); }
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => undefined); throw e; }
  progress(1);
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}
