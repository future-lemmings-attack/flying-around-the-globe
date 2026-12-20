# Tasks: Document the Husky Workflow

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [quickstart.md](quickstart.md)

## Phase 1: Setup

- [x] T001 Confirm current configuration and hooks in `.husky/`, `package.json`, and `commitlint.config.js`

## Phase 2: Foundational

- [x] T002 Cross-check hook behavior and representative examples against `tests/branch-hooks.test.ts`, `tests/commit-message.test.ts`, `tests/post-checkout.test.ts`, and `tests/quality-hooks.test.ts`

## Phase 3: User Story 1 - Find and set up the workflow (P1)

**Goal**: Make setup discoverable and reproducible.

**Independent test**: Follow the README link and setup instructions.

- [x] T003 [US1] Document prerequisites, installation, activation, and verification in `docs/HUSKY.md`
- [x] T004 [US1] Link the guide from `README.md`

## Phase 4: User Story 2 - Make valid changes (P1)

**Goal**: Explain permitted commits and quality checks.

**Independent test**: Compare guide rules and examples to the configured checks.

- [x] T005 [US2] Document branch and commit-message validation with examples in `docs/HUSKY.md`
- [x] T006 [US2] Document staged formatting, lint, test, and typecheck order and failures in `docs/HUSKY.md`

## Phase 5: User Story 3 - Resolve workflow failures (P2)

**Goal**: Explain Graphify behavior and actionable recovery.

**Independent test**: Trace each failure and recovery to the current implementation.

- [x] T007 [US3] Document checkout refresh, failures, and troubleshooting in `docs/HUSKY.md`

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T008 Validate examples, link, and coverage using `specs/006-document-husky-workflow/quickstart.md`

## Dependencies & Execution Order

T001 → T002 → user stories → T008. Stories are independently reviewable; because they edit the same guide, write them sequentially.

## Parallel Opportunities

The README link in T004 can be prepared independently of the guide sections. The remaining guide edits share a file and should not be performed concurrently.

## Implementation Strategy

Complete setup and discovery first (US1 MVP), then document validation (US2) and recovery (US3), followed by an end-to-end accuracy review.
