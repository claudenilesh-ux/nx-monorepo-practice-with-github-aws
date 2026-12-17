# 03A.03 — OTP interaction and social sign-in (spec)

## Specification metadata

- Feature / unit: 03A.03 (behaviour for U1, U2, U3)
- Status: **APPROVED** (revision 4, 2026-12-17): specification approved by the developer after independent review, with the final corrections applied (overview §"Final corrections"). Approval covers the specification only; every execution unit (U1–U5) needs its own approval; no implementation, dependency install or Clerk configuration change before that
- Risk class: **STRICT**

## Email OTP — requirements

| ID | Requirement |
|---|---|
| O1 | Email is trimmed, lower-cased for display only, max 254 chars, basic shape check before any request; invalid shape shows "Enter a valid email address." without calling Clerk. |
| O2 | Continue creates the sign-in (sign-in-or-up) and sends the code exactly once per press; the button is disabled while in flight. |
| O3 | Code field accepts digits only; non-digits from paste are stripped; length capped at 6. |
| O4 | **Auto-verify:** when the field holds 6 digits, verify starts immediately. There is no Verify/Submit button. Enter/Return triggers the same path if not already running. |
| O5 | **Single flight:** one verify per distinct 6-digit value. While a verify is in flight the field is read-only and further triggers are ignored. A response for an attempt that is no longer current (user changed email, left the screen) is ignored. |
| O6 | Typing, backspace, deleting in the middle, selecting all and retyping, and pasting a full or partial code all work in the single input. Paste is user-initiated (`paste` event / OS paste); the app **never** reads the clipboard programmatically and requests no clipboard permission. |
| O7 | **AutoFill:** web `autocomplete="one-time-code"`; iOS `textContentType="oneTimeCode"` (suggests codes from Mail/Messages where the OS supports it); Android `autoComplete="one-time-code"` (and `"sms-otp"` only matters for SMS, out of scope). An AutoFill insert follows O4. No SMS Retriever, no email or SMS read permission. |
| O8 | Invalid code (`form_code_incorrect` or equivalent): clear, refocus, error text; attempts are counted by Clerk; after Clerk's limit (`too_many_requests` / verification failed) show "Too many attempts. Send a new code." with Send a new code. |
| O9 | Expired code (`verification_expired`): alert + Send a new code (new attempt id). |
| O10 | Resend: available after a 30 s cooldown (D-B11), shows a countdown, disabled in flight; never more than one send per press; Clerk rate-limit response shows "Please wait a moment before requesting another code." |
| O11 | Change email returns to Start with the email prefilled and the code cleared; the old attempt is abandoned (O5). |
| O12 | Network/Clerk unavailable: "We couldn't reach the sign-in service. Check your connection and try again." with retry; no silent loop. After 10 s in flight show "Still working…". |
| O13 | Status not `complete` → second-factor/trust step (spec 01 §MFA). Never finalize early. |
| O14 | **Unified sign-in and registration.** Web: `signIn.create({ identifier, signUpIfMissing: true })` (available in the installed `@clerk/shared`); a missing account continues as sign-up from the same verification (no second email) when Clerk returns the transfer, otherwise falls back to `signUp` with email code. Mobile: today `auth.tsx` only signs in (a new address fails); U3 adds the same sign-in-or-up path with the `@clerk/expo` 4.18.8 API (exact method confirmed against the installed types before code). The copy never reveals whether an account existed. Required sign-up fields beyond email: none (D-B12). |
| O15 | **Never log OTP values**, emails, tokens, Clerk URLs with `__clerk_db_jwt` or `redirect_url` query. Errors are logged by code only. No analytics event contains the code. Web: the code input has `autocomplete="one-time-code"` and is not persisted in any storage. |
| O16 | Development: `+clerk_test` identities and the documented test code only in the development instance; production code paths contain no test-code shortcut. |
| O17 | **No background access.** No `navigator.clipboard.readText`, `Clipboard.getString`/`expo-clipboard`, SMS Retriever / User Consent API, `READ_SMS`, Mail/Gmail access or polling for codes anywhere. Verified by code search and by the `app.json`/manifest permission diff (04 SEC5). |
| O18 | **Duplicate prevention across triggers:** AutoFill insert, paste, typing the 6th digit and Enter all go through one `verifyOnce(generation, code)`; a second call with the same generation and code while one is **in flight** returns the in-flight promise; two tabs/devices each verify their own attempt and Clerk rejects a reused code. |
| O19 | **Never permanently blocked:** the single-flight lock is released when a verify settles with any outcome. After a **network failure or timeout** the same code may be retried by the user (Retry, Enter, or re-entering the 6th digit) and is sent again exactly once per retry; a definitive Clerk answer (incorrect, expired, too many) clears the field instead. No outcome leaves the field read-only. |
| O23 | **Stale responses can never activate an abandoned session.** `finalize()`/`setActive` is called only when **all** hold at the moment the response is handled: the response's attempt id and generation equal the current ones, the screen is still the code/MFA step of that attempt, the user has not pressed Change email, Use another account, Back or Sign out, and Clerk reports the sign-in (or sign-up) `status === 'complete'` with a `createdSessionId`. Otherwise the response is discarded and **no session is set active**. If Clerk nevertheless created a session for an abandoned attempt (the user left after the request reached Clerk), the flow does not activate it; on the next start screen the client calls Clerk sign-out for any session that is not the active one the user chose (`signOut({ sessionId })`), so no abandoned session stays usable in that client. |
| O20 | **Resend generations:** each successful send increments a generation. Responses to a verify or send from an older generation are ignored (stale); the code field is cleared on a new generation; an older code typed after a resend is sent to Clerk, which rejects it, and shows the invalid state. Change email starts a new attempt (generation reset). |
| O21 | **Background and resume (mobile; also hidden web tabs):** if the app is backgrounded with a verify in flight, on resume the flow first reads the current sign-in state from Clerk (`signIn.status`): `complete` → finalize once; still needing the code → keep the entered code and allow one retry (O19); unknown/expired → show the expired state. It never re-sends the same code automatically on resume. The resend countdown is computed from timestamps, so it is correct after resume. |
| O22 | **Account switching:** sign-out clears, before the next sign-in screen renders, every in-memory cache and every device/browser cache keyed to the previous user (project list, project metadata, canvas, chat, tutor state, drafts index in memory). Device drafts stay on the device but are keyed by `userId` and are offered **only** to that user; a different user signing in on the same device never sees another account's project names, drafts, chat or cached canvas, even for one frame or offline. |

