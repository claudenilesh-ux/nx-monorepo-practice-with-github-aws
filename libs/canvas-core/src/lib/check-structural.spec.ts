// C3.2b: structural ops (03-c3-structured-ai-editing.spec.md revision 3, §4.4 S1-S9, §2.4 V1-V10, §5 C3.2). Insert,
// remove and move at the first, middle and last positions: the permitted effects of S4-S6 are exact and any other byte
// difference fails; the independent guard passes them and catches structural faults.
import assert from "node:assert/strict";
import { SAMPLES } from "./samples";
import type { Board } from "./board";
import { compileLesson, recompileLesson2, scriptOf, type Compiled } from "./compile";
import { canonical, parseCanvasDocument2, SCENE_OWNER, type CanvasDocument2, type CanvasElement } from "./document";
import { sceneOf, scopeSummary, type Base, type EditPlan, type Op, type Scope } from "./edit-plan";
import { applyOps, type OpsResult } from "./ops";
import { scopeGuard, type Authorised } from "./guard";
import { filmOf, STORY_MAX_SECONDS } from "./timeline";

type Ok = Extract<Compiled, { ok: true }>;
type Done = Extract<OpsResult, { ok: true }>;
type Rec = Record<string, unknown>;
const story = (key: string, b: Board): CanvasDocument2 => {
  const { steps, ...board } = b, c = compileLesson({ key, header: { board }, steps }, { x: 0, y: 0 }, {}) as Ok;
  assert.ok(c.ok, key);
  const p = parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  assert.ok(p.ok, key);
  return (p as { document: CanvasDocument2 }).document;
};
const B: Base = { projectId: "p1", story: "cr", revision: 3, documentHash: "a".repeat(64) };
const STORY: Scope = { story: true };
// EV-C (§6.1): a user paper on S1, a duration on S2, a theme on S3, user head strokes on S3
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
const D = EVC(), S = D.frames.map((f) => f.id), OWN = ["hook", "carry", "crops", "drop", "help"], PITCH = D.frames[1].x - D.frames[0].x;
const json = (v: unknown) => JSON.stringify(canonical(v));
const same = (a: unknown, b: unknown) => json(a) === json(b);
const eq = (a: unknown, b: unknown, m?: string) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const plan = (ops: Op[], scope: Scope = STORY): EditPlan => ({ v: 1, base: B, scope, ops, summary: "test" });
const auth = (p: EditPlan): Authorised => ({ projectId: "p1", story: "cr", scope: p.scope, ops: [...new Set(p.ops.map((o) => o.op))] });
const INSERT = { say: "Pollen hitches a ride.", scene: { kicker: "Next", head: "Then pollen travels", green: "pollen", bg: "navy" as const } };
const run = (p: EditPlan, d = D): Done => {
  const frozen = JSON.stringify(d), r = applyOps(d, p);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(JSON.stringify(d), frozen, "R2: the input is never written");
  eq(scopeGuard(d, (r as Done).document, auth(p)), { ok: true }, `guard ${JSON.stringify(p.ops)}`);
  return r as Done;
};
const refused = (p: EditPlan, reason: string, d = D) => {
  const frozen = JSON.stringify(d), r = applyOps(d, p);
  assert.equal(r.ok, false, `${reason}: ${JSON.stringify(p.ops)}`);
  assert.equal((r as { reason: string }).reason, reason, JSON.stringify(r));
  assert.equal(JSON.stringify(d), frozen, "D2.4: a refusal leaves the input deep-equal");
  return r as { reason: string; scenes?: string[] };
};
const owner = (e: CanvasElement) => (e.of as [string, string])[1];
const els = (d: CanvasDocument2, o: string) => d.elements.filter((e) => e.of?.[0] === "cr" && owner(e) === o);
const frameOf = (d: CanvasDocument2, id: string) => d.frames.find((f) => f.id === id);
// the keys whose values differ (a key missing on one side counts)
const diff = (a: object, b: object) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same((a as Rec)[k], (b as Rec)[k]));

/**
 * The exact permitted effects of S4-S6: `order` is the scene order after the op (ids; null for the new scene). Every
 * kept frame changes only `x`, to its new position; every kept element of the story changes only `x` (by its frame's
 * shift, or the footer's move to the new last frame) and `made`; everything else is byte-identical.
 */
