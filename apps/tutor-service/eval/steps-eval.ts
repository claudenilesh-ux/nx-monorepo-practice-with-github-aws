// Step card evaluation (AC.04 D4; a developer tool, not a test): each problem goes through the real planner, runner and
// checks. Every value on a card comes from the run, so what a person still judges is the picture and the wording: the
// cards are printed for reading. Live provider calls: refused unless STEPS_EVAL_LIVE=approved (a developer's recorded OK).
//   npx esbuild apps/tutor-service/eval/steps-eval.ts --bundle --platform=node --outfile=<tmp>/steps.js
//   STEPS_EVAL_LIVE=approved AI_PROVIDER_CALL_LIMIT=40 node <tmp>/steps.js <out.json> [id,id]
// STEPS_EVAL_SET=steps-eval-2.json: the second set, 20 problems that were not used while the planner was being fixed
import { config } from "dotenv";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
// eslint-disable-next-line @nx/enforce-module-boundaries -- tool script, relative workspace imports like the service
import { viewText } from "../../../libs/canvas-core/src";
import { llm } from "../src/ai/key";
import { writeSteps } from "../src/ai/steps";

const env: Record<string, string> = {};
config({ path: process.env.STEPS_EVAL_ENV_FILE ?? resolve(process.cwd(), "apps/tutor-service/.env.local"), processEnv: env, quiet: true });
for (const k of Object.keys(env)) if (k.startsWith("LLM_")) process.env[k] = env[k]; // the provider settings only
if (process.env.STEPS_EVAL_LIVE !== "approved") throw new Error("Live provider calls need STEPS_EVAL_LIVE=approved (developer approval).");

type Problem = { id: string; q: string; code?: string };
const [out = "steps-eval.json", only] = process.argv.slice(2), ids = only?.split(",");
const problems = (JSON.parse(readFileSync(resolve(process.cwd(), "apps/tutor-service/eval", process.env.STEPS_EVAL_SET ?? "steps-eval.json"), "utf8")) as Problem[]).filter((p) => !ids || ids.includes(p.id));
const rows: unknown[] = [], replies = new Map<string, string[]>(), realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) => { // what the planner wrote, refused plans included
  const res = await realFetch(url, init), asked = JSON.parse(String(init.body)).messages, p = problems.find((x) => String(asked[1].content).startsWith(`The learner asked: ${x.q}\n`));
  if (p) replies.set(p.id, [...(replies.get(p.id) ?? []), ...(asked.length > 2 ? [`REFUSED: ${asked.at(-1).content.slice(0, 300)}`] : []), String((await res.clone().json().catch(() => null))?.choices?.[0]?.message?.content ?? res.status)]);
  return res;
}) as typeof fetch;

async function one(p: Problem) {
  const from = Date.now(), made = await writeSteps(llm(), { question: p.q, code: p.code ?? "", problem: "", answer: "" }, new AbortController().signal), ms = Date.now() - from;
  rows.push({ id: p.id, ms, made, replies: replies.get(p.id) });
  const c = made?.card;
  process.stdout.write(`\n## ${p.id} (${(ms / 1000).toFixed(1)} s, ${(replies.get(p.id) ?? []).filter((r) => !r.startsWith("REFUSED")).length} calls)\n${c ? `${c.title}${c.note ? ` [${c.note}]` : ""}\n${c.lines ? `every line: ${c.lines.frames.length} steps, last: ${c.lines.frames.at(-1)?.say}\n` : ""}${c.frames.map((f, i) => `${i + 1}. ${f.say}  |${f.tiles.map((t, k) => ` ${c.tiles[k]}=${t}`).join(",")} | ${f.views.map(viewText).join(" || ")}`).join("\n")}` : `NO CARD: ${made?.why ?? "failed"}\n${(replies.get(p.id) ?? []).filter((r) => r.startsWith("REFUSED")).join("\n")}`}\n`);
}
(async () => { // two at a time with a pause: the free tier allows about 15 calls a minute
  const queue = [...problems];
  await Promise.all([0, 1].map(async () => { for (let p = queue.shift(); p; p = queue.shift()) { await one(p); await new Promise((r) => setTimeout(r, 6000)); } }));
  writeFileSync(out, JSON.stringify(rows, null, 1));
})();
