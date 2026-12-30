// The icon studio: the lesson model decides WHAT each card should show ("idea"); this second call, a dedicated illustrator
// prompt, designs the picture itself, new for this topic, from simple shapes and ready-made pictures of real things (emoji.ts).
// Code only validates (board.ts cleanPic) and scales. A card whose drawing fails keeps its icon or motion.
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { cleanPic, compose, liner, type PicPart } from "../../../../libs/canvas-core/src";
import { NO_KEY, errorOf, extras, llm, type Llm } from "./key";
import { provider } from "./usage";
import { clear, dye, faults, named, plainPic, readyFor, readyIn, withEmoji } from "./emoji";

export type Card = { id: string; title: string; sub?: string; say?: string; idea: string; scene?: boolean }; // scene: it fills a scene of a video, so it must be recognised at once; say: what the viewer hears and reads while the picture shows

const SHAPES = `Parts: a thing is made of parts, drawn back to front; each part says its shape, size, colour and WHERE it sits. You never write coordinates; the computer places them. The canvas is 100 x 100.
{"id":"base","s":"circle","w":70,"fill":"#e8c58a","at":"center"}
s (shape): circle, ellipse, rect (r rounds the corners), tri (a pointed top), wedge (a slice; "span" degrees wide, point down), leaf, drop (a flame or a water drop), star ("n" points), ring (a hollow circle, an outline), line.
emoji: a finished, beautifully drawn picture of a real thing, named by one emoji character in "of": {"id":"bee","s":"emoji","of":"🐝","w":44,"at":"center","move":"bob"}. It has its own colours; only w, rot, at and move apply (move: bob, pulse, pop, spin, blink or flow). Nearly every animal, plant, food, person, vehicle, building, tool, device and weather has one.
w, h: size in canvas units (h defaults to w for circle, rect and star; 0.6 w for the others). "rot": degrees. "fill": "#rrggbb".
"at": where it sits.
  center, top, bottom, left, right, top-left, top-right, bottom-left, bottom-right   on the canvas
  in:ID   centred inside the earlier part ID (in:ID top, in:ID bottom, in:ID left, in:ID right: toward that side)
  on:ID   sitting on top of it (a lid, a roof, a flame on a candle)   under:ID   below it   left:ID, right:ID   beside it (a handle, an arm)
  scatter:ID with "n": n copies spread inside it (toppings, seeds, dots)   ring:ID with "n": n copies on its rim, pointing out (spokes, teeth); "ring:ID out": just outside it (sun rays, petals)
  row:ID with "n": n copies in a line across it (windows, buttons, slices)
line: {"s":"line","pts":[[40,30],[34,22],[42,14]],"curve":true,"color":"#9aa5c8"} an open stroke in canvas units (steam, a smile, a motion line); the only part with coordinates.
"move": what the part DOES, so the picture shows the idea working. The computer animates it in a loop; you never write timings.
  pop (springs in; copies take turns)   pulse (breathes)   spin (turns round; copies on ring:ID turn round their parent: a wheel, a fan)
  swing (rocks from its top: a pendulum, a bell; "swing bottom": a needle, a lever)   bob (floats: steam, a balloon, a boat)
  blink (fades on and off: a light, a signal)   fill (rises from its foot: liquid, a pile, a queue)   drain (sinks to its foot: sand, a battery)
  grow (stretches from its left: a bar, a road, progress)   flow from:A to:B (travels from part A to part B; "n" copies follow each other: data, cars, sand grains)
  A number after the verb starts it later in the loop ("pop 0.5"); parts with the same verb and no number move together.`;

