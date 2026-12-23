// What the tutor learns across chats: preferences the learner states (the AI sends them as {"remember": "..."}) and
// design notes from reviewing its own diagrams. Both ride along with every next question, so results improve over time.
import { cleanPic, type PicPart } from "./board";
import { cleanDesign, type Design } from "./design";
import { cleanTaste, type Taste } from "./designer";
import { ADVICE, type Finding, type Kind } from "./review";

// key-value storage: window.localStorage fits as it is; on React Native pass AsyncStorage
export type Store = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
};

export type Note = { kind: Kind; style: string; seen: number; last: number }; // seen: diagrams that had it; last: when
export type Memory = { prefs: string[]; notes: Note[]; clean: number; design?: Design; icons?: [string, PicPart[]][]; taste?: Taste }; // taste: what the board designer learned (V3.04); clean: diagrams that passed review; design: the latest one the learner showed
export const EMPTY: Memory = { prefs: [], notes: [], clean: 0 };

const MAX_PREFS = 8, MAX_NOTES = 20, MAX_ICONS = 40;

// Pictures the icon studio drew, kept by the idea they show ("a ball of dough"): the same idea in a later lesson, or the same
// lesson asked again in another style, gets its picture at once instead of another model call
const ideaKey = (idea: string) => idea.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
export const recallIcon = (m: Memory, idea: string) => m.icons?.find(([k]) => k === ideaKey(idea))?.[1];
export function rememberIcon(m: Memory, idea: string, pic: PicPart[]): Memory {
  const k = ideaKey(idea);
  return k ? { ...m, icons: [...(m.icons ?? []).filter(([x]) => x !== k), [k, pic] as [string, PicPart[]]].slice(-MAX_ICONS) } : m;
}

export function remember(m: Memory, pref: string): Memory {
  const p = pref.replace(/\s+/g, " ").trim().slice(0, 100);
  if (!p) return m;
  const prefs = [...m.prefs.filter((x) => x.toLowerCase() !== p.toLowerCase()), p]; // a restated preference moves to the end (newest wins)
  return { ...m, prefs: prefs.slice(-MAX_PREFS) };
}

// count each kind of problem once per diagram
export function learn(m: Memory, findings: Finding[], style: string, now = Date.now()): Memory {
  if (!findings.length) return { ...m, clean: m.clean + 1 };
  const notes = m.notes.map((n) => ({ ...n }));
  for (const kind of new Set(findings.map((f) => f.kind))) {
    const n = notes.find((x) => x.kind === kind && x.style === style);
    if (n) { n.seen++; n.last = now; } else notes.push({ kind, style, seen: 1, last: now });
  }
  return { ...m, notes: notes.sort((a, b) => b.seen - a.seen || b.last - a.last).slice(0, MAX_NOTES) };
}

// the notes worth a place in the prompt: most frequent first, one line each
export const promptNotes = (m: Memory, count = 6) =>
  m.notes.slice(0, count).map((n) => `${n.style}: ${ADVICE[n.kind]}`);

// what the app has learned, a line each, for Settings on web and mobile (Forget all clears every one of them)
export const learnedLines = (m: Memory): string[] => [...(m.design ? [`Design: ${m.design.summary}`] : []), ...(m.taste && Object.keys(m.taste).length ? ["Whiteboard designs: which looks work well, and which you keep or change"] : []), ...m.prefs, ...promptNotes(m)];

export async function loadMemory(store: Store, key: string): Promise<Memory> {
  try {
    const m = JSON.parse((await store.getItem(key)) ?? "null");
    return { prefs: Array.isArray(m?.prefs) ? m.prefs.filter((p: unknown) => typeof p === "string") : [],
      notes: Array.isArray(m?.notes) ? m.notes.filter((n: Note) => n && n.kind in ADVICE) : [], clean: Number(m?.clean) || 0,
      ...(cleanDesign(m?.design) && { design: cleanDesign(m.design) }),
      ...(cleanTaste(m?.taste) && { taste: cleanTaste(m.taste) }),
      ...(Array.isArray(m?.icons) && { icons: m.icons.flatMap((e: unknown) => { const [k, pic] = Array.isArray(e) ? e : [], ok = typeof k === "string" ? cleanPic(pic) : undefined; return ok ? [[k, ok] as [string, PicPart[]]] : []; }).slice(-MAX_ICONS) }) };
  } catch { return EMPTY; }
}
