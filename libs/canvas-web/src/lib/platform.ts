// Browser pieces the core leaves to each platform: storage, picture shrinking, voice recording and reading aloud.
// (React Native equivalents: AsyncStorage, expo-image-manipulator, expo-audio, expo-speech.)
import type { Store } from "@nx-learning/canvas-core";

export const webStore: Store = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* full or blocked: keep working without saving */ } },
};

// a picture as a JPEG data URL, longest side at most `max` px, so uploads stay small
export async function shrinkImage(file: Blob, max = 1280): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); // transparent PNGs get a white page, not black
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

// a few still frames spread over a video, as JPEG data URLs (longest side `max`), so a clip can be read as a design
// reference without uploading the video itself. Rejects when the browser cannot decode the clip.
export async function videoFrames(file: Blob, count = 3, max = 768): Promise<string[]> {
  const url = URL.createObjectURL(file), v = document.createElement("video");
  const once = (ev: "loadeddata" | "seeked") => new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error("timeout")), 10000);
    v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true });
    v.addEventListener("error", () => { clearTimeout(t); bad(new Error("decode")); }, { once: true });
  });
  try {
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await once("loadeddata");
    if (!v.videoWidth) throw new Error("no picture");
    const k = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight)), canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k);
    const ctx = canvas.getContext("2d")!, d = Number.isFinite(v.duration) ? v.duration : 0, out: string[] = [];
    for (let i = 0; i < (d > 0 ? count : 1); i++) {
      if (d > 0) { const seek = once("seeked"); v.currentTime = (d * (i + 0.5)) / count; await seek; }
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      out.push(canvas.toDataURL("image/jpeg", 0.8));
    }
    return out;
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}

// start recording from the microphone; the returned function stops and gives the clip
export async function recordVoice(): Promise<() => Promise<Blob>> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ["audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start();
  return () => new Promise((done) => {
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); done(new Blob(chunks, { type: rec.mimeType || "audio/webm" })); };
    rec.stop();
  });
}

export async function transcribe(url: string, clip: Blob, send: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  form.set("audio", clip);
  const res = await send(url, { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "I could not hear that.");
  return data.text ?? "";
}

// Pause during a lesson: the sentence being read pauses too
export const pauseSpeech = (on: boolean) => { if (typeof speechSynthesis !== "undefined") { if (on) speechSynthesis.pause(); else speechSynthesis.resume(); } };
export const stopSpeaking = () => { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); };

export function speak(text: string): Promise<void> | undefined {
  if (typeof speechSynthesis === "undefined") return undefined;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.85; // slow, for beginners
    u.onend = u.onerror = () => done();
    speechSynthesis.speak(u);
  });
}

// a document's text, for a lesson built from the learner's own material: PDF (read with PDF.js, loaded only when
// needed) or plain text / Markdown. A PDF without text (a scan) comes back as a picture of its first page instead.
export async function readDoc(file: File): Promise<{ text: string } | { picture: string }> {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return { text: await file.text() };
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() }), pdf = await task.promise, pages: string[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, 30); n++) { // ponytail: first 30 pages; the server keeps 12k characters anyway
      const items = (await (await pdf.getPage(n)).getTextContent()).items;
      pages.push(items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join(""));
    }
    const text = pages.join("\n\n").trim();
    if (text.length > 20) return { text };
    const page = await pdf.getPage(1), view = page.getViewport({ scale: 1 }), k = Math.min(2, 1280 / Math.max(view.width, view.height));
    const viewport = page.getViewport({ scale: k }), canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return { picture: canvas.toDataURL("image/jpeg", 0.85) };
  } finally { void task.destroy(); }
}
