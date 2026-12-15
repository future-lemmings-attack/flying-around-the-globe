# Tasks: Scheduled Security Checks

**Input**: Design documents in `specs/007-scheduled-security-checks/`.

## Phase 1: Setup

- [x] T001 Review existing workflows and lockfile configuration in `.github/workflows/ci.yml` and `package.json`.

## Phase 2: Foundational

- [x] T002 Define independent jobs and least-privilege approach in `specs/007-scheduled-security-checks/plan.md`.

## Phase 3: User Story 1 - Review source security findings (P1)

**Goal**: Publish scheduled and main-push source analysis.
**Independent test**: Inspect triggers and CodeQL configuration, then verify a hosted main-push run and Security results.

- [x] T003 [US1] Add weekly and main-push triggers and JavaScript/TypeScript CodeQL analysis in `.github/workflows/codeql.yml`.

## Phase 4: User Story 2 - Review production dependency findings (P1)

**Goal**: Report the weekly production-only audit.
**Independent test**: Exercise audit reporting for clean output, findings, and service failure, then inspect a hosted scheduled run.

- [x] T004 [US2] Add a scheduled-only npm production audit and job-summary reporting with explicit failure status in `.github/workflows/codeql.yml`.

## Phase 5: User Story 3 - Preserve delivery and least privilege (P2)

**Goal**: Keep checks informational and permissions limited.
**Independent test**: Inspect job permissions and unchanged CI; verify actual rulesets in GitHub.

- [x] T005 [US3] Restrict security-event write permission to the CodeQL job and keep audit access read-only in `.github/workflows/codeql.yml`.
- [x] T006 [US3] Document hosted scanning prerequisites, non-blocking configuration, and ruleset verification in `specs/007-scheduled-security-checks/quickstart.md`.

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T007 Validate `.github/workflows/codeql.yml` and audit reporting locally; record hosted verification limitations in `specs/007-scheduled-security-checks/quickstart.md`.
- [ ] T008 Refresh the project graph after changing `.github/workflows/codeql.yml`.

## Dependencies and Execution Strategy

- T001 and T002 precede implementation. T003 precedes T004 and T005 because they edit the same workflow.
- T006 can proceed independently of workflow edits. T007 follows implementation; T008 follows code changes.
- MVP: T003 provides source analysis; add T004 for the complete requested security process.

## Phase 7: Convergence

- [ ] T009 Complete and verify the graph refresh for `.github/workflows/codeql.yml` per T008 (partial); the attempted `graphify update .` did not finish.
