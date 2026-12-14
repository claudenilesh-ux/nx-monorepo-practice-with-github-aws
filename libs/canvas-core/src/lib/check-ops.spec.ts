// C3.2a: the edit engine and the independent scope guard (03-c3-structured-ai-editing.spec.md revision 3, §4.2, §4.3,
// §4.5, §5 C3.2, §7 P2). Structural ops and their guard rules (C3.2b) are in check-structural.spec.ts.
import assert from "node:assert/strict";
import { BEFORE_AFTER, MOTION, SAMPLES } from "./samples";
import { KAFKA, type Board } from "./board";
import { compileLesson, type Compiled } from "./compile";
import { canonical, parseCanvasDocument2, type CanvasDocument, type CanvasDocument2, type CanvasElement } from "./document";
import { NAMED_COLOURS, parseInstruction, sceneOf, scopeSummary, type Base, type EditPlan, type Op, type Scope, type ScopeSummary } from "./edit-plan";
import { applyOps, lossDigest, type Loss, type OpsResult } from "./ops";
import { scopeGuard, type Authorised } from "./guard";

type Ok = Extract<Compiled, { ok: true }>;
type Done = Extract<OpsResult, { ok: true }>;
const compiled = (key: string, b: Board, x = 0): Ok => { const { steps, ...board } = b, c = compileLesson({ key, header: { board }, steps }, { x, y: 0 }, {}); assert.ok(c.ok, key); return c as Ok; };
const story = (key: string, b: Board): CanvasDocument2 => {
  const c = compiled(key, b), p = parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  assert.ok(p.ok, key);
  return (p as { document: CanvasDocument2 }).document;
};
const HASH = "a".repeat(64);
const base = (s: string): Base => ({ projectId: "p1", story: s, revision: 3, documentHash: HASH });
const STORY: Scope = { story: true };
// EV-C (§6.1)
const EVC = (): CanvasDocument2 => {
  const d = structuredClone(story("cr", SAMPLES.creative as Board)), [s1, s2, s3] = d.frames;
  d.frames[0] = { ...s1, paper: "#fff7ed", edited: ["paper"] };
  d.frames[1] = { ...s2, durationMs: 6000 };
  d.frames[2] = { ...s3, theme: { accent: "#0f766e" } };
  const head = new Set(["A", "third", "of", "our", "food"]);
  d.elements = d.elements.map((e) => (e.of?.[1] === "crops" && e.type === "text" && head.has(e.text ?? "") ? { ...e, stroke: "#7c3aed", edited: ["stroke"] } : e));
  assert.ok(parseCanvasDocument2(d).ok);
  return d;
};
const D = EVC(), B = base("cr"), S = D.frames.map((f) => f.id), FROZEN = JSON.stringify(D);
const json = (v: unknown) => JSON.stringify(canonical(v));
const eq = (a: unknown, b: unknown, m?: string) => assert.equal(JSON.stringify(a), JSON.stringify(b), m); // jest realms: compare as JSON
const sum = (d: CanvasDocument2, b: Base, s: Scope): ScopeSummary => { const r = scopeSummary(d, b, s); assert.ok(r.ok, JSON.stringify(r)); return (r as { summary: ScopeSummary }).summary; };
const one = (n: number): Scope => ({ scenes: [S[n]] });
const plan = (ops: Op[], scope: Scope, b = B): EditPlan => ({ v: 1, base: b, scope, ops, summary: "test" });
const auth = (p: EditPlan): Authorised => ({ projectId: p.base.projectId, story: p.base.story, scope: p.scope, ops: [...new Set(p.ops.map((o) => o.op))] });
const asked = (instruction: string, scope: Scope, d = D): EditPlan => { const r = parseInstruction(instruction, { base: B, scope, summary: sum(d, B, scope) }); assert.ok("plan" in r, `${instruction}: ${JSON.stringify(r)}`); return (r as { plan: EditPlan }).plan; };
const done = (r: OpsResult) => { assert.ok(r.ok, JSON.stringify(r)); return r as Done; };
const guarded = (before: CanvasDocument2, r: Done, p: EditPlan) => eq(scopeGuard(before, r.document, auth(p)), { ok: true }, p.summary);
const OWN = ["hook", "carry", "crops", "drop", "help"];
const role = (n: number, kind: "head" | "kicker" | "panel" | "widget") => (sum(D, B, one(n)).elements ?? []).filter((e) => e.owner === OWN[n] && e.role === kind).map((e) => e.id);
const el = (d: CanvasDocument2, id: string) => d.elements.find((e) => e.id === id) as CanvasElement;
const losses = (r: Done, kind: Loss["kind"]) => r.losses.filter((l) => l.kind === kind);
const run = (p: EditPlan, d = D) => { const r = done(applyOps(d, p)); guarded(d, r, p); return r; };
const refused = (p: EditPlan, reason: string, d: CanvasDocument2 = D) => {
  const before = JSON.stringify(d), r = applyOps(d, p);
  assert.equal(r.ok, false, `${reason} ${JSON.stringify(p.ops).slice(0, 300)}`);
  assert.equal((r as { reason: string }).reason, reason, JSON.stringify(r));
  assert.equal(JSON.stringify(d), before, "D2.4: a refusal leaves the input deep-equal");
  return r as { ok: false; reason: string; at?: string; scenes?: string[] };
};

