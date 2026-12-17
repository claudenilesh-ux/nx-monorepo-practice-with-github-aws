# 03A.01 — Authentication architecture (spec)

## Specification metadata

- Feature / unit: 03A.01 (architecture; governs U1–U5)
- Base: `dev` `d02cabd` (mobile merged)
- Status: **DRAFT** (revised 2026-12-17); approved in principle; final review pending
- Risk class: **STRICT**

## Objective

Define how ARCHLOOM authenticates with email code, Google and Apple on Clerk, on web and mobile, using only Clerk-supported flows of the installed SDK lines, and how existing password users move over without losing their account.

## Principles

1. **Clerk stays the identity provider.** No custom token, no session storage of our own, no bypass of Clerk middleware or `auth.protect()`. Express services keep verifying Clerk session tokens exactly as today.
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
| Shared logic | A small platform-free state machine (email → code → mfa → done; cooldown; single-flight verify; error mapping) in **one** place both apps import (D-B2) | same module |
| OTP input | One real `<input inputmode="numeric" autocomplete="one-time-code" maxlength=6>` drawn as six cells | One `TextInput` (`textContentType="oneTimeCode"`, `autoComplete="one-time-code"` / `"sms-otp"` on Android, `keyboardType="number-pad"`, `maxLength={6}`) drawn as six cells |
| Social | `signIn.sso({ strategy: 'oauth_google' \| 'oauth_apple', redirectUrl, redirectCallbackUrl })` + a `/sso-callback` public route | **Approved direction (D-B4):** iOS Apple native `useSignInWithApple` (`@clerk/expo/apple`); Google browser SSO `useSSO` (`expo-web-browser` + `expo-auth-session`) on iOS and Android; Android Apple browser `useSSO`. Native Google (`@clerk/expo-google-signin`) is an alternative, not proposed |
| Session | Clerk cookies (unchanged) | `expo-secure-store` token cache (unchanged) |
| Sign-out | Existing `UserButton` / `signOut()` | Existing `signOut()` |

## Account linking and duplicates

| Case | Expected | Mechanism |
|---|---|---|
| Existing email-code/password user signs in with Google using the **same verified email** | Same `userId`, Google added as external account | Clerk automatic account linking for verified emails (instance setting confirmed in U2, D-B6) |
| Same, with Apple sharing the real email | Same `userId` | same |
| Apple "Hide My Email" (private relay `…@privaterelay.appleid.com`) for a person who already has an account | Clerk cannot match → would create a **new** user | Detect on first Apple sign-up (`signUp` status with relay email): show "Already have an Archloom account? Sign in with your email first, then link Apple in Account settings." Linking from the account page (`user.createExternalAccount`) is **out of scope** for V2 unless approved (D-B6) |
| New person, any method | New user | sign-up via transfer |
| Two Clerk users for one person already exist | Not merged automatically | Reported by the U4 audit; manual resolution only with approval |

## Feature flags (default off where a provider is unavailable)

| Flag | Where read | Default | Effect |
|---|---|---|---|
| `NEXT_PUBLIC_AUTH_GOOGLE` | web build | `on` in development once the Clerk development instance has Google enabled (U2), else `off` | shows Continue with Google |
| `NEXT_PUBLIC_AUTH_APPLE` | web build | **`off`** | shows Continue with Apple; stays off until Apple credentials exist (D-B5) |
| `EXPO_PUBLIC_AUTH_GOOGLE` | mobile build | as web | |
| `EXPO_PUBLIC_AUTH_APPLE` | mobile build | **`off`** | iOS native Apple button; stays off until a membership, App ID capability and Clerk Apple credentials exist |

A flag only hides a button (S9). It never enables a strategy in Clerk; Clerk configuration is a separate, approved, development-instance change. With both providers off the start screen shows the email path only and keeps its layout.

## Existing password users — safe transition (U4)