const EX_MUG = [{ id: "dish", s: "ellipse", w: 82, h: 14, fill: "#cfd6ee", at: "bottom" }, { id: "mug", s: "rect", w: 52, h: 48, r: 14, fill: "#e5566d", at: "center" }, { s: "ring", w: 26, color: "#e5566d", at: "right:mug" }, { id: "top", s: "ellipse", w: 46, h: 14, fill: "#f3d9c4", at: "in:mug top" }, { s: "ellipse", w: 38, h: 10, fill: "#5b3a29", at: "in:top" }, { s: "line", pts: [[42, 30], [36, 22], [44, 14], [40, 6]], curve: true, color: "#9aa5c8", move: "bob" }, { s: "line", pts: [[56, 30], [50, 22], [58, 14], [54, 8]], curve: true, color: "#9aa5c8", move: "bob 0.5" }];
const EX_CANDLE = [{ id: "glow", s: "circle", w: 48, fill: "#fff1c2", at: "top" }, { id: "dish", s: "ellipse", w: 62, h: 12, fill: "#6b76a8", at: "bottom" }, { id: "wax", s: "rect", w: 24, h: 46, r: 4, fill: "#f7ecd6", at: "center" }, { s: "rect", w: 9, h: 46, r: 4, fill: "#e6d5b3", at: "in:wax right" }, { s: "drop", w: 18, h: 26, fill: "#f6a23b", at: "on:wax", move: "swing bottom" }, { s: "drop", w: 8, h: 14, fill: "#ffe08a", at: "on:wax", move: "pulse" }];

const EX_JUG = [{ id: "glass", s: "rect", w: 34, h: 44, r: 6, fill: "#dceaf7", at: "bottom-right" }, { s: "rect", w: 28, h: 36, r: 4, fill: "#4f9be0", at: "in:glass bottom", move: "fill" }, { id: "jug", s: "rect", w: 40, h: 34, r: 10, rot: 25, fill: "#e5566d", at: "top-left" }, { s: "rect", w: 8, h: 22, r: 4, fill: "#f49aa7", at: "in:jug left" }, { s: "ring", w: 16, color: "#e5566d", at: "left:jug" }, { id: "lip", s: "circle", w: 6, fill: "#4f9be0", at: "in:jug right" }, { s: "drop", w: 7, h: 10, fill: "#4f9be0", n: 3, move: "flow from:lip to:glass" }];

const EX_BEE = [{ id: "sky", s: "circle", w: 96, fill: "#d9efff", at: "center" }, { id: "hill", s: "ellipse", w: 74, h: 18, fill: "#8cc97a", at: "bottom" }, { id: "flower", s: "emoji", of: "🌻", w: 46, at: "bottom-left" }, { id: "bee", s: "emoji", of: "🐝", w: 36, at: "top-right", move: "bob" }, { s: "circle", w: 4, fill: "#ffc23d", n: 4, move: "flow from:flower to:bee" }];

