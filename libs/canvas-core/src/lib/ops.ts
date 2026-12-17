// C3.2a: the deterministic edit engine (03-c3-structured-ai-editing.spec.md revision 3, §4.2, §4.5). applyOps runs a
// parsed plan on a working copy of a format-2 document: property ops write the element or frame directly (and record the
// user's keys in `edited`); meaning ops change the story's source and recompile only the owners they are about, through
// recompileLesson2 with the plan's scenes as its scope. Any refusal returns its reason and leaves the input untouched
// (R2). Pure: no clock, randomness or I/O (R12); new ids only from the lesson counter. The independent scope guard
// (guard.ts) runs after this, never inside it.
import { ownerOf, type Item } from "./board";
import { compileLesson, recompileLesson2, sameScenes, scriptOf, type LessonSource } from "./compile";
import { contrast } from "./design";
import { canonical, fingerprint, parseCanvasDocument2, SCENE_OWNER, STYLE_KEYS, SURFACE_KEYS, type AnyCanvasDocument, type CanvasDocument2, type CanvasElement, type Frame, type MadeKey, type SurfaceKey } from "./document";
import { eligibility, PAGE_ITEM, RESET_KEYS, sceneOf, STRUCTURAL_OPS, TEXT_FIELDS, type EditPlan, type Op, type SceneId, type Scope, type Target, type ThemeKey } from "./edit-plan";
import type { Kind } from "./elements";
import { checkIdentity, EMPTY_FLOOR } from "./identity";
import { filmOf, STORY_MAX_SECONDS } from "./timeline";

export type Loss = {
  kind: "style" | "surface" | "sceneTheme" | "storyOverride" | "duration" | "retiredScene" | "retiredElement" | "text";
  target: string; property?: string; old?: unknown; proposed?: unknown | null; // null = removed
};
// §4.5: text changes are listed for transparency; only a member's own change replaced needs their confirmation (a
// user-edited text arrives as a style loss of its element's "text")
export const mustConfirm = (losses: readonly Loss[]) => losses.some((l) => l.kind !== "text");
export type OpsReport = { changed: { scenes: SceneId[]; elements: string[] }; issued: string[]; retired: string[]; relocated: string[]; losses: Loss[] };
export type OpsReason = "FORMAT_REQUIRED" | "UNKNOWN_STORY" | "UNKNOWN_TARGET" | "UNSUPPORTED_TARGET" | "OUT_OF_SCOPE" | "SCOPE_WIDENS"
  | "STRUCTURE_UNSUPPORTED" | "SHARED_OWNER" | "LAST_SCENE" | "STORY_TOO_LONG" | "LOW_CONTRAST" | "OP_CONFLICT" | "NO_CHANGE";
// reason: an OpsReason, a compiler scene reason passed through (SCENE_*), or INVALID_RESULT
export type OpsResult = ({ ok: true; document: CanvasDocument2 } & OpsReport) | { ok: false; reason: string; at?: string; scenes?: SceneId[] };

// R3: the style keys each element type takes. A key outside its type's row refuses the whole plan (never a silent skip)
type PlanStyle = Extract<Op, { op: "setStyle" }>["style"];
const STYLE_FOR: Record<keyof PlanStyle, readonly Kind[]> = {
  stroke: ["rect", "diamond", "ellipse", "arrow", "line", "draw", "text", "table", "note", "path"],
  fill: ["rect", "diamond", "ellipse", "note"],
  font: ["text"], size: ["text"], bold: ["text"],
  opacity: ["rect", "diamond", "ellipse", "arrow", "line", "draw", "text", "table", "note", "path", "anim", "node"],
};
const DEFAULT_PAPER = "#ffffff";
const LENGTHENING = new Set<Op["op"]>(["setDuration", "setNarration", "setText", "insertScene", "moveScene", "removeScene"]); // a new scene adds its own time; a reorder moves the closing tail onto another scene
const MIN_CONTRAST = 3;
// R9 marks: text, and the stroke-only marks whose ink is all there is of them (a filled shape's outline is not)
const INKED = new Set<string>(["text", "line", "arrow", "draw", "path"]);
const HEX = /^#[0-9a-f]{6}$/i;

class Refused extends Error { constructor(readonly reason: string, readonly at?: string, readonly scenes?: SceneId[]) { super(reason); } }
const no = (reason: string, at?: string, scenes?: SceneId[]): never => { throw new Refused(reason, at, scenes); };
const json = (v: unknown) => JSON.stringify(canonical(v));
const same = (a: unknown, b: unknown) => json(a) === json(b);
type Rec = Record<string, unknown>;

export function applyOps(doc: AnyCanvasDocument, plan: EditPlan): OpsResult {
  if (doc.format !== 2) return { ok: false, reason: "FORMAT_REQUIRED" }; // R1
  try {
    return run(doc, plan);
  } catch (e) {
    if (e instanceof Refused) return { ok: false, reason: e.reason, ...(e.at !== undefined && { at: e.at }), ...(e.scenes && { scenes: e.scenes }) };
    throw e;
  }
}

