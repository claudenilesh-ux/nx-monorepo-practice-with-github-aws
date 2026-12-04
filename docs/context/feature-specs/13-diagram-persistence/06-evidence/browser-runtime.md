# 13.06 browser runtime evidence (isolated, 2026-12-04)

Agent-run. Browser `chrome-devtools-viva` (approved `--isolated` fallback; `archloom-browser` not exposed to the session), separate isolated contexts per identity. Stack: Project Service build on 3911 (`archloom_test`, isolated test profile, lifecycle capture on), Diagram Service build on 3913 (`archloom_diagrams_test`, isolated persistence, ephemeral `isolated-test-` signing key generated for this run), production Next build with the isolated flags. Clerk development keys (`pk_test_`/`sk_test_` prefixes checked only). Identities: `archloom-owner+clerk_test@example.com` (Owner) and `archloom-viewer+clerk_test@example.com` (Viewer), signed in with the documented test code. Fixture: synthetic project `QA History 10587` created through the Project API; diagram and two checkpoints through the Diagram API. The Viewer grant was inserted as a synthetic row in `archloom_test` because the grant API needs Redis, which the isolated test profile disables by design. The project was deleted at the end (UI deletion run).

| Check | Identity / viewport | Observed | Result |
|---|---|---|---|
| History control between Save and Share, neutral; AI stays cyan | Owner 1440×900 | `desktop-1440-history.png` | PASS |
| List: heading, count "2 of 50 versions", newest first, Create version, Restore | Owner 1440×900 | snapshot + screenshot | PASS |
| Preview "Viewing version V1 · Read-only", V1 graph (S3 absent), Components/Connect hidden, zoom kept, live draft untouched | Owner 1440×900 | `desktop-1440-preview.png` | PASS |
| Restore confirmation wording | Owner 1440×900 | `desktop-1440-restore-dialog.png` | PASS |
| Restore → "Version restored", preview closed, live graph = V1, history still 2 | Owner 1440×900 | DOM check | PASS |
| Create dialog names revision 3 and count; name required; → V3 "After restore of V1", revision 3, "3 of 50" | Owner 1440×900 | `desktop-1440-create-dialog.png` + DOM | PASS |
| Tablet overlay; project sidebar closes; canvas narrows so zoom stays reachable | Owner 768×1024 | `tablet-768-history.png`, `tablet-768-preview.png`; elementFromPoint on Zoom in | PASS (after fix, below) |
| Mobile bottom drawer; icon-only History with accessible name; zoom reachable | Owner 390×844 | `mobile-390-history.png`, `mobile-390-preview.png` | PASS |
| Viewer: History and preview, no Create/Restore, explanatory note | Viewer 1440×900 | `desktop-1440-viewer.png` | PASS |
| Viewer API: list 200; create 403 `FORBIDDEN`; restore 403 `FORBIDDEN`; unknown version 404 `VERSION_NOT_FOUND` | Viewer | in-page fetch with own session | PASS |
| After Owner deletion: Viewer list 404 `PROJECT_NOT_FOUND`; reload shows UI-09 denial | Viewer | DOM | PASS |

Defects found and fixed during the run: (1) at 768×1024 the History panel covered the zoom bar and the project sidebar stayed open when History was already open before the resize; the canvas now narrows beside the panel (and sits above the mobile drawer) and the sidebar closes as it does for AI. (2) Truncated version names now carry the full name as a tooltip.

Not exercised in the browser (covered by automated tests only): unknown create/restore outcome cards, limit-reached state, load-error state, empty state, conflict during create. Pixel comparison with new mock artwork is deferred to V2 by the approved exception.
