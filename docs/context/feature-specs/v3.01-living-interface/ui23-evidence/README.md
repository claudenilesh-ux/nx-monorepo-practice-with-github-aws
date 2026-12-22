# UI-23 Clear Glass implementation: evidence (20 December 2026)

> **22 December 2026:** the animated backdrop was removed (UI-23 §4.0). Captures and checks below that show or mention
> the backdrop, Motion "Calm" or the iOS Motion setting record the 20 December build and are history. Current captures
> of sign-in, Home and iOS Settings are in `docs/screenshots/`. Removal checks: web sign-in and Home mount no canvas and
> run no animation (`still-ground.spec.tsx` and the browser); two iOS Home frames 4 s apart are byte-identical.

Branch `feature/v3.02-clear-glass-screens`. Visual contract: UI-23 r25 + r26 (`docs/context/ui-design/contracts/UI-23.md`).
Captured in the desktop app's browser on the local stack (web on :3000 against the local-development API, diagram and
tutor services), signed in as the Clerk development Owner test account (`archloom-owner+clerk_test@example.com`, code
`424242`). Chat ran with Rehearse on, so no model was called. The project used is the synthetic `LI-1 synthetic 51wo4d`.

| File | Shows | Mock |
|---|---|---|
| 01-signin-desktop.jpg | passwordless sign-in: Google, email, black Continue | 20a |
| 02-signin-code.jpg | six code cells, no Verify button, resend timer, backdrop `waiting` | 20a |
| 03-home-desktop.jpg | Personal Home: day line, greeting, project list with covers, Ask bar | 21a |
| 13-home-phone.jpg | Home at 375 px: Continue card, glass list, bottom rail with Settings | 20b |
| 04-chat-thinking.jpg | AI state "Thinking" (backdrop `receiving`), Stop replaces Send | 20c |
| 05-chat-done-quick-check.jpg | "Done", Quick check, lime Create visual story + Quick check pill | 20c |
| 06-quick-check-right.jpg | right answer: check marker, explanation rises, no shake | 20d |
| 07-settings-light.jpg / 08-settings-dark.jpg | Settings: Appearance, Motion, Personal (web has no haptics row) | 23c |
| 09-theme-reveal-midway.jpg | theme change: circle reveal growing from the Dark control | 02 §3 |
| 10-studio-story-generated.jpg | story created; scene frame fades in from 0.94 | 21c |
| 11/12-board-camera-tween-*.jpg | scene pick on the board: one 520 ms camera tween (start, end) | 02 §3 |
| 14/15-home-projects-backdrop-t4s/t7s.jpg | Home with the project list loaded; backdrop frames 3 s apart (charcoal liquid moved) | 21a |

## Functional DoD (web)

| ID | Requirement | Method | Result |
|---|---|---|---|
| F1 | Email-code sign-in, no Verify button, lands on Home | browser, Owner test account | PASS |
| F2 | Home greeting, Continue card from last opened, projects list, Ask starts chat | browser + unit tests | PASS |
| F3 | AI state text follows real session state, no timer steps | browser (Thinking → Done) + `check-living.spec.ts` | PASS |
| F4 | Quick check from quiz parts, right/not quite, explanation | browser | PASS |
| F5 | Settings persist per Clerk user (Motion, Greet by name, Continue) and theme cookie | browser reload | PASS |
| F6 | Motion "Minimal" and Reduce Motion: 120 ms crossfades, no travel or blur, backdrop still, camera jumps | CSS tokens + `motionAllowed()` | PASS (code + computed styles) |
| F7 | iOS screens in Expo Go (no native build; CocoaPods not installed, by instruction) | iPhone 17 Pro simulator, Owner test account | PASS (see iOS table) |
| F8 | Haptics on a physical iPhone (L15) | device | NOT RUN |

## Visual DoD

Desktop and phone captures above compared with the UI-23 mocks listed. Not captured here: the dark Home and Chat at
desktop size (covered by the dark Settings capture of the same tokens), the reduced-transparency fallback (unchanged
LI-1 rules), and the Studio before/after sweep (needs a staged edit, which needs a model call).

## iOS (Expo Go, iPhone 17 Pro simulator, 20 December 2026)

Run in Expo Go against the same local stack, Rehearse on (no model call), Owner test account with code `424242`.
No native build or prebuild. The blue gear at the right edge of every iOS capture is Expo Go's own developer-menu
button, not part of the app.

