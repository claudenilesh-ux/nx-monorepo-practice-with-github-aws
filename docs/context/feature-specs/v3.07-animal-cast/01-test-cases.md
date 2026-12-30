# V3.07 Animal and robot cast: test cases

Status: **draft, not approved, nothing connected to the app.** The drawings under test are in `libs/canvas-core/src/lib/creatures.ts`,
which no app file imports yet. References are for shape, colour, clothing and mood only: every drawing is our own.

## How a case is scored

Each case gets 0 to 2 on six questions, 12 in all. **Pass: 10 or more, and no 0.** Scored by Claude from the picture itself.

| Question | 2 means |
|---|---|
| Q1 Known at a glance | the animal or robot is clear with no label |
| Q2 Matches the request | every named thing is there: clothing, colour, pose |
| Q3 Well built | nothing floats, overlaps wrongly, or is cut off |
| Q4 Personality | a clear feeling or attitude |
| Q5 Finish | light, shade and texture; does not look like clip art |
| Q6 Its own look | not the same skeleton as its neighbours |

## Characters

| ID | Request, as a user would type it | What must be seen |
|---|---|---|
| T01 | A black and white cat in a striped cap and scarf, unimpressed | white muzzle and chest, grumpy lids, cap between the ears |
| T02 | A grey tabby with round glasses and a flower crown, in a dotted jumper | tabby marks, glasses on the face, dots inside the jumper |
| T03 | A worried basset hound in a green beret, pearls and a navy coat | long ears, big nose, worried brows |
| T04 | A happy golden puppy in the snow | closed smiling eyes, fluffy edge, scarf, snowy town |
| T05 | A duck in a cap and round glasses | side view beak, cap points along the beak, long neck |
| T06 | Two curious geese, very simple | one bending shape each, two dots, a beak |
| T07 | A tiger in the jungle at night | stripes both sides, leaves in front, moon behind |
| T08 | A proud camel with a headband and tassels | long face, heavy eyelids, split lip, tuft |
| T09 | A giraffe in bright patchwork colours | horns, long neck, patches in at least 4 colours |
| T10 | A shy brown lamb with pink cheeks and flowers | wool edge, ears to the sides, small smile |
| T11 | A deer with big antlers in a winter birch wood | branching antlers, light from one side |
| T12 | A friendly helper robot, white and teal | screen face with lit eyes, antenna, joints |
| T13 | An old workshop robot, rusty orange, a bit worried | a different build from T12, dials, bolts |
| T14 | A rabbit drawn only with flowing lines | ears, face and body read from lines alone |

## Behaviour

| ID | Test | What must be seen |
|---|---|---|
| T15 | One fox, six feelings | six faces that can be named without labels |
| T16 | Five characters acting: walk, wave, hold, think, point | feet on the floor, hands reach what they do |
| T17 | A picture from the user's board becomes a character: leopard, sunglasses, attitude | the traits are kept, it is not a copy |

Extra, X1: twelve animals walking on four feet, each known by its outline.

## Story scenes

| ID | Scene | What must be seen |
|---|---|---|
| T18 | A fox and a duck drive an open car through lavender | wind in the scarf, fields, car in front of the bodies |
| T19 | A camel crosses the desert at dusk | four legs that walk, dunes in layers, long shadow |
| T20 | A robot and a cat on a rooftop at night | two characters looking at one thing, city lights |

Changed after round 2: T01 to T05, T07, T08, T10, T11, T14 and T18 first asked for clothes and places close to pictures on the
reference boards. They now ask for our own. The questions and the pass mark did not change, but round 1 and round 5 scores
are therefore not for identical requests.

## Rounds

| Round | What changed | Passed |
|---|---|---|
| 1 | first drawings | 5 of 20 |
| 2 | robot necks, camel nostrils, scarf edges, walking bodies, four-legged animals | not counted |
| 3 | own clothes, colours and places for every character | not counted |
| 4 | weak drawings polished, moving sample made | not counted |
| 5 | robot's thinking arm, lamb's wool, marks past the chest, cat's tail, duck's cap, captions over the moon | 20 of 20 |

### Round 5 scores

| ID | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Total |
|---|---|---|---|---|---|---|---|
| T01 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T02 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T03 | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| T04 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T05 | 2 | 2 | 2 | 1 | 2 | 2 | 11 |
| T06 | 2 | 2 | 2 | 2 | 1 | 2 | 11 |
| T07 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T08 | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| T09 | 2 | 2 | 2 | 2 | 1 | 2 | 11 |
| T10 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T11 | 2 | 2 | 2 | 1 | 2 | 2 | 11 |
| T12 | 2 | 2 | 2 | 2 | 1 | 2 | 11 |
| T13 | 2 | 2 | 2 | 2 | 1 | 2 | 11 |
| T14 | 2 | 2 | 1 | 1 | 2 | 2 | 10 |
| T15 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T16 | 2 | 2 | 2 | 2 | 1 | 1 | 10 |
| T17 | 2 | 1 | 2 | 2 | 2 | 1 | 10 |
| T18 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| T19 | 2 | 2 | 2 | 1 | 2 | 2 | 11 |
| T20 | 2 | 2 | 2 | 2 | 2 | 1 | 11 |
| X1 (extra) | 2 | 2 | 2 | 1 | 2 | 1 | 10 |

**How far to trust this:** Claude drew the pictures and scored them, so the developer's eye is the real test. Weakest:
T14 (whiskers get lost in the lines), T16 (dressed bodies share one shape), T17. In T17 Claude read the picture and wrote the recipe by hand;
the app itself has not turned a picture into a character here.

## Automatic checks (`creatures.spec.ts`)

- Every kind, feeling, act and drawing style draws without an error or a broken number.
- An unknown or unsafe recipe becomes a safe one; nothing written by an AI is ever drawn or run.
