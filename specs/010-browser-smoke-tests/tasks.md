# Tasks: Browser Smoke Tests

**Input**: Design documents in `specs/010-browser-smoke-tests/`.

## Phase 1: Setup

- [x] T001 Review existing CI, keyboard controls, rendering, and dependency availability in `.github/workflows/ci.yml` and `src/main.ts`.

## Phase 2: Foundational

- [x] T002 Install Playwright and configure headless Chromium, SwiftShader, the local server, and a separate test pattern in `package.json` and `playwright.config.ts`.
- [x] T003 Add smoke-mode-only read-only flight observations in `src/main.ts`.

## Phase 3: User Story 1 - Detect browser startup and rendering failures (P1)

**Independent test**: Run the browser suite and observe a visible rendered canvas, SwiftShader-backed WebGL, and no browser errors.

- [x] T004 [US1] Test page initialization, rendered canvas, graphics context, console errors, and unhandled errors in `e2e/smoke.e2e.ts`.

## Phase 4: User Story 2 - Verify keyboard interactions (P1)

**Independent test**: Press and release W/A/D and verify control state and corresponding bank effects.

- [x] T005 [US2] Exercise W, A, and D and verify their flight effects and releases in `e2e/smoke.e2e.ts`.

## Phase 5: User Story 3 - Run smoke tests in the right CI context (P1)

**Independent test**: Verify the smoke job depends on successful checks and only targets PRs to `main` and `develop`.

- [x] T006 [US3] Preserve the existing displayed check name and add a conditional `needs: checks` job in `.github/workflows/ci.yml`.

## Phase 6: User Story 4 - Run tests locally (P2)

**Independent test**: Follow documented browser setup and execution commands.

- [x] T007 [US4] Document local smoke execution and CI scope in `CONTRIBUTING.md`.

## Phase 7: Validation

- [x] T008 Run the actual Chromium smoke suite, existing tests, build, and lint; verify CI trigger and dependency shape in `specs/010-browser-smoke-tests/quickstart.md`.
- [x] T009 Refresh the project graph after code changes.

## Dependencies and Execution Strategy

- T002 and T003 precede T004-T005; T004 and T005 edit the same test file.
- T006 and T007 follow the runnable suite. T008 follows implementation; T009 follows code changes.
- MVP: T002-T004 establishes browser startup coverage; all stories complete the requested behavior.