// ---- the §6.2 plan rows through the engine and the guard: losses exactly as listed ----
test("C3.2a eval rows: engine result, guard, losses (§6.2)", () => {
  const e01 = run(asked("make the heading red", one(1)));
  for (const id of role(1, "head")) { const e = el(e01.document, id); eq([e.stroke, e.edited, e.made], ["#d62828", ["stroke"], el(D, id).made], "R3: edited gains the key, made unchanged"); }
  eq(e01.changed, { scenes: [S[1]], elements: [...role(1, "head")].sort() });
  eq(e01.losses, []);

  const e02 = run(asked("make the heading blue and bold", one(0)));
  for (const id of role(0, "head")) eq([el(e02.document, id).stroke, el(e02.document, id).bold, el(e02.document, id).edited], ["#1d4ed8", true, ["bold", "stroke"]]);
  const e04 = run(asked("make the heading bigger", one(1)));
  eq(el(e04.document, role(1, "head")[0]).size, Math.round((el(D, role(1, "head")[0]).size as number) * 1.25));
  run(asked("use the Serif font for the heading", one(3)));
  run(asked("make the kicker smaller", one(3)));
  eq(el(run(asked("fill the panel green", one(1))).document, role(1, "panel")[0]).fill, "#15803d");

  const e07 = run(asked("make the heading orange", one(2)));
  eq(losses(e07, "style"), role(2, "head").map((id) => ({ kind: "style", target: id, property: "stroke", old: "#7c3aed", proposed: "#ea580c" })), "E07: one loss per head word");
  eq((applyOps(D, asked("change the background to white", one(3))) as { reason: string }).reason, "LOW_CONTRAST", "E09 on a navy scene: its light text would be unreadable on white (R9, Codex PR 65 round 3)");
  eq(run(asked("change the background to white", one(0))).losses, [{ kind: "surface", target: S[0], property: "paper", old: "#fff7ed", proposed: "#ffffff" }]);
  eq(run(asked("give scene 2 a purple accent", one(1))).document.frames[1].theme, { accent: "#7c3aed" });
  eq(run(asked("use the build look for this scene", one(3))).document.frames[3].theme, { look: "build" });
  const e13 = run(asked("remove this scene's own theme", one(2)));
  eq([e13.losses, e13.document.frames[2].theme], [[{ kind: "sceneTheme", target: S[2], property: "accent", old: "#0f766e", proposed: null }], undefined]);
  const e14 = run(asked("make the whole story blue, keep scene overrides", STORY));
  eq([e14.losses, e14.document.frames[2].theme, e14.document.lessons[0].theme], [[], { accent: "#0f766e" }, { accent: "#1d4ed8" }]);
  eq(run(asked("make the whole story blue and replace scene colours", STORY)).losses, [{ kind: "storyOverride", target: S[2], property: "accent", old: "#0f766e", proposed: null }]);
  eq(run(asked("hold scene 4 for 8 seconds", one(3))).document.frames[3].durationMs, 8000);
  eq(run(asked("hold this scene for 3 s", one(1))).losses, [{ kind: "duration", target: S[1], old: 6000, proposed: 3000 }]);
  const e18 = run(asked("use the automatic duration for this scene", one(1)));
  eq([e18.losses, e18.document.frames[1].durationMs], [[{ kind: "duration", target: S[1], old: 6000, proposed: null }], undefined]);

  const e19 = run(asked('change the heading to "Bees move pollen"', one(1)));
  eq(losses(e19, "text"), [{ kind: "text", target: "carry", property: "head", old: "Bees carry pollen", proposed: "Bees move pollen" }]);
  assert.equal((e19.document.lessons[0].items.find((i) => i.type === "scene" && i.id === "carry") as { head: string }).head, "Bees move pollen");
  assert.ok(e19.issued.length > 0 && e19.issued.every((id) => !D.elements.some((e) => e.id === id)), "new words take fresh counter ids");
  const e20 = run(asked('change the narration to "Pollen sticks to their fur."', one(1)));
  eq([e20.losses, e20.document.lessons[0].steps.find((s) => s.items.includes("carry"))?.say], [[{ kind: "text", target: S[1], property: "say", old: "Pollen rides from flower to flower on their fuzzy bodies.", proposed: "Pollen sticks to their fur." }], "Pollen sticks to their fur."]);

  // E21: the generated value is the compiler's, from a fresh compile of the same story
  const fresh = story("cr", SAMPLES.creative as Board), e21 = run(asked("reset this heading to the generated style", one(2)));
  eq(e21.losses, role(2, "head").map((id) => ({ kind: "style", target: id, property: "stroke", old: "#7c3aed", proposed: el(fresh, id).stroke })));
  for (const id of role(2, "head")) eq(el(e21.document, id), el(fresh, id), "reset: the element is exactly as compiled again");
  const e22 = run(asked("reset this scene's background", one(0)));
  eq([e22.losses, e22.document.frames[0]], [[{ kind: "surface", target: S[0], property: "paper", old: "#fff7ed", proposed: null }], fresh.frames[0]]);
  const e32 = run(asked("make the heading red and hold for 5 s", one(3)));
  eq([el(e32.document, role(3, "head")[0]).stroke, e32.document.frames[3].durationMs], ["#d62828", 5000]);
  assert.equal(JSON.stringify(D), FROZEN, "R2: the input is never written");
});

