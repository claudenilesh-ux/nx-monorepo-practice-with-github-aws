// V3.06 stage 2: a staged scene. The AI names what is there (a place, people, props, a route, a phone screen); this file
// checks it, dresses it for this one story and draws it. It travels in the document as one more looping diagram
// (anim kind "stage"), so saving, reading back and the page picture need nothing new. No two stories get the same set:
// colours, furniture, signs, people and the part of the place on show all come from the story's and the scene's numbers.
import type { Pen, Surface } from "./elements";
import { KINDS, WALKERS, HATS, NECKS, OUTFITS, beast, creatureOf, critter, sizeOf, type Creature, type Kind } from "./creatures";
import { LAND_NAMES, air, isLand, land, landTones, type LandName } from "./lands";
import { HAIRS, HELD, lampAt, PLACE_NAMES, PROP_NAMES, WEARS, brush, handPhone, mapOf, person, place, prop, routeMap, tonesOf, type Act, type Brush, type Mood, type PlaceName, type PropName, type Tones, type Who } from "./staging";

const ACTS = ["stand", "walk", "wave", "point", "hold", "think", "shrug"] as const satisfies readonly Act[];
const MOODS = ["calm", "happy", "worried", "surprised"] as const satisfies readonly Mood[];
const SKINS = ["#f3cdab", "#e6b18a", "#c98a5e", "#a86e47", "#7f4f33", "#5f3a27"];
const HANDS: readonly PropName[] = ["cup", "books", "laptop", "parcel", "plant", "clock"]; // what fits in two hands
type Look = { build: "man" | "woman"; hair: (typeof HAIRS)[number]; wear: (typeof WEARS)[number]; skin: number; tint: number; beard: boolean; glasses: boolean; bag: boolean }; // skin: of SKINS; tint: the clothes' colours
type Player = Look & { act: Act; mood: Mood; holds?: PropName; is?: Creature; four?: true }; // is: an animal or a robot, not a person. four: on four feet, as in nature
type Spot = PlaceName | LandName | "map" | "phone";
/** What the AI writes: only names. */
export type StageAsk = { place?: Spot; signs?: string[]; who?: { as: string; act: Act; mood: Mood; holds?: PropName }[]; props?: PropName[]; stops?: string[]; button?: string; night?: boolean };
/** A checked scene, everything decided. pic: the AI's own drawing stands in it. */
export type StageAnim = { kind: "stage"; place: Spot; seed: number; dice: number; night: boolean; signs: string[]; who: Player[]; props: PropName[]; stops: string[]; button: string; pic: boolean };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max).replace(/[\ud800-\udbff]$/, "").trim() : "");
const strs = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.slice(0, n).map((x) => str(x, max)).filter(Boolean) : []);
const one = <X extends string>(v: unknown, of: readonly X[]): X | undefined => (of.includes(v as X) ? (v as X) : undefined);
const whole = (v: unknown, below: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < below ? (v as number) : 0);
const PLACES: readonly Spot[] = [...PLACE_NAMES, ...LAND_NAMES, "map", "phone"];
const propsOf = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => one(x, PROP_NAMES)).filter((x): x is PropName => !!x))].slice(0, 2) : []);

