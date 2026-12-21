// V3.01 LI-5: the personal Home's data (spec 04). Only data the app already has: the first name, the device clock,
// the person's own projects and a local "last opened" record. No tracking, no model, nothing sent anywhere new.
import type { Part as AnswerPart } from "./answer";

// ---------------------------------------------------------------- greeting (04 §2.1)

export type DayPart = "morning" | "afternoon" | "evening";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const dayPart = (hour: number): DayPart => (hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : "evening");

/** "FRIDAY MORNING" / "Good morning," + "Mira." (the name is the emphasised word); without a name "Good morning." */
export function greeting(now: Date, firstName?: string | null, byName = true) {
  const part = dayPart(now.getHours()), name = byName ? firstName?.trim().split(/\s+/)[0] : undefined;
  return { day: `${DAYS[now.getDay()]} ${part}`, lead: name ? `Good ${part},` : `Good ${part}.`, name: name ? `${name}.` : undefined };
}

// ---------------------------------------------------------------- subjects (04 §3): a fixed keyword table, reviewed like copy

export type Subject = "systems" | "nature" | "science";
export const SUBJECTS: Record<Subject, { label: string; words: readonly string[] }> = {
  systems: { label: "Systems", words: ["system", "design", "api", "cache", "cdn", "kafka", "database", "network", "server", "web", "page", "load", "instagram", "queue", "storage", "http", "dns", "microservice"] },
  nature: { label: "Nature", words: ["bee", "plant", "animal", "ocean", "forest", "weather", "bird", "tree", "flower", "river", "insect", "climate"] },
  science: { label: "Science", words: ["photosynthesis", "atom", "energy", "cell", "physics", "chemistry", "molecule", "gravity", "light", "electric", "biology"] },
};
const ORDER: Subject[] = ["systems", "nature", "science"];
/** The subject of a title by whole-word stems from the table; none when nothing matches. */
export function subjectOf(...titles: (string | undefined)[]): Subject | undefined {
  const words = titles.join(" ").toLowerCase().match(/[a-z]+/g) ?? [];
  let best: Subject | undefined, score = 0;
  for (const s of ORDER) {
    const n = words.filter((w) => SUBJECTS[s].words.some((k) => w === k || (w.startsWith(k) && w.length - k.length <= 3))).length;
    if (n > score) { best = s; score = n; }
  }
  return best;
}
/** Up to 3 chips, subject + count, most projects first (04 §2.3). */
export function subjectCounts(titles: string[]): { subject: Subject; label: string; count: number }[] {
  const n = new Map<Subject, number>();
  for (const t of titles) { const s = subjectOf(t); if (s) n.set(s, (n.get(s) ?? 0) + 1); }
  return ORDER.filter((s) => n.has(s)).map((s) => ({ subject: s, label: SUBJECTS[s].label, count: n.get(s)! }))
    .sort((a, b) => b.count - a.count).slice(0, 3);
}

