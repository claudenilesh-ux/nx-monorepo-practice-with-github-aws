# V1 baseline browser evidence (V2.02.01, Checkpoint A)

Captured 2026-12-04, before the first V2 application source edit.

- Source: `feature/ui-v2-design-system` at `13ad791`. `git diff 1af9569 HEAD -- apps libs tools package.json package-lock.json .github nx.json` is empty, so this is the `dev` application baseline.
- Runtime: next-app `http://localhost:3100`, express-api `http://localhost:3101` (spare ports; ports 3000/3001/3003 left alone), local PostgreSQL and Redis. Diagram persistence not enabled (the `dev` default), no notification delivery process.
- Browser: `chrome-devtools-viva` (`--isolated`; the approved fallback, `archloom-browser` not exposed). Started with only `about:blank`.
- Pre-flight: both apps use `pk_test_`/`sk_test_` keys of the same Clerk development instance; database host `127.0.0.1`.
- Identity: `archloom-owner+clerk_test@example.com`, `GET /api/projects` 200.
- Fixture: one synthetic project `V20201 synthetic baseline 1204` (Owner), deleted through the UI afterwards; the project list then returned 200 with 0 projects. No sharing, no email.
- Console: no errors on the final workspace load; development-mode warnings only (Clerk keys, Lit dev mode, one Clerk preload).

| File | Viewport | State |
|---|---|---|
| `desktop-home-empty.png` | 1440×900 | Editor home, no projects |
| `desktop-new-project-dialog.png` | 1440×900 | New project dialog |
| `desktop-workspace.png` | 1440×900 | Empty workspace |
| `desktop-workspace-node-selected.png` | 1440×900 | One selected node |
| `desktop-workspace-components.png` | 1440×900 | Component catalog open |
| `desktop-share-dialog.png` | 1440×900 | Share dialog (Owner) |
| `desktop-ai-panel.png` | 1440×900 | AI Copilot placeholder panel |
| `tablet-workspace.png` | 768×1024 | Workspace |
| `mobile-workspace.png` | 390×844 | Workspace (the project title is truncated in V1) |

The Next.js development indicator (bottom left) is a dev-server overlay. Version history is not shown because it requires diagram persistence; its behaviour is covered by the Feature 13.06 evidence and will be regression-checked at Checkpoint E.

## V1 regression comparison (Checkpoints B/C, 2026-12-04)

`../v1-after/` holds the same nine states, captured on the V1 routes after the V2 token, font and shared-component edits (development server, same ports and identity).

| Result | Files |
|---|---|
| Byte-identical | `desktop-new-project-dialog`, `desktop-share-dialog`, `desktop-workspace`, `desktop-workspace-components`, `desktop-workspace-node-selected`, `tablet-workspace`, `mobile-workspace` |
| Maximum channel difference 2/255, no pixel above 2 (background gradient dithering) | `desktop-ai-panel`, `desktop-home-empty` |

`uic-list-item` and `uic-tabs` changed again after that set, so three states were re-captured and compared with the baseline: `desktop-workspace` and `mobile-workspace` are pixel-identical. `desktop-share-dialog` differs only in an 88×50 area behind the dialog: the baseline had a node selected (delete button visible) and the re-capture did not. This is a capture-state difference.

**Verdict: PASS** for the compared states. Both synthetic fixtures were deleted through the UI; the second deletion left "No projects yet" and no console errors.
