# V2.03B unit 07 — React Native migration: compatibility report, dependency proposal and implementation spec

## Specification metadata

- Feature: V2.03B (mobile milestone of `overview.md`), units 07 (dependency review), 08 (app port), 09 (acceptance)
- Status: **DRAFT for developer approval.** Nothing is installed, no `apps/mobile` exists yet, no lockfile change. Unit 07 decides the exact dependency set (DD4); units 08 and 09 start only after that approval.
- Base: `dev` after PR 68 and PR 69 merge (web milestone closed, C3 complete, UI-20 focus layout)
- Source app inspected: `claudenilesh-ux/magic-canvas` `main` at `57f74cc` (the commit merged into Archloom as units 01-06), `apps/mobile`
- Platform order (developer, 2026-12-15): iOS simulator first, then Android emulator
- Out of scope here: C4, narrated exports, music, interactive AI simulations, 3D, new web features, production store builds, EAS paid services

## 1. Expo app inventory (`magic-canvas/apps/mobile` at 57f74cc)

| File | Lines | What it does | Fate in Archloom |
|---|---:|---|---|
| `src/app.tsx` | 157 | Pager (sidebar / chat / board), keyboard handling, appearance + paper prefs in AsyncStorage, `useSession` with native store, fetch and speech, Excalifont load into Skia | **Port, rewired**: Clerk gate, project list from `ProjectsApi`, `CanvasSession` (format 2) instead of the old `Session` |
| `src/board.tsx` | 582 | Skia canvas twin of the old `Whiteboard.tsx`: one `SkPicture` per changed frame, PanResponder (1 finger tool/pan, 2 finger pinch+pan, double tap types in a shape), playback follow | **Port**: drive from `CanvasSession`; reuse `canvas-core` camera maths (see §3) |
| `src/skia-surface.ts` | 108 | Canvas2D-style `Surface` adapter over Skia (path state, fonts, dash, shadow), system typefaces per platform | **Reuse as is** (only the import path changes) |
| `src/chat.tsx` | 352 | Chat, streaming replies, picture attach, hold-to-talk mic, Lesson/Creative switch | **Port**; AI Chat stays separate from AI editing (C3 rule) |
| `src/parts.tsx` | 144 | Rich answer parts (headings, lists, tables, flow, bars, cards, quiz) | **Reuse** |
| `src/voice.tsx` | 105 | Voice mode orb (Skia) | **Defer** (voice is off with the Gemini provider, G2-A); keep behind a flag |
| `src/sidebar.tsx` | 64 | Local lesson list | **Replace** with Archloom projects + stories (DD4: local chat list dropped) |
| `src/settings.tsx` | 177 | Appearance, learner own AI key, memory | **Port without own-key** (out of scope since G2; the server holds the key) |
| `src/platform.ts` | 72 | AsyncStorage store, expo-speech, `expo/fetch` streaming, XHR upload for transcribe, image picker + shrink | **Port**; the API base becomes `tutor-service` through `tutor-api` with a Clerk token |
| `src/theme.ts` | 33 | Colour copy of the old web CSS variables | **Replace** with `@nx-learning/design-tokens` `tokens.ts` (DD5) |
| `src/ui.tsx`, `splash.tsx` | 176+ | Icons drawn with Skia, pressable, blur glass | **Reuse** |
| `metro.config.js` | 16 | Watch repo root; force one React copy | **Adapt** to Nx (see §4 risk R1) |
| `app.json` | 15 | `dev.tutor.mobile`, mic + photo permissions | **Rename** bundle id (proposal `dev.archloom.mobile`), same permissions |

The source app talks to the old Next.js `/api/*` routes with no sign-in, keeps lessons only on the device and imports `@tutor/core/*.ts` deep paths. All three change in the port.

## 2. Shared code: what mobile reuses unchanged