function exact(before: CanvasDocument2, r: Done, order: (string | null)[]) {
  const after = r.document, f1 = after.frames.filter((f) => f.lesson === "cr");
  assert.equal(f1.length, order.length, "frame count");
  const x0 = before.frames[0].x, last0 = before.frames[before.frames.length - 1].id, last1 = f1[f1.length - 1].id;
  order.forEach((id, i) => {
    if (id === null) { assert.ok(!before.frames.some((f) => f.id === f1[i].id), "a fresh frame id"); return; }
    assert.equal(f1[i].id, id, `frame ${i}`);
    const a = frameOf(before, id) as Rec, b = f1[i] as Rec;
    assert.equal(b.x, x0 + i * PITCH, `frame ${id} x`);
    eq(diff(a, b).filter((k) => k !== "x"), [], `frame ${id}: only x`);
  });
  const now = new Map(after.elements.map((e) => [e.id, e])), fresh = new Set(r.issued);
  for (const e of before.elements) {
    const n = now.get(e.id);
    if (!n) { assert.ok(r.retired.includes(e.id), `${e.id} gone but not retired`); continue; }
    const s0 = sceneOf(e, before.frames) as string, s1 = owner(e) === "footer" ? (s0 === last0 ? last1 : s0) : s0;
    const dx = (frameOf(after, s1)?.x ?? NaN) - (frameOf(before, s0)?.x ?? NaN);
    eq(diff(e, n).filter((k) => k !== "x" && k !== "made" && !(s1 !== s0 && (k === "seed" || (k === "stroke" && !e.edited)))), [], `${e.id} (${owner(e)}): only x and made (a relocated footer is drawn for its new stage)`);
    assert.ok(Math.abs(n.x - e.x - dx) < 1e-6, `${e.id} (${owner(e)}) moves with its frame: ${n.x - e.x} vs ${dx}`);
    assert.equal(sceneOf(n, after.frames), s1, `${e.id} (${owner(e)}) scene`);
  }
  for (const n of after.elements) if (!before.elements.some((e) => e.id === n.id)) assert.ok(fresh.has(n.id), `${n.id} new but not issued`);
}

test("C3.2b V1/V2 (§2.4): an empty step makes no frame; one scene item makes one", () => {
  const src = scriptOf(D, "cr");
  assert.ok(src);
  const { key: _k, ...s } = src as NonNullable<typeof src>;
  const empty = structuredClone(s), one = structuredClone(s);
  empty.steps.splice(1, 0, { say: "x", add: [] } as never);
  one.steps.splice(1, 0, { say: "x", add: [{ id: "extra", type: "scene", at: 0, kicker: "k", head: "h" }] } as never);
  const c = (src2: typeof s) => compileLesson({ key: "cr", ...src2 }, { x: 0, y: 0 }) as Ok;
  assert.equal(c(empty).frames.length, 5);
  assert.equal(c(one).frames.length, 6);
});

test("C3.2b V3/V8 (§2.4): the compiler refuses a shift whose shifted owners are not targeted (S3: the engine derives them)", () => {
  const src = structuredClone(scriptOf(D, "cr") as NonNullable<ReturnType<typeof scriptOf>>), { key: _k, ...s } = src;
  s.steps.splice(1, 0, { say: "x", add: [{ id: "extra", type: "scene", at: 0, kicker: "k", head: "h" }] } as never);
  const r = recompileLesson2(D, "cr", s, ["extra"], { scenes: [S[0], null, ...S.slice(1)], scope: S });
  eq([r.ok, (r as { reason?: string }).reason, (r as { at?: string }).at], [false, "SCENE_MEMBERSHIP_CHANGED", "carry"]);
});

test("C3.2b insertScene first, middle (V4) and last (V5): exact permitted effects, user edits kept, footer follows the end", () => {
  for (const [after, p] of [[null, 0], [S[0], 1], [S[2], 3], [S[4], 5]] as const) {
    const r = run(plan([{ op: "insertScene", after, step: INSERT }]));
    const order: (string | null)[] = [...S];
    order.splice(p, 0, null);
    exact(D, r, order);
    const fresh = r.document.frames[p];
    assert.equal(fresh.id, `cr:${D.lessons[0].next}`, "V4: the new frame takes the counter");
    assert.ok(r.issued.includes(fresh.id));
    eq(r.retired, [], "nothing retired");
    eq(r.losses, [], "nothing lost");
    // V4: a user-edited stroke survives the shift
    for (const e of els(D, "crops").filter((x) => x.edited)) eq([el(r, e.id).stroke, el(r, e.id).edited], [e.stroke, e.edited]);
    const footer = els(r.document, "footer"), last = r.document.frames[r.document.frames.length - 1].id;
    assert.ok(footer.every((e) => sceneOf(e, r.document.frames) === last), "the footer stays in the last frame");
    eq(r.relocated, p === S.length ? ["footer"] : [], "S7: relocation reported only when the footer changes frame");
    const item = r.document.lessons[0].items.find((i) => i.type === "scene" && i.head === INSERT.scene.head);
    assert.ok(item && "id" in item && els(r.document, item.id).length, "S4: one new scene item, drawn");
    assert.ok(els(r.document, item.id).every((e) => sceneOf(e, r.document.frames) === fresh.id), "drawn in the new frame");
  }
});