function run(input: CanvasDocument2, plan: EditPlan): OpsResult {
  const key = plan.base.story;
  if (!input.lessons.some((l) => l.key === key) || !input.frames.some((f) => f.lesson === key)) no("UNKNOWN_STORY");
  let d: CanvasDocument2 = structuredClone(input); // R2: the input is never written
  const scope = inScope(d, key, plan.scope), losses: Loss[] = [], written = new Map<string, string>(), issued: string[] = [], retired: string[] = [], relocated: string[] = [];
  const inked: [string, string][] = [], painted: [SceneId, string, string | undefined][] = [], reinked: [string, string, unknown][] = [];
  const lose = (l: Loss) => { if (!losses.some((x) => x.kind === l.kind && x.target === l.target && x.property === l.property)) losses.push(l); };
  // R8: one value per key and target across the plan
  const write = (target: string, k: string, v: unknown) => { const id = `${target}\u0000${k}`, was = written.get(id), now = json(v); if (was !== undefined && was !== now) no("OP_CONFLICT", `${target}.${k}`); written.set(id, now); };

  plan.ops.forEach((op, i) => {
    const at = `ops[${i}]`;
    if (STRUCTURAL_OPS.includes(op.op)) { d = restructure(d, key, op as Structural, plan.scope, at, issued, retired, relocated, lose); return; }
    switch (op.op) {
      case "setStyle": {
        const els = elementsOf(d, key, op.target, scope, at);
        if (!els.length) no("UNKNOWN_TARGET", `${at}.target`);
        for (const k of Object.keys(op.style) as (keyof PlanStyle)[]) if (els.some((e) => !STYLE_FOR[k].includes(e.type))) no("UNSUPPORTED_TARGET", `${at}.style.${k}`);
        for (const e of els) {
          for (const [k, raw] of Object.entries(op.style) as [keyof PlanStyle, unknown][]) {
            const v = k === "opacity" ? Math.round((raw as number) * 100) : raw; // the plan says 0.1..1; elements store 0-100
            write(e.id, k, v);
            if (k === "stroke" && INKED.has(e.type)) inked.push([e.id, `${at}.style.stroke`]); // R9: checked on the final surface
            setKey(d, e.id, k, v, lose);
          }
        }
        break;
      }
      case "resetToGenerated": {
        const ink = new Map(d.elements.map((e) => [e.id, e.stroke])), paper = new Map(d.frames.map((f) => [f.id, f.paper]));
        for (const [id, k] of reset(d, key, op.target, op.keys ?? [...RESET_KEYS], scope, at, lose)) {
          write(id, k, "\u0000generated");
          if (k === "stroke" && ink.has(id)) reinked.push([id, at, ink.get(id)]); // R9: a restored ink, against the final paper
          if (k === "paper") painted.push([id, at, paper.get(id)]); // R9: a restored paper, against the text on it
        }
        break;
      }
      case "setSceneSurface": {
        const f = sceneIn(d, key, op.scene, scope, at);
        for (const [k, v] of Object.entries(op.surface) as [SurfaceKey, string][]) {
          write(f.id, k, v);
          if (f[k] === v) continue;
          if (k === "paper") painted.push([f.id, `${at}.surface.paper`, f.paper]); // R9: the text already on it, checked below
          if (f.edited?.includes(k)) lose({ kind: "surface", target: f.id, property: k, old: f[k], proposed: v });
          f[k] = v;
          f.edited = [...new Set([...(f.edited ?? []), k])].sort() as SurfaceKey[];
        }
        break;
      }
      case "setDuration": {
        const f = sceneIn(d, key, op.scene, scope, at);
        write(f.id, "durationMs", op.durationMs);
        if ((f.durationMs ?? null) === op.durationMs) break;
        if (f.durationMs !== undefined) lose({ kind: "duration", target: f.id, old: f.durationMs, proposed: op.durationMs });
        if (op.durationMs === null) delete f.durationMs; else f.durationMs = op.durationMs;
        break;
      }
      case "setText": {
        // the footer is not a lesson item: its text is its rows (as scopeSummary and scriptOf read it)
        const rows = op.item === "footer" ? d.elements.filter((e) => e.of?.[0] === key && e.of[1] === "footer" && e.type === "text").map((e) => e.text ?? "") : [];
        if (op.item === PAGE_ITEM) { // a board's page title or subtitle: its header, redrawn on its pages
          const board = ((lessonOf(d, key).header as Rec | null)?.board ?? null) as Rec | null, k = op.field === "sub" ? "subtitle" : "title";
          if (!board || typeof board.title !== "string" || (op.field !== "title" && op.field !== "sub")) no("UNKNOWN_TARGET", `${at}.item`);
          const pages = framesOf(d, key).map((f) => f.id);
          const out = pages.filter((f) => !scope.scenes.includes(f)); // drawn on every page: the scope holds them all (R5)
          if (!pages.length || out.length) no("SCOPE_WIDENS", at, out);
          write(op.item, op.field, op.text);
          const old = (board as Rec)[k];
          if (old === op.text) break;
          lose({ kind: "text", target: op.item, property: op.field, old: (old as string | undefined) ?? null, proposed: op.text });
          d = recompile(d, key, (src) => { const h = src.header as Rec; h.board = { ...(h.board as Rec), [k]: op.text }; }, pages.map((f) => `${SCENE_OWNER}${f}`), scope, at, issued, retired, lose);
          break;
        }
        const item = op.item === "footer" ? (rows.length ? ({ type: "footer", text: rows.join(" ").replace(/\s+/g, " ").trim() } as Item) : no("UNKNOWN_TARGET", `${at}.item`))
          : lessonOf(d, key).items.find((x) => ownerOf(x) === op.item) ?? no("UNKNOWN_TARGET", `${at}.item`);
        if (!TEXT_FIELDS[item.type]?.includes(op.field)) no("UNSUPPORTED_TARGET", `${at}.field`);
        widens(d, key, op.item, scope, at); // R5
        write(op.item, op.field, op.text);
        const old = (item as Rec)[op.field];
        if (old === op.text) break;
        lose({ kind: "text", target: op.item, property: op.field, old: old ?? null, proposed: op.text });
        d = recompile(d, key, (src) => editItem(src, op.item, op.field, op.text, at), [op.item], scope, at, issued, retired, lose);
        break;
      }
      case "setNarration": {
        const f = sceneIn(d, key, op.scene, scope, at), j = stepOf(d, key, f, at), old = lessonOf(d, key).steps[j.lesson].say;
        write(f.id, "say", op.text);
        if (old === op.text) break;
        lose({ kind: "text", target: f.id, property: "say", old, proposed: op.text });
        d = recompile(d, key, (src) => { src.steps[j.source] = { ...(src.steps[j.source] as Rec), say: op.text }; }, [], scope, at, issued, retired, lose);
        break;
      }
      case "setSceneTheme": {
        const f = sceneIn(d, key, op.scene, scope, at), was: Rec = f.theme ?? {}, now: Rec = op.theme === null ? {} : { ...was, ...op.theme };
        for (const k of op.theme === null ? Object.keys(was) : Object.keys(op.theme)) write(f.id, `theme.${k}`, now[k] ?? null);
        for (const [k, v] of Object.entries(was)) if (!same(now[k], v)) lose({ kind: "sceneTheme", target: f.id, property: k, old: v, proposed: now[k] ?? null });
        if (same(was, now)) break;
        if (Object.keys(now).length) f.theme = now; else delete f.theme;
        d = recompile(d, key, () => undefined, [...ownersIn(d, key, f.id), `${SCENE_OWNER}${f.id}`], scope, at, issued, retired, lose);
        break;
      }
      case "setStoryTheme": {
        if (!("story" in plan.scope)) no("OUT_OF_SCOPE", at, scope.scenes); // the story theme reaches every scene (§4.3)
        const was: Rec = lessonOf(d, key).theme ?? {}, now: Rec = { ...was, ...op.theme }, drop = op.replaceSceneOverrides ?? [];
        for (const [k, v] of Object.entries(op.theme)) write(key, `theme.${k}`, v);
        let dropped = false;
        for (const f of framesOf(d, key)) {
          if (!f.theme) continue;
          const t: Rec = { ...f.theme };
          for (const k of drop as ThemeKey[]) if (t[k] !== undefined) { lose({ kind: "storyOverride", target: f.id, property: k, old: t[k], proposed: null }); delete t[k]; dropped = true; }
          if (Object.keys(t).length) f.theme = t; else delete f.theme;
        }
        if (same(was, now) && !dropped) break;
        d = recompile(d, key, (src) => { src.theme = now; }, undefined, scope, at, issued, retired, lose);
        break;
      }
    }
  });

  // R9: every text ink the plan sets, against its scene's surface after the whole plan (a background op may come later)
  for (const [id, at] of inked) {
    const e = d.elements.find((x) => x.id === id);
    if (e && HEX.test(e.stroke ?? "") && contrast(e.stroke, frameOf(d, key, e)?.paper ?? DEFAULT_PAPER) < MIN_CONTRAST) no("LOW_CONTRAST", at);
  }
  // R9: ink the compiler draws anew (new words, a redrawn owner) on a paper the member chose: the preset ink was meant for
  // the generated paper, so on the member's own paper it must still read
  {
    // and a recompile (a theme, new words) never turns an owner's readable ink unreadable on its paper, whoever chose it
    const was = new Map(input.elements.map((e) => [e.id, e.stroke])), frames = framesOf(d, key), frames0 = framesOf(input, key);
    const paper0 = (e: CanvasElement) => frames0.find((x) => x.id === sceneOf(e, frames0))?.paper ?? DEFAULT_PAPER;
    const readable = new Set(input.elements.filter((e) => e.of?.[0] === key && INKED.has(e.type) && HEX.test(e.stroke ?? "") && contrast(e.stroke as string, paper0(e)) >= MIN_CONTRAST).map((e) => `${(e.of as [string, string])[1]}|${e.stroke}`));
    for (const e of d.elements) {
      if (!e.of || e.of[0] !== key || !INKED.has(e.type) || !HEX.test(e.stroke ?? "") || e.edited?.includes("stroke") || was.get(e.id) === e.stroke) continue;
      const f = frames.find((x) => x.id === sceneOf(e, frames)), low = contrast(e.stroke as string, f?.paper ?? DEFAULT_PAPER) < MIN_CONTRAST;
      const before = input.elements.find((x) => x.id === e.id);
      const lost = before ? HEX.test(before.stroke ?? "") && contrast(before.stroke as string, paper0(before)) >= MIN_CONTRAST : readable.has(`${e.of[1]}|${e.stroke}`); // it read before (a new word: its owner's same ink did)
      const kept = input.elements.some((x) => x.of?.[0] === key && x.of[1] === e.of?.[1] && x.stroke === e.stroke && sceneOf(x, frames0) === sceneOf(e, frames)); // that ink already there: not made worse
      if (low && ((f?.edited?.includes("paper") && !kept) || lost)) no("LOW_CONTRAST", `elements[${e.id}]`);
    }
  }
  // a reset ink that was readable and no longer is (compiled ink meant for its own card is not the reset's doing)
  for (const [id, at, was] of reinked) {
    const e = d.elements.find((x) => x.id === id), p = e && (frameOf(d, key, e)?.paper ?? DEFAULT_PAPER);
    if (e && p && INKED.has(e.type) && HEX.test(e.stroke ?? "") && typeof was === "string" && HEX.test(was) && contrast(was, p) >= MIN_CONTRAST && contrast(e.stroke, p) < MIN_CONTRAST) no("LOW_CONTRAST", at);
  }
  // R9: a new paper never makes the scene's readable text unreadable (text that was already below the floor, such as ink on
  // its own card, is not the paper's doing)
  for (const [id, at, was] of painted) {
    const now = d.frames.find((f) => f.id === id)?.paper ?? DEFAULT_PAPER, frames = framesOf(d, key);
    // ink on a solid card reads against the card, not the paper (a box's subtitle, a link's label)
    const onCard = (e: CanvasElement) => d.elements.some((r) => r !== e && (r.type === "rect" || r.type === "note") && HEX.test(r.fill ?? "") && (r.opacity ?? 1) >= 0.9 && sceneOf(r, frames) === id
      && r.x <= e.x && r.y <= e.y && r.x + r.w >= e.x + e.w && r.y + r.h >= e.y + e.h);
    for (const e of d.elements) if (INKED.has(e.type) && HEX.test(e.stroke ?? "") && (!e.of || e.of[0] === key) && sceneOf(e, frames) === id
      && contrast(e.stroke, was ?? DEFAULT_PAPER) >= MIN_CONTRAST && contrast(e.stroke, now) < MIN_CONTRAST && !onCard(e)) no("LOW_CONTRAST", at);
  }
  // R11: a valid document, identities kept, losses, and a real change
  const parsed = parseCanvasDocument2(d);
  if (!parsed.ok) no("INVALID_RESULT", (parsed as { at: string }).at);
  d = (parsed as { document: CanvasDocument2 }).document;
  const id = checkIdentity(EMPTY_FLOOR, input, d);
  if (!id.ok) no("INVALID_RESULT", (id as { at: string }).at);
  const gone = new Set(retired);
  if (d.elements.some((e) => gone.has(e.id))) no("INVALID_RESULT", "retired");
  const changed = changedOf(input, d, key);
  if (!changed.elements.length && !changed.scenes.length && same(input.lessons, d.lessons) && same(input.frames, d.frames)) no("NO_CHANGE");
  if (plan.ops.some((o) => LENGTHENING.has(o.op)) && lengthens(input, d, key)) no("STORY_TOO_LONG"); // R10: only ops that can lengthen a story build its film
  return { ok: true, document: d, changed, issued, retired, relocated: [...new Set(relocated)], losses };
}