export const STUDIO = `You are the illustrator of a whiteboard tutor. For each card you get a title and an "idea": the one concrete thing a viewer should recognise at a glance, with the sound off. "say" is the caption beside it: the picture shows the very thing the caption talks about. If the caption says suitcase and the idea says bag or box, draw a suitcase. "ready" lists finished pictures of things the card names: when one is the main thing, use it as the main picture. Design a polished, premium spot illustration of that thing, new for this card. The computer adds the light, gradients and shadows to every part, so you design shape, layers and colour. Never fall back to a generic symbol (a gear, a check mark, a lightbulb, a star) unless the idea is that.
Output JSON Lines, nothing else, no code fences: one object per card, {"id":"<card id>","plan":"<one sentence>","parts":[<parts, back to front>]}.
"plan" comes first: what the thing is made of, as a short list of parts with their colours ("a tan round base, a red sauce disc inside it, a yellow cheese disc inside that, six dark red pepperoni scattered on the cheese, green basil leaves"). Then "parts" lists exactly those parts.
${SHAPES}
How to design well:
- Ask yourself: would a ten-year-old name this thing in one second? A grey block with an orange bar is not "a mechanical arm". When a machine is hard to recognise, show the familiar thing it works on, large, and only hint at the machine (big coffee beans with small brown crumbs falling below them for a grinder, a red beam across a suitcase, an arrow of moving dots towards the plane).
- When the main thing, or a thing beside it, has an emoji, use the "emoji" part for it instead of drawing it from shapes: 1 to 3 of them, the main one w 45 to 65. Then build the scene around them with your own shapes: the ground, what flows between them, levels, beams, screens. Draw from shapes only what has no emoji. Never use an emoji that is a letter, a number, a flag or a plain symbol, and never one that only hints at the idea.
- Show each thing once: an emoji and your own drawing of the same thing never go together. When its level must rise or fall (a jar filling, a battery draining), draw it from shapes and leave its emoji out.
- Arrange like a stage: standing things share one ground line, the one that acts faces or moves towards the one it acts on, and nothing important covers another thing. A gate, a door or a queue sits beside the person, not behind them.
- Think like an icon designer: one big recognisable silhouette (it fills about 70% of the canvas), then 3 to 6 details that make it THIS thing, nested INSIDE or ON it so it reads as one object, then a lighter highlight or a darker shade shape. 9 to 16 parts (4 to 10 with an emoji).
- Start with a round scene behind it: a circle, w 96, at center, in a soft tint that suits the idea (pale sky, warm cream, deep night blue), and keep everything else inside it. The thing must stand out clearly from that tint.
- Build depth in layers: something behind (a cloud, a hill, a table edge), the thing itself in the middle, a small detail in front. Give each large part a second, slightly darker or lighter part of the same colour inside it.
- Pick the viewpoint that reads best: top-down for food on a plate or a table, side view for tools and objects, front view for faces and bodies.
- Show the action when the idea is an action: the tool and the thing it works on, plus a motion line or two.
- Natural colours that suit the object (tomato red, cheese yellow, dough beige, wood brown, leaf green, steel grey-blue), 4 to 6 colours per icon, in one friendly style across all cards. No text, no letters, no numbers.
- Make it move: give 1 to 4 parts a "move" that shows what the idea DOES on this card (sand drains while the pile fills, a fan spins, requests flow from the phone to the server, a gauge needle swings, a queue fills). Choose the verb from the idea, never from the examples; the big silhouette usually stays still. fill, drain and grow hide part of the shape, so use them only for levels, bars and beams, never for a solid thing like an arm, a door or a box. The main motion must carry the meaning (things travel with flow, levels with fill or drain, progress with grow, turning machines with spin); pop, pulse and blink are only for small extras.
- An abstract idea gets a concrete metaphor that acts it out (rate limiting: a turnstile letting one person through; caching: a drawer handing out a file; a circuit breaker: a switch that flips open).
- Every card in the message gets a different picture and a different motion.
The examples below are other topics, only to show the technique: never reuse their parts unless your idea is that object.
Example, idea "a mug of coffee": ${JSON.stringify({ id: "coffee", plan: "a pale saucer, a red rounded mug on it, a ring handle on the right, a cream ellipse on top of the mug with dark coffee in it, two steam curves", parts: EX_MUG })}
Example, idea "a lit candle on a dish": ${JSON.stringify({ id: "candle", plan: "a yellow glow behind, a blue dish at the bottom, a tall cream candle with a shaded side, an orange flame with a light core on top", parts: EX_CANDLE })}
Example with emoji parts, idea "a bee collecting pollen": ${JSON.stringify({ id: "pollen", plan: "a pale sky circle, a green hill, a sunflower emoji on the left, a bee emoji top right, yellow pollen flowing from the flower to the bee", parts: EX_BEE })}
Example where the motion IS the idea, idea "a jug pouring water into a glass": ${JSON.stringify({ id: "pour", plan: "a pale glass bottom right whose blue water fills up, a red jug tilted top left with a handle, three drops flowing from its lip into the glass", parts: EX_JUG })}`;

// How many colours and shapes a studio picture must have to be kept (a first try below this is redrawn once)
const GOOD_SHAPES = 5;
const enough = (pic?: PicPart[]) => !!pic && pic.length >= GOOD_SHAPES && new Set(pic.map((p) => p.fill ?? p.color)).size >= 3 && pic.some((p) => p.move);
const ready = (c: Card) => [...new Set([...readyIn(c.idea), ...readyFor(`${c.title}. ${c.say ?? ""}`)])].slice(0, 4);
const plain = (c: Card) => { const thing = [c.idea, c.title, c.say ?? ""].map((w) => named(w)[0]).find(Boolean); return thing && plainPic(thing.of); };
type Try = { pic: PicPart[]; faults: string[]; clear: boolean };
const score = (t?: Try) => (t ? t.pic.length + (t.pic.some((p) => p.move) ? 100 : 0) - 50 * t.faults.length : -Infinity); // a moving picture beats a busier still one, a well arranged one beats both