| Archloom project | Native-safe today? | Evidence / note |
|---|---|---|
| `libs/canvas-core` (format-2 `CanvasDocument`, `CanvasSession`, ops, edit planner, guard, scenes, timeline, compose, `pdf`) | **Yes, with 3 runtime checks** | No DOM, no React, no Node imports (unit 01 boundary rule). Uses `crypto.subtle.digest` (`canvas-session.ts`, `ops.ts`), `structuredClone` (`ops.ts`) and `TextDecoder` (`session.ts` streaming). These must be verified on Hermes in unit 08 (R2). |
| `libs/canvas-react` (`useSession`) | Yes | React only; written for both targets |
| `libs/tutor-api` (`tutorClient`) | Yes | "only fetch and URL, no DOM, no Clerk SDK"; takes `getToken` (Clerk Expo `useAuth().getToken` fits) and an injected `fetch` (`expo/fetch` for streaming) |
| `libs/design-tokens` `tokens.ts` | Yes | TS data, parity-tested against `v2.scss` |
| `libs/project-data` (types) | Yes | Types only |
| `apps/tutor-service`, `apps/diagram-service`, `apps/express-api` | Unchanged | Same Bearer-token contracts; mobile is one more client |
| `libs/canvas-web` | **No** (web renderer) | `frame.ts` paints through `CanvasRenderingContext2D` and `document.createElement`; `exporter.ts`/`video.ts` use WebCodecs via `mediabunny`. Mobile has its own Skia board. |

## 3. Required native implementation (what does not exist yet)

1. **Persistence client extraction (blocking for unit 08).** The format-2 canvas client lives inside the web app: `apps/next-app/src/app/ui-v2/canvas-api.ts`, `canvas-sync.ts` (`CanvasStore`), `board-api.ts`, `board-sync.ts` (`DocumentSync`), plus `editor/projects-api.ts`. They depend on `fetch` and a `Local` storage seam only, but import app helpers (`REQUEST_DEADLINE_MS`, `exactRecord`, `isUuid`). Proposal: move them, unchanged in behaviour, into a new lib `libs/canvas-sync` (`type:core`, `scope:canvas`) with the web app re-exporting it. This is a refactor of accepted code, so it needs its own approval and runs the full next-app suite (605) before and after.
2. **Native store.** `CanvasStore` over AsyncStorage (the `Store` interface already fits AsyncStorage: `memory.ts`), keys namespaced per Clerk user and project as on the web (`archloom.v2.canvas:<user>:<project>`).
3. **Offline drafts.** Same rule as the web A1 amendment: a local draft is kept until a confirmed save or a confirmed Discard; no silent server overwrite; 409 shows Load latest / Keep mine. Mobile adds `AppState` background flush (the web uses `pagehide`).
4. **Authenticated API access.** `ClerkProvider` + `tokenCache` (Keychain/Keystore via `expo-secure-store`); every request through `tutor-api` / the extracted sync lib with `getToken()`. Base URLs from `EXPO_PUBLIC_*` (simulator: `localhost`; Android emulator: `10.0.2.2`). Never a secret in the app.
5. **Roles.** `accessRole` from the project read: Viewer = view and replay only (no tools, no AI edit, no tutor writes), as on the web.
6. **Board renderer.** Port `board.tsx` onto `CanvasSession` scenes and frames. Move the DOM-free camera helpers (`fit`, `viewOf`, `seen`, `Cam`) from `canvas-web/frame.ts` into `canvas-core` so web and mobile share one copy instead of the two twins today.
7. **Playback.** `timeline`/`compose` from `canvas-core`; speech through `expo-speech` (pause on iOS, stop on Android, as the source app does).
8. **Gestures.** Keep PanResponder (no new gesture dependency): 1 finger = tool or pan, 2 fingers = pinch and pan, double tap = edit text. Creator Studio rule from the web: a selection moves, resize/delete/new shapes only for authorised editors.
9. **AI editing (C3).** The deterministic planner runs in `canvas-core`; the mobile Studio reuses `stageOps` → preview → Apply / Cancel with the same refusals and the same staged lock. UI: a bottom sheet with scope (Selection / Scene / Whole story), the instruction field and Preview edit. Needs an approved mobile mock (UI-21, new) before implementation.
10. **Export.** PNG and PDF: Skia `makeImageSnapshot` per scene plus `canvas-core` `pdf`, shared through the OS share sheet. MP4 is **not** proposed for the first mobile milestone (WebCodecs has no React Native equivalent without a native encoder dependency); recorded as a known limitation.

