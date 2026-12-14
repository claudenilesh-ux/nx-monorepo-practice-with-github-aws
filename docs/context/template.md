# Feature XX — Feature Name

## Instructions

Read AGENTS.md and all required context files.
Use dev as the integration baseline; work on the approved descriptive feature branch per the GitHub workflow. Inspect existing implementation first.

## Specification metadata

- Feature ID / execution unit:
- Numbered feature directory (if grouped), e.g. `13-diagram-persistence`:
- Execution sequence (preserve existing numbers; use lowercase suffixes for inserted units):
- Descriptive filename: `NN-descriptive-name.spec.md`
- Integration branch / base SHA:
- Feature branch:
- Status: DRAFT / APPROVED (developer approval reference)
- Approved revision: record the published spec commit SHA in the handoff/PR, not inside the same commit.
- Companion report: `NN-descriptive-name.report.md`

## Objective

What problem are we solving?

## Dependencies

Required completed features and existing components.

## User Flow

Steps from user action to expected result.

## Requirements

Exact functional requirements.

## UI Requirements

Layout, existing UICs/SICs, tokens, responsiveness and accessibility.

## Component Contracts

Properties, events and responsibilities.

## API and Data Contracts

Endpoints, inputs, outputs, validation and storage, if applicable.

## States and Edge Cases

Default, empty, loading, success, error and disabled states, where applicable.

## Implementation Scope

Relevant applications, libraries and files.

## Out of Scope

What must not be implemented or changed.

## Test Targets

Branch, commands, URLs and fixtures.

## Definition of Done

- [ ] Functional requirements verified.
- [ ] Relevant tests, lint and builds pass.
- [ ] Chrome DevTools MCP verification completed for browser changes.
- [ ] No unrelated changes or workaround code.
- [ ] Progress tracker updated with actual results.

## Final Report

Changed files, implementation summary, verification evidence, blockers and limitations.

Do not commit, push or merge without approval.

Act as a Senior Product Architect, UI/UX Architect and Software Architect.

Your responsibility is to prepare an implementation-ready feature specification, not to write implementation code.

Read AGENTS.md and the existing project context files:

- project-overview.md
- architecture.md
- engineering-standards.md
- ui-context.md
- code-standards.md
- ai-workflow-rules.md
- progress-tracker.md
- feature-roadmap.md (if present; otherwise use the tracker and approved specs)

Inspect existing relevant feature specifications and implementation when accessible.

For the requested feature:

1. Understand the product objective and user requirements.
2. Define the complete user flow.
3. Identify existing UICs, SICs, services and libraries that can be reused.
4. Identify missing or conflicting requirements.
5. Separate confirmed requirements from proposed decisions.
6. Define exact UI behavior, component contracts and API contracts where applicable.
7. Cover relevant empty, loading, success, error and edge-case states.
8. Divide large features into small, independently verifiable implementation units.
9. Define explicit scope and out-of-scope boundaries.
10. Define measurable acceptance criteria and exact verification targets.

Follow our existing Nx, Angular, Next.js, Express, Lit and shared SCSS architecture.

Do not introduce unnecessary technologies, duplicate components, speculative functionality or workaround solutions.

Prefer existing architecture and reusable components.

Ask only essential questions that materially affect implementation. Group them together to minimize back-and-forth communication.

Prepare the feature specification using `docs/context/template.md`. Follow the descriptive naming and GitHub handoff rules in `docs/context/ai-workflow-rules.md`; use `docs/context/implementation-report-template.md` for reporting.

Do not implement code. Present the specification for developer approval first.

Feature request:

[Describe the feature here in simple words.]
