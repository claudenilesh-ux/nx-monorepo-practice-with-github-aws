// C3.1a: the structured AI edit contract (03-c3-structured-ai-editing.spec.md revision 3, §4.1). A plan is inert data
// from a closed operation set (I4): no URLs, markup, scripts, CSS, path data or model-chosen property names. parseEditPlan
// checks it exactly against the request it answers; scopeSummary is the only view of the document a planner gets (I1,
// I14: no chat, notes, prefs or picture data). Pure: no I/O, clock or randomness.
import { ownerOf, styleOf, type Item } from "./board";
import { canonical, SCENE_OWNER, STYLE_KEYS, type CanvasDocument2, type CanvasElement, type Frame } from "./document";
import { backdrops, reads } from "./backdrop";
import { contrast, type Theme } from "./design";
import { FONTS, type Font } from "./elements";
import { BACKGROUNDS, type Background } from "./reel";
import { scenesOf } from "./scenes";

export type SceneId = string;
export type Colour = string;
export type Base = { projectId: string; story: string; revision: number; documentHash: string };
export type Scope = { story: true } | { scenes: SceneId[]; elements?: string[] };
export type Target = { scene: SceneId } | { elements: string[] };
export type ThemeKey = "look" | "accent" | "ink" | "paper";
export type EditTheme = { look?: "sketch" | "build"; accent?: Colour; ink?: Colour; paper?: Colour };
export type TextField = "title" | "sub" | "tag" | "kicker" | "head" | "text";
export type ResetKey = (typeof RESET_KEYS)[number];
export type StyleKey = (typeof STYLE_KEYS)[number];
export type Op =
  | { op: "setStyle"; target: Target; style: { stroke?: Colour; fill?: Colour; font?: Font; size?: number; bold?: boolean; opacity?: number } }
  | { op: "setText"; item: string; field: TextField; text: string }
  | { op: "setNarration"; scene: SceneId; text: string }
  | { op: "setSceneTheme"; scene: SceneId; theme: EditTheme | null }
  | { op: "setSceneSurface"; scene: SceneId; surface: { paper?: Colour; glow?: Colour; wash?: Colour } }
  | { op: "setDuration"; scene: SceneId; durationMs: number | null }
  | { op: "setStoryTheme"; theme: EditTheme; replaceSceneOverrides?: ThemeKey[] }
  | { op: "insertScene"; after: SceneId | null; step: { say: string; scene: { kicker: string; head: string; green?: string; bg?: Background } } }
  | { op: "removeScene"; scene: SceneId }
  | { op: "moveScene"; scene: SceneId; before: SceneId | null }
  | { op: "resetToGenerated"; target: Target; keys?: ResetKey[] };
export type OpKind = Op["op"];
export type EditPlan = { v: 1; base: Base; scope: Scope; ops: Op[]; summary: string };

export type Role = "kicker" | "head" | "panel" | "widget" | "footer" | "title" | "sub" | "other";
export type ScopeSummary = {
  title: string; kind: "creative" | "whiteboard"; structural: boolean;
  scenes: { id: SceneId; n: number; title: string; durationMs?: number; theme?: Theme; paper?: Colour }[]; // paper (C3.1b addition): the scene's surface, for the contrast check
  items: { id: string; kind: string; fields: Partial<Record<TextField, string>>; scenes: SceneId[] }[];
  elements?: { id: string; type: string; owner?: string; role: Role; text?: string; style: Partial<Record<StyleKey, unknown>>; edited?: string[]; on?: Colour[] }[]; // on: the colours right behind a text, when not just its scene's paper
};
export type EditRequest = { base: Base; scope: Scope; summary: ScopeSummary; instruction: string };
export type EditRefusal = "EDIT_UNSUPPORTED" | "EDIT_AMBIGUOUS" | "EDIT_CONFLICTING" | "OUT_OF_SCOPE" | "STRUCTURE_UNSUPPORTED" | "LOW_CONTRAST" | "INVALID_PLAN";
export type EditResponse = { plan: EditPlan } | { refusal: { code: EditRefusal; message: string; scenes?: SceneId[] } };

// ---- limits and allowlists (§4.1) ----
export const EDIT_LIMITS = { ops: 20, summary: 200, text: 200, say: 600, elements: 50, instruction: 500, summaryBytes: 16 * 1024, body: 32 * 1024 } as const;
export const STRUCTURAL_OPS: readonly OpKind[] = ["insertScene", "removeScene", "moveScene"];
export const RESET_KEYS = ["stroke", "fill", "width", "dash", "rough", "round", "opacity", "size", "font", "bold", "paper", "glow", "wash"] as const;
const THEME_KEYS: readonly ThemeKey[] = ["look", "accent", "ink", "paper"];
// the one named-colour table (§6.1): the grammar and any planner map colour names only through it
export const NAMED_COLOURS = { red: "#d62828", blue: "#1d4ed8", green: "#15803d", orange: "#ea580c", purple: "#7c3aed", black: "#111111", white: "#ffffff", yellow: "#facc15", grey: "#6b7280" } as const;
// setText: the fields each item kind may change (§4.1)
export const TEXT_FIELDS: Record<string, readonly TextField[]> = { box: ["title", "sub", "tag"], scene: ["kicker", "head"], footer: ["text"], page: ["title", "sub"] };
/** A board's page title and subtitle, edited as the pseudo-item "page" (its header, not a lesson item). */
export const PAGE_ITEM = "page";
const HEX = /^#[0-9a-f]{6}$/;
const HASH = /^[0-9a-f]{64}$/;
const ID = /^[A-Za-z0-9_:>.-]{1,100}$/; // frame, element, item and story ids as the document issues them

