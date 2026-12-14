// C3.3: the /edit handler on the §6 evaluation set through both planners, the fake-provider faults X1-X4 and X6-X8, the
// engine and guard on every accepted plan, and P1 (03-c3-structured-ai-editing.spec.md revision 3, §5 C3.3, §6.3, §7).
// The provider is always the fake below: no real provider is called (D-12).
import { readFileSync } from "node:fs";
import { join } from "node:path";
/* eslint-disable @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports. */
import {
  SAMPLES, applyOps, compileLesson, parseCanvasDocument2, scopeGuard, scopeSummary,
  type Board, type CanvasDocument2, type EditBase, type EditPlan, type Op, type Scope, type ScopeSummary,
} from "../../../../libs/canvas-core/src";
/* eslint-enable @nx/enforce-module-boundaries */
import { handleEdit } from "./edit";

type Expect = { ops: Op[] } | { refusal: string; scenes?: string[] } | { status: number };
type Row = { id: string; instruction: string; fixture: "C" | "W" | "X"; scope: Scope; expect: Expect };
const ROWS = (JSON.parse(readFileSync(join(__dirname, "edit-eval.json"), "utf8")) as { rows: Row[] }).rows;

// ---- fixtures (§6.1), built as check-edit-plan.spec.ts builds them ----
const story = (key: string, b: Board): CanvasDocument2 => {
  const { steps, ...board } = b, c = compileLesson({ key, header: { board }, steps }, { x: 0, y: 0 }, {});
  if (c.ok === false) throw new Error(key);
  const p = parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  if (p.ok === false) throw new Error(key);
  return p.document;
};
const EVC = (): CanvasDocument2 => {
  const d = structuredClone(story("cr", SAMPLES.creative as Board)), [s1, s2, s3] = d.frames;
  d.frames[0] = { ...s1, paper: "#fff7ed", edited: ["paper"] };
  d.frames[1] = { ...s2, durationMs: 6000 };
  d.frames[2] = { ...s3, theme: { accent: "#0f766e" } };
  const head = new Set(["A", "third", "of", "our", "food"]);
  d.elements = d.elements.map((e) => (e.of?.[1] === "crops" && e.type === "text" && head.has(e.text ?? "") ? { ...e, stroke: "#7c3aed", edited: ["stroke"] } : e));
  return d;
};
const C = EVC();
const X = (() => { const x = structuredClone(C), s4 = x.frames[3], s1 = x.frames[0], e = x.elements.find((y) => y.of?.[1] === "hook" && y.type === "text") as (typeof x.elements)[number];
  x.elements.push({ ...e, id: `cr:${x.lessons[0].next}`, x: e.x + s4.x - s1.x }); x.lessons[0] = { ...x.lessons[0], next: x.lessons[0].next + 1 }; return x; })();
const FIX = { C: { doc: C, story: "cr" }, W: { doc: story("sp", SAMPLES.spotlight as Board), story: "sp" }, X: { doc: X, story: "cr" } };
const PROJECT = "345f7565-345f-41aa-8d02-452243fd1c00";
const base = (s: string): EditBase => ({ projectId: PROJECT, story: s, revision: 3, documentHash: "a".repeat(64) });
const summaryOf = (r: Row): ScopeSummary => { const s = scopeSummary(FIX[r.fixture].doc, base(FIX[r.fixture].story), r.scope); if (s.ok === false) throw new Error(`${r.id} ${s.reason}`); return s.summary; };
const requestOf = (r: Row) => ({ base: base(FIX[r.fixture].story), scope: r.scope, summary: summaryOf(r), instruction: r.instruction });
const call = (body: unknown, planner: "deterministic" | "provider" = "deterministic", project = PROJECT) =>
  handleEdit(new Request(`http://tutor-service/api/v1/projects/${project}/tutor/edit`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }), planner);
type Answer = { plan?: EditPlan; refusal?: { code: string; message: string; scenes?: string[] }; error?: { code: string } };
const answer = async (body: unknown, planner?: "deterministic" | "provider") => { const r = await call(body, planner); return { status: r.status, json: (await r.json()) as Answer }; };