/** How the lesson model asks for a stage; every name comes from the lists above, so the guide cannot drift from what is drawn. */
export const STAGE_GUIDE = `A "stage" puts a scene in a place, with people who act it out: {"place":"<${PLACES.join("|")}>","who":[{"as":"<name>","act":"<${ACTS.filter((a) => a !== "hold").join("|")}>","mood":"<${MOODS.join("|")}>","holds":"<${HANDS.join("|")}>"}],"props":["<${PROP_NAMES.join("|")}>"]}
Use the real place (check-in is an airport, not a shop); leave it out when none fits. Use the real prop: a suitcase, not a parcel. who and props: 0 to 2 each; holds replaces act. "signs": up to 4 names (<= 12 chars) on shops or boards; "night": true after dark. map, for a real journey, needs "stops": 2 to 5 names (<= 14 chars) and no who. phone is a hand holding one: signs[0] is the app, "button" (<= 14 chars) is pressed, props[0] or the idea is on it. map and phone: once each.
Describe the people in line 1's board: "cast":[{"as":"Mia","look":"<man|woman>","skin":"<light|medium|dark>","hair":"<${HAIRS.join("|")}>","wear":"<${WEARS.join("|")}>"}], at most 4, all different. One name is one person.`;
/** Sent only with a question that may want one, so every other story keeps the short prompt. */
export const CAST_GUIDE = `ANIMALS AND ROBOTS can be in the "cast" too, instead of a person: {"as":"Rumi","is":"<${KINDS.join("|")}>","feet":<4|2>}. A "robot" has two legs, a "rover" has wheels (a robot vacuum, a Mars rover). 4: a real animal, in a story about nature. 2: it lives like a person, dressed, in a tale or for fun; then you may add "colour":"#rrggbb", "hat":"<${HATS.slice(1).join("|")}>", "neck":"<${NECKS.slice(1).join("|")}>", "outfit":"<jumper|coat>". Take the animal the question is about, or the one it names. NEVER put another animal in its place: one that is not in this list (a penguin, a whale) is no cast member, it is the "idea" of a scene.
When the question is about an animal or a robot of this list, it is on a stage in most of the staged scenes, in the place it lives, and first and last; a part of it or what it does (a hump, wide feet, a drink) is a stage with it too, not an "idea".`;

export function cleanAsk(v: unknown): StageAsk | undefined {
  const r = obj(v), at = one(r.place, PLACES), stops = strs(r.stops, 5, 14), props = propsOf(r.props), button = str(r.button, 14), signs = strs(r.signs, 4, 12), indoors = at === "home" || at === "shop" || at === "office" || at === "airport";
  const who = (Array.isArray(r.who) ? r.who : r.who ? [r.who] : []).slice(0, 2).map((x) => { const o = typeof x === "string" ? { as: x } : obj(x), holds = one(o.holds, HANDS); return { as: str(o.as ?? o.name, 20) || "someone", act: holds ? "hold" as const : one(o.act, ACTS.filter((a) => a !== "hold")) ?? "stand", mood: one(o.mood, MOODS) ?? "calm", ...(holds && { holds }) }; });
  for (const x of Array.isArray(r.who) ? r.who.slice(0, 2) : [r.who]) { const big = one(obj(x).holds, PROP_NAMES); if (big && !HANDS.includes(big) && !props.includes(big) && props.length < 2 && at !== "map") props.push(big); } // too big to hold (a suitcase): it stands beside them
  for (const x of ["car", at === "home" && "lamp"] as const) if (indoors && x && props.includes(x)) props.splice(props.indexOf(x), 1); // every home has its lamp
  if (at === "map" ? stops.length < 2 : !at && !who.length && !props.length) return undefined; // nothing to stage: the scene is drawn as before
  return { ...(at && { place: at }), ...(signs.length && { signs }), ...(who.length && { who }), ...(props.length && { props }), ...(at === "map" && { stops }), ...(button && { button }), ...(r.night === true && { night: true }) };
}

