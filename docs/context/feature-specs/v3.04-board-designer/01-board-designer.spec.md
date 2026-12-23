# V3.04: The app designs its own whiteboard for every story

- Spec ID: V3.04. Revision: **1** (2026-12-23). Status: **APPROVED** by the developer on 2026-12-23 ("yes"), with the recommendations in section 5.
- Baseline: `origin/dev` f75c553. W1 and W2 are implemented on `claude/project-thread-ywqa7p`; results in section 6.
- Request: the developer's messages of 2026-12-22: more whiteboard styles shown in Rehearse mode, the same style looking
  different for different stories, and then "dynamically generate any whiteboard design without any static or predefined
  roadmap", learning and improving itself.

## 1. What changes for the person

- A whiteboard story gets a design made for it: where the cards go, colours, lettering, card shape, background, arrows.
- Two stories do not look alike, and the same story can be designed again for a different look.
- A saved story keeps its design. It looks the same on every reopening, on web and on iOS.
- **Keep** and **New design** on a story teach the app which designs the person likes.

## 2. How it works

1. **Read the story.** Its cards, links, groups and the colours in its own drawings.
2. **Propose.** 48 designs, composed at random from small choices. There is no list of finished layouts.
3. **Look.** Each design is drawn and measured: overlaps, cut or tiny text, arrows through cards, balance, empty space,
   and likeness to the last six boards.
4. **Improve.** The best are changed a little and measured again, five rounds, 168 designs in all.
5. **Learn.** Choices that lead to clean designs, and choices the person keeps, become likelier. Rejected ones get rarer.

It is plain code: no AI call, no new dependency, and it works in Rehearse mode. The design is saved in the story's
existing header, which both services already accept as free JSON, so no database migration is expected.

## 3. What the preview showed

| Check | Result |
|---|---|
| Six stories, wide pages | 0 layout faults left; the two most alike boards share 40% of their traits |
| Time per design on the developer's Mac | about 0.2 to 0.8 s |
| Learning from its own checks | clean first drafts on two stories it had not seen: 46% before, 53% after |
| Learning from Keep and New design (simulated person who likes dark boards) | dark boards 5 of 24 before, 20 of 24 after 6 answers |
| Same, person who likes hand-drawn edges | 7 of 24 before, 19 after 6 answers, 24 after 12 |

Pictures: `evidence/`.

**Limits**

- The choices are finite: 8 title fonts, 5 card shapes, 6 backgrounds and so on. The combinations are new each time, the
  ingredients are not. An AI could later propose designs in the same format (Q3).
- "Good" means what the checks can measure. They do not judge taste, so some boards will be plainer than others.
- Stories with a busy hub are harder: about 1 in 8 first drafts of the Kafka story is clean. The final one was.
- Not tested yet: more than six cards, speed on a phone, Motion graphics and Code Reel (they keep their current look).

## 4. Units

| Unit | Scope |
|---|---|
| W1 | The designer in `canvas-core`, used for new "Best fit" whiteboard stories, with the design saved in the story. Rehearse gets the six sample stories. Existing stories do not change |
| W2 | **New design** and **Keep** on a story, web and iOS, with learning. Uses the chat's existing suggestion buttons; the developer gave the agent the design decisions on 2026-12-23, so no separate mock was made |

**Functional DoD**

| ID | Requirement | Verification |
|---|---|---|
| W1.1 | Six Rehearse stories get six different designs with no layout faults | browser, designer spec |
| W1.2 | Reopening a story shows the same design, on web and iOS | browser and simulator |
| W1.3 | Stories saved before this change look exactly as before | existing specs, saved story opened |
| W1.4 | Picking a named style still gives that style's arrangement | browser |
| W1.5 | Editing words, moving cards and exporting work on a designed board | browser, exported file opened |
| W1.6 | A design takes under 1 s on the Mac; the phone time is measured and reported | timing |
| W2.1 | New design changes the look and never the words | browser |
| W2.2 | After repeated answers, later designs lean towards what was kept | designer spec, browser |
| W2.3 | Learned taste can be cleared in Settings | browser |

## 5. Decisions for the developer