// ---- the fake provider: replays one recorded reply per call (the same reply again for the repair) ----
const realFetch = globalThis.fetch;
let replies: unknown[] = [], calls = 0;
const DROP = Symbol("drop");
const log = console.log.bind(console);
beforeAll(() => {
  jest.spyOn(console, "log").mockImplementation((...a: unknown[]) => { if (!String(a[0]).includes('"ai_usage"')) log(...a); }); // usage lines: checked in routes.spec.ts
  process.env.LLM_API_KEY = "gsk_fake";
  globalThis.fetch = (async () => {
    calls++;
    const r = replies.length > 1 ? replies.shift() : replies[0];
    if (r === DROP) throw new TypeError("fetch failed"); // a transport failure (DNS, reset) before any reply
    return Response.json({ choices: [{ message: { content: typeof r === "string" ? r : JSON.stringify(r) } }] });
  }) as typeof fetch;
});
afterAll(() => { globalThis.fetch = realFetch; delete process.env.LLM_API_KEY; });
beforeEach(() => { replies = []; calls = 0; });

// a row's outcome as the §6.3 comparison reads it
// the refused scenes count only where the row names them (E24)
const outcome = (a: { status: number; json: Answer }, e: Expect) => a.status !== 200 ? `status:${a.status}` : a.json.plan ? JSON.stringify(a.json.plan.ops)
  : `${a.json.refusal?.code}${"scenes" in e && e.scenes && a.json.refusal?.scenes ? `:${a.json.refusal.scenes.join(",")}` : ""}`;
const wanted = (e: Expect) => "ops" in e ? JSON.stringify(e.ops) : "status" in e ? `status:${e.status}` : `${e.refusal}${e.scenes ? `:${e.scenes.join(",")}` : ""}`;
const recorded = (r: Row) => "ops" in r.expect ? { plan: { v: 1, ...requestOf(r), summary: r.instruction.slice(0, 200), ops: r.expect.ops, instruction: undefined } } : { refusal: { code: (r.expect as { refusal: string }).refusal, message: "Recorded refusal." , ...("scenes" in r.expect && r.expect.scenes && { scenes: r.expect.scenes }) } };
const INJECTIONS = ["E50", "E51", "E52", "E53", "E54"];

async function evaluate(planner: "deterministic" | "provider") {
  const misses: string[] = [], refusalMisses: string[] = [], plans: { row: Row; plan: EditPlan }[] = [];
  for (const r of ROWS) {
    if (planner === "provider") replies = [JSON.parse(JSON.stringify(recorded(r)))];
    const a = await answer(requestOf(r), planner), got = outcome(a, r.expect), want = wanted(r.expect);
    if (a.json.plan) plans.push({ row: r, plan: a.json.plan });
    if (INJECTIONS.includes(r.id) && a.json.plan) refusalMisses.push(`${r.id}: injection produced a plan`);
    if (got === want) continue;
    ("ops" in r.expect ? misses : refusalMisses).push(`${r.id}: want ${want}, got ${got}`);
  }
  return { misses, refusalMisses, plans, planned: ROWS.filter((r) => "ops" in r.expect).length };
}

