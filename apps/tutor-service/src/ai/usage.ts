// Provider usage records (C1 Q5): one JSON line on stdout per provider call and one per tutor operation. Never a prompt,
// an answer, a key or a raw ID: the project and the actor are hashed. Local log only, no table, no service.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Llm } from "./key";

// one tutor request: the bridge opens it, every provider call made while it runs counts an attempt in it
// planner and result (C3.3 /edit): which planner answered and the plan or refusal code, never the instruction
export type Operation = { route: string; project?: string; actor?: string; attempts: number; expired: boolean; planner?: string; result?: string };
export const operation = new AsyncLocalStorage<Operation>();

export const pseudonym = (id: unknown) => (typeof id === "string" && id ? createHash("sha256").update(id).digest("hex").slice(0, 16) : undefined);
export const usage = (line: Record<string, unknown>) => console.log(JSON.stringify({ event: "ai_usage", ...line }));
export const outcomeOf = (status: number) => (status < 400 ? "ok" : status === 429 ? "quota" : status === 401 || status === 403 ? "refused" : "error");

// Optional spend cap for a paid verification run: AI_PROVIDER_CALL_LIMIT=n allows at most n provider calls for this
// process, retries and continuations included; it is checked here, before a request leaves. Unset: no cap. Any other
// value than a whole number: no calls at all (fails closed).
let spent = 0;
export const callLimit = (env: NodeJS.ProcessEnv = process.env) => {
  const v = env.AI_PROVIDER_CALL_LIMIT;
  if (v === undefined || v === "") return undefined;
  return /^\d+$/.test(v) ? Number(v) : 0;
};
export const resetSpent = () => { spent = 0; }; // tests

/** fetch to the AI provider, recorded: route, provider, model, attempt, status, outcome, latency (to the response head), tokens when reported. */
export async function provider(ai: Pick<Llm, "provider" | "model">, url: string, init: RequestInit): Promise<Response> {
  // Q5: after the deadline (or the client left) no call is made, a retry after a backoff included; not counted as an attempt
  if (init.signal?.aborted) throw new DOMException("The operation was stopped before the AI was called.", "AbortError");
  const op = operation.getStore();
  // local provider-free testing: TUTOR_PROVIDER_CALLS=off refuses every paid call here, the one place they all pass.
  // Checked first: a switched-off setup never reaches the cap and a blocked call does not spend it.
  if (process.env.TUTOR_PROVIDER_CALLS === "off") {
    usage({ kind: "call", route: op?.route, provider: ai.provider, model: ai.model, outcome: "blocked" });
    return Response.json({ error: { message: "AI provider calls are off in this local setup (TUTOR_PROVIDER_CALLS=off)." } }, { status: 503 });
  }
  const limit = callLimit();
  if (limit !== undefined && spent >= limit) {
    usage({ kind: "call", route: op?.route, provider: ai.provider, model: ai.model, outcome: "limit", limit, spent });
    throw new Error("AI provider call limit reached");
  }
  spent++;
  const attempt = op ? ++op.attempts : 1, started = Date.now();
  const record = (outcome: string, extra: Record<string, unknown> = {}) => usage({ kind: "call", route: op?.route, provider: ai.provider, model: ai.model, attempt, outcome, latencyMs: Date.now() - started, project: op?.project, actor: op?.actor, ...extra });
  let res: Response;
  try { res = await fetch(url, init); }
  catch (error) { record(op?.expired ? "timeout" : init.signal?.aborted ? "aborted" : "error"); throw error; }
  // streamed replies do not report tokens; a JSON reply may (prompt_tokens, completion_tokens)
  const tokens = res.ok && res.headers.get("content-type")?.includes("application/json") ? (await res.clone().json().catch(() => null))?.usage : undefined;
  record(outcomeOf(res.status), { status: res.status, ...(tokens && { inputTokens: tokens.prompt_tokens, outputTokens: tokens.completion_tokens }) });
  return res;
}

const BUSY = [500, 502, 503, 504];
// ms to wait before each retry; none when calls are switched off here, as that refusal never passes
const waits = () => (process.env.TUTOR_PROVIDER_CALLS === "off" ? [] : (process.env.LLM_RETRY_MS ?? "2000,5000").split(",").map(Number));
/** A provider that is briefly overloaded is asked again after 2 s, then 5 s, before the learner sees an error. Lessons and chat answers use it. */
export async function patient(send: () => Promise<Response>): Promise<Response> {
  for (const ms of waits()) {
    const res = await send();
    if (!BUSY.includes(res.status)) return res;
    await res.body?.cancel();
    await new Promise((r) => setTimeout(r, ms));
  }
  return send();
}
