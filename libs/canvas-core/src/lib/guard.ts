// C3.2a: the independent scope guard (03-c3-structured-ai-editing.spec.md revision 3, §4.3, CR-1). It compares every
// byte of the document before and after an edit against what the member authorised at submit: the scope from their own
// action and the op kinds staged. It never reads the plan or the engine's report, so a faulty engine (or planner) that
// changes anything else, or misreports what it changed, is caught here. Kinds decide which fields may change, never
// which objects. Structural ops (§4.4 S4-S7, C3.2b) may add, retire or reorder whole scenes of a whole-story scope;
// every kept frame and element may then only move along `x` with its frame (the footer with the last frame).
import { PAGE_GAP_X } from "./compile";
import { canonical, SCENE_OWNER, STYLE_KEYS, type CanvasDocument2, type CanvasElement, type Frame, type Lesson } from "./document";
import { sceneOf, TEXT_FIELDS, type OpKind, type Scope } from "./edit-plan";

export type Authorised = { projectId: string; story: string; scope: Scope; ops: OpKind[] }; // captured by the Studio at submit, before any plan exists
export type Guarded = { ok: true } | { ok: false; reason: "SCOPE_WIDENS"; at: string };

const MEANING: readonly OpKind[] = ["setText", "setNarration", "setSceneTheme", "setStoryTheme"];
const SURFACE = ["paper", "glow", "wash", "edited"];
const json = (v: unknown) => JSON.stringify(canonical(v));
const same = (a: unknown, b: unknown) => json(a) === json(b);
type Rec = Record<string, unknown>;
// the keys whose values differ between two objects (a key missing on one side counts)
const diff = (a: object, b: object) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same((a as Rec)[k], (b as Rec)[k]));

