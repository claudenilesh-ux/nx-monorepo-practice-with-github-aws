# Decisions and gaps — DRAFT
- Live main index, workflow, UI-01/04/12 contracts inspected read-only. Existing binary mocks and shared token ownership not independently inspected. No repo writes.
- All 13 references reviewed via supplied contact sheet. Exact CSS, font and geometry not verified. Update 2026-12-04: actual Plus Jakarta Sans and Excalifont builds are bundled under fonts/ with OFL 1.1 and applied to the R03 previews; Inter and Comic Neue substitutes are superseded.
- UI-15–18 provisional, unused in live index. V01 approvals unchanged.
- Preview actions simulate local fixture only. Some controls are illustrative; no actual editor, permission enforcement, modal focus trap, live keyboard simulation, animation engine or export. Mobile keyboard mock is not a real OS keyboard. Studio timeline and settings are visual only. Full functional/accessibility verification NOT RUN.
- V01 auth, sharing, email, connection panel and access-denied designs deferred; regression required. Existing approved feature specs own behavior/security.
- Dark contrast, responsive layout, exact reference fidelity and detailed per-state contract acceptance require further review. No approval claimed.
- Latency goals: acknowledgement <100ms; first explanation 1–2s; first visual 2–3s; mock delays 0.5/2/8s and 20s late illustration. Actual measurements NOT RUN. Preserve last frame, reject stale requests, buffer upcoming scenes, retry/cancel without destroying graph.
