// Interactive characters, stage 1: what a project stores about a character. Names of parts and colours only, never
// drawings: the drawings and the movement live in apps/next-app/public/characters/archloom-character.js, and a test
// keeps its part lists equal to these. Platform-free, like the document contract that reads it.
export const CHARACTER_PARTS = {
  hair: { waves: "Long waves", straight: "Long straight", bob: "Bob", fringe: "Fringe and long", topknot: "Messy top knot", updo: "Big bun", curls: "Big curls", pixie: "Short", braid: "Side braid" },
  clothes: { tee: "T-shirt", loose: "Loose T-shirt", vneck: "V-neck top", coat: "Coat and roll-neck", blazer: "Open blazer", hoodie: "Hoodie", kurta: "Kurta", shirt: "Collar shirt" },
  print: { plain: "Plain", stripes: "Stripes", dots: "Dots", leaves: "Leaves", confetti: "Confetti" },
  pose: { down: "Arms down", crossed: "Arms crossed", sign: "Holds a sign" },
  hat: { none: "None", band: "Headband", bucket: "Bucket hat", beanie: "Beanie", flower: "Flower" },
  ears: { none: "None", headset: "Headset", hoops: "Hoops", drops: "Drops" },
  extra: { none: "None", round: "Round glasses", square: "Square glasses", necklace: "Necklace", scarf: "Scarf" },
  eyes: { full: "Drawn eyes", dots: "Dot eyes" },
} as const;
export const CHARACTER_COLOURS = ["skin", "hairColor", "top", "trim", "headset", "accent"] as const;
export type CharacterSlot = keyof typeof CHARACTER_PARTS;
export type CharacterColour = (typeof CHARACTER_COLOURS)[number];
export type CharacterLook = { [K in CharacterSlot]: keyof (typeof CHARACTER_PARTS)[K] } & Record<CharacterColour, string> & { sign: string };
/** bg: a #rrggbb colour, or "none" for no background */
export type Character = { id: string; name: string; bg: string; look: CharacterLook };
export const CHARACTER_LIMITS = { count: 40, name: 40, sign: 16 } as const;

const START: CharacterLook = { hair: "bob", clothes: "tee", print: "plain", pose: "down", hat: "none", ears: "none", extra: "none", eyes: "full", skin: "#e8a983", hairColor: "#2c2436", top: "#d9572f", trim: "#fbf3e6", headset: "#ffd166", accent: "#ffc53d", sign: "Hello!" };
export type CharacterIdea = Omit<Character, "id"> & { say: string };
const idea = (name: string, say: string, bg: string, look: Partial<CharacterLook>): CharacterIdea => ({ name, say, bg, look: { ...START, ...look } });
export const CHARACTER_CAST: readonly CharacterIdea[] = [
  idea("Riya", "Waves, V-neck with leaves, arms crossed.", "#cfe3e0", { hair: "waves", clothes: "vneck", print: "leaves", pose: "crossed", ears: "hoops", skin: "#c98352", top: "#2f7f86", trim: "#ffd98a" }),
  idea("Nila", "Top knot, long coat and roll-neck.", "#f0dcc4", { hair: "topknot", clothes: "coat", ears: "drops", skin: "#a9683f", hairColor: "#35212b", top: "#5b6ee1" }),
  idea("Tess", "Big curls, round glasses, holds a sign.", "#dcd3f0", { hair: "curls", clothes: "loose", print: "stripes", pose: "sign", extra: "round", skin: "#8a5638", hairColor: "#1d1a26", top: "#e85a8a" }),
];
const HAIR = ["#1d1a26", "#35212b", "#5a3420", "#8a4a22", "#c98a3a", "#b23a4a", "#5b4bb0", "#9a9aa3"], ACCENT = ["#f26b3a", "#ffc53d", "#e85a8a", "#7c5ce0", "#fffaf0", "#3f8f56"];
export const CHARACTER_SWATCHES: Record<CharacterColour | "bg", readonly string[]> = {
  hairColor: HAIR, accent: ACCENT,
  skin: ["#f3cba8", "#e0a578", "#c98352", "#a9683f", "#8a5638", "#5f3a28"],
  top: ["#e9a52c", "#b8325a", "#5b6ee1", "#2f7f86", "#3f8f56", "#d9572f", "#2b2f45", "#f1ece2"],
  trim: ["#fbf3e6", "#ffc53d", "#f26b3a", "#e85a8a", "#8fd3c8", "#5b6ee1", "#2b2f45"],
  headset: ["#ffd166", "#2f7f86", "#f6ead6", "#ff7a59", "#5b6ee1", "#d4f55a", "#2b2f45"],
  bg: ["#cfe3e0", "#f0dcc4", "#dcd3f0", "#ffd9c2", "#d5e6b8", "#0f4c50", "#262b5e", "none"],
};

