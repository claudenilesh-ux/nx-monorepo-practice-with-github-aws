# 13.07 Stage B — Browser Back/Forward evidence (sanitized)

Date 2026-12-04. Browser: `chrome-devtools-viva` (`--isolated`, fresh temporary profile; approved fallback because `archloom-browser` is not exposed to this session), Chrome 158. Identity: Owner `archloom-owner+clerk_test@example.com` (Clerk development instance, `pk_test_`), project role OWNER. Isolated stack: Project Service `127.0.0.1:3911` (`archloom_test`, isolated test profile), Diagram Service `127.0.0.1:3913` (`archloom_diagrams_test`, `DIAGRAM_PERSISTENCE=isolated-test`, signing key `isolated-test-1307`), Next.js production build on `:3000` with `NEXT_PUBLIC_DIAGRAM_PERSISTENCE=isolated-test`. Viewport 1440×900. Synthetic projects A `99b716d1-…` and B `072f98b1-…` (names `1307 BF A/B …`), created by the Owner (201).

Mechanism inspected first: Next.js 16.4.6 App Router follows Back/Forward through `window.addEventListener('popstate')` (`app-router.js`) and only reads `window.navigation`; its docs offer no Back/Forward guard (`Link onNavigate` covers link clicks only). The guard cancels the Navigation API `navigate` event of a same-document traversal, so popstate never fires and no history entry is written.

History stack: A opened by document load, B by the sidebar (push): `history.length` 7, current index 5.

| Step | Action | Observed | Result |
|---|---|---|---|
| 1 | Add EC2 on B; hold Diagram PUTs in-page; autosave sends 1 PUT (held) | "Saving…", then the existing "Save outcome unknown" card (client deadline) | setup |
| 2 | Browser Back (CDP history traversal) | URL stays B, length 7, index 5; "Leave without saving?" dialog open; still 1 PUT | PASS (in-flight / unknown protected) |
| 3 | Stay here | dialog closed; draft kept (1 node); unknown card and Retry save kept; no new PUT; length 7, index 5; focus on the canvas node | PASS |
| 4 | Back again | asked again; stack unchanged | PASS (repeated cancellation) |
| 5 | Two page-timed `history.back()` 6 s apart, no interaction | both `cancelable: true` with `userActivation.isActive=false`, both cancelled, dialog stays | Measured: Chrome 158 does **not** consume activation on cancel; trap-freedom rests on the always-available Leave, not on the browser |
| 6 | Held request failed in-page (never reached the server); Leave and discard | URL A, index 4, length 7 (no entry added); exactly one traversal event; still 1 PUT total; server: B revision 0, 0 nodes | PASS (discard, no mutation, stack intact) |
| 7 | Browser Forward from clean A | no dialog; B shows stored empty diagram (discarded draft never revived) | PASS (clean, A→B→A) |
| 8 | Add Lambda on B, Back immediately | dialog open; autosave PUT had already started (2 PUTs total) | PASS (in-flight) |
| 9 | Stay here; autosave completes | server B revision 1, 1 node; Save disabled (clean) | PASS |
| 10 | Back from clean, saved B | navigated to A with no dialog; length 7, index 4 | PASS (clean navigation) |

### Later run on the final stack (rebuilt with the Stage D changes)

| Step | Action | Observed | Result |
|---|---|---|---|
| 11 | Dirty B with a held PUT; page-timed `back`, `back`, `go(-2)` in one tick, same-document entries `[A, B, A, B]` | traversals to A cancelled; dialog open; the final traversal reached another B entry (same workspace, passes by design), draft kept, 1 PUT | PASS (rapid navigation) |
| 12 | Stay here, Back again, then `Clerk.signOut()` | traversal cancelled again; sign-out wins: `/sign-in`, canvas gone, no extra PUT | PASS (account change precedence) |
| 13 | Rapid traversal that reaches an entry of an earlier document | left through native `beforeunload` (auto-accepted by the automation tool) | PASS (document departure stays native) |
| 14 | 768×1024: dirty, held PUT, Back; Escape | dialog; Escape = stay, 2 nodes kept, focus back on the canvas node, 1 PUT | PASS |
| 15 | 390×844: Back, Leave and discard | dialog fits, horizontal overflow 0; previous entry `/editor`, no extra PUT | PASS |

Screenshots: `tablet-768-back-dialog.png`, `mobile-390-back-dialog.png`, `tablet-768-history.png`, `desktop-1440-preview.png`.

Screenshot: `desktop-1440-back-inflight-dialog.png` (step 2; existing V02 discard dialog over the unknown-outcome card).

Limits: CDP-driven Back grants activation, so a "no interaction" press can only be emulated with page-timed traversals (step 5). The pure pending-autosave state (inside the 1,500 ms debounce) and unresolved checkpoint/restore are covered by controller-level tests (`editor-persistence.spec.tsx` 13.07 block, `editor-history.spec.tsx`) rather than the browser.

## Final smoke test after the G1 correction (2026-12-04, head `7722ba3`)

Rebuilt isolated stack (Project 3911, Diagram 3913, Next 3000), live test database identities verified first, Clerk development Owner, synthetic projects A and B, Chrome 158. History traversals, button presses and sidebar selection were driven by page script.

| Step | Action | Observed | Result |
|---|---|---|---|
| S1 | Clean A: Back, Forward | B then A, no dialog | PASS |
| S2 | Edit A, Back, wait, Stay here | dialog, path stays A, no write while asked; draft kept and autosaved afterwards (one PUT) | PASS |
| S3 | Edit A, Back, Leave and discard, Forward | arrives on B; A shows only the stored node; no further write | PASS |
| S4 | G1: two confirmed traversals held open by a wrapper around `traverseTo`: first confirmed, A reselected, edited again, second confirmed; then fail the first | still given up, no reload (stale failure ignored) | PASS |
| S5 | Fail the second | A reloaded from the server, editable, stored node only, no write | PASS |
| S6 | Edit A, select B in the sidebar, Leave and discard, then Back, Forward, Back | dialog, then clean navigation without questions; no further write | PASS |

The failures in S4 and S5 are genuine Chrome `InvalidStateError` rejections obtained by asking the real API for an unknown key; the wrapper only delays them. Console: the corresponding unhandled `finished` rejections (see the report), Clerk development warnings and unresolved Clerk probe hosts. Screenshot of the final state: `desktop-final-smoke.png`. The synthetic records are retained. The isolated services were stopped afterwards.
