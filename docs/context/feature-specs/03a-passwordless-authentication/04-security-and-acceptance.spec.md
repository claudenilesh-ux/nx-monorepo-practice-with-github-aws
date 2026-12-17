# 03A.04 — Security and acceptance (spec)

## Specification metadata

- Feature / unit: 03A.04 (U5 acceptance; security gates for U1–U4)
- Status: **DRAFT** (revised 2026-12-17)
- Risk class: **STRICT** — independent STRICT review and CI before each merge; developer merge approval

## Security requirements

| ID | Requirement |
|---|---|
| SEC1 | No password field, password reset or "use password" control rendered by ARCHLOOM web or mobile (DOM / view-tree assertion). |
| SEC2 | Middleware unchanged except adding the public `/sso-callback` route; every other route still calls `auth.protect()`. Negative test: unauthenticated GET of `/ui-v2/editor` redirects to `/sign-in`. |
| SEC3 | Open-redirect safe: `redirect_url` / post-SSO target accepted only when same-origin relative path; tested with `https://evil.example` and `//evil.example`. |
| SEC4 | OTP, tokens, cookies and Clerk dev-browser JWT never appear in logs, analytics, error reports, screenshots or test artifacts (grep of captured console, network log and reports). |
| SEC5 | No programmatic clipboard read; no SMS/email/contacts permission in `app.json` or Android manifest diff; iOS gains only the Sign in with Apple entitlement, and only once Apple is enabled (flag off today). |
| SEC6 | MFA / client-trust steps are never skipped (test with an MFA-enabled development identity, D-B13). |
| SEC7 | Duplicate verification impossible: one network verify per 6-digit value under fast typing, paste, AutoFill + Enter (request count assertion). |
| SEC8 | Service authorization unchanged: Project, Diagram and Tutor services accept the new sessions and still enforce OWNER/EDITOR/VIEWER; Outsider 404 as before. |
| SEC9 | Configuration changes only on the **development** instance during this feature; each listed and approved; production changes separately approved. |
| SEC10 | Mobile tokens stay in `expo-secure-store`; sign-out clears them (existing behaviour re-verified). |

## Test plan

Identities: existing development identities (Owner, Editor, Viewer, Outsider `+clerk_test`), plus new synthetic ones for first-time sign-up, Google, Apple and MFA (created in the development instance only; cleaned up after; real provider accounts only if the developer supplies test accounts — D-B14). Browser: the isolated `archloom-browser` / approved fallback per `ai-workflow-rules.md`. Mobile: iOS simulator development build; Android **BLOCKED** until an Android SDK/emulator exists.

## Acceptance matrices (web, iOS, Android)

Status of every cell is **NOT RUN** until implementation; Apple cells are **BLOCKED** (D-B5, flag off); the **Android column is BLOCKED** until a suitable Android testing environment (SDK + emulator or device) is available, after which each row is run with the iOS method's Android equivalent (Custom Tabs for SSO, `autoComplete="one-time-code"`, TalkBack).