test("C3.2b removeScene first, middle (V7) and last (V6): exact permitted effects and S7 losses", () => {
  for (const p of [0, 2, 4]) {
    const r = run(plan([{ op: "removeScene", scene: S[p] }]));
    exact(D, r, S.filter((_, i) => i !== p));
    const gone = els(D, OWN[p]).map((e) => e.id), furniture = D.elements.filter((e) => owner(e) === `${SCENE_OWNER}${S[p]}`).map((e) => e.id);
    for (const id of [...gone, ...furniture, S[p]]) assert.ok(r.retired.includes(id), `${id} retired`);
    eq(r.issued, [], "nothing issued");
    eq(r.relocated, p === 4 ? ["footer"] : [], "V6: the footer relocates into the new last frame");
    const want = p === 0 ? [{ kind: "retiredScene", target: S[0], property: "paper", old: "#fff7ed" }]
      : p === 2 ? [{ kind: "retiredScene", target: S[2], property: "theme", old: { accent: "#0f766e" } }, ...els(D, "crops").filter((e) => e.edited).map((e) => ({ kind: "retiredElement", target: e.id, property: "stroke", old: "#7c3aed" }))]
      : [];
    eq(canonical(r.losses), canonical(want), `S7 losses, scene ${p + 1}`);
  }
  const r2 = run(plan([{ op: "removeScene", scene: S[1] }]));
  eq(r2.losses, [{ kind: "retiredScene", target: S[1], property: "durationMs", old: 6000 }], "V7: the removed duration is reported (F5)");
});

test("C3.2b moveScene first→middle (V8), middle→first, last→first: frames outside the range byte-identical", () => {
  const cases: [string, string | null, string[]][] = [
    [S[0], S[3], [S[1], S[2], S[0], S[3], S[4]]], // V8: S1 after S3
    [S[2], S[0], [S[2], S[0], S[1], S[3], S[4]]],
    [S[4], S[0], [S[4], S[0], S[1], S[2], S[3]]], // the last scene moves: the footer relocates
    [S[0], null, [S[1], S[2], S[3], S[4], S[0]]],
  ];
  for (const [scene, before, order] of cases) {
    const r = run(plan([{ op: "moveScene", scene, before }]));
    exact(D, r, order);
    eq([r.issued, r.retired, r.losses], [[], [], []], `${scene} before ${before}`);
    eq(r.relocated, order[4] !== S[4] ? ["footer"] : [], "S6: the footer stays in the last frame and is reported when it relocates");
    // the steps follow the scenes: scene i is told by step i
    const l = r.document.lessons[0], content = l.steps.filter((s) => !s.items.every((o) => o === "footer"));
    eq(content.map((s) => s.items[0]), order.map((id) => OWN[S.indexOf(id)]));
  }
});

test("C3.2b refusals: S2 scope, LAST_SCENE (V9), whiteboard (S8), SHARED_OWNER, unknown targets", () => {
  const r = refused(plan([{ op: "moveScene", scene: S[0], before: S[3] }], { scenes: [S[0]] }), "OUT_OF_SCOPE");
  eq(r.scenes, S.slice(0, 4), "S2: names the scenes whose frame or owners would change (V8: S1-S3 and the anchor)");
  eq(refused(plan([{ op: "removeScene", scene: S[1] }], { scenes: [S[1]] }), "OUT_OF_SCOPE").scenes, S.slice(1));
  eq(refused(plan([{ op: "insertScene", after: S[4], step: INSERT }], { scenes: [S[4]] }), "OUT_OF_SCOPE").scenes, [S[4]]);
  // V9: removing every content scene
  refused(plan(S.map((scene) => ({ op: "removeScene", scene }) as Op)), "LAST_SCENE");
  // S8: a whiteboard story
  const w = story("sp", SAMPLES.spotlight as Board), wb = w.frames.map((f) => f.id);
  refused({ ...plan([{ op: "moveScene", scene: wb[1] ?? wb[0], before: wb[0] }]), base: { ...B, story: "sp" } }, "STRUCTURE_UNSUPPORTED", w);
  // SHARED_OWNER: a synthetic two-frame owner (the creative grammar cannot produce one), built by direct construction
  const shared = structuredClone(D), carry = shared.elements.find((e) => owner(e) === "carry" && e.type === "text") as CanvasElement;
  shared.elements.push({ ...carry, id: "cr:999", x: carry.x + PITCH * 2 });
  shared.lessons[0].next = 1000;
  assert.ok(parseCanvasDocument2(shared).ok);
  refused(plan([{ op: "moveScene", scene: S[0], before: null }]), "SHARED_OWNER", shared);
  refused(plan([{ op: "removeScene", scene: "cr:999" }]), "UNKNOWN_TARGET");
  refused(plan([{ op: "moveScene", scene: S[1], before: S[1] }]), "UNKNOWN_TARGET");
});

