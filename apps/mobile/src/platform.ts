// React Native platform seams: service origins, streaming fetch, speech, and the device storage the canvas stores use.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Speech from "expo-speech";
import { fetch as expoFetch } from "expo/fetch";
import Constants from "expo-constants";
import { NativeModules, Platform } from "react-native";
import { DeviceCache, DRAFT_PREFIX, DRAFT_PREFIX_V3 } from "@nx-learning/canvas-sync";

// The local Archloom services (spec 07 R5): the iOS Simulator reaches the Mac at localhost, an Android emulator at
// 10.0.2.2. Override with EXPO_PUBLIC_* (never a secret: only origins and the Clerk publishable key live here).
// In development on a real phone, the services are on the Mac that serves the bundle: reuse Metro's host. Expo Go gives
// it as hostUri ("192.168.x.y:8081"); a dev build as the bundle's scriptURL.
const metroHost = __DEV__ ? (Constants.expoConfig?.hostUri ?? /^https?:\/\/([^/]+)/.exec(NativeModules.SourceCode?.scriptURL ?? "")?.[1])?.split(":")[0] : undefined;
const host = metroHost && metroHost !== "localhost" && metroHost !== "127.0.0.1" ? metroHost : Platform.OS === "android" ? "10.0.2.2" : "localhost";
const origin = (value: string | undefined, port: number) => value || `http://${host}:${port}`;
export const API_ORIGIN = origin(process.env.EXPO_PUBLIC_API_URL, 3001); // express-api: projects, sharing, roles
export const DIAGRAM_ORIGIN = origin(process.env.EXPO_PUBLIC_DIAGRAM_API_URL, 3003); // diagram-service: canvas documents
export const TUTOR_ORIGIN = origin(process.env.EXPO_PUBLIC_TUTOR_API_URL, 3004); // tutor-service: lessons, answers, AI edits
export const CLERK_KEY = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

// Expo's fetch streams the body (res.body.getReader()), so lesson steps draw as they arrive
export const streamingFetch = expoFetch as unknown as typeof fetch;

// Unit 07 A1: the canvas drafts and the tutor's memory, read synchronously from a cache hydrated once at start;
// writes reach AsyncStorage in order and are flushed when the app goes to the background (app.tsx).
export const MEMORY_PREFIX = "archloom.mobile.memory:";
// the canvas session's own keys (<prefix><user>:<project>.memory), as on the web (canvas-workspace canvasStoreKey)
export const CANVAS_PREFIX = "archloom.v2.canvas:";
export const canvasStoreKey = (userId: string, projectId: string) => `${CANVAS_PREFIX}${userId}:${projectId}`;
let device: Promise<DeviceCache> | undefined;
export const deviceCache = (onError?: (error: unknown) => void) =>
  (device ??= DeviceCache.hydrate(AsyncStorage, [DRAFT_PREFIX, DRAFT_PREFIX_V3, MEMORY_PREFIX, CANVAS_PREFIX], onError));

export function speak(text: string): Promise<void> {
  return new Promise((done) => Speech.speak(text, { rate: 0.85, onDone: () => done(), onStopped: () => done(), onError: () => done() }));
}
export const stopSpeaking = () => void Speech.stop();
// iOS pauses speech mid-sentence; expo-speech cannot on Android, so there a pause ends the sentence
export const pauseSpeech = (on: boolean) => void (Platform.OS === "ios" ? (on ? Speech.pause() : Speech.resume()) : on && Speech.stop());

// N5: voice (hold to talk, voice mode) stays off until the developer turns it on; it never calls a paid provider itself:
// tutor-service decides which provider transcribes (EXPO_PUBLIC_VOICE=on shows the controls).
export const VOICE = process.env.EXPO_PUBLIC_VOICE === "on";
let transcribeAt: { url: string; token: () => Promise<string | null> } | undefined;
/** The open project's tutor transcribe route (tutor-api path rules), set by the app when a project opens. */
export const setTranscribeRoute = (projectId: string | null, token: () => Promise<string | null>) => {
  transcribeAt = projectId && TUTOR_ORIGIN ? { url: `${TUTOR_ORIGIN.replace(/\/$/, "")}/api/v1/projects/${encodeURIComponent(projectId)}/tutor/transcribe`, token } : undefined;
};

