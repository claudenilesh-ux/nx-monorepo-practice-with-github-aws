// Voice instructions: a recorded clip (multipart field "audio") becomes text via an OpenAI-compatible speech-to-text
// endpoint (Groq Whisper by default, same key as lessons). Works for any client that can record audio: browser
// MediaRecorder, or expo-audio on React Native.
import { NO_KEY, NO_VOICE, errorOf, llm, refusal } from "./key";
import { provider } from "./usage";
const MAX_BYTES = 10_000_000;

export async function handleTranscribe(req: Request): Promise<Response> {
  const ai = llm("stt"), { key } = ai;
  if (ai.provider === "gemini") return Response.json({ error: NO_VOICE }, { status: 503 }); // G2-A V1: no provider call
  if (!key) return Response.json({ error: NO_KEY }, { status: 503 });
  const form = await req.formData().catch(() => null), audio = form?.get("audio");
  if (!(audio instanceof Blob) || !audio.size || audio.size > MAX_BYTES || !/^(audio|video)\//.test(audio.type))
    return Response.json({ error: "Send a voice clip of up to 10 MB." }, { status: 400 });
  const out = new FormData();
  out.set("file", audio, `voice.${audio.type.includes("mp4") ? "mp4" : audio.type.includes("wav") ? "wav" : "webm"}`);
  out.set("model", ai.model);
  out.set("response_format", "json");
  const res = await provider(ai, `${ai.base}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: out, signal: req.signal }).catch(() => null);
  if (!res?.ok) {
    const message = String(errorOf(await res?.json().catch(() => null))?.message ?? "");
    console.error("transcribe failed: status", res?.status);
    return Response.json({ error: refusal(res?.status, message) ?? "I could not hear that. Try again or type it." }, { status: 502 });
  }
  const text = String((await res.json().catch(() => null))?.text ?? "").trim().slice(0, 500);
  return Response.json({ text });
}
