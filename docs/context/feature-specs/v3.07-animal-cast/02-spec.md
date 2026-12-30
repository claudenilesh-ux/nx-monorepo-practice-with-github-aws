# V3.07: Animals and robots in characters and stories

- Revision: **3** (2026-12-30). Status: **stage 1 approved and built, waiting for review; not merged.** Stages 2 and 3 are not approved.
- Request (2026-12-29): better visual stories and characters; animals and robots as well as people; a user can give any reference picture.
- Evidence: `01-test-cases.md` (20 cases, 5 rounds). References gave ideas for shape, colour and mood; no picture is copied or shipped.

## What exists now

- `creatures.ts`: 15 animals and 2 robots. 6 feelings, 7 actions, 7 hats, glasses, neckwear, outfits, 7 coats, 4 drawing finishes. 13 of the animals also walk on four feet.
- `lands.ts`: 6 new places for stories.
- One drawing for web, MP4 and iPhone, because it uses only the shared `Surface` calls. Run in the iPhone simulator, not on a real iPhone.
- A character is a recipe of names and colours. Code checks it, so nothing an AI writes is ever drawn or run.

## Stages, each needs its own approval

| Stage | What the user gets | Cost |
|---|---|---|
| 1. Stories | A story can cast an animal or robot and use the new places, on web, MP4 and iPhone. The AI picks from the lists; the same character returns in every scene | No new service. A live check needs a few free Gemini calls |
| 2. Character maker | "A sleepy camel with a red blanket" makes that character on web and iPhone | No new service. A live check needs a few free Gemini calls |
| 3. From a picture | A user's picture becomes a recipe in our style: kind, colours, clothes, mood. The picture is not kept | Needs the separate paid Gemini key; stays off until then |

## Done when (stage 1)

| ID | Requirement |
|---|---|
| A1 | A story about an animal or robot shows it, and it looks the same in every scene |
| A2 | Stories about people look exactly as before; old stories do not change |
| A3 | An unknown animal falls back to today's drawing, never to a wrong animal |
| A4 | Web, MP4 and iPhone show the same picture |
| A5 | Drawing stays smooth on the iPhone |

Stage 1 evidence (2026-12-30):

| ID | Status | Evidence |
|---|---|---|
| A1 | PASS on stage scenes | Two live stories (8 free Gemini calls): camel and robot cast by the AI, same recipe in every staged scene (test). Middle scenes still used separate small pictures, once with a different camel; the instructions now ask for the animal itself. That new wording has NOT been tried with the live AI |
| A2 | PASS | Drawing-call fingerprint equals dev c904a87; the animal instructions go only with a question that may want them |
| A3 | PASS | Unknown animal is left out: tests |
| A4 | PASS in part | Same saved stories drawn in Chrome, as MP4, and by the app's Skia code in the iPhone simulator. The signed-in web and iPhone apps were not opened |
| A5 | PASS in the simulator | 54 and 58 frames a second (development build); a real iPhone: NOT RUN |

Automatic checks: canvas-core 329 of 329, tutor-service 193 of 193, types and lint clean (the module-boundary lint rule was off).

Not included: copying a named artist's style, famous characters, real people, new dependencies.

## Added in revision 3 (asked for by the user, 2026-12-30)

**Clear pictures.** A thing the picture library cannot show clearly (a laser, a floor plan, a shoe, stairs) is drawn as a prop, with the story's animal or robot beside it, instead of as loose shapes.

**Video on iPhone.** The Studio has "Save as video", and the chat accepts "export as mp4". The phone runs the web exporter (`canvas-web` `film-page.ts`) in a hidden web view (`apps/mobile/src/film.tsx`), then opens the share sheet. At most 30 frames a second, no voice, and the app must stay open.

| Check | Status | Evidence |
| --- | --- | --- |
| A full story becomes a video on iPhone | PASS in the simulator | 1:26, 1080 x 1920, 30 fps, 61.2 MB, 6 min 39 s on a busy Mac |
| The button, Stop and the share sheet in the signed-in app | NOT RUN | Only the exporter was run, from a test page |
| A real iPhone (speed, memory) | NOT RUN | |
| The new pictures in a new AI story | NOT RUN | Redrawn from the saved robot story, no AI call |
