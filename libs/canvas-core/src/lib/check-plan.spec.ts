// Layout-brain self-check: a crowded lesson (long words, a label that does not fit, an arrow that jumps over cards) is
// planned, measured and repaired in the same lesson; a clean lesson is left alone; the plan says what goes where.
// Run: npm run check
import assert from "node:assert/strict";
import { playBoard, startBoard, slotsUsed } from "./board";
import { reviewLesson } from "./review";
import { describe, planLesson, shorten } from "./plan";

test('plan checks', async () => {
  const header = { board: { style: "whiteboard", title: "System design of a social network", subtitle: "From a tap to a feed" } };
  const make = (steps: Record<string, unknown>[]) => { const p = startBoard(header, [], [], undefined, 12, undefined, undefined, slotsUsed(steps)); steps.forEach((s) => p.add(s)); return p; };
  const box = (id: string, at: number, title: string, sub: string) => ({ id, type: "box", at, title, sub });

  assert.equal(shorten("Distributes incoming traffic to servers", 0.55), "Distributes incoming", "cut at a word");
  assert.equal(shorten("Load and", 0.5, 3), "Load", "never ends on a joining word");
  assert.equal(shorten("Short", 0.5), "Short", "short words stay");

  const crowded: Record<string, unknown>[] = [
    { say: "a", add: [box("app", 0, "Client application for mobile devices", "A phone or a browser that shows the photos, the stories, the chat and everything else the person came for")] },
    { say: "b", add: [box("lb", 1, "Load balancer", "Spreads traffic"), { type: "link", from: "app", to: "lb", label: "Encrypted HTTPS requests over the internet" }] },
    { say: "c", add: [box("svc", 2, "Services", "Feeds and posts"), box("db", 3, "Graph database", "Friends and posts"), box("cache", 4, "Cache", "Hot data"), box("rank", 5, "Ranking", "Orders the feed")] },
    { say: "d", add: [{ type: "link", from: "app", to: "rank", label: "Push feed" }] },
    { say: "e", add: [{ type: "footer", text: "Scale with caching and fan-out" }] },
  ];
  const before = reviewLesson(make(crowded), crowded, "Whiteboard");
  const plan = planLesson(crowded, make);
  const after = reviewLesson(plan.lesson, plan.steps, "Whiteboard");
  const bad = (f: { kind: string }) => ["cards-overlap", "texts-overlap", "text-spills", "text-cut", "picture-spills", "arrow-crosses-card", "arrow-crosses-text", "label-dropped"].includes(f.kind);
  assert.ok(before.filter(bad).length > 0, `the crowded lesson has problems to find: ${JSON.stringify(before.map((f) => f.kind))}`);
  assert.ok(after.filter(bad).length < before.filter(bad).length, `fewer problems after: ${before.filter(bad).length} -> ${after.filter(bad).length}`);
  assert.ok(plan.fixes.length > 0, "it says what it fixed");
  assert.equal(JSON.stringify(crowded).includes("Encrypted HTTPS requests over the internet"), true, "the input is not changed");

  // a clean lesson is left alone
  const clean = playBoard({ style: "whiteboard", title: "CDN", subtitle: "Closer copies", steps: [{ say: "a", add: [{ id: "u", type: "box", at: 0, title: "User", sub: "Asks" }, { id: "e", type: "box", at: 1, title: "Edge", sub: "Near copy" }, { type: "link", from: "u", to: "e", label: "GET" }] }] });
  const steps = [{ say: "a", add: [{ id: "u", type: "box", at: 0, title: "User", sub: "Asks" }, { id: "e", type: "box", at: 1, title: "Edge", sub: "Near copy" }, { type: "link", from: "u", to: "e", label: "GET" }] }];
  const calm = planLesson(steps, (s) => { const p = startBoard({ board: { style: "whiteboard", title: "CDN", subtitle: "Closer copies" } }, [], [], undefined, 12, undefined, undefined, slotsUsed(s)); s.forEach((x) => p.add(x)); return p; });
  assert.deepEqual(calm.fixes, [], "nothing to fix");
  assert.deepEqual(calm.steps, steps, "steps untouched");
  assert.ok(calm.summary.includes("Checked: nothing overlaps."), calm.summary);

  // the plan says what goes where
  const d = describe(clean);
  assert.ok(d.startsWith("Whiteboard: 2 cards, 1 arrow.") && d.includes("User · Edge"), d);
  assert.equal(shorten("fan-out", 0.55, 6), "fan-out", "one long word is never cut mid-word");
  assert.equal(shorten("Stores photos and clips", 0.6, 8), "Stores photos", "words are dropped whole");
  const eight = startBoard({ board: { style: "whiteboard", title: "t" } }, [], [], undefined, 12, undefined, undefined, 8);
  for (let i = 0; i < 8; i++) eight.add({ say: "x.", add: [{ id: `b${i}`, type: "box", at: i, title: `Part ${i}` }] });
  assert.ok(describe(eight).includes("Part 6 · Part 7"), "the plan names the third row");
  console.log("plan checks passed");
  if (process.env.SHOW) console.log(before.filter(bad).map((f) => `${f.kind} ${f.detail.slice(0, 50)}`), "\nAFTER", after.filter(bad).map((f) => f.kind), "\n" + plan.summary);
});