/** Three mixed ideas ("Show three more"). `random` returns 0..1, as Math.random. */
export function mixCharacters(random: () => number = Math.random): CharacterIdea[] {
  const any = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const part = <K extends CharacterSlot>(slot: K) => any(Object.keys(CHARACTER_PARTS[slot])) as CharacterLook[K];
  const three = <T,>(list: readonly T[]): T[] => { const left = [...list]; return [0, 1, 2].map(() => left.splice(Math.floor(random() * left.length), 1)[0]); };
  const names = three(["Asha", "Leela", "Noor", "Isha", "Maya", "Rhea", "Sana", "Diya"]), grounds = three(CHARACTER_SWATCHES.bg.slice(0, 5));
  return names.map((name, i) => {
    const hair = part("hair"), clothes = part("clothes"), hat = any(["none", part("hat")] as const);
    const P = CHARACTER_PARTS, say = `${P.hair[hair]}, ${P.clothes[clothes].toLowerCase()}${hat === "none" ? "" : ` and ${P.hat[hat].toLowerCase()}`}.`;
    return idea(name, say, grounds[i], {
      hair, clothes, hat, pose: part("pose"), print: any(["plain", part("print")] as const), extra: any(["none", part("extra")] as const),
      ears: hat === "bucket" ? "none" : part("ears"), // the brim covers them
      skin: any(CHARACTER_SWATCHES.skin), hairColor: any(HAIR.slice(0, 5)), top: any(CHARACTER_SWATCHES.top.slice(0, 7)), accent: any(ACCENT),
    });
  });
}

// ---- stage 2: an AI picks the parts from words or a picture ----

/** What people ask for that the library cannot show, as a closed list: only these words are ever counted, never what was typed or shown. */
export const MISSING_PARTS = ["bag", "backpack", "flowers", "phone", "laptop", "cup", "book", "headscarf", "helmet", "cap", "beard", "jewellery", "tattoo", "face mask", "other hair", "other hat", "other glasses", "other clothes", "other print", "other pose", "full body", "man", "child", "animal", "other"] as const;
export type MissingPart = (typeof MISSING_PARTS)[number];
export type CharacterReply = CharacterIdea & { missing: MissingPart[] };

const line = (v: unknown, max: number) => (typeof v === "string" ? [...v.replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("").trim() : "");
/**
 * An AI's answer as a character the document accepts. A part or colour it got wrong keeps the one in `from` (her current
 * look, or the plain start). Undefined when most parts are unusable: that is no answer.
 */
export function characterReply(raw: unknown, from?: Pick<Character, "name" | "bg" | "look">): CharacterReply | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>, look: Record<string, string> = { ...(from?.look ?? START) }, slots = Object.keys(CHARACTER_PARTS) as CharacterSlot[];
  const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
  let good = 0;
  for (const k of slots) { const v = r[k]; if (typeof v === "string" && Object.keys(CHARACTER_PARTS[k]).includes(v)) { look[k] = v; good++; } }
  if (good < slots.length / 2) return undefined;
  for (const k of CHARACTER_COLOURS) look[k] = hex(r[k]) ?? look[k];
  look.sign = line(r.sign, CHARACTER_LIMITS.sign) || look.sign;
  const missing = Array.isArray(r.missing) ? MISSING_PARTS.filter((m) => (r.missing as unknown[]).includes(m)) : [];
  return { name: from?.name ?? (line(r.name, CHARACTER_LIMITS.name) || "New character"), bg: r.bg === "none" ? "none" : hex(r.bg) ?? from?.bg ?? "#dcd3f0", look: look as CharacterLook, say: line(r.say, 160), missing };
}

// ---- the editor, one for web and phone: what can be changed, what lights up, what the AI is asked, what is exported ----

export const CHARACTER_FEELINGS = ["neutral", "happy", "curious", "confused", "impressed", "sorry", "surprised"] as const;
export type CharacterFeeling = (typeof CHARACTER_FEELINGS)[number];
export type CharacterPlace = CharacterSlot | "back";
type Place = { title: string; colour?: CharacterColour | "bg"; label?: string; /** the part of the drawing its small pictures show */ box?: string; /** where she lights up (CSS) */ glow?: string };
export const CHARACTER_PLACES: Record<CharacterPlace, Place> = {
  hair: { title: "Hair", colour: "hairColor", box: "140 5 360 440", glow: "#hairB,#hairF" },
  eyes: { title: "Face", colour: "skin", label: "Skin colour", box: "200 60 240 250", glow: "#face" },
  clothes: { title: "Clothes", colour: "top", box: "110 290 420 320", glow: "#body" },
  print: { title: "Print", colour: "trim", label: "Second colour", box: "110 330 420 280", glow: "#body" },
  pose: { title: "Pose", box: "60 60 520 550", glow: "#body,[data-v=pose-sign]" },
  hat: { title: "Hat", colour: "accent", box: "180 5 280 240", glow: "#hats,#hit-flower" },
  ears: { title: "Ears", colour: "headset", box: "190 60 260 250", glow: "#hit-headset" },
  extra: { title: "Extra", colour: "accent", box: "190 140 260 310", glow: "[data-v^=extra-]" },
  back: { title: "Background", colour: "bg" },
};
/** A coat or blazer: what shows is the top under it, always plain. */
export const isLayered = (l: CharacterLook) => l.clothes === "coat" || l.clothes === "blazer";
export const placeTitle = (p: CharacterPlace, l: CharacterLook) => (p === "print" && isLayered(l) ? "Under the coat" : CHARACTER_PLACES[p].title);
/** The colour a part offers now: none when it would change nothing she wears. */
export const placeColour = (p: CharacterPlace, l: CharacterLook): CharacterColour | "bg" | undefined =>
  p === "extra" && l.extra === "necklace" ? "headset" : (p === "hat" || p === "ears") && l[p] === "none" || p === "extra" && l.extra !== "scarf" || p === "print" && l.print === "plain" && !isLayered(l) && l.clothes !== "hoodie" && l.clothes !== "kurta" && l.clothes !== "shirt" ? undefined : CHARACTER_PLACES[p].colour;
