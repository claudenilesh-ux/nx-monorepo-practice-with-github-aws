// Spoken lessons for video export: one sentence (up to 200 characters, the voice model's limit) becomes a WAV clip via
// an OpenAI-compatible text-to-speech endpoint (Groq Orpheus by default, same key as lessons).
import { NO_KEY, NO_VOICE, errorOf, llm, refusal } from "./key";
import { provider } from "./usage";
export const VOICES = ["hannah", "diana", "autumn", "austin", "daniel", "troy"] as const;
export const MAX_SPEECH = 200;

export async function handleSpeech(req: Request): Promise<Response> {
  const ai = llm("tts"), { key } = ai; // Groq voices are Orpheus voices
  if (ai.provider === "gemini") return Response.json({ error: NO_VOICE }, { status: 503 }); // G2-A V1: no provider call
  if (!key) return Response.json({ error: NO_KEY }, { status: 503 });
  const body = await req.json().catch(() => null), text = typeof body?.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  const voice = VOICES.includes(body?.voice) ? body.voice : VOICES[0];
  if (!text || text.length > MAX_SPEECH) return Response.json({ error: `Send text of 1 to ${MAX_SPEECH} characters.` }, { status: 400 });
  // ponytail: no login or rate limit, fine on localhost; add both before anyone else can reach this route (every call costs money)
  const res = await provider(ai, `${ai.base}/audio/speech`, {
    method: "POST", signal: req.signal, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: ai.model, voice, input: text, response_format: "wav" }),
  }).catch(() => null);
  if (!res?.ok) {
    const err = errorOf(await res?.json().catch(() => null)), code = err?.code;
    console.error("speech failed: status", res?.status, code); // never log the whole response: it can echo parts of the key
    const error = code === "model_terms_required" ? "Voice is not switched on yet: the AI account's admin must accept the voice model's terms in the provider console."
      : refusal(res?.status, String(err?.message ?? ""), "Too many voice requests right now. Try again shortly.") ?? "The voice service had a problem. Try again, or export without voice.";
    return Response.json({ error }, { status: code === "model_terms_required" ? 403 : 502 });
  }
  return new Response(res.body, { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
}
