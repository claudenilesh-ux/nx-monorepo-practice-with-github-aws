# 03A.01 — Authentication architecture (spec)

## Specification metadata

- Feature / unit: 03A.01 (architecture; governs U1–U5)
- Base: `dev` `d02cabd` (mobile merged)
- Status: **APPROVED** (revision 4, 2026-12-17): specification approved by the developer after independent review, with the final corrections applied (overview §"Final corrections"). Approval covers the specification only; every execution unit (U1–U5) needs its own approval; no implementation, dependency install or Clerk configuration change before that
- Risk class: **STRICT**

## Objective

Define how ARCHLOOM authenticates with email code, Google and Apple on Clerk, on web and mobile, using only Clerk-supported flows of the installed SDK lines, and how existing password users move over without losing their account.

## Principles

1. **Clerk is the sole authentication authority.** No custom token, no session storage of our own, no bypass of Clerk middleware or `auth.protect()`. Express services keep verifying Clerk session tokens exactly as today.
2. **One Clerk user = one ARCHLOOM identity.** Project ownership and roles key on the Clerk `userId` (Project Service). Nothing in this feature changes a `userId`, so ownership, `OWNER/EDITOR/VIEWER` grants and sessions carry over. Account linking must therefore never create a second user for the same person (§Linking).
3. **Official flows only.** Web: Clerk custom-flow API (`useSignIn()` future API: `signIn.create`, `signIn.emailCode.sendCode()`, `signIn.emailCode.verifyCode()`, `signIn.sso()`, `signIn.finalize()`), sign-in-or-up via `signUpIfMissing` / transfer to sign-up. Mobile: `@clerk/expo` same API (already used in `auth.tsx`), plus `useSignInWithApple` (`@clerk/expo/apple`, iOS) / `useSignInWithGoogle` (`@clerk/expo/google`) or browser `useSSO()`. Exact method names and error codes are confirmed against the installed versions in U1 before code (Clerk's docs show small API-shape differences between Next.js and Expo examples).
4. **No password UI.** No password input, "forgot password" or "use password" link is rendered anywhere we own.
5. **No new paid service, no unauthorized external call.** Email codes are sent by Clerk's own email delivery (no SMS, no phone collection). No Apple Developer Program purchase, no production Clerk change, no paid SMS. Test identities use `+clerk_test` addresses and Clerk's documented test code in the **development** instance only. Real Google/Apple test accounts are used only if the developer supplies them (D-B14).
6. **No background reading.** The apps never read the clipboard, an email inbox or SMS. Codes arrive only by the user typing, the user pasting, or the operating system's own AutoFill suggestion that the user taps.

## Flow (all platforms)

```
Start ── Continue with Google ──► Clerk SSO (redirect / native) ──► complete ─────────────┐
      ── Continue with Apple  ──► Clerk SSO (redirect / native) ──► complete ─────────────┤
      ── email ─ Continue ──► signIn.create(identifier, signUpIfMissing) + emailCode.sendCode
                               └► Code screen ─ 6 digits ─► verifyCode (once)            │
                                    ├ complete ─────────────────────────────────────────┤
                                    ├ needs_second_factor / client trust ─► MFA screen ─┤ (never skipped)
                                    ├ transfer (no account) ─► signUp from transfer ────┤ (same code, no 2nd email)
                                    └ error ─► invalid / expired / too many ─► stay      │
finalize() ─► set active session ─► redirect: web `redirect_url` (same-origin only) or /ui-v2/editor (D-B8); mobile: My Projects
```

## Platform architecture

| Concern | Web (Next.js) | Mobile (Expo) |
|---|---|---|
| Screens | Replace prebuilt `<SignIn/>`/`<SignUp/>` in the existing routes with one custom `PasswordlessSignIn` component; `/sign-up` renders the same flow (sign-in-or-up). Route files, `AuthLayout` and middleware stay | Replace `src/auth.tsx` body; same pager-free single screen |
| Shared logic | **D-B2 approved:** new small platform-independent library `libs/auth-flow` (`type:core`; no React, DOM, React Native, storage or network code). It holds only the UI state machine (email → code → mfa → done; cooldown; generations; single-flight verify; error mapping) and calls an injected Clerk adapter. It never stores, creates or inspects tokens, sessions or codes; Clerk remains the only authority | same library |
| OTP input | One real `<input inputmode="numeric" autocomplete="one-time-code" maxlength=6>` drawn as six cells | One `TextInput` (`textContentType="oneTimeCode"`, `autoComplete="one-time-code"` / `"sms-otp"` on Android, `keyboardType="number-pad"`, `maxLength={6}`) drawn as six cells |
| Social | `signIn.sso({ strategy: 'oauth_google' \| 'oauth_apple', redirectUrl, redirectCallbackUrl })` + a `/sso-callback` public route | **Approved direction (D-B4):** iOS Apple native `useSignInWithApple` (`@clerk/expo/apple`); Google browser SSO `useSSO` (`expo-web-browser` + `expo-auth-session`) on iOS and Android; Android Apple browser `useSSO`. Native Google (`@clerk/expo-google-signin`) is an alternative, not proposed |
| Session | Clerk cookies (unchanged) | `expo-secure-store` token cache (unchanged) |
| Sign-out | Existing `UserButton` / `signOut()` | Existing `signOut()` |

## Account linking and duplicates (rev 3, developer amendments 75-5 … 75-7)

**Rule:** linking is done **only by Clerk**, through its supported verified-email and account-verification procedures (Clerk docs, "Account linking for OAuth"). ARCHLOOM has **no application-level account merging**: no code moves projects, memberships or external accounts between Clerk users, and no code calls a Clerk API to link or merge on a user's behalf. An unverified identity never gains access to an existing account without completing Clerk's verification.

| # | Case (Clerk existing account email × provider email) | Clerk behaviour (documented) | ARCHLOOM requirement |
|---|---|---|---|
| L1 | Existing account email **verified** × provider email **verified** (same address) | Links the provider to the existing user and signs in | Same `userId`; projects and roles unchanged (A13, A4) |
| L2 | Existing **verified** × provider email **unverified** | Starts a **verification challenge** (email code to the existing address); links only after it succeeds | The custom flow handles the non-`complete` status by showing the UI-22 code step for that address; it never finalizes before Clerk reports `complete`; cancelling leaves the existing user untouched and no session is created (A37) |
| L3 | Existing email **unverified** ("reserved" address) × provider email **verified** | Links, **signs out the account's existing sessions** and blocks password sign-in until a reset | Expected and accepted (Clerk security behaviour). The U4 audit counts users with an unverified primary email before Google is enabled; the matrix proves other devices are signed out and no project data changes (A38). No ARCHLOOM screen offers a password reset |
| L4 | Existing **unverified** × provider **unverified** | Asks the user to verify the address before linking; sessions and password unchanged | As L2 (code step); never finalized early (A38) |
| L5 | Provider email differs from every account, or the address cannot be verified | No link; continues as **sign-up**, separate user | New empty account; the existing user's projects are not visible to it (A18) |
| L6 | Apple "Hide My Email" (private relay) for a person who already has an account | No match → new user | **Apple stays OFF until this UX is approved (gate G-APPLE-UX):** the first screen after an Apple sign-up that created a new account with a relay address must say plainly that this is a **new, empty** Archloom account, that projects of another account are not missing, and offer "Sign in with your email instead" (signs out the new session, returns to start). No mock is approved for this yet; it is drawn and approved before Apple is enabled |
| L7 | Two Clerk users already exist for one person | Not merged | Reported by the U4 audit as counts; any resolution is manual, outside the app, and separately approved |

The instance's linking settings are read (not changed) in U2 and recorded; any change is a separately approved development-instance configuration change.

## Feature flags (default off where a provider is unavailable)

| Flag | Where read | Default | Effect |
|---|---|---|---|
| `NEXT_PUBLIC_AUTH_GOOGLE` | web build | `on` in development once the Clerk development instance has Google enabled (U2), else `off` | shows Continue with Google |
| `NEXT_PUBLIC_AUTH_APPLE` | web build | **`off`** | shows Continue with Apple; stays off until Apple credentials exist (D-B5) |
| `EXPO_PUBLIC_AUTH_GOOGLE` | mobile build | as web | |
| `EXPO_PUBLIC_AUTH_APPLE` | mobile build | **`off`** | iOS native Apple button; stays off until a membership, App ID capability and Clerk Apple credentials exist |

A flag only hides a button (S9). It never enables a strategy in Clerk; Clerk configuration is a separate, approved, development-instance change. With both providers off the start screen shows the email path only and keeps its layout.

## Password UI removal vs password credential retirement (rev 3, amendment 75-10)

These are **two different things** and are approved separately.

| | Password **UI** removal (in this feature, U1/U3/U4) | Password **credential** retirement (not in this feature) |
|---|---|---|
| What | No ARCHLOOM screen renders a password field, reset or "use password" link; Clerk instance setting **Password OFF** on the development instance after the verified transition | Stored password credentials stop being usable for every user |
| Effect | New sign-ups cannot set a password; ARCHLOOM never asks for one | Existing passwords no longer work anywhere |
| Stored credentials | **Kept.** Password OFF does **not** disable or delete existing users' passwords (Clerk) | Removed or disabled per user — irreversible for the user |
| Approval | Spec approval + per-unit approval | Its own spec and explicit approval later (proposal U6 below); **not proposed for execution now** |

**Authentication paths that remain after Password OFF** (each probed read-only with a password test identity on the development instance in U4 and recorded; none is changed by this feature):

| Path | Expected after Password OFF | Note |
|---|---|---|
| ARCHLOOM web and mobile screens | No password path (SEC1) | our code |
| Angular `/sign-in` (prebuilt, D-B7) | Follows instance config; expected not to offer password | verify (A-Angular row) |
| Clerk-hosted Account Portal pages | To be observed | Clerk-owned |
| Clerk Frontend API called directly with the publishable key (`password` strategy) | To be observed; may still accept an existing password | Clerk-owned; cannot be closed by UI removal |
| Prebuilt `UserProfile` / `UserButton` account pages (password section) | To be observed | prebuilt, stays (D-B1) |
| Backend API (secret key, server only) | Not a sign-in path for users | no use in ARCHLOOM |

**U6 — Password credential retirement (proposal only, separately approved):** (1) audit counts of `passwordEnabled` users; (2) confirm every such user has a verified email and has signed in passwordless at least once; (3) notify (copy approved separately); (4) per-user removal via the Clerk Backend API only after explicit approval, development instance first; (5) record; (6) rollback is impossible for removed credentials, so the step needs its own risk review. **Stored credentials are not removed by 03A.**

## Existing password users — safe transition (U4)

1. **Audit (read only, development instance first):** Backend API, `CLERK_SECRET_KEY` read in-process, never printed: count users with `passwordEnabled`, without a verified email, with MFA (`twoFactorEnabled`), with external accounts. Output counts only; no emails in reports.
2. **Precondition check:** every password user has a verified primary email (email code works for them). Users without one are listed for manual handling; nothing is disabled while any remain (Clerk refuses passwordless if password is a user's only way in).
3. **UI first:** U1/U3 ship; password users sign in with an email code to the same `userId` (no data move).
3a. **Verified transition per account:** an account counts as transitioned only after it has completed one email-code (or linked-provider) sign-in to the **same** `userId` and its projects and roles were checked (matrix rows A2–A4). The Owner/Editor/Viewer/Outsider development identities are transitioned and verified first; the canonical browser-auth script in `ai-workflow-rules.md` is switched to email code in the same unit (B9).
4. **Observation window** (D-B9, recommended 14 days in production; immediate in development).
5. **Strategy off (only after 2–3a hold for every password user):** Clerk dashboard (development instance) → Password off, Email verification code on for sign-up and sign-in, Google on (only if U2 was approved and accepted). **Apple is not enabled by U4** and stays OFF until independently approved (credentials, G-APPLE-UX, explicit approval). Per Clerk docs this stops new password sign-ups; **existing passwords still work against Clerk's own API/hosted pages** — acceptable because no ARCHLOOM screen offers them. Removing stored passwords per user is irreversible and **not** proposed.
6. **Rollback:** turn Password back on in the dashboard; no user data changed.
7. Development instance first; **production instance changes need separate explicit approval** (none are made by this feature's implementation units).

## MFA and verification

- A sign-in whose status is not `complete` (second factor, client trust) shows the MFA step (UI-22 `mfa`) using Clerk's factor methods; it is **never** finalized early.
- **Factor input formats come from Clerk, not from a fixed 6-digit assumption.** The email-code and authenticator (TOTP) steps use the six-cell field and auto-verify at the length Clerk's factor requires (6 today). **Backup codes use a plain single-line text field** that accepts Clerk's backup-code format (letters and digits, no cell split, no digit filter, no auto-verify; submitted with an explicit "Use backup code" action or Enter), with the length and character rules read from Clerk's factor/strategy (`backup_code`) at implementation and confirmed against the installed SDK types. Any other second-factor strategy Clerk offers (e.g. phone code, if ever enabled) uses its own required format or is shown as unsupported with the existing "finish on the web" fallback — never squeezed into six digits. The mobile "finish it on the web first" message is replaced by the real step if Clerk supports the factor on mobile; otherwise the message stays (no bypass).
- Sign-up requires a verified email (code) or a verified provider email. No unverified account becomes active.

## Configuration inventory (nothing changed without approval)

| Item | Where | Needed for | Who |
|---|---|---|---|
| Email verification code for sign-in and sign-up; Password off | Clerk dashboard → User & authentication | U1, U4 | developer (dev instance first) |
| Google OAuth: development instance can use Clerk shared credentials; production needs own Google Cloud OAuth client (web client ID + secret; iOS and Android client IDs for native) | Clerk dashboard → SSO connections; Google Cloud console | U2, U3 | developer |
| Apple: Apple Developer Program membership, App ID with Sign in with Apple capability, Services ID (web), Key ID + `.p8` key, Team ID, return URL from Clerk | Apple Developer portal; Clerk dashboard | U2, U3 | developer (paid Apple membership — D-B5) |
| Redirect / allowed origins: `http://localhost:3000`, `https://localhost:3443`, mobile scheme `archloom://` callback | Clerk dashboard → Paths / Native applications (allowlist) | U2, U3 | developer |
| iOS: `expo-apple-authentication` config plugin, `usesAppleSignIn: true`, bundle ID `dev.archloom.mobile` | `apps/mobile/app.json` | U3 | implementation, after approval |
| Native build: Expo **development build** (Expo Go cannot load the native Apple/Google modules or register the redirect scheme) | local `expo run:ios` / EAS (paid tier not required for local builds) | U3 | D-B4 |

## Dependencies (U3 only; **none installed**)

Versions are the ones Expo SDK 58 pins (`expo@58.1.3` `bundledNativeModules.json`, read with `npm pack` on 2026-12-17) and that satisfy `@clerk/expo@4.18.8` optional peer ranges (`npm view @clerk/expo@4.18.8 peerDependencies`). All are MIT-licensed Expo modules, installed with `npx expo install` into `apps/mobile` only (its own `package.json`/lockfile); the root lockfile does not change.

| Package | Exact version | Purpose | Compatibility | Alternatives | Unit / gate |
|---|---|---|---|---|---|
| `expo-web-browser` | `~58.1.0` (resolves 58.1.0) | Opens the system browser session (`ASWebAuthenticationSession` / Custom Tabs) for Clerk `useSSO` | Expo SDK 58 pin; `@clerk/expo` peer `>=12.5.0`; works in a development build (redirect scheme `archloom://`), not in Expo Go for the callback | Native Google module (below); Clerk hosted pages in a WebView (rejected: Google blocks embedded WebViews) | U3, Google (approved direction) |
| `expo-auth-session` | `~58.0.20` | Builds the redirect URI and completes the OAuth return for `useSSO` | Expo SDK 58 pin; `@clerk/expo` peer `>=5`; depends on `expo-linking ~58.0.0`, `expo-application ~58.0.0` (Expo will add `expo-linking ~58.0.17`, `expo-application ~58.1.2`) | same as above | U3, Google |
| `expo-apple-authentication` | `~58.0.3` | Native Sign in with Apple sheet; peer of `@clerk/expo/apple` `useSignInWithApple` | Expo SDK 58 pin; `@clerk/expo` peer `>=7.0.0`; iOS only; needs `usesAppleSignIn: true` and a development build | Browser `useSSO` with `oauth_apple` (no extra package beyond the two above, but App Store guideline 4.8 expects the native button on iOS) | U3, **only when Apple is enabled** (flag `off` until D-B5 credentials exist; may be deferred entirely) |
| `@clerk/expo-google-signin` | `1.1.2` (latest; peer `expo >=54 <59`) | Native Google sign-in for `useSignInWithGoogle` | Requires Google iOS/Android client IDs | Browser `useSSO` (approved) | **Not proposed** (listed only as the alternative) |

Transitive Expo pins added by `npx expo install`: `expo-linking ~58.0.17`, `expo-application ~58.1.2` (both Expo SDK 58, MIT). Web (`apps/next-app`) needs **no** new dependency: `@clerk/nextjs` 7.10.8 already exposes `signUpIfMissing` and the custom-flow API (checked in `@clerk/shared` types). `expo-crypto` (nonce) is already installed.

**Approval state (developer, 2026-12-17):** `expo-web-browser ~58.1.0`, `expo-auth-session ~58.0.20`, `expo-linking ~58.0.17` and `expo-application ~58.1.2` are **approved for U3 only**. `expo-apple-authentication` is **deferred** (Apple stays OFF until credentials and explicit approval exist). `@clerk/expo-google-signin` is not proposed.

**Pre-install gate (U3, before any install):** (1) re-run `npm view` for each package and the Expo SDK 58 pin check (`npx expo install --check`) and confirm the versions above and the `@clerk/expo@4.18.8` peer ranges still hold; (2) install into `apps/mobile` only on the U3 branch; (3) review the `apps/mobile/package-lock.json` diff (added packages, versions, integrity, no unexpected transitive native module) and confirm the root `package-lock.json` is unchanged; (4) record the review in the U3 report. A different version or an unexpected lockfile change stops the unit for a fresh approval.

## Architecture review checklist (`engineering-standards.md` §25)

| Question | Answer |
|---|---|
| Multi-instance | Clerk holds all auth state; our code is stateless UI |
| Ownership / source of truth | Clerk for identity; Project Service for roles by `userId` (unchanged) |
| Dependency failure | Clerk unreachable → visible retryable error; no local fallback login |
| Deadlines | Clerk SDK requests; UI shows "Still working…" after 10 s and allows retry; no infinite spinner |
| Duplicate side effects | Single-flight verify per code; resend disabled during cooldown and in-flight; Clerk rate limits respected |
| Concurrency | Two tabs: each verifies its own attempt; a completed session in one tab is picked up by Clerk's session sync |
| Cross-user access | Unchanged authorization; acceptance covers Owner/Editor/Viewer/Outsider (spec 04) |
| Stale data / authorization | Sign-out clears Clerk session; existing canvas-route key clearing (E9 follow-up) noted, not in scope |
| Unbounded resources | 6-digit input cap; email length cap 254; no retries in a loop |
| Cancellation | Leaving the code screen cancels nothing server-side; a late response for an abandoned attempt is ignored (attempt id) |
| Observability | Error codes logged without email, code, token or URL query |
| Backward compatibility | Same routes, same `userId`s, same tokens for services |
| Rollback | UI: revert PR; config: dashboard toggle back |
| Tests | spec 04 |

## Decisions requested

| ID | Question | Recommendation |
|---|---|---|
| D-B1 | Web: custom flow (UI-22 exact design, guaranteed no password UI, auto-verify) vs Clerk prebuilt `<SignIn/>` styled (less code; Clerk decides fields, may still show password to existing password users while their password exists) | **APPROVED in principle** 2026-12-17: custom flow, amending Feature 03's "reuse built-in UI" rule for these two screens only; `UserButton`/account pages stay prebuilt |
| D-B2 | Where the shared state machine lives | **APPROVED** 2026-12-17: `libs/auth-flow`, platform-independent; Clerk the sole authority |
| D-B3 | Feature ID and directory `03a-passwordless-authentication` | **APPROVED** 2026-12-17 |
| D-B4 | Mobile social | **APPROVED direction** 2026-12-17: native Apple on iOS, browser `useSSO` for Google (and Apple on Android); needs a development build |
| D-B5 | Apple Developer Program membership | **DECIDED** 2026-12-17: no purchase; Apple stays disabled behind `*_AUTH_APPLE=off`; email + Google proceed; Apple rows BLOCKED in the matrices |
| D-B6 | Automatic linking for verified emails (Clerk setting) and Apple private-relay handling | **APPROVED** 2026-12-17: Clerk-managed automatic linking only through its verified-email and account-verification procedures; no application-level merging; relay UX resolved before Apple (L6) |
| D-B7 | Angular `/sign-in` | **APPROVED** 2026-12-17: leave prebuilt; it inherits instance config |
| D-B8 | Post-sign-in landing on web | Keep current behaviour (`redirect_url` if same-origin, else current default) |
| D-B9 | Password observation window before Password off | Dev instance: immediately after U1 acceptance; production: 14 days + zero password-only users |
| D-B10 | SMS OTP | **Not** in scope: no phone collection, no paid SMS. Re-evaluate later as its own spec |
| D-B15 | Approve the dependency table above (`expo-web-browser ~58.1.0`, `expo-auth-session ~58.0.20` now; `expo-apple-authentication ~58.0.3` only when Apple is enabled) | **APPROVED** 2026-12-17 for U3 only: `expo-web-browser`, `expo-auth-session`, `expo-linking`, `expo-application` at the listed versions, after the pre-install gate; `expo-apple-authentication` deferred |