// ---- refusals (R1-R11): each leaves the input deep-equal (D2.4) ----
test("C3.2a refusals: every reason, input untouched", () => {
  const head1 = role(1, "head"), red = (ids: string[]): Op => ({ op: "setStyle", target: { elements: ids }, style: { stroke: "#d62828" } });
  const f1 = structuredClone(D) as unknown as CanvasDocument;
  (f1 as { format: number }).format = 1;
  assert.equal(applyOps(f1, plan([red(head1)], one(1))).ok === false && (applyOps(f1, plan([red(head1)], one(1))) as { reason: string }).reason, "FORMAT_REQUIRED");
  refused(plan([red(head1)], one(1), base("nope")), "UNKNOWN_STORY");
  refused(plan([red(["cr:9999"])], one(1)), "UNKNOWN_TARGET");
  refused(plan([{ op: "setDuration", scene: "zz:1", durationMs: 3000 }], one(1)), "UNKNOWN_TARGET");
  refused(plan([red(head1)], { scenes: ["zz:1"] }), "UNKNOWN_TARGET");
  eq(refused(plan([{ op: "setStyle", target: { elements: role(1, "widget") }, style: { font: "code" } }], one(1)), "UNSUPPORTED_TARGET").at, "ops[0].style.font", "E34: font on the animation");
  refused(plan([{ op: "setStyle", target: { elements: [...head1, ...role(1, "widget")] }, style: { fill: "#15803d" } }], one(1)), "UNSUPPORTED_TARGET"); // never a silent skip
  refused(plan([{ op: "setText", item: "carry", field: "title", text: "x" }], one(1)), "UNSUPPORTED_TARGET");
  refused(plan([{ op: "resetToGenerated", target: { elements: head1 }, keys: ["paper"] }], one(1)), "UNSUPPORTED_TARGET");
  eq(refused(plan([red(role(3, "head"))], one(1)), "OUT_OF_SCOPE").scenes, [S[3]]);
  refused(plan([red(head1)], { scenes: [S[1]], elements: [head1[0]] }), "OUT_OF_SCOPE"); // a selection narrows the scene
  refused(plan([{ op: "setDuration", scene: S[3], durationMs: 3000 }], one(1)), "OUT_OF_SCOPE");
  refused(plan([{ op: "setStoryTheme", theme: { accent: "#1d4ed8" } }], one(1)), "OUT_OF_SCOPE");
  eq(refused(plan([{ op: "setText", item: "carry", field: "head", text: "Bees move pollen" }], one(0)), "SCOPE_WIDENS").scenes, [S[1]], "R5: names the scenes");
  refused(plan([{ op: "setNarration", scene: S[1], text: "x" }], one(0)), "OUT_OF_SCOPE");
  refused(plan([{ op: "setStyle", target: { elements: head1 }, style: { stroke: "#111111" } }], one(1)), "LOW_CONTRAST"); // E33: black on navy
  refused(plan([red(head1), { op: "setStyle", target: { elements: head1 }, style: { stroke: "#1d4ed8" } }], one(1)), "OP_CONFLICT");
  refused(plan([{ op: "setDuration", scene: S[1], durationMs: 3000 }, { op: "setDuration", scene: S[1], durationMs: 4000 }], one(1)), "OP_CONFLICT");
  refused(plan([{ op: "setDuration", scene: S[1], durationMs: 6000 }], one(1)), "NO_CHANGE");
  refused(plan([red(head1), red(head1)].slice(0, 1).concat([{ op: "resetToGenerated", target: { elements: head1 }, keys: ["stroke"] }]), one(1)), "OP_CONFLICT"); // set then reset the same key
  const reel = story("codereel", SAMPLES.codereel as Board); // 12 scenes: 12 x 120 s is over the 600 s cap (EV-C's 5 scenes cannot be)
  refused(plan(reel.frames.map((f): Op => ({ op: "setDuration", scene: f.id, durationMs: 120_000 })), STORY, base("codereel")), "STORY_TOO_LONG", reel);
  refused(plan([{ op: "removeScene", scene: S[2] }], one(2)), "OUT_OF_SCOPE"); // §4.4 S2 (the structural cases are in check-structural.spec.ts)
  assert.equal(JSON.stringify(D), FROZEN);
});