// The app's own free Groq key limits tokens per minute PER MODEL, and a lesson uses most of its model's share: the illustrator
// is another model (LLM_STUDIO_MODEL overrides).
const SMALL = "openai/gpt-oss-20b"; // a small model draws blobs; it is only the fallback when the big one is rate limited
// Gemini: a stronger model than the lesson's draws clearly better (compared 2026-12-23), but is slower and often busy: then the lesson's own model draws.
const studioModel = (ai: Llm) => process.env.LLM_STUDIO_MODEL || (ai.provider === "groq" ? "openai/gpt-oss-120b" : ai.provider === "gemini" ? "gemini-4-hydrogen" : ai.model);
// The route ends everything at 60 s and then sends nothing (routes.ts, icons), so the studio keeps its own time (ms): all of it, and
// what the lesson's model needs of that when the stronger one is too slow (it took 8 s at most). Four pictures took the stronger one 46 s, three are usual.
export const STUDIO_TIME = { all: 56_000, backup: 12_000 };
const REST = 5 * 60_000; // after a SLOW answer the lesson's model draws for a while, so the rest of a story does not wait as long again; a refusal is quick, so the next group asks again
let restUntil = 0;
export const wakeStudio = () => { restUntil = 0; }; // tests

type Group = { until: number; spare: number; weak?: boolean }; // one request's cards: when to be done, the time kept for the backup, and whether the backup draws the rest of them
async function ask(ai: Llm, lesson: string, cards: Card[], hint: string, signal: AbortSignal, group: Group, again = true, small = false): Promise<Map<string, Try>> {
  const wait = group.until - group.spare - Date.now(), strong = ai.provider === "gemini" && studioModel(ai) !== ai.model && !group.weak && Date.now() >= restUntil && wait >= group.spare; // too little time left: the lesson's model at once
  const found = new Map<string, Try>(), model = small ? SMALL : ai.provider === "gemini" && !strong ? ai.model : studioModel(ai), room = strong ? 2000 : 1200; // its hidden thinking counts as answer
  const res = await provider({ ...ai, model }, `${ai.base}/chat/completions`, {
    method: "POST", signal: strong ? AbortSignal.any([signal, AbortSignal.timeout(wait)]) : signal,
    headers: { authorization: `Bearer ${ai.key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, [ai.tokens]: Math.min(4 * room, room * cards.length + room), ...extras({ ...ai, model }), ...(model.includes("gpt-oss") && { reasoning_effort: "low" }), messages: [
      { role: "system", content: STUDIO },
      { role: "user", content: `Lesson: ${lesson}\nCards to draw:\n${cards.map((c) => JSON.stringify({ id: c.id, title: c.title, ...(c.sub && { sub: c.sub }), ...(c.say && { say: c.say }), idea: c.idea, ...(ready(c).length && { ready: ready(c) }) })).join("\n")}${hint}` }] }),
  }).catch(() => null);
  const json = res?.ok ? await res.json().catch(() => null) : null; // the time can also run out while the answer comes in
  if (!json && strong && !signal.aborted) { // busy, over its free limit, withdrawn or too slow
    console.error("icon studio: status", res?.status, model, "refused or too slow, drawing with", ai.model);
    group.weak = true; if (!hint && (!res || res.ok)) restUntil = Date.now() + REST; // no answer, or half of one; a redraw had only the time that was left
    return ask(ai, lesson, cards, hint, signal, group, again);
  }
  if (!res?.ok) {
    const err = errorOf(await res?.json().catch(() => null)), m = String(err?.message ?? "").match(/try again in (?:(\d+)m)?([\d.]+)s/i), pause = m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 + 300 : 0;
    if (res?.status === 429 && again && pause > 0 && pause <= group.until - group.spare - Date.now() && !signal.aborted) { await new Promise((r) => setTimeout(r, pause)); return ask(ai, lesson, cards, hint, signal, group, false, small); }
    if (res?.status === 429 && !small && ai.provider === "groq" && !signal.aborted) return ask(ai, lesson, cards, hint, signal, group, false, true);
    console.error("icon studio failed: status", res?.status, err?.type, model); return found;
  }
  const text = String(json?.choices?.[0]?.message?.content ?? "").replace(/```(?:json)?/g, "");
  for (const line of liner()(text).split("\n")) { // models run the objects together on one line
    try { const o = JSON.parse(line.trim().replace(/^[,[\s]+|[,\]\s]+$/g, "")), card = cards.find((c) => c.id === o.id), parts = dye(o?.parts ?? o?.pic, `${card?.idea}. ${card?.title}`), pic = cleanPic(withEmoji(compose(parts))); if (pic && card) found.set(o.id, { pic, faults: faults(parts, readyIn(card.idea)), clear: clear(parts) }); } catch { /* not a line of ours */ }
  }
  return found;
}

// pictures for some cards; a card that comes back thin or badly arranged is asked for once more, told what was wrong, and the better of the two tries is kept
export async function drawIcons(ai: Llm, lesson: string, cards: Card[], left: AbortSignal, { all, backup } = STUDIO_TIME): Promise<Map<string, PicPart[]>> {
  if (!ai.key || !cards.length) return new Map();
  const group: Group = { until: Date.now() + all, spare: backup }, signal = AbortSignal.any([left, AbortSignal.timeout(all)]); // out of time: whatever is drawn by then is kept
  const first = await ask(ai, lesson, cards, "", signal, group);
  const poor = cards.filter((c) => { const t = first.get(c.id); return !enough(t?.pic) || t?.faults.length; });
  if (poor.length && !signal.aborted) {
    const why = poor.map((c) => { const t = first.get(c.id); return `- ${c.id}: ${[...(enough(t?.pic) ? [] : ['Too plain (few shapes or colours, or nothing moves): 8 to 12 shapes, 4 or more colours, its own details, and 1 to 4 parts with a "move" that shows what the idea does.']), ...(t?.faults ?? [])].join(" ")}`; });
    const second = await ask(ai, lesson, poor, `\nYour first drawing of these had faults. Draw each again and fix them:\n${why.join("\n")}`, signal, group);
    for (const [id, t] of second) if (score(t) >= score(first.get(id))) first.set(id, t);
  }
  // a scene shows a drawing only when it can be recognised; else the finished picture of what its words name, else its animated diagram
  return new Map(cards.flatMap((c): [string, PicPart[]][] => {
    const t = first.get(c.id), pic = !c.scene || (t?.clear && enough(t.pic) && !t.faults.length) ? t?.pic : plain(c) ?? (t?.clear ? t.pic : undefined);
    return pic ? [[c.id, pic]] : [];
  }));
}

// POST {lesson, cards:[{id,title,sub,idea}]} -> {pics:{id:[shapes]}}. Always 200 with whatever could be drawn: a card without a
// picture keeps its icon or motion, so the learner never sees an error for this.
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
export async function handleIcons(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  const cards: Card[] = (Array.isArray(body?.cards) ? body.cards.slice(0, 6) : []).flatMap((c: Record<string, unknown>) => {
    const id = clip(c?.id, 20), idea = clip(c?.idea, 80);
    return id && idea ? [{ id, ...(c.scene === true && { scene: true }), title: clip(c.title, 30), ...(clip(c.sub, 70) && { sub: clip(c.sub, 70) }), ...(clip(c.say, 240) && { say: clip(c.say, 240) }), idea }] : [];
  });
  const ai = llm();
  if (!cards.length) return Response.json({ pics: {} });
  if (!ai.key) return Response.json({ pics: {}, error: NO_KEY });
  const pics = await drawIcons(ai, clip(body?.lesson, 60), cards, req.signal);
  return Response.json({ pics: Object.fromEntries(pics) });
}