/** The part one element of the drawing belongs to (its id and data-v), if it says so itself. */
export function placeOf(id: string, v: string): CharacterPlace | null {
  if (id === "hats" || id === "hit-flower") return "hat";
  if (id === "hit-headset") return "ears";
  if (v === "pose-sign") return "pose";
  if (v.startsWith("extra-")) return "extra";
  if (id === "hairB" || id === "hairF") return "hair";
  if (id === "body") return "clothes";
  return id === "face" || id === "hit-face" || id === "feat" ? "eyes" : null;
}

export const newCharacterId = () => `ch-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type CharacterAsked = { character: CharacterReply; left: number };
/** Words (and a picture) to the tutor service. An error is what to tell the person. Throws only when `signal` stopped it. */
export async function askCharacter(send: typeof fetch, ask: { words?: string; picture?: string; from?: Omit<Character, "id"> }, signal: AbortSignal): Promise<CharacterAsked | { error: string }> {
  const words = ask.words?.trim();
  try {
    const res = await send("/api/character", { method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ ...(words && { words }), ...(ask.picture && { picture: ask.picture }), ...(ask.from && { from: ask.from }) }) });
    const json = (await res.json().catch(() => null)) as (Partial<CharacterAsked> & { error?: unknown }) | null;
    if (!res.ok || !json?.character) return { error: typeof json?.error === "string" ? json.error : "The AI could not do that. Try again." };
    return json as CharacterAsked;
  } catch (e) {
    if (signal.aborted) throw e;
    return { error: "The AI could not be reached. Check your connection and try again." };
  }
}
const missingText = (missing: readonly string[]) => (missing.length ? ` We don't have this yet: ${missing.join(", ")}.` : "");
const leftText = (left: number, what: string) => `${left} ${what}${left === 1 ? "" : "s"} left this month.`;
export const madeText = ({ character, left }: CharacterAsked) => `Here is ${character.name}.${missingText(character.missing)} ${leftText(left, "new character")}`;
/** What the AI changed since `was`, put on `now`: a part changed by hand while it worked stays. next is undefined when nothing changed. */
export function applyAsked(now: Character, was: Omit<Character, "id">, { character: got, left }: CharacterAsked): { next?: Character; text: string } {
  const look = Object.fromEntries(Object.entries(got.look).filter(([k, v]) => v !== was.look[k as keyof CharacterLook]));
  const some = got.bg !== was.bg || Object.keys(look).length > 0;
  return { ...(some && { next: { ...now, bg: got.bg === was.bg ? now.bg : got.bg, look: { ...now.look, ...look } } }), text: `${some ? "Changed. Undo takes it back." : "Nothing changed."}${missingText(got.missing)} ${leftText(left, "change")}` };
}

const attr = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** The code people paste into a page: her settings and the whole engine, so it needs no other file and no request. */
export function characterCode(c: Character, engine: string): string {
  const ground = c.bg === 'none' ? '' : `;background:${c.bg}`;
  return `<!-- ${c.name.replace(/[<>]|--/g, '')}, made with ARCHLOOM. She follows the pointer by herself.
     Feeling: document.querySelector("archloom-character").react("happy", 1500)
     Speech:  document.querySelector("archloom-character").play("hello.mp3")   (after a click, browsers block sound before one) -->
<archloom-character look="${attr(JSON.stringify(c.look))}" style="max-width:560px${ground}"></archloom-character>
<script>
${engine.replace(/<\/(script)/gi, '<\\/$1').trim()}
</script>
`;
}
/** The same code as a page that opens by itself. */
export const characterPage = (c: Character, engine: string) =>
  `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${attr(c.name)}</title></head>\n<body>\n${characterCode(c, engine)}</body>\n</html>\n`;
export const characterFileName = (c: Character) => `${c.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "character"}.html`;
