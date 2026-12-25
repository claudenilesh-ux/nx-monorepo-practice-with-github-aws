// A story's pictures show what its words say. Small models write "box" or "parcel" for almost any object ("a laser scanning a
// moving box" while the voice says suitcase): when the words name no box, it becomes the thing they do name.
import { named } from "./emoji";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const BOX = /\b(?:(?:moving|plain|small|large|cardboard|shipping) )?(?:box|parcel|package)(es|s)?\b/gi, SAYS_BOX = /\b(?:box|parcel|package|carton|deliver|courier|warehouse|shipment)/i;
const PROPS: [prop: string, words: RegExp][] = [["suitcase", /\b(?:suitcase|luggage|baggage)s?\b/i], ["laptop", /\b(?:laptop|computer)s?\b/i], ["cup", /\b(?:coffee|tea|mug|cup)s?\b/i], ["books", /\bbooks?\b/i], ["plant", /\bplants?\b/i], ["clock", /\bclocks?\b/i]];

/** One line of a Creative story, put right where its pictures leave its words. title: from the story's first line. */
export function meant(line: string, title: string): string {
  if (!/"scene"/.test(line)) return line;
  let step: Obj; try { step = obj(JSON.parse(line)); } catch { return line; }
  const adds = Array.isArray(step.add) ? step.add.map(obj) : [], words = [title, step.say, ...adds.flatMap((i) => [i.head, i.kicker])].join(". ");
  const bare = adds.filter((i) => i.type === "scene" && !i.idea && !i.stage && !i.anim && !i.widget && i.head); // words only: its headline is drawn
  for (const i of bare) i.idea = i.head;
  if (SAYS_BOX.test(words) || !/box|parcel|package/i.test(line)) return bare.length ? JSON.stringify(step) : line;
  const thing = named(words, true)[0]?.said, prop = PROPS.find(([, w]) => w.test(words))?.[0];
  for (const i of adds) {
    if (typeof i.idea === "string" && thing) i.idea = i.idea.replace(BOX, (_, many) => (many ? `${thing}s` : thing)).replace(/\ba(?= [aeiou])/g, "an");
    const stage = obj(i.stage);
    if (Array.isArray(stage.props)) stage.props = [...new Set(stage.props.flatMap((p) => (p !== "parcel" ? [p] : prop ? [prop] : [])))];
    for (const w of Array.isArray(stage.who) ? stage.who.map(obj) : []) if (w.holds === "parcel") { if (prop) w.holds = prop; else delete w.holds; }
  }
  return JSON.stringify(step);
}