## 4. Exact dependency proposal (for approval; nothing installed)

Base: Expo SDK 58, the set the source app already runs (`expo ~58.1.1`, React Native 0.88.1). SDK 58 is the latest stable SDK as of 2026-12-15 (59 is canary). At install time `npx expo install --check` must report no mismatch; any patch it changes is reported back before commit.

| Package | Version | Why | Source app had it |
|---|---|---|---|
| `expo` | ~58.1.1 | Runtime, Metro config, `expo/fetch` streaming | yes |
| `react-native` | 0.88.1 | Pinned by SDK 58 | yes |
| `react` (app-local) | 19.3.0 | RN 0.88 renderer needs exactly this; the web stays on 19.3.1 (R1) | yes |
| `@shopify/react-native-skia` | 2.14.0 | Board, icons, voice orb, PNG snapshot | yes |
| `@react-native-async-storage/async-storage` | 2.2.0 | `Store` for drafts and prefs | yes |
| `react-native-safe-area-context` | ~5.11.1 | Layout | yes |
| `expo-blur` | ~58.0.6 | Glass composer | yes |
| `expo-speech` | ~58.0.4 | Lesson narration | yes |
| `expo-image-picker` | ~58.0.10 | Picture attach | yes |
| `expo-image-manipulator` | ~58.0.16 | Shrink pictures before upload | yes |
| `expo-audio` | ~58.0.12 | Hold-to-talk recording (Groq only; off with Gemini) | yes |
| `@clerk/expo` | 3.x, exact patch fixed at install | Sign-in (Clerk Core 3, same generation as `@clerk/nextjs` 7) | **new** |
| `expo-secure-store` | ~58.x via `expo install` | Clerk `tokenCache` (Keychain / Keystore) | **new** |
| `expo-sharing` | ~58.x via `expo install` | Share PNG/PDF exports | **new** |

Not proposed: `@nx/expo` (the source app runs with plain `expo` scripts; Nx targets can call them through `nx:run-commands`, no new Nx plugin), `react-native-gesture-handler`, `react-native-reanimated`, Expo Router, EAS, any MP4 encoder, any analytics. All proposed packages are MIT-licensed (Expo modules, Skia, Clerk Expo, AsyncStorage); to be rechecked from `npm view <pkg> license` at install.

Install shape: an `apps/mobile/package.json` with its own `node_modules` for `react@19.3.0`, `react-native`, and Expo modules, plus the Metro single-React resolver from the source app. Root `package.json` and the web lockfile entries are not changed beyond the new workspace entry.

## 5. Compatibility risks

