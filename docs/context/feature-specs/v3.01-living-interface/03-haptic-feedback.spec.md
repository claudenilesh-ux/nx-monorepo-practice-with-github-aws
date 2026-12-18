# V3.01.03 — Haptic feedback

**Status:** DRAFT; event map corrected 18 December 2026 after the PR #76 review (r26). Nothing installed. `expo-haptics` stays **deferred to LI-3** and needs its own exact-version dependency approval (overview D-4). Physical-device testing is **mandatory** for acceptance.

## 1. Principles

- Haptics confirm a **meaningful moment that the person caused or waited for**. They are never decoration.
- **Never** for: every touch, scroll, **keystroke (including each one-time-code digit)**, streamed token or part, background sync, **autosave**, timers, or the backdrop's ambient moods.
- **One haptic per user action.** When one action produces several events (for example a quiz answer that is both a selection and a result), only the **outcome** plays. A press plays its own tap only when it starts work whose outcome arrives later (Send, Create visual story, Preview edit); the outcome then plays when it arrives. Actions whose outcome is immediate or a quick save (quiz answer, Apply, settings) play only the outcome. The service also drops anything within 150 ms of the last haptic.
- **User-triggered save versus autosave.** A save the person asked for (Apply in Studio, an explicit Save) confirms with `success` when it is persisted, or `error` if it fails. Background autosave, sync and retries are silent, success or failure (failures show their existing visible state).
- Haptics always have a visible counterpart. Nothing is communicated by vibration alone.

## 2. Semantic types

| Type | iOS (expo-haptics) | Android (expo-haptics, BLOCKED) | Meaning |
|---|---|---|---|
| `selection` | `selectionAsync()` | `performAndroidHapticsAsync(Segment_Tick)` | a value changed under the finger: segmented control, toggle, scene step (not quiz answers, not code digits) |
| `light` | `impactAsync(Light)` | `performAndroidHapticsAsync(Context_Click)` | something started because of the person: send, preview edit, sign-in continue |
| `medium` | `impactAsync(Medium)` | `performAndroidHapticsAsync(Confirm)` | a committing action: Apply an edit, Create visual story |
| `success` | `notificationAsync(Success)` | `performAndroidHapticsAsync(Confirm)` | a result the person asked for or waited for arrived: signed in, answer complete, story ready, a save the person triggered, correct answer |
| `warning` | `notificationAsync(Warning)` | `performAndroidHapticsAsync(Reject)` | needs attention but nothing failed: wrong quiz answer, an edit preview with losses |
| `error` | `notificationAsync(Error)` | `performAndroidHapticsAsync(Reject)` | an operation failed: connection lost, code rejected, save failed |

The Android constants follow the Expo SDK documentation, where `performAndroidHapticsAsync` is the recommended Android path because it does not require the VIBRATE permission. The exact SDK 58 enum names are verified at LI-3 against the SDK 58 reference. Android stays BLOCKED until a test environment exists.

## 3. Event map (closed list, r26)

| Surface | Event (actual) | Type | Note |
|---|---|---|---|
| Sign-in | Continue pressed (code requested) | light | |
| Sign-in | one-time-code digits typed or pasted | **none** | no per-digit or per-keystroke haptic |
| Sign-in | session created | success | the code auto-submits (UI-22); only the outcome plays |
| Sign-in | code invalid or expired, provider error | error | |
| Chat | Send | light | starts work |
| Chat | typing in the composer | **none** | |
| Chat | Stop pressed | light | the interrupted state that follows plays nothing |
| Chat | answer complete (`busy` false, parts present, no problem) | success | |
| Chat | failed (`reply.error`) | error | none for the person's own Stop |
| Chat | streamed parts, scrolling | **none** | |
| Quiz | answer chosen (one tap answers) | success if correct, warning if not | **one** haptic: no selection tap before the result |
| Story | Create visual story | medium | starts work |
| Story | each scene arriving | **none** | |
| Story | story ready (`reply.ready`) | success | |
| Board | scene step by button or swipe | selection | |
| Studio | Preview edit | light | starts work |
| Studio | preview shows losses (C3 loss confirm) | warning | |
| Studio | Apply (a save the person triggered) | success when saved, error if the save fails | **one** haptic: no tap on press |
| Studio, Board, documents | background autosave, sync, retry | **none** | silent, success or failure |
| Settings | segmented change, toggle | selection | |
| Projects | pull to refresh threshold crossed | light | the refresh result plays nothing |

Anything not in this table plays no haptic. New entries need spec approval. The map is a closed list in code (`Record<HapticEvent, Haptic | null>`), so a missing or extra entry fails the unit test.

## 4. Service design (mobile)

`apps/mobile/src/haptics.ts` (new file in LI-3), one module and one function:

```ts
export type Haptic = "selection" | "light" | "medium" | "success" | "warning" | "error";
export function haptic(kind: Haptic): void; // fire-and-forget, never throws, never awaited by UI code
```

- **Gate (all must pass):** the app setting "Haptic feedback" is on (04 §6). The app is in the foreground (`AppState` `active`). Not throttled (150 ms). `Platform.OS === "ios"` in V1 (Android BLOCKED).
- **System settings:** iOS already suppresses haptics when System Haptics is off, so the service adds no override. Low Power Mode is left to the OS.
- **Errors:** any rejection from the native module is swallowed and logged once in development. A haptic failure never changes UI state.
- **Test seam:** the native call is injected (`setHapticDriver`) so unit tests assert the event-to-type mapping without a device.

## 5. Web

Web has no haptics. The `navigator.vibrate` API is not used: it is unsupported on iOS Safari and is vibration, not haptic feedback. Web components call nothing, and every haptic moment already has its visual counterpart (status text, check, outline). `expo-haptics` reports web support for some calls, but the web app is Next.js and does not import mobile modules.

## 6. Dependency proposal (for separate approval)

| Package | Version | Why | Risk |
|---|---|---|---|
| `expo-haptics` | **deferred to LI-3.** The exact version is the one `npx expo install expo-haptics` selects for SDK 58, recorded with the lockfile diff in the LI-3 approval request; nothing is installed before that approval | first-party Expo module for iOS haptics (Core Haptics / UIFeedbackGenerator) and Android `performHapticFeedback` | small native module, no permissions on iOS; Expo Go includes it, so no dev-client change. Lockfile reviewed before commit, per the V2.03B dependency rule. |

No paid service and no Clerk change.

## 7. Acceptance

- **Unit test** of the closed map in §3: each event gives exactly one type or none; Stop → none afterwards; quiz answer → exactly one call (success or warning, never selection plus result); Apply → exactly one call (success or error); code digits, composer typing, streamed parts, scenes and autosave → no call.
- **Physical-device test is mandatory** (the iOS simulator has no haptic engine). The developer runs the §3 checklist on a physical iPhone: felt or not felt, correct strength, with the app setting on and off and with System Haptics off. A row is PASS only with this device evidence; simulator or code review alone is NOT RUN, and LI-3 cannot be accepted without it.
- Android BLOCKED until a test device exists.