// ---- rules ----
test("C3.2a R3 per-type keys, opacity scale, learner elements, R12 determinism", () => {
  const head = role(1, "head"), p = plan([{ op: "setStyle", target: { elements: head }, style: { opacity: 0.5 } }], one(1)), r = run(p);
  eq(el(r.document, head[0]).opacity, 50, "the plan's 0.1..1 is stored 0-100");
  assert.equal(json(applyOps(D, p)), json(r), "R12: the same plan gives the same bytes");
  // a learner's own element on the scene (no `of`): styled, never given `edited`
  const mine = structuredClone(D), f = mine.frames[1], src = el(mine, head[0]);
  mine.elements.push({ ...src, id: "mine1", of: undefined, made: undefined, edited: undefined, x: f.x + 10, y: f.y + 10 } as CanvasElement);
  const own = done(applyOps(mine, plan([{ op: "setStyle", target: { scene: S[1] }, style: { opacity: 0.5 } }], one(1))));
  assert.ok(!("edited" in el(own.document, "mine1")) || el(own.document, "mine1").edited === undefined);
  assert.equal(el(own.document, "mine1").opacity, 50);
});
test("C3.2a R7 reset restores compiled values and only the released keys", () => {
  const d = structuredClone(D), w = role(2, "head")[0], fresh = story("cr", SAMPLES.creative as Board);
  d.elements = d.elements.map((e) => (e.id === w ? { ...e, x: e.x + 4, size: 99, edited: ["size", "stroke", "x"] } : e)); // a moved and resized word
  const r = run(plan([{ op: "resetToGenerated", target: { elements: [w] }, keys: ["size"] }], one(2)), d);
  eq([el(r.document, w).size, el(r.document, w).stroke, el(r.document, w).x, el(r.document, w).edited], [el(fresh, w).size, "#7c3aed", el(d, w).x, ["stroke", "x"]], "size back, stroke and the move kept");
  refused(plan([{ op: "resetToGenerated", target: { elements: [role(3, "head")[0]] } }], one(3)), "NO_CHANGE"); // nothing edited
});
test("C3.2a losses: retired edited elements, text, digest stable under key order", async () => {
  const r = run(plan([{ op: "setText", item: "crops", field: "head", text: "Half our food" }], one(2)));
  const gone = r.retired.filter((id) => el(D, id)?.edited);
  assert.ok(gone.length > 0);
  eq(losses(r, "retiredElement"), gone.map((id) => ({ kind: "retiredElement", target: id, property: "stroke", old: "#7c3aed" })));
  eq(losses(r, "text"), [{ kind: "text", target: "crops", property: "head", old: "A third of our food", proposed: "Half our food" }]);
  for (const id of r.retired) assert.ok(!r.document.elements.some((e) => e.id === id) && !r.issued.includes(id), "retired ids are not reissued");
  const a = await lossDigest(r.losses), b = await lossDigest(r.losses.map((l) => Object.fromEntries(Object.entries(l).reverse()) as Loss));
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, b);
  assert.notEqual(a, await lossDigest(r.losses.slice(1)));
});