| ID | Risk | Check / mitigation |
|---|---|---|
| R1 | Two React versions (web 19.3.1, RN 0.88 needs 19.3.0) give "invalid hook call" | Metro resolver forces the app-local React (proven in the source app); a unit 08 smoke test renders one hook-using screen |
| R2 | Hermes runtime gaps: `crypto.subtle.digest`, `structuredClone`, `TextDecoder` used by `canvas-core` | Unit 08 first step: a Hermes smoke run of `canvas-core` checks on the simulator. If any is missing, an injected seam (hash function, clone) in `canvas-core`, not a polyfill dependency, unless approved |
| R3 | Nx + Metro: the repo is not an npm-workspaces monorepo like the source | `watchFolders` = repo root and `tsconfig.base.json` paths mapped in Metro's resolver (`extraNodeModules` / resolveRequest); no `@nx/expo` |
| R4 | Clerk Expo sign-in for the `+clerk_test` identities | Same development instance and `424242` code; the redirect/allowed origins of the Clerk dev instance may need the Expo scheme (developer action in Clerk dashboard if refused) |
| R5 | Services bound to `127.0.0.1` | iOS simulator reaches the Mac at `localhost` (fine). Android emulator needs `10.0.2.2` and CORS is not involved (native fetch); a physical phone needs LAN binding, out of scope |
| R6 | Disk: Xcode simulator runtime + Pods + Android SDK | Keep the 10 GiB floor; check `df` before each native build |
| R7 | MP4 export not available natively | Documented limitation; PNG/PDF only in the first milestone |

## 6. Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[next-app<br/>V2 workspace + Creator Studio]
    M[apps/mobile<br/>Expo SDK 58 · RN 0.88]
  end
  subgraph Shared libs
    CC[canvas-core<br/>format-2 CanvasDocument · CanvasSession<br/>ops · edit planner · guard · timeline · pdf]
    CR[canvas-react<br/>useSession]
    TA[tutor-api<br/>tutorClient getToken + fetch]
    CS[canvas-sync NEW<br/>CanvasStore · DocumentSync · canvas/board/projects API]
    DT[design-tokens<br/>tokens.ts]
    CW[canvas-web<br/>Canvas2D renderer · MP4/PNG/PDF]
  end
  subgraph Native only
    SK[Skia board + Surface adapter]
    CL[Clerk Expo + SecureStore token cache]
    AS[AsyncStorage drafts]
  end
  subgraph Services
    EX[express-api :3001<br/>projects · sharing · roles]
    DS[diagram-service :3003<br/>canvas documents · versions]
    TS[tutor-service :3004<br/>lesson · answer · edit plan]
  end
  W --> CW --> CC
  W --> CR --> CC
  W --> CS
  M --> SK --> CC
  M --> CR
  M --> CS
  M --> CL
  CS --> AS
  W --> TA
  M --> TA
  CS --> EX
  CS --> DS
  TA --> TS
  W --> DT
  M --> DT