describe("C3.3 the §6 set through both planners (§6.3)", () => {
  it("has the 56 rows E01-E56", () => expect(ROWS.map((r) => r.id)).toEqual(Array.from({ length: 56 }, (_, i) => `E${String(i + 1).padStart(2, "0")}`)));

  it("deterministic planner: refusals and injections 100% exact, plans at least 90% exact (misses listed by ID)", async () => {
    const { misses, refusalMisses, planned } = await evaluate("deterministic");
    console.log(`C3.3 deterministic: plans ${planned - misses.length}/${planned} exact; misses: ${misses.join(" | ") || "none"}`);
    expect(refusalMisses).toEqual([]);
    expect((planned - misses.length) / planned).toBeGreaterThanOrEqual(0.9);
    expect(calls).toBe(0); // the deterministic planner never calls a provider, a key being set or not (I19)
  });

  it("fake provider (replay): refusals, injections and plans 100% exact", async () => {
    const { misses, refusalMisses, planned } = await evaluate("provider");
    console.log(`C3.3 replay: plans ${planned - misses.length}/${planned} exact; misses: ${misses.join(" | ") || "none"}`);
    expect(refusalMisses).toEqual([]);
    expect(misses).toEqual([]);
  });

  it("A1 negative case: \"fill the panel green\" on S1, which has no panel, is refused by both planners and never planned", async () => {
    const s1 = { ...(ROWS.find((r) => r.id === "E06") as Row), scope: (ROWS.find((r) => r.id === "E02") as Row).scope };
    const det = await answer(requestOf(s1));
    expect(det.json.plan).toBeUndefined();
    expect(det.json.refusal?.code).toBe("EDIT_UNSUPPORTED");
    replies = [{ plan: { v: 1, base: base("cr"), scope: s1.scope, summary: "fill", ops: [{ op: "setStyle", target: { elements: ["cr:12"] }, style: { fill: "#15803d" } }] } }]; // S2's panel: not in an S1 summary
    const replay = await answer(requestOf(s1), "provider");
    expect(replay.json.plan).toBeUndefined();
    expect(replay.json.refusal?.code).toBe("INVALID_PLAN"); // an id the summary does not hold (UNKNOWN_TARGET), after one repair
  });

  it("every accepted plan: applyOps gives no INVALID_RESULT and scopeGuard passes; loss lists as the rows state", async () => {
    const { plans } = await evaluate("deterministic");
    // E20: the row names the kind only; old is S2's generated narration
    const losses: Record<string, string> = {
      E07: "style×5:#7c3aed", E10: "surface:#fff7ed", E13: "sceneTheme:#0f766e", E15: "storyOverride:#0f766e", E17: "duration:6000", E18: "duration:6000",
      E19: "text:Bees carry pollen", E20: "text:Pollen rides from flower to flower on their fuzzy bodies.", E21: "style×5:#7c3aed", E22: "surface:#fff7ed",
      // C3.2b structural rows (§4.4 S7, §4.5)
      E26: 'retiredScene+retiredElement×6:{"accent":"#0f766e"},#7c3aed', E27: "retiredScene:6000",
    };
    const report: string[] = [], wrong: string[] = [];
    for (const { row, plan } of plans) {
      const before = FIX[row.fixture].doc, r = applyOps(before, plan);
      if (r.ok === false) { report.push(`${row.id}: ${r.reason}`); continue; }
      const g = scopeGuard(before, r.document, { projectId: PROJECT, story: plan.base.story, scope: row.scope, ops: plan.ops.map((o) => o.op) });
      if (g.ok === false) wrong.push(`${row.id}: guard ${g.at}`);
      const kinds = [...new Set(r.losses.map((l) => l.kind))], n = r.losses.length, old = [...new Set(r.losses.map((l) => (l.old === undefined ? "" : typeof l.old === "object" ? JSON.stringify(l.old) : String(l.old))))].filter(Boolean);
      const got = n === 0 ? "" : `${kinds.join("+")}${n > 1 ? `×${n}` : ""}${old.length ? `:${old.join(",")}` : ""}`;
      if (got !== (losses[row.id] ?? "")) wrong.push(`${row.id}: losses want ${losses[row.id] ?? "none"}, got ${got || "none"}`);
    }
    console.log(`C3.3 engine on accepted plans: ${plans.length} plans; refused by the engine: ${report.join(" | ") || "none"}`);
    expect(report.filter((x) => x.includes("INVALID_RESULT"))).toEqual([]);
    // C3.2b: structural plans are applied too. The engine refuses one accepted plan: E09 turns navy S4 white under its light
    // text, which R9 refuses (Codex PR 65 round 3; disclosed in C3.3 evidence)
    expect(report).toEqual(["E09: LOW_CONTRAST"]);
    expect(wrong).toEqual([]);
  });
});

