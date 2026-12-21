# V3.01.04 — Personalised experience

**Status:** DRAFT 17 December 2026; data use (D-5) and preferences (D-6) approved in principle 18 December 2026. Implemented in LI-5 and LI-9 only, each on its own approval; **not** part of LI-1. Visual reference: UI-23 revision 25 (covers and subject cards per UI-23 §3.2). Uses only data the app already has for the signed-in person. No new tracking, no profiling, no new LLM call, no server change.

## 1. Data that may be used (overview D-5)

| Data | Where it comes from today | Use |
|---|---|---|
| First name | Clerk user object already loaded on web (`@clerk/nextjs`) and mobile (`@clerk/expo`) | greeting; omitted when absent or when "Greet me by name" is off |
| Local time and weekday | device clock | "Good morning / afternoon / evening", day line |
| The person's projects (title, role, updated time, story count, story style) | existing project and canvas APIs the app already calls | continue card, list, subject grouping, covers |
| Last opened project, story and scene | **new, local only**: `localStorage` (web) and `AsyncStorage` (mobile), keyed by Clerk user id, overwritten on open | "Continue · scene 3 of 5" |

**Not used:** chat content, quiz answers, timing or frequency of use, location, contacts, any third-party analytics, any inference by a model. Nothing is sent anywhere new. Sign-out clears the local "last opened" record for that user.

## 2. Personal home

The first screen after sign-in (web `/` V2 landing, mobile projects screen):

1. **Day line and greeting:** "Wednesday evening", "Good evening, Mira." in display type with the name emphasised. Without a name: "Good evening."
2. **Continue learning:** one large cover for the last opened project, showing its title, "Continue · scene N of M" (from the stored scene index and the story's real page count) and a Resume pill. Tapping it opens the story at that scene with the shared-element motion (02 §3). The card is hidden when there is no record or the project no longer exists or is no longer accessible (the access check is unchanged; a 403 or 404 removes the record).
3. **Your subjects:** up to 3 chips (subject motif + name + count) grouping the person's own projects (§3).
4. **Projects:** a typographic list (no card stack): cover thumbnail, title, role, scene count, relative date. The order is unchanged (most recently updated first).
5. **Ask bar** at the bottom: the same chat entry as today.

## 3. Subject-aware graphics

The subject is decided **on device by a fixed keyword table** applied to the project title and story title. No model is involved, and the person can see why: the chip names the subject.

| Subject | Example keywords | Motif |
|---|---|---|
| Systems | system, design, api, cache, cdn, kafka, database, network, server | connected nodes |
| Nature | bee, plant, animal, ocean, forest, weather | radiating organic threads |
| Science | photosynthesis, atom, energy, cell, physics, chemistry | woven field |
| (none) | — | woven field in neutral tones |

The table lives in code (`libs/canvas-core`, shared) and is reviewed like copy. When a story style already says more (Creative and Spotlight in `board.ts`), it can tint the palette but never changes the subject.

## 4. Project covers

Covers are drawn procedurally: Skia on mobile, canvas 2D on web. They are not images, and nothing is stored or uploaded.

- Seed = a stable hash of project id + title, so the same project always gets the same cover and a rename changes it.
- Palette = the direction's palette (UI-23); motif = the subject (§3).
- Sizes: 46 px list thumbnail, 24 px chip, full-width continue card.
- Rendered once per size, theme and seed, then cached in memory. Redrawn on theme change.
- Contrast: titles never sit on a cover without the bottom scrim (A, C) or are placed below it (B).

## 5. Empty and first-run states

| State | Content |
|---|---|
| No projects | Loom idle (large), "Your loom is waiting.", one line of explanation, 2 suggested questions (existing suggestion list), the Ask bar. No illustration of people. |
| No history record yet | Continue card hidden. The list starts at the top. |
| Offline or load failed | The existing error with Retry (UI-21 rule: a failed load is never an empty writable canvas). The Loom shows `failed`. |
| Project removed or access lost | The record is dropped silently. The list refreshes. |

Mock: `UI-23-V01-a-porcelain-02c-home-empty.png` (pre-r24 look, archived at tag [`ui-23-history-r26`](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/tree/ui-23-history-r26/docs/context/ui-design/mocks)).

## 6. Preferences (overview D-6)

They are added to the existing Settings (mobile `settings.tsx`; web theme control) and stored locally per user, like today's Appearance and Board background.

| Setting | Values | Default |
|---|---|---|
| Motion | Full / Calm / Minimal (02 §5) | Full (system Reduce Motion still wins) |
| Haptic feedback (mobile) | on / off | on |
| Greet me by name | on / off | on |
| Continue where I left off | on / off (off also clears the record) | on |
| Animated background (20 Dec 2026, developer decision, UI-23 §4.8) | on / off; off: the sign-in and Home backdrop is one still frame. Independent of Motion; system Reduce Motion still forces still. Also remembered on the device, so sign-in follows the last choice | on |

Mock: `UI-23-V01-*-08-settings.png`.

## 7. Deferred

Syncing preferences across devices (needs a server field and its own spec). A "your week" summary (needs usage tracking; not proposed). Model-suggested next topics (needs an LLM call; not proposed).

## 8. Acceptance

Unit tests: greeting by hour and missing name, subject table, stable cover seed, clearing on sign-out and on toggle off, and dropping on 403/404. Runtime: Owner and Viewer test accounts see only their own projects (no change in access). Visual comparison against UI-23 once a direction is approved.
