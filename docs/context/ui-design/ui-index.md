# Archloom UI Design Specification — V01

Status: REVIEW DRAFT — 26 November 2026, except the UI-04 through UI-10 approvals below, including UI-04 V02 and UI-07 V02. Other newly composed mock PNGs and numeric layout targets await user visual approval. Approval of a mock does not authorize additional functionality.

## Authority and scope
The current approved feature specification owns behavior and security. The latest user-approved UI contract and its PNG own appearance. Repository design tokens and shared UIC/SIC contracts govern implementation. If these conflict, report the conflict before changing code. A mock never authorizes extra functionality.

References are sanitized copies of the screenshots provided by the user. Generated PNGs are static conceptual mockups, not screenshots of the running Archloom application. Their colors and fonts are illustrative until mapped to the repository.

## Reference index

| ID | Screen | Status | Contract |
|---|---|---|---|
| UI-01 | Design system | DRAFT | [Contract](contracts/UI-01.md) |
| UI-02 | Authentication | Desktop sign-in and sign-up visually approved; tablet/mobile and authentication acceptance pending | [Contract](contracts/UI-02.md) |
| UI-03 | Editor home | Desktop visually approved; tablet/mobile and functional acceptance pending | [Contract](contracts/UI-03.md) |
| UI-04 | Editor workspace | V01 demonstrated workspace accepted; AI and functional review pending | [Contract](contracts/UI-04.md) |
| UI-04 V02 | Navbar save (13.04, 13.05) | Visual reference approved 3 December 2026; implementation not authorized; runtime verification NOT RUN; [desktop](mocks/UI-04-V02-desktop.png), [tablet](mocks/UI-04-V02-tablet.png), [mobile](mocks/UI-04-V02-mobile.png), [design direction](mocks/UI-04-V02-approved-desktop-direction.png) | [Contract](contracts/UI-04-V02.md) |
| UI-04 V03 | Navbar save revision (13.04) | Navbar visual direction accepted 3 December 2026, supersedes the V02 navbar; final technical acceptance pending; [desktop](mocks/UI-04-V03-desktop.png), [tablet](mocks/UI-04-V03-tablet.png), [mobile](mocks/UI-04-V03-mobile.png), [direction desktop](mocks/UI-04-V03-approved-navbar-desktop.png), [direction mobile](mocks/UI-04-V03-approved-navbar-mobile.png) | [Contract](contracts/UI-04-V03.md) |
| UI-05 | Project sidebar | V01 owned sidebar accepted; incoming roles and functional review pending | [Contract](contracts/UI-05.md) |
| UI-06 | Component library | V01 desktop and tablet/mobile panel accepted; responsive diagram checks pending | [Contract](contracts/UI-06.md) |
| UI-07A | Connect nodes panel | Desktop and tablet visual layouts accepted; mobile review and functional gates pending; [desktop mock](mocks/UI-07A-connect-panel.png), [mobile mock](mocks/UI-07A-mobile-connect-panel.png) | [Contract](contracts/UI-07A.md) |
| UI-07 | Nodes and connections | V01 desktop accepted; tablet/mobile usability checks pending | [Contract](contracts/UI-07.md) |
| UI-07 V02 | Diagram persistence lifecycle | Visual reference approved 3 December 2026; implementation not authorized; runtime verification NOT RUN; [idle](mocks/UI-07-V02-idle.png), [editing](mocks/UI-07-V02-editing.png), [saving](mocks/UI-07-V02-saving.png), [saved](mocks/UI-07-V02-saved.png), [autosaved](mocks/UI-07-V02-autosaved.png), [unknown](mocks/UI-07-V02-unknown.png), [conflict](mocks/UI-07-V02-conflict.png), [viewer](mocks/UI-07-V02-viewer.png), [loading](mocks/UI-07-V02-loading.png), [load-error](mocks/UI-07-V02-load-error.png), [validation-error](mocks/UI-07-V02-validation-error.png), [discard-navigation-desktop](mocks/UI-07-V02-discard-navigation-desktop.png), [discard-navigation-mobile](mocks/UI-07-V02-discard-navigation-mobile.png), [discard-reload-desktop](mocks/UI-07-V02-discard-reload-desktop.png), [discard-reload-mobile](mocks/UI-07-V02-discard-reload-mobile.png) | [Contract](contracts/UI-07-V02.md) |
| UI-07 V03 | Persistence lifecycle with revised navbar (13.04) | Navbar visual direction accepted 3 December 2026; final technical acceptance pending; [idle](mocks/UI-07-V03-idle.png), [editing](mocks/UI-07-V03-editing.png), [saving](mocks/UI-07-V03-saving.png), [saved](mocks/UI-07-V03-saved.png), [unknown](mocks/UI-07-V03-unknown.png), [conflict](mocks/UI-07-V03-conflict.png), [validation-error](mocks/UI-07-V03-validation-error.png), [loading](mocks/UI-07-V03-loading.png), [load-error](mocks/UI-07-V03-load-error.png) | [Contract](contracts/UI-07-V03.md) |
| UI-08 | Share project | V01 visual implementation approved; Copy link approved | [Contract](contracts/UI-08.md) |
| UI-09 | Access denied and errors | V01 reference approved; final implementation review pending | [Contract](contracts/UI-09.md) |
| UI-10 | Project access email | Visual design and copy approved on 29 November 2026; email-client rendering pending | [Preview](previews/UI-10-email-preview.html) |
| UI-12 | AI Copilot placeholder | Desktop, tablet and mobile visual layouts approved; existing functional gates remain open | [Contract](contracts/UI-12.md) |
| UI-13 | Responsive layouts | DRAFT | [Contract](contracts/UI-13.md) |
| UI-14 | Project dialogs | V01 approved for implementation; visual review pending | [Contract](contracts/UI-14.md) |
| UI-15 | Creator Studio (C2b) | V01 DRAFT 10 December 2026, developer visual approval pending; implementation not authorized; [desktop](mocks/UI-15-V01-desktop-light.png), [tablet](mocks/UI-15-V01-tablet-light.png), [mobile](mocks/UI-15-V01-mobile-light.png), [source](previews/UI-15-V01-creator-studio.html) | [Contract](contracts/UI-15.md) |
| UI-19 | AI scene editing (C3.5) | V01 r2 APPROVED with corrections 14 December 2026 (renamed from UI-16, which collides with UI-16-V02 in the V02 index); C3.5 authorised; [desktop](mocks/UI-19-V01-desktop-light-losses.png), [tablet](mocks/UI-19-V01-tablet-light-losses.png), [mobile](mocks/UI-19-V01-mobile-light-losses.png), [source](previews/UI-19-V01-ai-scene-editing.html) | [Contract](contracts/UI-19.md) |
| UI-20 | Creator Studio focus layout (icon rail, one panel at a time) | V01 APPROVED 15 December 2026; implemented; [desktop](mocks/UI-20-V01-desktop-default.png), [tablet](mocks/UI-20-V01-tablet-default.png), [mobile](mocks/UI-20-V01-mobile-default.png), [source](previews/UI-20-V01-focus-layout.html) | [Contract](contracts/UI-20.md) |
| UI-21 | Mobile app (React Native): the app's own screens, no redesign | V01 DRAFT 16 December 2026, developer visual approval pending; [sign-in](mocks/UI-21-V01-01-sign-in.png), [projects](mocks/UI-21-V01-02-projects.png), [intro](mocks/UI-21-V01-03-intro.png), [story](mocks/UI-21-V01-04-story-board.png), [chat](mocks/UI-21-V01-05-chat.png), [sidebar](mocks/UI-21-V01-06-sidebar.png), [settings](mocks/UI-21-V01-07-settings.png); V02 Studio DRAFT 16 December 2026, approval pending: [storyboard](mocks/UI-21-V02-01-studio-storyboard.png), [preview](mocks/UI-21-V02-05-studio-preview-after.png), [applied](mocks/UI-21-V02-08-studio-applied-saved.png) | [Contract](contracts/UI-21.md) |
| UI-22 | Passwordless sign-in: email code, Google, Apple (web, iOS, Android; Feature 03A) | V01 r2 APPROVED 17 December 2026 as the functional authentication design baseline (artistic direction, motion and tactile experience deferred to Experience Design V3); implementation not authorized; adds Google-only, email-only, mobile MFA, small-screen and long-email mocks; extends UI-21 V01 screen 01 (mobile baseline, merged in `d02cabd`) and supersedes it; Apple flagged off; [web](mocks/UI-22-V01-web-desktop-light-email.png), [web dark](mocks/UI-22-V01-web-desktop-dark-email.png), [code](mocks/UI-22-V01-web-desktop-light-code.png), [iOS](mocks/UI-22-V01-ios-light-email.png), [iOS AutoFill](mocks/UI-22-V01-ios-light-autofill.png), [Android](mocks/UI-22-V01-android-light-email.png), [source](previews/UI-22-V01-passwordless-auth.html) | [Contract](contracts/UI-22.md) |
| UI-23 | Living Interface: Clear Glass implementation contract (Feature V3.01) | **Canonical revision 25**, direction A Clear Glass APPROVED 17 December 2026; consolidated 18 December 2026 after the PR #76 review (r26: accessibility fixes in the prototype only). Canonical mocks: phone `UI-23-V01-a-porcelain-20*`, desktop `-21*`, accessibility variants `-22*`. Everything earlier (B, C, thread Loom, Aura, coloured backdrops, teal, studio-lit cards) is superseded: [history](contracts/UI-23-history.md); its mocks are archived at tag `ui-23-history-r26`. Implementation not authorized | [Contract](contracts/UI-23.md) |
| UI-24 | Legacy read-only states: genuine legacy, empty pin, legacy History and preview, cannot-be-shown (web UI-20 layout + iOS UI-21 layout, no redesign; V2.03D R3.11) | V01 APPROVED 19 December 2026 as the design reference (corrected mocks); R3.11 implementation authorized; Visual DoD NOT RUN; [web](mocks/UI-24-V01-web-desktop-legacy.png), [history](mocks/UI-24-V01-web-desktop-history.png), [iOS](mocks/UI-24-V01-ios-board.png), [iOS preview](mocks/UI-24-V01-ios-preview.png), [source](previews/UI-24-V01-legacy-read-only.html) | [Contract](contracts/UI-24.md) |

UI-10 is approved for template implementation; its synthetic preview is not a delivery service. UI-11 (real-time collaboration) remains reserved. UI-12 is only an AI placeholder.

## Supplied reference images
- REF-01: workspace layout
- REF-02: Share dialog workspace context and copy-link section
- REF-03: Share dialog detail and roles
- REF-04: access denied card

## Adoption
Copy the package into `docs/context/ui-design/` after approval. Update the actual repository docs via the supplied agent prompt; do not overwrite existing context files with template snapshots.