// ---- the guard against faulty engines (D2.2): every mutation is caught ----
const TWO = (() => { // EV-C plus a second story (another lesson), drawn to the right
  const s = compiled("sp", SAMPLES.spotlight as Board, 20_000), d = structuredClone(D);
  d.elements.push(...s.elements); d.frames.push(...s.frames); d.lessons.push(s.lesson);
  assert.ok(parseCanvasDocument2(d).ok);
  return d;
})();
test("C3.2a guard: at least 12 faulty engines are caught; the correct one passes", () => {
  const head = role(1, "head"), p = plan([{ op: "setStyle", target: { elements: head }, style: { stroke: "#d62828" } }], one(1)), good = done(applyOps(TWO, p));
  guarded(TWO, good, p);
  const footer = TWO.elements.find((e) => e.of?.[0] === "cr" && e.of[1] === "footer") as CanvasElement, s4 = role(3, "head")[0], sp = TWO.elements.find((e) => e.of?.[0] === "sp") as CanvasElement;
  const step = (k: string) => TWO.lessons[0].steps.findIndex((s) => s.items.includes(k));
  const mutate = (f: (d: CanvasDocument2) => void, a: Authorised = auth(p)) => { const d = structuredClone(good.document); f(d); return scopeGuard(TWO, d, a); };
  const set = (d: CanvasDocument2, id: string, kv: Partial<CanvasElement>) => { d.elements = d.elements.map((e) => (e.id === id ? { ...e, ...kv } : e)); };
  const faults: [string, (d: CanvasDocument2) => void, Authorised?][] = [
    ["extra colour change out of scope", (d) => set(d, s4, { stroke: "#d62828" })],
    ["a change to another story", (d) => set(d, sp.id, { stroke: "#d62828" })],
    ["a header retitle", (d) => { d.lessons[0] = { ...d.lessons[0], header: { ...(d.lessons[0].header as object), title: "Retitled" } }; }],
    ["a step say outside the scope", (d) => { d.lessons[0].steps[step("drop")].say = "Changed."; }],
    ["a misreported change (another scene's duration)", (d) => { d.frames[3] = { ...d.frames[3], durationMs: 9000 }; }],
    ["a widened element list", (d) => set(d, head[1], { stroke: "#d62828" }), { ...auth(p), scope: { scenes: [S[1]], elements: [head[0]] } }],
    ["a geometry change under a style op", (d) => set(d, head[0], { y: el(d, head[0]).y + 5 })],
    ["the story theme under a scene scope", (d) => { d.lessons[0] = { ...d.lessons[0], theme: { accent: "#d62828" } }; }],
    ["the footer changed without relocation", (d) => set(d, footer.id, { text: "Changed" })],
    ["a reissued id (owner changed)", (d) => set(d, head[0], { of: ["cr", "drop"] })],
    ["a style change not recorded in edited", (d) => set(d, head[0], { edited: undefined })],
    ["a changed frame title", (d) => { d.frames[1] = { ...d.frames[1], title: "Other" }; }],
    ["an element issued under a style op", (d) => { d.elements.push({ ...el(d, head[0]), id: `cr:${d.lessons[0].next}` }); d.lessons[0] = { ...d.lessons[0], next: d.lessons[0].next + 1 }; }],
    ["an element retired under a style op", (d) => { d.elements = d.elements.filter((e) => e.id !== role(1, "panel")[0]); }],
    ["a frame moved", (d) => { d.frames[1] = { ...d.frames[1], x: d.frames[1].x + 1 }; }],
    ["a frame surface without a surface op", (d) => { d.frames[1] = { ...d.frames[1], paper: "#ffffff", edited: ["paper"] }; }],
    ["a learner's element elsewhere", (d) => { d.elements.push({ ...el(d, s4), id: "learner1", of: undefined, made: undefined, edited: undefined }); }],
  ];
  // a removed `edited` key without a loss: S3's words carry a user stroke; a bold op that also drops it
  const p3 = plan([{ op: "setStyle", target: { elements: role(2, "head") }, style: { bold: true } }], one(2)), good3 = done(applyOps(TWO, p3));
  guarded(TWO, good3, p3);
  const dropped = structuredClone(good3.document), w = role(2, "head")[0];
  dropped.elements = dropped.elements.map((e) => (e.id === w ? { ...e, edited: ["bold"] } : e));
  faults.push(["a removed edited key without a loss", () => undefined]);
  assert.ok(faults.length >= 12);
  for (const [name, f, a] of faults) {
    const g = name === "a removed edited key without a loss" ? scopeGuard(TWO, dropped, auth(p3)) : mutate(f, a);
    assert.equal(g.ok, false, `not caught: ${name}`); assert.equal((g as { reason: string }).reason, "SCOPE_WIDENS");
  }
  console.log(`C3.2a guard: ${faults.length} faulty engines, all caught`);
});