| # | Decision | Recommendation |
|---|---|---|
| Q1 | Where learned taste is kept | On the device only: no database change and nothing personal leaves it. Web and phone then learn separately |
| Q2 | The style list | "Best fit" uses the designer; named styles stay for people who want a known arrangement |
| Q3 | Let Gemini propose designs too | Later, as its own spec: it uses free-tier calls, and this designer would still check its work |

## 6. Results (2026-12-23)

| ID | Status | Evidence |
|---|---|---|
| W1.1 | PASS | `check-designer.spec.ts`; the six stories designed in the browser and on the iPhone simulator (`evidence/05-iphone-boards.png`) |
| W1.2 | PARTIAL | the saved document reads back exactly for 583 designs in three page shapes; not reopened through the real services |
| W1.3 | PASS (engine) | existing `canvas-core` specs; only a story with a saved design takes the new path |
| W1.4 | PASS (engine) | designer spec, and all six stories with a named style |
| W1.5 | PASS | word edit, card move, save and Undo on six stories (engine); PNG, PDF and MP4 exported in the browser |
| W1.6 | PASS | Mac 0.3 to 1.0 s. iPhone simulator: about 1 to 1.5 s more than a fixed style, measured on a busy Mac; no physical phone measured |
| W2.1 | PASS | designer spec: same items before and after |
| W2.2 | PASS (engine) | designer spec and the simulated person in section 3 |
| W2.3 | PASS (web), iOS typecheck only | Settings, Learning, Forget all. Web: browser, and a spec. iOS: the button already existed but could not be opened when only the designer had learned something; both now use one shared list (`learnedLines`) |

- The search pauses every 12 ms. It stops after 1 s once a faultless design is found, and after 4 s in any case; with none
  found, the story keeps its style's own page.
- New design replaces hand edits to that story. The app says so, and Undo brings them back.
- An arrow with no clear way between two cards is left out of the drawing and kept in the story.

## 7. Follow-up: premium drawings (2026-12-23)

Request: "I want more premium icons to be drawn by the system." No icon library and no AI call were added.

- The shared engine (`canvas-core` `finish.ts`) shades every solid part of a card's picture and of the built-in icons:
  a gradient from one light, a soft shadow and a rim of light. It is worked out while painting, so saved stories get it
  too, and web, phone and exports match.
- The Rehearse stories have 14 new hand-written scenes in place of the plain shapes.
- The phone records what does not change and replays it. Volcano board, iPhone 17 Pro simulator, development build:
  55 frames a second before this work, 29 with the new pictures, 59 with the replay.
- The live AI illustrator's prompt (`studio.ts`) now asks for a round scene, layers and 9 to 16 parts. Tried once on
  2026-12-23 with four cards on the free Gemini plan (`gemini-3.5-flash-lite`, three calls in all, old and new prompt):
  4 to 5 parts a picture became 6 to 13. The bee and the drawer read better, the jar and the turnstile changed little.
  All four stay well below the hand-written scenes.

## 8. Follow-up: ready-made pictures of real things (2026-12-23)

The user approved adding Fluent Emoji Flat by Microsoft (MIT, npm `@iconify-json/fluent-emoji-flat` 1.2.6) for everyday
things, with the AI drawing the rest.

- The illustrator can now place a library picture as one part of its scene, by its emoji character
  (`{"s":"emoji","of":"🐝","w":44,"at":"center","move":"bob"}`), next to its own shapes. `apps/tutor-service/src/ai/emoji.ts`
  turns it into plain path parts on the server, so web, phone and exports need no new code and nothing is downloaded by
  the app. Saved pictures hold the shapes, not a reference to the library.
- 1,516 of the 1,594 library pictures (skin tones aside) convert. The others use gradients, filters or turned ovals, or are a
  very long path; they are left out whole. A picture left too thin by that is asked for again, from shapes.
- A card's picture may now hold a shape of up to 2,400 characters (was 800), and shapes that move together as one thing
  count as one moving part. A saved picture of more than 24 shapes used to lose the rest when it was read again; it keeps
  all 40 now.
- iPhone 17 Pro simulator, development build, six pictures on the board: 60 frames a second with 75 shapes, 44 of them
  moving, the same as today's pictures with 50 shapes and 9 moving. No physical phone measured.
- Live AI, one run approved by the user: four cards, two calls on the free Gemini plan (`gemini-3.5-flash-lite`). It used
  the library in three of four pictures. The bee is clearly better than today's. The drawer, drawn from shapes, and the
  turnstile are better but plain. The honey card is odd: a honey pot standing on a glass jar.