const hashed = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ (c.codePointAt(0) as number), 16777619) >>> 0; return h; };
const lookFrom = (h: number, given: Obj = {}): Look => {
  const n = (k: number) => hashed(`${h}/${k}`), build = one(given.look, ["man", "woman"] as const) ?? (n(1) % 2 ? "woman" : "man"), HAIR = build === "man" ? (["short", "crop", "curls", "bald", "short"] as const) : (["bob", "long", "bun", "ponytail", "curls"] as const);
  const skin = { light: n(4) % 2, medium: 2 + (n(4) % 2), dark: 4 + (n(4) % 2) }[String(given.skin)] ?? n(4) % 6;
  return { build, hair: one(given.hair, HAIRS) ?? HAIR[n(2) % 5], wear: one(given.wear, WEARS) ?? (["tee", "hoodie", "shirt", "jacket", ...(build === "woman" ? (["dress"] as const) : [])] as const)[n(3) % (build === "woman" ? 5 : 4)], skin, tint: n(5) % 1000, beard: build === "man" && n(6) % 3 === 0, glasses: n(7) % 4 === 0, bag: n(8) % 4 === 0 };
};
const SAME: Record<string, Kind> = { kitten: "cat", hound: "dog", bunny: "rabbit", hare: "rabbit", sheep: "lamb", cheetah: "leopard", stag: "deer", reindeer: "deer", android: "robot", bot: "robot" };
const TALE = new RegExp(`\\b(${[...KINDS, ...Object.keys(SAME)].join("|")}|animal|pet|creature|wildlife|zoo|farm|fairy ?tale|tale|fable|bedtime|kid|child|children)(s|es)?\\b|\\b(puppies|geese|foxes|wolves|bunnies)\\b`, "i");
export const wantsAnimals = (question: string) => TALE.test(question);
const kindOf = (v: unknown): Kind | undefined => { const w = str(v, 24).toLowerCase().replace(/^(the|a|an) /, ""); return one(w, KINDS) ?? (Object.hasOwn(SAME, w) ? SAME[w] : undefined); };
// one animal differs from the next of its kind, story by story; a colour the AI gives comes first
const FURS: Partial<Record<Kind, Record<string, string>[]>> = {
  cat: [{}, { pattern: "tuxedo" }, { pattern: "tabby", coat: "#e0893a", mark: "#a84f1c", light: "#f8ead0" }, { pattern: "tabby", coat: "#8f97a6", mark: "#4c5265", light: "#f4efe8", eye: "#8fbf6a" }, { coat: "#f1e6d4", light: "#ffffff", mark: "#c9a884", eye: "#5b9bc0" }],
  dog: [{}, { coat: "#8a5a3a", light: "#f1dfc4", mark: "#5b3622" }, { coat: "#e8d3ad", light: "#fbf3e2", mark: "#b98a55" }], rabbit: [{}, { coat: "#f4efe8", light: "#ffffff", mark: "#c9b8a8" }, { coat: "#a47b5c", light: "#f3e2cc", mark: "#6f4c37" }], bear: [{}, { coat: "#5b3b2c", light: "#b98a66", mark: "#3a241b" }], lamb: [{}, {}, { coat: "#8a6250", light: "#c99c84", mark: "#5f4036" }],
};
function beastFrom(kind: Kind, h: number, given: Obj): Pick<Player, "is" | "four"> {
  const n = (k: number) => hashed(`${h}/a${k}`), colour = /^#[0-9a-f]{6}$/i.test(String(given.colour ?? given.color)) ? { coat: given.colour ?? given.color } : undefined, furs = FURS[kind] ?? [{}], dressed = ["hat", "neck", "outfit"].some((k) => typeof given[k] === "string" && given[k] !== "none"), two = given.feet === 2 || given.feet === "2", four = WALKERS.includes(kind) && !two && (!dressed || given.feet === 4 || given.feet === "4");
  const own = two && !dressed && kind !== "robot" && kind !== "rover" ? [{ neck: "scarf" }, { outfit: "jumper" }, { outfit: "coat" }, { neck: "bandana" }][n(2) % 4] : {}, tint = (k: number) => CLOTHES[(n(3) + k * 3) % 10], cloth = four ? {} : { hat: given.hat, neck: given.neck, outfit: one(given.outfit, OUTFITS.filter((o) => o !== "blanket")), ...own };
  return { is: creatureOf({ ...(colour ? {} : furs[n(1) % furs.length]), kind, ...colour, ...cloth, hatColor: tint(0), neckColor: tint(1), outfitColor: tint(2), print: ["plain", "stripes", "dots"][n(4) % 3] }), ...(four && { four: true as const }) };
}
type Cast = (name: string) => (Look & Pick<Player, "is" | "four">) | undefined;
/** The people of a story, by name: from the header when the AI described them, else made up from the name, so the same name is always the same person. */
export function castOf(cast: unknown, seed: number): Cast {
  const given = new Map((Array.isArray(cast) ? cast : []).slice(0, 8).map(obj).map((o) => [str(o.as ?? o.name, 20).toLowerCase(), o]));
  return (name) => {
    const h = hashed(`${seed}:${name.toLowerCase()}`), who = given.get(name.toLowerCase()), what = str(who?.is, 24), kind = kindOf(what || (who ? "" : name)), look = lookFrom(h, who);
    if (kind) return { ...look, ...beastFrom(kind, h, who ?? {}) };
    return what && !/^(person|human|people|(wo)?man|boy|girl|child)$/i.test(what) ? undefined : look; // an animal we cannot draw is left out: never another one, never a person in its place
  };
}
export function stageOf(ask: StageAsk, o: { seed: number; dice: number; pic: boolean; cast: Cast }): StageAnim {
  const props = [...(ask.props ?? [])], who = (ask.who ?? []).slice(0, o.pic ? 1 : 2).flatMap(({ as, ...p }): Player[] => { const is = o.cast(as); if (!is) return []; if (!is.four || !p.holds) return [{ ...is, ...p }]; if (!props.includes(p.holds) && props.length < 2) props.push(p.holds); return [{ ...is, act: "stand", mood: p.mood }]; }); // paws on the ground hold nothing: it lies beside them
  return { kind: "stage", place: ask.place ?? "plain", seed: o.seed, dice: o.dice, night: ask.night ?? false, signs: ask.signs ?? [], who, props, stops: ask.stops ?? [], button: ask.button ?? "", pic: o.pic };
}
/** Read back from a document: the same thing again, or a safe one. */
export function cleanStage(v: unknown): StageAnim {
  const r = obj(v), who = (Array.isArray(r.who) ? r.who : []).slice(0, 2).map(obj).filter((p) => p.is === undefined || one(obj(p.is).kind, KINDS)).map((p): Player => { const holds = one(p.holds, HANDS); return { build: one(p.build, ["man", "woman"] as const) ?? "man", hair: one(p.hair, HAIRS) ?? "short", wear: one(p.wear, WEARS) ?? "tee", skin: whole(p.skin, SKINS.length), tint: whole(p.tint, 1000), beard: p.beard === true, glasses: p.glasses === true, bag: p.bag === true, act: one(p.act, ACTS) ?? "stand", mood: one(p.mood, MOODS) ?? "calm", ...(holds && { holds }), ...(p.is !== undefined && { is: creatureOf(p.is), ...(p.four === true && WALKERS.includes(creatureOf(p.is).kind) && { four: true as const }) }) }; });
  const at = one(r.place, PLACES) ?? "plain", stops = strs(r.stops, 5, 14);
  return { kind: "stage", place: at === "map" && stops.length < 2 ? "plain" : at, seed: whole(r.seed, 1_000_000), dice: whole(r.dice, 2000), night: r.night === true, signs: strs(r.signs, 4, 12), who, props: propsOf(r.props), stops, button: str(r.button, 14), pic: r.pic === true };
}

