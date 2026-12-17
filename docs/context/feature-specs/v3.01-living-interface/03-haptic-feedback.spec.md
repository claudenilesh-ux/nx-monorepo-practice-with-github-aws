# V3.01.03 — Haptic feedback

**Status:** DRAFT 17 December 2026. Nothing installed. The dependency below needs separate approval (overview D-4) and is installed only in unit LI-3.

## 1. Principles

- Haptics confirm a **meaningful moment that the person caused or waited for**. They are never decoration.
- **Never** for: every touch, scroll, keystroke, streamed token or part, background sync, autosave, timers, or the Loom's ambient states.
- At most **one haptic per user action**, and at most one every 150 ms (the service drops the rest).
- Haptics always have a visible counterpart. Nothing is communicated by vibration alone.

## 2. Semantic types

| Type | iOS (expo-haptics) | Android (expo-haptics, BLOCKED) | Meaning |
|---|---|---|---|
| `selection` | `selectionAsync()` | `performAndroidHapticsAsync(Segment_Tick)` | a value changed under the finger: segmented control, quiz option, code digit, scene step |
| `light` | `impactAsync(Light)` | `performAndroidHapticsAsync(Context_Click)` | something started because of the person: send, preview edit, sign-in continue |
| `medium` | `impactAsync(Medium)` | `performAndroidHapticsAsync(Confirm)` | a committing action: Apply an edit, Create visual story |
| `success` | `notificationAsync(Success)` | `performAndroidHapticsAsync(Confirm)` | a result the person waited for arrived: signed in, answer complete, story ready, edit saved, correct answer |
| `warning` | `notificationAsync(Warning)` | `performAndroidHapticsAsync(Reject)` | needs attention but nothing failed: wrong quiz answer, an edit preview with losses |
| `error` | `notificationAsync(Error)` | `performAndroidHapticsAsync(Reject)` | an operation failed: connection lost, code rejected, save failed |

The Android constants follow the Expo SDK documentation, where `performAndroidHapticsAsync` is the recommended Android path because it does not require the VIBRATE permission. The exact SDK 58 enum names are verified at LI-3 against the SDK 58 reference. Android stays BLOCKED until a test environment exists.

## 3. Event map

| Surface | Event (actual) | Type |
|---|---|---|
| Sign-in | Continue pressed (code requested) | light |
| Sign-in | each code digit entered | selection |
| Sign-in | session created | success |
| Sign-in | code invalid or expired, provider error | error |
| Chat | Send | light |
| Chat | Stop pressed | light |
| Chat | answer complete (`busy` false, parts present, no problem) | success |
| Chat | failed (`reply.error`) | error; **none** for a person's own Stop (interrupted) |
| Quiz | option chosen | selection |
| Quiz | correct / not correct | success / warning |
| Story | Create visual story | medium |
| Story | story ready (`reply.ready`) | success (not one per scene) |
| Board | scene step by button or swipe | selection |
| Studio | Preview edit | light |
| Studio | preview shows losses (C3 loss confirm) | warning |
| Studio | Apply | medium, then success when saved, or error if the save fails |
| Settings | segmented change, toggle | selection |
| Projects | pull to refresh threshold crossed | light |

Anything not in this table plays no haptic. New entries need spec approval.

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

Web has no haptics. The `navigator.vibrate` API is not used: it is unsupported on iOS Safari and is vibration, not haptic feedback. Web components call nothing, and every haptic moment already has its visual counterpart (Loom state, check, outline). `expo-haptics` reports web support for some calls, but the web app is Next.js and does not import mobile modules.

## 6. Dependency proposal (for separate approval)

| Package | Version | Why | Risk |
|---|---|---|---|
| `expo-haptics` | the version `npx expo install expo-haptics` selects for SDK 58 (`~58.x`) | first-party Expo module for iOS haptics (Core Haptics / UIFeedbackGenerator) and Android `performHapticFeedback` | small native module, no permissions on iOS; Expo Go includes it, so no dev-client change. Lockfile reviewed before commit, per the V2.03B dependency rule. |

No paid service and no Clerk change.

## 7. Acceptance

The unit test covers the map in §3 (each event → one type, Stop → none, streamed parts → none). Physical-device test on an iPhone (the simulator has no haptics), run by the developer with a checklist per row in §3: felt / not felt / correct strength, with the setting on and off and with System Haptics off. Android BLOCKED.
