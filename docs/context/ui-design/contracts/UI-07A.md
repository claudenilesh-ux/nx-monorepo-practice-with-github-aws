# UI-07A — Connect nodes panel

**Status:** User approved the visual direction in chat, 27 Nov 2026. PNGs are faithful layout references derived from that approval, not runtime screenshots. Implementation and final screenshot acceptance are pending.

**Parent:** UI-07 / Feature 11. Existing approved functionality and security contracts remain authoritative.

## References
- `../mocks/UI-07A-connect-panel.png` (1440 x 900)
- `../mocks/UI-07A-mobile-connect-panel.png` (390 x 844)
- UI-01, UI-07, UI-13, current aligned Share dialog (field/button styling).

## Visual contract
- Non-modal, canvas-relative panel anchored above the compact toolbar, aligned right on desktop. Width 320–360 CSS px (360 target); mobile fits canvas with margins. Use existing tokens for 16px-equivalent padding, 8–12px gaps and rounded borders. Keep at least 12px clearance from toolbar; never cover toolbar or leave controls outside viewport. Limit height to available canvas space with internal scrolling if necessary.
- Header: existing connection icon, “Connect nodes”, “Create a directional connection.”, accessible close icon.
- Labeled Source node and Target node selectors, stacked with a small direction indicator. Full-width, consistent height (44px target), styled like Share dialog. Existing registered icons may decorate options where supported, but do not create a custom select solely for visuals. Preserve distinct instance IDs even for repeated node labels.
- Read-only direction summary (e.g. Frontend → PostgreSQL) only when both selections are valid. No extra graph preview/temporary edge required. Existing validation feedback remains visible.
- Footer: secondary Cancel, cyan primary Connect, aligned right; disabled primary for incomplete or invalid pair. Both controls keyboard accessible and touch-friendly (use existing accessible control dimensions, 40–44px preferred; mock footer height is illustrative).
- Reuse current Lit UICs/tokens and application-level layout. No shared UIC internals, global style changes or new dependencies without approval.

## Functional invariants
- Existing native drag and click-to-connect, keyboard Connect form, reverse/cycle support, invalid/self/duplicate rejection, edge cleanup and graph state unchanged. One valid submit creates one directed edge; Cancel/Close/Escape cancel without adding an edge, restore focus to trigger where appropriate. Preserve existing form/lifecycle rules; do not invent preselection or persistence. Viewer cannot open or mutate through this panel. Revalidate state/permission before mutations; close or invalidate stale form on project/identity/access change. Do not weaken security.
- Panel opening/closing must not reset graph or viewport. Preserve toolbar functions and React Flow attribution.

## Acceptance
- Chrome DevTools MCP: before/after at 1440x900, 768x1024, 390x844. Inspect empty, valid, invalid and long/duplicate-label states, dimensions, overflow, toolbar clearance, focus and keyboard navigation. Verify valid connect, rejected invalid pairs, Cancel/Close/Escape, Viewer guard where real session exists, and graph preservation. Report simulated gestures separately from physical touch. Run affected focused tests, TypeScript, lint, webpack build and git diff --check; preserve next-env.d.ts byte-for-byte.
- Record Functional DoD and Visual DoD separately. User reviews screenshots before closure. Previous Feature 10/11/12 security and gesture gates remain open unless independently demonstrated.