// ---- drawing ----
export type Box = { x: number; y: number; w: number; h: number };
const CLOTHES = ["#2f5d8c", "#e07a5f", "#f2b544", "#4f9d8a", "#b5476a", "#6d5fb0", "#d9734a", "#3f7f5f", "#c9566b", "#4a86b8"], LEGS = ["#3a3f55", "#40566b", "#4a4458", "#5a4a3f", "#2f4858"], SHOES = ["#e8573f", "#2f3a56", "#5b3a6b", "#d9d4c8", "#2a2a35"], HAIR = ["#1f1518", "#2c1f24", "#5a2f22", "#8a5226", "#c08a3e", "#a5432a"];
const dressed = (p: Player): Who => ({ hair: p.hair, wear: p.wear, build: p.build, skin: SKINS[p.skin], hairColor: HAIR[p.skin > 2 ? p.tint % 3 : p.tint % 6], top: CLOTHES[p.tint % 10], legs: LEGS[Math.floor(p.tint / 10) % 5], shoes: SHOES[Math.floor(p.tint / 50) % 5], beard: p.beard, glasses: p.glasses, ...(p.bag && { bag: CLOTHES[(p.tint + 3) % 10] }) });
const ease = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };
const TALL = 694, PACE = 0.75, STEP = 1 / (2 * 0.92 * PACE), SPEED = 2 * 282 * Math.sin(0.46) * 1.12 * 2 * 0.92 * PACE; // a person's height here; seconds a step takes; how far one goes in a second, so feet never slide
const tones = (a: StageAnim) => { const T = tonesOf(a.seed, a.night); return isLand(a.place) ? landTones(a.place, T) : T; };
const upright = (r: Box) => r.h > r.w * 1.2;
/** The page's colour, what the captions stand on. */
export const stageGround = (a: StageAnim) => { const T = tones(a); return { paper: T.wall, ground: a.place === "map" || a.place === "phone" ? T.wall2 : a.night ? T.floor2 : T.floor }; };
/** Where the AI's own drawing goes on the page: beside the people, or on the phone's screen. */
export function picSpot(a: StageAnim, w: number, h: number): { x: number; y: number; size: number } {
  const r = { x: 0, y: 0, w, h };
  if (a.place === "phone") { const s = phoneAt(r); return { x: s.x, y: s.y - 96 * s.s, size: 200 * s.s }; }
  const size = upright(r) ? w * (a.who.length ? 0.5 : 0.72) : h * (a.who.length ? 0.42 : 0.5);
  return { x: a.who.length ? w * (upright(r) ? 0.7 : 0.64) : w / 2, y: FEET * h - size * 0.46, size };
}
const setSeed = (a: StageAnim) => (a.seed + PLACE_NAMES.indexOf(a.place as PlaceName) * 31) % 9973;
// how big each one is drawn, and how it goes: people as ever; an animal fits the room beside it, and comes closer when it is alone
const HURRY = 1.3, sized = (a: StageAnim, p: Player, spread: number) => {
  if (!p.is) return { k: 1.12, tall: TALL, side: TALL * 0.24, off: 0, speed: SPEED, step: STEP };
  const z = sizeOf(p.is.kind, !!p.four), alone = a.who.length === 1 && !a.pic && !a.props.length, room = spread * (!p.four ? 1 : alone ? 0.94 : a.who.length > 1 && a.who.every((q) => q.four) ? 0.5 : 0.62), half = (z.back + z.front) / 2, k = Math.min(alone && p.four ? 2 : 1.12 * (a.who.length > 1 ? z.beside : 1), (TALL + 26) / z.tall, room / half);
  return { k, tall: z.tall * k, side: half * k, off: ((z.front - z.back) / 2) * k, speed: (z.stride / z.step) * HURRY * k, step: z.step / HURRY };
};
const FEET = 0.725, phoneAt = (r: Box) => ({ x: r.x + r.w / 2, y: r.y + r.h * (upright(r) ? 0.485 : 0.49), s: Math.min((r.h * 0.5) / 690, (r.w * 0.62) / 356) * (upright(r) ? 1.12 : 1) });
const view = (a: StageAnim, r: Box) => { const z = (r.h * (upright(r) ? 0.44 : 0.5)) / TALL, half = r.w / 2 / z, lo = half - 250, hi = 2400 - half + 250; return { z, half, lo: Math.min(lo, hi), hi: Math.max(lo, hi) }; };
// where the camera and the people are at a moment
function blocking(a: StageAnim, r: Box, sec: number) {
  const v = view(a, r), room = v.lo < 1200 && v.hi > 1200 && upright(r) ? v.hi - v.lo : 0, dice = (a.dice % 97) / 96, spread = Math.min(v.half, 700), go = a.who.map((p) => sized(a, p, spread)), { speed: SPEED, step: STEP } = go[Math.max(0, a.who.findIndex((p) => p.act === "walk"))] ?? sized(a, {} as Player, spread), follow = a.who.length === 1 && a.who[0].act === "walk" && !a.pic && room > 900;
  const steps = follow ? Math.floor(Math.min(room * 0.8, 1500) / (SPEED * STEP)) : a.who.some((p) => p.act === "walk") ? Math.max(2, Math.round((v.half * 0.75) / (SPEED * STEP))) : 0, long = steps * STEP, gone = Math.min(sec, long) * SPEED;
  let cam = follow ? v.lo + (room - steps * STEP * SPEED) * dice + gone : room ? v.lo + room * dice : 1200;
  const xs = a.pic ? [-0.52] : a.who.length === 2 ? (!!a.who[0].four === !!a.who[1].four ? [-0.46, 0.46] : a.who[0].four ? [-0.3, 0.68] : [-0.68, 0.3]) : [a.props.length ? (a.who[0]?.four ? -0.3 : -0.22) : 0];
  if (a.place === "home" && !follow) { const lamp = lampAt(setSeed(a)), hit = xs.map((x) => cam + x * spread - lamp).find((d) => Math.abs(d) < 170); if (hit !== undefined) { const by = (hit < 0 ? -170 : 170) - hit; cam += cam + by < v.lo || cam + by > v.hi ? by - Math.sign(by) * 340 : by; } }
  return { ...v, cam, follow, long, go, at: a.who.map((p, i) => { const x = cam + xs[i] * spread; return p.act === "walk" && !follow ? x - (i ? -1 : 1) * (long * go[i].speed - Math.min(sec, long) * go[i].speed) : x; }) };
}
/** How far each person ends up from the lamp at home (for the test). */
export const standing = (a: StageAnim, r: Box) => blocking(a, r, 99).at.map((x) => x - lampAt(setSeed(a)));
/** What a close view looks at, on the page. */
export function stageFocus(a: StageAnim, r: Box): Box | undefined {
  if (a.place === "map") return undefined;
  if (a.place === "phone") { const p = phoneAt(r); return { x: p.x - 178 * p.s, y: p.y - 330 * p.s, w: 356 * p.s, h: 690 * p.s }; }
  const k = blocking(a, r, 99); if (!a.who.length) return undefined;
  const xs = k.at.map((x) => r.x + r.w / 2 + (x - k.cam) * k.z), h = Math.max(...k.go.map((g) => g.tall)) * k.z, side = Math.max(...k.go.map((g) => g.side)) * k.z; return { x: Math.min(...xs) - side, y: r.y + FEET * r.h - h, w: Math.max(...xs) - Math.min(...xs) + side * 2, h };
}