test("C3.2b V10 and sequences: a move and its reverse is the same story; two structural ops in one plan", () => {
  const there = run(plan([{ op: "moveScene", scene: S[0], before: S[3] }]));
  const back = applyOps(there.document, plan([{ op: "moveScene", scene: S[0], before: S[1] }]));
  assert.ok(back.ok, JSON.stringify(back));
  eq(json((back as Done).document.frames), json(D.frames), "frames restored");
  eq(json((back as Done).document.elements.map(({ made: _m, ...e }) => e)), json(D.elements.map(({ made: _m, ...e }) => e)), "elements restored");
  const two = run(plan([{ op: "insertScene", after: S[1], step: INSERT }, { op: "removeScene", scene: S[3] }]));
  assert.equal(two.document.frames.length, 5);
  assert.ok(two.retired.includes(S[3]));
  assert.ok(new Set([...two.issued]).size === two.issued.length && !two.issued.some((id) => D.elements.some((e) => e.id === id) || D.frames.some((f) => f.id === id)), "no id reuse");
  assert.ok(scopeSummary(two.document, B, STORY).ok, "the result still summarises");
});

test("C3.2b guard mutations: every structural fault is caught (D2.2)", () => {
  const p = plan([{ op: "insertScene", after: S[1], step: INSERT }]), good = run(p).document, a = auth(p);
  const later = (d: CanvasDocument2, o: string) => d.elements.findIndex((e) => e.of?.[1] === o && e.type === "text");
  const faults: [string, (d: CanvasDocument2) => void, Authorised?][] = [
    ["a shift with a y change", (d) => { d.elements[later(d, "drop")].y += 1; }],
    ["a shift that changes stroke", (d) => { d.elements[later(d, "drop")].stroke = "#ff0000"; }],
    ["a shift by the wrong distance", (d) => { d.elements[later(d, "drop")].x += 10; }],
    ["an element left behind its frame", (d) => { d.elements[later(d, "help")].x -= PITCH; }],
    ["a footer changed without relocation", (d) => { const i = d.elements.findIndex((e) => e.of?.[1] === "footer"); d.elements[i] = { ...d.elements[i], stroke: "#ff0000" }; }],
    ["a kept frame retitled", (d) => { d.frames[3] = { ...d.frames[3], title: "x" }; }], // [2] is the new frame
    ["a kept frame moved in y", (d) => { d.frames[3] = { ...d.frames[3], y: d.frames[3].y + 5 }; }],
    ["an earlier scene touched", (d) => { d.elements[later(d, "hook")].stroke = "#ff0000"; }],
    ["a reissued id (an element takes a frame id)", (d) => { d.elements[later(d, "carry")] = { ...d.elements[later(d, "carry")], id: S[0] }; }],
    ["a scene retired that the kinds do not allow", (d) => { d.frames.splice(4, 1); d.elements = d.elements.filter((e) => sceneOf(e, good.frames) !== good.frames[4].id); }],
    ["a step say changed with the shift", (d) => { const l = d.lessons[0], k = l.steps.findIndex((s) => s.items[0] === "drop"); l.steps[k] = { ...l.steps[k], say: "x" }; }],
    ["a header retitle", (d) => { d.lessons[0] = { ...d.lessons[0], header: { ...(d.lessons[0].header as Rec), title: "x" } as never }; }],
    ["the same move with a scene scope", () => undefined, { ...a, scope: { scenes: S } }],
  ];
  const missed: string[] = [];
  for (const [name, mutate, who] of faults) {
    const d = structuredClone(good);
    mutate(d);
    if (scopeGuard(D, d, who ?? a).ok) missed.push(name);
  }
  eq(missed, [], "D2.2: zero unexpected guard passes");

  // F-C3.2b-1: a relocated footer may change only its seed and its compiled (unedited) stroke, nothing else
  const end = plan([{ op: "insertScene", after: S[4], step: INSERT }]), moved = run(end).document, foot = (d: CanvasDocument2) => d.elements.findIndex((e) => e.of?.[1] === "footer");
  const extra: [string, (d: CanvasDocument2) => void][] = [
    ["a relocated footer with another style key changed", (d) => { const i = foot(d); d.elements[i] = { ...d.elements[i], size: (d.elements[i].size ?? 16) + 2 }; }],
    ["a relocated footer moved in y", (d) => { d.elements[foot(d)].y += 3; }],
    ["a relocated footer with new text", (d) => { const i = foot(d); d.elements[i] = { ...d.elements[i], text: "x" }; }],
  ];
  const missed2 = extra.filter(([, mutate]) => { const d = structuredClone(moved); mutate(d); return scopeGuard(D, d, auth(end)).ok; }).map(([n]) => n);
  eq(missed2, [], "F-C3.2b-1: only seed and compiled stroke follow a relocated footer");
  // a user-edited footer stroke must survive the relocation
  const ed = structuredClone(D), i = foot(ed);
  ed.elements[i] = { ...ed.elements[i], stroke: "#7c3aed", edited: ["stroke"] };
  const kept = run(end, ed).document.elements[foot(ed)];
  eq([kept.stroke, kept.edited], ["#7c3aed", ["stroke"]], "a user-edited footer stroke survives relocation");
  const forged = structuredClone(run(end, ed).document);
  forged.elements[foot(forged)] = { ...forged.elements[foot(forged)], stroke: "#f3f4f8" };
  assert.equal(scopeGuard(ed, forged, auth(end)).ok, false, "a changed user-edited footer stroke is caught");
});

