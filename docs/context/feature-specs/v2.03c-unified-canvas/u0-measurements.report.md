# V2.03C-U U0: measurements and feasibility (acceptance report)

## Metadata

- Parent: `unified-canvas-document.spec.md`. U1 detail: `u1-canvas-document-contract.spec.md`.
- Date: 2026-12-08. Base: `feature/magic-canvas-integration` at `04ad9b9` plus the uncommitted P3 tree.
- Status: **ACCEPTED for feasibility** by the developer 2026-12-08 ("U0 Acceptance and U1 Specification Review"),
  with preliminary measurements and **A22 (browser memory) explicitly deferred to U5**. Independent review findings
  G1-G6 are recorded below and assigned to U1-U5 acceptance criteria; they add no phase.
- Tool: `tools/canvas-u0-measure.ts` (read-only; runs today's canvas-core and the service's board validator).
  Run: `npx esbuild tools/canvas-u0-measure.ts --bundle --platform=node --outfile=<tmp>/u0.cjs`, then
  `node --expose-gc <tmp>/u0.cjs <db.json>`. Numbers below are from the corrected run (G1-G4 fixes applied).

## Safety of the method

| Rule | How it was kept |
|---|---|
| No database change | Every query ran in `BEGIN READ ONLY ... ROLLBACK` against local `archloom_diagrams` |
| No private conversations | Chat rows (`Board` scope ≠ `project`) were only counted and sized; never exported or read |
| Sanitized evidence | Project ids exported as `md5`; this report holds aggregates only; the local export stays in the session scratchpad |
| No paid AI calls | Lessons rebuilt by the deterministic builder (`startBoard`, `fromShot`, `film`) |
| No behaviour change | No application file changed by U0 (the uncommitted P1-P3 tree is untouched). A runtime probe for MR3 was compiled to `dist/u0-probe` and removed with its temporary source and tsconfig; `git status apps/diagram-service` clean afterwards |

## Data inventory (local dev database)

| Data | Count | Detail |
|---|---|---|
| `Diagram` | 2 | Max revision 10; max 3 nodes, 2 edges; ≤ 866 B |
| `DiagramVersion` | 1 | Max 1 per project |
| `Board` scope `project` (shared board) | 2 rows | **Row 1: revision 3, zero lessons, no edits** (an empty shared board). **Row 2: revision 19, one lesson**, with learner edits (8 changed, 7 removed, 54 ordered, 0 added) |
| **Lessons in the database** | **1** | That single lesson is the "Dev DB" column below; its 10 `previous` items are AI edit context |
| `Board` chat rows | 3 | ≤ 3.5 KiB each (not read) |
| Projects with both a diagram and a shared board | 2 | Both projects above |
| Receipts: diagram / board | 11 / 25 | |
| Deletion tombstones | 8 | |

**Clarification (review item 4):** there are two shared-board rows, not two lessons. One row holds no lessons, the
other holds one. Every "Dev DB" figure is from that one real lesson. The dev data is too small to set limits from, so
limits come from the 12 lessons the product ships as fixtures (`SAMPLES`, `MOTION`, `BEFORE_AFTER`, `KAFKA`: every
lesson style) and a synthetic 40-lesson board at today's lesson cap.

## Results

