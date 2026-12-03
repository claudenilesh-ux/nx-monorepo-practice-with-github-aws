# AI Development Pipeline

Status: Units 01–03 dormant infrastructure released; manual subscription pilot accepted PR #28; 04A accepted PR #29; 04B accepted PR #30; 04C accepted PR #31; 04D accepted PR #32; 04E accepted PR #33; 05A–05E isolated synthetic runtime accepted PR #34; Unit 06 (06A orchestration with G1/G2 review corrections, 06B failure and recovery, 06C actual local synthetic runtime, 06D acceptance audit) implemented and published on PR #35 for consolidated independent review; developer acceptance and merge pending. Product Feature 13 remains separate.

## Objective
Automate repetitive engineering coordination while retaining developer-approved requirements and acceptance, independent verification, least privilege, and bounded failure handling.

## Sequence
1. Independent CI foundation — accepted, PR #24.
2. Codex independent review — native manual review verified; hosted action disabled.
3. Claude Code implementation automation — local Claude Max pilot verified; hosted execution disabled.
4. Deterministic correction controller — dormant reducer implemented; revision-bound evidence, idempotency, one active execution per unit, protected-path enforcement, proposed maximum three correction rounds and 30-minute agent timeout.
5. Isolated runtime verification — synthetic Docker isolation policy and guarded harness accepted, PR #34; local daemon only, no personal Mac public runner.
6. Pipeline acceptance — synthetic orchestration, failure handling, actual local synthetic runtime and E01–E16 audit in `06-synthetic-pipeline-completion.report.md`; under review, PR #35.

The pipeline is synthetic end to end: fixture CI and review evidence, test-key signed authorization, one fixed local process and fixed Docker probe workloads. Implementation, review requests, publication, acceptance and merge stay manual and developer-driven. Every agent launch path is disabled. No automated AI invocation, paid API usage, deployment, automatic merge, or permission changes. Future automation must explicitly amend the current manual handoff and commit/push approval rules before activation.
