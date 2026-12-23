// AC.03: the interactive demo engine. The examples behave as in UI-26, and broken, oversized or hostile data never reaches a learner.
import assert from "node:assert/strict";
import { cleanPart, partsText } from "./answer";
import { checkDemo, cleanDemo, demoLines, demoPress, demoSet, demoView, evaluate, type Demo, type Values } from "./demo";
import { DEMO_SAMPLES } from "./demo-samples";

const raw = (key: string) => DEMO_SAMPLES.find((s) => s.key === key)?.demo as Record<string, unknown>;
const demo = (key: string) => { const d = cleanDemo(raw(key)); assert.ok(d, key); return d; };
const run = (d: Demo, does: string[], vars: Values = d.vars ?? {}) => does.reduce((v, a) => demoPress(d, v, a).vars, vars);
const tiny = { title: "T", boxes: [{ id: "a", t: "A", at: [1, 1] }, { id: "b", t: "B", at: [2, 1] }], lines: [{ from: "a", to: "b" }], vars: { n: 0 },
  controls: [{ kind: "button", label: "Go", do: "go" }], actions: { go: [{ set: { n: "min(5, n + 1)" } }] }, stats: [{ label: "N", value: "n" }], tests: [{ name: "one", do: ["go"], expect: "n == 1" }] };

test("the language: numbers, text, logic, functions; everything else is refused", () => {
  for (const [src, want] of [["1 + 2 * 3", 7], ["(1 + 2) * 3", 9], ["-2 - -3", 1], ["7 % 4", 3], ["n > 2 && !(n == 4) ? 'yes' : 'no'", "yes"], ["min(3, n, 9) + pow(2, 3)", 11], ["abs(-4) + sqrt(9) + log10(100) + exp(0) + sin(0) + cos(0)", 11], ["1 < 2 || missing", true], ["true == (n == 3)", true]] as const) assert.equal(evaluate(src, { n: 3 }), want, src);
  for (const src of ["", "1 +", "1 2", "alert(1)", "constructor", "n.constructor", "n['x']", "toString()", "n = 4", "`x`", "x => x", "1 / 0", "'a' + 'b'", "missing", "min()", "(1", "1".repeat(201)]) assert.throws(() => evaluate(src, { n: 3 }), undefined, src);
});

test("all examples: accepted as they are, except the deliberate mistake, which becomes its diagram", () => {
  for (const s of DEMO_SAMPLES) {
    const d = demo(s.key), o = s.demo as Demo;
    assert.equal(!!d.diagramOnly, s.key === "broken", `${s.key}: ${checkDemo(d)}`);
    if (s.key !== "broken") { assert.equal(d.controls?.length ?? 0, o.controls?.length ?? 0); assert.equal(d.tests?.length ?? 0, o.tests?.length ?? 0); assert.equal(d.note, o.note); assert.equal(d.hint, o.hint); demoView(d, d.vars ?? {}); }
  }
});

test("the diagram and the panel are independent: either alone, both, or neither", () => {
  const { controls: _c, ...diagram } = tiny, { boxes: _b, lines: _l, ...panel } = tiny;
  const only = cleanDemo(diagram); assert.ok(only); assert.equal(only.controls, undefined); assert.equal(only.diagramOnly, undefined);
  const p = cleanDemo(panel); assert.ok(p); assert.deepEqual(p.boxes, []); assert.equal(p.controls?.length, 1);
  assert.equal(cleanDemo({ title: "T" }), undefined);
  assert.equal(cleanDemo({ ...panel, stats: [] }), undefined, "a panel with nothing to see");
  assert.equal(cleanDemo({ ...panel, tests: [] }), undefined, "a failed panel without a diagram leaves only the text");
  const half = cleanDemo({ ...tiny, lines: [{ from: "a", to: "gone" }], actions: { go: [{ set: { n: "min(5, n + 1)" }, path: ["a"] }] } }); // a broken diagram does not take a good panel with it
  assert.ok(half); assert.deepEqual(half.boxes, []); assert.equal(half.controls?.length, 1);
  assert.deepEqual(demo("panel").boxes, []);
  assert.equal(demo("diagram").controls, undefined);
});