// ---- property matrix: every sample story x every scene x each property op; non-target bytes identical ----
const BOARDS: [string, Board][] = [...(Object.entries(SAMPLES) as [string, Board][]), ["motion", MOTION], ["rag", BEFORE_AFTER], ["kafka", KAFKA]];
test("C3.2a property matrix: guard passes and everything outside the scene is byte-identical", () => {
  let runs = 0;
  for (const [k, b] of BOARDS) {
    const d = story(k, b), frames = d.frames;
    for (const f of frames) {
      const scope: Scope = { scenes: [f.id] }, els = d.elements.filter((e) => !e.of?.[2] && sceneOf(e, frames) === f.id);
      const text = els.filter((e) => e.type === "text"), shapes = els.filter((e) => ["rect", "ellipse", "diamond", "note"].includes(e.type));
      const ops: Op[] = [
        { op: "setSceneSurface", scene: f.id, surface: { paper: f.paper === "#fefefe" ? "#fdfdfd" : "#fefefe" } },
        { op: "setDuration", scene: f.id, durationMs: f.durationMs === 7000 ? 8000 : 7000 },
        ...(els.length ? [{ op: "setStyle", target: { elements: els.map((e) => e.id) }, style: { opacity: 0.6 } } as Op] : []),
        ...(text.length ? [{ op: "setStyle", target: { elements: text.map((e) => e.id) }, style: { size: 31, bold: true } } as Op] : []),
        ...(shapes.length ? [{ op: "setStyle", target: { elements: shapes.map((e) => e.id) }, style: { fill: "#facc15" } } as Op] : []),
      ];
      for (const op of ops) {
        const p = plan([op], scope, base(k)), r = applyOps(d, p);
        if ("reason" in r) { assert.ok(r.reason === "NO_CHANGE" || (r.reason === "LOW_CONTRAST" && op.op === "setSceneSurface"), `${k} ${f.id} ${op.op}: ${JSON.stringify(r)}`); continue; } // R9: light ink on a dark paper
        guarded(d, r, p);
        const out = (x: CanvasDocument2) => json([x.elements.filter((e) => sceneOf(e, frames) !== f.id), x.frames.filter((g) => g.id !== f.id), x.lessons]);
        assert.equal(out(r.document), out(d), `${k} ${f.id} ${op.op}: bytes outside the scene`);
        // and the reset of what it just set returns the scene to its compiled state where the op was a style one
        if (op.op === "setStyle") { const back = done(applyOps(r.document, plan([{ op: "resetToGenerated", target: { scene: f.id } }], scope, base(k)))); guarded(r.document, back, plan([{ op: "resetToGenerated", target: { scene: f.id } }], scope, base(k))); assert.equal(json(back.document.elements), json(d.elements), `${k} ${f.id}: reset`); }
        runs++;
      }
    }
  }
  console.log(`C3.2a property matrix: ${runs} engine+guard runs over ${BOARDS.length} stories`);
  assert.ok(runs > 100);
});