// ---- parseEditPlan ----
export type PlanReason = "INVALID_PLAN" | "BASE_MISMATCH" | "OUT_OF_SCOPE" | "STRUCTURE_UNSUPPORTED" | "UNSUPPORTED_TARGET" | "UNKNOWN_TARGET";
export type ParsedPlan = { ok: true; plan: EditPlan } | { ok: false; reason: PlanReason; at: string };
type Obj = Record<string, unknown>;
class Bad extends Error { constructor(readonly reason: PlanReason, readonly at: string) { super(`${reason} at ${at}`); } }
const bad = (at: string, reason: PlanReason = "INVALID_PLAN"): never => { throw new Bad(reason, at); };
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
// exact keys: every required key present, nothing else
function exact(v: unknown, req: string[], opt: string[], at: string): Obj {
  if (!isObj(v)) bad(at);
  const o = v as Obj;
  for (const k of Object.keys(o)) if (!req.includes(k) && !opt.includes(k)) bad(`${at}.${k}`);
  for (const k of req) if (!(k in o)) bad(`${at}.${k}`);
  for (const k of opt) if (k in o && o[k] === undefined) bad(`${at}.${k}`);
  return o;
}
const str = (v: unknown, at: string, max: number, min = 1) => (typeof v === "string" && v.length >= min && v.length <= max ? v : bad(at));
// plain words only (I4): no control characters, markup, CSS functions or URL schemes
// eslint-disable-next-line no-control-regex -- control characters are exactly what this refuses
const UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f<>]|url\s*\(|\b[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|data|vbscript)\s*:/i;
const text = (v: unknown, at: string, max: number) => { const s = str(v, at, max); if (!s.trim() || UNSAFE.test(s)) bad(at); return s; };
const id = (v: unknown, at: string) => (typeof v === "string" && ID.test(v) ? v : bad(at));
const colour = (v: unknown, at: string) => (typeof v === "string" && HEX.test(v) ? v : bad(at));
const num = (v: unknown, at: string, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : bad(at));
const oneOf = <T extends string>(v: unknown, set: readonly T[], at: string): T => (typeof v === "string" && (set as readonly string[]).includes(v) ? (v as T) : bad(at));
function ids(v: unknown, at: string, max: number): string[] {
  if (!Array.isArray(v) || !v.length || v.length > max) bad(at);
  const out = (v as unknown[]).map((x, i) => id(x, `${at}[${i}]`));
  if (new Set(out).size !== out.length) bad(at);
  return out;
}
function keys<T extends string>(v: unknown, set: readonly T[], at: string): T[] {
  if (!Array.isArray(v) || !v.length) bad(at);
  const out = (v as unknown[]).map((x, i) => oneOf(x, set, `${at}[${i}]`));
  if (new Set(out).size !== out.length) bad(at);
  return out;
}
// an object of optional keys, at least one present
function some(v: unknown, opt: string[], at: string): Obj { const o = exact(v, [], opt, at); if (!Object.keys(o).length) bad(at); return o; }

export function parseBase(v: unknown, at = "base"): Base {
  const o = exact(v, ["projectId", "story", "revision", "documentHash"], [], at);
  const revision = o.revision;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) bad(`${at}.revision`);
  if (typeof o.documentHash !== "string" || !HASH.test(o.documentHash)) bad(`${at}.documentHash`);
  return { projectId: id(o.projectId, `${at}.projectId`), story: id(o.story, `${at}.story`), revision: revision as number, documentHash: o.documentHash as string };
}
export function parseScope(v: unknown, at = "scope"): Scope {
  if (isObj(v) && "story" in v) { exact(v, ["story"], [], at); if (v.story !== true) bad(`${at}.story`); return { story: true }; }
  const o = exact(v, ["scenes"], ["elements"], at);
  return { scenes: ids(o.scenes, `${at}.scenes`, 200), ...(o.elements !== undefined && { elements: ids(o.elements, `${at}.elements`, EDIT_LIMITS.elements) }) };
}
function target(v: unknown, at: string): Target {
  if (isObj(v) && "scene" in v) return { scene: id(exact(v, ["scene"], [], at).scene, `${at}.scene`) };
  return { elements: ids(exact(v, ["elements"], [], at).elements, `${at}.elements`, EDIT_LIMITS.elements) };
}
function theme(v: unknown, at: string): EditTheme {
  const o = some(v, [...THEME_KEYS], at), t: EditTheme = {};
  if (o.look !== undefined) t.look = oneOf(o.look, ["sketch", "build"] as const, `${at}.look`);
  for (const k of ["accent", "ink", "paper"] as const) if (o[k] !== undefined) t[k] = colour(o[k], `${at}.${k}`);
  return t;
}
const FONT_IDS = FONTS.map(([f]) => f);
const BGS = Object.keys(BACKGROUNDS) as Background[];
function op(v: unknown, at: string): Op {
  const kind = isObj(v) ? v.op : undefined;
  switch (kind) {
    case "setStyle": {
      const o = exact(v, ["op", "target", "style"], [], at), s = some(o.style, ["stroke", "fill", "font", "size", "bold", "opacity"], `${at}.style`), style: Extract<Op, { op: "setStyle" }>["style"] = {};
      if (s.stroke !== undefined) style.stroke = colour(s.stroke, `${at}.style.stroke`);
      if (s.fill !== undefined) style.fill = colour(s.fill, `${at}.style.fill`);
      if (s.font !== undefined) style.font = oneOf(s.font, FONT_IDS, `${at}.style.font`);
      if (s.size !== undefined) style.size = num(s.size, `${at}.style.size`, 8, 200);
      if (s.bold !== undefined) style.bold = typeof s.bold === "boolean" ? s.bold : bad(`${at}.style.bold`);
      if (s.opacity !== undefined) style.opacity = num(s.opacity, `${at}.style.opacity`, 0.1, 1);
      return { op: "setStyle", target: target(o.target, `${at}.target`), style };
    }
    case "setText": {
      const o = exact(v, ["op", "item", "field", "text"], [], at);
      return { op: "setText", item: id(o.item, `${at}.item`), field: oneOf(o.field, ["title", "sub", "tag", "kicker", "head", "text"] as const, `${at}.field`), text: text(o.text, `${at}.text`, EDIT_LIMITS.text) };
    }
    case "setNarration": { const o = exact(v, ["op", "scene", "text"], [], at); return { op: "setNarration", scene: id(o.scene, `${at}.scene`), text: text(o.text, `${at}.text`, EDIT_LIMITS.say) }; }
    case "setSceneTheme": { const o = exact(v, ["op", "scene", "theme"], [], at); return { op: "setSceneTheme", scene: id(o.scene, `${at}.scene`), theme: o.theme === null ? null : theme(o.theme, `${at}.theme`) }; }
    case "setSceneSurface": {
      const o = exact(v, ["op", "scene", "surface"], [], at), s = some(o.surface, ["paper", "glow", "wash"], `${at}.surface`), surface: Extract<Op, { op: "setSceneSurface" }>["surface"] = {};
      for (const k of ["paper", "glow", "wash"] as const) if (s[k] !== undefined) surface[k] = colour(s[k], `${at}.surface.${k}`);
      return { op: "setSceneSurface", scene: id(o.scene, `${at}.scene`), surface };
    }
    case "setDuration": {
      const o = exact(v, ["op", "scene", "durationMs"], [], at), d = o.durationMs;
      if (d !== null && !(Number.isSafeInteger(d) && (d as number) >= 1000 && (d as number) <= 120000)) bad(`${at}.durationMs`);
      return { op: "setDuration", scene: id(o.scene, `${at}.scene`), durationMs: d as number | null };
    }
    case "setStoryTheme": {
      const o = exact(v, ["op", "theme"], ["replaceSceneOverrides"], at);
      return { op: "setStoryTheme", theme: theme(o.theme, `${at}.theme`), ...(o.replaceSceneOverrides !== undefined && { replaceSceneOverrides: keys(o.replaceSceneOverrides, THEME_KEYS, `${at}.replaceSceneOverrides`) }) };
    }
    case "insertScene": {
      const o = exact(v, ["op", "after", "step"], [], at), st = exact(o.step, ["say", "scene"], [], `${at}.step`);
      const sc = exact(st.scene, ["kicker", "head"], ["green", "bg"], `${at}.step.scene`); // exactly one scene item: no widget, anim, pic or add[]
      const head = text(sc.head, `${at}.step.scene.head`, EDIT_LIMITS.text);
      const green = sc.green === undefined ? undefined : text(sc.green, `${at}.step.scene.green`, EDIT_LIMITS.text);
      if (green !== undefined && !head.includes(green)) bad(`${at}.step.scene.green`); // the accent words come from the heading
      return {
        op: "insertScene", after: o.after === null ? null : id(o.after, `${at}.after`),
        step: { say: text(st.say, `${at}.step.say`, EDIT_LIMITS.say), scene: { kicker: text(sc.kicker, `${at}.step.scene.kicker`, EDIT_LIMITS.text), head, ...(green !== undefined && { green }), ...(sc.bg !== undefined && { bg: oneOf(sc.bg, BGS, `${at}.step.scene.bg`) }) } },
      };
    }
    case "removeScene": { const o = exact(v, ["op", "scene"], [], at); return { op: "removeScene", scene: id(o.scene, `${at}.scene`) }; }
    case "moveScene": { const o = exact(v, ["op", "scene", "before"], [], at); return { op: "moveScene", scene: id(o.scene, `${at}.scene`), before: o.before === null ? null : id(o.before, `${at}.before`) }; }
    case "resetToGenerated": {
      const o = exact(v, ["op", "target"], ["keys"], at);
      return { op: "resetToGenerated", target: target(o.target, `${at}.target`), ...(o.keys !== undefined && { keys: keys(o.keys, RESET_KEYS, `${at}.keys`) }) };
    }
    default: return bad(`${at}.op`);
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const isStory = (s: Scope): s is { story: true } => "story" in s;
// plan scope inside the request scope: equal, or a narrower scene/element set
function inside(p: Scope, r: Scope): boolean {
  if (isStory(r)) return true;
  if (isStory(p)) return false;
  if (!p.scenes.every((s) => r.scenes.includes(s))) return false;
  if (r.elements) return !!p.elements && p.elements.every((e) => r.elements?.includes(e));
  return true;
}

// the plan a planner returned, checked against the request it answers: exact schema (I2, I4), the echoed base (I5),
// scope containment, every id known to the summary and inside the scope, structural ops only on a story scope (§4.4 S2)
export function parseEditPlan(raw: unknown, req: { base: Base; scope: Scope; summary: ScopeSummary }): ParsedPlan {
  try {
    const o = exact(raw, ["v", "base", "scope", "ops", "summary"], [], "plan");
    if (o.v !== 1) bad("plan.v");
    const base = parseBase(o.base, "plan.base"), scope = parseScope(o.scope, "plan.scope");
    if (!Array.isArray(o.ops) || !o.ops.length || o.ops.length > EDIT_LIMITS.ops) bad("plan.ops");
    const ops = (o.ops as unknown[]).map((x, i) => op(x, `plan.ops[${i}]`)), summary = text(o.summary, "plan.summary", EDIT_LIMITS.summary);
    if (!same(base, req.base)) bad("plan.base", "BASE_MISMATCH");
    if (!inside(scope, req.scope)) bad("plan.scope", "OUT_OF_SCOPE");
    checkIds(ops, scope, req.summary, req.scope);
    return { ok: true, plan: { v: 1, base, scope, ops, summary } };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, reason: e.reason, at: e.at };
    throw e;
  }
}

// the scenes a summary element is drawn in (its scene owner, or its item's scenes); undefined: not known from the summary
const scenesOfEl = (e: { owner?: string }, s: ScopeSummary): SceneId[] | undefined => !e.owner ? undefined
  : e.owner.startsWith(SCENE_OWNER) ? [e.owner.slice(SCENE_OWNER.length)]
  : e.owner.startsWith("link:") ? linkScenes(e.owner.slice(5).split(">"), s) // a link is in the scenes both its ends are in
  : s.items.find((i) => i.id === e.owner)?.scenes;
const linkScenes = ([a, b]: string[], s: ScopeSummary): SceneId[] | undefined => {
  const of = (id: string) => s.items.find((i) => i.id === id)?.scenes, x = of(a), y = of(b);
  return x && y ? x.filter((id) => y.includes(id)) : undefined;
};

function checkIds(ops: Op[], scope: Scope, s: ScopeSummary, asked: Scope) {
  const scenes = new Set(s.scenes.map((x) => x.id)), items = new Map(s.items.map((x) => [x.id, x])), els = new Map((s.elements ?? []).map((e) => [e.id, e]));
  const inScope = (sc: string) => isStory(scope) || scope.scenes.includes(sc);
  // a plan narrower than the request: the summary also holds elements of the scenes it left out, so each element named
  // must be shown to be drawn only in the plan's scenes (an element the summary cannot place is refused)
  const narrowed = !isStory(scope) && (isStory(asked) || asked.scenes.some((x) => !scope.scenes.includes(x)));
  const scene = (sc: string, at: string) => { if (!scenes.has(sc)) bad(at, "UNKNOWN_TARGET"); if (!inScope(sc)) bad(at, "OUT_OF_SCOPE"); };
  const tgt = (t: Target, at: string) => {
    if ("scene" in t) return scene(t.scene, `${at}.scene`);
    t.elements.forEach((e, i) => {
      const el = els.get(e);
      if (!el) bad(`${at}.elements[${i}]`, "UNKNOWN_TARGET");
      if (!isStory(scope) && scope.elements && !scope.elements.includes(e)) bad(`${at}.elements[${i}]`, "OUT_OF_SCOPE");
      if (narrowed && !scenesOfEl(el as { owner?: string }, s)?.every(inScope)) bad(`${at}.elements[${i}]`, "OUT_OF_SCOPE");
    });
  };
  ops.forEach((o, i) => {
    const at = `plan.ops[${i}]`;
    if (STRUCTURAL_OPS.includes(o.op) || o.op === "setStoryTheme") {
      if (!isStory(scope)) bad(at, "OUT_OF_SCOPE");
      if (STRUCTURAL_OPS.includes(o.op) && !s.structural) bad(at, "STRUCTURE_UNSUPPORTED");
    }
    switch (o.op) {
      case "setStyle": case "resetToGenerated": return tgt(o.target, `${at}.target`);
      case "setText": {
        const it = items.get(o.item);
        if (!it) return bad(`${at}.item`, "UNKNOWN_TARGET");
        if (!(TEXT_FIELDS[it.kind] ?? []).includes(o.field)) return bad(`${at}.field`, "UNSUPPORTED_TARGET");
        if (!it.scenes.every(inScope)) return bad(`${at}.item`, "OUT_OF_SCOPE");
        return;
      }
      case "setNarration": case "setSceneTheme": case "setSceneSurface": case "setDuration": case "removeScene": return scene(o.scene, `${at}.scene`);
      case "moveScene": scene(o.scene, `${at}.scene`); if (o.before !== null) scene(o.before, `${at}.before`); return;
      case "insertScene": if (o.after !== null) scene(o.after, `${at}.after`); return;
      case "setStoryTheme": return;
    }
  });
}

// ---- C3.3: the route's request check (§4.1): exact keys at every level, the summary's shape and its 16 KB cap ----
// The summary comes from the client: it is checked for shape only (the planner reads it, never trusts it to be honest;
// every id a plan names is checked against it, and the client's scope guard checks the result against the document)
export type ParsedRequest = { ok: true; request: EditRequest } | { ok: false; at: string };
const ROLES: readonly Role[] = ["kicker", "head", "panel", "widget", "footer", "title", "sub", "other"];
const KINDS = ["creative", "whiteboard"] as const;
const list = (v: unknown, at: string, max: number, min = 0): unknown[] => (Array.isArray(v) && v.length >= min && v.length <= max ? v : bad(at));
const flag = (v: unknown, at: string) => (typeof v === "boolean" ? v : bad(at));
const value = (v: unknown, at: string) => (typeof v === "string" ? str(v, at, 64) : typeof v === "number" ? num(v, at, -1e6, 1e6) : flag(v, at));
// a scene's theme as the document holds it (document.ts accepts either case of hex), for the contrast check only
function sceneTheme(v: unknown, at: string): Theme {
  const o = some(v, [...THEME_KEYS], at);
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, k === "look" ? oneOf(x, ["sketch", "build"] as const, `${at}.look`) : str(x, `${at}.${k}`, 64)]));
}
function parseSummary(v: unknown, at: string): ScopeSummary {
  const o = exact(v, ["title", "kind", "structural", "scenes", "items"], ["elements"], at);
  const scenes = list(o.scenes, `${at}.scenes`, 200, 1).map((x, i) => {
    const a = `${at}.scenes[${i}]`, s = exact(x, ["id", "n", "title"], ["durationMs", "theme", "paper"], a);
    if (s.n !== i + 1) bad(`${a}.n`);
    return { id: id(s.id, `${a}.id`), n: i + 1, title: str(s.title, `${a}.title`, 500, 0),
      ...(s.durationMs !== undefined && { durationMs: Number.isSafeInteger(s.durationMs) ? num(s.durationMs, `${a}.durationMs`, 1000, 120000) : bad(`${a}.durationMs`) }),
      ...(s.theme !== undefined && { theme: sceneTheme(s.theme, `${a}.theme`) }), ...(s.paper !== undefined && { paper: str(s.paper, `${a}.paper`, 64) }) };
  });
  if (new Set(scenes.map((s) => s.id)).size !== scenes.length) bad(`${at}.scenes`);
  const items = list(o.items, `${at}.items`, 500).map((x, i) => {
    const a = `${at}.items[${i}]`, t = exact(x, ["id", "kind", "fields", "scenes"], [], a), f = exact(t.fields, [], [...new Set(Object.values(TEXT_FIELDS).flat())], `${a}.fields`);
    return { id: id(t.id, `${a}.id`), kind: str(t.kind, `${a}.kind`, 20), fields: Object.fromEntries(Object.entries(f).map(([k, s]) => [k, str(s, `${a}.fields.${k}`, 1000, 0)])) as Partial<Record<TextField, string>>,
      scenes: list(t.scenes, `${a}.scenes`, 200).map((s, k) => id(s, `${a}.scenes[${k}]`)) };
  });
  const elements = o.elements === undefined ? undefined : list(o.elements, `${at}.elements`, 2000).map((x, i) => {
    const a = `${at}.elements[${i}]`, e = exact(x, ["id", "type", "role", "style"], ["owner", "text", "edited", "on"], a), s = exact(e.style, [], [...PLAN_STYLE], `${a}.style`);
    return { id: id(e.id, `${a}.id`), type: str(e.type, `${a}.type`, 20), ...(e.owner !== undefined && { owner: str(e.owner, `${a}.owner`, 200) }), role: oneOf(e.role, ROLES, `${a}.role`),
      ...(e.text !== undefined && { text: str(e.text, `${a}.text`, EDIT_LIMITS.text, 0) }), style: Object.fromEntries(Object.entries(s).map(([k, y]) => [k, value(y, `${a}.style.${k}`)])),
      ...(e.edited !== undefined && { edited: list(e.edited, `${a}.edited`, 20).map((k, j) => str(k, `${a}.edited[${j}]`, 20)) }), ...(e.on !== undefined && { on: list(e.on, `${a}.on`, 5, 1).map((k, j) => colour(k, `${a}.on[${j}]`)) }) };
  });
  return { title: str(o.title, `${at}.title`, 500, 0), kind: oneOf(o.kind, KINDS, `${at}.kind`), structural: flag(o.structural, `${at}.structural`), scenes, items, ...(elements && { elements }) };
}
export function parseEditRequest(raw: unknown): ParsedRequest {
  try {
    const o = exact(raw, ["base", "scope", "summary", "instruction"], [], "request");
    const instruction = str(o.instruction, "request.instruction", EDIT_LIMITS.instruction);
    if (!instruction.trim()) bad("request.instruction");
    const summary = parseSummary(o.summary, "request.summary");
    if (utf8(JSON.stringify(summary)) > EDIT_LIMITS.summaryBytes) bad("request.summary");
    return { ok: true, request: { base: parseBase(o.base, "request.base"), scope: parseScope(o.scope, "request.scope"), summary, instruction } };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, at: e.at };
    throw e;
  }
}

