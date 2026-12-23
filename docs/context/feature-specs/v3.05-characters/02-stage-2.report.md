# V3.05 Interactive characters: stage 2 (web)

Approved by the developer on 23 December 2026 ("Yes go ahead"): describe her in words or add a picture, 30 new AI characters and
300 AI changes per person per month, free Gemini tests with our own words and pictures only. Ends in a pull request to `dev`.
Mock: UI-27 V03 ([desktop](../../ui-design/mocks/UI-27-V03-desktop-pick.png)). Stage 1: [report](01-stage-1.report.md).

## What it does

- "Describe a character" makes one from words. She is shown first; nothing is saved until she is used.
- Under her parts, one box changes her in words. It is one undo step, and a part changed by hand meanwhile stays.
- What our parts cannot show is said plainly ("We don't have this yet: backpack") and counted by type, never by the words typed.
- The reply says how many are left this month. When they are used up, picking and swapping parts by hand still work.
- Adding a picture is built and switched off. It needs a paid AI key, because the free plan may keep what it is sent.

## How it works

- `POST …/tutor/character` on the tutor service, for Owner and Editor only. The AI picks names of parts and colours;
  `characterReply` checks each one against the library, so nothing the AI writes is ever drawn or run.
- The Project Service counts per person and calendar month (UTC) in Redis, in one atomic step before the AI is asked.
  No count, no AI call. A failed or empty answer gives the turn back; leaving halfway does not.
- No database change and no new dependency.

## Settings

| Setting | Where | Default |
|---|---|---|
| `TUTOR_CHARACTER_PAID_KEY` | tutor-service | empty: characters use the shared key and pictures are refused. Set: characters only use this key |
| `NEXT_PUBLIC_CHARACTER_PICTURES=on` | next-app | off, no picture button |

## Known limits

- The counts live in Redis only. Losing its volume starts the month again. Paid plans need them in the database.
- The parts draw women only, from the waist up.
- The free AI is often overloaded (4 of 8 first calls in the first app runs). It is asked once more after 2 seconds.

## Definition of done

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| D1 | Words make a character from our parts, in under 15 seconds | Local app, free Gemini: 5 descriptions, one in Hindi, one trying to change the rules; 2 to 13 seconds | PASS |
| D2 | A change in words changes what was asked and nothing else | 4 of 4 with free Gemini on the final wording, run on the handler itself; an earlier wording missed parts and was replaced | PASS |
| D3 | 30 new and 300 changes per person per month, exact when asked at once | `character-meter.integration.spec.ts` on the local Redis: 30 of 50 | PASS |
| D4 | A failed answer is not counted; no count, no AI call | `routes.spec.ts`; also seen in the local app | PASS |
| D5 | An AI answer can never put anything but known parts, colours and short text in the document | `check-characters.spec.ts` | PASS |
| D6 | Pictures are refused without a paid key; that key is used for characters only | `routes.spec.ts`, `config.spec.ts` | PASS |
| D7 | A picture makes a likeness | Local app, one of our own drawings, free Gemini | PASS |
| D8 | Saved and there after a reload; one undo step | Local app, `characters.spec.tsx` | PASS |
| D9 | A viewer has no box | `characters.spec.tsx` | PASS |
| D10 | Fits 1440x900, 768x1024 and 390x844 | Local app, no sideways overflow | PASS |
| D11 | Visual sign-off on the built screens | [described](evidence/05-described.png), [change in words](evidence/06-change-in-words.png), [phone](evidence/07-described-phone.png); taken with pictures switched on | NOT RUN (developer) |
| D12 | A real paid key | Needs the developer's paid Gemini project | NOT RUN |

Differs from the mock: the box is in the Characters view above the cards, not in the chat, and one described character is made at a
time, because each one counts.

Not tested: Safari, Firefox and physical phones.
