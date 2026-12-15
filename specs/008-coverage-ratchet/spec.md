# Feature Specification: Logic Coverage Ratchet

**Feature Branch**: `feature/KAN-20-test-coverage-thresholds`

**Created**: 2026-12-15

**Status**: Draft

**Input**: Measure and maintain coverage of the flight and trail logic in CI, with non-decreasing minimums.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Prevent coverage regressions (Priority: P1)

As a maintainer, I want coverage measured for the logic modules on every CI run so a regression below the established minimum fails the check.

**Why this priority**: Protecting tested business logic is the central outcome.

**Independent Test**: Measure the existing tests, then set a threshold above the measured result and verify the check fails.

**Acceptance Scenarios**:

1. **Given** a CI run, **When** coverage is measured, **Then** the flight and trail modules are included and the application entry point is excluded.
2. **Given** measured line or branch coverage below its minimum, **When** the coverage check runs, **Then** CI fails.
3. **Given** an initial measurement, **When** minimums are established, **Then** each is rounded down to a whole percentage point from the corresponding measured value.

### User Story 2 - Review coverage and preserve delivery (Priority: P1)

As a contributor, I want a readable CI coverage report so I can identify gaps without using an external service.

**Why this priority**: Contributors need actionable feedback for failures and improvements.

**Independent Test**: Inspect a CI run's job summary for both passing and below-threshold coverage.

**Acceptance Scenarios**:

1. **Given** coverage output, **When** a CI run finishes the check, **Then** its job summary includes a readable report, including on a threshold failure.
2. **Given** the new check, **When** CI runs, **Then** existing tests and build checks remain in place and no external coverage service is used.
3. **Given** the existing test suite, **When** coverage is measured, **Then** the requested coverage provider is used.

### User Story 3 - Ratchet and extend coverage (Priority: P2)

As a maintainer, I want finalized minimums protected from reductions and a documented process for new logic modules, so coverage cannot be weakened unnoticed.

**Why this priority**: A threshold is only effective if it cannot silently decrease.

**Independent Test**: Compare a proposed lower minimum with the baseline and verify rejection; verify a raised minimum is accepted.

**Acceptance Scenarios**:

1. **Given** established minimums, **When** a change lowers either minimum, **Then** the CI check fails; equal or higher values pass the ratchet check.
2. **Given** a new business-logic module, **When** a contributor follows the documentation, **Then** they can add it to measured scope and provide tests.
3. **Given** the runtime's built-in coverage threshold capabilities, **When** the approach is selected, **Then** their applicability and the decision are documented.

### Edge Cases

- An untested included module must appear as uncovered rather than disappear from measurement.
- Missing or invalid coverage data and inaccessible baseline revisions must cause visible failures, not successful checks.
- On the first introduction, there is no earlier coverage baseline; the initial measured values establish it.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Measure line and branch coverage of the flight and trail logic only; exclude the entry point.
- **FR-002**: Establish initial minimums by rounding down the first actual line and branch measurements to whole percentage points, using 90% line and 80% branch as initial targets.
- **FR-003**: Fail CI if either measured percentage is below its finalized minimum.
- **FR-004**: Reject changes that lower either finalized minimum compared with the applicable baseline; allow equal or higher values.
- **FR-005**: Publish a readable coverage report to the CI job summary, including on threshold failure.
- **FR-006**: Preserve existing test and build checks and avoid external coverage services.
- **FR-007**: Document measurement scope, how to add and test a new logic module, and the non-decreasing threshold rule.
- **FR-008**: Investigate the built-in coverage threshold capabilities of the Node.js 24 runtime and record the choice.
- **FR-009**: Use the Vitest coverage provider and the existing CI workflow.

### Key Entities

- **Coverage measurement**: Line and branch percentages for the selected logic files.
- **Coverage baseline**: Finalized minimum percentages used for regression checks and ratchet comparison.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Both designated logic modules are included and zero entry-point files are included.
- **SC-002**: Both coverage dimensions have whole-number minimums derived from the first measurement.
- **SC-003**: Every tested below-minimum result or lowered threshold causes a failed check.
- **SC-004**: Each completed coverage check makes its report available to contributors in the job summary.
- **SC-005**: Existing tests and build continue to run, with no external coverage service.

## Assumptions

- The existing CI workflow is the starting point for the CI Workflow Optimization dependency.
- Initial targets of 90% lines and 80% branches are goals; the first actual results determine the finalized floor for each metric.
- The ratchet compares changes against the target branch on pull requests and the previous revision on main pushes.