test("C3.2b seeded structural sequences: no id reuse, deterministic bytes, the guard always passes (D2.3)", () => {
  let seed = 2026;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; }; // an in-test LCG
  const tally = new Map<string, number>();
  for (let n = 0; n < 150; n++) {
    let d = D;
    const ever = new Set([...D.elements.map((e) => e.id), ...D.frames.map((f) => f.id)]);
    for (let k = 0; k < 3; k++) {
      const ids = d.frames.map((f) => f.id), pick = () => ids[rnd(ids.length)], kind = rnd(3);
      const op: Op = kind === 0 ? { op: "insertScene", after: rnd(4) ? pick() : null, step: { ...INSERT, scene: { ...INSERT.scene, head: `Scene ${n}.${k}`, green: undefined } } }
        : kind === 1 ? { op: "removeScene", scene: pick() } : { op: "moveScene", scene: pick(), before: rnd(4) ? pick() : null };
      if (op.op === "insertScene") delete (op.step.scene as Rec).green;
      const p = plan([op]), r = applyOps(d, p);
      const t = "reason" in r ? `${op.op} ${r.reason}` : `${op.op} ok`;
      tally.set(t, (tally.get(t) ?? 0) + 1);
      if (r.ok === false) { assert.ok(["LAST_SCENE", "UNKNOWN_TARGET", "NO_CHANGE"].includes(r.reason), `${n}.${k} ${JSON.stringify(op)}: ${JSON.stringify(r)}`); continue; }
      eq(scopeGuard(d, r.document, auth(p)), { ok: true }, `${n}.${k} ${JSON.stringify(op)}`);
      assert.equal(json(applyOps(d, p)), json(r), "deterministic bytes");
      for (const id of r.issued) { assert.ok(!ever.has(id), `${n}.${k}: ${id} reissued`); ever.add(id); }
      d = r.document;
    }
  }
  console.log(`C3.2b seeded sequences: ${JSON.stringify(Object.fromEntries([...tally].sort()))}`);
});

function el(r: Done, id: string) { return r.document.elements.find((e) => e.id === id) as CanvasElement; }

// ---- Codex review on PR 64 (head 06665e3): regression tests ----
test("C3.2 review: insertScene is held to the story length limit", () => {
  const d = structuredClone(D);
  d.frames = d.frames.map((f) => (f.lesson === "cr" ? { ...f, durationMs: 119_000 } : f));
  refused(plan([{ op: "insertScene", after: S[4], step: INSERT }]), "STORY_TOO_LONG", d);
});

test("C3.2 review: the footer's text is a setText target (its rows, not a lesson item)", () => {
  const r = run(plan([{ op: "setText", item: "footer", field: "text", text: "Thank a bee today" }]));
  eq(els(r.document, "footer").filter((e) => e.type === "text").map((e) => e.text).join(" "), "Thank a bee today");
});