const phoneScreen = (b: Brush, a: StageAnim, T: Tones, sec: number) => {
  const title = a.signs[0] ?? ""; if (title) b.t(title, -132, -238, Math.min(34, 264 / (title.length * 0.6)), T.dark, "left"); else b.b(-132, -250, 150, 24, 12, T.dark);
  b.b(-132, -206, 264, 220, 26, T.wall2);
  if (!a.pic) { if (a.props[0]) b.at(0, -30, () => prop(b, a.props[0], T, 0), SCREEN[a.props[0]] ?? 0.42); else [70, 110, 90, 150, 176].forEach((v, i) => { const k = ease((sec - 0.4 - i * 0.16) / 0.7); b.b(-108 + i * 46, -12 - v * k, 30, v * k + 2, 8, i === 4 ? T.accent : T.second); }); }
  a.signs.slice(1, 3).forEach((s, i) => b.t(s, -132, 52 + i * 42, 26, T.dark, "left", 600)); for (let i = Math.max(0, a.signs.length - 1); i < 2; i++) b.b(-132, 42 + i * 40, i ? 210 : 264, 18, 9, T.wall2);
  b.b(-132, 132, 264, 66, 33, T.accent); const s = a.button || "OK"; b.t(s, 34, 166, Math.min(30, 170 / (s.length * 0.6)), T.dark);
};
const SCREEN: Partial<Record<PropName, number>> = { cup: 1.2, books: 1.2, laptop: 0.95, parcel: 1.1, clock: 1.1, plant: 0.6, car: 0.38, chair: 0.42, suitcase: 0.6 };

