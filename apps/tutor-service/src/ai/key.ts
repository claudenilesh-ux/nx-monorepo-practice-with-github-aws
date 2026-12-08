// The one AI the tutor-service calls: the developer's LLM_API_KEY at the LLM_PROVIDER's fixed URL (G2 + G2-A: Groq or
// Gemini free tier, local development only; config.ts refuses anything else). Learners never send keys: any x-llm-*
// header is ignored. The key is never logged.
export type Need = "chat" | "vision" | "stt" | "tts";
export type Llm = { key?: string; base: string; model: string; provider: string; tokens: "max_tokens" | "max_completion_tokens" };

export const GROQ = "https://api.groq.com/openai/v1";
export const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai";
export const PROVIDERS = { groq: GROQ, gemini: GEMINI } as const;
export type Provider = keyof typeof PROVIDERS;
export const provider = (env: NodeJS.ProcessEnv = process.env): Provider => (env.LLM_PROVIDER === "gemini" ? "gemini" : "groq");

export function llm(need: Need = "chat"): Llm {
  const env = process.env, p = provider(env), key = env.LLM_API_KEY || undefined;
  // G2-A A3: no Gemini default model (config.ts requires LLM_MODEL); A5: Gemini has no voice, so stt/tts are never called
  if (p === "gemini") return { key, base: GEMINI, model: (need === "vision" && env.LLM_VISION_MODEL) || env.LLM_MODEL || "", provider: p, tokens: "max_tokens" };
  const model = { chat: env.LLM_MODEL || "openai/gpt-oss-120b", vision: env.LLM_VISION_MODEL || "qwen/qwen3.8-27b",
    stt: env.LLM_STT_MODEL || "whisper-large-v3-turbo", tts: env.LLM_TTS_MODEL || "canopylabs/orpheus-v1-english" }[need];
  return { key, base: GROQ, model, provider: p, tokens: "max_completion_tokens" };
}

// request fields that depend on the model: Groq's gpt-oss reasoning effort and qwen hidden thinking; Gemini thinks at "low"
export const extras = (ai: Llm) => ai.provider === "gemini" ? { reasoning_effort: "low" }
  : { ...(ai.model.includes("gpt-oss") && { reasoning_effort: "low" }), ...(ai.model.includes("qwen") && { reasoning_format: "hidden" }) };

// a provider's error object (some wrap it in an array)
export const errorOf = (json: unknown): { type?: string; code?: string | number; message?: string } | undefined =>
  ((Array.isArray(json) ? json[0] : json) as { error?: { type?: string; code?: string | number; message?: string } } | null)?.error;

export const NO_KEY = "The AI is not connected. Add LLM_API_KEY to apps/tutor-service/.env.local and restart the tutor service.";
export const NO_VOICE = "Voice isn't available with the Gemini provider.";

// a refused call in the learner's words. message: the provider's own error text (says which limit and how long to wait)
export function refusal(status: number | undefined, message: string, busy = "Too many requests right now. Try again shortly."): string | undefined {
  // Groq answers a bad key with 401; Google's code is not documented, so 400/403 that name the key count too (G2-A A6)
  if (status === 401 || ((status === 400 || status === 403) && /api.?key/i.test(message))) return NO_KEY;
  // too big for the plan's per-minute token budget (Groq answers 413): the chat and board so far are sent with each question
  if (status === 413 || /request too large|context.?length|maximum context/i.test(message)) return "This question is too big for the free AI plan right now. Start a new board (the chat so far goes with every question) or ask something shorter.";
  if (status !== 429) return undefined;
  const wait = message.match(/try again in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i), mins = wait ? Math.max(1, Math.ceil((Number(wait[1] ?? 0) * 3600 + Number(wait[2] ?? 0) * 60 + Number(wait[3] ?? 0)) / 60)) : 0;
  const when = mins ? ` Try again in ${mins} minute${mins > 1 ? "s" : ""}.` : " Try again later.";
  if (/per day|\bTPD\b|\bRPD\b/i.test(message)) return `Today's AI limit is used up.${when}`;
  return mins > 1 ? `The AI is busy (per-minute limit).${when}` : busy;
}