## Social sign-in — requirements

| ID | Requirement |
|---|---|
| S1 | Google and Apple use Clerk SSO strategies `oauth_google` / `oauth_apple` only. |
| S2 | Web: full-page redirect (`signIn.sso`), public callback route (`/sso-callback`, added to the middleware's public matcher), then finalize and land per D-B8. `redirect_url` must be same-origin; anything else is dropped. |
| S3 | Mobile: per D-B4. Native Apple on iOS (`useSignInWithApple`, nonce handled by Clerk/`expo-crypto`), Google and Android Apple via `useSSO` with redirect `archloom://sso-callback` registered as an allowed native redirect in Clerk. |
| S4 | First-time user: account created with the provider's verified email; lands like any new user (empty project list). |
| S5 | Returning user, same verified email as an existing email-code/password account: signs into the **same** `userId` only through Clerk's linking procedure (spec 01 §Linking L1–L4), including any verification challenge Clerk raises. Verified with a test identity that owns a project: the project and role are still there. |
| S6 | Cancellation (user closes the sheet/window; Apple `ERR_REQUEST_CANCELED`, Google `SIGN_IN_CANCELLED`, or `createdSessionId` null): no error toast; the start screen stays; a quiet note "Sign-in cancelled." is acceptable. |
| S7 | Provider error / denied consent / misconfiguration: start screen alert naming the provider; email remains available. |
| S8 | Apple private relay email on a **new** account: account is created (Clerk behaviour); the approved L6 screen makes clear it is a new, empty account and offers "Sign in with your email instead". Apple stays OFF until L6 is approved (G-APPLE-UX). |
| S9 | A provider disabled by flag or missing credentials (e.g. D-B5) hides its button; the layout stays balanced. |
| S10 | Deep links: only the registered scheme and Clerk's callback are accepted; unknown deep links open the app's normal start. |
| S11 | **Linking security:** linking happens only inside Clerk's documented procedures (spec 01 L1–L5); an unverified provider email never links without Clerk's verification challenge succeeding, and never takes over an account; reserved (unverified) existing addresses follow L3/L4. No application-level merging exists. Tested: (a) same verified email → same `userId`; (b) provider email different from every account → new user, existing user unchanged; (c) Apple private relay for a person with an email account → new user + the approved L6 "new, empty account" screen, no merge, no access to the first user's projects (BLOCKED while Apple is OFF); (d) the Clerk user count changes only in (b) and (c). |
| S12 | **Apple flagged off (D-B5):** no Apple button, no `oauth_apple` call, no Apple module loaded on any platform; the matrices mark Apple rows BLOCKED, not FAIL. |

## States (UI-22 IDs)

`email`, `code`, `autofill`, `verifying`, `invalid`, `expired`, `cooldown`, `social-error`, `mfa` — each has a mock.

## Out of scope

SMS OTP, magic links, passkeys, phone numbers, enterprise SSO, account settings linking UI, Angular custom UI.

## Decisions requested (additional)

| ID | Question | Recommendation |
|---|---|---|
| D-B11 | Resend cooldown | **APPROVED** 2026-12-17: 30 s |
| D-B12 | Extra sign-up fields (name) | **APPROVED** 2026-12-17: none at sign-up |
