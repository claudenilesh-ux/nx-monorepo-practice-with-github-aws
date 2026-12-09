// Design reference handler: the learner shows a picture or a short video (sent as a few still frames) of a design they
// like; a vision model reads its layout, look and colours, mapped onto our own styles. The answer is checked by
// cleanDesign, saved by the client, and every later lesson is drawn in that design. Standard Request -> Response.
import { NO_KEY, errorOf, extras, llm, refusal } from "./key";
import { provider } from "./usage";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { cleanDesign } from "../../../../libs/canvas-core/src";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { STYLES } from "../../../../libs/canvas-core/src";

const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_FRAMES = 3, MAX_FRAME = 1_500_000; // Groq vision models take at most 3 images per request

const ASK = (note: string, frames: number) => `${frames > 1 ? `These ${frames} pictures are frames, in order, from one short video` : "This picture shows a design"} the learner likes${note ? ` (they say: "${note}")` : ""}.
We draw lessons on a whiteboard in fixed styles. Read the design (layout, card shapes, colours, fonts, how things move) and map it onto ours.
Styles:
${Object.entries(STYLES).map(([id, s]) => `- ${id}: ${s.pick}`).join("\n")}
Looks: "sketch" (hand-drawn, wobbly lines, handwriting) or "build" (crisp cards, sans font, clean lines).
Answer with one JSON object and nothing else:
{"style":"<closest style id>","look":"sketch|build","paper":"#rrggbb page background","ink":"#rrggbb main text","accent":"#rrggbb highlight colour","summary":"<= 160 chars: the layout, card style, colours and motion in plain words"}`;

export async function handleReference(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  const frames = Array.isArray(body?.frames) ? body.frames.filter((f: unknown): f is string => typeof f === "string" && f.length <= MAX_FRAME && IMAGE.test(f)) : [];
  if (!frames.length || frames.length !== body.frames.length || frames.length > MAX_FRAMES)
    return Response.json({ error: `Send 1 to ${MAX_FRAMES} pictures (PNG, JPEG or WebP).` }, { status: 400 });
  const note = typeof body.note === "string" ? body.note.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const ai = llm("vision"), { key } = ai;
  if (!key) return Response.json({ error: NO_KEY }, { status: 503 });
  // ponytail: no login or rate limit, fine on localhost; add both with the lesson route's before going public
  const res = await provider(ai, `${ai.base}/chat/completions`, {
    method: "POST", signal: req.signal,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: ai.model, [ai.tokens]: 600, ...extras(ai), messages: [{ role: "user", content: [
      { type: "text", text: ASK(note, frames.length) },
      ...frames.map((url: string) => ({ type: "image_url", image_url: { url } }))] }] }),
  }).catch(() => null);
  if (!res?.ok) {
    const message = String(errorOf(await res?.json().catch(() => null))?.message ?? "");
    console.error("reference failed: status", res?.status, ai.model); // never log the response body: it can echo parts of the key
    return Response.json({ error: refusal(res?.status, message) ?? "I could not read that design. Try another picture or clip." }, { status: 502 });
  }
  const text = String((await res.json().catch(() => null))?.choices?.[0]?.message?.content ?? "");
  const json = text.match(/\{[\s\S]*\}/)?.[0]; // models sometimes wrap the object in words or code fences
  let raw: unknown;
  try { raw = JSON.parse(json ?? "null"); } catch { /* unreadable: handled below */ }
  const design = cleanDesign(raw);
  if (!design) return Response.json({ error: "I could not read that design. Try another picture or clip." }, { status: 502 });
  return Response.json({ design });
}