## 9. Follow-up: better arranged scenes (2026-12-23)

- The tutor service checks how each picture is arranged (`faults` in `emoji.ts`): the same thing shown twice, a main picture
  too small, one that runs off the edge, two that cover each other, or one the library cannot give.
- A picture with a fault is asked for once more, in the same second call that already existed for thin drawings, and the
  AI is told what was wrong. The better of the two is kept. A batch still makes two calls at most, but more batches will
  need the second one.
- The prompt says to show each thing once, to stand things on one ground line, and to put a gate or a queue beside the person.
- Replayed on the live answers of section 8: the honey card is caught, the other three pass. The turnstile stays plain; the
  check does not judge how well a thing is drawn.
- Live AI, one run approved by the user: the four cards of section 8, two calls on the free Gemini plan
  (`gemini-3.5-flash-lite`). The first answer again had a honey pot beside a drawn jar; the check caught it and the redraw
  came back as one jar with drops falling in. That picture is right but plain. The other three are about as good as before.

## 10. Follow-up: a stronger model draws the pictures (2026-12-23)

The user approved a comparison and then this change. Lessons and chat keep their model; only the pictures change.

- With `LLM_PROVIDER=gemini` the illustrator is `gemini-4-hydrogen`, which has a free tier. `LLM_STUDIO_MODEL` still overrides it.
- When it refuses (busy, over its free limit), the lesson's own model (`LLM_MODEL`) draws that group of cards, and the next
  group asks the stronger one again. A batch can now make three calls, one of them refused.
- When it is too slow, the lesson's model draws too, and goes on drawing for five minutes so the rest of a story does not
  wait as long again. Corrected 2026-12-24: the first version waited 75 seconds, but the route ends at 60, so a slow answer
  gave no pictures at all. The stronger model now gets 44 seconds at most, and good first pictures survive a slow redraw.
- A part may sit on one that is listed after it. The composer dropped such parts: the live answer listed a flower's petals
  before its centre, so that they lie behind it, and lost all six.
- Live AI, one run approved by the user: the four cards of section 8, two calls on the free plan. The first was refused
  (503, high demand); the second took 46 seconds. The honey jar, turnstile and drawer are clearly better than
  `gemini-3.5-flash-lite`'s. With the composer fix, the saved answer's flower has its petals.
- Live AI in the app, one story approved by the user (2026-12-24, 8 cards, 8 calls): the first call to the stronger model was
  refused (503) and, by the five-minute rule of that version, the lesson's model drew all eight pictures, 40 seconds after
  Create was pressed.
- Live AI in the app, a second story approved by the user after the slow-answer fix (2026-12-24, 8 cards, 9 calls): the
  stronger model drew the first three pictures in 10 seconds, was refused for the next three (503), and was too slow for the
  last two, so the lesson's model drew those five. All eight arrived 90 seconds after Create was pressed.
- That board showed only five of the eight. The design is chosen before the pictures are drawn, and it was judged without
  them, so three small cards had no room left. Drafts are now judged with a stand-in picture on every waiting card. Over 24
  seeds of that story per page shape no design loses a picture (before: 3 of 12 on a square page). In 3 of 24 no design has the room, and
  the style's own page is used, which shows all eight.
- Not checked: that fix with live AI, and how often the free tier refuses in normal use.

## 11. Follow-up: steps in order, and a title inside its box (2026-12-24)

Both faults were seen in the second live story of section 10.

- Shaping came after baking. The AI had written a complete story of five steps that ended with toasting. The app then saw
  empty slots and asked it for "1 to 3 more steps that fill them", so three steps were added after the end. In the Pipeline
  style, whose slots are one process, only a step skipped in the middle is now asked for, and the AI is told which steps it
  belongs between. That step is written last, so the app moves it, its words and its narration to their place.
- Such a story can now have fewer cards. When the second row also has lists of strengths and limits, unfilled slots before
  them stay empty and the style's own page is used. Other styles are unchanged: their slots are not a sequence.
- The title touched the top of its coloured band. Title and subtitle are now set as one block in the middle of it, checked
  for eight letterings and three page shapes.
- No AI call was made. Not checked: whether the AI follows the new wording in a live story.
