# V3.06: Stories that feel like one smooth clip

- Spec ID: V3.06. Revision: **1** (2026-12-24). Status: **stage 1 merged into `dev` (PR 124, 2026-12-25). Stage 2 approved 2026-12-25 with a flat route map and no 3D camera: pictures approved 2026-12-25; built into stories on web, MP4 and iPhone (`stage-scene.ts`), merged into `dev` 2026-12-25 (PR 125). A scene names a place, people, props, a route or a phone screen; code checks it, dresses it for that story and draws it, and the AI's own drawing can stand beside the person. One live AI story ran on free Gemini on 2026-12-25 ("How does an airport get your suitcase onto the right plane?", 2 calls): it used places and the same person in its first and last scenes, and gemini-4-hydrogen drew the other three. It found one defect, now fixed and tested: a bracket the AI forgot lost the last scene (4 scenes instead of 5); the saved reply, replayed, gives all 5 (57 s). Still weak: the AI chose a shop for the check-in desk, a parcel for the suitcase, and a car inside the airport. The developer then found the drawings hard to recognise (2026-12-25). Fixed: the illustrator now gets the caption and a list of ready pictures of what the card names, and is asked again when it builds one from blocks; a stray "box" becomes the thing the words name; belt diagrams are out of stories; no car indoors; a number card without its kind is no longer empty. Checked with two live stories (suitcase, coffee; 12 calls, gemini-4-hydrogen too slow all 4 times, so the lesson model drew). Ready pictures now take the colour the words give (green beans), and headlines no longer have the airport board behind them. iPhone smoothness could not be judged: the test Mac slows down from heat (CPU limit 60% to 33% while playing, 47 to 16 fps; drawing took 2 to 4 ms a frame before that), so S6 stays open for a real phone. Stages 3 and 4 not approved.** Stage 1 live check: one live AI story ran on free Gemini (6 calls, saved replies replayed after the fixes): it found four defects, now fixed and tested; the drawings were uneven, all by the backup model because gemini-4-hydrogen was busy. Not checked: the signed-in web app, a real iPhone.
- Baseline: `origin/dev` 4dd6e40. Local only: not committed, not published.
- Request (2026-12-24): every story shows the same interface; stories should be smooth; how close can the story feature
  get to the example clip, using our SVG building blocks?

## 1. Why stories look alike today

| What we saw | Where |
|---|---|
| Every Creative scene has the same skeleton: small line, headline, one white card or one big number, caption band | `creativeScene`, `libs/canvas-core/src/lib/board.ts` |
| The AI only picks words, one of 8 backgrounds, and one of 28 ready-made animations or 11 widgets | `CREATIVE`, `apps/tutor-service/src/ai/lesson.ts` |
| **Creative stories never ask for drawn pictures.** The picture instructions are left out in Creative mode, and a scene has no place for a picture | `!creative && DRAW` in `lesson.ts`; `Scene` in `reel.ts` |
| There is one way to change scene: fade and settle, 0.8 s. The camera is not allowed to zoom or move inside a scene | `sceneAt`, `lookAt` in `timeline.ts`; `drawFilm` in `frame.ts` |
| Scenes know nothing about each other, so no person, place or object returns | `Scene` in `reel.ts` |
| One picture stays for a long time. Our sample Transformer story: 10 scenes in 123 s, about 12 s each. The example clip changes its view about every 3 s | measured |
| Captions are whole sentences in a dark band, not short phrases timed to the voice | `drawFilm` |
| No voice: the app refuses voice with Gemini, and the Studio's MP4 is silent | `speech.ts`, `creator-studio.tsx` |

## 2. The example clip against ARCHLOOM

| Technique in the clip | Today | What it needs |
|---|---|---|
| Numbers counting up | Works | nothing |
| Flat drawn objects that move | Works on whiteboards, not in Creative | let Creative scenes use them |
| One colour world, one accent | Partly: two backgrounds alternate | one palette made for each story |
| Short captions, key word in colour | No | code only |
| Push into a screen or window, follow, pull back | No | a camera in the story player (code only) |
| One scene becoming the next | No | scenes that share one world (code, small AI change) |
| Same person, sofa and TV returning | No | a cast list for each story |
| Rooms, streets, a phone in a hand, a person from behind, men | No | new ready-made parts, drawn and checked by us |
| Close-up face with a feeling | Characters can do it, but are not in stories | connect characters to stories |
| Coins on an arc, a wall bursting apart | Partly: things can travel in a line | two or three new movements |
| Voice, whooshes, hits | No | a voice service, a small sound set we own |
| A sharp, funny script with a twist | Partly | better script instructions, and the creator's own edit |
| Hand-directed polish in every second | **Not realistic for the AI alone** | a person adjusting it in the Studio |