| Measurement | Fixtures (12 lessons) | Dev DB (1 lesson) | Finding |
|---|---|---|---|
| Elements per lesson | Median 54, max 139; pages max 12 | 61 | |
| Script vs compiled size (UTF-8) | 18.1 KiB → 208 KiB (11.5×); max lesson 44 KiB | 2.7 → 18.4 KiB (6.9×) | Compiled lessons are 7-12× their scripts |
| Semantic items without picture paths | 13.4 KiB | 1.1 KiB | |
| Complexity | 422 text, 117 rect, 54 path, 51 anim, 35 arrow, 24 ellipse; longest path 154 chars; ≤ 5 points | 31 text, 16 rect, 6 anim, 4 path, 4 arrow | No unknown keys or kinds |
| Elements with motion (`anim`, `move`, `enter`, `flow`) | 274 | 10 | Motion stays per-element data |
| **Exact replay** (final layout, steps added one at a time, no element changes after it appears) | **12/12** | **1/1** | Reveal order is reconstructable for the measured lessons (G5: full playback verified in U2) |
| Today's canvas Play vs the static canvas | 12/12 equal | **0/1 equal** | **D2** |
| Export (`film()`) vs the static canvas | 12/12 equal | 1/1 equal | Export and the canvas share one layout |
| Export re-lays out for a 16:9 or 9:16 video (`bestFilm`) | 24/24 cases | 2/2 cases | Capability C1 |
| Video frame filled, as drawn vs re-laid out | 16:9 60% vs 81%; 9:16 54% vs 85% | 16:9 54% vs 82%; 9:16 59% vs 85% | Value of C1 |
| **Real picture inserted on one card** (as `paint()` does) | **7/8** lessons: ids **outside** the card now name a different object (max 56, total 286); the card's own changed elements: 32 | Unclassified (the tool could not find that card's outline) | **D1** confirmed. Picture parts net +3 or −2/−3 vs the icon they replace |
| Group names (40 lessons, 29 pages) | 87 names: 85 `c<element id>`, 2 unscoped `g<n>`; 0 shared across pages | 0 shared | **D5**: groups are scoped but derived from positional ids, so they shift with D1 |
| Learner edits | | 8 changed + 7 removed: all resolve, 0 type mismatches | Migration keeps today's ids, so the edits keep their targets |
| Steps dropped by the builder | 1 | 0 | Not on today's canvas either; reported, not lost |
| Id space (G4): final edited scene + frames + architecture nodes + connections | | Row 2: 59 ids in namespaces `ai-positional`, `frame`, `uuid`; 0 clashes. Row 1: 5 `uuid`; 0 clashes | Namespaces are disjoint by construction (parent spec §6) |
| Architecture overlap (lesson frames + every element's bounds) | | 1/1 overlapping project; offset y = 733; its 1 version is clear after the same offset | Q5 rule works on the dev data |
| Legacy board validator | | 2/2 accept | |

### 40-lesson document (today's cap), proposed shape — estimate, not the final contract (G1)

Measured in UTF-8 bytes (`Buffer.byteLength`). Includes per-step reveal ids, semantic items without picture paths,
frames, and an **estimated** `of` (lesson, item, 8-character fingerprint). `of.item` cannot be known before U1's owner
tagging, so its size uses the lesson's real item ids. **Final size is re-measured on the real contract in U1 (U1.15).**

| Part | UTF-8 |
|---|---|
| Elements (2,319), without `of` | 613.9 KiB |
| `of` estimate | 121.5 KiB (~52 B per element; U1 uses a compact form, see U1 §1) |
| Frames (93) | 8.8 KiB |
| Lessons (items 43.9 KiB, reveal ids 24.2 KiB, narration) | 87.4 KiB |
| **Total** | **831.7 KiB** (gzip 96.2 KiB) vs 59.7 KiB of scripts today |

### Timing (G2): sequential, 20 runs each

| Operation | Median | p95 |
|---|---|---|
| Today's `Session.load` + `scene()` (40 lessons, rebuilds every lesson) | 83-95 ms | 124-136 ms |
| `JSON.parse` + proxy structural check of the proposed document | 10-18 ms | 12-23 ms |
| `JSON.stringify` of the proposed document | 9-14 ms | 11-17 ms |
| Today's `validateSharedBoard` (scripts) | 1-2 ms | 4-6 ms |

Ranges are over two full runs. **These are not comparable.** The canonical side has no real validator, reference
resolution or scene preparation yet. No speed-up is claimed. U2 benchmarks the equivalent load paths sequentially
(U2.B1).

### Memory and storage (preliminary)

| Measure | Result | Status |
|---|---|---|
| Undo, 100 snapshots of 2,319 elements, in Node (G6) | One-shape drags 1.8 MiB; whole-board moves 67 MiB | Preliminary evidence, not browser memory. Budget enforced in U2, verified in the browser in U5 (A22) |
| 50 `CANVAS` versions of the 40-lesson estimate | 40.6 MiB UTF-8, 4.7 MiB gzip (TOAST lies between) | Preliminary; re-measured on the real contract in U1 |
| Rendering memory | **Deferred to U5 (A22)** | Needs a large board in a browser, which needs a database write (outside U0) |

## Limitations of the U0 measurements (independent review G1-G6)

| ID | Limitation | Where it is closed |
|---|---|---|
| G1 | First run measured UTF-16 code units and a partial document (empty reveal lists, no items, no `of`). Corrected to UTF-8 and the proposed shape; still an estimate until the contract exists | U1.15 |
| G2 | First run timed `Session.load` concurrently and compared it with a bare parse. Corrected to sequential with p95; still not equivalent work | U2.B1 |
| G3 | First run removed the icon without inserting a picture and did not separate the card's elements from others. Corrected: real picture, inside vs outside the card. **Final figures (7/8, max 56, total 286, card 32) reproduced identically on a second run; the first run's 8/8, max 51, total 85 came from the defective test and are withdrawn.** The dev lesson's card stays unclassified, so D1 rests on the fixtures. Full regression coverage of every identity case | U1.6-U1.9 |
| G4 | First run checked collisions on the scene before learner edits. Corrected: final edited scene, frames, nodes, connections. Full migration verification incl. semantic references | U4.V1-U4.V3 |
| G5 | Replay exactness covers the measured fixtures only | U2.P1-U2.P6 |
| G6 | Undo memory measured in Node, not the browser | U2.M1, U5 (A22) |

## Defects found

| ID | Defect | Evidence | Fixed in |
|---|---|---|---|
| D1 | Positional AI ids `${key}p${page}-${index}`: a real picture on one card makes ids outside that card name different objects, so learner edits (`over`/`removed`), `c<id>` groups and arrow bindings can move to the wrong element | 7/8 fixtures, up to 56 elements | U1 (stable identities) |
| D2 | Canvas Play (`Session.playOne`) builds with `steps: []`, so `build()` passes no card count and some lessons play in another layout variant (`few`/`more`) | The dev lesson's page sizes differ between Play and the static canvas | U2 (Play from the document, U0-A) |
| D3 | Undo keeps 100 whole-scene snapshots with no memory bound | 67 MiB (Node) for whole-board moves at 2,319 elements | U2 (budget, U0-D) |
| D4 | Export ignores learner edits (built from scripts) | `Session.film` uses the steps | U2 (export as drawn, U0-C) |
| D5 | Spec §1 said AI groups are unscoped `g<n>`; `fromShot` regroups card pieces to `c<id>` (2 of 87 stay `g<n>`) | Tool output | Parent spec §1 corrected |

## Capabilities today's scripts provide (Q2 check)

| Capability | Today | In the canonical document |
|---|---|---|
| Static canvas | Builder → elements | Elements |
| Play (replay) | Steps rebuilt | `steps[].show` on the canonical layout (U0-A) |
| Export at the page layout | `film()` | From the document, including learner edits (U0-C) |
| C1 Export re-laid out for 16:9/9:16 | `bestFilm()` rebuilds from steps | "Fit to video": a derived presentation from semantic items, unedited lessons only this milestone (U0-C) |
| C2 AI follow-up edit and restyle | `previous: latest.lesson.items` | Semantic items (U0-B) |
| C3 Picture painting after the preview | `paint()` patches the step items and rebuilds | Replaces that card's picture elements; stable identities elsewhere (U1 §2) |
| C4 Lesson review and layout planning | At creation, before save | Unchanged (runs before compile) |

## Decisions (approved 2026-12-08)

| ID | Decision |
|---|---|
| U0-A | **Approved.** Play uses the canonical layout and stable identities; no different scene is built on Play |
| U0-B | **Approved with safeguards.** Semantic items kept for AI reasoning, follow-up edits, restyle and Fit to video; never a second visual (no geometry or picture paths duplicated); validated by the canonical contract; suitable as compact context for lightweight models |
| U0-C | **Approved with safeguards.** Export as drawn by default, including learner edits. Fit to video is an explicitly labelled derived presentation; advanced re-layout only for unedited lessons this milestone; scaling and camera framing for edited lessons. Export never modifies the document, never discards edits silently, never needs an AI call |
| U0-D | **Approved as initial engineering limits** (not production guarantees): body 4 MiB; 10,000 elements; other limits as below; undo 100 steps or 32 MiB, whichever first; 50 new canvas versions plus preserved migrated history |

### Limits (initial, measured)

| Limit | Value | Basis |
|---|---|---|
| Request body | 4 MiB | ~5× the 40-lesson estimate (832 KiB) |
| Elements | 10,000 | ~4× 2,319 |
| Frames | 600 | 40 lessons × the 12-page style + headroom (93 measured) |
| Lessons / steps / items per step | 40 / 24 / 8 | Today's caps |
| Path `d` per element | 4,000 chars | Today's string cap; longest seen 154 |
| Points per element | 2,000 | Today's cap; max seen 5 |
| Component instances / connections | 500 / 2,000 | Today's diagram caps |
| Ids per step `show` | 1,000 | Largest lesson 139 elements |
| Undo | 100 entries **or** 32 MiB estimated, whichever first | Measurement rule: U1 spec §3 |
| Versions | 50 `CANVAS` + every migrated `LEGACY_ARCHITECTURE` (≤ 50 by the old cap) | Q7 |

## Security and lifecycle dependencies (U3+)

- 13.07a and 13.07b remain gates (MR10); neither is merged.
- Member-removal chat cleanup (U05-D11) stays an open security lifecycle item (MR9).
- Deletion and reconciliation must cover the canvas tables in the same transaction as today's tables. The worker must
  refuse to start when it does not know every project table (MR11).
- Visual write authority is held in the database per project (parent spec §9): legacy active, migration frozen,
  canvas active and maintenance are mutually exclusive.

## Reusable work

P1 node, catalog, connection rules and `graphErrors`; P2 `fromSnapshot`; P3 `editSnapshot`, Connect panel and jsdom
harness; canvas-core builder, `cleanItems` and `film()` (shown equal to the canvas); the service's guards, lock,
receipts, fingerprints, deletion and reconciliation patterns; `DocumentSync`.

## U0 acceptance matrix

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U0.1 | Diagram and Board counts | Read-only SQL | Inventory table | PASS |
| U0.2 | History and version counts | Read-only SQL | 1 version; 11/25 receipts | PASS |
| U0.3 | Script vs compiled size | Tool (UTF-8) | 6.9-11.5× | PASS (final on the contract: U1.15) |
| U0.4 | Element counts and complexity | Tool | Results table | PASS |
| U0.5 | Id and group collision risk | Tool | D1, D5; 0 clashes across namespaces | PASS (defects found) |
| U0.6 | Replay reconstruction accuracy | Tool | 13/13 exact; D2 | PASS for measured fixtures (full: U2) |
| U0.7 | Unsupported or unrepresentable content | Tool | 0 unknown keys/kinds; 1 dropped step; 10 `previous` items | PASS |
| U0.8 | Human edit preservation | Tool | 15/15 edits resolve | PASS |
| U0.9 | Layout and overlap | Tool | 1/1 overlap; version clear after offset | PASS |
| U0.10 | Export compatibility | Tool | 13/13 equal; C1 needs items | PASS |
| U0.11 | Serialization and validation performance | Tool (sequential) | Table above; not comparable yet | PASS (preliminary; U2.B1) |
| U0.12 | Rendering memory | Browser | Needs a DB write | **DEFERRED** to U5 (A22), approved |
| U0.13 | Undo memory | Tool (`--expose-gc`, Node) | 1.8 / 67 MiB | PASS (preliminary; U2.M1, A22) |
| U0.14 | Document and API limits | From U0.3-U0.13 | Limits table | PASS (initial limits) |
| U0.15 | Version storage growth | Tool | 40.6 MiB UTF-8 / 4.7 MiB gzip per 50 | PASS (preliminary) |
| U0.16 | Migration and cutover risks | Analysis | Parent spec §9, §14 | PASS |
| U0.17 | Security and lifecycle dependencies | Analysis | Section above | PASS |
| U0.18 | Reusable work | Analysis | Section above | PASS |
| U0.19 | No DB change, no AI call, no behaviour change | `git status`, read-only transactions | New: this report, the U1 spec, the tool; edited: parent spec, retirement spec, progress tracker | PASS |

## Separate checkpoint awaiting approval

`libs/canvas-core/src/lib/catalog.ts` (uncommitted): `NODE_LOOK` holds inline light-theme values instead of importing
`@nx-learning/design-tokens`, because the built tutor-service crashed at start with `Cannot find module
'@nx-learning/design-tokens'` (canvas-core must import no package). Parity with the tokens is pinned in
`apps/next-app/specs/canvas-catalog.spec.ts`. Independent of U0/U1; needs its own commit approval and must not be
committed together with P3 or U-phase work.