test("C3.2 review: a learner's own element on a scene is a selection style target", () => {
  const d = structuredClone(D), f = d.frames[1], src = d.elements.find((e) => e.of?.[1] === OWN[1]) as CanvasElement;
  const mine = { ...src, id: "learner-box", type: "rect" as const, x: f.x + 20, y: f.y + 20, w: 40, h: 40, text: undefined } as CanvasElement & Rec;
  delete mine.of; delete mine.edited;
  d.elements.push(mine);
  const r = run(plan([{ op: "setStyle", target: { elements: ["learner-box"] }, style: { stroke: "#d62828" } }], { scenes: [S[1]], elements: ["learner-box"] }), d);
  assert.equal(r.document.elements.find((e) => e.id === "learner-box")?.stroke, "#d62828");
});

test("C3.2 review: setNarration alone lets the guard pass no element change", () => {
  const p = plan([{ op: "setNarration", scene: S[1], text: "Pollen sticks to their fur." }], { scenes: [S[1]] }), good = run(p).document;
  const bad = structuredClone(good), head = bad.elements.find((e) => e.of?.[1] === OWN[1] && e.type === "text") as CanvasElement;
  head.text = "Changed by a faulty engine";
  assert.equal(scopeGuard(D, bad, auth(p)).ok, false);
});

test("C3.2 review: a structural result that shifts the whole story is caught (fixed page pitch)", () => {
  const p = plan([{ op: "insertScene", after: S[1], step: INSERT }]), shifted = structuredClone(run(p).document);
  shifted.frames = shifted.frames.map((f) => (f.lesson === "cr" ? { ...f, x: f.x + 500 } : f));
  shifted.elements = shifted.elements.map((e) => (e.of?.[0] === "cr" ? { ...e, x: e.x + 500 } : e));
  const g = scopeGuard(D, shifted, auth(p));
  assert.equal(g.ok, false);
  assert.match((g as { at: string }).at, /^frames\[.*\]\.x$/);
});

// ---- Codex review round 2 (PR 64 head d066fd5, PR 65 head 382203c) ----
test("C3.2 review 2: a structural op on a story with header narration passes the guard (the header step stays first)", () => {
  const { steps, ...board } = SAMPLES.creative as Board, c = compileLesson({ key: "cr", header: { board, say: "Welcome to the bees." }, steps }, { x: 0, y: 0 }, {}) as Ok;
  assert.ok(c.ok);
  const p = parseCanvasDocument2({ format: 2, elements: c.elements, frames: c.frames, lessons: [c.lesson] });
  assert.ok(p.ok);
  const d = (p as { document: CanvasDocument2 }).document, s = d.frames.map((f) => f.id);
  assert.equal(d.lessons[0].steps[0].items.length, 0, "the header's narration step");
  run(plan([{ op: "insertScene", after: s[1], step: INSERT }]), d);
  run(plan([{ op: "moveScene", scene: s[3], before: s[0] }]), d);
  run(plan([{ op: "removeScene", scene: s[2] }]), d);
});

test("C3.2 review 2: text ink is checked against the scene surface after the whole plan", () => {
  const head = els(D, OWN[0]).filter((e) => e.type === "text").map((e) => e.id);
  run(plan([{ op: "setStyle", target: { elements: head }, style: { stroke: "#ffffff" } }, { op: "setSceneSurface", scene: S[0], surface: { paper: "#1e3a8a" } }], { scenes: [S[0]] }));
  refused(plan([{ op: "setSceneSurface", scene: S[0], surface: { paper: "#1e3a8a" } }, { op: "setStyle", target: { elements: head }, style: { stroke: "#111827" } }], { scenes: [S[0]] }), "LOW_CONTRAST");
});

test("C3.2 review 2: setNarration does not authorise restyling an element", () => {
  const p = plan([{ op: "setNarration", scene: S[1], text: "Pollen sticks to their fur." }], { scenes: [S[1]] }), bad = structuredClone(run(p).document);
  const e = bad.elements.find((x) => x.of?.[1] === OWN[1] && x.type === "text") as CanvasElement;
  e.stroke = "#d62828"; e.edited = [...new Set([...(e.edited ?? []), "stroke" as const])].sort();
  assert.equal(scopeGuard(D, bad, auth(p)).ok, false);
});

// ---- Codex review round 3 (PR 64 head 38559ef, PR 65 head 370ef8b) ----
test("C3.2 review 3: a member's moved word travels with its frame on insert and move; its offset and edited keys stay", () => {
  const d = structuredClone(D), word = d.elements.find((e) => e.of?.[1] === "crops" && e.type === "text" && e.text === "third") as CanvasElement;
  word.x += 30; word.y += 12; word.edited = ["stroke", "x", "y"];
  assert.ok(parseCanvasDocument2(d).ok);
  for (const p of [plan([{ op: "insertScene", after: null, step: INSERT }]), plan([{ op: "moveScene", scene: S[2], before: S[0] }])]) {
    const r = run(p, d), n = el(r, word.id), s0 = frameOf(d, S[2]) as { x: number }, s1 = frameOf(r.document, S[2]) as { x: number };
    eq([n.x, n.y, n.edited, n.stroke], [word.x + s1.x - s0.x, word.y, word.edited, word.stroke]);
  }
});