test("Kafka: every failure and every recovery", () => {
  const d = demo("kafka"), v0 = d.vars as Values, stage = (v: Values) => v.stage, verdict = (v: Values) => demoView(d, v).verdict?.text;
  assert.equal(stage(run(d, ["share", "next", "next", "next"])), 5);
  let v = run(d, ["share"], demoSet(d, v0, "kafka", 0).vars); // Kafka stops, the event waits, Kafka returns
  v = run(d, ["next", "next"], v); assert.equal(stage(v), 1); assert.equal(v.wait, 2);
  v = run(d, ["next", "next", "next"], demoSet(d, v, "kafka", 1).vars); assert.equal(stage(v), 5); assert.match(String(verdict(v)), /Delivered after waiting 3 s/);
  v = run(d, ["share", "next", "next", "next"], demoSet(d, v0, "mail", 0).vars); assert.equal(stage(v), 4); // the provider is down, then returns
  v = run(d, ["next"], demoSet(d, v, "mail", 1).vars); assert.equal(stage(v), 5); assert.equal(v.tries, 2);
  v = run(d, ["share", "next", "next", "next", "next"], demoSet(d, v0, "mail", 2).vars); assert.equal(stage(v), 7); // reported, not retried
  const buttons = (x: Values) => demoView(d, x).controls.filter((c) => c.control.kind === "button" && !c.hidden).map((c) => c.control.label);
  assert.deepEqual(buttons(v0), ["Share the project"]); assert.deepEqual(buttons(run(d, ["share"])), ["Next step"]);
});

test("traffic: a clamp keeps values possible, and 100% means all of it", () => {
  const d = demo("traffic"), v = demoSet(d, { ...d.vars, servers: 3, down: 3 }, "servers", 1).vars;
  assert.equal(v.down, 1);
  assert.equal(demoView(d, { traffic: 3000, servers: 3, down: 1 }).meter?.percent, 67);
  assert.equal(demoView({ ...d, meter: { label: "x", value: "99.9" } }, d.vars ?? {}).meter?.percent, 99);
});

test("a broken panel falls back to its diagram, each mistake caught", () => {
  const bad: Record<string, object> = {
    "unknown value": { stats: [{ label: "N", value: "m" }] }, "missing action": { controls: [{ kind: "button", label: "Go", do: "constructor" }] }, "failing test": { tests: [{ name: "x", expect: "n == 9" }] },
    "no test": { tests: [] }, "a test that is not true or false": { tests: [{ name: "x", expect: "1" }] }, "dead button": { actions: { go: [{ set: { n: "n" } }] } }, "grows without end": { actions: { go: [{ set: { n: "n * 1000 + pow(10, 300)" } }] } },
    "code": { actions: { go: [{ set: { n: "fetch('x')" } }] } }, "missing box": { actions: { go: [{ set: { n: "min(5, n + 1)" }, path: ["zz"] }] } }, "bad text": { verdict: [{ if: "n == 77", text: "{oops}" }] },
    "slider without range": { controls: [...tiny.controls, { kind: "slider", var: "n", label: "N", min: 0, max: "x", step: 1 }] }, "endless slider": { controls: [...tiny.controls, { kind: "slider", var: "n", label: "N", min: 0, max: 1e9, step: 1 }] },
    "unknown control": { controls: [...tiny.controls, { kind: "script", label: "x" }] }, "long expression": { stats: [{ label: "N", value: `n${" + 1".repeat(80)}` }] },
  };
  assert.equal(cleanDemo(tiny)?.diagramOnly, undefined);
  for (const [name, over] of Object.entries(bad)) { const d = cleanDemo({ ...tiny, ...over }); assert.equal(d?.diagramOnly, true, name); assert.equal(d?.controls, undefined, name); assert.equal(d?.boxes.length, 2, name); }
});

