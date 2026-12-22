// Chat answer evaluation (a developer tool, not a test). Each question goes through the real chat pipeline in process:
// the shared Session (conversation turns, request body, streaming, cleanPart) calling the tutor-service /answer handler
// (prompt, provider call, padding rule). Only HTTP, Clerk and project access are left out.
// Live provider calls can cost money: refused unless ANSWER_EVAL_LIVE=approved (a developer's recorded OK).
// Build and run: npx esbuild apps/tutor-service/eval/answer-eval.ts --bundle --platform=node --outfile=<tmp>/eval.js
//   ANSWER_EVAL_LIVE=approved node <tmp>/eval.js <label> <out dir> [set,conversation,separate,unseen,presentation,presentationChat,demoWarmup,demos,demosFresh,demosThird,long]
import { config } from "dotenv";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
// eslint-disable-next-line @nx/enforce-module-boundaries -- tool script, relative workspace imports like the service
import { Session, partsText, type AnswerPart as Part } from "../../../libs/canvas-core/src";
import { handleAnswer } from "../src/ai/answer";
import { operation } from "../src/ai/usage";

const env: Record<string, string> = {};
config({ path: process.env.ANSWER_EVAL_ENV_FILE ?? resolve(process.cwd(), "apps/tutor-service/.env.local"), processEnv: env, quiet: true });
for (const k of Object.keys(env)) if (k.startsWith("LLM_")) process.env[k] = env[k]; // the provider settings only
if (process.env.ANSWER_EVAL_MODEL) process.env.LLM_MODEL = process.env.ANSWER_EVAL_MODEL; // compare another model of the same provider
if (process.env.ANSWER_EVAL_LIVE !== "approved") throw new Error("Live provider calls need ANSWER_EVAL_LIVE=approved (developer approval).");

const [label = "run", out = "answer-eval-out", which = "set,conversation,separate"] = process.argv.slice(2);
const data = JSON.parse(readFileSync(resolve(process.cwd(), "apps/tutor-service/eval/answer-eval.json"), "utf8"));
mkdirSync(out, { recursive: true });

type Check = { must?: string[]; any?: string[]; forbid?: string[]; only?: string[]; maxWords?: number; minWords?: number; first?: string; maxSentences?: number; noExampleNote?: boolean; mentions?: string; demo?: "diagram" | "panel" | "both" | "none" };
type Item = string | { q: string; check?: Check };
type Row = { group: string; n: number; question: string; raw?: string; demoReplies?: unknown[]; check?: Check; failed?: string[]; parts: Part[]; error?: string; sent: unknown; calls: number; firstMs?: number; totalMs: number; inChars: number; outChars: number };
const rows: Row[] = [];
const calls: Record<string, unknown>[] = [];
const log = console.log;
console.log = (...a: unknown[]) => { try { const j = JSON.parse(String(a[0])); if (j.event === "ai_usage") return void calls.push(j); } catch { /* not a usage line */ } log(...a); };

// what the demo writer asked for and got, refused drafts included (AC.03)
let demoReplies: unknown[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const res = await realFetch(url, init), body = JSON.parse(String(init?.body ?? "{}"));
  if (!body.stream) demoReplies.push({ ask: body.messages?.at(-1)?.content?.slice(0, 700), reply: (await res.clone().json().catch(() => null))?.choices?.[0] });
  return res;
}) as typeof fetch;

function session(row: Partial<Row>) {
  const fetcher = (async (_url: string, init: RequestInit) => {
    row.sent = JSON.parse(String(init.body)); row.inChars = String(init.body).length;
    const op = { route: "answer", attempts: 0, expired: false }, started = Date.now();
    const res = await operation.run(op, () => handleAnswer(new Request("http://local/answer", { method: "POST", body: init.body, signal: init.signal ?? undefined })));
    if (!res.body) return res;
    let first = true, chars = 0; const decoder = new TextDecoder(); row.raw = "";
    const body = res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, c) { row.raw = (row.raw ?? "") + decoder.decode(chunk, { stream: true }); if (first) { first = false; row.firstMs = Date.now() - started; } chars += chunk.length; c.enqueue(chunk); }, flush() { row.outChars = chars; row.calls = op.attempts; } }));
    return new Response(body, { status: res.status, headers: res.headers });
  }) as unknown as typeof fetch;
  return new Session({ endpoint: "/lesson", answer: "/answer", fetch: fetcher, speak: () => undefined });
}