// ---- 1 000 seeded random plan sequences (in-test LCG): no id reuse, deterministic bytes, the guard always passes ----
test("C3.2a 1000 seeded random plan sequences", () => {
  let seed = 20261214;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const pick = <T>(xs: readonly T[]) => xs[rnd(xs.length)];
  const colours = Object.values(NAMED_COLOURS), light = ["#ffffff", "#fff7ed", "#f0fdf4", "#fefce8"];
  const tally = new Map<string, number>();
  for (let n = 0; n < 1000; n++) {
    let d = D;
    const seen = new Set([...D.elements.map((e) => e.id), ...D.frames.map((f) => f.id)]);
    for (let k = 0; k < 2; k++) {
      const i = rnd(5), scene = S[i], wide = rnd(6) === 0, scope: Scope = wide ? STORY : { scenes: [scene] }, frames = d.frames;
      const els = d.elements.filter((e) => e.of?.[0] === "cr" && !e.of[2] && sceneOf(e, frames) === scene), texts = els.filter((e) => e.type === "text");
      const kind = rnd(10);
      const op: Op = kind < 3 ? { op: "setStyle", target: { elements: [pick(texts).id] }, style: rnd(2) ? { stroke: pick(colours) } : { size: 20 + rnd(60) } }
        : kind === 3 ? { op: "setStyle", target: { elements: [pick(els).id] }, style: { opacity: (1 + rnd(10)) / 10 } }
        : kind === 4 ? { op: "setSceneSurface", scene, surface: { paper: pick(light) } }
        : kind === 5 ? { op: "setDuration", scene, durationMs: rnd(3) ? 1000 * (1 + rnd(20)) : null }
        : kind === 6 ? { op: "resetToGenerated", target: rnd(2) ? { scene } : { elements: [pick(texts).id] } }
        : kind === 7 ? { op: "setNarration", scene, text: `Line ${rnd(1000)} about bees.` }
        : kind === 8 ? { op: "setText", item: OWN[i], field: rnd(2) ? "head" : "kicker", text: `${pick(["Bees", "Pollen", "Flowers"])} ${pick(["matter", "travel", "help us"])}` }
        : { op: "setSceneTheme", scene, theme: rnd(4) ? { accent: pick(colours) } : null };
      const p = plan([op], scope), before = JSON.stringify(d), r = applyOps(d, p);
      assert.equal(JSON.stringify(d), before, "R2");
      const key = "reason" in r ? r.reason : "ok";
      tally.set(key, (tally.get(key) ?? 0) + 1);
      if ("reason" in r) { assert.ok(["NO_CHANGE", "LOW_CONTRAST"].includes(r.reason), `${n}.${k} ${JSON.stringify(op)}: ${JSON.stringify(r)}`); continue; }
      assert.equal(json(applyOps(d, p)), json(r), "deterministic bytes");
      guarded(d, r, p);
      for (const id of r.issued) { assert.ok(!seen.has(id), `D2.3 id reused: ${id}`); seen.add(id); }
      d = r.document;
    }
  }
  console.log(`C3.2a random sequences: ${JSON.stringify([...tally])}`);
  assert.ok((tally.get("ok") ?? 0) > 1000);
});