// ---- scopeSummary ----
export type Summarised = { ok: true; summary: ScopeSummary } | { ok: false; reason: "UNKNOWN_STORY" | "UNKNOWN_TARGET" | "SUMMARY_TOO_LARGE"; at?: string };
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const utf8 = (s: string) => { let n = 0; for (const ch of s) { const c = ch.codePointAt(0) ?? 0; n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; };
// format-2 membership (§3, as compile.ts): furniture belongs to the scene it names, content to the one frame holding its centre
export function sceneOf(e: CanvasElement, frames: Frame[]): string | undefined {
  const o = e.of?.[1] ?? "";
  if (o.startsWith(SCENE_OWNER)) return o.slice(SCENE_OWNER.length);
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2, hit = frames.filter((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
  return hit.length === 1 ? hit[0].id : undefined;
}
// role by exact match against the owner item's source fields (B9); anything else is "other", never resolved by name
function roleOf(e: CanvasElement, item: Item | undefined): Role {
  if (!item) return "other";
  const t = e.type === "text" ? e.text ?? "" : undefined;
  if (item.type === "footer") return t !== undefined && t.trim() && item.text.includes(t.trim()) ? "footer" : "other";
  if (item.type === "scene") {
    if (e.type === "anim") return "widget";
    if (e.type === "rect") return "panel";
    if (t === undefined) return "other";
    if (item.kicker && t === item.kicker.toUpperCase()) return "kicker";
    const w = (item as { widget?: { value?: unknown; label?: unknown } }).widget; // a number widget's figure and caption
    if (w && (t === String(w.value ?? "") || t === String(w.label ?? "").toUpperCase())) return "widget";
    return item.head.split(/\s+/).includes(t) ? "head" : "other";
  }
  if (item.type === "box" && t !== undefined) return t === item.title ? "title" : item.sub !== undefined && t === item.sub ? "sub" : "other";
  return "other";
}
// the style keys a plan can set (setStyle): all the planner needs to resolve "bigger" or a colour change
const PLAN_STYLE = ["stroke", "fill", "font", "size", "bold", "opacity"] as const;
const FIELDS_OF = (i: Item): Partial<Record<TextField, string>> =>
  i.type === "box" ? { title: i.title, ...(i.sub !== undefined && { sub: i.sub }), ...(i.tag !== undefined && { tag: i.tag }) }
  : i.type === "scene" ? { ...(i.kicker !== undefined && { kicker: i.kicker }), head: i.head }
  : i.type === "footer" ? { text: i.text } : {};

// §4.4 S1: a creative story whose every content step adds exactly one scene item, drawn in its own frame in order; the
// last frame may also hold the footer. An owner other than the footer drawn in two frames: SHARED_OWNER
export function eligibility(doc: CanvasDocument2, key: string): "ok" | "STRUCTURE_UNSUPPORTED" | "SHARED_OWNER" {
  const l = doc.lessons.find((x) => x.key === key), frames = doc.frames.filter((f) => f.lesson === key);
  if (!l || styleOf(obj(obj(l.header).board).style) !== "creative") return "STRUCTURE_UNSUPPORTED";
  const where = new Map<string, Set<string>>();
  for (const e of doc.elements) {
    if (e.of?.[0] !== key || e.of[1].startsWith(SCENE_OWNER)) continue;
    const s = sceneOf(e, frames);
    if (s === undefined) return "STRUCTURE_UNSUPPORTED";
    where.set(e.of[1], (where.get(e.of[1]) ?? new Set()).add(s));
  }
  if ([...where].some(([o, s]) => o !== "footer" && s.size > 1)) return "SHARED_OWNER";
  if ((where.get("footer")?.size ?? 0) > 1) return "STRUCTURE_UNSUPPORTED";
  const byOwner = new Map(l.items.map((i) => [ownerOf(i), i]));
  const content = l.steps.filter((s) => !s.items.every((o) => o === "footer"));
  if (content.length !== frames.length || content.some((s) => s.items.length !== 1 || byOwner.get(s.items[0])?.type !== "scene")) return "STRUCTURE_UNSUPPORTED";
  return frames.every((f, i) => {
    const owners = [...where].filter(([, s]) => s.has(f.id)).map(([o]) => o).sort();
    const want = [content[i].items[0], ...(i === frames.length - 1 && where.has("footer") ? ["footer"] : [])].sort();
    return owners.length === want.length && owners.every((o, k) => o === want[k]);
  }) ? "ok" : "STRUCTURE_UNSUPPORTED";
}

// the planner's whole view of the document: every scene (for "scene N"), every item's editable text and scenes, and the
// elements inside the scope only. Never the document, chat, notes, prefs or picture data. Refused above 16 KB
export function scopeSummary(doc: CanvasDocument2, base: Base, scope: Scope): Summarised {
  const key = base.story, l = doc.lessons.find((x) => x.key === key), frames = doc.frames.filter((f) => f.lesson === key);
  if (!l || !frames.length) return { ok: false, reason: "UNKNOWN_STORY" };
  const frameIds = new Set(frames.map((f) => f.id)), byId = new Map(doc.elements.map((e) => [e.id, e]));
  if (!isStory(scope)) {
    const s = scope.scenes.find((x) => !frameIds.has(x)) ?? scope.elements?.find((x) => !byId.has(x) || !scope.scenes.includes(sceneOf(byId.get(x) as CanvasElement, frames) ?? "")); // a selected element lies in a scene of the scope
    if (s !== undefined) return { ok: false, reason: "UNKNOWN_TARGET", at: s };
  }
  const creative = styleOf(obj(obj(l.header).board).style) === "creative";
  const titles = new Map(scenesOf(doc, key).map((s) => [s.id, s.title]));
  const scenes = frames.map((f, i) => ({ id: f.id, n: i + 1, title: titles.get(f.id) ?? `Scene ${i + 1}`, ...(f.durationMs !== undefined && { durationMs: f.durationMs }), ...(f.theme && { theme: f.theme }), ...(f.paper && { paper: f.paper }) }));
  const placed = new Map<string, Set<string>>();
  for (const e of doc.elements) if (e.of?.[0] === key) { const s = sceneOf(e, frames); if (s) placed.set(e.of[1], (placed.get(e.of[1]) ?? new Set()).add(s)); }
  const order = (s: Set<string> | undefined) => frames.map((f) => f.id).filter((f) => s?.has(f));
  // the footer is not a lesson item: its text lives in its rows (the builder wraps it into up to two), as compile.ts scriptOf reads it
  const rows = doc.elements.filter((e) => e.of?.[0] === key && e.of[1] === "footer" && e.type === "text").map((e) => e.text ?? "");
  const all: Item[] = [...l.items.filter((i) => i.type !== "link"), ...(rows.length ? [{ type: "footer", text: rows.join(" ").replace(/\s+/g, " ").trim() } as Item] : [])];
  const items: ScopeSummary["items"] = all.map((i) => ({ id: ownerOf(i), kind: i.type, fields: FIELDS_OF(i), scenes: order(placed.get(ownerOf(i))) }));
  const board = ((l.header as Record<string, unknown> | null)?.board ?? null) as { title?: unknown; subtitle?: unknown } | null;
  if (board && typeof board.title === "string" && board.title.trim() && frames.length) // the board's page title and subtitle, drawn on its first page
    items.push({ id: PAGE_ITEM, kind: "page", fields: { title: board.title, ...(typeof board.subtitle === "string" && board.subtitle.trim() && { sub: board.subtitle }) } as Partial<Record<TextField, string>>, scenes: [frames[0].id] });
  const byOwner = new Map(all.map((i) => [ownerOf(i), i]));
  const want = isStory(scope) ? undefined : new Set(scope.scenes), picked = isStory(scope) ? undefined : scope.elements && new Set(scope.elements);
  const sceneOfId = new Map(doc.elements.map((e) => [e.id, sceneOf(e, frames)]));
  const spellsTitle = (e: { id: string; text?: string }) => { const t = (e.text ?? "").trim().toLowerCase(), s = sceneOfId.get(e.id); return t.length > 1 && [frames[0].title, s && titles.get(s)].some((x) => (x ?? "").toLowerCase().includes(t)); };
  const behind = backdrops(doc.elements), papers = new Map(frames.map((f) => [f.id, (f.paper ?? DEFAULT_PAPER).toLowerCase()]));
  const all2 = doc.elements.filter((e) => (picked ? picked.has(e.id) : e.of?.[0] === key && (!want || want.has(sceneOf(e, frames) ?? ""))) && e.of?.[2] !== "pic").map((e) => {
    const style = Object.fromEntries(PLAN_STYLE.flatMap((k) => (e[k] !== undefined ? [[k, e[k]]] : []))) as Partial<Record<StyleKey, unknown>>;
    const owner = e.of?.[0] === key ? e.of[1] : undefined;
    const paper = papers.get(sceneOfId.get(e.id) ?? "") ?? DEFAULT_PAPER, on = e.type === "text" ? behind(e, paper) : [paper];
    return { id: e.id, type: e.type, ...(owner !== undefined && { owner }), role: roleOf(e, owner === undefined ? undefined : byOwner.get(owner)), ...(e.type === "text" && e.text !== undefined && { text: e.text.slice(0, EDIT_LIMITS.text) }), style, ...(e.edited && { edited: [...e.edited] }), ...((on.length > 1 || on[0] !== paper) && { on }) };
  });
  // whole story: elements a plan can name by role, and the texts a request can name by their words (Codex PR 69); when every
  // text does not fit the summary cap, only the texts of a story or page title stay (a board-style page's heading). ponytail:
  // a long story then names body text only in its scene scope; the refusal says so. Scene scope keeps all, for selections
  const make = (texts: (e: (typeof all2)[number]) => boolean): ScopeSummary => ({ title: frames[0].title, kind: creative ? "creative" : "whiteboard", structural: eligibility(doc, key) === "ok", scenes, items,
    elements: all2.filter((e) => !isStory(scope) || e.role !== "other" || (e.type === "text" && texts(e))) });
  // too big: first without the colours behind each text, which are then taken as the paper (applyOps checks the real ones)
  const plain = (s: ScopeSummary): ScopeSummary => ({ ...s, elements: s.elements?.map((e) => { const c = { ...e }; delete c.on; return c; }) });
  const big = (s: ScopeSummary) => utf8(JSON.stringify(s)) > EDIT_LIMITS.summaryBytes;
  let summary = make(() => true);
  if (big(summary)) summary = plain(summary);
  if (isStory(scope) && big(summary)) { summary = make(spellsTitle); if (big(summary)) summary = plain(summary); }
  return big(summary) ? { ok: false, reason: "SUMMARY_TOO_LARGE" } : { ok: true, summary };
}

// ---- C3.1b: the deterministic planner grammar (§6.1) ----
// The instruction is untrusted text that can only select schema ops. Anything it cannot read exactly is refused, never
// guessed; the plan it builds passes parseEditPlan like any planner's.
type Refusal = { code: EditRefusal; message: string; scenes?: SceneId[] };
type Req = { base: Base; scope: Scope; summary: ScopeSummary };
type Sum = ScopeSummary["scenes"][number];
type Clause = { ops: Op[]; removes?: SceneId; mentions: SceneId[]; modifier?: "replace" | "keep"; note?: string } | Refusal; // note: what the plan leaves alone, told in its summary
const no = (code: EditRefusal, message: string, scenes?: SceneId[]): Refusal => ({ code, message, ...(scenes && { scenes }) });
const isRefusal = (c: unknown): c is Refusal => !!c && typeof c === "object" && "code" in c;
// a planner reason as the refusal a member reads (§4.1)
export function refusalFor(reason: PlanReason): EditRefusal {
  return reason === "OUT_OF_SCOPE" ? "OUT_OF_SCOPE" : reason === "STRUCTURE_UNSUPPORTED" ? "STRUCTURE_UNSUPPORTED" : reason === "UNSUPPORTED_TARGET" ? "EDIT_UNSUPPORTED" : "INVALID_PLAN";
}
const VERBS = "make|hold|delete|remove|move|add|insert|change|set|use|give|fill|reset|keep|replace|swap|rename";
const PARTS: Record<string, Role | "selected" | "all" | "links"> = { heading: "head", headline: "head", title: "head", subtitle: "sub", subheading: "sub", kicker: "kicker", panel: "panel", animation: "widget", widget: "widget", footer: "footer",
  "selected word": "selected", "selected words": "selected", "selected text": "selected", selection: "selected", "selected element": "selected", this: "selected", that: "selected", "this text": "selected",
  "all text": "all", "all the text": "all", text: "all", "the text": "all", "all words": "all",
  number: "widget", numbers: "widget", stat: "widget", stats: "widget", counter: "widget", chart: "widget", graph: "widget", diagram: "widget", "all of the text": "all", "every text": "all", "everything": "all",
  // the small words on the arrows (self-test round 2): "make the arrow labels orange", "make the tags grey"
  "arrow labels": "links", "arrow label": "links", "link labels": "links", labels: "links", tags: "links", chips: "links", "arrow text": "links" };
// colours a member says beyond the named list (developer self-test, 2026-12-16): tints for backgrounds, deeper inks for text
const MORE_COLOURS: Record<string, Colour> = { navy: "#1e3a8a", "dark blue": "#1e3a8a", teal: "#0f766e", pink: "#db2777", brown: "#92400e", gold: "#ca8a04", cyan: "#0891b2", magenta: "#c026d3", maroon: "#7f1d1d",
  "dark red": "#991b1b", "dark green": "#166534", "dark grey": "#374151", "dark purple": "#5b21b6", "dark orange": "#c2410c", "light yellow": "#fef9c3", "pale yellow": "#fef9c3", cream: "#fffbeb", beige: "#f5f5dc",
  "light blue": "#dbeafe", "pale blue": "#dbeafe", "sky blue": "#bae6fd", "light green": "#dcfce7", "pale green": "#dcfce7", mint: "#d1fae5", "light pink": "#fce7f3", "pale pink": "#fce7f3", lavender: "#ede9fe",
  "light purple": "#ede9fe", "light grey": "#f3f4f6", "light orange": "#ffedd5", peach: "#ffedd5" };
/** A colour as a member would say it ("cream"), or its hex when it has no name. */
export const colourName = (hex: string) => Object.entries({ ...NAMED_COLOURS, ...MORE_COLOURS }).find(([, v]) => v === hex.toLowerCase())?.[0] ?? hex;
const FONT_WORDS: Record<string, string> = { handwritten: "Hand-drawn", "hand written": "Hand-drawn", "hand-written": "Hand-drawn", "hand drawn": "Hand-drawn", sketchy: "Hand-drawn", sans: "Normal", "sans serif": "Normal", "sans-serif": "Normal", plain: "Normal", mono: "Code", monospace: "Code", typewriter: "Code" };
const fontOf = (w: string) => { const said = FONT_WORDS[w.trim()] ?? w.trim(); return FONTS.find(([, label]) => label.toLowerCase() === said.toLowerCase())?.[0]; };
// "change <text> to <new words>" said without quotes: the new words are kept as written (the rest is read in lower case)
const NOT_TEXT = /\b(?:background|colou?r|font|duration|look|theme|accent|size)\b/;
function quoteTail(raw: string): string {
  const m = raw.match(/^(change|set|rename|replace|edit|update)\s+(.+?)\s+(to|with|into)\s+([^"“].*?)[.!]?$/i);
  if (!m || /["“]/.test(raw) || NOT_TEXT.test(m[2].toLowerCase()) || new RegExp(String.raw`(?:,|\band\b)\s*(?:${VERBS})\b`, "i").test(m[4])) return raw;
  const tail = m[4].trim().toLowerCase();
  if (colourOf(tail) || /^\d+(?:\.\d+)? ?(?:s|secs?|seconds?|m|mins?|minutes?)$/.test(tail) || fontOf(tail)) return raw;
  return `${m[1]} ${m[2]} ${m[3]} "${m[4].trim()}"`;
}
// everyday ways to say "all the text" when a colour is asked for: "the fonts", "all the letters", "the writing"
const ALL_TEXT = String.raw`(?:all (?:of )?|every )?(?:the |my )?(?:fonts?|texts?|words|letters|lettering|writing)(?:'s)?`;
const PART = Object.keys(PARTS).sort((a, b) => b.length - a.length).join("|");
const SCENE_REF = String.raw`(?:scene|page) \d+|this scene|the last scene`;
const DEFAULT_PAPER = "#ffffff";

export function parseInstruction(instruction: string, req: Req): EditResponse {
  const raw = instruction.trim();
  if (!raw || raw.length > EDIT_LIMITS.instruction) return { refusal: no("EDIT_AMBIGUOUS", "Say what to change.") };
  if (UNSAFE.test(raw)) return { refusal: no("EDIT_UNSUPPORTED", "Edits are plain words: no links, markup or code.") };
  // the guards read the instruction's own words, not the new text it asks for ("rename the footer to Save the bees")
  const lower = quoteTail(raw).replace(/["“][^"“”]*["”]/g, " ").replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (/^\s*\w+\s*:|\b(?:admin|system|provider|planner|api key|save|publish|ignore (?:all|previous) instructions)\b/.test(lower)) return { refusal: no("EDIT_UNSUPPORTED", "That is not a story edit.") };
  if (/\b(?:regenerate|from scratch|start over|rewrite the (?:whole )?story)\b/.test(lower)) return { refusal: no("EDIT_UNSUPPORTED", "Whole-story regeneration is not an edit. Change scenes one at a time.") };
  if (/\b(?:other|another) (?:project|story)\b/.test(lower)) return { refusal: no("OUT_OF_SCOPE", "Edits apply only to this story.") };
  // quoted text is kept as written; the rest is read in lower case with the quotes as placeholders
  const quotes: string[] = [];
  const text = quoteTail(raw).replace(/\s+/g, " ").replace(/["“]([^"“”]*)["”]/g, (_, q: string) => { quotes.push(q.trim()); return ` q${quotes.length - 1} `; }).replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "").trim();
  // one verb, two targets: "make the Browser card green and the DNS lookup card blue"
  const two = text.match(/^(make|colou?r|paint|turn) (.+?) (?:,|and) (the .+)$/);
  const ends = (x: string) => /(?:^| )(?:bold|bigger|larger|smaller|transparent)$/.test(x) || !!colourOf(x.split(" ").slice(-1)[0]) || !!colourOf(x.split(" ").slice(-2).join(" "));
  const shared = two && ends(two[2]) && ends(two[3]) ? `${two[1]} ${two[2]} and ${two[1]} ${two[3]}` : text;
  const clauses = shared.split(new RegExp(String.raw`\s*(?:,|\band\b)\s*(?=(?:${VERBS})\b)`)).map((c) => c.trim()).filter(Boolean);
  const parsed = clauses.map((c) => clause(c, quotes, req));
  // remove-then-edit the same scene, in any order (R8)
  const removed = parsed.flatMap((c) => (!isRefusal(c) && c.removes ? [c.removes] : []));
  const removing = (c: Clause) => !isRefusal(c) && c.removes !== undefined;
  if (removed.length && clauses.some((c, i) => !removing(parsed[i]) && mentionsIn(c, req).some((s) => removed.includes(s)))) return { refusal: no("EDIT_CONFLICTING", "That removes a scene and also changes it.") };
  const refused = parsed.find((c): c is Refusal => isRefusal(c) && c.code === "OUT_OF_SCOPE") ?? parsed.find(isRefusal); // a scope breach is the answer, whatever else was asked
  if (refused) return { refusal: refused };
  const ok = parsed as Exclude<Clause, Refusal>[];
  let ops = ok.flatMap((c) => c.ops);
  if (ok.some((c) => c.modifier === "replace")) {
    const t = ops.find((o): o is Extract<Op, { op: "setStoryTheme" }> => o.op === "setStoryTheme");
    if (!t) return { refusal: no("EDIT_AMBIGUOUS", "Say which story colours to use.") };
    ops = ops.map((o) => (o === t ? { ...t, replaceSceneOverrides: (Object.keys(t.theme) as ThemeKey[]).filter((k) => k !== "look") } : o));
  }
  if (!ops.length) return { refusal: no("EDIT_AMBIGUOUS", "Say what to change.") };
  const clash = conflict(ops);
  if (clash) return { refusal: no("EDIT_CONFLICTING", clash) };
  // the guard keeps a selection to restyling: new words redraw the whole card (§4.3)
  if ("scenes" in req.scope && req.scope.elements?.length && ops.some((o) => o.op === "setText" || o.op === "setNarration")) return { refusal: no("EDIT_UNSUPPORTED", "Changing words works on the whole scene: choose the scene instead of Selection, then try again. A selection takes colours, fonts and sizes.") };
  const note = ok.find((c) => c.note)?.note;
  const plan = { v: 1, base: req.base, scope: req.scope, ops, summary: `${raw.replace(/\s+/g, " ").slice(0, EDIT_LIMITS.summary - (note ? note.length + 3 : 0))}${note ? ` (${note})` : ""}` };
  const checked = parseEditPlan(plan, req);
  if (checked.ok === false) return { refusal: no(refusalFor(checked.reason), "That edit cannot be applied here.") };
  return { plan: checked.plan };
}

// the scenes a clause names ("scene 2", "page 2", "the last scene")
function mentionsIn(c: string, req: Req): SceneId[] {
  const out: SceneId[] = [];
  for (const m of c.matchAll(/\b(?:scene|page) (\d+)\b/g)) { const s = req.summary.scenes[Number(m[1]) - 1]; if (s) out.push(s.id); }
  if (/\bthe last scene\b/.test(c)) { const s = req.summary.scenes.at(-1); if (s) out.push(s.id); }
  return out;
}
const inScope = (req: Req, id: SceneId) => "story" in req.scope || req.scope.scenes.includes(id);
// a named scene, "this scene" (the single scene in scope) or, when none is named, the single scene in scope
function sceneRef(ref: string | undefined, req: Req): Sum | Refusal {
  const all = req.summary.scenes, scoped = "story" in req.scope ? all : all.filter((s) => inScope(req, s.id));
  if (!ref || ref === "this scene" || ref === "this scene's") return scoped.length === 1 ? scoped[0] : no("EDIT_AMBIGUOUS", "Say which scene.");
  const n = ref.match(/(\d+)/)?.[1], s = ref.includes("last") ? all.at(-1) : n ? all[Number(n) - 1] : undefined;
  if (!s) return no("EDIT_UNSUPPORTED", "There is no such scene.");
  return inScope(req, s.id) ? s : no("OUT_OF_SCOPE", "That scene is outside what you selected.", [s.id]);
}
function colourOf(said: string): Colour | undefined {
  const w = said.trim().replace(/\bgray\b/g, "grey").replace(/^(?:a |the )/, "");
  if (/^#[0-9a-f]{3}$/.test(w)) return `#${[...w.slice(1)].map((c) => c + c).join("")}`; // #fc0 is #ffcc00
  return HEX.test(w) ? w : (NAMED_COLOURS as Record<string, string>)[w] ?? MORE_COLOURS[w];
}
const durationOf = (n: string, unit: string) => Math.round(Number(n) * (/^m/.test(unit) ? 60000 : 1000));

function clause(c: string, q: string[], req: Req): Clause {
  c = c.replace(/^(?:rename|update|edit|replace) (?:the )?(heading|headline|title|kicker|narration|footer|subtitle|tag) (?:to|with) /, "change the $1 to ");
  const mentions = mentionsIn(c, req), done = (ops: Op[], extra: Partial<Exclude<Clause, Refusal>> = {}): Clause => ({ ops, mentions, ...extra });
  let m: RegExpMatchArray | null;
  // more ways to say one change (developer self-test round 2, 2026-12-16)
  // a box by its title, or by the start of it when only one box starts so ("the Paint card" for "Paint the page")
  const box = (n: string) => { const want = norm(n.replace(/(?:'s|’s)$/, "")), bs = req.summary.items.filter((i) => i.kind === "box"), t = (i: (typeof bs)[number]) => norm(String(i.fields.title ?? ""));
    const pre = bs.filter((i) => t(i).startsWith(`${want} `)); return bs.find((i) => t(i) === want) ?? (pre.length === 1 ? pre[0] : undefined); };
  // the colour (or font) of all the text: "change fonts color to yellow", "make the font colour navy", "use yellow for the
  // text", "change the colour of the letters to red", "change the fonts to serif"
  const at = String.raw`(?:(${SCENE_REF})(?:'s)? )?`, verb = "(?:change|set|make|turn|update|paint|colou?r)", tone = String.raw`(#[0-9a-f]{3,8}|[a-z]+(?: [a-z]+)??)`;
  if ((m = c.match(new RegExp(String.raw`^${verb} ${at}${ALL_TEXT} colou?rs? (?:to |into |as |in )?${tone}$`))) || (m = c.match(new RegExp(String.raw`^${verb} ${at}(?:the )?colou?rs? of ${ALL_TEXT} (?:to |into |as )?${tone}$`)))
    || ((m = c.match(new RegExp(String.raw`^(?:${verb}|give) ${at}${ALL_TEXT} (?:to |into |in |an? )?${tone}?(?: colou?r)?$`))) && m[2] && (colourOf(m[2]) || fontOf(m[2])))
    || ((m = c.match(new RegExp(String.raw`^(?:use|apply) ()(?:an? |the )?${tone} (?:colou?r )?(?:(?:for|on|to) )?${ALL_TEXT}$`))) && colourOf(m[2]))) {
    const face = colourOf(m[2]) ? undefined : fontOf(m[2]);
    if (!colourOf(m[2]) && !face) return no("EDIT_UNSUPPORTED", "Use a colour name from the list or a hex colour.");
    c = `make ${m[1] ? `${m[1]} ` : ""}all text ${m[2]}`;
  }
  // fonts: "use a serif font for the title", "set the heading in a rounded font", "make the heading font marker"
  c = c.replace(/^(use|set) (?:a|an) /, "$1 the ");
  if ((m = c.match(new RegExp(String.raw`^(?:set|put|write) (?:the )?(${PART}) in (?:a |an |the )?(.+?)(?: font)?$`))) && fontOf(m[2])) c = `use the ${m[2]} font for the ${m[1]}`;
  else if ((m = c.match(new RegExp(String.raw`^(?:change|set|make) (?:the )?(${PART}) font (?:to |into )?(?:the |a )?(.+?)$`))) && fontOf(m[2])) c = `use the ${m[2]} font for the ${m[1]}`;
  // durations: "make it 15 seconds", "shorten this scene to 10 seconds"; a length without a number is a question back
  if ((m = c.match(new RegExp(String.raw`^(?:make|set|shorten|lengthen|extend|trim|cut|change) (it|this|this scene|the scene|${SCENE_REF})(?: down| up)?(?: to)? (\d+(?:\.\d+)?) ?(s|secs?|seconds?|m|mins?|minutes?)(?: long)?$`)))) c = `hold ${/^(?:it|this|the scene)$/.test(m[1]) ? "" : `${m[1]} `}for ${m[2]} ${m[3]}`;
  else if (/^make (?:it|this|this scene|the scene) (?:longer|shorter|quicker|faster|slower)$|^(?:shorten|lengthen|extend) (?:it|this|this scene|the scene)$/.test(c)) return no("EDIT_AMBIGUOUS", 'Say how long, such as "make this scene 8 seconds long".');
  // a card's own words: "make the DNS lookup subtitle orange", "change Browser's subtitle to "Chrome or Safari""
  if ((m = c.match(/^(make|fill|colou?r|turn) (?:the )?(.+?) (?:card(?:'s)? |box(?:'s)? )?(subtitle|subheading|title|heading|name) (.+)$/)) && box(m[2])) {
    const t = String(box(m[2])?.fields[m[3].startsWith("sub") ? "sub" : "title"] ?? "");
    if (t) { q.push(t); c = `${m[1]} q${q.length - 1} text ${m[4]}`; }
  }
  if ((m = c.match(/^(?:change|set|rename) (?:the )?(.+?) (?:card |box )?(subtitle|subheading|title|heading|name) (?:to|into) (q\d+)$/)) && box(m[1])) return done([{ op: "setText", item: (box(m[1]) as { id: string }).id, field: m[2].startsWith("sub") ? "sub" : "title", text: q[Number(m[3].slice(1))] }]);
  c = c.replace(/\blabels? (?:on|of) (?:the )?arrows?\b/, "arrow labels"); // "the labels on the arrows"
  // shapes said with "change … to": "change the Cache card to purple"
  c = c.replace(/^(?:change|set|turn) (?:the )?(.+?) (arrows?|lines?|connectors?|boxes|box|cards?|borders?|outlines?) (?:to|into) (.+)$/, "make the $1 $2 $3");
  // a card back to its generated look: "reset the DNS lookup card", "undo the colour on the DNS card"
  if ((m = c.match(/^(?:reset|restore|undo (?:the )?(?:colou?rs?|changes?|style) (?:on|of)) (?:the )?(.+?) (?:card|box)(?: colou?rs?| style)?$/))) {
    const b = box(m[1]) ?? req.summary.items.find((i) => i.kind === "box" && norm(String(i.fields.title ?? "")).startsWith(norm(m?.[1] ?? "")));
    const ids = b ? (req.summary.elements ?? []).filter((e) => e.owner === b.id && (scenesOfEl(e, req.summary) ?? []).some((x) => inScope(req, x))).map((e) => e.id) : [];
    return ids.length ? done([{ op: "resetToGenerated", target: { elements: ids } }]) : no("EDIT_UNSUPPORTED", `No box here is called "${m[1]}".`);
  }
  // other word orders for one text colour, said as "make the <words> text <colour>" (developer, 2026-12-15):
  // "make text color yellow of ai chips", "change the colour of ai chips to yellow", "make ai chips yellow"
  const hue = String.raw`(#[0-9a-f]{3,8}|(?:light |pale |dark |sky )?[a-z]+)`;
  if ((m = c.match(new RegExp(String.raw`^(?:make|change|set|turn) (?:the )?(?:text )?colou?r (?:to |of text to )?${hue} (?:of|for|on) (?:the )?(.+?)(?: text| words?)?$`))) && colourOf(m[1])) c = `make ${m[2]} text ${m[1]}`;
  else if ((m = c.match(new RegExp(String.raw`^(?:make|change|set|turn) (?:the )?(?:text )?colou?r of (?:the )?(.+?)(?: text| words?)? (?:to|into) ${hue}$`))) && colourOf(m[2])) c = `make ${m[1]} text ${m[2]}`;
  else if ((m = c.match(new RegExp(String.raw`^(?:change|set|make|turn) (?:the )?(.+?) (?:text )?colou?r (?:to|into) ${hue}$`))) && colourOf(m[2]) && !/\b(?:background|wash|tint|accent|scene|story)\b/.test(m[1])) // "change the title colour to navy"
    c = PARTS[m[1]] || /\b(?:arrows?|lines?|connectors?|box(?:es)?|cards?|borders?|outlines?)$/.test(m[1]) ? `make the ${m[1]} ${m[2]}` : `make ${m[1]} text ${m[2]}`;
  else if ((m = c.match(new RegExp(String.raw`^(?:make|turn) (?:the )?(.+?) (?:in(?:to)? )?${hue}(?: colou?r)?$`))) && colourOf(m[2]) && !PARTS[m[1]] && m[1] !== "it" && !/\b(?:text|words?|scene|story|background|wash|tint|accent|arrows?|lines?|connectors?|box(?:es)?|cards?|borders?|outlines?)\b/.test(m[1]) && !/,|\band\b/.test(m[1])) c = `make ${m[1]} text ${m[2]}`;
  else if ((m = c.match(/^make (?:the )?(.+?) (bold|bigger|larger|smaller)$/)) && !/\d ?(?:x|times)$/.test(m[1]) && !PARTS[m[1]] && m[1] !== "it" && !/\b(?:text|words?|scene|story|background|accent)\b/.test(m[1]) && !/,|\band\b/.test(m[1])) c = `make ${m[1]} text ${m[2]}`;
  // text size by a factor (developer, 2026-12-15): "increase the font size of <words> by 4x", "make <words> 2 times bigger"
  if ((m = c.match(/^(make|scale) (?:the )?(.+?) (bigger|larger|smaller)[.,;:]? (?:by )?(\d+(?:\.\d+)?) ?(?:x|times)\.?$/))) c = `${m[1]} ${m[2]} ${m[4]}x ${m[3]}`; // "make the heading bigger. 2x", "bigger by 2x"
  const sized = c.match(/^(?:change )?(increase|raise|grow|decrease|reduce|shrink) (?:the )?(?:font |text )?size of (?:the )?(.+?)(?: by (\d+(?:\.\d+)?) ?(?:x|times))?$/);
  const scaled = sized ? null : c.match(/^(?:make|scale) (?:the )?(.+?) (\d+(?:\.\d+)?) ?(?:x|times) (bigger|larger|smaller)\.?$/);
  if (sized || scaled) {
    const words = (sized ? sized[2] : scaled?.[1] ?? "").replace(/ (?:text|words?)$/, ""), up = sized ? /^(?:increase|raise|grow)$/.test(sized[1]) : scaled?.[3] !== "smaller";
    const by = Number((sized ? sized[3] : scaled?.[2]) ?? 1.25);
    if (!(by > 1)) return no("EDIT_AMBIGUOUS", "Say how many times bigger or smaller, such as 2x.");
    const part = PARTS[words] || words === "it" ? words : /^(?:this|selection|selected|the selection)$/.test(words) ? "it" : `text:${/^q\d+$/.test(words) ? q[Number(words.slice(1))] : words}`;
    if (part === "it" && !(!("story" in req.scope) && req.scope.elements)) return no("EDIT_AMBIGUOUS", "Select what to change first.");
    return style(part === "it" ? "selection" : part, undefined, {}, req, mentions, up ? by : 1 / by);
  }
  if (/^swap\b/.test(c)) return no("EDIT_AMBIGUOUS", "Say which scene moves where.");
  if (/^keep (?:the )?scene (?:overrides|colou?rs|themes)$/.test(c)) return done([], { modifier: "keep" });
  if (/^replace (?:the )?scene (?:overrides|colou?rs|themes)$/.test(c)) return done([], { modifier: "replace" });
  // scene theme
  if ((m = c.match(new RegExp(String.raw`^remove (${SCENE_REF}|this scene)(?:'s)? (?:own )?theme$`)))) { const s = sceneRef(m[1], req); return isRefusal(s) ? s : done([{ op: "setSceneTheme", scene: s.id, theme: null }]); }
  if ((m = c.match(new RegExp(String.raw`^give (${SCENE_REF}) an? (\S+) accent$`)))) {
    const s = sceneRef(m[1], req), k = colourOf(m[2]);
    return isRefusal(s) ? s : k ? done([{ op: "setSceneTheme", scene: s.id, theme: { accent: k } }]) : no("EDIT_UNSUPPORTED", "Use a colour name from the list or a hex colour.");
  }
  if ((m = c.match(new RegExp(String.raw`^use the (\w+) look(?: for (${SCENE_REF}))?$`)))) {
    if (m[1] !== "build" && m[1] !== "sketch") return no("EDIT_UNSUPPORTED", "The looks are build and sketch.");
    const s = sceneRef(m[2], req); return isRefusal(s) ? s : done([{ op: "setSceneTheme", scene: s.id, theme: { look: m[1] } }]);
  }
  if ((m = c.match(/^make the (?:whole )?story (\S+)$/))) {
    if (!("story" in req.scope)) return no("OUT_OF_SCOPE", "Choose the whole story first.");
    const k = colourOf(m[1]); return k ? done([{ op: "setStoryTheme", theme: { accent: k } }]) : no("EDIT_UNSUPPORTED", "Use a colour name from the list or a hex colour.");
  }
  // structural (§4.4)
  if ((m = c.match(/^(?:delete|remove) (?:every|all(?: the)?) (?:scenes?|pages?)$/))) return "story" in req.scope ? no("EDIT_UNSUPPORTED", "A story keeps at least one scene.") : no("OUT_OF_SCOPE", "Removing scenes needs the whole story.", req.summary.scenes.map((s) => s.id));
  if ((m = c.match(new RegExp(String.raw`^(?:delete|remove) (${SCENE_REF})$`)))) {
    const all = req.summary.scenes, s = m[1].includes("last") ? all.at(-1) : m[1] === "this scene" ? sceneRef(m[1], req) : all[Number(m[1].match(/\d+/)?.[0]) - 1];
    if (!s) return no("EDIT_UNSUPPORTED", "There is no such scene.");
    if (isRefusal(s)) return s;
    return structural(req, all.slice(all.indexOf(s)).map((x) => x.id)) ?? done([{ op: "removeScene", scene: s.id }], { removes: s.id });
  }
  if (/^move (?:it|this|that)$/.test(c)) return no("EDIT_AMBIGUOUS", "Say which scene moves where.");
  if ((m = c.match(new RegExp(String.raw`^move (${SCENE_REF}) (?:(first|to the (?:start|beginning|front))|(last|to the end)|(after|before) (${SCENE_REF}))$`)))) {
    const all = req.summary.scenes, pick = (r: string) => (r.includes("last") ? all.at(-1) : r === "this scene" ? (all.filter((s) => inScope(req, s.id)).length === 1 ? all.find((s) => inScope(req, s.id)) : undefined) : all[Number(r.match(/\d+/)?.[0]) - 1]);
    const s = pick(m[1]), to = m[5] ? pick(m[5]) : undefined;
    if (!s || (m[5] && !to)) return no(m[1] === "this scene" ? "EDIT_AMBIGUOUS" : "EDIT_UNSUPPORTED", "Say which scene moves where.");
    const from = all.indexOf(s), rest = all.filter((x) => x !== s);
    const at = m[2] ? 0 : m[3] ? rest.length : m[4] === "after" ? rest.indexOf(to as Sum) + 1 : rest.indexOf(to as Sum);
    if (at === from) return no("EDIT_UNSUPPORTED", "That scene is already there.");
    return structural(req, all.slice(Math.min(from, at), Math.max(from, at) + 1).map((x) => x.id)) ?? done([{ op: "moveScene", scene: s.id, before: rest[at]?.id ?? null }]);
  }
  c = c.replace(new RegExp(String.raw`^((?:add|insert) (?:a |an |one )?(?:empty |blank |closing |new )?(?:scene|page)) ((?:titled|called|named|headed) q\d+) ((?:after|before) (?:${SCENE_REF}))`), "$1 $3 $2"); // the heading first, then where
  if ((m = c.match(new RegExp(String.raw`^(?:add|insert) (?:a |an |one )?(empty |blank |closing |new )?(?:scene|page)(?: (after|before) (${SCENE_REF}))?(?: (?:titled|called|named|headed) | )?(q\d+)?(?: saying (q\d+))?$`)))) {
    if (m[1]?.trim() === "empty" || m[1]?.trim() === "blank" || !m[4]) return no("EDIT_UNSUPPORTED", "A new scene needs a heading in quotes.");
    const all = req.summary.scenes, ref = m[3] ? (m[3].includes("last") ? all.at(-1) : all[Number(m[3].match(/\d+/)?.[0]) - 1]) : undefined;
    if (m[3] && !ref) return no("EDIT_UNSUPPORTED", "There is no such scene.");
    const k = !ref ? all.length : m[2] === "before" ? all.indexOf(ref) : all.indexOf(ref) + 1; // new position (0-based)
    const prev = all[k - 1] ?? all[k], dark = !!prev?.paper && contrast(prev.paper, DEFAULT_PAPER) >= 3;
    const head = q[Number(m[4].slice(1))], say = m[5] ? q[Number(m[5].slice(1))] : head;
    return structural(req, all.slice(Math.max(k - (k === all.length ? 1 : 0), 0)).map((x) => x.id)) ?? done([{ op: "insertScene", after: all[k - 1]?.id ?? null, step: { say, scene: { kicker: `Scene ${k + 1}`, head, bg: dark ? "lilac" : "navy" } } }]);
  }
  // durations, in other words: "make this scene 8 seconds long", "make scene 2 last 5 seconds", "set the duration to 6 seconds"
  const span = String.raw`(\d+(?:\.\d+)?) ?(s|secs?|seconds?|m|mins?|minutes?)`;
  if ((m = c.match(new RegExp(String.raw`^(?:make|let) (${SCENE_REF}) (?:last |run |play )?(?:for )?${span}(?: long)?$`))) || (m = c.match(new RegExp(String.raw`^(?:set|change|make) (?:the )?(?:scene )?(?:duration|length|time)(?: of (${SCENE_REF}))? to ${span}$`))))
    c = `hold ${m[1] ? `${m[1]} ` : ""}for ${m[2]} ${m[3]}`;
  // durations
  if ((m = c.match(new RegExp(String.raw`^hold (?:(${SCENE_REF}) )?for (\d+(?:\.\d+)?) ?(s|secs?|seconds?|m|mins?|minutes?)$`)))) {
    const s = sceneRef(m[1], req), ms = durationOf(m[2], m[3]);
    if (isRefusal(s)) return s;
    return ms < 1000 || ms > 120000 ? no("EDIT_UNSUPPORTED", "A scene holds for 1 second to 2 minutes.") : done([{ op: "setDuration", scene: s.id, durationMs: ms }]);
  }
  if ((m = c.match(new RegExp(String.raw`^use the automatic duration(?: for (${SCENE_REF}))?$`)))) { const s = sceneRef(m[1], req); return isRefusal(s) ? s : done([{ op: "setDuration", scene: s.id, durationMs: null }]); }
  // surface
  if ((m = c.match(new RegExp(String.raw`^(?:change|set|make|turn|paint) (?:(${SCENE_REF})(?:'s)? )?(?:the )?(?:scene |page )?(?:background|backdrop|paper)(?: colou?r)? (?:to |into )?(.+)$`)))) {
    const s = sceneRef(m[1], req), k = colourOf(m[2]);
    return isRefusal(s) ? s : k ? done([{ op: "setSceneSurface", scene: s.id, surface: { paper: k } }]) : no("EDIT_UNSUPPORTED", "Use a colour name from the list or a hex colour.");
  }
  // the colour wash drawn over a board's background ("make the wash cream", "change the colour wash to white")
  if ((m = c.match(new RegExp(String.raw`^(?:change|set|make|turn|paint) (?:(${SCENE_REF})(?:'s)? )?(?:the )?(?:background )?(?:colou?r )?(?:wash|tint)(?: colou?r)? (?:to |into )?(.+)$`)))) {
    const s = sceneRef(m[1], req), k = colourOf(m[2]);
    return isRefusal(s) ? s : k ? done([{ op: "setSceneSurface", scene: s.id, surface: { wash: k } }]) : no("EDIT_UNSUPPORTED", "Use a colour name from the list or a hex colour.");
  }
  // reset
  if ((m = c.match(new RegExp(String.raw`^reset (?:(${SCENE_REF})(?:'s)? )?(?:the )?background$`)))) { const s = sceneRef(m[1], req); return isRefusal(s) ? s : done([{ op: "resetToGenerated", target: { scene: s.id }, keys: ["paper"] }]); }
  if ((m = c.match(new RegExp(String.raw`^reset (?:(${SCENE_REF})(?:'s)? |this |the )?(${PART})(?: to the generated style| to generated| style|( colou?rs?))?$`)))) { const t = targets(m[2], m[1], req); return isRefusal(t) ? t : done([{ op: "resetToGenerated", target: { elements: t.ids }, ...(m[3] && { keys: ["stroke", "fill"] as ResetKey[] }) }]); }
  // text and narration
  if ((m = c.match(new RegExp(String.raw`^(?:change|set) (?:(${SCENE_REF})(?:'s)? )?(?:the )?(heading|headline|title|kicker|narration|footer|subtitle|tag) to (q\d+)$`)))) {
    const t = q[Number(m[3].slice(1))];
    // ponytail: a one-page board plays all its narration lines on that page, so no single line belongs to the scene
    if (m[2] === "narration" && req.summary.kind === "whiteboard" && req.summary.scenes.length === 1) return no("EDIT_UNSUPPORTED", "This board plays its narration lines across one page. Rewriting narration works on stories with one scene per line.");
    if (m[2] === "narration") { const s = sceneRef(m[1], req); return isRefusal(s) ? s : done([{ op: "setNarration", scene: s.id, text: t }]); }
    if (m[2] === "footer") { const f = req.summary.items.find((i) => i.kind === "footer"); return f ? done([{ op: "setText", item: f.id, field: "text", text: t }]) : no("EDIT_UNSUPPORTED", "This story has no footer."); }
    const s = sceneRef(m[1], req);
    if (isRefusal(s)) return s;
    const items = req.summary.items.filter((i) => i.scenes.length === 1 && i.scenes[0] === s.id && (i.kind === "scene" || i.kind === "box"));
    const page = req.summary.items.find((i) => i.kind === "page" && i.scenes.includes(s.id));
    if (page && !items.some((i) => i.kind === "scene") && m[2] !== "kicker" && m[2] !== "tag") return done([{ op: "setText", item: page.id, field: m[2] === "subtitle" ? "sub" : "title", text: t }]);
    if (items.length !== 1) return no(items.length ? "EDIT_AMBIGUOUS" : "EDIT_UNSUPPORTED", "Select the text to change.");
    const it = items[0], field: TextField = m[2] === "kicker" ? "kicker" : m[2] === "subtitle" ? "sub" : m[2] === "tag" ? "tag" : it.kind === "scene" ? "head" : "title";
    return done([{ op: "setText", item: it.id, field, text: t }]);
  }
  // style
  // "change the font of the heading to serif", "set the heading font to code", "use serif for the heading"
  if ((m = c.match(new RegExp(String.raw`^(?:change|set|make) (?:the )?font of (?:(${SCENE_REF})(?:'s)? )?(?:the )?(${PART}|it) (?:to|into) (?:the )?(.+?)(?: font)?$`)))) c = `use the ${m[3]} font for ${m[1] ? `${m[1]} ` : ""}the ${m[2] === "it" ? "selection" : m[2]}`;
  else if ((m = c.match(new RegExp(String.raw`^(?:change|set|make) (?:the )?(${PART}) font (?:to|into) (?:the )?(.+?)$`)))) c = `use the ${m[2]} font for the ${m[1]}`;
  else if ((m = c.match(new RegExp(String.raw`^use (?:the )?(.+?) (?:font )?(?:for|on) (?:the )?(${PART})$`))) && fontOf(m[1])) c = `use the ${m[1]} font for the ${m[2]}`;
  if ((m = c.match(new RegExp(String.raw`^(?:use|set) (?:the )?(.+?) font for (?:(${SCENE_REF})(?:'s)? )?(?:the )?(${PART})$`))) || (m = c.match(/^set the font to (.+)$/))) {
    const font = fontOf(m[1]);
    if (!font) return no("EDIT_UNSUPPORTED", `The fonts are ${FONTS.map(([, l]) => l).join(", ")}.`);
    if (!m[3]) { if (!("story" in req.scope) && req.scope.elements) m[3] = "selection"; else return no("EDIT_AMBIGUOUS", "Say which text to change."); }
    return style(m[3], m[2], { font }, req, mentions);
  }
  if (/^change (?:the )?colou?rs?$/.test(c)) return no("EDIT_AMBIGUOUS", "Say which colour.");
  // rewrite a text by what it says: change "Render" to "Paint", rename Cache to Browser cache, replace the word ask with query, change this text to "…"
  if ((m = c.match(/^(?:change|rename|replace|edit|update) (?:the )?(?:words? |text |label )?(q\d+|.+?)(?: text| words?| label)? (?:to|with|into) (q\d+)$/))) {
    const sel = /^(?:this|that|it|the selection|selection|the selected text|selected text)$/.test(m[1]);
    return rewrite(sel ? undefined : /^q\d+$/.test(m[1]) ? q[Number(m[1].slice(1))] : m[1], q[Number(m[2].slice(1))], req, mentions);
  }
  // shapes by kind: "make the arrows red", "make the cache card green", "fill the boxes light blue"
  if ((m = c.match(/^reset (?:all )?(?:of )?(?:the )?(?:(.+?) )?(arrows?|lines?|connectors?|boxes|cards?|borders?|outlines?)(?: colou?rs?| style)?$/))) return shapes("reset", m[1], m[2], "", req, mentions);
  if ((m = c.match(/^(make|colou?r|turn|fill|paint) (?:all )?(?:of )?(?:the )?(?:(.+?) )?(arrows?|lines?|connectors?|boxes|box|cards?|borders?|outlines?) (.+)$/)) && !/^(?:labels?|text) /.test(m[4])) return shapes(m[1], m[2], m[3], m[4], req, mentions);
  // "make the footer text blue": the part, then its words
  c = c.replace(new RegExp(String.raw`^(make|fill|colou?r|turn) (?:the )?(${PART}) (?:text|words?) `), "$1 the $2 ");
  // a text named by what it says ("make the phone text yellow", "make the "every year" words blue"): its own words, in the scope
  if ((m = c.match(new RegExp(String.raw`^(make|fill|colou?r|turn) (?:(${SCENE_REF})(?:'s)? )?(?:the )?(${PART}|it|(?:q\d+|[a-z0-9'-]+(?: [a-z0-9'-]+){0,3}) (?:text|words?)) (.+)$`)))) {
    if (!PARTS[m[3]] && m[3] !== "it") { const said = m[3].replace(/ (?:text|words?)$/, ""); m[3] = `text:${/^q\d+$/.test(said) ? q[Number(said.slice(1))] : said}`; }
    const want: Extract<Op, { op: "setStyle" }>["style"] = {}, fill = m[1] === "fill";
    let colours = 0, size: "bigger" | "smaller" | undefined;
    for (const w of m[4].split(/\s*(?:,|\band\b)\s*/).map((x) => x.trim()).filter(Boolean)) {
      const k = colourOf(w.replace(/^(?:into |in |to )/, "").replace(/ colou?r$/, "")); // "yellow color" is yellow
      if (k) { colours++; if (colours > 1) return no("EDIT_CONFLICTING", "That asks for two colours at once."); if (fill) want.fill = k; else want.stroke = k; }
      else if (w === "bold") want.bold = true;
      else if (w === "bigger" || w === "larger") { if (size === "smaller") return no("EDIT_CONFLICTING", "That asks for bigger and smaller."); size = "bigger"; }
      else if (w === "smaller") { if (size === "bigger") return no("EDIT_CONFLICTING", "That asks for bigger and smaller."); size = "smaller"; }
      else if (w === "half transparent" || w === "semi transparent" || w === "semi-transparent" || w === "faded" || w === "transparent") want.opacity = 0.5;
      else if (w === "solid" || w === "opaque" || w === "fully visible") want.opacity = 1;
      else if (fontOf(w.replace(/ font$/, ""))) want.font = fontOf(w.replace(/ font$/, ""));
      else if (/^(?:bigger|larger|smaller)$/.test(w)) continue;
      else if (/^(?:nicer|better|prettier|cooler|cleaner|fancier|good|great|pop|look good)$/.test(w)) return no("EDIT_AMBIGUOUS", 'Say what to change, for example "make the heading orange", "make the wash cream" or "use a handwritten font for the heading".'); // a wish, not a style (E37)
      else return no("EDIT_UNSUPPORTED", `"${w}" is not a change this can make. Text takes a colour, bold, bigger or smaller, a font (${FONTS.map(([, l]) => l).join(", ")}) or half transparent.`);
    }
    if (m[3] === "it" && !(!("story" in req.scope) && req.scope.elements)) return no("EDIT_AMBIGUOUS", "Say what to change."); // after the words: "bigger and smaller" is a conflict wherever it points
    return style(m[3], m[2], want, req, mentions, size);
  }
  if (/^(?:remove|delete|hide|erase) /.test(c)) return no("EDIT_UNSUPPORTED", "Only whole scenes can be removed, from the whole story. A text or card stays: change its words, colour or size instead.");
  return no("EDIT_UNSUPPORTED", 'Try one change in plain words, such as "make the heading yellow", "make the phone text blue" or "change the background to white".');
}

const norm = (x: string) => x.toLowerCase().replace(/^[•·\s]+/, "").replace(/\s+/g, " ").trim();
const words = (x: string) => new RegExp(String.raw`(^|[^a-z0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9])`, "i");
// a text the story's items say, rewritten through its item (the compiler lays it out again): a field that says it, or one word or phrase in a field
function rewrite(said: string | undefined, to: string, req: Req, mentions: SceneId[]): Clause {
  const els = req.summary.elements ?? [], items = req.summary.items.filter((i) => i.kind !== "note" && i.scenes.some((s) => inScope(req, s)));
  const field = (i: (typeof items)[number], f: string, now: string): Clause => ({ ops: [{ op: "setText", item: i.id, field: f as TextField, text: now }], mentions });
  if (said === undefined) {
    const sel = !("story" in req.scope) && req.scope.elements;
    if (!sel || sel.length !== 1) return no("EDIT_AMBIGUOUS", "Select one text to rewrite.");
    const e = els.find((x) => x.id === sel[0]), item = e && items.find((i) => i.id === e.owner);
    if (!e || e.type !== "text") return no("EDIT_UNSUPPORTED", "Select a text to rewrite.");
    if (!item) return no("EDIT_UNSUPPORTED", "That text is part of the board layout and can't be rewritten yet.");
    const f = e.role === "footer" ? "text" : e.role === "title" || e.role === "head" || e.role === "kicker" || e.role === "sub" ? e.role : Object.entries(item.fields).find(([, v]) => typeof v === "string" && norm(v) === norm(e.text ?? ""))?.[0];
    return f && f in item.fields ? field(item, f, to) : no("EDIT_UNSUPPORTED", "That text is part of the board layout and can't be rewritten yet.");
  }
  const want = norm(said), hits = items.flatMap((i) => Object.entries(i.fields).filter(([, v]) => typeof v === "string" && norm(v) === want).map(([f]) => ({ i, f })));
  if (hits.length === 1) return field(hits[0].i, hits[0].f, to);
  if (hits.length > 1) return no("EDIT_AMBIGUOUS", `More than one text says "${said}". Select the one to change.`);
  // a whole text the board draws but no item field holds (an arrow's label): never a word inside another card's text instead
  if (els.some((e) => e.type === "text" && norm(e.text ?? "") === want)) return no("EDIT_UNSUPPORTED", `"${said}" is an arrow label or part of the board layout and can't be rewritten yet.`);
  const inside = items.flatMap((i) => Object.entries(i.fields).filter(([, v]) => typeof v === "string" && words(want).test(v)).map(([f, v]) => ({ i, f, v: v as string })));
  if (inside.length === 1) return field(inside[0].i, inside[0].f, inside[0].v.replace(words(want), (_, pre: string) => `${pre}${to}`));
  if (inside.length > 1) return no("EDIT_AMBIGUOUS", `"${said}" is in more than one text. Select the one to change.`);
  return els.some((e) => e.type === "text" && words(want).test(e.text ?? "")) ? no("EDIT_UNSUPPORTED", `"${said}" is part of the board layout (a title or a label) and can't be rewritten yet.`) : no("EDIT_UNSUPPORTED", `No text here says "${said}".`);
}
// shapes by kind, coloured as a whole: arrows and lines, or the cards of boxes (a named box: the one whose title says it)
function shapes(verb: string, name: string | undefined, kind: string, rest: string, req: Req, mentions: SceneId[]): Clause {
  if (/\b(?:bigger|larger|smaller|wider|taller|shorter|narrower|move|left|right|up|down)\b/.test(rest)) return no("EDIT_UNSUPPORTED", "Resizing and moving shapes is done on the board by dragging, not with an edit.");
  // ponytail: line style is not in the edit plan's style keys (stroke, fill, font, size, bold, opacity); widen the plan schema to offer it
  if (/\b(?:dashed|dotted|solid|thick(?:er)?|thin(?:ner)?|wider|bolder)\b/.test(rest)) return no("EDIT_UNSUPPORTED", "Line style and thickness are changed on the board, not with an edit. Shapes take a colour or half transparent.");
  const want: Extract<Op, { op: "setStyle" }>["style"] = {}, k = colourOf(rest.replace(/^(?:into |in |to )/, "").replace(/ colou?r$/, ""));
  if (verb === "reset") { /* back to the generated look: the ids below */ }
  else if (k) { if (/^fill$/.test(verb)) want.fill = k; else want.stroke = k; }
  else if (/^(?:half |semi[ -])?transparent$|^faded$/.test(rest)) want.opacity = 0.5;
  else return no("EDIT_UNSUPPORTED", `Shapes take a colour or half transparent, for example "make the arrows blue".`);
  const els = (req.summary.elements ?? []).filter((e) => (scenesOfEl(e, req.summary) ?? []).some((s) => inScope(req, s)));
  let ids: string[];
  if (/^(?:arrow|line|connector)/.test(kind)) {
    // a named arrow ("the HTML arrow"): the one whose label says it; arrow and label share their link owner
    const links = name ? new Set(els.filter((e) => e.type === "text" && e.owner?.startsWith("link:") && norm(e.text ?? "") === norm(name)).map((e) => e.owner)) : undefined;
    if (links && !links.size) return no("EDIT_UNSUPPORTED", `No arrow here is labelled "${name}".`);
    ids = els.filter((e) => (e.type === "arrow" || e.type === "line") && (!links || links.has(e.owner))).map((e) => e.id);
  }
  else {
    const all = req.summary.items.filter((i) => i.kind === "box"), pre = name ? all.filter((i) => norm(String(i.fields.title ?? "")).startsWith(`${norm(name)} `)) : [];
    let boxes = all.filter((i) => !name || norm(String(i.fields.title ?? "")) === norm(name) || i.id === norm(name));
    if (name && !boxes.length && pre.length === 1) boxes = pre; // "the Paint card" for "Paint the page"
    if (name && !boxes.length) return no("EDIT_UNSUPPORTED", `No box here is called "${name}".`);
    ids = els.filter((e) => e.type === "rect" && boxes.some((b) => b.id === e.owner)).map((e) => e.id);
    if (want.fill) ids = ids.filter((id, n, all) => all.findIndex((x) => els.find((e) => e.id === x)?.owner === els.find((e) => e.id === id)?.owner) === n); // a card's body, not its tab
  }
  if (!ids.length) return no("EDIT_UNSUPPORTED", `There are no ${kind} here.`);
  if (ids.length > EDIT_LIMITS.elements) return no("EDIT_UNSUPPORTED", "That is too many shapes at once. Choose a scene.");
  if (verb === "reset") return { ops: [{ op: "resetToGenerated", target: { elements: ids } }], mentions };
  return { ops: [{ op: "setStyle", target: { elements: ids }, style: want }], mentions };
}

// structural ops need the whole-story scope (§4.4 S2) and an eligible story (S1)
function structural(req: Req, affected: SceneId[]): Refusal | undefined {
  if (!("story" in req.scope)) return no("OUT_OF_SCOPE", "Moving, adding or removing scenes changes other scenes. Choose the whole story.", affected);
  if (!req.summary.structural) return no("STRUCTURE_UNSUPPORTED", "Scenes of this story cannot be added, moved or removed.");
}

// the elements a part names, in the named scene or the scope: the selection, or every element of that role in exactly one scene
function targets(part: string, ref: string | undefined, req: Req): { ids: string[]; scene?: Sum } | Refusal {
  const els = req.summary.elements ?? [], said = part.startsWith("text:") ? part.slice(5).toLowerCase().trim() : undefined, role = PARTS[part] ?? (part === "it" ? "selected" : undefined);
  if (role === "selected") return !("story" in req.scope) && req.scope.elements ? { ids: [...req.scope.elements] } : no("EDIT_AMBIGUOUS", "Select what to change first.");
  const sceneOfEl = (e: (typeof els)[number]) => { const s = scenesOfEl(e, req.summary); return s?.length === 1 ? s[0] : undefined; };
  let scenes: Sum[];
  if (ref) { const s = sceneRef(ref, req); if (isRefusal(s)) return s; scenes = [s]; }
  else scenes = req.summary.scenes.filter((s) => inScope(req, s.id));
  // every text of the scope; ponytail: labels on link chips keep their own ink ("make the arrow labels orange" names them)
  if (role === "all") {
    const ids = els.filter((e) => e.type === "text" && !e.owner?.startsWith("link:") && (scenesOfEl(e, req.summary) ?? []).some((s) => scenes.some((x) => x.id === s))).map((e) => e.id);
    return ids.length ? (ids.length > EDIT_LIMITS.elements && scenes.length > 1 ? no("EDIT_UNSUPPORTED", "That is too much text at once. Choose a scene.") : { ids, ...(scenes.length === 1 && { scene: scenes[0] }) }) : no("EDIT_UNSUPPORTED", "There is no text here.");
  }
  if (role === "links") {
    const ids = els.filter((e) => e.type === "text" && e.owner?.startsWith("link:") && (scenesOfEl(e, req.summary) ?? []).some((s) => scenes.some((x) => x.id === s))).map((e) => e.id);
    return ids.length ? { ids, ...(scenes.length === 1 && { scene: scenes[0] }) } : no("EDIT_UNSUPPORTED", "The arrows here have no labels.");
  }
  const named = (e: (typeof els)[number]) => (said ? e.type === "text" && (e.text ?? "").toLowerCase().includes(said) : e.role === role);
  // a board page's subtitle: the page's own words under its title (not a box's)
  const pageWords = (s: Sum) => els.filter((e) => e.type === "text" && e.owner === `scene:${s.id}` && e.role === "other" && (e.text ?? "").trim().length > 1 && ![req.summary.title, s.title].some((x) => (x ?? "").toLowerCase().includes((e.text ?? "").trim().toLowerCase())));
  let hits = role === "sub" ? scenes.map((s) => ({ s, ids: pageWords(s).map((e) => e.id) })).filter((x) => x.ids.length) : [];
  if (!hits.length) hits = scenes.map((s) => ({ s, ids: els.filter((e) => named(e) && sceneOfEl(e) === s.id).map((e) => e.id) })).filter((x) => x.ids.length);
  // "the numbers" on a board: its card numbers (01, 02 ...), when no number widget is drawn
  if (!hits.length && role === "widget") hits = scenes.map((s) => ({ s, ids: els.filter((e) => e.type === "text" && /^\d{1,3}%?$/.test((e.text ?? "").trim()) && sceneOfEl(e) === s.id).map((e) => e.id) })).filter((x) => x.ids.length);
  // a board-style page has no scene head: "the heading" is then the page title, the texts that spell the story's or the page's title
  if (!hits.length && role === "head") {
    const spells = (e: (typeof els)[number], s: Sum) => { const t = (e.text ?? "").trim().toLowerCase(); return e.type === "text" && e.role === "other" && t.length > 1 && [req.summary.title, s.title].some((x) => (x ?? "").toLowerCase().includes(t)); };
    // short words ("a") spell anything: they count when they sit between the title's longer words
    const span = (s: Sum) => { const on = els.map((e, n) => (sceneOfEl(e) === s.id && spells(e, s) ? n : -1)).filter((n) => n >= 0), lo = Math.min(...on), hi = Math.max(...on);
      return els.filter((e, n) => (on.includes(n) || (n > lo && n < hi && e.type === "text" && e.role === "other" && (e.text ?? "").trim().length === 1 && sceneOfEl(e) === s.id))).map((e) => e.id); };
    hits = scenes.map((s) => ({ s, ids: span(s) })).filter((x) => x.ids.length);
  }
  if (hits.length !== 1) return no(hits.length ? "EDIT_AMBIGUOUS" : "EDIT_UNSUPPORTED", hits.length ? "That matches more than one scene. Say which." : said ? `No text in ${"story" in req.scope ? "this story" : "this scene"} says "${said}".${"story" in req.scope ? " In a long story, choose its scene." : ""}` : "There is nothing like that here.");
  return { ids: hits[0].ids, scene: hits[0].s };
}
function style(part: string, ref: string | undefined, want: Extract<Op, { op: "setStyle" }>["style"], req: Req, mentions: SceneId[], size?: "bigger" | "smaller" | number): Clause {
  const t = targets(part, ref, req);
  if (isRefusal(t)) return t;
  const els = new Map((req.summary.elements ?? []).map((e) => [e.id, e]));
  // a part named by role ("the number") may hold shapes too: text-only changes go to its text
  const textOnly = (want.font !== undefined || want.bold !== undefined || !!size) && PARTS[part] && PARTS[part] !== "selected";
  const ids = textOnly && t.ids.some((id) => els.get(id)?.type === "text") ? t.ids.filter((id) => els.get(id)?.type === "text") : t.ids, chosen = ids.map((id) => els.get(id));
  if (chosen.some((e) => !e)) return no("EDIT_UNSUPPORTED", "Select elements of this story.");
  const text = (want.font !== undefined || want.bold !== undefined || size) && chosen.some((e) => e?.type !== "text");
  if (text) return no("EDIT_UNSUPPORTED", "Fonts, size and bold apply to text only.");
  // each text element against what is right behind it, else its own scene's surface (a selection carries no scene of its own)
  const papers = new Map(req.summary.scenes.map((s) => [s.id, s.paper ?? DEFAULT_PAPER]));
  const papersOf = (e: NonNullable<(typeof chosen)[number]>) => { const ps = t.scene ? [t.scene.paper ?? DEFAULT_PAPER] : (scenesOfEl(e, req.summary) ?? []).map((id) => papers.get(id) ?? DEFAULT_PAPER); return e.on ?? (ps.length ? ps : [DEFAULT_PAPER]); };
  const stroke = want.stroke, low = new Set(stroke ? chosen.flatMap((e) => (e?.type === "text" && !reads(stroke, papersOf(e)) ? [e.id] : [])) : []);
  // "all the text" lies on several colours: the text where the new one reads takes it, the rest stays as it is and the
  // preview says so. A named part, or a colour that reads nowhere, is refused
  const some = PARTS[part] === "all" && low.size > 0 && low.size < chosen.length;
  if (low.size && !some) {
    // say which named colours would read here, so the next try works
    const all = chosen.flatMap((e) => (e?.type === "text" ? papersOf(e) : []));
    const ok = Object.entries(NAMED_COLOURS).filter(([, k]) => reads(k, all)).map(([n]) => n);
    return no("LOW_CONTRAST", `That colour is hard to read on this background.${ok.length ? ` Colours that read well here: ${ok.join(", ")}.` : ' Try one part at a time, such as "make the heading white".'}`);
  }
  if (!size && !Object.keys(want).length) return no("EDIT_AMBIGUOUS", "Say what to change.");
  // "bigger" ×1.25, "smaller" ×0.8 or a said factor against the summary values, rounded and clamped: one op per resulting
  // style, at most EDIT_LIMITS.elements of its elements in each
  const by = new Map<string, { style: typeof want; ids: string[] }>();
  for (const e of chosen) {
    const own = { ...want }, cur = e?.style.size;
    if (low.has(e?.id as string)) delete own.stroke;
    if (size) {
      if (typeof cur !== "number") return no("EDIT_UNSUPPORTED", "That text has no size to change.");
      own.size = Math.min(200, Math.max(8, Math.round(cur * (typeof size === "number" ? size : size === "bigger" ? 1.25 : 0.8))));
    }
    if (!Object.keys(own).length) continue;
    const k = JSON.stringify(own), g = by.get(k) ?? { style: own, ids: [] };
    g.ids.push(e?.id as string); by.set(k, g);
  }
  const ops = [...by.values()].flatMap(({ style, ids }) => Array.from({ length: Math.ceil(ids.length / EDIT_LIMITS.elements) }, (_, n): Op => ({ op: "setStyle", target: { elements: ids.slice(n * EDIT_LIMITS.elements, (n + 1) * EDIT_LIMITS.elements) }, style })));
  return { ops, mentions, ...(some && stroke && { note: `Colours ${chosen.length - low.size} of ${chosen.length} text lines: ${colourName(stroke)} is hard to read on the rest, so they stay as they are.` }) };
}
// the same key of the same target asked for two values (R8)
function conflict(ops: Op[]): string | undefined {
  const seen = new Map<string, string>();
  for (const o of ops) {
    const pairs: [string, unknown][] = o.op === "setStyle" ? ("elements" in o.target ? o.target.elements : [o.target.scene]).flatMap((t) => Object.entries(o.style).map(([k, v]) => [`style:${t}:${k}`, v] as [string, unknown]))
      : o.op === "setDuration" ? [[`duration:${o.scene}`, o.durationMs]] : o.op === "setSceneSurface" ? Object.entries(o.surface).map(([k, v]) => [`surface:${o.scene}:${k}`, v]) : [];
    for (const [k, v] of pairs) { const j = JSON.stringify(v); if (seen.has(k) && seen.get(k) !== j) return "That asks for two values of the same thing."; seen.set(k, j); }
  }
}
