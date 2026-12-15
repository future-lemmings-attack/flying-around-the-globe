# Tasks: Contribution Guidelines

**Input**: Design documents in `specs/009-contribution-guidelines/`.

## Phase 1: Setup

- [x] T001 Review existing hooks, CI, security workflows, and deployment/release status in `.husky/`, `.github/workflows/`, and `docs/ideas/01-cicd-github-actions.md`.

## Phase 2: Foundational

- [x] T002 Record evidence-based review, preview, ownership, and release decisions in `specs/009-contribution-guidelines/research.md`.

## Phase 3: User Story 1 - Prepare a clear pull request (P1)

**Independent test**: Inspect the default template for both prompts and merge methods, then verify GitHub prefill after it reaches the default branch.

- [x] T003 [US1] Create a concise default PR description and merge-method reminders in `.github/pull_request_template.md` without a premature preview reminder.

## Phase 4: User Story 2 - Follow a consistent contribution workflow (P1)

**Independent test**: Compare guide claims with current hooks and workflows and follow the manual release steps.

- [x] T004 [US2] Document branch, commit, PR, review, approval, and merge expectations in `CONTRIBUTING.md`.
- [x] T005 [US2] Document local and hosted checks and manual releases accurately in `CONTRIBUTING.md`, linking existing detailed guides.

## Phase 5: User Story 3 - Evaluate ownership assignment (P2)

**Independent test**: Confirm no unverified owner identities are introduced and the decision is recorded.

- [x] T006 [US3] Record the CODEOWNERS decision and the conditions for revisiting it in `CONTRIBUTING.md`.

## Phase 6: Validation

- [x] T007 Verify document links, template contents, and claims against existing configuration in `specs/009-contribution-guidelines/quickstart.md`.

## Dependencies and Execution Strategy

- T001 and T002 precede implementation. T003 is independent of T004-T006; T004-T006 share a guide and are sequential.
- T007 follows implementation. MVP: T003 provides the default PR template; all stories complete the requested documentation.
