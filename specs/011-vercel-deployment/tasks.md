# Tasks: CI-Gated Vercel Deployments

## Phase 1: Setup

- [X] T001 Review the existing CI and runtime configuration in `.github/workflows/ci.yml` and `package.json`.

## Phase 2: Foundational

- [X] T002 Add failing regression tests for event gating, configuration and secret exclusion in `tests/deployment-workflow.test.ts`.
- [X] T003 Add the shared CI gate and reusable workflow call in `.github/workflows/ci.yml`.

## Phase 3: User Story 1 - Review a preview (P1)

**Independent test**: Internal PRs to both supported branches receive the checked revision's preview link after all required checks succeed.

- [X] T004 [US1] Implement preview deployment and stale-head-safe PR comment in `.github/workflows/deploy.yml`.

## Phase 4: User Story 2 - Publish production safely (P1)

**Independent test**: A successful main push deploys production; failing or cancelled checks do not deploy.

- [X] T005 [US2] Implement production deployment for the checked main revision in `.github/workflows/deploy.yml`.

## Phase 5: User Story 3 - Configure deployment safely (P2)

**Independent test**: Configuration and instructions identify protected credentials, runtime, output and local environment exclusions.

- [X] T006 [US3] Configure Vercel Vite build and disable Git deployments in `vercel.json`.
- [X] T007 [US3] Exclude local environment files and Vercel metadata in `.vercelignore` and `.gitignore`.
- [X] T008 [US3] Set Node engine and update runtime guidance in `package.json`, `package-lock.json`, and `README.md`.
- [X] T009 [US3] Document external credentials, Vercel Node 24.x and operational verification in `docs/ci.md`.
- [ ] T010 [US3] Configure and verify the external GitHub secrets and Vercel project settings described in `docs/ci.md`.

## Phase 6: Validation

- [X] T011 Run targeted tests, lint, formatting and build for changed files in `specs/011-vercel-deployment/quickstart.md`.
- [X] T012 Refresh the Graphify graph after code changes in `graphify-out/`.
- [ ] T013 Verify real PR preview, failure gating, and production deployment using `specs/011-vercel-deployment/quickstart.md`.

## Dependencies and Execution Strategy

- T002 precedes T003-T009; T003 precedes T004-T005.
- T004 and T005 edit the same file and run sequentially. T006-T009 can be parallelized by file, except shared documentation edits.
- T010 requires authorized repository and Vercel administrator access; T013 additionally requires real eligible events.
- T011-T013 follow implementation. MVP comprises T002-T004 and T006-T010.

## Phase 7: Convergence

- [ ] T014 Verify or configure the three GitHub Actions secrets and Vercel project Node.js 24.x settings per FR-006 and FR-008 (partial).
- [ ] T015 Exercise real preview and production deployments and failed-check gating per FR-001, FR-002, FR-003 and FR-004 (partial).