| File | Shows | Mock | Result |
|---|---|---|---|
| ios/ios-01-signin-light.jpg, ios-01-signin-dark.jpg | sign-in: brand, title, email, black Continue | 20a | PARTIAL: no Google button (mobile is email-only, spec 07 A6 and UI-22 row 10: no OAuth packages) |
| ios/ios-02-signin-code-dark.jpg | six code cells, no Verify button; signed in on the sixth digit | 20a | DONE |
| ios/ios-03-home-light.png, ios-15-home-dark.jpg | Home: day line, greeting, Continue card (dark), project list, Ask bar | 20b, 20e | DONE |
| ios/ios-04-chat-thinking-light.png | AI state "Thinking", backdrop `receiving` | 20c | DONE |
| ios/ios-05-chat-done-light.png, ios-12-chat-done-dark.jpg | answer done, Create visual story + Quick check | 20c, 20g | DONE |
| ios/ios-07-quick-check-light.jpg, ios-08-quick-check-right-light.jpg, ios-13-quick-check-wrong-dark.jpg | Quick check: emphasis word, inline code, right and not-quite paths, explanation, Done | 20d | DONE (inline code fixed this session) |
| ios/ios-06-board-light.png | story on the board | 21c (phone) | DONE |
| ios/ios-09-studio-light.jpg, ios-14-studio-dark.jpg | Studio sheet: preview, transport, scenes, Edit with AI | 21c (phone) | DONE |
| ios/ios-10-settings-light.jpg, ios-11-settings-dark.jpg | Settings: Appearance, Motion, Feel (haptics), Personal, Board background | 23c | DONE |
| ios/ios-16-settings-minimal-dark.jpg, ios-17-home-minimal-dark.png | Motion Minimal: Home backdrop pixel-identical across 4 s; under Full the same check differs | 02 §5 | DONE (app setting; the OS Reduce Motion switch cannot be set by simctl) |

## LI-10 integrated acceptance (spec 06 §4), local, no AI calls

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| L1 | Motion tokens same on web and mobile | `tokens.spec.ts` 19/19 | PASS |
| L3 | iOS Reduce Motion observed live | Minimal path verified; OS toggle not settable by simctl | PARTIAL: developer to flip Settings > Accessibility > Motion |
| L4/L5 | Web reduced motion; Calm/Minimal | computed styles + `motionAllowed()`; iOS Minimal static, Full moving | PASS |
| L6/L9/L10 | Loom state follows real request state; no timer text | `check-living.spec.ts` (canvas-core 219/219); web and iOS Thinking → Done | PASS |
| L14 | Haptic map | `haptics.ts` map + unit tests | PASS |
| L15/L16/L44 | Haptics and battery on a physical iPhone | needs a device | NOT RUN (developer) |
| L17 | Web makes no haptic call | web build has no haptics module | PASS (code) |
| L18/L19 | Sign-in keeps UI-22 behaviour; Clerk config unchanged | web and iOS sign-in, `passwordless.spec.ts` 5/5; no Clerk config diff | PASS |
| L20–L22 | Greeting, Continue card, cleared on sign-out | web and iOS; Continue card gone after iOS sign-out | PASS |
| L26/L34 | Viewer/Outsider see only what they could before | not re-run with Viewer/Outsider this pass | NOT RUN |
| L28 | Quiz feedback right/not-quite, no shake | web 06, iOS 08 and 13 | PASS |
| L30 | Board camera tween; cut under reduced motion | web 11/12 | PASS (web) |
| L32 | Studio before/after sweep on a real AI edit | needs a model call | NOT RUN (developer, needs AI) |
| L35/L36 | Settings persist; theme transition | web reload; web 09; iOS appearance kept across sign-out | PASS |
| L37–L43 | fps, draw cost, latency, startup, LCP/INP, memory, CPU | traces on target devices | NOT RUN |
| L45–L47 | Contrast sweep, Dynamic Type, keyboard order | not re-run on the build | NOT RUN |
| L48 | Android parity | — | BLOCKED |

## Backdrop movement check (20 December 2026, 16:20Z)

Web Home at :3000, Motion Full, `prefers-reduced-motion` off. Canvas sampled once a second after a reload:
moving for seconds 1 to 13, still from 14 s on. This is the approved idle rest (UI-23 §4.6 rule 6 "Calm by default",
spec 02 §2.6 and r12, spec 05 §3.3): after a 2.4 s screen sweep and 10 s of idle with no state change the backdrop
holds still and stops redrawing; a screen change, AI work or a mood change wakes it.