export function scopeGuard(before: CanvasDocument2, after: CanvasDocument2, a: Authorised): Guarded {
  const fail = (at: string): Guarded => ({ ok: false, reason: "SCOPE_WIDENS", at });
  const has = (k: OpKind) => a.ops.includes(k), meaning = MEANING.some(has), styled = has("setStyle") || has("resetToGenerated"); // a meaning op restyles only the owners it recompiles (below)
  const story = "story" in a.scope, key = a.story, structural = story && (has("insertScene") || has("removeScene") || has("moveScene"));

  // document level and every other story: canonical-equal
  if (!same({ ...before, elements: 0, frames: 0, lessons: 0 }, { ...after, elements: 0, frames: 0, lessons: 0 })) return fail("document");
  if (!same(before.lessons.map((l) => l.key), after.lessons.map((l) => l.key))) return fail("lessons");
  const l0 = before.lessons.find((l) => l.key === key), l1 = after.lessons.find((l) => l.key === key);
  if (!l0 || !l1) return fail(`lessons[${key}]`);
  for (const [i, l] of before.lessons.entries()) if (l.key !== key && !same(l, after.lessons[i])) return fail(`lessons[${l.key}]`);
  if (!same(before.frames.filter((f) => f.lesson !== key), after.frames.filter((f) => f.lesson !== key))) return fail("frames");

  // the story's frames: the same ones in the same order, unless a structural kind allows a new, retired or moved scene
  const f0 = before.frames.filter((f) => f.lesson === key), f1 = after.frames.filter((f) => f.lesson === key);
  const ids0 = f0.map((f) => f.id), ids1 = f1.map((f) => f.id), added = new Set(ids1.filter((id) => !ids0.includes(id))), removed = new Set(ids0.filter((id) => !ids1.includes(id)));
  const kept0 = ids0.filter((id) => !removed.has(id)), kept1 = ids1.filter((id) => !added.has(id));
  if ((added.size && !(structural && has("insertScene"))) || (removed.size && !(structural && has("removeScene"))) || (!same(kept0, kept1) && !(structural && has("moveScene")))) return fail(`frames[${key}]`);
  const at1 = new Map(f1.map((f) => [f.id, f]));
  const scenes = new Set(story ? f0.map((f) => f.id) : "scenes" in a.scope ? a.scope.scenes : []);
  const picked = !story && "scenes" in a.scope && a.scope.elements ? new Set(a.scope.elements) : undefined;
  const frameKeys = new Set([...(has("setSceneSurface") || has("resetToGenerated") || has("setSceneTheme") || has("setStoryTheme") ? SURFACE : []), ...(has("setDuration") ? ["durationMs"] : []), ...(has("setSceneTheme") || has("setStoryTheme") ? ["theme"] : [])]);
  if (structural) {
    frameKeys.add("x");
    // S4-S6: the story's pages are laid out again from its first page's origin, each one page gap after the last (compile.ts)
    for (const [i, f] of f1.entries()) {
      const want = i ? f1[i - 1].x + f1[i - 1].w + PAGE_GAP_X : f0[0].x;
      if (!(Math.abs(f.x - want) < 1e-6)) return fail(`frames[${f.id}].x`);
    }
  }
  for (const f of f0) {
    const n = at1.get(f.id);
    if (!n) continue; // retired by removeScene (checked above)
    const d = diff(f, n);
    if (!d.length) continue;
    if (!scenes.has(f.id)) return fail(`frames[${f.id}]`);
    const bad = d.find((k) => !frameKeys.has(k));
    if (bad) return fail(`frames[${f.id}].${bad}`);
  }

  // the story entry: key, header, pictures, intro and look stay; the theme only by a whole-story theme op
  const themeOk = story && has("setStoryTheme");
  // setText on words the header draws: a board's page title or subtitle (every page in the scope: the header is drawn on
  // each), or a card the header adds (its own scenes in the scope); nothing else of the header changes. A selection never
  const h0 = (l0.header ?? null) as Rec | null, h1 = (l1.header ?? null) as Rec | null, b0 = h0?.board as Rec | undefined, b1 = h1?.board as Rec | undefined;
  const boardText = !same(b0, b1);
  const headerOk = (() => {
    if (!has("setText") || picked || !h0 || !h1) return false;
    const a0 = (Array.isArray(h0.add) ? h0.add : []) as Rec[], a1 = (Array.isArray(h1.add) ? h1.add : []) as Rec[];
    if (a0.length !== a1.length) return false;
    const strip = (i: Rec) => { const o = { ...i }; for (const f of TEXT_FIELDS[String(i.type)] ?? []) delete o[f]; return o; };
    const drawnIn = (id: string) => before.elements.filter((e) => e.of?.[0] === key && e.of[1] === id).map((e) => sceneOf(e, f0) ?? "?");
    for (const [n, i] of a0.entries()) if (!same(i, a1[n]) && (i.type !== "box" || !same(strip(i), strip(a1[n])) || drawnIn(String(i.id)).some((x) => !scenes.has(x)))) return false;
    if (boardText && (!b0 || !b1 || !f0.every((f) => scenes.has(f.id)))) return false;
    return same({ ...h0, add: 0, board: b0 && { ...b0, title: 0, subtitle: 0 } }, { ...h1, add: 0, board: b1 && { ...b1, title: 0, subtitle: 0 } });
  })();
  for (const k of diff(l0, l1)) {
    if (k === "header" && headerOk) continue;
    if (k === "intro" && ((headerOk && !same(l0.header, l1.header)) || themeOk)) continue; // the header redrawn: its words issue new ids (checked as elements below)
    if (k === "theme" && themeOk) continue;
    if (k === "next" && (meaning || structural) && l1.next >= l0.next) continue; // new ids come only from the counter
    if ((k === "items" && (has("setText") || structural)) || (k === "steps" && (meaning || structural))) continue; // checked below
    return fail(`lessons[${key}].${k}`);
  }
  // an element of the story (or a learner's own one drawn on a scene of it) in a scene of the scope and, given a selection, in it.
  // Other stories' elements never are; with the whole story, every element of it is
  const inScope = (e: CanvasElement | undefined, frames: Frame[]) => {
    if (!e || (e.of && e.of[0] !== key)) return false;
    if (story && e.of) return true;
    return scenes.has(sceneOf(e, frames) ?? "") && (!picked || picked.has(e.id));
  };
  const ownerScenes = (doc: CanvasDocument2, frames: Frame[], owner: string) => doc.elements.filter((e) => e.of?.[0] === key && e.of[1] === owner).map((e) => sceneOf(e, frames) ?? "?");
  const ownerOf = (it: Lesson["items"][number]) => (it.type === "link" ? `link:${it.from}>${it.to}` : it.type === "footer" ? "footer" : it.id);
  if (!same(l0.items, l1.items)) {
    if (!structural && l0.items.length !== l1.items.length) return fail(`lessons[${key}].items`);
    const by1 = new Map(l1.items.map((it) => [ownerOf(it), it])), by0 = new Map(l0.items.map((it) => [ownerOf(it), it]));
    for (const [i, it] of l0.items.entries()) {
      const owner = ownerOf(it), n = structural ? by1.get(owner) : l1.items[i];
      if (!n) { if (it.type !== "scene" || !has("removeScene") || ownerScenes(before, f0, owner).some((s) => !removed.has(s))) return fail(`lessons[${key}].items[${i}]`); continue; } // a removed scene's own item
      if (same(it, n)) continue;
      if (!has("setText") || picked || it.type !== n.type || diff(it, n).some((k) => !(TEXT_FIELDS[it.type] ?? []).includes(k as never)) || [...ownerScenes(before, f0, owner), ...ownerScenes(after, f1, owner)].some((s) => !scenes.has(s))) return fail(`lessons[${key}].items[${i}]`);
    }
    for (const [i, it] of l1.items.entries()) if (!by0.has(ownerOf(it)) && (!structural || it.type !== "scene" || !has("insertScene") || ownerScenes(after, f1, ownerOf(it)).some((s) => !added.has(s)))) return fail(`lessons[${key}].items+${i}`); // a new scene's own item, drawn in the new frame only
  }
  const e0 = new Map(before.elements.map((e) => [e.id, e])), e1 = new Map(after.elements.map((e) => [e.id, e]));
  // the owners a meaning op recompiles: a theme op redraws its scenes; setText only the owners whose text changed (an item,
  // or the footer, whose text is its rows); setNarration redraws no element
  const themed = has("setSceneTheme") || has("setStoryTheme"), rowsOf = (d: CanvasDocument2) => d.elements.filter((e) => e.of?.[0] === key && e.of[1] === "footer" && e.type === "text").map((e) => e.text ?? "").join(" ").replace(/\s+/g, " ").trim();
  const texted = new Set(has("setText") ? [...l0.items.filter((it) => { const n = l1.items.find((x) => ownerOf(x) === ownerOf(it)); return n && !same(it, n); }).map(ownerOf), ...(rowsOf(before) !== rowsOf(after) ? ["footer"] : []), ...(headerOk && boardText ? f0.map((f) => `${SCENE_OWNER}${f.id}`) : [])] : []);
  const recompiled = (e: CanvasElement) => !!e.of && (themed || texted.has(e.of[1])); // a member's own drawing is never redrawn
  if (!same(l0.steps, l1.steps)) {
    if (!structural && l0.steps.length !== l1.steps.length) return fail(`lessons[${key}].steps`);
    const stepScenes = (l: Lesson, k: number, doc: CanvasDocument2, frames: Frame[], els: Map<string, CanvasElement>) =>
      [...l.steps[k].show.map((id) => { const e = els.get(id); return e ? sceneOf(e, frames) ?? "?" : "?"; }), ...l.steps[k].items.flatMap((o) => ownerScenes(doc, frames, o))];
    // structural: a step is the same step when it adds the same owners (its scene moved with it); otherwise by position
    // the header's narration step (no items, first) stays first
    const match = (k: number) => (!structural ? k : !l0.steps[k].items.length ? (k === 0 && l1.steps[0] && !l1.steps[0].items.length ? 0 : -1) : l1.steps.findIndex((s) => same(s.items, l0.steps[k].items)));
    const matched = new Set<number>();
    for (const [k, s] of l0.steps.entries()) {
      const j = match(k);
      if (j < 0) { if (!s.items.length || stepScenes(l0, k, before, f0, e0).some((x) => !removed.has(x))) return fail(`lessons[${key}].steps[${k}]`); continue; } // the step of a removed scene
      matched.add(j);
      const d = diff(s, l1.steps[j]);
      if (!d.length) continue;
      if (picked || [...stepScenes(l0, k, before, f0, e0), ...stepScenes(l1, j, after, f1, e1)].some((x) => !scenes.has(x) && !added.has(x))) return fail(`lessons[${key}].steps[${k}]`);
      const bad = d.find((x) => !(x === "say" && has("setNarration")) && !(x === "show" && meaning));
      if (bad) return fail(`lessons[${key}].steps[${k}].${bad}`);
    }
    for (const [j] of l1.steps.entries()) if (!matched.has(j) && (!l1.steps[j].items.length || stepScenes(l1, j, after, f1, e1).some((x) => !added.has(x)))) return fail(`lessons[${key}].steps+${j}`); // the step of a new scene
  }

  // elements: outside the scope canonical-equal; inside it only the fields the staged kinds may change
  if (!meaning && !structural && !same(before.elements.map((e) => e.id), after.elements.map((e) => e.id))) return fail("elements"); // nothing issued, retired or reordered
  const lastOf = (ids: string[]) => ids[ids.length - 1];
  for (const e of before.elements) {
    const n = e1.get(e.id);
    if (!inScope(e, f0)) { if (!n || !same(e, n)) return fail(`elements[${e.id}]`); continue; }
    if (!n) { if (e.of?.[0] !== key || !(recompiled(e) || (structural && removed.has(sceneOf(e, f0) ?? "")))) return fail(`elements[${e.id}]`); continue; } // retired by a recompile of its owner, or with its scene
    if (e.type !== n.type || !same(e.of, n.of)) return fail(`elements[${e.id}].of`); // an id never changes what it is
    if (!inScope(n, f1)) return fail(`elements[${e.id}]`);
    const d = diff(e, n);
    if (!d.length) continue;
    if (recompiled(e)) continue; // a recompiled owner's elements, inside the scope
    if (structural && e.of) {
      // S4-S6: an element moves only along x, exactly as far as its frame; only the footer changes frame, to the last one
      const s0 = sceneOf(e, f0) ?? "?", s1 = sceneOf(n, f1) ?? "?", footer = e.of[1] === "footer";
      if (s0 !== s1 && !(footer && s0 === lastOf(ids0) && s1 === lastOf(ids1))) return fail(`elements[${e.id}].scene`);
      const dx = (at1.get(s1)?.x ?? NaN) - (f0.find((f) => f.id === s0)?.x ?? NaN);
      if (!(Math.abs(n.x - e.x - dx) < 1e-6)) return fail(`elements[${e.id}].x`); // recompiled positions carry float noise
    }
    // a relocated footer (§4.4 S4-S6) is redrawn for its new page: only its seed and its compiled ink (`stroke`, never a
    // user-edited one) follow the stage, as the compiler does; any other key must stay byte-identical (F-C3.2b-1)
    const relocated = structural && e.of?.[1] === "footer" && sceneOf(e, f0) !== sceneOf(n, f1);
    const restaged = (k: string) => relocated && (k === "seed" || (k === "stroke" && !e.edited?.includes("stroke")));
    const bad = d.find((k) => !(structural && (k === "x" || k === "made" || restaged(k))) && !(styled && ((STYLE_KEYS as readonly string[]).includes(k) || k === "edited")));
    if (bad) return fail(`elements[${e.id}].${bad}`);
    if (!has("resetToGenerated") && e.of) {
      if ((e.edited ?? []).some((k) => !n.edited?.includes(k))) return fail(`elements[${e.id}].edited`); // a user key only leaves by a reset
      const unrecorded = d.find((k) => (STYLE_KEYS as readonly string[]).includes(k) && !n.edited?.includes(k as never) && !restaged(k));
      if (unrecorded) return fail(`elements[${e.id}].${unrecorded}`); // a style change the element does not record (S1)
    }
  }
  for (const n of after.elements) if (!e0.has(n.id) && (picked || n.of?.[0] !== key || !inScope(n, f1) || !(recompiled(n) || (structural && added.has(sceneOf(n, f1) ?? ""))))) return fail(`elements[${n.id}]`); // issued: inside the scope, by a recompile or with a new scene
  return { ok: true };
}