// what looks the same every frame is recorded once for each scene. Not while the page fades: a recording keeps the strength it was made with
const keys = new WeakMap<StageAnim, Map<string, object>>();
const keeper = (c: Surface, a: StageAnim, of: string) => (name: string, draw: () => void) => {
  if (!c.still || c.globalAlpha !== 1) return draw();
  let all = keys.get(a), key = all?.get(of + name); if (!all) keys.set(a, (all = new Map())); if (!key) all.set(of + name, (key = {}));
  c.still(key, draw);
};

/** The scene in box r at `sec` seconds. words: 0..1, how far the headline is there (the haze behind it goes with it). Not clipped: the caller decides how much may show around the box. */
export function drawStage(c: Surface, pen: Pen, a: StageAnim, r: Box, sec: number, words = 1) {
  const T = tones(a), cx = r.x + r.w / 2, b = { ...brush(c, pen), keep: keeper(c, a, "") };
  if (a.place === "map" || a.place === "phone") {
    b.b(r.x - r.w, r.y - r.h, r.w * 3, r.h * 3, 0, T.wall2); b.o(cx + (((a.dice % 11) / 10) - 0.5) * r.w * 0.5, r.y + r.h * 0.45, Math.min(r.w, r.h) * 0.52, T.wall);
    if (a.place === "phone") { const p = phoneAt(r), me = a.who[0] && !a.who[0].is ? dressed(a.who[0]) : dressed({ ...lookFrom(a.seed), act: "stand", mood: "calm" }); b.at(p.x, p.y, () => handPhone(b, me, T, sec, () => phoneScreen(b, a, T, sec), a.pic || !!a.props[0] || sec > 2.2), p.s); return; }
    const wide = upright(r) || r.w < r.h * 1.2 ? 100 : 190, size = Math.min((r.w * 0.94 * 100) / wide, r.h * (wide === 100 ? 0.54 : 0.52)), m = mapOf(a.stops, wide, a.dice);
    b.at(cx, r.y + r.h * 0.475, () => routeMap(b, m, T, size, ease((sec - 0.9) / (1.1 * a.stops.length)), wide)); return;
  }
  const k = blocking(a, r, sec), where = a.place;
  const enter = () => { c.save(); c.translate(cx, r.y + r.h * FEET); c.scale(k.z, k.z); c.translate(-k.cam, -90); };
  enter();
  const set = () => (isLand(where) ? land(b, where, T, { seed: a.seed + LAND_NAMES.indexOf(where) * 31 }) : place(b, where, T, { seed: setSeed(a), signs: a.signs })); // a place comes back as it was, also in a later scene
  keeper(c, a, "")("place", set); if (isLand(where)) air(b, where, T, k.cam - k.half, k.cam + k.half, sec);
  c.restore();
  if (words > 0) { const g = c.createLinearGradient(0, r.y, 0, r.y + r.h * 0.34), n = parseInt(T.wall.slice(1), 16), at = (v: number) => `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${v.toFixed(3)})`; g.addColorStop(0, at(0.97 * words)); g.addColorStop(0.64, at(0.95 * words)); /* the headline ends here: a dark board behind it must not show through */ g.addColorStop(1, at(0)); b.b(r.x - r.w, r.y - r.h * 0.5, r.w * 3, r.h * 0.84, 0, g); } // behind the people, so no head is ever greyed
  enter();
  // what is with the people: a cart is pushed, a case follows, a car drives by behind, the rest stands beside them
  const first = k.at[0] ?? k.cam, walking = a.who[0]?.act === "walk", spread = Math.min(k.half, 700), road = where === "street" || where === "meadow", beside = a.who[0]?.is ? blocking(a, r, 99).cam : k.cam, right = a.who.length === 1 && a.who[0].four ? 0.88 : 0.42; // an animal walks up to a thing that stays where it is, clear of its head
  if (!a.pic) a.props.forEach((p, i) => { const x = walking && p === "cart" ? first + 215 : walking && p === "suitcase" ? first - 150 : p === "car" ? (road ? k.cam - k.half - 500 + sec * 420 : k.cam + spread * 0.5) : beside + (a.who.length ? (i ? -0.8 : right) : i ? 0.4 : a.props.length > 1 ? -0.4 : 0) * spread; b.at(x, p === "car" && road ? 330 : p === "clock" ? -560 : walking && (p === "cart" || p === "suitcase") ? 84 : 40, () => prop(b, p, T, walking && sec > k.long && p === "cart" ? k.long : sec), a.who.length ? 1.12 : 1.5); });
  a.who.forEach((p, i) => { const on = p.act === "walk" && sec < k.long, later = i * 0.4, act = p.act === "walk" ? (on ? "walk" : "stand") : sec < 0.5 + later && p.act !== "hold" ? "stand" : p.act;
    if (p.is) { const is = p.is, holds = p.holds; b.at(k.at[i] - (i ? -1 : 1) * k.go[i].off, 90, () => (p.four ? beast(b, is, { go: on, mood: p.mood, sec: on ? sec * HURRY : sec + i * 1.7 }) : critter(b, is, { act: act === "shrug" ? "think" : act, mood: p.mood, sec: on ? sec * HURRY : sec + i * 1.7, ...(holds && { holds: () => b.at(0, 46, () => prop({ ...b, ground: () => undefined }, holds, T, sec), HELD[holds] ?? 0.6) }) })), k.go[i].k, 0, i === 1); return; }
    b.at(k.at[i], 90, () => person({ ...b, keep: keeper(c, a, `who${i} `) }, dressed(p), { view: on ? "side" : "front", act, mood: p.mood, sec: on ? sec * PACE : sec + i * 1.7, tones: T, ...(p.holds && { holds: p.holds }) }), 1.12, 0, i === 1); });
  c.restore();
}
