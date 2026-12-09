// C1 provider-free MP4 smoke: an in-memory story -> film -> speech (a local fake voice, no network) -> MP4, parsed back.
import { film } from "../../../../../../libs/canvas-core/src/index";
import { canExport, exportVideo, soundtrack, speakAll } from "../../../../../../libs/canvas-web/src/lib/video";
import { ALL_FORMATS, BlobSource, Input } from "mediabunny";

const KAFKA = [
  { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office" } },
  { say: "The producer writes.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", idea: "a pen writing a letter" }] },
  { say: "The broker stores.", add: [{ id: "broker", type: "box", at: 1, title: "Broker", idea: "a mailbox" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
  { say: "That is the key idea.", add: [{ type: "footer", text: "Storage and reading are apart." }] },
];
// a 0.6 s 440 Hz mono WAV, made here: the stand-in for the voice service
function wav(seconds = 0.6, rate = 48000) {
  const n = Math.round(seconds * rate), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 440 * i) / rate) * 8000, true);
  return b;
}
async function run() {
  const out: Record<string, unknown> = {};
  const fonts = { hand: "sans-serif", sans: "sans-serif", code: "monospace", codebold: "monospace", serif: "serif", rounded: "sans-serif", marker: "sans-serif", display: "sans-serif", italic: "serif" };
  const paths = new Map<string, Path2D>(), pen = { fonts, path: (d: string) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; } };
  let calls = 0, urls = new Set<string>();
  const fakeSend = (async (url: string) => { calls++; urls.add(url); return new Response(wav(), { headers: { "content-type": "audio/wav" } }); }) as unknown as typeof fetch;
  const silent = film({ title: "Kafka", header: KAFKA[0], steps: KAFKA.slice(1) });
  const texts = silent.clips.map((c) => c.text);
  const voice = await speakAll("/fake/speech", texts, "alloy", new AbortController().signal, () => {}, fakeSend);
  const f = film({ title: "Kafka", header: KAFKA[0], steps: KAFKA.slice(1) }, (t) => voice.get(t)?.duration);
  out.clips = f.clips.length; out.duration = +f.duration.toFixed(2); out.voiceCalls = calls; out.voiceUrls = [...urls];
  out.canExport = canExport(640, 360);
  const audio = await soundtrack(f, voice);
  out.audioSeconds = +audio.duration.toFixed(2);
  let last = 0;
  const t0 = performance.now();
  const blob = await exportVideo(f, { pen: pen as never, captions: true, watermark: "Archloom", width: 640, height: 360, fps: 24, quality: "standard", audio }, (p) => (last = p), new AbortController().signal);
  out.encodeMs = Math.round(performance.now() - t0); out.bytes = blob.size; out.type = blob.type; out.progressEnd = last;
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer()); out.ftyp = String.fromCharCode(...head.slice(4, 8));
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  out.container = (await input.getFormat()).name; out.parsedSeconds = +(await input.computeDuration()).toFixed(2);
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
  out.video = v && { codec: v.codec, w: v.displayWidth, h: v.displayHeight };
  out.audio = a && { codec: a.codec, channels: a.numberOfChannels, rate: a.sampleRate };
  // Stop: an aborted export rejects and returns nothing
  const ac = new AbortController();
  const stopped = exportVideo(f, { pen: pen as never, captions: false, watermark: false, width: 640, height: 360, fps: 24, quality: "standard" }, (p) => { if (p > 0.2) ac.abort(); }, ac.signal).then(() => "finished", (e) => e.name);
  out.abort = await stopped;
  // the poster frame as evidence
  const c = document.querySelector("canvas")!; c.width = 640; c.height = 360;
  const { drawFilm } = await import("../../../../../../libs/canvas-web/src/lib/frame");
  drawFilm(c.getContext("2d")!, f, f.duration - 0.5, 640, 360, { pen: pen as never, captions: true, watermark: "Archloom" });
  (window as unknown as { SMOKE: unknown }).SMOKE = out;
  document.querySelector("pre")!.textContent = JSON.stringify(out, null, 2);
}
run().catch((e) => { (window as unknown as { SMOKE: unknown }).SMOKE = { error: String(e?.stack ?? e) }; document.querySelector("pre")!.textContent = String(e?.stack ?? e); });