1. **Audit (read only, development instance first):** Backend API, `CLERK_SECRET_KEY` read in-process, never printed: count users with `passwordEnabled`, without a verified email, with MFA (`twoFactorEnabled`), with external accounts. Output counts only; no emails in reports.
2. **Precondition check:** every password user has a verified primary email (email code works for them). Users without one are listed for manual handling; nothing is disabled while any remain (Clerk refuses passwordless if password is a user's only way in).
3. **UI first:** U1/U3 ship; password users sign in with an email code to the same `userId` (no data move).
3a. **Verified transition per account:** an account counts as transitioned only after it has completed one email-code (or linked-provider) sign-in to the **same** `userId` and its projects and roles were checked (matrix rows A2–A4). The Owner/Editor/Viewer/Outsider development identities are transitioned and verified first; the canonical browser-auth script in `ai-workflow-rules.md` is switched to email code in the same unit (B9).
4. **Observation window** (D-B9, recommended 14 days in production; immediate in development).
5. **Strategy off (only after 2–3a hold for every password user):** Clerk dashboard (development instance) → Password off, Email verification code on for sign-up and sign-in, Google and Apple on. Per Clerk docs this stops new password sign-ups; **existing passwords still work against Clerk's own API/hosted pages** — acceptable because no ARCHLOOM screen offers them. Removing stored passwords per user is irreversible and **not** proposed.
6. **Rollback:** turn Password back on in the dashboard; no user data changed.
7. Development instance first; **production instance changes need separate explicit approval** (none are made by this feature's implementation units).

## MFA and verification

- A sign-in whose status is not `complete` (second factor, client trust) shows the MFA step (UI-22 `mfa`) using Clerk's factor methods; it is **never** finalized early. The mobile "finish it on the web first" message is replaced by the real step if Clerk supports the factor on mobile; otherwise the message stays (no bypass).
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

## Dependencies (proposed for approval; **none installed**)

Versions are the ones Expo SDK 58 pins (`expo@58.1.3` `bundledNativeModules.json`, read with `npm pack` on 2026-12-17) and that satisfy `@clerk/expo@4.18.8` optional peer ranges (`npm view @clerk/expo@4.18.8 peerDependencies`). All are MIT-licensed Expo modules, installed with `npx expo install` into `apps/mobile` only (its own `package.json`/lockfile); the root lockfile does not change.

| Package | Exact version | Purpose | Compatibility | Alternatives | Unit / gate |
|---|---|---|---|---|---|
| `expo-web-browser` | `~58.1.0` (resolves 58.1.0) | Opens the system browser session (`ASWebAuthenticationSession` / Custom Tabs) for Clerk `useSSO` | Expo SDK 58 pin; `@clerk/expo` peer `>=12.5.0`; works in a development build (redirect scheme `archloom://`), not in Expo Go for the callback | Native Google module (below); Clerk hosted pages in a WebView (rejected: Google blocks embedded WebViews) | U3, Google (approved direction) |
| `expo-auth-session` | `~58.0.20` | Builds the redirect URI and completes the OAuth return for `useSSO` | Expo SDK 58 pin; `@clerk/expo` peer `>=5`; depends on `expo-linking ~58.0.0`, `expo-application ~58.0.0` (Expo will add `expo-linking ~58.0.17`, `expo-application ~58.1.2`) | same as above | U3, Google |
| `expo-apple-authentication` | `~58.0.3` | Native Sign in with Apple sheet; peer of `@clerk/expo/apple` `useSignInWithApple` | Expo SDK 58 pin; `@clerk/expo` peer `>=7.0.0`; iOS only; needs `usesAppleSignIn: true` and a development build | Browser `useSSO` with `oauth_apple` (no extra package beyond the two above, but App Store guideline 4.8 expects the native button on iOS) | U3, **only when Apple is enabled** (flag `off` until D-B5 credentials exist; may be deferred entirely) |
| `@clerk/expo-google-signin` | `1.1.2` (latest; peer `expo >=54 <59`) | Native Google sign-in for `useSignInWithGoogle` | Requires Google iOS/Android client IDs | Browser `useSSO` (approved) | **Not proposed** (listed only as the alternative) |

Transitive Expo pins added by `npx expo install`: `expo-linking ~58.0.17`, `expo-application ~58.1.2` (both Expo SDK 58, MIT). Web (`apps/next-app`) needs **no** new dependency: `@clerk/nextjs` 7.10.8 already exposes `signUpIfMissing` and the custom-flow API (checked in `@clerk/shared` types). `expo-crypto` (nonce) is already installed.

Before installing, U3 re-runs `npx expo install --check` and `npm view` for each package and records the resolved versions; a different version needs a fresh approval.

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
| D-B2 | Where the shared state machine lives | A new small platform-free lib `libs/auth-flow` (`type:core`, no React/DOM) used by web and mobile; alternative: copy in each app (two copies of security-sensitive logic) |
| D-B3 | Feature ID and directory `03a-passwordless-authentication` | Approve |
| D-B4 | Mobile social | **APPROVED direction** 2026-12-17: native Apple on iOS, browser `useSSO` for Google (and Apple on Android); needs a development build |
| D-B5 | Apple Developer Program membership | **DECIDED** 2026-12-17: no purchase; Apple stays disabled behind `*_AUTH_APPLE=off`; email + Google proceed; Apple rows BLOCKED in the matrices |
| D-B6 | Automatic linking for verified emails (Clerk setting) and Apple private-relay handling | Keep automatic linking on; show the relay hint; defer in-app "link account" UI |
| D-B7 | Angular `/sign-in` | Leave prebuilt; it inherits instance config |
| D-B8 | Post-sign-in landing on web | Keep current behaviour (`redirect_url` if same-origin, else current default) |
| D-B9 | Password observation window before Password off | Dev instance: immediately after U1 acceptance; production: 14 days + zero password-only users |
| D-B10 | SMS OTP | **Not** in scope: no phone collection, no paid SMS. Re-evaluate later as its own spec |
| D-B15 | Approve the dependency table above (`expo-web-browser ~58.1.0`, `expo-auth-session ~58.0.20` now; `expo-apple-authentication ~58.0.3` only when Apple is enabled) | Approve the first two for U3; defer the Apple module |