// ---- scope and targets ----
type InScope = { scenes: SceneId[]; elements?: Set<string> };
function inScope(d: CanvasDocument2, key: string, s: Scope): InScope {
  const frames = framesOf(d, key).map((f) => f.id);
  if ("story" in s) return { scenes: frames };
  const bad = s.scenes.find((x) => !frames.includes(x));
  if (bad) no("UNKNOWN_TARGET", `scope.scenes.${bad}`);
  return { scenes: s.scenes, ...(s.elements && { elements: new Set(s.elements) }) };
}
const lessonOf = (d: CanvasDocument2, key: string) => d.lessons.find((l) => l.key === key) ?? no("UNKNOWN_STORY");
const framesOf = (d: CanvasDocument2, key: string) => d.frames.filter((f) => f.lesson === key);
const frameOf = (d: CanvasDocument2, key: string, e: CanvasElement) => { const s = sceneOf(e, framesOf(d, key)); return d.frames.find((f) => f.id === s); };
function sceneIn(d: CanvasDocument2, key: string, id: SceneId, scope: InScope, at: string): Frame {
  const f = d.frames.find((x) => x.id === id && x.lesson === key) ?? no("UNKNOWN_TARGET", `${at}.scene`);
  if (!scope.scenes.includes(id)) no("OUT_OF_SCOPE", `${at}.scene`, [id]);
  return f;
}
// the elements a target names: every element drawn in the scene (within a selection), or the listed ones; each
// inside the scope. Picture parts are drawn by their card and are never a style target of their own
function elementsOf(d: CanvasDocument2, key: string, t: Target, scope: InScope, at: string): CanvasElement[] {
  const frames = framesOf(d, key);
  if ("scene" in t) {
    sceneIn(d, key, t.scene, scope, at);
    return d.elements.filter((e) => (e.of ? e.of[0] === key && !e.of[2] : true) && sceneOf(e, frames) === t.scene && (!scope.elements || scope.elements.has(e.id))); // a learner's own element on the scene too
  }
  return t.elements.map((id, k) => {
    const e = d.elements.find((x) => x.id === id);
    if (!e || (e.of && (e.of[0] !== key || e.of[2]))) return no("UNKNOWN_TARGET", `${at}.target.elements[${k}]`); // a learner's own element (no owner) placed on a scene too
    const s = sceneOf(e, frames);
    if (!s || !scope.scenes.includes(s) || (scope.elements && !scope.elements.has(id))) no("OUT_OF_SCOPE", `${at}.target.elements[${k}]`, s ? [s] : undefined);
    return e;
  });
}
const ownersIn = (d: CanvasDocument2, key: string, scene: SceneId) => [...new Set(d.elements.filter((e) => e.of?.[0] === key && !e.of[1].startsWith(SCENE_OWNER) && sceneOf(e, framesOf(d, key)) === scene).map((e) => (e.of as [string, string])[1]))];
// R5: an owner drawn in a scene outside the scope cannot be changed (SCOPE_WIDENS, naming those scenes)
function widens(d: CanvasDocument2, key: string, owner: string, scope: InScope, at: string) {
  const frames = framesOf(d, key), out = new Set<SceneId>();
  for (const e of d.elements) if (e.of?.[0] === key && e.of[1] === owner) { const s = sceneOf(e, frames); if (!s || !scope.scenes.includes(s)) out.add(s ?? "?"); }
  if (out.size) no("SCOPE_WIDENS", at, [...out]);
}