**What the AI can do alone:** the script, the order of scenes, which place, person and prop to use, the camera move, the
key words, the colours, simple objects.
**What it cannot do reliably:** draw a believable room, person or hand from nothing. Our own tests showed plain or wrong
drawings. These must be ready-made parts that the AI chooses, colours and arranges.

## 3. The sample

`why-thunder-comes-late.mp4`: 20 s, 1080 x 1920, 60 frames a second. **Written and directed by hand, not made by the
app's AI.** No AI service was called.

- Reused: our character's drawing and movement, her hair outline for the view from behind, and the app's MP4 library.
- New for the sample: the room, cat, storm, hills, house, camera and captions, about 300 lines of code.
- The voice is a Mac test voice and must not ship. The sound effects are made in code.
- It took 85 s to make 20 s of video on the developer's Mac. Not tried on a phone.

It shows the quality ceiling with good parts and careful direction. An AI-made story will be simpler.

## 4. Stages

Each stage needs its own approval. Rule for all: designs are composed fresh for each story, and old stories stay as they are.

### Stage 1: smooth stories with drawn scenes (small)
Creative stories only, web and iPhone together, no new dependency, no database migration expected.
1. **Camera and joins.** Push in, follow, pull back, and "go into this object and come out in the next scene".
2. **Drawn pictures in Creative scenes**, filling the scene without the white card. The existing picture step and Fluent pictures are used.
3. **A new arrangement for each scene**: big object, two sides, one path, full picture. Composed by code; never the same twice in a row.
4. **One palette for each story**, and one object that returns in at least two scenes.
5. **Short captions** with the key word coloured, and a view change at least every 5 s.

Will not look like the sample yet: no rooms, no people from behind, no voice.

### Stage 2: places and people
A first set of parts drawn by us: 6 places, 20 props, a man and a woman seen from the front and from behind, a hand with a
phone. Characters can act in stories. The AI picks, colours and arranges them. This is where stories get close to the sample.

### Stage 3: voice and sound
A narrator, a small set of our own sound effects, and voice in the MP4. Needs a decision about the voice service.

### Stage 4: iPhone MP4 and more parts
The iPhone app plays stories but has no MP4 export today. Needs a native video step, checked on a real phone.

## 5. Stage 1 acceptance

| ID | Requirement | Checked by |
|---|---|---|
| S1 | Three test stories, side by side, share no scene arrangement in the same position | pictures side by side |
| S2 | At least 60% of scenes show a drawn picture, not a chart or a list | count on the test stories |
| S3 | At least half the joins are a camera move; no jump in the picture at a join | frames around each join |
| S4 | No caption longer than 7 words; key word coloured; readable on every background | automatic check |
| S5 | Web and iPhone show the same scenes | same moments compared |
| S6 | Playing stays smooth: 60 frames a second on the Mac and the simulator; a real phone reported separately | measured |
| S7 | Old stories open and export exactly as before | existing tests |
| S8 | Bad AI output still gives a complete story | tests with broken replies |

Live AI test: up to 12 free Gemini calls, only with the user's own yes.

## 6. Likely AI cost for each story

Estimates from prompt sizes and expected answer lengths, not measured bills. Prices from Google's page, 2026-12-24:
Flash-Lite $0.30 in and $2.50 out, Hydrogen $1.50 in and $7.50 out, per million tokens.

| | On the current free plan | If a paid plan is chosen later |
|---|---|---|
| Today's Creative story | $0 | about $0.005 |
| Stage 1, all on Flash-Lite | $0 | about $0.04 |
| Stage 1, pictures on Hydrogen | $0 | about $0.09 |
| Stage 2 | $0 | about $0.04 to $0.09 (more choosing, less drawing) |
| Stage 3, one minute of voice | $0 | about $0.02 more (Flash-Lite TTS price from 1 January 2027) |

The free plan has daily limits, is often busy (503), and Google may use what is sent to improve its products.
Camera, captions, arrangement and MP4 run on the person's own device and cost nothing.

## 7. Decision needed

Approve Stage 1 as written, or change it.