| ID | Scenario | Web (Next.js) method | iOS method | Android |
|---|---|---|---|---|
| A1 | New user registers with email code (unified flow); lands on empty project list; one Clerk user created | browser, Clerk user count before/after — NOT RUN | simulator (dev build), same — NOT RUN | BLOCKED |
| A2 | Existing user signs in with email code; same `userId` | browser + `GET /api/me`-equivalent identity check — NOT RUN | simulator — NOT RUN | BLOCKED |
| A3 | Account migration: password identity signs in by email code; same `userId`; then Password off (dev instance) and the start screen, flows and identity are unchanged | Backend API counts (no emails) + browser — NOT RUN | simulator (after Password off) — NOT RUN | BLOCKED |
| A4 | Identity preservation: owned projects, shared projects, roles and saved canvases identical before/after A2/A3/A13 (project IDs, roles, canvas revision) | API status + project list compare — NOT RUN | simulator project list compare — NOT RUN | BLOCKED |
| A5 | OTP AutoFill inserts the code and auto-verifies | Safari/Chrome `one-time-code` (developer-confirmed, real inbox code) — NOT RUN | device QuickType from Mail (developer-confirmed; simulator has no Mail) — NOT RUN | BLOCKED |
| A6 | Manual entry, backspace mid-code, select-all retype, paste full code, paste with spaces/dashes (user-initiated) | Jest + browser — NOT RUN | Jest + simulator — NOT RUN | BLOCKED |
| A7 | Repeated verification: Enter after auto-verify, double paste, AutoFill + typing → exactly 1 verify request | request count (network log) — NOT RUN | request count (Clerk dev logs / instrumented fake) — NOT RUN | BLOCKED |
| A8 | Concurrent verification: two tabs (web) / app + web (iOS) with separate attempts; reused code rejected; no duplicate session or user | browser, two contexts — NOT RUN | simulator + browser — NOT RUN | BLOCKED |
| A9 | Incorrect code → error, cleared, refocused; too many attempts → Send a new code | Jest (fake Clerk) + browser — NOT RUN | Jest + simulator — NOT RUN | BLOCKED |
| A10 | Expired code → alert → Send a new code works | Jest (mocked expiry) — NOT RUN | Jest — NOT RUN | BLOCKED |
| A11 | Resend cooldown countdown; repeated presses send once; Change email abandons late responses | Jest + request count — NOT RUN | Jest + simulator — NOT RUN | BLOCKED |
| A12 | Network error / Clerk unreachable → retryable message, "Still working…" after 10 s, no loop | browser offline emulation — NOT RUN | simulator network off — NOT RUN | BLOCKED |
| A13 | Google success: first-time and returning; same verified email links to the same `userId` (no second user) | browser + Clerk user count — NOT RUN | dev build `useSSO` — NOT RUN | BLOCKED |
| A14 | Google cancellation (window/sheet closed) → quiet note, start screen | browser — NOT RUN | dev build — NOT RUN | BLOCKED |
| A15 | Google failure (denied consent / misconfiguration) → provider alert, email still works | browser — NOT RUN | dev build — NOT RUN | BLOCKED |
| A16 | Apple success, cancellation, failure | BLOCKED (flag off, D-B5); flag-off check: no button, no `oauth_apple` request — NOT RUN | BLOCKED (flag off); flag-off check as web — NOT RUN | BLOCKED |
| A17 | Apple private relay: new user + hint, no merge, no access to the email user's projects (S11c) | BLOCKED (D-B5) | BLOCKED (D-B5) | BLOCKED |
| A18 | Social linking security S11 a–d (unverified email never links) | browser + Clerk user count — NOT RUN | dev build (Google only) — NOT RUN | BLOCKED |
| A19 | Session persistence across reload / app restart; expired token refresh; revoked session → sign-in | browser — NOT RUN | simulator (kill + relaunch; SecureStore) — NOT RUN | BLOCKED |
| A20 | Logout clears session; protected routes redirect to sign-in; mobile token removed | browser — NOT RUN | simulator — NOT RUN | BLOCKED |
| A21 | MFA identity cannot finish without the second factor; backup code path; "Use another account" | browser (MFA dev identity, D-B13) — NOT RUN | simulator (in-app step or the existing "finish on the web" message if the factor is unsupported; never skipped) — NOT RUN | BLOCKED |
| A22 | Light mode: UI-22 states match mocks | screenshot compare 1440/768/390 — NOT RUN | screenshot compare 402×874 — NOT RUN | BLOCKED |
| A23 | Dark mode: UI-22 states match mocks | same — NOT RUN | same — NOT RUN | BLOCKED |
| A24 | Accessibility: labels, live status, errors announced; AA contrast; Dynamic Type (iOS) | axe + screen reader (VoiceOver macOS) — NOT RUN | VoiceOver iOS, largest non-accessibility size — NOT RUN | BLOCKED |
| A25 | Keyboard interaction: tab order Google, Apple, email, Continue, links; Enter submits email; focus ring visible; focus returns after error | keyboard only — NOT RUN | hardware keyboard on simulator; return key on soft keyboard — NOT RUN | BLOCKED |
| A26 | No password field, reset or "use password" anywhere (SEC1) | DOM assertion — NOT RUN | view-tree assertion — NOT RUN | BLOCKED |
| A27 | Existing project access after authentication: Owner/Editor/Viewer/Outsider boundaries unchanged with each sign-in method | canonical fixture procedure (email code) — NOT RUN | Owner + Viewer on simulator — NOT RUN | BLOCKED |
| A28 | Canvas V2 regression: open a CANVAS project, Editor edit autosaves (1 PUT), Viewer read-only, Studio opens | browser — NOT RUN | simulator — NOT RUN | BLOCKED |
| A29 | Legacy canvas regression: `/editor/<id>` V1 view behaves as before (read-only for CANVAS projects); a LEGACY fixture opens read-only (disposable DB) | browser — NOT RUN | LEGACY fixture shows the read-only legacy notice — NOT RUN | BLOCKED |
| A30 | Security gates SEC2–SEC4 (middleware, open redirect, log scrubbing), SEC5 (no clipboard/SMS/mail access, permission diff) | negative tests + grep — NOT RUN | `app.json`/Info.plist diff + code search — NOT RUN | BLOCKED |

Angular `/sign-in` (D-B7): after Password off on the development instance, the prebuilt component no longer offers a password (browser) — NOT RUN.

Automated: Jest for the shared state machine (D-B2) covering O2–O14 with a fake Clerk; component tests for the code field (paste, single flight, a11y attributes). No test calls a paid provider; Clerk development instance calls are free.

## Definition of Done (feature)

| DoD | Requirement | Evidence | Status |
|---|---|---|---|
| B1 | No password UI anywhere we own | SEC1 assertions | NOT RUN |
| B2 | Email OTP sign-in and sign-up with auto-verify, single flight, resend, change email, expiry, invalid, network | A1–A2, A5–A12 | NOT RUN |
| B3 | Google on web and iOS with linking and no duplicate users; Apple BLOCKED behind its flag | A13–A18 | NOT RUN |
| B4 | Password users transitioned and verified; Password off on development instance; rollback documented | A3, A4 + audit counts | NOT RUN |
| B5 | Sessions, logout, expiry, MFA; role boundaries and project access unchanged | A19–A21, A27 | NOT RUN |
| B6 | Security gates SEC1–SEC10 | A21, A26, A30, config record | NOT RUN |
| B7 | Accessibility, keyboard, light/dark | A22–A25 | NOT RUN |
| B8 | Platform matrices: web PASS, iOS PASS, Android BLOCKED or PASS; canvas regression A28–A29 PASS | matrices | NOT RUN |
| B9 | Canonical browser-auth procedure in `ai-workflow-rules.md` updated (password branch removed) | doc diff | NOT RUN |
| B10 | Affected `typecheck lint test build` pass; STRICT review; tracker updated | CI + review | NOT RUN |

## Decisions requested (additional)

| ID | Question | Recommendation |
|---|---|---|
| D-B13 | Create one MFA-enabled development identity for A21 | Approve (development instance only) |
| D-B14 | Real Google/Apple test accounts for A13–A18 | Developer supplies dedicated test accounts; never personal accounts |