// ---- property writes ----
// one style key on one element: a compiler-made element records it in `edited` (S1); `made` never changes
function setKey(d: CanvasDocument2, id: string, k: string, v: unknown, lose: (l: Loss) => void) {
  const i = d.elements.findIndex((e) => e.id === id), e = d.elements[i] as CanvasElement & Rec;
  if (same(e[k], v)) return;
  if (e.edited?.includes(k as MadeKey)) lose({ kind: "style", target: id, property: k, old: e[k], proposed: v });
  const next = { ...e, [k]: v } as CanvasElement;
  if (e.of) next.edited = [...new Set([...(e.edited ?? []), k as MadeKey])].sort();
  d.elements[i] = next;
}

// R7: the named keys leave `edited` and take the compiled value again: the story compiled afresh from its source with
// its scenes kept (ids, durations, themes; not the user's surfaces), each element matched by its place among its
// owner's elements. An owner whose elements no longer line up with the compiled ones cannot be reset (fail closed)
function reset(d: CanvasDocument2, key: string, t: Target, keys: string[], scope: InScope, at: string, lose: (l: Loss) => void): [string, string][] {
  const style = keys.filter((k) => (STYLE_KEYS as readonly string[]).includes(k)), surface = keys.filter((k) => (SURFACE_KEYS as readonly string[]).includes(k)) as SurfaceKey[];
  const frame = "scene" in t ? sceneIn(d, key, t.scene, scope, at) : undefined;
  if (!style.length && !frame) no("UNSUPPORTED_TARGET", `${at}.keys`); // surface keys need a scene target
  const els = style.length ? elementsOf(d, key, t, scope, at).filter((e) => e.of && e.edited?.some((k) => style.includes(k))) : [];
  const fkeys = frame ? (frame.edited ?? []).filter((k) => surface.includes(k)) : [];
  if (!els.length && !fkeys.length) return [];
  const frames = framesOf(d, key), keep = frames.map((f) => ({ id: f.id, ...(f.durationMs !== undefined && { durationMs: f.durationMs }), ...(f.theme && { theme: f.theme }) }));
  const c = compileLesson({ key, ...sourceOf(d, key, at) }, { x: frames[0].x, y: frames[0].y }, { frames: keep });
  if (c.ok === false) return no(c.reason, at);
  const g = c as Extract<typeof c, { ok: true }>, done: [string, string][] = [];
  const own = (xs: CanvasElement[], o: string) => xs.filter((e) => e.of?.[0] === key && e.of[1] === o);
  for (const e of els) {
    const o = (e.of as [string, string])[1], mine = own(d.elements, o), made = own(g.elements, o);
    if (mine.length !== made.length || mine.some((x, i) => x.type !== made[i].type)) no("UNSUPPORTED_TARGET", `${at}.target.${e.id}`);
    const gen = made[mine.indexOf(e)] as CanvasElement & Rec, i = d.elements.indexOf(e), next: Rec & { edited?: MadeKey[] } = { ...e };
    for (const k of (e.edited ?? []).filter((x) => style.includes(x))) {
      lose({ kind: "style", target: e.id, property: k, old: next[k], proposed: gen[k] ?? null });
      if (gen[k] === undefined) delete next[k]; else next[k] = gen[k];
      done.push([e.id, k]);
    }
    const left = (next.edited ?? []).filter((k) => !style.includes(k));
    if (left.length) next.edited = left; else delete next.edited;
    d.elements[i] = next as CanvasElement;
  }
  if (frame && fkeys.length) {
    const gf = g.frames[frames.indexOf(frame)];
    for (const k of fkeys) { const v = gf[k]; lose({ kind: "surface", target: frame.id, property: k, old: frame[k], proposed: v ?? null }); if (v === undefined) delete frame[k]; else frame[k] = v; done.push([frame.id, k]); }
    const left = (frame.edited ?? []).filter((k) => !fkeys.includes(k));
    if (left.length) frame.edited = left; else delete frame.edited;
  }
  return done;
}

