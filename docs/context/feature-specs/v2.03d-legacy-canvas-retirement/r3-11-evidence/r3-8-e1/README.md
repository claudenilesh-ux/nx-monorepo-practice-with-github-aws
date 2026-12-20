# R3.10 on merged `dev` and R3.8 activation in E1 (20 Dec 2026)

Code under test: `dev` at `e8b2f68` (R3.11 merged, PR #82; LI-1 merged at `876acc0`, PR #78). Services between `876acc0` and `e8b2f68` are byte-identical (`git diff --stat` on `apps/express-api`, `apps/diagram-service`, `apps/tutor-service`, `apps/notification-service` is empty).

## R3.10 isolated enabled-switch test (disposable restores)

Isolated stack (own ports 3151/3163/3250, isolated-test DB profile, test identities only) against two disposable restores: `archloom-r311-legacy` (R07 c2a2 project dump + E9 pre-U6 diagrams dump, genuine LEGACY) and `archloom-r311-e1` (E1 dumps of 18 Dec).

| Row (P C R) | Check | Result |
| --- | --- | --- |
| on on ON | `/editor`, `/editor/<id>?q=a&b=2` → 307 to `/ui-v2/editor[/<id>]`, query kept; `/ui-v2/editor` not redirected; unauthenticated → Clerk first | PASS |
| on on ON | Owner on legacy restore: combined (`8ec39553`), diagram-only (`d61f3521`), board-only (`a3110000-…-b0`, `-b2`) read-only view with N1; FROZEN (`-f0`) N2/N3 notice; empty LEGACY (`-e0`) empty view; CANVAS (`eb64dc0b`, `b597c106`) Canvas V2 | PASS |
| on on ON | Viewer on legacy restore: `8ec39553` View only, `d61f3521` N1, `-f0` N2, `-e0` empty; `eb64dc0b` without grant → access denied | PASS |
| on on OFF | `/editor/<id>` stays on V1 (no redirect), no `.react-flow` for a project the user cannot open (access screen) | PASS (rollback) |
| on off ON | No redirect; one server warning: "ARCHLOOM_CANVAS_V2_ROLLOUT=enabled is ignored: ARCHLOOM_CANVAS_DOCUMENT is not 1. V1 editor URLs are not redirected." | PASS (misconfiguration row) |
| writes | Proxy log: 0 POST/PUT/PATCH/DELETE. E1 restore fingerprint identical to `fp3-close`; legacy restore differs from pass-4 close only by the one VIEWER grant this pass inserted as a fixture (`share_grants VIEWER 7→8`) | PASS (`fp5-r310-close.tsv`) |

Not counted: the E1-restore Owner check returned the access screen for `21b7815b`/`3ff357a0` on the isolated stack. The same identity owns both projects in E1 (checked read only), and the R3.8 run below opens them, so this is an isolated-stack wiring issue, not an authorization change. Drafts (R3.9) are unchanged since R3 (`r3-evidence/w-r39-*`, `ios-r39-*`); R3.11 E3b covers no local key on legacy open.

Teardown: isolated processes stopped by PID; the two containers and volumes labelled `archloom.purpose=v203d-r311-disposable` removed by name; the ephemeral isolated service key file deleted. Source dumps in `~/.archloom/v203d-r0/` and all `nx-learning` volumes kept. No prune.

## R3.8 in E1 (local development environment)

E1 classes today (read only): 4 projects; CANVAS 2 (`21b7815b`, `3ff357a0`), NEW 2 (`a57dfe78`, `54e4af60`); 0 LEGACY/FROZEN/MAINTENANCE; grants: 2 EDITOR, 0 VIEWER.

Single Next instance on :3000 (merged-dev tree) against the running E1 services, switch OFF (R3.10 above) then ON:

| Identity (actual) | Project | Result with switch ON |
| --- | --- | --- |
| Owner (`archloom-owner`) | `21b7815b` CANVAS | `/editor/<id>?from=r38` → `/ui-v2/editor/<id>?from=r38`, Canvas V2, no React Flow (`web-owner-canvas-21b7815b-rollout-on.png`) |
| Owner | `3ff357a0` CANVAS | Canvas V2 (`web-owner-canvas-3ff357a0-activated.png`, switch read from the env file) |
| Owner | `54e4af60` NEW | Canvas V2 |
| Viewer identity (holds EDITOR on `3ff357a0`) | `3ff357a0` | opens, Canvas V2 |
| Viewer identity | `21b7815b`, `a57dfe78` (no grant) | access screen, never another project |

E1 has no VIEWER grant today, so the VIEWER role path in E1 is covered by the R3.10 restore runs above and the R3 E1 run (`r3-evidence/e1-viewer.json`); no grant was written to the development database for this. iOS does not read the switch (it is server-only on the web app); iOS views of the same classes: `r3-evidence/ios-e1-canvas-21b7815b.png`, R3.11 pass 4 (`s4/pass4/ios-cg-*`), LI-1 pass 6 (`li1-evidence/ios/p6/`).

### Activation decision (DR-4)

E1 is the only environment users can reach (developer facts recorded in the brief of 20 Dec: not deployed externally, local PostgreSQL only, no real users). R3.8 and R3.10 pass there, so the switch is **ON in E1**:

- Set: `ARCHLOOM_CANVAS_V2_ROLLOUT=enabled` appended to the private `apps/next-app/.env.local` (not committed; backup `~/.archloom/backups/next-app.env.local.before-r38-20261220`). Effective when Next runs with `ARCHLOOM_CANVAS_DOCUMENT=1`; otherwise the server warns and stays OFF (truth table).
- Rollback: delete that line, restart Next. No data step.
