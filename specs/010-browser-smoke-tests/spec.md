# Feature Specification: Browser Smoke Tests

**Feature Branch**: `feature/KAN-22-playwright-smoke-tests`

**Created**: 2026-12-15

**Status**: Draft

**Input**: Add automated browser-based smoke tests for application rendering and keyboard interactions in pull request CI.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Detect browser startup and rendering failures (Priority: P1)

As a maintainer, I want a real browser to load the application and verify its graphical output so startup failures are detected before merging.

**Why this priority**: A passing unit suite does not guarantee that the application renders in a browser.

**Independent Test**: Run the smoke suite against the application and verify a rendered canvas, working graphics context, and absence of browser errors.

**Acceptance Scenarios**:

1. **Given** a working application, **When** the smoke suite starts a headless browser, **Then** the page loads and renders a visible canvas using software-backed WebGL.
2. **Given** a console error or unhandled runtime error during loading or interaction, **When** the smoke suite runs, **Then** it fails with the error visible in the test output.
3. **Given** a missing graphics context or an application startup failure, **When** the smoke suite runs, **Then** it fails rather than reporting a successful page load.

### User Story 2 - Verify keyboard interactions (Priority: P1)

As a reviewer, I want the primary flight controls exercised in the browser so broken keyboard input or flight response is caught.

**Why this priority**: Rendering alone does not establish that the main interaction works.

**Independent Test**: Press and release W, A, and D in the browser and verify their respective control and flight-state effects.

**Acceptance Scenarios**:

1. **Given** the running application, **When** W is held, **Then** forward control is active and the automatic turn settles toward straight flight.
2. **Given** the running application, **When** A or D is held separately, **Then** the corresponding control activates and the aircraft banks in the respective opposite directions.
3. **Given** a held control, **When** the key is released, **Then** its active state clears.

### User Story 3 - Run smoke tests in the right CI context (Priority: P1)

As a contributor, I want a separate smoke-test result on relevant pull requests after existing checks pass.

**Why this priority**: Browser failures should be visible without replacing existing checks or running unnecessarily.

**Independent Test**: Inspect the workflow conditions and dependency, then run a pull request targeting each supported branch.

**Acceptance Scenarios**:

1. **Given** a pull request targeting `main` or `develop`, **When** the existing checks succeed, **Then** the dedicated smoke job runs and publishes its result in CI.
2. **Given** a push, a pull request targeting another branch, or failed existing checks, **When** CI evaluates the smoke job, **Then** it does not run.
3. **Given** existing unit tests and CI checks, **When** smoke testing is added, **Then** their existing behavior remains unchanged and the base check reports as `checks`.

### User Story 4 - Run tests locally (Priority: P2)

As a contributor, I want clear local setup and test instructions so I can reproduce CI browser failures.

**Independent Test**: Follow the documented browser installation and smoke-test commands from a clean supported environment.

**Acceptance Scenarios**:

1. **Given** the required local dependencies, **When** a contributor follows the guide, **Then** they can run the same browser smoke suite locally.

### Edge Cases

- Tests must fail visibly when the browser, page, image asset, or graphics context cannot be initialized.
- Error monitoring must begin before navigation and cover the entire interaction sequence.
- Smoke tests must not be discovered as unit tests or change normal application behavior.
- If visual snapshot comparisons are introduced later, they require a fixed camera and random seed; no snapshots are required now.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Use Playwright with headless Chromium and SwiftShader-backed WebGL to run browser smoke tests.
- **FR-002**: Start the application, verify successful initialization and a visible canvas with a working graphics context, and report console and unhandled runtime errors.
- **FR-003**: Verify the W, A, and D keypress and release states and their corresponding flight effects.
- **FR-004**: Run the smoke suite in a separate CI job with `needs: checks`, only for pull requests targeting `main` or `develop`.
- **FR-005**: Preserve existing CI checks and unit tests; smoke tests supplement them, and the base check reports as `checks`.
- **FR-006**: Make smoke test outcomes available through the CI job and document local execution.
- **FR-007**: If screenshot comparison is used, make the camera and random seed deterministic; screenshot testing is otherwise out of scope.
- **FR-008**: Do not add Lighthouse or performance monitoring.

### Key Entities

- **Smoke run**: A browser test execution with a trigger, prerequisite result, and visible pass/fail diagnostics.
- **Flight control state**: The pressed controls and resulting aircraft response observed during a running browser session.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All three primary controls are exercised and their corresponding effects are verified in a real browser.
- **SC-002**: A failed startup, graphics context, console error, or unhandled runtime error causes a failed smoke run.
- **SC-003**: Only pull requests to the two designated target branches are eligible; smoke runs only after successful existing checks.
- **SC-004**: Existing unit and build checks continue to run, and smoke results are visible as a distinct CI job.
- **SC-005**: A contributor can run the smoke suite locally using the documented steps.

## Assumptions

- Existing CI provides the base checks; its visible status is `checks` to match the required check observed on the pull request.
- The smoke suite tests the locally served application, not an external deployment; Vercel integration is a related dependency but is not present in the current repository.
- A test-only observation interface may be explicitly gated to smoke mode so production behavior remains unchanged.
- No screenshot comparison is introduced, so fixed-camera snapshot infrastructure is unnecessary.
