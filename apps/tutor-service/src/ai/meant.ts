// A story's pictures show what its words say. Small models write "box" or "parcel" for almost any object ("a laser scanning a
// moving box" while the voice says suitcase): when the words name no box, it becomes the thing they do name.
import { named, plainPic } from "./emoji";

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

export type Story = { cast: { as: string; is?: string }[]; place?: string; turn?: number };
// things the picture library has no picture of, or the wrong one (its map is a map of the world): the stage draws them itself
const DRAWN: [prop: string, words: RegExp][] = [["laser", /\b(?:laser|lidar)\b/i], ["floorplan", /\b(?:floor ?plan|blueprint|digital map|map of (?:the|your|a|its) (?:room|house|home|flat|floor))\b/i], ["shoe", /\b(?:shoe|sneaker|slipper)s?\b/i], ["stairs", /\b(?:stairs|staircase|stairway)\b/i]];
const SCENERY = /sun|cloud|rain|star|moon|sky|fire|water|person|man|woman|face|hand/; // it is in the place already, or says nothing beside somebody
/** One line of a Creative story with somebody in it. An idea nobody could draw clearly ("a closed nostril", "a floor plan on a screen"), or one that
 *  shows the animal of the story once more, is acted out by the one it is about, with a finished picture of the thing beside them when there is one. */
export function acted(line: string, story: Story): string {
  let step: Obj; try { step = obj(JSON.parse(line)); } catch { return line; }
  const cast = obj(step.board).cast;
  if (Array.isArray(cast)) story.cast = cast.map(obj).flatMap((c) => (typeof c.as === "string" && c.as ? [{ as: c.as, ...(typeof c.is === "string" && !/^(person|human|(wo)?man|boy|girl|child)$/i.test(c.is) && { is: c.is.toLowerCase() }) }] : []));
  let changed = false;
  for (const i of (Array.isArray(step.add) ? step.add : [step.add]).map(obj)) {
    if (i.type !== "scene") continue;
    const stage = obj(i.stage); if (typeof stage.place === "string" && stage.place !== "map" && stage.place !== "phone") story.place = stage.place;
    const star = story.cast.find((c) => c.is) ?? story.cast[0];
    if (!star || !story.place || i.stage || i.anim || i.widget || typeof i.idea !== "string") continue;
    const own = (w: string) => !!star.is && w.toLowerCase().includes(star.is), things = (w: unknown) => (typeof w === "string" ? named(w) : []).filter((n) => !own(n.name) && !SCENERY.test(n.name));
    const shown = [i.idea, i.head, step.say].map((t) => DRAWN.find(([, w]) => w.test(String(t ?? "")))?.[0]).find(Boolean); // one thing, large: two beside somebody hide each other on a phone
    if (shown) { i.stage = { place: story.place, who: [{ as: star.as, act: "point", mood: "calm" }], props: [shown] }; delete i.idea; changed = true; continue; }
    if (named(i.idea).length && !own(i.idea)) continue; // a thing with a finished picture of its own
    const thing = [i.idea, i.head, String(step.say ?? "").split(/(?<=[.!?])\s/)[0]].flatMap(things)[0], pic = thing && plainPic(thing.of, true), turn = (story.turn = (story.turn ?? -1) + 1);
    i.stage = { place: story.place, who: [{ as: star.as, act: pic ? "point" : ["think", "stand", "wave"][turn % 3], mood: ["calm", "surprised", "happy"][turn % 3] }] }; delete i.idea; if (pic) i.pic = pic;
    changed = true;
  }
  return changed ? JSON.stringify(step) : line;
}