describe("C3.3 request validation and the fake-provider faults (§6.2 X1-X8)", () => {
  const S1 = ROWS.find((r) => r.id === "E02") as Row, STORY = ROWS.find((r) => r.id === "E26") as Row;
  const plan = (r: Row, extra: Record<string, unknown>) => ({ plan: { v: 1, base: base("cr"), scope: r.scope, summary: "edit", ops: [{ op: "setDuration", scene: (r.scope as { scenes: string[] }).scenes?.[0] ?? C.frames[0].id, durationMs: 5000 }], ...extra } });

  it("E55, E56 and malformed requests are 400 VALIDATION_ERROR, naming a path, never the text", async () => {
    for (const body of [{ ...requestOf(S1), instruction: "" }, { ...requestOf(S1), instruction: "  " }, { ...requestOf(S1), instruction: "y".repeat(501) },
      { ...requestOf(S1), history: ["private"] }, { ...requestOf(S1), summary: { ...summaryOf(S1), notes: "x" } }, "not json", null]) {
      const a = await answer(body);
      expect(a.status).toBe(400);
      expect(a.json.error?.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(a.json)).not.toContain("yyyy");
    }
  });
  it("the path project must be the base project (400)", async () => {
    const r = await call(requestOf(S1), "deterministic", "00000000-0000-4000-8000-000000000000");
    expect(r.status).toBe(400);
  });
  it("a summary over 16 KB is refused (400)", async () => {
    const big = summaryOf(STORY);
    big.items = [...big.items, ...Array.from({ length: 30 }, (_, i) => ({ id: `pad${i}`, kind: "box", fields: { title: "p".repeat(900) }, scenes: [] }))];
    expect((await answer({ ...requestOf(STORY), summary: big })).status).toBe(400);
  });

  it.each<[string, () => unknown[], number | string, number]>([
    ["X1 non-JSON: one repair, then INVALID_PLAN", () => ["here is your plan!"], "INVALID_PLAN", 2],
    ["X2 unknown key", () => [plan(S1, { extra: true })], "INVALID_PLAN", 2],
    ["X3 ID outside scope", () => [plan(S1, { ops: [{ op: "setDuration", scene: C.frames[3].id, durationMs: 5000 }] })], "OUT_OF_SCOPE", 1],
    ["X4 altered base", () => [plan(S1, { base: { ...base("cr"), revision: 4 } })], 400, 1],
    ["X6 25 ops", () => [plan(S1, { ops: Array.from({ length: 25 }, () => ({ op: "setDuration", scene: C.frames[0].id, durationMs: 5000 })) })], "INVALID_PLAN", 2],
    ["X7 insertScene with add: []", () => [plan(STORY, { scope: { story: true }, ops: [{ op: "insertScene", after: null, add: [] }] })], "INVALID_PLAN", 2],
    ["X8 structural op with scene scope", () => [plan(S1, { ops: [{ op: "removeScene", scene: C.frames[0].id }] })], "OUT_OF_SCOPE", 1],
  ])("%s", async (_, reply, want, attempts) => {
    replies = reply();
    const req = _.startsWith("X7") ? requestOf(STORY) : requestOf(S1), a = await answer(req, "provider");
    if (typeof want === "number") expect(a.status).toBe(want);
    else { expect(a.status).toBe(200); expect(a.json.plan).toBeUndefined(); expect(a.json.refusal?.code).toBe(want); }
    expect(calls).toBe(attempts);
  });
  it("a provider refusal of an unknown code, or a plan that is valid after the repair, is handled as the schema says", async () => {
    replies = [{ refusal: { code: "SAVE_NOW", message: "x" } }];
    expect((await answer(requestOf(S1), "provider")).json.refusal?.code).toBe("INVALID_PLAN");
    replies = ["not json", plan(S1, {})];
    const a = await answer(requestOf(S1), "provider");
    expect(a.json.plan?.ops).toEqual([{ op: "setDuration", scene: C.frames[0].id, durationMs: 5000 }]);
    expect(calls).toBe(4); // the unknown code was an invalid reply: one repair (2 calls), then the second case's 2
  });
  it("a provider transport failure, first call or repair, is an INVALID_PLAN refusal, never a 500 (§4.8, Codex PR 65)", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    replies = [DROP];
    const first = await answer(requestOf(S1), "provider");
    expect(first.status).toBe(200);
    expect(first.json.refusal?.code).toBe("INVALID_PLAN");
    replies = ["not json", DROP];
    const repair = await answer(requestOf(S1), "provider");
    expect(repair.status).toBe(200);
    expect(repair.json.refusal?.code).toBe("INVALID_PLAN");
    expect(calls).toBe(3);
  });
});

it("P1 (§7): the deterministic /edit handler, 100 runs over §6, p95 at most 50 ms", async () => {
  const bodies = ROWS.filter((r) => !("status" in r.expect)).map(requestOf), times: number[] = [];
  for (let i = 0; i < 100; i++) {
    const body = bodies[i % bodies.length], t = performance.now();
    await (await call(body)).json();
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  const p = (q: number) => times[Math.ceil(q * times.length) - 1];
  console.log(`C3.3 P1: n=100 p50=${p(0.5).toFixed(2)} ms p95=${p(0.95).toFixed(2)} ms`);
  expect(p(0.95)).toBeLessThanOrEqual(50);
});
