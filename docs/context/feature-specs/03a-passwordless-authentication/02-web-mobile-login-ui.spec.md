# 03A.02 — Web and mobile login UI (spec)

## Specification metadata

- Feature / unit: 03A.02 (UI contract for U1 web, U3 mobile)
- Mock: **UI-22 V01** — contract `ui-design/contracts/UI-22.md`, source `ui-design/previews/UI-22-V01-passwordless-auth.html`, 42 rendered PNGs (r2) in `ui-design/mocks/UI-22-V01-*.png`
- Status: **APPROVED** (revision 4, 2026-12-17): specification approved by the developer after independent review, with the final corrections applied (overview §"Final corrections"). Approval covers the specification only; every execution unit (U1–U5) needs its own approval; no implementation, dependency install or Clerk configuration change before that. UI-22 V01 r2 approved as the functional authentication design baseline
- Risk class: STRICT (part of authentication)

## Objective

One visual language for sign-in on web, iOS and Android: a calm card, two provider buttons, one email field, one action. Web uses the approved V2 tokens; mobile extends the React Native app's own look (UI-21 V01 screen 01), not a redesign.

## Reconciliation with UI-21 (mobile app, merged in `d02cabd`)

UI-21 V01 screen 01 (`mocks/UI-21-V01-01-sign-in.png`, source `apps/mobile/src/auth.tsx`) is the current mobile sign-in and the **baseline** UI-22 extends. UI-22 keeps UI-21's look and changes only what the 03A requirements force:

| Aspect | UI-21 V01 screen 01 (today) | UI-22 V01 mobile | Why |
|---|---|---|---|
| Palette, card, radius, controls | `theme.ts` base `#f4f5f8`, white card radius 24, navy `C.inverse` action radius 14, inputs radius 12, `themed()` light/dark | **Unchanged** | UI-21 rule 7: no new tokens |
| Title | "Sign in to Archloom" | "Welcome to Archloom" + subtitle "Sign in or create an account. No password needed." | Unified sign-in and registration |
| Providers | none | Continue with Apple (iOS first; flag, off), Continue with Google, "or" divider | 03A social; Apple hidden while flagged off |
| Email step | label "Email", button "Send code" | label "Email address", button "Continue" | One wording on web and mobile |
| Code step | one plain input, **Verify** button, "Use another email" | six-cell field over one input, **no Verify button** (auto-verify), live status line, "Resend code" with cooldown, "Change email" | Auto-verify, duplicate prevention, resend cooldown |
| Errors | Clerk's raw message; incomplete status says "finish it on the web first" | Mapped copy (UI-22 contract); MFA step shown in-app where Clerk supports the factor | Error and MFA handling |
| Expo Go tools button | visible in the UI-21 capture | not part of the design | Expo Go artefact (UI-21 note) |

On approval of UI-22, UI-21 V01 screen 01 is **superseded** for the sign-in screen only; UI-21 screens 02–07 and V02 Studio are unaffected. `contracts/UI-21.md` carries a pointer to UI-22 (added in this PR). Until U3 is implemented and accepted, the app keeps the UI-21 screen.

## Screens

| Screen | Content (top to bottom) | Primary action |
|---|---|---|
| Start | Brand (mark + "Archloom"), title "Welcome to Archloom", subtitle "Sign in or create an account. No password needed.", Continue with Google, Continue with Apple, "or" divider, Email address field, Continue, legal line | Continue (email) |
| Code | Brand, "Check your email", "We sent a 6-digit code to **address**.", six-cell code field, live status line, "Didn't get it? Resend code" (cooldown "Resend in 0:24"), "Change email" | none (auto-verify) |
| Verifying | Code screen, cells dimmed, status "Verifying…" with spinner, input read-only | — |
| Invalid | Cells in error colour, status "That code is incorrect. Check the latest email and try again.", input cleared and refocused | — |
| Expired | Alert "This code has expired.", button "Send a new code" | Send a new code |
| Provider error / cancel | Start screen with an alert naming what happened ("Google sign-in didn't finish…", "Apple sign-in was cancelled…") | — |
| Second factor | "One more step", authenticator code field (same component, length from Clerk's factor), "Use a backup code" (switches to a plain text field in Clerk's backup-code format with a "Use backup code" action), "Use another account" | none for TOTP (auto-verify); explicit action for backup code |

Order of provider buttons: web Google then Apple; iOS Apple first (Apple HIG), Android Google first.

## Web rules (Next.js)

- Tokens only from `libs/design-tokens` V2 (`--bg-base`, `--bg-surface`, `--accent-primary`, `--text-on-accent`, `--text-primary`, `--text-muted`, `--border-default`, `--control-border`, `--focus-ring`, `--state-error`, radii `--radius-md/lg/xl`, `--font-sans` Plus Jakarta Sans). No new global tokens. Provider brand colours (Apple black/white, Google white + logo) are provider assets, not tokens.
- Card max width 400 px, centred; ≤ 767 px: no card chrome, full-width content, 16 px side padding, starts at the top (keyboard-safe).
- Reuse `AuthLayout` (brand + card) and existing Lit `uic-button`/`uic-input` where they meet the contract; the code field is a new small component inside the auth folder (no new shared UIC unless approved).
- Light/dark follow the existing `data-theme` mechanism (`ui-v2/theme.tsx` cookie); the auth pages read the same theme as the workspace.

## Mobile rules (React Native)

- Colours from `apps/mobile/src/theme.ts` (`C.base`, `C.surface`, `C.text`, `C.muted`, `C.border`, `C.line`, `C.inverse`, `C.error`, `C.errorSoft`, `C.learning`), styles via `themed()`; no new tokens. Card radius 24, controls 50–52 pt high, radius 12–14, as in `auth.tsx`.
- `KeyboardAvoidingView` (iOS padding) + `SafeAreaView` insets; on the code screen the card moves to the top so cells and status stay above the keyboard (see `ios-light-autofill`).
- Dynamic Type: text scales; cells keep a 44 pt minimum target; layout tested at the largest non-accessibility size.
- Automatic / Light / Dark follow the app's Settings appearance.

## Accessibility (all platforms)

- Every control has a visible label or accessible name ("Email address", "Verification code, 6 digits", "Continue with Google").
- The code field is **one** focusable input; the six cells are decorative (`aria-hidden` / `importantForAccessibility="no"`); screen readers read the value and the status line (`aria-live="polite"` / `accessibilityLiveRegion="polite"`, iOS `AccessibilityInfo.announceForAccessibility`).
- Errors: text + colour + border, never colour alone; focus returns to the field after an error.
- Focus ring visible on every control (web `--focus-ring`, 2 px, offset 2 px). Tab order: Google, Apple, email, Continue, legal links. Enter in the email field submits; Enter in a complete code field submits only if auto-verify has not already started.
- Contrast: AA for text and control borders in both themes (checked in spec 04).
- Reduced motion: no animated transitions beyond the spinner.

## Copy

All strings are in the contract; tone short and plain. Never reveal whether an email has an account ("We sent a code" is shown in both cases).

## Out of scope

Account settings, profile, organization screens; marketing pages; a new design system component library entry; SMS screens.

## Visual DoD

Compare the implementation to the UI-22 PNGs at web 1440×900, 768×1024, 390×844 (light + dark) and iOS 402×874 (light + dark); Android 412×915 once an Android runtime exists. Differences recorded; developer sign-off closes visual acceptance. Functional DoD is in spec 04.