// a recorded clip -> words, through tutor-service. expo/fetch cannot send a file by uri in FormData ("Unsupported
// FormDataPart implementation"); React Native's own XMLHttpRequest can
export async function transcribe(uri: string): Promise<string> {
  if (!VOICE || !transcribeAt) throw new Error("Voice is off.");
  const { url } = transcribeAt, token = await transcribeAt.token();
  if (!token) throw new Error("Sign in again to use voice.");
  const form = new FormData();
  form.append("audio", { uri, name: "clip.m4a", type: "audio/m4a" } as unknown as Blob);
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.setRequestHeader("Authorization", `Bearer ${token}`);
    x.onload = () => {
      let data: { text?: string; error?: string } = {};
      try { data = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) done(data.text ?? ""); else fail(new Error(data.error ?? "I could not hear that."));
    };
    x.onerror = () => fail(new Error("The tutor's server could not be reached."));
    x.send(form);
  });
}

// pick a picture and shrink it to at most 1280px, JPEG, as a data URL (the server takes up to 4,000,000 characters)
export async function pickPicture(max = 1280): Promise<string | undefined> {
  const got = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  const a = got.canceled ? undefined : got.assets[0];
  if (!a) return undefined;
  const k = Math.min(1, max / Math.max(a.width || max, a.height || max));
  const out = await manipulateAsync(a.uri, k < 1 ? [{ resize: { width: Math.round(a.width * k), height: Math.round(a.height * k) } }] : [], { compress: 0.85, format: SaveFormat.JPEG, base64: true });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : undefined;
}

// a sound file for a character to speak: played on this phone only, never uploaded or saved
export async function pickSound(): Promise<{ name: string; uri: string } | undefined> {
  const got = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true });
  return got.canceled ? undefined : got.assets[0];
}

// a document's text, for a lesson built from the learner's own material (the web's readDoc): PDF (read with PDF.js,
// loaded only when needed, its worker run in this thread) or plain text / Markdown. undefined: nothing picked.
// ponytail: a PDF with no text (a scan) is refused, not read as a picture of its first page as on the web
// PDF.js calls structuredClone(message, null) when there is nothing to transfer; React Native's stand-in
// (@ungap/structured-clone) destructures its options and throws on null. Treat null as "no options", once.
let cloneFixed = false;
function cloneTakesNull() {
  if (cloneFixed) return;
  const clone = globalThis.structuredClone;
  globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions | null) => clone(value, options ?? undefined)) as typeof clone;
  cloneFixed = true;
}

export async function pickDoc(reading?: () => void): Promise<{ name: string; text: string } | undefined> {
  const got = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "text/plain", "text/markdown", "public.plain-text", "net.daringfireball.markdown"], copyToCacheDirectory: true });
  const a = got.canceled ? undefined : got.assets[0];
  if (!a) return undefined;
  reading?.();
  const file = new File(a.uri);
  if (a.mimeType !== "application/pdf" && !/\.pdf$/i.test(a.name)) return { name: a.name, text: await file.text() };
  // require, not import(): Expo Go's dev server cannot split out a lazy bundle from the workspace root's node_modules.
  // Both stay in the bundle but run only here. The worker module sets globalThis.pdfjsWorker: PDF.js then needs no Worker.
  cloneTakesNull();
  require("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjs = require("pdfjs-dist/legacy/build/pdf.mjs") as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: await file.bytes(), useSystemFonts: false, isEvalSupported: false, disableFontFace: true } as Parameters<typeof pdfjs.getDocument>[0]);
  const pdf = await task.promise, pages: string[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, 30); n++) { // as the web: first 30 pages; the server keeps 12k characters anyway
      const items = (await (await pdf.getPage(n)).getTextContent()).items;
      pages.push(items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join(""));
    }
    return { name: a.name, text: pages.join("\n\n").trim() };
  } finally { void task.destroy(); }
}