test("C3.2 review 3: moving a held last scene into the middle is held to the story length limit", () => {
  const d = structuredClone(D);
  d.frames = d.frames.map((f, i) => (f.lesson === "cr" ? { ...f, durationMs: i === 4 ? 120_000 : 119_000 } : f));
  const r = applyOps(d, plan([{ op: "moveScene", scene: S[4], before: S[2] }])), was = filmOf(d, "cr")?.duration ?? 0;
  assert.ok(was <= STORY_MAX_SECONDS, `fixture under the cap: ${was}`);
  if (r.ok === false) assert.equal(r.reason, "STORY_TOO_LONG");
  else { const now = filmOf(r.document, "cr")?.duration ?? 0; assert.ok(now <= STORY_MAX_SECONDS || now <= was, `a reorder never lands over the cap: ${was} -> ${now}`); }
  console.log("C3.2 review 3 held last scene moved:", r.ok ? "ok" : (r as { reason: string }).reason, was);
});

test("C3.2 review 3: a paper that makes the scene's readable text unreadable is refused", () => {
  const ink = els(D, OWN[0]).find((e) => e.type === "text")?.stroke as string;
  refused(plan([{ op: "setSceneSurface", scene: S[0], surface: { paper: ink } }], { scenes: [S[0]] }), "LOW_CONTRAST");
});

test("C3.2 review 3: a setText edit may change only the item's text fields (the guard)", () => {
  const p = plan([{ op: "setText", item: OWN[1], field: "head", text: "Pollen rides along" }], { scenes: [S[1]] }), bad = structuredClone(run(p).document);
  const it = bad.lessons[0].items.find((x) => (x as Rec).id === OWN[1]) as Rec;
  it.bg = it.bg === "navy" ? "lilac" : "navy";
  const g = scopeGuard(D, bad, auth(p));
  assert.equal(g.ok, false);
  assert.match((g as { at: string }).at, /^lessons\[cr\]\.items/);
});

// ---- Codex review round 4 (PR 64 head fa16b9e, PR 65 head 6a53631) ----
// S2 is navy paper with light text; a member made it light paper with dark text
const LIGHTENED = () => {
  const text = els(D, OWN[1]).filter((e) => e.type === "text").map((e) => e.id);
  return run(plan([{ op: "setSceneSurface", scene: S[1], surface: { paper: "#ffffff" } }, { op: "setStyle", target: { elements: text }, style: { stroke: "#111827" } }], { scenes: [S[1]] })).document;
};
test("C3.2 review 4: resetting only the ink (or only the paper) never leaves readable text unreadable (R9)", () => {
  const d = LIGHTENED();
  refused(plan([{ op: "resetToGenerated", target: { scene: S[1] }, keys: ["stroke"] }], { scenes: [S[1]] }), "LOW_CONTRAST", d);
  refused(plan([{ op: "resetToGenerated", target: { scene: S[1] }, keys: ["paper"] }], { scenes: [S[1]] }), "LOW_CONTRAST", d);
  run(plan([{ op: "resetToGenerated", target: { scene: S[1] }, keys: ["stroke", "paper"] }], { scenes: [S[1]] }), d); // both back: readable again
});

test("C3.2 review 4: a line's stroke is held to R9 too (white on white is refused)", () => {
  const d = structuredClone(D), f = d.frames[0], src = d.elements.find((e) => e.type === "text") as CanvasElement;
  const line = { ...src, id: "learner-line", type: "line" as const, x: f.x + 20, y: f.y + 20, w: 80, h: 0, points: [[0, 0], [80, 0]], stroke: "#111827" } as CanvasElement & Rec;
  delete line.of; delete line.edited; delete line.text; delete line.size; delete line.font; delete line.bold; delete line.center; delete line.group;
  d.elements.push(line);
  assert.ok(parseCanvasDocument2(d).ok, JSON.stringify(parseCanvasDocument2(d)));
  refused(plan([{ op: "setStyle", target: { elements: ["learner-line"] }, style: { stroke: "#fffaf3" } }], { scenes: [S[0]], elements: ["learner-line"] }), "LOW_CONTRAST", d);
});

