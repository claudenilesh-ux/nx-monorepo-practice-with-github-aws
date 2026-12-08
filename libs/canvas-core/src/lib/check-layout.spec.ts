// Overlap check: every style's sample lesson, page by page, through the same review the app runs after each diagram.
// Nothing may collide, and every arrow label must show. Run: npm run check
import assert from "node:assert/strict";
import { playBoard, STYLES, type StyleId } from "./board";
import { reviewLesson } from "./review";
import { SAMPLES } from "./samples";

test('layout checks', async () => {
  const GEOMETRY = new Set(["cards-overlap", "texts-overlap", "text-spills", "picture-spills", "arrow-crosses-card", "arrow-crosses-text", "label-dropped"]);
  const problems = (Object.keys(SAMPLES) as StyleId[]).flatMap((id) => reviewLesson(playBoard(SAMPLES[id]), SAMPLES[id].steps, STYLES[id].name))
    .filter((f) => GEOMETRY.has(f.kind)).map((f) => `${f.where}: ${f.kind} ${f.detail}`);
  assert.deepEqual(problems, [], `\n${problems.join("\n")}`);
  // cutting over-long text is the designed fallback, not a collision; the review still notes it so the next lesson writes less
  // (small text shrinks to fit first, so only text far too long for its card is cut)
  const long = "a sub that goes on and on far beyond anything a small card could ever hold even in its smallest letters, and then keeps going";
  assert.ok(reviewLesson(playBoard({ style: "concepts", title: "Long", subtitle: "x", labels: ["a", "b", "c"], steps: [{ say: "Too long.", add: [{ id: "a", type: "box", at: 0, title: "Long", sub: long }] }] }), []).some((f) => f.kind === "text-cut"), "cut text is noted");
  // every style laid out again for a tall and a wide video: still nothing collides, and nothing leaves the page
  {
    const { fromShot } = await import("./elements");
    const { bestFilm } = await import("./timeline");
    const { W, H } = await import("./shapes");
    const out: string[] = [];
    for (const id of Object.keys(SAMPLES) as StyleId[]) for (const layout of ["portrait", "landscape"] as const) {
      const lesson = playBoard(SAMPLES[id], layout);
      out.push(...reviewLesson(lesson, SAMPLES[id].steps, STYLES[id].name).filter((f) => GEOMETRY.has(f.kind)).map((f) => `${id} ${layout} ${f.where}: ${f.kind} ${f.detail}`));
      lesson.shots.forEach((shot, p) => { const pw = shot.w ?? W, ph = shot.h ?? H;
        for (const e of fromShot(shot)) if (e.x < -1 || e.y < -1 || e.x + e.w > pw + 1 || e.y + e.h > ph + 1) out.push(`${id} ${layout} page ${p + 1}: ${e.type} "${e.text ?? ""}" leaves the ${pw}x${ph} page at ${[e.x, e.y, e.w, e.h].map(Math.round)}`); });
    }
    // a long key idea wraps to a second line under the first (the page grows), never shrinks or runs into cards
    const long = "AI engineering is the end-to-end workflow that turns data into trustworthy, deployed intelligence.";
    for (const id of Object.keys(SAMPLES) as StyleId[]) for (const layout of [undefined, "portrait", "landscape"] as const) {
      const steps = [...SAMPLES[id].steps.map((st) => ({ ...st, add: st.add.filter((i) => i.type !== "footer") })), { say: "Key idea.", add: [{ type: "footer" as const, text: long }] }];
      const lesson = playBoard({ ...SAMPLES[id], steps }, layout);
      out.push(...reviewLesson(lesson, steps, id).filter((f) => GEOMETRY.has(f.kind)).map((f) => `${id} ${layout ?? "drawn"} long footer: ${f.kind} ${f.detail}`));
    }
    // no arrow runs along another (a link drawn down a spoke's line reads as one arrow); spokes fanning out of one point may share it
    const { pathRuns } = await import("./elements");
    for (const id of Object.keys(SAMPLES) as StyleId[]) for (const layout of [undefined, "portrait", "landscape"] as const) playBoard(SAMPLES[id], layout).shots.forEach((shot, p) => {
      const arrows = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].filter((i) => i.parts.some((q) => q.flow)).map((i) => pathRuns(i.parts[0].d)[0]);
      const on = (pt: number[], r: number[][]) => r.slice(1).some((q, k) => { const a = r[k], L = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * (q[0] - a[0]) + (pt[1] - a[1]) * (q[1] - a[1])) / L / L));
        return Math.hypot(pt[0] - a[0] - t * (q[0] - a[0]), pt[1] - a[1] - t * (q[1] - a[1])) < 6; });
      arrows.forEach((a, i) => arrows.forEach((b, j) => {
        if (j <= i || Math.hypot(a[0][0] - b[0][0], a[0][1] - b[0][1]) < 6) return;
        const shared = a.slice(1).reduce((n, q, k) => { const s = a[k], L = Math.hypot(q[0] - s[0], q[1] - s[1]);
          for (let u = 0; u < L; u += 4) if (on([s[0] + ((q[0] - s[0]) * u) / L, s[1] + ((q[1] - s[1]) * u) / L], b)) n += 4; return n; }, 0);
        if (shared > 30) out.push(`${id} ${layout ?? "drawn"} page ${p + 1}: arrows ${i} and ${j} share ${shared}px of line`);
      }));
    });
    assert.deepEqual(out, [], `\n${out.join("\n")}`);
    // the learner's page shape (Settings): every style on a square, a 9:16 and a 16:9 page: the exact ratio, nothing
    // collides, nothing leaves the page
    const { PAGE_SHAPES } = await import("./board");
    const RATIO = { square: 1, portrait: 16 / 9, landscape: 9 / 16 };
    for (const id of Object.keys(SAMPLES) as StyleId[]) for (const shape of PAGE_SHAPES) {
      const lesson = playBoard(SAMPLES[id], undefined, shape);
      out.push(...reviewLesson(lesson, SAMPLES[id].steps, STYLES[id].name).filter((f) => GEOMETRY.has(f.kind)).map((f) => `${id} ${shape} ${f.where}: ${f.kind} ${f.detail}`));
      lesson.shots.forEach((shot, p) => { const pw = shot.w ?? W, ph = shot.h ?? H;
        if (!STYLES[id].motion && Math.abs(ph / pw - RATIO[shape]) > 0.07) out.push(`${id} ${shape} page ${p + 1}: ${pw}x${ph} is not ${shape}`);
        for (const e of fromShot(shot)) if (e.x < -1 || e.y < -1 || e.x + e.w > pw + 1 || e.y + e.h > ph + 1) out.push(`${id} ${shape} page ${p + 1}: ${e.type} "${e.text ?? ""}" leaves the ${pw}x${ph} page`); });
    }
    assert.deepEqual(out, [], `\n${out.join("\n")}`);
    // the right layout for each frame: wide pages go tall in a portrait video, the tall Concepts page goes wide in a landscape one
    const src = (id: StyleId) => ({ title: "t", header: { board: { ...SAMPLES[id], steps: undefined } }, steps: SAMPLES[id].steps });
    const aspect = (f: ReturnType<typeof bestFilm>) => f.pages[0].w / f.pages[0].h;
    assert.ok(aspect(bestFilm(src("whiteboard"), 0.66)) < 1, "portrait video: whiteboard laid out tall");
    for (const id of Object.keys(SAMPLES) as StyleId[]) assert.ok(aspect(bestFilm(src(id), 2.3)) > 1.8, `landscape video: ${id} laid out wide, no blank sides`);
    assert.ok(aspect(bestFilm(src("concepts"), 2.3)) > 1.5, "landscape video: concepts laid out wide");
    for (const id of Object.keys(SAMPLES) as StyleId[]) assert.ok(Math.abs(aspect(bestFilm(src(id), 0.66)) - 0.66) < 0.03, `portrait video: ${id} fills the tall frame`);
    // six concepts: two full groups fill the page and every video shape (no empty third row)
    const cards = SAMPLES.concepts.steps.flatMap((st) => st.add).filter((i) => i.type === "box" && i.at < 6);
    assert.equal(cards.length, 6, "the sample has six cards in the first two groups");
    const six = { ...SAMPLES.concepts, labels: SAMPLES.concepts.labels?.slice(0, 2), steps: [...cards.map((c) => ({ say: "One concept.", add: [c] })), { say: "Key idea.", add: [{ type: "footer" as const, text: "Six ideas, two groups." }] }] };
    const sixOut: string[] = [];
    for (const layout of [undefined, "portrait", "landscape"] as const) {
      const lesson = playBoard(six, layout);
      const shot = lesson.shots[0], els = fromShot(shot), foot = els.find((e) => e.text === "Six ideas, two groups.")!;
      const low = Math.max(...els.filter((e) => e.y < foot.y - 20).map((e) => e.y + e.h)); // the cards, not the footer and its marker
      if ((shot.h ?? H) - low > 130) sixOut.push(`six concepts ${layout ?? "drawn"}: ${Math.round((shot.h ?? H) - low)} empty under the cards`);
      sixOut.push(...reviewLesson(lesson, six.steps, "concepts").filter((f) => GEOMETRY.has(f.kind)).map((f) => `six concepts ${layout ?? "drawn"}: ${f.kind} ${f.detail}`));
    }
    assert.deepEqual(sixOut, [], `\n${sixOut.join("\n")}`);
    const sixSrc = { title: "t", header: { board: { ...six, steps: undefined } }, steps: six.steps };
    assert.ok(Math.abs(aspect(bestFilm(sixSrc, 0.66)) - 0.66) < 0.03, "six concepts fill a tall video");
    assert.ok(aspect(bestFilm(sixSrc, 2.3)) > 1.9, "six concepts fill a wide video");
    assert.ok(aspect(bestFilm(sixSrc, 1.6)) > 1.05, "six concepts page: two rows, no empty third");
  }
  console.log(`layout checks passed (${Object.keys(SAMPLES).length} styles)`);
});