test("hostile and oversized data: no throw, no prototype, no freeze", () => {
  for (const x of [null, 1, "x", [], {}, { boxes: "x", controls: {} }, { boxes: [null, 1], lines: [[]] }, { ...tiny, boxes: Array.from({ length: 5000 }, (_, i) => ({ id: `b${i}`, t: "x", at: [1, 1] })), controls: [] }]) assert.equal(cleanDemo(x), undefined);
  const d = cleanDemo(JSON.parse(`{"title":"T","vars":{"__proto__":{"x":1},"n":0},"controls":[{"kind":"button","label":"Go","do":"go"}],"actions":{"__proto__":[],"go":[{"set":{"n":"min(5, n + 1)"}}]},"stats":[{"label":"N","value":"n"}],"tests":[{"name":"a","do":["go"],"expect":"n == 1"}]}`));
  assert.deepEqual(Object.keys(d?.vars ?? {}), ["n"]); assert.equal(({} as Record<string, unknown>).x, undefined);
  const e = `min(${Array(40).fill("n+1").join(",")})`, big = { ...tiny, calc: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`c${i}`, e])), actions: { go: Array.from({ length: 50 }, () => ({ if: `${e} < 0`, set: { n: e } })).concat([{ if: "true", set: { n: "min(5, n + 1)" } }]) } };
  assert.equal(cleanDemo(big)?.diagramOnly, true);
  assert.deepEqual(checkDemo({ ...(tiny as unknown as Demo), calc: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`c${i}`, e])) }), ["the demo is too heavy: use fewer and shorter calc lines"]);
  // a right demo with long formulas, written by the AI, is not refused for its length
  const pay = "principal * (rate / 1200) * pow(1 + rate / 1200, years * 12) / (pow(1 + rate / 1200, years * 12) - 1)";
  assert.deepEqual(checkDemo({ title: "Mortgage", cols: 1, boxes: [], lines: [], vars: { principal: 250000, rate: 5, years: 30 }, calc: { payment: pay, total: `${pay} * years * 12`, interest: `${pay} * years * 12 - principal`, share: `round((${pay} * years * 12 - principal) / principal * 100)` },
    stats: [{ label: "Payment", value: "round(payment)" }], controls: [{ kind: "slider", var: "rate", label: "Rate", min: 1, max: 12, step: 0.25 }, { kind: "button", label: "Reset", do: "reset" }], actions: { reset: [{ set: { rate: "5" } }] }, tests: [{ name: "payment", expect: "payment > 1341 && payment < 1343" }] } as Demo), []);
  assert.ok(cleanDemo(tiny)?.controls, "a refused demo leaves nothing behind for the next one");
});

test("a press that would break the card is not taken", () => {
  const d = { ...(cleanDemo(tiny) as Demo), actions: { go: [{ set: { n: "1 / n" } }] } };
  assert.deepEqual(demoPress(d, { n: 0 }, "go").vars, { n: 0 });
});

test("as an answer part: kept, readable as text, and the lines have finite paths", () => {
  const p = cleanPart({ demo: raw("kafka") }); assert.equal(p?.kind, "demo");
  assert.match(partsText(p ? [p] : []), /Outbox table → Access topic \(publish\)/);
  assert.match(partsText([{ kind: "demo", demo: demo("panel") }]), /Grow your savings/);
  assert.equal(cleanPart({ demo: { title: "x" } }), undefined);
  const d = demo("diagram"), drawn = demoLines(d.lines, (id) => { const b = d.boxes.find((x) => x.id === id); return b && { x: b.at[0] * 120, y: b.at[1] * 100, w: 100, h: 60 }; });
  assert.equal(drawn.length, d.lines.length); for (const l of drawn) assert.doesNotMatch(l.d + l.head, /NaN|undefined/);
});
