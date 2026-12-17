# 03A.03 — OTP interaction and social sign-in (spec)

## Specification metadata

- Feature / unit: 03A.03 (behaviour for U1, U2, U3)
- Status: **DRAFT** (revised 2026-12-17)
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
| O18 | **Duplicate prevention across triggers:** AutoFill insert, paste, typing the 6th digit and Enter all go through one `verifyOnce(attemptId, code)`; a second call with the same attempt and code returns the in-flight promise; two tabs/devices each verify their own attempt and Clerk rejects a reused code. |

## Social sign-in — requirements

| ID | Requirement |
|---|---|
| S1 | Google and Apple use Clerk SSO strategies `oauth_google` / `oauth_apple` only. |
| S2 | Web: full-page redirect (`signIn.sso`), public callback route (`/sso-callback`, added to the middleware's public matcher), then finalize and land per D-B8. `redirect_url` must be same-origin; anything else is dropped. |
| S3 | Mobile: per D-B4. Native Apple on iOS (`useSignInWithApple`, nonce handled by Clerk/`expo-crypto`), Google and Android Apple via `useSSO` with redirect `archloom://sso-callback` registered as an allowed native redirect in Clerk. |
| S4 | First-time user: account created with the provider's verified email; lands like any new user (empty project list). |
| S5 | Returning user, same verified email as an existing email-code/password account: signs into the **same** `userId` (spec 01 §Linking). Verified with a test identity that owns a project: the project and role are still there. |
| S6 | Cancellation (user closes the sheet/window; Apple `ERR_REQUEST_CANCELED`, Google `SIGN_IN_CANCELLED`, or `createdSessionId` null): no error toast; the start screen stays; a quiet note "Sign-in cancelled." is acceptable. |
| S7 | Provider error / denied consent / misconfiguration: start screen alert naming the provider; email remains available. |
| S8 | Apple private relay email on a **new** account: account is created (Clerk behaviour) and the relay hint is shown once (spec 01 §Linking). |
| S9 | A provider disabled by flag or missing credentials (e.g. D-B5) hides its button; the layout stays balanced. |
| S10 | Deep links: only the registered scheme and Clerk's callback are accepted; unknown deep links open the app's normal start. |
| S11 | **Linking security:** an external account is linked to an existing user only when the provider returns a **verified** email equal to that user's verified email (Clerk automatic linking, D-B6); an unverified provider email never links and never takes over an account. Tested: (a) same verified email → same `userId`; (b) provider email different from every account → new user, existing user unchanged; (c) Apple private relay for a person with an email account → new user + relay hint, no merge, no access to the first user's projects; (d) the Clerk user count changes only in (b) and (c). |
| S12 | **Apple flagged off (D-B5):** no Apple button, no `oauth_apple` call, no Apple module loaded on any platform; the matrices mark Apple rows BLOCKED, not FAIL. |

## States (UI-22 IDs)

`email`, `code`, `autofill`, `verifying`, `invalid`, `expired`, `cooldown`, `social-error`, `mfa` — each has a mock.

## Out of scope

SMS OTP, magic links, passkeys, phone numbers, enterprise SSO, account settings linking UI, Angular custom UI.

## Decisions requested (additional)

| ID | Question | Recommendation |
|---|---|---|
| D-B11 | Resend cooldown | 30 s (Clerk also rate-limits server-side) |
| D-B12 | Extra sign-up fields (name) | None at sign-up; name comes from the provider or is set later in the profile |