// ---- meaning ops: change the source, recompile the owners concerned inside the scope ----
type Src = Omit<LessonSource, "key">;
function sourceOf(d: CanvasDocument2, key: string, at: string): Src {
  const s = scriptOf(d, key) ?? no("UNSUPPORTED_TARGET", at); // the story cannot be rebuilt from its document (fail closed)
  return structuredClone(s); // its own key stays: the callers spread the same key over it
}
function recompile(d: CanvasDocument2, key: string, change: (src: Src) => void, targets: string[] | undefined, scope: InScope, at: string, issued: string[], retired: string[], lose: (l: Loss) => void): CanvasDocument2 {
  const src = sourceOf(d, key, at);
  change(src);
  const r = recompileLesson2(d, key, src, targets, { scenes: sameScenes(d, key), scope: scope.scenes });
  if (r.ok === false) return no(r.reason, r.at ?? at);
  const ok = r as Extract<typeof r, { ok: true }>, before = new Map(d.elements.map((e) => [e.id, e as CanvasElement & Rec])), after = new Map(ok.document.elements.map((e) => [e.id, e as CanvasElement & Rec]));
  issued.push(...ok.issued);
  retired.push(...ok.retired);
  for (const id of ok.retired) { const e = before.get(id); for (const k of e?.edited ?? []) lose({ kind: "retiredElement", target: id, property: k, old: (e as Rec)[k] }); }
  // a kept element whose user-changed key the new content overwrote (non-style keys: the new content wins, S4)
  for (const id of ok.replaced) { const e = before.get(id), n = after.get(id); if (e && n) for (const k of e.edited ?? []) if (!same(e[k], n[k])) lose({ kind: "style", target: id, property: k, old: e[k], proposed: n[k] ?? null }); }
  return ok.document;
}
function editItem(src: Src, owner: string, field: string, text: string, at: string) {
  let hit = 0;
  const fix = (v: unknown) => { const i = v as Item; if (i && typeof i === "object" && ownerOf(i) === owner) { hit++; return { ...i, [field]: text }; } return v; };
  src.steps = src.steps.map((s) => { const st = s as Rec; return Array.isArray(st.add) ? { ...st, add: st.add.map(fix) } : s; });
  if (src.previous) src.previous = src.previous.map(fix) as Item[];
  const h = src.header as Rec | undefined; // a card the header adds (a board's first card)
  if (h && Array.isArray(h.add)) src.header = { ...h, add: h.add.map(fix) };
  if (!hit) no("UNSUPPORTED_TARGET", at); // drawn by the header: not an item a step adds
}
// the lesson step (and its source step) that tells a scene: the one step adding the scene's owner
function stepOf(d: CanvasDocument2, key: string, f: Frame, at: string): { lesson: number; source: number } {
  const l = lessonOf(d, key), owners = ownersIn(d, key, f.id).filter((o) => o !== "footer");
  const first = l.steps[0] && !l.steps[0].show.length && typeof (l.header as Rec | null)?.say === "string" && (l.header as Rec).say ? 1 : 0; // compile.ts headStep
  const hits = l.steps.flatMap((s, k) => (k >= first && s.items.some((o) => owners.includes(o)) ? [k] : []));
  if (hits.length !== 1) no("UNSUPPORTED_TARGET", `${at}.scene`);
  return { lesson: hits[0], source: hits[0] - first };
}