test("C3.2 review 4: a theme op never lets a member's own drawing change (the guard)", () => {
  const d = structuredClone(D), f = d.frames[2], src = d.elements.find((e) => e.type === "rect") as CanvasElement;
  const mine = { ...src, id: "learner-box", x: f.x + 20, y: f.y + 20, w: 40, h: 40 } as CanvasElement & Rec;
  delete mine.of; delete mine.edited;
  d.elements.push(mine);
  const p = plan([{ op: "setSceneTheme", scene: S[2], theme: { accent: "#d62828" } }], { scenes: [S[2]] }), bad = structuredClone(run(p, d).document);
  const e = bad.elements.find((x) => x.id === "learner-box") as CanvasElement;
  e.x += 50;
  assert.equal(scopeGuard(d, bad, auth(p)).ok, false);
});

// ---- Codex review round 5 (PR 64 head 1c2b2de) ----
test("C3.2 review 5: a heading with a repeated word keeps its ids and edits when its scene moves", () => {
  const b = structuredClone(SAMPLES.creative) as Board & { steps: { add?: Rec[] }[] };
  const sc = b.steps.flatMap((s) => s.add ?? []).filter((x) => x.type === "scene")[2];
  sc.head = "Bees help Bees";
  const d = story("cr", b), s = d.frames.map((f) => f.id), own = sc.id as string;
  const words = d.elements.filter((e) => e.of?.[1] === own && e.type === "text" && e.text === "Bees");
  assert.equal(words.length, 2, "two Bees words");
  words[1].stroke = "#7c3aed"; words[1].edited = ["stroke"];
  for (const p of [plan([{ op: "insertScene", after: null, step: INSERT }]), plan([{ op: "moveScene", scene: s[2], before: s[0] }])]) {
    const r = run(p, d), s0 = frameOf(d, s[2]) as { x: number }, s1 = frameOf(r.document, s[2]) as { x: number };
    for (const w of words) { const n = el(r, w.id); assert.ok(Math.abs(n.x - (w.x + s1.x - s0.x)) < 1e-6, "x travels with the frame"); eq([n.y, n.stroke, n.edited], [w.y, w.stroke, w.edited]); }
    assert.ok(!r.retired.some((id) => words.some((w) => w.id === id)), "no word retired");
  }
});

test("C3.2 review 5: new heading words on a member's own paper must still read (R9)", () => {
  refused(plan([{ op: "setText", item: OWN[1], field: "head", text: "Pollen rides along" }], { scenes: [S[1]] }), "LOW_CONTRAST", LIGHTENED());
});

// ---- Codex review round 6 (PR 65 head 287d35d) ----
test("C3.2 review 6: a scene theme whose ink would vanish on the paper is refused (R9)", () => {
  const d = story("wb", SAMPLES.whiteboard as Board), f = d.frames[0];
  const r = applyOps(d, { v: 1, base: { ...B, story: "wb" }, scope: { scenes: [f.id] }, ops: [{ op: "setSceneTheme", scene: f.id, theme: { ink: "#ffffff" } }], summary: "t" });
  assert.equal((r as { reason?: string }).reason, "LOW_CONTRAST", JSON.stringify(r).slice(0, 200));
});

test("C3.2 review 6: a member's arrow bound to a repeated heading word is never detached (the structural edit is refused)", () => {
  const b = structuredClone(SAMPLES.creative) as Board & { steps: { add?: Rec[] }[] };
  const sc = b.steps.flatMap((s) => s.add ?? []).filter((x) => x.type === "scene")[2];
  sc.head = "Bees help Bees";
  const d = story("cr", b), s = d.frames.map((f) => f.id), word = d.elements.find((e) => e.of?.[1] === sc.id && e.text === "Bees") as CanvasElement, f = d.frames[2];
  const arrow = { ...word, id: "learner-arrow", type: "arrow" as const, x: f.x + 20, y: f.y + 300, w: 80, h: 0, points: [[0, 0], [80, 0]], start: word.id, stroke: "#111827" } as CanvasElement & Rec;
  for (const k of ["of", "edited", "text", "size", "font", "bold", "center", "group", "made", "enter"]) delete arrow[k];
  d.elements.push(arrow);
  assert.ok(parseCanvasDocument2(d).ok, JSON.stringify(parseCanvasDocument2(d)));
  // the compiler cannot pair the repeated word, so the arrow would be detached: the edit is refused whole, the arrow untouched
  // (known limitation, fail closed: C3.5 evidence)
  for (const p of [plan([{ op: "insertScene", after: null, step: INSERT }]), plan([{ op: "moveScene", scene: s[2], before: s[0] }])]) refused(p, "SCOPE_WIDENS", d);
});
