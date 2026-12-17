# Feature 03A — Passwordless authentication V2 (overview)

## Specification metadata

- Feature ID: **03A** (inserted after Feature 03 Clerk authentication, per the lowercase-suffix rule in `feature-specs/README.md`)
- Numbered feature directory: `03a-passwordless-authentication` (requested as `passwordless-authentication/`; renamed to carry the feature prefix)
- Execution sequence: `01-authentication-architecture.spec.md` → `02-web-mobile-login-ui.spec.md` → `03-otp-and-social-signin.spec.md` → `04-security-and-acceptance.spec.md`
- Base: `dev` **`d02cabd`** (PR #72 mobile and PR #73 merged; developer-verified). First draft at `e1cfa92`; the audit below was repeated at `d02cabd` (mobile auth code is now on `dev`: `apps/mobile/src/auth.tsx`).
- Spec branch: `docs/03a-passwordless-authentication-spec` → documentation PR to `dev` (spec, UI-22 contract, preview source, 42 mocks, indexes, tracker). Implementation branches later, each approved: `feature/03a-u1-web-email-otp`, `feature/03a-u2-web-social`, `feature/03a-u3-mobile-passwordless`, `feature/03a-u4-password-transition`
- Status: **APPROVED** (revision 4, 2026-12-17): specification approved by the developer after independent review; review amendments and final corrections applied (§"Review amendments", §"Final corrections"). UI-22 V01 r2 approved as the functional authentication design baseline (artistic direction, motion and tactile experience belong to the future Experience Design V3 feature). Every execution unit U1–U5 needs its own approval; no implementation, Clerk configuration change, dependency installation, native build, paid membership or SMS before that. Apple stays OFF until independently approved.
- Risk class: **STRICT** (authentication; `engineering-standards.md` §24)
- UI: **UI-22 V01** (`ui-design/contracts/UI-22.md`), DRAFT
- Amends on approval: Feature 03 rule "reuse Clerk's built-in authentication UI" for the sign-in/sign-up screens only (D-B1); `ai-workflow-rules.md` "Automated Browser Authentication" script (the password branch becomes dead once passwords are gone; updated in unit 04).

## Objective

One premium, minimal sign-in for ARCHLOOM web, iOS and Android with three methods: **email + verification code** (primary), **Continue with Google**, **Continue with Apple**. No password field anywhere. Existing accounts, user IDs, project ownership, roles and sessions are preserved; password users move over safely before the password strategy is turned off.

## Final corrections (developer, 2026-12-17, applied in revision 4)

| # | Correction | Applied in |
|---|---|---|
| F-1 | U4 no longer enables Apple; Apple stays OFF until independently approved | 01 §Transition step 5 |
| F-2 | MFA backup codes use Clerk's required format, not a six-digit assumption | 01 §MFA, 02 Second factor row, 04 A39 |
| F-3 | Stale verification responses can never activate an abandoned session | 03 O23, 04 A40 |
| F-4 | Account-linking tests BLOCKED wherever suitable test identities or supported verification mechanisms are unavailable | 04 matrix note (A13, A17, A18, A37, A38) |

## Review amendments (developer, 2026-12-17) and where each is applied

| # | Amendment | Applied in |
|---|---|---|
| 75-1 | D-B2 approved: `libs/auth-flow`, platform-independent; Clerk sole authority | 01 Principle 1, §Platform, §Decisions |
| 75-2 | D-B3, D-B7, D-B11, D-B12 approved | 01, 03 §Decisions |
| 75-3 | `expo-web-browser`, `expo-auth-session`, `expo-linking`, `expo-application` approved for U3 only; reconfirm and review lockfile before install | 01 §Dependencies pre-install gate |
| 75-4 | `expo-apple-authentication` deferred; Apple OFF until credentials and explicit approval | 01 §Dependencies, §Feature flags |
| 75-5 | Clerk-managed automatic linking only; no application-level merging | 01 §Linking rule, 04 SEC12 |
| 75-6 | Linking covers Clerk verification challenges and reserved-email cases; unverified identity never gains access | 01 L2–L5, 03 S11, 04 A37–A38 |
| 75-7 | Apple private relay must not suggest projects disappeared; resolve UX before Apple | 01 L6 (gate G-APPLE-UX), 03 S8 |
| 75-8 | One dedicated MFA development identity during the testing unit | 04 D-B13 |
| 75-9 | Dedicated Google/Apple test accounts only; never personal credentials | 04 D-B14 |
| 75-10 | Separate password UI removal from credential retirement; document remaining paths; propose retirement separately; keep stored credentials | 01 §"Password UI removal vs credential retirement", U4/U6, 04 SEC13 |
| 75-11 | Retries after network failure, resend generations, stale responses, background/resume; no permanent block | 03 O18–O21, 04 A31–A35 |
| 75-12 | Account switching never exposes the previous account's cached projects | 03 O22, 04 SEC11, A36 |
| UI-22 | Google-only, email-only and mobile MFA mocks; no Verify button; AutoFill/manual/paste; small screens, a11y, long emails, contrast; legal links only with valid destinations | `ui-design/contracts/UI-22.md` r2 (rows 08–14, rules 10–14, contrast table) |

## Developer requirements (2026-12-17) and where each is specified

| Requirement | Where |
|---|---|
| Email address, then email OTP | 01 §Flow, 03 O1–O2 |
| Unified sign-in and registration where supported | 01 §Flow (`signUpIfMissing` / transfer), 03 O14 |
| Complete OTP verifies automatically, no Verify button | 03 O4, UI-22 rule 7 |
| OS OTP AutoFill, manual typing, user-initiated paste | 03 O6–O7 |
| Never read clipboard, email inbox or SMS in the background | 03 O6–O7, O17; 04 SEC5 |
| Prevent duplicate verification requests | 03 O5; 04 SEC7 |
| Incorrect and expired codes, resend cooldown, network errors, MFA | 03 O8–O13 |
| Google and Apple through Clerk | 01 §Platform, 03 S1–S10 |
| Remove password fields and password login after a verified account transition | 01 §Transition (U4), 04 SEC1, B4 |
| Preserve Clerk user IDs, project ownership, permissions, saved data | 01 Principle 2, §Linking; 04 matrices rows 3–4, 18 |
| Social account-linking security, Apple private relay | 01 §Linking, 03 S5, S8, S11 |
| Existing session security and authorization boundaries | 04 SEC2, SEC8, SEC10 |
| Dependencies listed for approval before install | 01 §Dependencies |
| Apple unavailable → disabled behind a flag | 01 §Feature flags, 03 S9 |
| No membership purchase, production Clerk change, paid SMS or unauthorized external calls | 01 Principle 5, §Configuration; 04 SEC9 |
| Web, iOS, Android acceptance matrices | 04 §Acceptance matrices |
| Android acceptance BLOCKED until an environment exists | 04 Android matrix |

## Current state (re-audited at `d02cabd`, 2026-12-17)

| Surface | SDK (installed) | Sign-in today |
|---|---|---|
| Next.js `apps/next-app` | `@clerk/nextjs` 7.10.8, `@clerk/ui` 1.45.0, `@clerk/shared` 4.49.0, Next 16.4.6 | Prebuilt `<SignIn/>` / `<SignUp/>` in `AuthLayout` (`sign-in/[[...sign-in]]`, `sign-up/[[...sign-up]]`), `clerkMiddleware` protects everything except `/sign-in(.*)`, `/sign-up(.*)` (`src/proxy.ts`). Methods follow the Clerk instance: email code **and password** (the Owner test identity has a password; the canonical browser script handles "Enter your password") |
| Angular `apps/angular-app` | `@clerk/clerk-js` 6.47.0, `@clerk/ui` | `mountSignIn` on `/sign-in` |
| Express services | `@clerk/express` 2.1.98, `@clerk/backend` 3.33.0 | Bearer verification only; method-agnostic, unchanged by this feature |
| Mobile `apps/mobile` (merged in `d02cabd`) | `@clerk/expo` 4.18.8 (peer range `expo >=54 <59`), Expo `~58.1.3`, RN 0.88.2, `expo-secure-store` token cache, `expo-crypto`, scheme `archloom`, bundle/package `dev.archloom.mobile`, plugins `expo-secure-store`, `@clerk/expo` | Custom email-code flow (`src/auth.tsx`): `signIn.emailCode.sendCode({ emailAddress })` — **sign-in only, no sign-up** (a new address cannot register on mobile today); **Verify button**; `textContentType="oneTimeCode"`; an incomplete status shows "finish it on the web first"; no OAuth (spec 07 decision A6); Expo Go for M2 acceptance. UI is UI-21 V01 screen 01 |
| Clerk instances | — | Development instance only: every local key is `pk_test_`/`sk_test_` (prefix checked, values not read out). No production Clerk key or deployment configuration exists in the repository |

## Units

| Unit | Scope | Depends on | Platforms |
|---|---|---|---|
| U1 | Web email OTP sign-in-or-up custom flow + UI-22 web; no password UI | Specs 01–03 approved, UI-22 approved | Next.js |
| U2 | Web Google + Apple (redirect SSO, callback route, linking, errors) | U1; provider credentials on the **development** instance | Next.js |
| U3 | Mobile: UI-22 mobile, unified sign-in-or-up, auto-verify OTP, browser Google SSO; native Apple on iOS only later, behind its flag (OFF) and after independent approval | PR #72 merged (done, `d02cabd`); dependency approval (01 §Dependencies); development build | iOS (Android BLOCKED: no Android SDK/emulator on this Mac) |
| U4 | Password **UI** removal: password-user audit, verified per-account transition, then Password OFF on the development instance only; remaining paths probed and recorded; stored credentials **kept** | U1 (+U3 if mobile users exist) | Clerk config |
| U6 | Password **credential** retirement — proposal only, own spec and explicit approval; not part of 03A execution | U4 + separate approval | Clerk Backend API |
| U5 | Acceptance (spec 04): roles, sessions, a11y, light/dark, platforms | U1–U4 | all |

Angular: its `/sign-in` keeps the prebuilt component (D-B7); with passwords off at the instance it simply stops offering them.

## Proposed progress tracker entry (added to `progress-tracker.md` §2 in this documentation PR)

| ID | Feature | Status | Remaining work / result |
|---|---|---|---|
| 03A | Passwordless authentication V2 (email code, Google, Apple; web, iOS, Android) | SPEC APPROVED 2026-12-17 (rev 4); UI-22 V01 r2 APPROVED as functional baseline; no unit approved yet | Spec `feature-specs/03a-passwordless-authentication/`; STRICT; U1–U5 each need approval; dependencies listed for approval, none installed; Clerk configuration and provider credentials need separate approval (development instance only); Apple behind a flag, off; Android acceptance BLOCKED (no Android SDK) |

## Decisions requested

D-B1 … D-B10 and D-B15 in `01-authentication-architecture.spec.md`, D-B11 … D-B12 in `03-otp-and-social-signin.spec.md`, D-B13 … D-B14 in `04-security-and-acceptance.spec.md`. Decided 2026-12-17: D-B1 (custom flow, in principle), D-B2, D-B3, D-B4 (direction), D-B5 (Apple OFF, no purchase), D-B6 (Clerk-managed linking only), D-B7, D-B10 (no SMS), D-B11, D-B12, D-B13, D-B14, D-B15 (U3 dependencies; Apple module deferred). Open: D-B8, D-B9, G-APPLE-UX (relay screen mock before Apple).