// ---- structural ops (§4.4, C3.2b): the source's scene steps change, the scene map keeps every scene's frame id ----
type Structural = Extract<Op, { op: "insertScene" | "removeScene" | "moveScene" }>;
function restructure(d: CanvasDocument2, key: string, op: Structural, scope: Scope, at: string, issued: string[], retired: string[], relocated: string[], lose: (l: Loss) => void): CanvasDocument2 {
  const frames = framesOf(d, key), ids = frames.map((f) => f.id), pos = (id: SceneId, where: string) => { const i = ids.indexOf(id); return i < 0 ? no("UNKNOWN_TARGET", `${at}.${where}`) : i; };
  // S2: the whole story only, naming the scenes whose frame or owners would change
  const touched = (from: number, to = ids.length - 1) => ids.slice(Math.min(from, to), Math.max(from, to) + 1);
  const affected = op.op === "insertScene" ? touched(op.after === null ? 0 : pos(op.after, "after")) : op.op === "removeScene" ? touched(pos(op.scene, "scene"))
    : touched(pos(op.scene, "scene"), op.before === null ? ids.length - 1 : pos(op.before, "before"));
  if (!("story" in scope)) no("OUT_OF_SCOPE", at, affected);
  const ok = eligibility(d, key); // S1, S8
  if (ok !== "ok") no(ok, at);
  const src = sourceOf(d, key, at), sceneSteps = src.steps.flatMap((s, i) => (((s as Rec).add as Item[] | undefined)?.some((x) => x.type === "scene") ? [i] : []));
  if (sceneSteps.length !== ids.length) no("STRUCTURE_UNSUPPORTED", at); // a source that no longer lines up with its frames (fail closed)
  const endOf = () => sceneSteps[sceneSteps.length - 1] + 1; // after the last scene step: before the footer step
  let map: (SceneId | null)[] = [...ids];
  const l = lessonOf(d, key), owners = (fs: SceneId[]) => fs.flatMap((f) => ownersIn(d, key, f));
  const targets = new Set<string>(["footer", ...owners(affected)]);
  if (op.op === "insertScene") {
    const p = op.after === null ? 0 : pos(op.after, "after") + 1, item = `scene${l.next}`; // a fresh item id from the lesson counter (S4)
    src.steps.splice(p < ids.length ? sceneSteps[p] : endOf(), 0, { say: op.step.say, add: [{ id: item, type: "scene", at: 0, ...op.step.scene }] } as never);
    map.splice(p, 0, null);
    targets.add(item);
  } else if (op.op === "removeScene") {
    const p = pos(op.scene, "scene"), f = frames[p];
    if (ids.length === 1) no("LAST_SCENE", at); // V9
    src.steps.splice(sceneSteps[p], 1);
    map = map.filter((x) => x !== f.id);
    for (const k of ["durationMs", "theme", ...(f.edited ?? [])] as const) { const v = (f as Rec)[k]; if (v !== undefined) lose({ kind: "retiredScene", target: f.id, property: k, old: v }); } // S7
  } else {
    const a = pos(op.scene, "scene"), [step] = src.steps.splice(sceneSteps[a], 1), rest = ids.filter((x) => x !== op.scene);
    const b = op.before === null ? rest.length : rest.indexOf(op.before);
    if (op.before === op.scene) no("UNKNOWN_TARGET", `${at}.before`);
    const steps = sceneSteps.filter((_, i) => i !== a).map((i) => (i > sceneSteps[a] ? i - 1 : i));
    src.steps.splice(b < steps.length ? steps[b] : steps[steps.length - 1] + 1, 0, step);
    map = [...rest.slice(0, b), op.scene, ...rest.slice(b)];
  }
  const where = (doc: CanvasDocument2) => { const fs = framesOf(doc, key), m = new Map<string, string>(); for (const e of doc.elements) if (e.of?.[0] === key && !e.of[1].startsWith(SCENE_OWNER)) m.set(e.of[1], sceneOf(e, fs) ?? "?"); return m; };
  const was = where(d), r = recompileLesson2(d, key, src, [...targets], { scenes: map, scope: ids });
  if (r.ok === false) return no(r.reason, r.at ?? at);
  const out = r as Extract<typeof r, { ok: true }>, before = new Map(d.elements.map((e) => [e.id, e as CanvasElement & Rec]));
  // S4-S6: a kept element only travels with its frame. The compiler keeps user style keys; a member's own geometry or
  // text (any other edited key) is kept here too, its x carried as far as its frame moved (the footer: to the last frame)
  const f0 = framesOf(d, key), f1 = framesOf(out.document, key), at1 = new Map(f1.map((f) => [f.id, f]));
  // an owner that only moves with its scene keeps its own elements, translated: ids, provenance and customisations stay even
  // where the compiler cannot pair them again (a heading with a repeated word). The footer and a new scene are redrawn
  const fresh = new Set(out.issued), gone = new Set(out.retired), renamed = new Map<string, string>();
  for (const o of targets) {
    if (o === "footer") continue;
    const olds = d.elements.filter((e) => e.of?.[0] === key && e.of[1] === o), news = out.document.elements.filter((e) => e.of?.[0] === key && e.of[1] === o);
    if (!olds.length || olds.length !== news.length || olds.some((e, i) => e.type !== news[i].type)) continue; // a new or removed scene's own item, or a redrawn one
    const dx = olds.map((e) => { const s0 = f0.find((f) => f.id === sceneOf(e, f0)), s1 = s0 && at1.get(s0.id); return s0 && s1 ? s1.x - s0.x : NaN; });
    if (dx.some((v) => Number.isNaN(v))) continue;
    // the same drawing in the same order: each element keeps its id and everything the member did to it
    const kept = olds.map((e, i) => {
      const n = news[i], t = { ...e, x: e.edited?.includes("x") ? e.x + dx[i] : n.x } as CanvasElement;
      if (n.made !== undefined) t.made = n.made; else delete t.made;
      if (n.id !== e.id) { renamed.set(n.id, e.id); fresh.delete(n.id); gone.delete(e.id); }
      return t;
    });
    const first = out.document.elements.findIndex((e) => e.of?.[0] === key && e.of[1] === o);
    out.document.elements = out.document.elements.filter((e) => !(e.of?.[0] === key && e.of[1] === o));
    out.document.elements.splice(first, 0, ...kept);
  }
  if (renamed.size) out.document.elements = out.document.elements.map((e) => (renamed.has(e.start ?? "") || renamed.has(e.end ?? "") ? { ...e, ...(e.start && { start: renamed.get(e.start) ?? e.start }), ...(e.end && { end: renamed.get(e.end) ?? e.end }) } : e));
  if (renamed.size) out.document.lessons = out.document.lessons.map((l) => (l.key !== key ? l : { ...l, steps: l.steps.map((st) => ({ ...st, show: st.show.map((id) => renamed.get(id) ?? id) })) }));
  out.issued = [...fresh]; out.retired = [...gone];
  out.document.elements = out.document.elements.map((n) => {
    const e = before.get(n.id), own = (e?.edited ?? []).filter((k) => !(STYLE_KEYS as readonly string[]).includes(k));
    if (!e || !own.length) return n;
    const s0 = f0.find((f) => f.id === sceneOf(e, f0)), s1 = f1.find((f) => f.id === sceneOf(n, f1));
    if (!s0 || !s1) return n;
    const kept: Rec = { ...n, edited: e.edited };
    for (const k of own) kept[k] = k === "x" ? e.x + s1.x - s0.x : e[k];
    return kept as CanvasElement;
  });
  issued.push(...out.issued);
  retired.push(...out.retired);
  for (const id of out.retired) { const e = before.get(id); for (const k of e?.edited ?? []) lose({ kind: "retiredElement", target: id, property: k, old: (e as Rec)[k] }); }
  for (const [o, s] of where(out.document)) if (was.has(o) && was.get(o) !== s) relocated.push(o); // S7: the footer following the last scene
  return out.document;
}

