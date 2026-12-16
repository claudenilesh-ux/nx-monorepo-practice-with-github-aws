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

/** fetch to the AI provider, recorded: route, provider, model, attempt, status, outcome, latency (to the response head), tokens when reported. */
export async function provider(ai: Pick<Llm, "provider" | "model">, url: string, init: RequestInit): Promise<Response> {
  // Q5: after the deadline (or the client left) no call is made, a retry after a backoff included; not counted as an attempt
  if (init.signal?.aborted) throw new DOMException("The operation was stopped before the AI was called.", "AbortError");
  const op = operation.getStore();
  // local provider-free testing: TUTOR_PROVIDER_CALLS=off refuses every paid call here, the one place they all pass
  if (process.env.TUTOR_PROVIDER_CALLS === "off") {
    usage({ kind: "call", route: op?.route, provider: ai.provider, model: ai.model, outcome: "blocked" });
    return Response.json({ error: { message: "AI provider calls are off in this local setup (TUTOR_PROVIDER_CALLS=off)." } }, { status: 503 });
  }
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