// ---- P2 (§7): applyOps + scopeGuard, 100 runs each ----
const FORTY = (): CanvasDocument2 => { // a 40-scene creative story by direct construction: the builder draws at most 12 steps and a
  // story holds at most 24 steps and 40 items, so 20 steps of two scene items each and no footer
  const c = compiled("big", { ...(SAMPLES.creative as Board), steps: (SAMPLES.creative as Board).steps.slice(0, 5) }), five = c.frames, pitch = five[1].x - five[0].x;
  const elements: CanvasElement[] = [], frames = [], items = [], steps: { say: string; items: string[]; show: string[] }[] = [];
  let next = 0;
  const idOf = new Map<string, string>();
  for (let r = 0; r < 8; r++) for (const [k, f] of five.entries()) {
    const owner = (c.lesson.items.filter((i) => i.type === "scene")[k] as { id: string }).id, me = `${owner}${r}`, frame = `big:${next++}`;
    frames.push({ ...f, id: frame, x: f.x + r * 5 * pitch });
    items.push({ ...(c.lesson.items.find((i) => i.type === "scene" && i.id === owner) as object), id: me });
    const mine = c.elements.filter((e) => sceneOf(e, five) === f.id && e.of?.[1] !== "footer");
    for (const e of mine) { const id = `big:${next++}`; idOf.set(`${r}|${e.id}`, id); }
    for (const e of mine) {
      const o = e.of as [string, string], to = o[1] === owner ? me : `scene:${frame}`;
      elements.push({ ...e, id: idOf.get(`${r}|${e.id}`) as string, x: e.x + r * 5 * pitch, of: [o[0], to], ...(e.group && { group: `big:${to}` }), ...(e.start && { start: idOf.get(`${r}|${e.start}`) }), ...(e.end && { end: idOf.get(`${r}|${e.end}`) }) } as CanvasElement);
    }
    const show = mine.filter((e) => e.of?.[1] === owner).map((e) => idOf.get(`${r}|${e.id}`) as string);
    if (k % 2) { const s = steps[steps.length - 1]; s.items.push(me); s.show.push(...show); } else steps.push({ say: `Scenes ${r}.${k}.`, items: [me], show });
  }
  for (const e of elements) delete e.made;
  const d = { format: 2 as const, elements, frames, lessons: [{ ...c.lesson, items, intro: [], steps, pictures: [], next }] } as CanvasDocument2, p = parseCanvasDocument2(d);
  assert.ok(p.ok, JSON.stringify(p));
  return (p as { document: CanvasDocument2 }).document;
};
// The §7 thresholds are judged in the C3.2a evidence from these numbers (a missed one is recorded as FAIL, not hidden);
// the test itself only guards against a gross regression on a loaded machine
test("C3.2a P2: applyOps + scopeGuard, 100 runs each (§7: largest sample p95 ≤ 50 ms; 40 scenes ≤ 150 ms)", () => {
  const measure = (d: CanvasDocument2, key: string, withDuration: boolean) => {
    const f = d.frames[Math.floor(d.frames.length / 2)], els = d.elements.filter((e) => e.of?.[0] === key && !e.of[2] && sceneOf(e, d.frames) === f.id);
    const ops: Op[] = [{ op: "setStyle", target: { elements: els.map((e) => e.id) }, style: { opacity: 0.7 } }, ...(withDuration ? [{ op: "setDuration", scene: f.id, durationMs: 4000 } as Op] : [])];
    const p = plan(ops, { scenes: [f.id] }, base(key)), ms: number[] = [];
    for (let i = 0; i < 100; i++) { const t = performance.now(), r = done(applyOps(d, p)); assert.ok(scopeGuard(d, r.document, auth(p)).ok); ms.push(performance.now() - t); }
    ms.sort((a, b) => a - b);
    return { n: 100, p50: +ms[49].toFixed(1), p95: +ms[94].toFixed(1) };
  };
  const reel = story("codereel", SAMPLES.codereel as Board), forty = FORTY();
  assert.equal(forty.frames.length, 40);
  const out = { largestStyle: measure(reel, "codereel", false), largestStyleDuration: measure(reel, "codereel", true), fortyStyle: measure(forty, "big", false), fortyStyleDuration: measure(forty, "big", true) };
  console.log(`C3.2a P2 (largest = codereel, 12 scenes, ${reel.elements.length} elements; forty = 40 scenes, ${forty.elements.length} elements) ${JSON.stringify(out)}`);
  for (const v of Object.values(out)) assert.ok(v.p95 < 1000);
});