// ---- report ----
function changedOf(a: CanvasDocument2, b: CanvasDocument2, key: string): OpsReport["changed"] {
  const fa = new Map(a.frames.map((f) => [f.id, f])), ea = new Map(a.elements.map((e) => [e.id, e])), eb = new Map(b.elements.map((e) => [e.id, e]));
  const la = a.lessons.find((l) => l.key === key), lb = b.lessons.find((l) => l.key === key), frames = framesOf(b, key);
  const elements = [...new Set([...ea.keys(), ...eb.keys()])].filter((id) => !same(ea.get(id), eb.get(id))).sort();
  const scenes = new Set(frames.filter((f) => !same(fa.get(f.id), f)).map((f) => f.id));
  for (const id of elements) { const e = eb.get(id) ?? ea.get(id), s = e && sceneOf(e, frames); if (s) scenes.add(s); }
  if (la && lb) lb.steps.forEach((s, k) => { if (la.steps[k]?.say !== s.say) for (const id of s.show) { const e = eb.get(id), sc = e && sceneOf(e, frames); if (sc) scenes.add(sc); } });
  return { scenes: frames.map((f) => f.id).filter((id) => scenes.has(id)), elements };
}
// over the cap and longer than before (the film before is built only when the one after is over the cap)
const lengthens = (a: CanvasDocument2, b: CanvasDocument2, key: string) => { const after = filmOf(b, key)?.duration ?? 0; return after > STORY_MAX_SECONDS && after > (filmOf(a, key)?.duration ?? 0); };

// ---- loss digest (§4.5): SHA-256 of the canonical losses, stable under key order (WebCrypto: browser and Node) ----
export async function lossDigest(losses: Loss[]): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(canonical(losses))));
  return [...new Uint8Array(hash)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