/** A stable seed per project (04 §4): the same project always gets the same cover, a rename changes it (FNV-1a). */
export function coverSeed(id: string, title: string): number {
  let h = 2166136261;
  for (const ch of `${id}\u0000${title}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** A small deterministic random sequence from a seed. */
export function seeded(seed: number) {
  let s = seed || 1;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)); s ^= s >>> 16; return (s >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- relative dates for the project list

export function relativeDay(iso: string, now: Date): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff <= 0) return "today";
  if (diff === 1) return "yesterday";
  if (diff < 7) return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
  return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
}
export const roleLabel = (role?: string) => (role ? role[0] + role.slice(1).toLowerCase() : "");

// ---------------------------------------------------------------- last opened (04 §1): local only, keyed by the user

export type Resume = { projectId: string; title: string; story?: string; scene: number; scenes: number; at: string };
/** A key-value store: localStorage (web) or an AsyncStorage adapter (mobile). */
export type KV = { get(key: string): string | null | Promise<string | null>; set(key: string, value: string): void | Promise<void>; remove(key: string): void | Promise<void> };
const RESUME_KEY = (userId: string) => `archloom:resume:${userId}`;

export const resumeStore = (kv: KV) => ({
  async read(userId: string): Promise<Resume | null> {
    try {
      const v = JSON.parse((await kv.get(RESUME_KEY(userId))) ?? "null");
      return v && typeof v.projectId === "string" && typeof v.title === "string" && Number.isInteger(v.scene) && Number.isInteger(v.scenes) ? v : null;
    } catch { return null; }
  },
  /** overwritten on every open (one record per user) */
  async write(userId: string, r: Resume) { try { await kv.set(RESUME_KEY(userId), JSON.stringify(r)); } catch { /* storage full or private: nothing kept */ } },
  /** sign-out, "Continue where I left off" off, or the project answered 403/404 */
  async clear(userId: string) { try { await kv.remove(RESUME_KEY(userId)); } catch { /* nothing kept */ } },
});
/** The record is dropped when its project is gone or no longer accessible (04 §2.2): a 403 or a 404. */
export const dropsResume = (status: number) => status === 403 || status === 404;

// ---------------------------------------------------------------- preferences (04 §6)

export type MotionPref = "full" | "calm" | "minimal";
// animatedBackground: the sign-in and Home backdrop moves (developer decision 2026-12-20); off: one still frame
export type Prefs = { motion: MotionPref; haptics: boolean; greetByName: boolean; resume: boolean; animatedBackground: boolean };
export const DEFAULT_PREFS: Prefs = { motion: "full", haptics: true, greetByName: true, resume: true, animatedBackground: true };
const PREFS_KEY = (userId: string) => `archloom:prefs:${userId}`;
/** The last "Animated background" choice on this device: the sign-in screen has no account to read it from. */
const DEVICE_BG_KEY = "archloom:animated-background";
export const prefsStore = (kv: KV) => ({
  async read(userId: string): Promise<Prefs> {
    try {
      const v = JSON.parse((await kv.get(PREFS_KEY(userId))) ?? "{}");
      return {
        motion: ["full", "calm", "minimal"].includes(v.motion) ? v.motion : DEFAULT_PREFS.motion,
        haptics: typeof v.haptics === "boolean" ? v.haptics : DEFAULT_PREFS.haptics,
        greetByName: typeof v.greetByName === "boolean" ? v.greetByName : DEFAULT_PREFS.greetByName,
        resume: typeof v.resume === "boolean" ? v.resume : DEFAULT_PREFS.resume,
        animatedBackground: typeof v.animatedBackground === "boolean" ? v.animatedBackground : (await this.device()).animatedBackground,
      };
    } catch { return { ...DEFAULT_PREFS }; }
  },
  async write(userId: string, p: Prefs) { try { await kv.set(PREFS_KEY(userId), JSON.stringify(p)); await kv.set(DEVICE_BG_KEY, String(p.animatedBackground)); } catch { /* this visit only */ } },
  /** Signed out (sign-in, sign-up): the defaults with this device's last background choice. */
  async device(): Promise<Prefs> {
    try { return { ...DEFAULT_PREFS, animatedBackground: (await kv.get(DEVICE_BG_KEY)) !== "false" }; } catch { return { ...DEFAULT_PREFS }; }
  },
});
/** The stricter of the system setting and the app setting wins (spec 02 §5). */
export function motionMode(pref: MotionPref, systemReduced: boolean): { reduced: boolean; calm: boolean } {
  const reduced = systemReduced || pref === "minimal";
  return { reduced, calm: reduced || pref === "calm" };
}

/**
 * The sign-in and Home backdrop: still (one frame, no loop) under the system's Reduce Motion, Motion "Minimal" or
 * "Animated background" off; slower under Calm. The background switch is independent of the Motion setting.
 */
export function backdropMode(p: Pick<Prefs, "motion" | "animatedBackground">, systemReduced: boolean): { still: boolean; calm: boolean } {
  const { reduced, calm } = motionMode(p.motion, systemReduced);
  return { still: reduced || !p.animatedBackground, calm };
}

// ---------------------------------------------------------------- Quick check (LI-6): the answer's own quiz parts

export type QuizPart = Extract<AnswerPart, { kind: "quiz" }>;
export const quizzesOf = (parts?: readonly AnswerPart[]): QuizPart[] => (parts ?? []).filter((p): p is QuizPart => p.kind === "quiz");
/** The word of a question shown bold (UI-23 20d): the longest word of the question that no option repeats. */
export function emphasisWord(q: QuizPart): string | undefined {
  const opts = q.options.join(" ").toLowerCase();
  return (q.q.match(/[A-Za-z][A-Za-z'-]{3,}/g) ?? [])
    .filter((w) => !opts.includes(w.toLowerCase()) && !/^(what|which|where|when|does|would|could|should|about|their|there|these|those|usually)$/i.test(w))
    .sort((a, b) => b.length - a.length)[0];
}