// the automatic instruction check of one answer: the rules it broke (empty: followed)
function judge(parts: Part[], c: Check): string[] {
  const kinds = new Set(parts.map((p) => p.kind)), text = partsText(parts), words = text.split(/\s+/).filter(Boolean).length, bad: string[] = [];
  for (const k of c.must ?? []) if (!kinds.has(k as Part["kind"])) bad.push(`missing ${k}`);
  if (c.any && !c.any.some((k) => kinds.has(k as Part["kind"]))) bad.push(`none of ${c.any.join("/")}`);
  for (const k of c.forbid ?? []) if (kinds.has(k as Part["kind"])) bad.push(`has ${k}`);
  if (c.only) for (const k of kinds) if (!c.only.includes(k)) bad.push(`extra ${k}`);
  if (c.maxWords && words > c.maxWords) bad.push(`${words} words > ${c.maxWords}`);
  // explanation only: a diagram's labels and a table's cells do not count
  const said = partsText(parts.filter((p) => ["p", "list", "note"].includes(p.kind))).split(/\s+/).filter(Boolean).length;
  if (c.minWords && said < c.minWords) bad.push(`${said} words of explanation < ${c.minWords}`);
  if (c.first && parts[0]?.kind !== c.first) bad.push(`starts with ${parts[0]?.kind}, not ${c.first}`);
  if (c.maxSentences && (text.match(/[.!?](\s|$)/g) ?? []).length > c.maxSentences) bad.push("more than one sentence");
  if (c.noExampleNote && parts.some((p) => p.kind === "note" && p.tone === "example")) bad.push("example note");
  if (c.demo) { // the pieces shown: a {"flow"} is a diagram too
    const d = parts.find((p) => p.kind === "demo"), diagram = kinds.has("flow") || (d?.kind === "demo" && d.demo.boxes.length > 0), panel = d?.kind === "demo" && !!d.demo.controls;
    const got = diagram && panel ? "both" : diagram ? "diagram" : panel ? "panel" : "none";
    if (got !== c.demo) bad.push(`shows ${got}, expected ${c.demo}`);
  }
  if (c.mentions && !new RegExp(c.mentions, "i").test(text)) bad.push(`does not mention /${c.mentions}/`);
  return bad;
}

async function ask(s: Session, row: Partial<Row>, group: string, n: number, item: Item) {
  const question = typeof item === "string" ? item : item.q, check = typeof item === "string" ? undefined : item.check;
  const started = Date.now(); demoReplies = [];
  await s.ask(question);
  const reply = s.messages.filter((m) => m.role === "tutor").at(-1);
  const parts = reply?.parts ?? [], failed = check && (parts.length ? judge(parts, check) : ["no answer"]);
  const r = { group, n, question, ...(check && { check, failed }), parts: reply?.parts ?? [], ...(reply?.error && { error: reply.text }), sent: row.sent, raw: row.raw, ...(demoReplies.length && { demoReplies }), calls: row.calls ?? 0, firstMs: row.firstMs, totalMs: Date.now() - started, inChars: row.inChars ?? 0, outChars: row.outChars ?? 0 };
  rows.push(r); log(`${group} ${n}: ${r.parts.length} parts, ${r.calls} call(s), ${r.totalMs} ms${r.error ? ` ERROR ${r.error}` : ""}${failed ? (failed.length ? ` CHECK FAIL ${failed.join("; ")}` : " check ok") : ""}`);
  writeFileSync(join(out, `${label}.json`), JSON.stringify({ label, rows, calls }, null, 1));
  // the developer's limit: stop at the first refusal (quota, billing, rate limit) never retry around it; an overloaded provider (5xx) that the handler itself got past does not stop the run
  if (r.error || calls.some((c) => c.outcome !== "ok" && !(Number(c.status) >= 500))) { log(`STOPPED: ${r.error ?? "a provider call was refused"}`); process.exit(2); }
}

(async () => {
  // "set@16": that group from question 16 on (resume after a stop); ANSWER_EVAL_PACE_MS between calls keeps under per-minute limits
  const from: Record<string, number> = {}, groups = which.split(",").map((g) => { const [name, n] = g.split("@"); from[name] = Number(n ?? 1); return name; });
  const pace = Number(process.env.ANSWER_EVAL_PACE_MS ?? 5000);
  const askPaced = async (...a: Parameters<typeof ask>) => { if (a[3] >= (from[a[2]] ?? 1)) { await ask(...a); await new Promise((r) => setTimeout(r, pace)); } };
  for (const g of ["set", "unseen", "presentation", "demoWarmup", "demos", "demosFresh", "demosThird", "long"]) if (groups.includes(g)) for (const [i, q] of (data[g] as Item[]).entries()) { const row = {}; await askPaced(session(row), row, g, i + 1, q); }
  for (const g of ["conversation", "presentationChat"]) if (groups.includes(g)) { const row = {}, s = session(row); for (const [i, q] of (data[g] as Item[]).entries()) await askPaced(s, row, g, i + 1, q); }
  if (groups.includes("separate")) for (const [i, q] of (data.separate as string[]).entries()) { const row = {}; await askPaced(session(row), row, "separate", i + 1, q); } // each a fresh session after the conversation
  const checked = rows.filter((r) => r.failed);
  log(`instruction checks: ${checked.filter((r) => !r.failed!.length).length}/${checked.length} followed`);
  log(`done: ${rows.length} answers -> ${join(out, `${label}.json`)}`);
})();