```

## 7. Mobile roadmap (after approval of this unit)

| Step | Unit | Scope | Done when |
|---|---|---|---|
| M0 | 07 | This document approved; exact versions fixed | Developer approval recorded |
| M1 | 08a | Extract `libs/canvas-sync` from next-app (behaviour unchanged) and move camera helpers to `canvas-core` | next-app 605/605, canvas-core green, lint, typecheck; no web visual change |
| M2 | 08b | `apps/mobile` from the source app, deps installed per §4, Metro on Nx, Hermes smoke of `canvas-core` (R2) | App boots on iOS simulator to a sign-in screen |
| M3 | 08c | Clerk sign-in, project list, open a project, board renders a format-2 story read only | Owner/Editor/Viewer/Outsider read results match web |
| M4 | 08d | Editing: tools, move, autosave, offline draft, conflict; tutor lesson + chat | Saves round-trip to diagram-service; web shows the change |
| M5 | 08e | Creator Studio on mobile: scenes, playback, AI edit preview/apply (needs UI-21 mock approval) | C3 refusals and staged lock behave as on web |
| M6 | 08f | PNG/PDF export to the share sheet | Files open in Files/Preview |
| M7 | 09 | iOS acceptance, then Android emulator | §8 matrix PASS |

## 8. Mobile acceptance criteria (unit 09)

| ID | Requirement | Method | Platform |
|---|---|---|---|
| MA1 | Sign in with Clerk test identities (Owner, Editor, Viewer, Outsider), session survives app restart (token cache) | Simulator run, identity shown | iOS, then Android |
| MA2 | Projects list, create, rename, delete (Owner) matches the web | API status + UI | iOS, Android |
| MA3 | Share: Owner grants Editor/Viewer (mock mail mode); Outsider gets no access (404) | API + UI | iOS |
| MA4 | Open a format-2 story created on the web; scenes, text, fonts and colours match the web render | Side-by-side screenshots | iOS, Android |
| MA5 | Editor edits (move, tool shapes, text), autosave reaches diagram-service, the web sees the new revision | Revision numbers + web reload | iOS |
| MA6 | Viewer: view and replay only; tools, AI edit and tutor writes absent; server refuses writes (403) | UI + negative API test | iOS |
| MA7 | Offline: airplane mode edit keeps a draft; on reconnect it saves or shows the conflict choice; nothing silently lost | Simulator network toggle | iOS |
| MA8 | Tutor lesson streams and draws; chat answer streams (deterministic/rehearsed or Gemini dev key, no paid calls) | Runtime | iOS |
| MA9 | AI edit: "make the heading bigger" preview, Apply, undo; refusal texts as on web; Viewer has no AI edit | Runtime | iOS |
| MA10 | Playback with narration; pause/resume (iOS), stop (Android) | Runtime | iOS, Android |
| MA11 | Gestures: pan, pinch zoom, double-tap text edit, selection move | Simulator touch | iOS, Android |
| MA12 | PNG and PDF export open from the share sheet | File inspection | iOS |
| MA13 | Light and dark appearance from `tokens.ts`; no hard-coded colour copy | Code check + screenshots | iOS |
| MA14 | Web regression: next-app, canvas-core, tutor-service suites unchanged and green | CI | — |

## 9. Decisions needed from the developer

| ID | Question | Recommendation |
|---|---|---|
| N1 | Approve the §4 dependency set (Expo SDK 58 line, `@clerk/expo` 3.x, `expo-secure-store`, `expo-sharing`)? | Yes |
| N2 | Approve extracting `libs/canvas-sync` from next-app (M1) as a behaviour-preserving refactor? | Yes, before any mobile code |
| N3 | MP4 export on mobile in the first milestone? | No (R7); PNG/PDF only |
| N4 | Bundle id | `dev.archloom.mobile` |
| N5 | Voice (hold-to-talk) in the first milestone? | Off with Gemini; port the code behind a flag |

## 10. Developer decisions and required amendments (2026-12-15)

Decisions: **N1** approved (Expo SDK 58 / RN 0.88 / React 19.3 / Skia / Clerk Expo, subject to the exact checks in A5). **N2** approved (M1 extraction, PR 71). **N3** MP4 deferred; PNG and PDF only. **N4** `dev.archloom.mobile`. **N5** voice off at start, ported behind a flag, no paid calls. Baseline reconciled with `dev` at `fe97e1e` (PRs 61–69).

| ID | Amendment | Resolution |
|---|---|---|
| A1 | `CanvasStore` reads storage synchronously; AsyncStorage is asynchronous | `canvas-sync` `DeviceCache`: hydrated synchronous cache. Every key under the draft/memory prefixes is read once before any store is built; reads are served from memory; writes go to AsyncStorage in order, coalesced to the newest value; a failed write stays dirty (memory keeps it), is retried by the next change or `flush()`, and `onError` lets the app warn that the device copy is behind. `flush()` runs on `AppState` → background. |
| A2 | No browser defaults in the shared lib | Done in M1: `canvas-sync` never touches `localStorage` or `NEXT_PUBLIC_*`; next-app keeps thin modules at the old paths that inject them; `apps/mobile` injects `DeviceCache` and wires `AppState`. |
| A3 | Hermes checks | `crypto.randomUUID` (DocumentSync operation IDs) added to `crypto.subtle.digest`, `structuredClone`, `TextDecoder` (and `TextEncoder`, `AbortSignal.timeout`, `ReadableStream` body reader). Result recorded per item. A missing API is supplied by an injected seam in the mobile entry (`globalThis.crypto` backed by `expo-crypto` if needed, an Expo SDK 58 module, MIT) and reported before commit; never a silent behaviour change in `canvas-core`. |
| A4 | Runtime behaviour on Hermes | Smoke screen in the dev build runs: authenticated streaming (tutor-api with a Clerk token), cancellation (AbortController mid-stream), SHA-256 equal to the Node value for a fixed text, a v4 UUID per operation, and `canonical()` / `serializeAnyCanvasDocument` byte-identical to Node for a fixture. |
| A5 | Exact versions, peers, licences, toolchain | Resolved from `expo@58.1.3` `bundledNativeModules.json` and `npm view` on 2026-12-15 (table below). `npx expo install --check` and `npm ls` of the app tree are run after install and reported. Toolchain: Node 22.23, Xcode 26.5, iOS 26.5 simulator. |
| A6 | Clerk dependencies from official docs | Clerk Expo quickstart (custom flow): `@clerk/expo` + `expo-secure-store` only; `tokenCache` from `@clerk/expo/token-cache`; key in `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`. Email-code sign-in uses `useSignIn()` (`signIn.emailCode.sendCode/verifyCode`, `finalize()`), names checked against the installed SDK. Not installed: `expo-web-browser`, `expo-auth-session`, `expo-crypto` for auth, `react-native-webview`, Expo Router or any navigation package (all optional peers of `@clerk/expo`). Current major is **4.x** (§4 said 3.x: corrected). |
| A7 | Offline draft isolation | Drafts keyed `archloom.v3.canvas-draft:<clerkUserId>:<projectId>` (same as web). Tests (M4): logout keeps the draft under that user and never shows it to another; account switch reads only the new user's keys; expired session stops writes (DocumentSync UNAUTHORIZED) and keeps the draft; permission revoked (403/404) stops writes and keeps the draft; app termination after `flush()` restores it; reconnect conflict shows Load latest / Keep mine; a storage failure keeps the draft in memory and shows the warning. |
| A8 | Native PNG/PDF | PNG: Skia `makeImageSnapshot().encodeToBase64()`; PDF: `canvas-core` `pdf()` bytes. Both written with `expo-file-system` (`File` in the cache directory) and shared with `expo-sharing` (iOS share sheet; Android content URI). `expo-file-system` added to the set for this. |
| A9 | Reconcile with `dev` | `dev` merged into this branch (no conflicts); §2/§3 paths now point at `libs/canvas-sync` after PR 71. |

### Exact dependency set (replaces §4 versions)

| Package | Version | Licence | Note |
|---|---|---|---|
| `expo` | ~58.1.3 | MIT | latest stable (59 is `next`) |
| `react-native` | 0.88.2 | MIT | pinned by SDK 58 (0.89 is not supported by SDK 58) |
| `react` (app-local) | 19.3.0 | MIT | web stays on 19.3.1 (R1) |
| `@shopify/react-native-skia` | 2.14.0 | MIT | reanimated/worklets peers are optional: not installed |
| `@react-native-async-storage/async-storage` | 2.2.0 | MIT | SDK 58 pin (3.x not used) |
| `react-native-safe-area-context` | ~5.11.1 | MIT | |
| `expo-blur` | ~58.0.6 | MIT | |
| `expo-speech` | ~58.0.4 | MIT | |
| `expo-image-picker` | ~58.0.10 | MIT | |
| `expo-image-manipulator` | ~58.0.16 | MIT | |
| `expo-audio` | ~58.0.12 | MIT | N5: compiled, voice flag off |
| `@clerk/expo` | 4.18.8 | MIT | new |
| `expo-secure-store` | ~58.0.4 | MIT | new, Clerk token cache |
| `expo-sharing` | ~58.0.24 | MIT | new, export |
| `expo-file-system` | ~58.0.18 | MIT | new, export (A8) |
| `expo-crypto` | ~58.0.9 | MIT | only if A3 shows a Hermes gap; reported first |
